// supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts
// FAISABILITE-VARIANTES-1 (07/12/2026) — « propose trois programmes et sélectionne le meilleur compromis entre rentabilité
// et qualité architecturale » : trois programmes CALCULÉS PAR LE CODE (capacité + moteur de bilan unique), comparés,
// recommandés selon une règle écrite. Cas de référence : Ascain AI0001 (66 m²) + AI0002 (2 283 m²) = 2 349 m², règles
// d'Ascain citées en production (UC 10 : 7 m à l'égout ; UC 9 : 40 % ; UC 13 : 35 % ; UC 12 : 2 / 1 places + 1 visiteur
// pour 3 ; UC 2 : 60 % de LLS dès 4 logements) ; prix 5 500 €/m², foncier 500 100 €, coût 2 145 €/m² SDP (conversation
// réelle du 02/12, BILAN-2). Ces valeurs testent l'ARITHMÉTIQUE du code, pas la règle.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calculerTroisProgrammes, consigneTroisProgrammes, demandeTroisProgrammes, executerComparerProgrammes, INTERRUPTEUR_VARIANTES_PROGRAMME,
  OUTIL_VARIANTES_PROGRAMME, OUTIL_VARIANTES_PROGRAMME_DEF, outilsVariantesProgramme, repartirTypologies, suiteTroisProgrammes, SURFACES_TYPOLOGIES, VARIANTES,
  variantesProgrammeActif,
} from './variantes-programme.ts';
import { demandeQueConstruire, demandeVariantes } from './capacite.ts';
import { bilanProgramme, enEuros, enPct } from '../../_shared/finance/bilan/programme.ts';
import { META_COPILOT, META_INTERRUPTEURS } from '../../_shared/registre/meta-copilot.ts';

const SCENARIO = 'Je souhaite construire une résidence de logements sur cette parcelle. Analyse le marché, étudie les contraintes d\'urbanisme, propose trois programmes et sélectionne celui présentant le meilleur compromis entre rentabilité et qualité architecturale.';
const REGLES: any = {
  surface_terrain_m2: 2349, source_surface: 'contenance cadastrale AI0001 (66 m²) + AI0002 (2 283 m²)',
  hauteur_max_m: { valeur: 7, mesure: 'egout', article: 'UC 10', page: '28' },
  emprise_sol_max_pct: { valeur: 40, article: 'UC 9', page: '28' },
  pleine_terre_min_pct: { valeur: 35, article: 'UC 13', page: '32' },
};
const STATIONNEMENT = { places_par_logement: 2, places_par_logement_social: 1, visiteurs_une_place_pour_n_logements: 3, article: 'UC 12', page: '31' };
const MIXITE = { part_lls_pct: 60, a_partir_de_logements: 4, article: 'UC 2', page: '24' };
const ECO = { prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 500_100, source: 'utilisateur' }, cout_travaux_eur_m2_sdp: { valeur: 2145, source: 'get_couts_construction' } };
const ASCAIN: any = { ...REGLES, stationnement: STATIONNEMENT, ...ECO };

Deno.test('FV1 — Ascain : trois variantes REPRODUCTIBLES (deux calculs identiques), surfaces exactes depuis le plafond du code', () => {
  const r1 = calculerTroisProgrammes(ASCAIN), r2 = calculerTroisProgrammes(JSON.parse(JSON.stringify(ASCAIN)));
  na.deepEqual(r1, r2, 'même entrée → même sortie, à l’octet');
  // Plafond : 2 349 × 40 % = 940 m² d'emprise (pleine terre 35 % laisse 1 527 m²) × 2 niveaux (7 m ÷ 3 m) = 1 880 m².
  na.equal(r1.plafond.sdp_brute_m2, 1880); na.equal(r1.plafond.niveaux, 2); na.equal(r1.plafond.gabarit, 'R+1');
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.sdp_m2), [1128, 1504, 1880], '60 / 80 / 100 % du plafond');
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.emprise_m2), [564, 752, 940]);
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.logements), [11, 18, 26]);
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.typologies), [{ T3: 5, T4: 4, T5: 2 }, { T2: 6, T3: 7, T4: 5 }, { T1: 3, T2: 10, T3: 10, T4: 3 }]);
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.shab_vendue_m2), [890, 1201, 1540]);
  na.deepEqual(r1.variantes.map((v) => v.surfaces!.stationnement_places), [26, 42, 61], '2 / logement + 1 visiteur pour 3, arrondis supérieurs');
  na.deepEqual(r1.variantes.map((v) => v.bilan!.resultat_eur), [129_987, 430_871, 853_208]);
  na.deepEqual(r1.variantes.map((v) => v.bilan!.marge_sur_ca_pct), [3.2, 7.8, 12.1]);
  na.ok(r1.tableau_markdown.includes('| Résultat | 129 987 € | 430 871 € | 853 208 € |'));
});

