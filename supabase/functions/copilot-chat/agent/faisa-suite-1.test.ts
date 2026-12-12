// supabase/functions/copilot-chat/agent/faisa-suite-1.test.ts
// FAISA-SUITE-1 (12/12/2026) — F-6 « un seul nombre de logements » (COPILOT_LOGEMENTS_UNIQUE) et F-4 « enchaînement de
// la variante choisie » (COPILOT_VARIANTE_RETENUE), tous deux ÉTEINTS par défaut.
// Rejeux SANS MODÈLE ni réseau sur les fixtures RÉELLES existantes : mission-m06-1 (Ascain AP0350 / AI0002, Lyon 3e
// EM0156, Bayonne BC0009 ; eteint-avant.json) et faisa-variantes-1 (synthèse d'urbanisme d'Ascain AP0350).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  INTERRUPTEUR_LOGEMENTS_UNIQUE, logementsParSurfaceMoyenne, logementsUniqueActif, mentionLogements, nombreLogementsUnique,
  RATIO_SHAB_SDP_REFERENCE, SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2, traceLogements,
} from '../../_shared/programme/nombreLogements.ts';
import { DEFAUTS_PROGRAMME, entreesDepuisProgramme } from '../../_shared/finance/bilan/programme.ts';
import { calculerBilanProgramme } from '../../_shared/finance/chatBilan.ts';
import { conceptionDepuisMission, demandeDossierProjetDepuisMission, type SortiesMission } from '../../_shared/projet/pontMission.ts';
import { CHAMP_SOURCES_TOUR, executerComparerProgrammesSources } from './variantes-sources.ts';
import { SURFACES_TYPOLOGIES } from './variantes-programme.ts';
import {
  appliquerVarianteRetenue, CHAMP_VARIANTE_RETENUE, conceptionAvecVarianteRetenue, consigneVarianteRetenue, INTERRUPTEUR_VARIANTE_RETENUE,
  lireChoixVariante, OUTILS_VARIANTE_RETENUE, programmeDonneDansLeMessage, resoudreVarianteRetenue, sortiesMissionAvecVariante,
  varianteDeLaQuestion, varianteRetenueActif, type VarianteRetenue,
} from './variante-retenue.ts';
import { logementsDuVolume, programmeVolume } from './studio.ts';
import { CAS, ICI, rejouer } from './__fixtures__/mission-m06-1/harnais.ts';

