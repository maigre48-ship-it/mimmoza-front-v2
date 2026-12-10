// supabase/functions/copilot-chat/agent/faisa-variantes-1.test.ts
// FAISA-VARIANTES-1 (10/12/2026) — les trois variantes ne viennent QUE du calcul : entrées résolues par provenance
// (règles lues par la synthèse d'urbanisme, sorties d'outils de lecture, messages de l'utilisateur), jamais crues.
// Rejeux SANS MODÈLE : l'entrée « inventée » du modèle est écrite à la main ; les sorties d'outils sont celles du banc
// PARCOURS-BANC-4 (fixtures tests/parcours/fixtures/urbanisme/*.json de la branche parcours-banc-4, commit e3a74800,
// recopiées dans __fixtures__/faisa-variantes-1/) : Ascain 64065000AP0350 (règlement lu) et Castelnau-le-Lez
// 34057000CM0412 (zonage seul, règlement non collecté).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AVIS_PROGRAMMES_REDIGES, calculerVariantesSourcees, CHAMP_SOURCES_TOUR, executerComparerProgrammesSources, MENTION_DECLAREE,
  nombresDeclares, offreVariantes, programmesCalculesAuTour, resoudreEntrees, type SortieDuTour,
} from './variantes-sources.ts';
import { calculerTroisProgrammes, outilsVariantesProgramme } from './variantes-programme.ts';
import { MENTION_DECLARE } from './mission-carte-saisie.ts';

const F = new URL('./__fixtures__/faisa-variantes-1/', import.meta.url);
const lire = (n: string) => JSON.parse(readFileSync(new URL(n, F), 'utf8'));
const ASCAIN = lire('urbanisme-64065000AP0350.json');
const CASTELNAU = lire('urbanisme-34057000CM0412.json');
const synthese = (f: any): SortieDuTour => ({ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: f.synthese } });
const DEMANDE = 'Je souhaite construire une résidence de logements sur cette parcelle. Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';
/** Entrée « inventée » : ce qu'un modèle peut passer sans rien avoir lu (valeurs plausibles, articles plausibles). */
const INVENTEE: any = {
  surface_terrain_m2: 2000,
  hauteur_max_m: { valeur: 12, mesure: 'egout', article: 'UC 10', page: 28 }, niveaux_max: { valeur: 3, article: 'UC 10', page: 28 },
  emprise_sol_max_pct: { valeur: 60, article: 'UC 9', page: 28 }, pleine_terre_min_pct: { valeur: 20, article: 'UC 13', page: 32 },
  stationnement: { places_par_logement: 1, places_par_logement_social: 0.5, article: 'UC 12', page: 31 },
  mixite_sociale: { part_lls_pct: 25, a_partir_de_logements: 12, article: 'UC 2', page: 24 },
  enveloppe_sdp_brute_m2: { valeur: 2400, source: 'synthese_urbanisme' },
  prix_vente_neuf_eur_m2: { valeur: 6200, source: 'get_etude_marche' }, foncier_eur: { valeur: 350_000, source: 'utilisateur' },
  cout_travaux_eur_m2_sdp: { valeur: 1800, source: 'get_couts_construction' },
};
const BANNIS = /\bconforme|purg[ée]|norme bancaire/i;
const surfaces = (r: any) => r.variantes.map((v: any) => v.surfaces?.sdp_m2 ?? null);