Deno.test('FV1 — cohérence surfaces ↔ bilan : SHAB vendue = Σ typologies, SHAB ≤ SDP × 0,85, bilan = moteur unique sur ces surfaces', () => {
  const r = calculerTroisProgrammes(ASCAIN);
  for (const v of r.variantes) {
    const s = v.surfaces!;
    const somme = Object.entries(s.typologies).reduce((t, [k, n]) => t + (n as number) * SURFACES_TYPOLOGIES[k as keyof typeof SURFACES_TYPOLOGIES], 0);
    na.equal(s.shab_vendue_m2, somme, `${v.code} : SHAB vendue = somme des logements`);
    na.equal(s.logements, Object.values(s.typologies).reduce((t, n) => t + (n as number), 0));
    na.ok(s.shab_vendue_m2 <= s.sdp_m2 * 0.85 + 1e-9, `${v.code} : SHAB vendue ≤ SDP × 0,85 (D1)`);
    na.equal(s.emprise_m2 * s.niveaux, s.sdp_m2);
    // Le bilan est EXACTEMENT celui du moteur unique pour ces surfaces (aucun calcul parallèle).
    const b = bilanProgramme({ sdpM2: s.sdp_m2, shabM2: s.shab_vendue_m2, nombreLogements: s.logements, prixVenteEurM2: 5500, foncierEur: 500_100, coutTravauxEurM2Sdp: 2145 });
    na.equal(b.programme.shab_m2, s.shab_vendue_m2);
    na.equal(v.bilan!.ca_ht_eur, b.bilan!.ca_ht_eur); na.equal(v.bilan!.cout_total_eur, b.bilan!.cout_total_eur); na.equal(v.bilan!.resultat_eur, b.bilan!.resultat_eur);
    na.equal(v.bilan!.resultat_eur, v.bilan!.ca_ht_eur! - v.bilan!.cout_total_eur!);
    na.equal(v.bilan!.ca_ht_eur, Math.round(s.shab_vendue_m2 * 5500 / 1.2), 'CA HT = SHAB vendue × prix TTC ÷ 1,2 (aucun LLS ici)');
    na.equal(v.bilan!.resultat_stress_eur, b.scenarios![3].resultat_eur);
    // Commercialisation 5 % (D2) : poste du moteur = 5 % du CA HT.
    const com = b.bilan!.postes.find((x) => x.cle.startsWith('commercial.pct'))!;
    na.equal(com.montant_eur, Math.round(b.bilan!.ca_ht_eur * 0.05));
    na.deepEqual(v.programme_studio, { nb_logements: s.logements, typologies: s.typologies, shab_cible_m2: s.shab_vendue_m2, sdp_cible_m2: s.sdp_m2, gabarit: 'R+1', stationnement: s.stationnement_places });
  }
});

Deno.test('FV1 — parcelle SANS règle de hauteur : variantes « non disponible », aucune surface ni bilan inventés, question sur la hauteur', () => {
  const { hauteur_max_m: _h, ...sans } = ASCAIN;
  const r = calculerTroisProgrammes(sans);
  na.equal(r.plafond.sdp_brute_m2, null); na.equal(r.plafond.niveaux, null);
  for (const v of r.variantes) {
    na.equal(v.disponible, false); na.equal(v.surfaces, null); na.equal(v.bilan, null);
    na.match(v.motif_indisponible!, /^non disponible : hauteur maximale/);
  }
  na.equal(r.recommandation.variante, null); na.equal(r.recommandation.niveau, 'aucune');
  na.match(r.recommandation.texte, /Aucune variante calculable : non disponible : hauteur maximale/);
  na.match(r.question_validation, /hauteur maximale/);
  na.ok(!/\d{3} €/.test(r.tableau_markdown), 'aucun montant dans le tableau');
  na.equal((r.tableau_markdown.match(/non disponible/g) ?? []).length, 3 * 14);
  // Une enveloppe seule ne remplace pas une hauteur non lue (pas de niveaux, pas de gabarit).
  na.equal(calculerTroisProgrammes({ ...sans, enveloppe_sdp_brute_m2: { valeur: 900, source: 'synthese_urbanisme' } }).variantes[0].disponible, false);
  // Un nombre de niveaux lu suffit (gabarit déduit par le code).
  const nv = calculerTroisProgrammes({ ...sans, niveaux_max: { valeur: 2, article: 'UC 10', page: '28' } });
  na.equal(nv.plafond.sdp_brute_m2, 1880); na.ok(nv.variantes.every((v) => v.disponible));
});