const RACINE = resolve(ICI, '../../../../../..');
const AVANT = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m06-1/eteint-avant.json', import.meta.url), 'utf8')).missions as Record<string, any>;
const ASCAIN = JSON.parse(readFileSync(new URL('./__fixtures__/faisa-variantes-1/urbanisme-64065000AP0350.json', import.meta.url), 'utf8'));
const DEMANDE = 'Propose trois programmes et sélectionne le meilleur compromis entre rentabilité et qualité architecturale.';
const PRIX = 'Je vise 5 500 €/m² en vente, le terrain est proposé à 400 000 €.';
const BANNIS = /\bconforme|purg[ée]|norme bancaire/i;
const env = (o: Record<string, string>) => (k: string) => o[k];
const ALLUME = env({ COPILOT_VARIANTES_PROGRAMME: 'actif', [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif' });
for (const k of [INTERRUPTEUR_LOGEMENTS_UNIQUE, INTERRUPTEUR_VARIANTE_RETENUE, 'COPILOT_VARIANTES_PROGRAMME']) delete process.env[k];

/** Sortie RÉELLE de l'outil sur Ascain AP0350 (règles lues par la synthèse figée ; prix et foncier écrits par l'utilisateur). */
const comparaison = () => {
  const entree = { prix_vente_neuf_eur_m2: { valeur: 5500, source: 'utilisateur' }, foncier_eur: { valeur: 400_000, source: 'utilisateur' } };
  const sortie = executerComparerProgrammesSources({ ...entree, [CHAMP_SOURCES_TOUR]: {
    sorties: [{ name: 'synthese_urbanisme', output: { status: 'ok', source: 'synthese_urbanisme', data: ASCAIN.synthese } }], textes_utilisateur: [DEMANDE, PRIX],
  } });
  na.equal(sortie.status, 'ok');
  return { entree: { ...entree, surface_terrain_m2: ASCAIN.synthese.enveloppe?.surface_terrain_m2 ?? 1487 }, sortie: sortie as any };
};
const question = (c: { sortie: any }) => String(c.sortie.data.question_validation);
const fil = (c: { sortie: any }, ...reponses: string[]) => [
  { role: 'user', texte: DEMANDE }, { role: 'assistant', texte: `Tableau…\n${question(c)}` },
  ...reponses.flatMap((t, i) => (i === 0 ? [{ role: 'user', texte: t }] : [{ role: 'assistant', texte: 'Programme retenu. Souhaitez-vous le bilan détaillé ?' }, { role: 'user', texte: t }])),
];
const retenue = (...reponses: string[]): VarianteRetenue | null => { const c = comparaison(); return resoudreVarianteRetenue(c.sortie, fil(c, ...reponses), c.entree); };

/* ───────────────────────── F-6 : un seul nombre de logements ───────────────────────── */

Deno.test('FS1 · interrupteurs : seule la valeur exacte « actif » allume ; la variante retenue exige aussi l’outil des variantes', () => {
  na.equal(logementsUniqueActif(() => undefined), false);
  na.equal(logementsUniqueActif(env({ [INTERRUPTEUR_LOGEMENTS_UNIQUE]: 'Actif' })), false);
  na.equal(logementsUniqueActif(env({ [INTERRUPTEUR_LOGEMENTS_UNIQUE]: 'actif' })), true);
  na.equal(varianteRetenueActif(() => undefined), false);
  na.equal(varianteRetenueActif(env({ [INTERRUPTEUR_VARIANTE_RETENUE]: 'actif' })), false, 'outil des variantes éteint : rien à retenir');
  na.equal(varianteRetenueActif(env({ [INTERRUPTEUR_VARIANTE_RETENUE]: 'oui', COPILOT_VARIANTES_PROGRAMME: 'actif' })), false);
  na.equal(varianteRetenueActif(ALLUME), true);
  na.equal(varianteRetenueActif(), false, 'environnement du test : éteint');
});

Deno.test('FS1 · F-6 : le moteur de bilan calcule son nombre par défaut au SEUL endroit, résultat identique à avant sur 1 à 30 000 m² de SDP', () => {
  na.equal(SURFACE_MOYENNE_LOGEMENT_REFERENCE_M2, DEFAUTS_PROGRAMME.surfaceMoyenneLogementM2.valeur);
  na.equal(RATIO_SHAB_SDP_REFERENCE, DEFAUTS_PROGRAMME.ratioShabSdp.valeur);
  for (let sdp = 1; sdp <= 30_000; sdp += 7) {
    const moteur = entreesDepuisProgramme({ sdpM2: sdp, foncierEur: null }).programme;
    na.equal(moteur.logements, Math.max(1, Math.floor(moteur.shab_m2 / 62)), `formule historique, SDP ${sdp}`);
    const u = nombreLogementsUnique({ sdpM2: sdp })!;
    na.equal(u.logements, moteur.logements, `SDP ${sdp}`);
    na.equal(u.shab_m2, moteur.shab_m2, `SHAB, SDP ${sdp}`);
  }
  na.equal(logementsParSurfaceMoyenne(10, 62), 1, 'au moins un logement (comme avant)');
  na.equal(entreesDepuisProgramme({ sdpM2: 1190, foncierEur: null, surfaceMoyenneLogementM2: 50 }).programme.logements, nombreLogementsUnique({ sdpM2: 1190, surfaceMoyenneM2: 50 })!.logements);
});

Deno.test('FS1 · F-6 : priorité typologies > nombre déclaré > surface moyenne ; trace complète (source, formule, hypothèse) ; rien sans donnée', () => {
  na.equal(nombreLogementsUnique({}), null, 'aucune surface, aucun nombre : null, jamais de valeur de remplacement');
  const t = nombreLogementsUnique({ sdpM2: 952, shabM2: 745, typologies: { T2: 3, T3: 5, T4: 3 }, variante: 'B', declare: { nombre: 40 } })!;
  na.equal(t.logements, 11); na.equal(t.origine, 'variante_retenue'); na.equal(t.formule, '3 T2 + 5 T3 + 3 T4');
  na.match(t.hypothese, /surface moyenne constatée 67,7 m² SHAB/);
  na.equal(nombreLogementsUnique({ sdpM2: 952, typologies: { T2: 3 } })!.origine, 'typologies');
  const d = nombreLogementsUnique({ sdpM2: 1190, declare: { nombre: 14 } })!;
  na.equal(d.logements, 14); na.equal(d.origine, 'declare'); na.match(d.hypothese, /72,3 m² SHAB/);
  const s = nombreLogementsUnique({ sdpM2: 1190 })!;
  na.equal(s.origine, 'surface_moyenne'); na.equal(s.formule, '⌊1 011,5 m² SHAB ÷ 62 m²⌋'); na.match(s.hypothese, /\[H\].*62 m² SHAB/);
  na.match(mentionLogements(s), /^16 logements — ⌊1 011,5 m² SHAB ÷ 62 m²⌋ ; source : surface de plancher × 0,85 .* ; hypothèse : \[H\]/);
  na.deepEqual(Object.keys(traceLogements(s)), ['nombre', 'origine', 'source', 'formule', 'hypothese', 'surface_moyenne_m2']);
});

Deno.test('FS1 · F-6 : parcelles de référence — M06 (fixture figée) et la règle unique donnent le même nombre ; Lyon 3e et Bayonne : aucun nombre nulle part (règles non lues)', () => {
  for (const cle of ['ascain-AP0350', 'ascain-AI0002']) {
    const m06 = AVANT[cle].donneesLivrees.M06;
    const u = nombreLogementsUnique({ sdpM2: m06.sdp_m2 })!;
    na.equal(u.logements, m06.logements, cle); na.equal(u.shab_m2, m06.shab_m2, cle);
  }
  for (const cle of ['lyon3-EM0156', 'bayonne-BC0009']) na.equal(AVANT[cle].donneesLivrees?.M06 ?? null, null, `${cle} : M06 non livré sans saisie → aucun nombre de logements à comparer`);
});

Deno.test('FS1 · F-6 : M06 ALLUMÉ porte la trace du nombre (même nombre) ; ÉTEINT : clé absente', async () => {
  const c = CAS().find((x) => x.cle === 'ascain-AP0350')!;
  const eteint = await rejouer(RACINE, c);
  na.ok(!('logements_trace' in (eteint.m06 as any)));
  process.env[INTERRUPTEUR_LOGEMENTS_UNIQUE] = 'actif';
  try {
    const allume = await rejouer(RACINE, c);
    const m06: any = allume.m06;
    na.equal(m06.logements, eteint.m06!.logements, 'le nombre ne change pas');
    na.equal(m06.logements_trace.nombre, m06.logements);
    na.equal(m06.logements_trace.origine, 'surface_moyenne');
    na.match(m06.logements_trace.hypothese, /62 m² SHAB/);
    const reste = Object.fromEntries(Object.entries(m06).filter(([k]) => k !== 'logements_trace'));
    na.deepEqual(reste, eteint.m06, 'rien d’autre ne change');
  } finally { delete process.env[INTERRUPTEUR_LOGEMENTS_UNIQUE]; }
});

Deno.test('FS1 · F-6 : volume du Dossier 3D — éteint : nombre d’avant (null rendu) ; allumé : nombre du programme s’il est atteint, sinon règle unique sur la SDP du volume', () => {
  const on = env({ [INTERRUPTEUR_LOGEMENTS_UNIQUE]: 'actif' });
  na.equal(logementsDuVolume({ sdpM2: 1190, programmeAtteint: true }, { logements: 16 }, () => undefined), null);
  const atteint = logementsDuVolume({ sdpM2: 1190, programmeAtteint: true }, { logements: 16 }, on)!;
  na.equal(atteint.logements, 16); na.equal(atteint.origine, 'declare');
  na.equal(Math.floor(1190 / 70), 17, 'règle d’avant sur la même SDP : un logement de plus que M06');
  const libre = logementsDuVolume({ sdpM2: 1190, programmeAtteint: null }, { logements: null }, on)!;
  na.equal(libre.logements, 16); na.equal(libre.origine, 'surface_moyenne');
  na.equal(logementsDuVolume({ sdpM2: 800, programmeAtteint: false }, { logements: 16 }, on)!.logements, nombreLogementsUnique({ sdpM2: 800 })!.logements, 'programme non atteint : capacité du volume');
});

/* ───────────────────────── F-4 : variante retenue ───────────────────────── */

Deno.test('FS1 · F-4 : lecture du choix — accord simple = variante de la question ; lettre + verbe = cette variante ; refus, question, correction = rien', () => {
  const q = 'Validez-vous la variante B comme programme de travail (11 logements, 952 m² de SDP) ? Vous pouvez aussi retenir une autre variante…';
  na.equal(varianteDeLaQuestion(q), 'B');
  for (const t of ['Oui', 'oui, je valide', 'OK', 'D’accord', 'Je valide.', 'Parfait, on part là-dessus', 'je confirme']) na.deepEqual(lireChoixVariante(t, q), { code: 'B', mode: 'recommandation_validee' }, t);
  for (const [t, code] of [['Je retiens la variante C', 'C'], ['je préfère la A', 'A'], ['Non, je prends la C', 'C'], ['variante A', 'A'], ['Partons sur le programme C', 'C'], ['Plutôt la A', 'A']] as const) {
    na.deepEqual(lireChoixVariante(t, q), { code, mode: 'choix_explicite' }, t);
  }
  na.deepEqual(lireChoixVariante('oui, la B', q), { code: 'B', mode: 'recommandation_validee' });
  for (const t of ['Non', 'non merci', 'Pas encore', 'Pourquoi la B ?', 'Et si le terrain coûtait 300 000 € ?', 'Oui mais corrige le prix de vente à 6 000 €', 'Recalcule la variante C avec un prix de 6 000 €', 'Quelle est la marge de la A ?', '', 'x'.repeat(500)]) {
    na.equal(lireChoixVariante(t, q), null, t);
  }
  na.equal(lireChoixVariante('oui', 'Souhaitez-vous le bilan détaillé ?'), null, 'un « oui » à une autre question ne retient rien');
  na.deepEqual(lireChoixVariante('Finalement je retiens la variante C', 'Souhaitez-vous le bilan ?'), { code: 'C', mode: 'choix_explicite' });
  na.equal(lireChoixVariante('variante C', 'Souhaitez-vous le bilan ?'), null, 'lettre seule hors question de validation : pas un choix');
});

Deno.test('FS1 · F-4 : variante retenue relue dans la sortie CONSERVÉE de l’outil (Ascain AP0350) — programme, nombre de logements tracé', () => {
  const c = comparaison();
  const reco = varianteDeLaQuestion(question(c));
  na.ok(reco, 'la sortie réelle pose la question de validation');
  const v = resoudreVarianteRetenue(c.sortie, fil(c, 'oui'), c.entree)!;
  na.equal(v.code, reco); na.equal(v.mode, 'recommandation_validee');
  const src = c.sortie.data.variantes.find((x: any) => x.code === v.code);
  na.deepEqual(v.programme, { ...src.programme_studio }, 'programme = programme_studio de l’outil, sans recopie par le modèle');
  na.equal(v.logements.logements, src.surfaces.logements);
  na.equal(v.logements.origine, 'variante_retenue');
  na.equal(v.surface_terrain_m2, c.entree.surface_terrain_m2);
  // Même résultat depuis `data` seul (forme relue du tour) ; choix explicite d'une autre variante.
  na.deepEqual(resoudreVarianteRetenue(c.sortie.data, fil(c, 'oui'), c.entree), v);
  const b = retenue('Je retiens la variante B')!;
  na.equal(b.code, 'B'); na.equal(b.mode, 'choix_explicite');
  na.deepEqual(b.programme.typologies, { T2: 3, T3: 5, T4: 3 });
  na.equal(b.programme.nb_logements, 11); na.equal(b.programme.sdp_cible_m2, 952); na.equal(b.programme.shab_cible_m2, 745);
  na.equal(b.programme.shab_cible_m2, 3 * SURFACES_TYPOLOGIES.T2 + 5 * SURFACES_TYPOLOGIES.T3 + 3 * SURFACES_TYPOLOGIES.T4, 'Σ surfaces des logements = SHAB vendue');
  na.match(b.source, /variante B de comparer_trois_programmes \(choisie par l’utilisateur\)/);
});

Deno.test('FS1 · F-4 : rien n’est retenu sans choix, après un refus, sur une sortie en erreur ou une variante non disponible ; le dernier choix l’emporte ; une comparaison refaite annule le choix', () => {
  const c = comparaison();
  na.equal(resoudreVarianteRetenue(c.sortie, fil(c), c.entree), null, 'question posée, pas encore de réponse');
  na.equal(retenue('non'), null);
  na.equal(retenue('Et si le terrain coûtait 300 000 € ?'), null);
  na.equal(resoudreVarianteRetenue({ status: 'error', message: 'x' }, fil(c, 'oui')), null);
  na.equal(resoudreVarianteRetenue(null, fil(c, 'oui')), null);
  na.equal(resoudreVarianteRetenue(c.sortie, [{ role: 'user', texte: 'oui' }]), null, 'aucune question de validation dans le fil');
  const indispo = JSON.parse(JSON.stringify(c.sortie));
  for (const x of indispo.data.variantes) { x.disponible = false; x.programme_studio = null; }
  na.equal(resoudreVarianteRetenue(indispo, fil(c, 'oui')), null, 'variante non chiffrable : jamais de programme inventé');
  na.equal(retenue('oui', 'Finalement je retiens la variante C')!.code, 'C');
  na.equal(retenue('Je retiens la variante A', 'oui')!.code, 'A', 'un « oui » à une autre question ne change pas la variante');
  const refait = [...fil(c, 'Je retiens la variante A'), { role: 'assistant', texte: `Nouveau tableau…\n${question(c)}` }, { role: 'user', texte: 'Merci, je regarde.' }];
  na.equal(resoudreVarianteRetenue(c.sortie, refait, c.entree), null, 'comparaison refaite : le choix d’avant ne vaut plus');
  // Incohérence nombre / typologies dans la sortie : rien n'est retenu.
  const faux = JSON.parse(JSON.stringify(c.sortie));
  faux.data.variantes.find((x: any) => x.code === 'B').programme_studio.nb_logements = 12;
  na.equal(resoudreVarianteRetenue(faux, fil(c, 'Je retiens la variante B')), null);
});

Deno.test('FS1 · F-4 : bilan — le serveur pose SDP, SHAB et logements de la variante ; le moteur ne recalcule plus ⌊SHAB ÷ 62⌋ ; provenance « outil » et source dite', () => {
  const b = retenue('Je retiens la variante B')!;
  const duModele = { sdp_m2: 952, prix_vente_m2_eur: 5500, foncier_eur: 400_000, ratio_shab_sdp: 0.9, [CHAMP_VARIANTE_RETENUE]: { source: 'forgé par le modèle' } };
  const pose = appliquerVarianteRetenue('calculer_bilan_financier', duModele, b, 'Fais le bilan détaillé');
  na.equal(pose.sdp_m2, 952); na.equal(pose.surface_habitable_m2, 745); na.equal(pose.nombre_logements, 11);
  na.ok(!('ratio_shab_sdp' in pose)); na.equal(pose.titre, `Programme B — ${b.nom}`);
  na.notEqual((pose[CHAMP_VARIANTE_RETENUE] as any).source, 'forgé par le modèle');
  const avant: any = calculerBilanProgramme({ sdp_m2: 952, prix_vente_m2_eur: 5500, foncier_eur: 400_000 });
  const apres: any = calculerBilanProgramme(pose);
  na.equal(avant.data.programme.logements, 13, 'avant : le moteur réestime ⌊809,2 ÷ 62⌋ sur la SDP seule');
  na.equal(apres.data.programme.logements, 11, 'après : le nombre de la variante');
  na.equal(apres.data.programme.shab_m2, 745);
  const h = apres.data.hypotheses_detail.find((x: any) => x.cle === 'nombreLogements');
  na.equal(h.provenance, 'outil'); na.match(h.source, /variante B retenue par l’utilisateur .* 3 T2 \+ 5 T3 \+ 3 T4/);
  // Même bilan que la variante de l'outil (un seul chiffre d'affaires pour un même programme).
  const c = comparaison();
  const vB = c.sortie.data.variantes.find((x: any) => x.code === 'B');
  na.equal(apres.data.recettes_eur, vB.bilan.ca_ht_eur);
  na.equal(apres.data.resultat_eur, vB.bilan.resultat_eur);
  if (process.env.FS1_MESURE) console.log('MESURE', JSON.stringify({ avant: [avant.data.recettes_eur, avant.data.cout_total_eur, avant.data.resultat_eur, avant.data.marge_sur_ca_pct], apres: [apres.data.recettes_eur, apres.data.cout_total_eur, apres.data.resultat_eur, apres.data.marge_sur_ca_pct] }));
  // Sans variante retenue : entrée du modèle inchangée, clé réservée retirée, bilan identique à avant.
  const sans = appliquerVarianteRetenue('calculer_bilan_financier', duModele, null, '');
  const attendu = Object.fromEntries(Object.entries(duModele).filter(([k]) => k !== CHAMP_VARIANTE_RETENUE));
  na.deepEqual(sans, attendu);
  // Champ nul : mêmes chiffres, mêmes hypothèses (seul l'écho de l'entrée porte la clé).
  const sansEcho = (o: unknown) => JSON.parse(JSON.stringify(o, (k, v) => (k === CHAMP_VARIANTE_RETENUE ? undefined : v)));
  na.deepEqual(sansEcho(calculerBilanProgramme({ sdp_m2: 952, prix_vente_m2_eur: 5500, foncier_eur: 400_000, [CHAMP_VARIANTE_RETENUE]: null })), sansEcho(avant), 'champ nul : sortie identique');
  // Mode déclaré (sans SDP) non touché ; programme donné par l'utilisateur dans le message : ses valeurs priment.
  na.deepEqual(appliquerVarianteRetenue('calculer_bilan_financier', { recettes_eur: 3_000_000, base_montants: 'HT' }, b, ''), { recettes_eur: 3_000_000, base_montants: 'HT' });
  na.equal(programmeDonneDansLeMessage('Refais le bilan avec 20 logements', b), true);
  na.equal(programmeDonneDansLeMessage('Bilan sur 1 500 m² de SDP', b), true);
  na.equal(programmeDonneDansLeMessage('Bilan des 11 logements, 952 m² de SDP', b), false);
  na.deepEqual(appliquerVarianteRetenue('calculer_bilan_financier', { sdp_m2: 1500 }, b, 'Bilan sur 1 500 m² de SDP'), { sdp_m2: 1500 });
});

Deno.test('FS1 · F-4 : étude de marché (type du projet) et Dossier 3D (programme de la conception remplacé pour le calcul, même terrain seulement)', () => {
  const b = retenue('Je retiens la variante B')!;
  na.deepEqual([...OUTILS_VARIANTE_RETENUE].sort(), ['calculer_bilan_financier', 'get_dvf_comparables', 'studio_preparer_3d']);
  na.deepEqual(appliquerVarianteRetenue('get_dvf_comparables', { lat: 43.3, lon: -1.6 }, b), { lat: 43.3, lon: -1.6, typeProjet: 'collectif' });
  na.deepEqual(appliquerVarianteRetenue('get_dvf_comparables', { typeProjet: 'mixte' }, b), { typeProjet: 'mixte' }, 'un type déjà donné n’est pas écrasé');
  na.deepEqual(appliquerVarianteRetenue('get_parcel_plu', { idu: 'x', [CHAMP_VARIANTE_RETENUE]: 1 }, b), { idu: 'x' }, 'autre outil : inchangé');
  const entree = appliquerVarianteRetenue('studio_preparer_3d', { idu: '64065000AP0350' }, b);
  na.deepEqual((entree[CHAMP_VARIANTE_RETENUE] as any).programme, b.programme);
  const fiche = { id: 'c1', idu: '64065000AP0350', programme: { nb_logements: 16, typologies: {}, shab_cible_m2: 1011.5, sdp_cible_m2: 1190, gabarit: 'R+1', stationnement: null, toiture: 'pentes' }, parcelle: { surface_m2: 1487 } };
  const eteint = conceptionAvecVarianteRetenue(fiche, entree, () => undefined);
  na.equal(eteint.conception, fiche, 'éteint : MÊME objet, même si le champ est présent'); na.equal(eteint.note, null);
  na.equal(conceptionAvecVarianteRetenue(fiche, { idu: 'x' }, ALLUME).conception, fiche, 'allumé sans variante : même objet');
  const allume = conceptionAvecVarianteRetenue(fiche, entree, ALLUME);
  na.deepEqual(allume.conception.programme, { ...b.programme, toiture: 'pentes' });
  na.equal(programmeVolume(allume.conception.programme).logements, 11, 'le volume vise les logements de la variante');
  na.equal(programmeVolume(fiche.programme).logements, 16);
  na.match(String(allume.note), /variante B .* 11 logements, 952 m² de SDP/);
  na.equal(fiche.programme.nb_logements, 16, 'la fiche de conception n’est pas modifiée');
  const autre = conceptionAvecVarianteRetenue({ ...fiche, parcelle: { surface_m2: 2283 } }, entree, ALLUME);
  na.equal(autre.conception.programme, fiche.programme, 'autre terrain : programme de la fiche conservé');
  na.match(String(autre.note), /NON appliquée .* 1 487 m².* 2 283/);
});

Deno.test('FS1 · F-4 : pont mission → Studio — le dossier porte SDP, SHAB et logements de la variante retenue (M06 marqué) ; M06 non livré : rien', () => {
  const b = retenue('Je retiens la variante B')!;
  const d = AVANT['ascain-AP0350'].donneesLivrees;
  const s: SortiesMission = { lignes: ['M01', 'M03', 'M06'].map((code) => ({ code, statut: 'livre' })), donnees: d };
  const avant = demandeDossierProjetDepuisMission(s);
  na.ok(avant.ok); if (!avant.ok) return;
  na.deepEqual((avant.demande.params.entree as any).programme, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  const s2 = sortiesMissionAvecVariante(s, b);
  const apres = demandeDossierProjetDepuisMission(s2);
  na.ok(apres.ok); if (!apres.ok) return;
  na.deepEqual((apres.demande.params.entree as any).programme, { sdp_m2: 952, shab_m2: 745, logements: 11 });
  na.deepEqual({ ...(apres.demande.params.entree as any), programme: null }, { ...(avant.demande.params.entree as any), programme: null }, 'seul le programme change');
  const k = conceptionDepuisMission(s2);
  na.ok(k.ok); if (k.ok) na.equal((k.champs.programme as any).nb_logements, 11);
  na.equal((s2.donnees.M06 as any).variante_retenue, 'B');
  na.equal((s.donnees.M06 as any).logements, 16, 'sorties d’origine non modifiées');
  const sansM06: SortiesMission = { lignes: [{ code: 'M01', statut: 'livre' }], donnees: { M01: d.M01 } };
  na.equal(sortiesMissionAvecVariante(sansM06, b), sansM06);
});

Deno.test('FS1 · F-4 : consigne — un seul nombre à citer, programme posé par le serveur, jamais « conforme » ; raccordement présent dans la boucle du chat', () => {
  const b = retenue('Je retiens la variante B')!;
  const t = consigneVarianteRetenue(b);
  na.match(t, /variante B .* 11 logements \(3 T2 \+ 5 T3 \+ 3 T4\), 952 m² de SDP, 745 m² de SHAB vendue/);
  na.match(t, /Jamais un autre nombre pour ce programme/);
  na.match(t, /Le SERVEUR pose ce programme/);
  na.ok(!BANNIS.test(t)); na.ok(!BANNIS.test(JSON.stringify(b)));
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  na.match(index, /OUTILS_VARIANTE_RETENUE\.has\(tu\.name\) \? appliquerVarianteRetenue\(tu\.name, tu\.input, varianteDuFil, userText\)/);
  na.match(index, /if \(varianteDuFil\) system = `\$\{system\}\\n\\n\$\{consigneVarianteRetenue\(varianteDuFil\)\}`/);
  na.match(index, /varianteRetenueActif\(\(k\) => Deno\.env\.get\(k\)\) && agentDisponible\(ctx\.vertical\) && conversationIdTour \? await derniereComparaisonProgrammes/);
});