Deno.test('FAISA-1 — rejeu Ascain AP0350 : règles inventées ÉCARTÉES, variantes tirées des règles lues (UC 10, UC 9, UC 13, UC 12) et du plafond M06', () => {
  const r: any = calculerVariantesSourcees(INVENTEE, { sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE] });
  na.ok(!r.erreur);
  const env = ASCAIN.synthese.enveloppe;
  na.equal(r.plafond.sdp_brute_m2, env.surface_plancher_brute_m2, 'plafond = enveloppe de la synthèse = SDP retenue par M03 → M06 (1 190 m²)');
  na.equal(r.plafond.niveaux, 2);
  na.deepEqual(surfaces(r), [714, 952, 1190], '60 / 80 / 100 % du plafond lu');
  const prov = r.provenance.valeurs.map((v: any) => `${v.champ}=${v.valeur}|${v.origine}`);
  for (const attendu of ['surface_terrain_m2=1 487 m²|lue_outil', 'hauteur_max_m=7 m|lue_reglement', 'emprise_sol_max_pct=40 %|lue_reglement', 'pleine_terre_min_pct=35 %|lue_reglement', 'stationnement=2 place(s) par logement|lue_reglement']) {
    na.ok(prov.includes(attendu), `${attendu} — obtenu : ${prov.join(' ; ')}`);
  }
  const ecartees = r.provenance.ecartees.map((e: any) => e.champ);
  for (const c of ['surface_terrain_m2', 'hauteur_max_m', 'niveaux_max', 'emprise_sol_max_pct', 'pleine_terre_min_pct', 'stationnement', 'stationnement.places_par_logement_social', 'mixite_sociale', 'enveloppe_sdp_brute_m2', 'prix_vente_neuf_eur_m2', 'foncier_eur', 'cout_travaux_eur_m2_sdp']) {
    na.ok(ecartees.includes(c), `valeur inventée « ${c} » écartée — écartées : ${ecartees.join(', ')}`);
  }
  for (const v of r.variantes) {
    na.ok(v.regles_variante.some((x: any) => /Article UC 10, p\. 28/.test(x.reference) && x.valeur === '7 m'), `${v.code} cite la hauteur avec article et page`);
    na.ok(v.regles_variante.some((x: any) => /Article UC 9, p\. 28/.test(x.reference)), `${v.code} cite l’emprise avec article et page`);
    na.ok(v.hypotheses_variante.some((h: string) => /du plafond de surface de plancher/.test(h)), `${v.code} cite ses hypothèses`);
    na.equal(v.statut_chiffrage, 'surfaces_seules', 'prix inventé écarté → bilan non calculé (jamais estimé)');
    na.equal(v.bilan?.resultat_eur ?? null, null);
  }
  na.match(r.tableau_markdown, /\| Règles appliquées \(article, page\) \|/);
  na.match(r.provenance_markdown, /Valeurs proposées par l’assistant et écartées par le code/);
  na.ok(!BANNIS.test(JSON.stringify(r)), 'aucun mot banni');
});

Deno.test('FAISA-1 — le modèle ne fait que présenter : mêmes variantes avec l’entrée inventée et avec une entrée VIDE (seules les écartées diffèrent)', () => {
  const s = { sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE] };
  const a: any = calculerVariantesSourcees(INVENTEE, s), b: any = calculerVariantesSourcees({}, s);
  na.deepEqual(a.variantes, b.variantes);
  na.deepEqual(a.plafond, b.plafond);
  na.deepEqual(a.recommandation, b.recommandation);
  na.equal(b.provenance.ecartees.length, 0);
  na.deepEqual(calculerVariantesSourcees(INVENTEE, s), calculerVariantesSourcees(JSON.parse(JSON.stringify(INVENTEE)), s), 'reproductible');
});