Deno.test('FV1 — enveloppe constructible (reculs appliqués) : plafonne la capacité quand elle est plus petite, et le dit', () => {
  const r = calculerTroisProgrammes({ ...ASCAIN, enveloppe_sdp_brute_m2: { valeur: 1190, source: 'synthese_urbanisme' } });
  na.equal(r.plafond.sdp_brute_m2, 1190); na.match(r.plafond.limite_par!, /enveloppe constructible \(synthese_urbanisme\)/);
  na.deepEqual(r.variantes.map((v) => v.surfaces!.sdp_m2), [714, 952, 1190]);
  na.ok(!r.contraintes_non_verifiees.some((c) => /Reculs .* non appliqués/.test(c)));
  na.ok(calculerTroisProgrammes(ASCAIN).contraintes_non_verifiees.some((c) => /Reculs .* non appliqués/.test(c)));
});

Deno.test('FV1 — mixité sociale lue : logements sociaux exigés par le code ; sans prix bailleur, bilan bloqué et prix d’équilibre, aucune recommandation', () => {
  const r = calculerTroisProgrammes({ ...ASCAIN, mixite_sociale: MIXITE });
  na.deepEqual(r.variantes.map((v) => v.surfaces!.logements_sociaux), [7, 11, 16], '60 % arrondis au supérieur (calculer_capacite)');
  for (const v of r.variantes) { na.equal(v.bilan!.statut, 'bloquant'); na.equal(v.bilan!.resultat_eur, null); na.ok(v.bilan!.prix_lls_equilibre_m2_ht_eur! > 0); }
  na.equal(r.recommandation.variante, null);
  na.match(r.question_validation, /prix HT au m² le bailleur social/);
  // Avec un prix bailleur (valeur d'essai), les bilans se calculent et les LLS sont vendus HT en bloc.
  const p = calculerTroisProgrammes({ ...ASCAIN, mixite_sociale: MIXITE, prix_lls_eur_m2_ht: { valeur: 2400, source: 'essai' } });
  na.ok(p.variantes.every((v) => v.bilan!.statut === 'ok'));
});

Deno.test('FV1 — prix du neuf ou foncier absents : « non disponible », jamais estimés ; charge foncière admissible à la place de la marge', () => {
  const sansPrix = calculerTroisProgrammes({ ...REGLES, foncier_eur: ECO.foncier_eur });
  na.ok(sansPrix.variantes.every((v) => v.disponible && v.bilan === null));
  na.ok(sansPrix.manquants.some((m) => /prix de vente du NEUF/.test(m) && /ancien n’est jamais converti/.test(m)));
  na.equal(sansPrix.recommandation.variante, null);
  const sansFoncier = calculerTroisProgrammes({ ...REGLES, prix_vente_neuf_eur_m2: ECO.prix_vente_neuf_eur_m2, cout_travaux_eur_m2_sdp: ECO.cout_travaux_eur_m2_sdp });
  for (const v of sansFoncier.variantes) { na.equal(v.bilan!.resultat_eur, null, 'jamais un résultat avec un terrain à 0 €'); na.equal(v.bilan!.marge_sur_ca_pct, null); }
  na.deepEqual(sansFoncier.variantes.map((v) => v.bilan!.charge_fonciere_admissible_eur), [0, 0, 101_010]);
  na.match(sansFoncier.recommandation.texte, /C 101 010 €/);
  na.match(sansFoncier.question_validation, /prix du terrain/);
  // Cohérence : avec le foncier égal à la charge admissible de C, la marge de C atteint 18 % (moteur à l'endroit et à rebours).
  const c = calculerTroisProgrammes({ ...REGLES, ...ECO, foncier_eur: { valeur: 101_010, source: 'essai' } }).variantes[2].bilan!;
  na.ok(c.resultat_eur! >= c.ca_ht_eur! * 0.18 - 1 && c.marge_sur_ca_pct === 18);
});