Deno.test('FAISA-1 — Ascain AP0350, prix et foncier ÉCRITS par l’utilisateur : bilans calculés, valeurs marquées « déclarée par l’utilisateur, non vérifiée »', () => {
  const textes = [DEMANDE, 'Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 €.'];
  const r: any = calculerVariantesSourcees({ ...INVENTEE, prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 400_000, source: 'utilisateur' } }, { sorties: [synthese(ASCAIN)], textes_utilisateur: textes });
  na.equal(MENTION_DECLAREE.replace('déclarée', 'déclarées').replace('vérifiée', 'vérifiées'), MENTION_DECLARE, 'même libellé que MISSION-M06-1');
  for (const v of r.variantes) {
    na.equal(v.statut_chiffrage, 'chiffree');
    na.ok(v.valeurs_declarees_non_verifiees.some((x: string) => /Prix de vente du neuf : 5 500 €\/m²/.test(x) && x.includes(MENTION_DECLAREE)));
    na.ok(v.valeurs_declarees_non_verifiees.some((x: string) => /Prix du terrain : 400 000 €/.test(x)));
    na.equal(typeof v.bilan.resultat_eur, 'number');
  }
  na.match(r.tableau_markdown, /Valeurs déclarées par l’utilisateur, non vérifiées \| Prix de vente du neuf : 5 500/);
  // Le bilan est celui du moteur sur les seules valeurs résolues (mêmes chiffres que l'appel direct).
  const direct = calculerTroisProgrammes(resoudreEntrees({ prix_vente_neuf_eur_m2: { valeur: 5500 }, foncier_eur: { valeur: 400_000 } }, { sorties: [synthese(ASCAIN)], textes_utilisateur: textes }).entree!);
  na.deepEqual(r.variantes.map((v: any) => v.bilan), direct.variantes.map((v: any) => v.bilan));
  na.ok(!BANNIS.test(JSON.stringify(r)));
});

Deno.test('FAISA-1 — rejeu Castelnau-le-Lez CM0412 (règlement non collecté) : trois variantes « non chiffrables » avec la raison lue, AUCUNE surface', () => {
  const r: any = calculerVariantesSourcees(INVENTEE, { sorties: [synthese(CASTELNAU)], textes_utilisateur: [DEMANDE] });
  na.ok(!r.erreur);
  na.deepEqual(surfaces(r), [null, null, null]);
  for (const v of r.variantes) {
    na.equal(v.statut_chiffrage, 'non_chiffrable');
    na.match(v.motif_non_chiffrable, /non chiffrable — hauteur maximale et emprise au sol maximale non chiffrées : règlement écrit non lu/);
    na.match(v.motif_non_chiffrable, /243400017_reglement_20260602\.pdf/);
    na.match(v.motif_non_chiffrable, /Aucune valeur de remplacement/);
    na.equal(v.bilan, null);
  }
  na.ok(r.provenance.ecartees.some((e: any) => e.champ === 'niveaux_max' && e.valeur_proposee === '3 niveau(x)'), 'les 3 niveaux du GPU (attribut graphique) ne sont pas repris en douce');
  na.equal(r.provenance.valeurs.find((v: any) => v.champ === 'surface_terrain_m2').valeur, '601 m²');
  na.ok(!/\d m²/.test(r.tableau_markdown.split('\n').find((l: string) => l.startsWith('| Surface de plancher'))), 'aucune surface de plancher écrite');
  na.match(r.question_validation, /hauteur maximale|prix de vente/);
  na.ok(!BANNIS.test(JSON.stringify(r)));
});

Deno.test('FAISA-1 — Castelnau-le-Lez, hauteur et emprise ÉCRITES par l’utilisateur : variantes chiffrées, règles « déclarées par l’utilisateur, non vérifiées »', () => {
  const textes = [DEMANDE, 'Le règlement UB dit 9 m de hauteur et 50 % d’emprise au sol.'];
  const r: any = calculerVariantesSourcees({ hauteur_max_m: { valeur: 9 }, emprise_sol_max_pct: { valeur: 50 }, niveaux_max: { valeur: 3 } }, { sorties: [synthese(CASTELNAU)], textes_utilisateur: textes });
  na.equal(r.plafond.niveaux, 3, '9 m ÷ 3 m');
  na.equal(r.plafond.sdp_brute_m2, 903, '601 m² × 50 % = 300,5 → 301 m² (arrondi de calculer_capacite) × 3 niveaux');
  na.deepEqual(surfaces(r), [0.6, 0.8, 1].map((u) => Math.round(903 * u)));
  for (const v of r.variantes) {
    na.ok(v.regles_variante.some((x: any) => x.regle === 'Hauteur maximale' && x.origine === MENTION_DECLAREE));
    na.ok(v.regles_variante.some((x: any) => x.regle === 'Emprise au sol maximale' && x.origine === MENTION_DECLAREE));
    na.ok(v.valeurs_declarees_non_verifiees.length >= 2);
  }
  na.ok(r.provenance.ecartees.some((e: any) => e.champ === 'niveaux_max'), '« 3 niveaux » non écrit par l’utilisateur (« trois programmes » ne compte pas)');
});