/** La recommandation, relue contre les chiffres : jamais de contradiction (balayage de cas). */
function verifierRecommandation(r: ReturnType<typeof calculerTroisProgrammes>, cible = 18): void {
  const elig = r.variantes.filter((v) => v.disponible && v.bilan?.statut === 'ok' && v.bilan.resultat_eur! > 0 && v.risques_majeurs.length === 0);
  const robuste = (v: any) => v.bilan.resultat_eur >= v.bilan.ca_ht_eur * cible / 100 && v.bilan.resultat_stress_eur >= 0;
  const rec = r.recommandation;
  na.ok(!/conforme/i.test(JSON.stringify(r)), 'le mot « conforme » n’apparaît jamais');
  if (rec.variante === null) { na.equal(rec.niveau, 'aucune'); na.equal(elig.length, 0, 'aucune recommandation seulement sans variante éligible'); return; }
  const ch = r.variantes.find((v) => v.code === rec.variante)!;
  na.ok(elig.includes(ch), 'la variante recommandée est éligible (bilan calculé, positif, sans risque majeur)');
  if (rec.niveau === 'ferme') {
    na.ok(robuste(ch), 'ferme ⇒ marge cible atteinte et scénario dégradé positif');
    for (const v of elig) if (v.surfaces!.sdp_m2 < ch.surfaces!.sdp_m2) na.ok(!robuste(v), 'aucune variante moins dense ne remplissait les conditions');
  } else {
    na.equal(rec.niveau, 'sous_reserve'); na.ok(elig.every((v) => !robuste(v)));
    na.ok(elig.every((v) => v.bilan!.marge_sur_ca_pct! <= ch.bilan!.marge_sur_ca_pct!), 'sous réserve ⇒ plus forte marge des éligibles');
    na.match(rec.texte, /SOUS RÉSERVE/); na.match(r.question_validation, /n’atteint pas la marge cible/);
  }
  na.ok(rec.texte.includes(enEuros(ch.bilan!.resultat_eur!)) && rec.texte.includes(enPct(ch.bilan!.marge_sur_ca_pct!)), 'le texte cite les chiffres du code');
  na.ok(rec.texte.includes(`${ch.surfaces!.logements} logements`));
  na.match(r.question_validation, new RegExp(`^Validez-vous la variante ${ch.code} comme programme de travail`));
  for (const v of r.variantes) if (v !== ch && v.disponible) na.match(rec.texte, new RegExp(`${v.code} écartée`));
}

Deno.test('FV1 — la recommandation ne contredit JAMAIS les chiffres (balayage prix × foncier × coût × stationnement)', () => {
  let n = 0; const niveaux = new Set<string>();
  for (const prix of [3500, 5500, 8000]) for (const f of [0, 100_000, 500_100, 1_500_000]) for (const cout of [1600, 2145, 2800]) for (const st of [null, STATIONNEMENT]) {
    const r = calculerTroisProgrammes({ ...REGLES, ...(st ? { stationnement: st } : {}), prix_vente_neuf_eur_m2: { valeur: prix, source: 't' }, foncier_eur: f ? { valeur: f, source: 't' } : null, cout_travaux_eur_m2_sdp: { valeur: cout, source: 't' } });
    if (f) verifierRecommandation(r); niveaux.add(r.recommandation.niveau); n++;
  }
  na.equal(n, 72); na.deepEqual([...niveaux].sort(), ['aucune', 'ferme', 'sous_reserve'], 'les trois issues sont couvertes');
});

Deno.test('FV1 — Ascain (cas réel) : stationnement de B et C non logeable → écartées ; A retenue SOUS RÉSERVE, l’écart au foncier est dit', () => {
  const r = calculerTroisProgrammes(ASCAIN);
  verifierRecommandation(r);
  na.equal(r.recommandation.variante, 'A'); na.equal(r.recommandation.niveau, 'sous_reserve');
  na.equal(r.variantes[1].risques_majeurs.length, 1); na.match(r.variantes[1].risques_majeurs[0], /42 places × 25 m² = 1 050 m² à loger, pour 775 m² libres/);
  na.match(r.recommandation.texte, /Même avec un terrain gratuit, cette variante n’atteint pas 18 % de marge/);
  // Sans règle de stationnement et terrain à 100 000 € : C est la moins dense qui atteint la cible → ferme.
  const f = calculerTroisProgrammes({ ...REGLES, ...ECO, foncier_eur: { valeur: 100_000, source: 'essai' } });
  verifierRecommandation(f);
  na.equal(f.recommandation.variante, 'C'); na.equal(f.recommandation.niveau, 'ferme');
  na.match(f.recommandation.texte, /A écartée : marge 13,5 % sous la cible ; B écartée : marge 15,4 % sous la cible/);
});