Deno.test('FAISA-1 — sans synthèse : une règle n’est retenue que si sa valeur ET son article sont dans la sortie d’un outil de LECTURE ; un calcul qui recopie l’entrée ne prouve rien', () => {
  const plu: SortieDuTour = { name: 'get_parcel_plu', output: { status: 'ok', data: { zone: 'UC', reglement_extrait: 'ARTICLE UC 9 - EMPRISE AU SOL. L’emprise au sol des constructions ne peut excéder 40 % de la superficie du terrain.\nARTICLE UC 10 - HAUTEUR. 7 mètres à l’égout du toit.' } } };
  const resume: SortieDuTour = { name: 'get_parcel_summary', output: { status: 'ok', data: { parcelles: [{ idu: '64065000AI0001', contenance: 66 }, { idu: '64065000AI0002', contenance: 2283 }] } } };
  const capacite: SortieDuTour = { name: 'calculer_capacite', output: { status: 'ok', data: { a_citer: { pleine_terre: '20 %' }, regles_citees: [{ regle: 'Pleine terre', valeur: '20 %', source: 'art. UC 13' }] } } };
  const couts: SortieDuTour = { name: 'get_couts_construction', output: { status: 'ok', data: { cout_ht_m2_sdp: 2145, source: 'barème' } } };
  const r = resoudreEntrees({
    surface_terrain_m2: 2349,
    hauteur_max_m: { valeur: 7, article: 'UC 10', page: 28 }, emprise_sol_max_pct: { valeur: 40, article: 'Article UC 9', page: 28 },
    pleine_terre_min_pct: { valeur: 20, article: 'UC 13', page: 32 }, niveaux_max: { valeur: 2, article: 'UC 11' },
    cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' },
  }, { sorties: [plu, resume, capacite, couts], textes_utilisateur: [DEMANDE] });
  const o = Object.fromEntries(r.valeurs.map((v) => [v.champ, v.origine]));
  na.equal(o.surface_terrain_m2, 'lue_outil', '66 + 2 283 = 2 349 m² : somme de contenances lues');
  na.equal(o.hauteur_max_m, 'lue_outil'); na.equal(o.emprise_sol_max_pct, 'lue_outil'); na.equal(o.cout_travaux_eur_m2_sdp, 'lue_outil');
  na.ok(r.ecartees.some((e) => e.champ === 'pleine_terre_min_pct'), 'pleine terre 20 % : seulement dans calculer_capacite (recopie de l’entrée) → écartée');
  na.ok(r.ecartees.some((e) => e.champ === 'niveaux_max'), 'article UC 11 absent des pages lues → écarté');
  na.equal(r.entree!.pleine_terre_min_pct, null);
});

Deno.test('FAISA-1 — valeurs déclarées : le nombre doit être écrit AVEC son unité (« 3 programmes » n’est pas 3 niveaux ; R+2 = 3 niveaux ; 9 m ≠ 9 m²)', () => {
  na.deepEqual(nombresDeclares(['propose 3 programmes sur la parcelle 64065000AP0350'], 'niveaux'), []);
  na.deepEqual(nombresDeclares(['du R+2 maximum'], 'niveaux'), [3]);
  na.deepEqual(nombresDeclares(['terrain de 9 m²'], 'm'), []);
  na.deepEqual(nombresDeclares(['hauteur 9 m, 12 mètres au faîtage'], 'm'), [9, 12]);
  na.deepEqual(nombresDeclares(['terrain à 500 k€ et vente à 5 500 €/m²'], 'eur'), [500_000, 5500]);
  na.deepEqual(nombresDeclares(['40 % d’emprise'], 'pct'), [40]);
});