Deno.test('FV1 — répartition par typologie : déterministe, jamais au-dessus de la SHAB disponible', () => {
  for (const v of VARIANTES) for (const shab of [40, 100, 333.3, 958.8, 5000]) {
    const r = repartirTypologies(shab, v.mix);
    na.ok(r.shab_m2 <= shab + 1e-9); na.deepEqual(r, repartirTypologies(shab, v.mix));
  }
  na.equal(repartirTypologies(20, VARIANTES[0].mix).logements, 0);
  const petit = calculerTroisProgrammes({ ...REGLES, surface_terrain_m2: 100 });
  na.equal(petit.variantes[0].disponible, false, '100 m² × 40 % × 2 × 60 % = 48 m² de SDP : aucun logement de la variante A');
  na.match(petit.variantes[0].motif_indisponible!, /^non disponible : surface trop faible/);
});

Deno.test('FV1 — outil : schéma, refus sans surface, sortie avec consigne (aucun calcul du modèle, jamais « conforme »)', () => {
  na.equal(OUTIL_VARIANTES_PROGRAMME_DEF.name, 'comparer_trois_programmes');
  na.deepEqual(OUTIL_VARIANTES_PROGRAMME_DEF.input_schema.required, ['surface_terrain_m2']);
  na.ok(!('programmes' in OUTIL_VARIANTES_PROGRAMME_DEF.input_schema.properties));
  na.equal(executerComparerProgrammes({}).status, 'error');
  const s = executerComparerProgrammes(ASCAIN);
  na.equal(s.status, 'ok'); na.match(String(s.data!.consigne), /Ne refais aucun calcul/);
  na.ok(!/conforme/i.test(JSON.stringify(s)) || /N’écris jamais « conforme »/.test(String(s.data!.consigne)));
  na.ok(!/conforme/i.test(JSON.stringify({ ...s.data, consigne: '' })));
});

Deno.test('FV1 — intention : le scénario d’acceptation est reconnu (ORCH-3 ne le reconnaissait pas) ; pas de faux positif', () => {
  na.equal(demandeTroisProgrammes(SCENARIO), true);
  na.equal(demandeQueConstruire(SCENARIO), false, 'constat de l’audit : le parcours ORCH-3 ne voyait pas ce message');
  na.equal(demandeVariantes(SCENARIO), false);
  for (const ok of ['Compare 3 programmes sur ce terrain', 'propose-moi deux programmes', 'compare les programmes', 'le meilleur compromis entre rentabilité et qualité']) na.ok(demandeTroisProgrammes(ok), ok);
  for (const ko of ['Quel programme pour cette parcelle ?', 'montre-moi les variantes de façade', 'un programme de 12 logements', 'mon programme de travaux']) na.ok(!demandeTroisProgrammes(ko), ko);
  na.ok(suiteTroisProgrammes(calculerTroisProgrammes(ASCAIN).question_validation));
  na.match(consigneTroisProgrammes(), /PRIME sur la règle 4sexdecies-bis/);
});

Deno.test('FV1 — interrupteur ÉTEINT par défaut : aucun outil, registre éteint inchangé ; câblage d’index.ts', () => {
  na.equal(INTERRUPTEUR_VARIANTES_PROGRAMME, 'COPILOT_VARIANTES_PROGRAMME');
  na.deepEqual(outilsVariantesProgramme(() => undefined), []);
  na.deepEqual(outilsVariantesProgramme(() => 'oui'), []);
  na.equal(outilsVariantesProgramme(() => 'actif')[0], OUTIL_VARIANTES_PROGRAMME_DEF);
  na.equal(variantesProgrammeActif(() => 'actif'), true);
  na.ok(META_INTERRUPTEURS[OUTIL_VARIANTES_PROGRAMME], 'métadonnées hors META_COPILOT (registre éteint inchangé)');
  na.equal(META_COPILOT[OUTIL_VARIANTES_PROGRAMME], undefined);
  na.equal(META_INTERRUPTEURS[OUTIL_VARIANTES_PROGRAMME].cout.jetonsMimmoza, 0, 'gratuit (calcul pur)');
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(index, /\.\.\.outilsVariantesProgramme\(\(k\) => Deno\.env\.get\(k\)\),/);
  na.match(index, /if \(name === OUTIL_VARIANTES_PROGRAMME && variantesProgrammeActif\(\(k\) => Deno\.env\.get\(k\)\)\) return executerComparerProgrammes\(input\)/);
  const debut = index.indexOf('const availableTools = toolsForMode(mode)');
  na.match(index.slice(debut, index.indexOf(';', debut)), /agentDisponible\(ctx\.vertical\) \|\| tool\.name !== OUTIL_VARIANTES_PROGRAMME/);
  na.ok(index.indexOf('consigneTroisProgrammes()}') > index.indexOf('consigneConstruire(variantesDemandees)}'), 'consigne ajoutée après celle d’ORCH-3');
});