Deno.test('FAISA-1 — exécuteur : sources posées par le serveur ; sans elles, aucune valeur du modèle n’est retenue (refus motivé, jamais un chiffre inventé)', () => {
  const sans = executerComparerProgrammesSources({ ...INVENTEE });
  na.equal(sans.status, 'error');
  na.match(String(sans.message), /Surface du terrain non lue/);
  const avec = executerComparerProgrammesSources({ ...INVENTEE, [CHAMP_SOURCES_TOUR]: { sorties: [synthese(ASCAIN)], textes_utilisateur: [DEMANDE] } });
  na.equal(avec.status, 'ok');
  na.ok(!(CHAMP_SOURCES_TOUR in (avec.data as any)), 'les sources ne repartent pas vers le modèle');
  na.match(String(avec.data!.consigne), /provenance_markdown/);
  na.match(String(avec.data!.consigne), /non chiffrable/);
  na.ok(!BANNIS.test(JSON.stringify({ ...avec.data, consigne: '' })));
});

Deno.test('FAISA-1 — décision D-A non tranchée : offre « chat » (défaut) ou « mission » (aperçu des surfaces, bilans et recommandation dans la mission)', () => {
  na.equal(offreVariantes(() => undefined), 'chat');
  na.equal(offreVariantes(() => 'oui'), 'chat');
  na.equal(offreVariantes(() => 'mission'), 'mission');
  const textes = [DEMANDE, 'vente à 5 500 €/m², terrain à 400 000 €'];
  const e: any = { prix_vente_neuf_eur_m2: { valeur: 5500 }, foncier_eur: { valeur: 400_000 } };
  const chat: any = calculerVariantesSourcees(e, { sorties: [synthese(ASCAIN)], textes_utilisateur: textes }, 'chat');
  const mission: any = calculerVariantesSourcees(e, { sorties: [synthese(ASCAIN)], textes_utilisateur: textes }, 'mission');
  na.deepEqual(surfaces(mission), surfaces(chat), 'mêmes surfaces');
  na.ok(mission.variantes.every((v: any) => v.bilan === null));
  na.ok(!/\| (CA HT|Résultat|Marge)/.test(mission.tableau_markdown));
  na.equal(mission.recommandation.variante, null);
  na.match(mission.recommandation.texte, /mission \(programme M06 et bilan M13\)/);
  na.ok(!Object.keys(mission.a_citer).some((k) => /^[ABC]\.(resultat|marge_sur_ca|charge_fonciere_admissible)$/.test(k)), Object.keys(mission.a_citer).join(', '));
  na.ok(chat.recommandation.variante !== null || chat.recommandation.niveau === 'aucune');
});

Deno.test('FAISA-1 — interrupteur ÉTEINT : aucun outil, aucune source gardée, aucune garde ; câblage d’index.ts', () => {
  na.deepEqual(outilsVariantesProgramme(() => undefined), []);
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(index, /executerComparerProgrammesSources as executerComparerProgrammes/);
  na.match(index, /const variantesSourcees = variantesProgrammeActif\(\(k\) => Deno\.env\.get\(k\)\);/);
  na.match(index, /if \(variantesSourcees\) sortiesDuTour\.push\(\{ name: tu\.name, output \}\);/);
  na.match(index, /tu\.name === OUTIL_VARIANTES_PROGRAMME && variantesSourcees \? \{ \.\.\.tu\.input, \[CHAMP_SOURCES_TOUR\]:/, 'champ du serveur APRÈS l’entrée du modèle (l’écrase)');
  na.match(index, /if \(programmesAuTour && !programmesCalculesAuTour\(toolCallsLog\) && variantesRedigees\(finalText\)\)/);
  na.match(index, /const programmesAuTour = variantesProgrammeActif\(/, 'la garde n’existe que si l’interrupteur est allumé');
  na.equal(programmesCalculesAuTour([{ name: 'comparer_trois_programmes', status: 'success' }]), true);
  na.equal(programmesCalculesAuTour([{ name: 'comparer_trois_programmes', status: 'error' }]), false);
  na.match(AVIS_PROGRAMMES_REDIGES, /rédigés par l’assistant/);
});
