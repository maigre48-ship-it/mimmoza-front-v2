// supabase/functions/_shared/urbanisme/raccordementChiffres.test.ts — PARCOURS-INTEGRATION-2 : raccordement des valeurs
// chiffrées LUES (URBA-CHIFFRES-1) — regles.ts (« H ≤ 9 m »), enveloppe.ts (plafond arrondi vers le bas), lecture sans
// confiance, niveaux / emprise lus, gabarit du moteur et contrôle, champ `alertesGabarit` du bloc.
// Données : synthèses RÉELLES rejouées (fixtures/parcours-integration-2, collecte du 02/12/2026 : Ascain AP0350, Lyon
// EM0156) ; phrases « H ≤ 9 m » FICTIVES (marquées) ; gabarit du moteur RECONSTITUÉ du journal PARCOURS-MOTEUR-1 (Studio
// 081dee1 : Ascain R+1, 42,5 × 14 m, hauteur MESURÉE 7,44 m).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/raccordementChiffres.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { extraireRegles, type PageLue } from './regles.ts';
import { calculerEnveloppe } from './enveloppe.ts';
import { chiffresUrbanisme, controlerGabarit } from './chiffres.ts';
import { construireSynthese } from './synthese.ts';
import { FICTIF, pagesAscainUC, texteMarque } from './fixtures/jeux.ts';
import {
  alertesAffichees, blocControleGabarit, chiffresDeDonnees, empriseDepuisChiffres, gabaritDepuisMoteur, hauteurNonChiffree,
  markdownControle, niveauxDepuisChiffres, questionHauteurNonChiffree,
} from './raccordementChiffres.ts';
import { validerBloc } from '../conversation/blocs.ts';

const FX = new URL('./fixtures/parcours-integration-2/', import.meta.url);
const lire = (n: string) => JSON.parse(readFileSync(new URL(n, FX), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const ASCAIN = lire('synthese-ascain-AP0350.json');
const LYON = lire('synthese-lyon-EM0156.json');
const RE_CONFORME = /\bconformes?\b/i;
const doc = { libelle: 'règlement FICTIF (test)', url: null };
/** Phrases FICTIVES (formulations symboliques) dans un article de hauteur. */
const pagesSymbole = (phrase: string): PageLue[] => [{ page: 12, texte: `ARTICLE UB 10 - Hauteur des constructions\n\nLa hauteur des constructions se mesure à partir du terrain naturel avant travaux, les ouvrages techniques, cheminées et autres superstructures étant exclus du calcul. ${phrase}\n` }];
/** Gabarit du moteur, Ascain AP0350 (journal PARCOURS-MOTEUR-1, Studio 081dee1) : R+1, 42,5 × 14 m, 7,44 m mesurés. */
export const MOTEUR_ASCAIN = {
  statut: 'termine',
  donnees: {
    dossierProjet: {
      gabarit: { contrat: 'mimmozia.gabarit-studio', version: 1, volumes: [{ nom: 'Immeuble', type: 'collectif', niveaux: 2, etages: 1, longueurM: 42.5, largeurM: 14, empriseM2: 595, sdpM2: 1190, hauteurIndicativeM: 7.44 }], commandes: [], programme: {} },
      maquette: { sdpM2: 1190, shabM2: 944.95, logementsEstimes: 16, surfaceMoyenneM2: 57.8, logementsDessines: 15, hauteurM: 7.44 },
    },
  },
};

test('regles.ts : « H ≤ 9 m » et « Hmax = 12 m » lus seulement avec lectureSymboles (interrupteur) ; sans : extraction d’avant', () => {
  for (const [phrase, v] of [['H ≤ 9 m.', 9], ['Hmax = 12 m.', 12], ['H max : 10,5 mètres.', 10.5]] as const) {
    const avant = extraireRegles({ pages: pagesSymbole(phrase), zone: 'UB', document: doc });
    assert.equal(avant.regles.find((r) => r.cle === 'hauteur_max_m'), undefined, `sans l’option, « ${phrase} » n’est pas lu (comportement d’avant)`);
    const apres = extraireRegles({ pages: pagesSymbole(phrase), zone: 'UB', document: doc, lectureSymboles: true });
    const h = apres.regles.find((r) => r.cle === 'hauteur_max_m');
    assert.equal(h?.valeur, v, phrase); assert.equal(h?.statut, 'extraite'); assert.equal(h?.citation.page, 12);
    // chiffres.ts reconnaît alors une règle extraite (et non plus une lecture complémentaire).
    const c = chiffresUrbanisme({ regles: apres.regles, non_resolues: apres.non_resolues, pages: pagesSymbole(phrase), document: doc });
    assert.equal(c.hauteur_max_m?.valeur, v); assert.equal(c.hauteur_max_m?.origine, 'regle_extraite');
  }
  // Exception (« toutefois ») : ni plus ni moins qu'une hauteur écrite en toutes lettres (règle alternative).
  const exc = extraireRegles({ pages: pagesSymbole('Toutefois, pour les équipements publics, H ≤ 15 m.'), zone: 'UB', document: doc, lectureSymboles: true });
  assert.notEqual(exc.regles.find((r) => r.cle === 'hauteur_max_m')?.statut, 'extraite');
  // Ascain réel : aucune formulation symbolique, extraction identique avec ou sans l'option.
  const a = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: doc });
  const b = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: doc, lectureSymboles: true });
  assert.deepEqual(b, a);
});

test('enveloppe.ts : plafond d’emprise arrondi au m² INFÉRIEUR avec l’interrupteur (594,8 → 594), au plus proche sans (595, inchangé)', () => {
  const r = extraireRegles({ pages: pagesAscainUC(), zone: 'UC', document: doc }).regles;
  const geo = null;
  const avant = calculerEnveloppe({ regles: r, surface_m2: 1487, geometrie: geo });
  const apres = calculerEnveloppe({ regles: r, surface_m2: 1487, geometrie: geo, arrondiPlafondBas: true });
  assert.equal(avant.emprise_max_m2, 595, 'ancien arrondi conservé par défaut (enveloppe-urba3.test.ts le fige)');
  assert.equal(apres.emprise_max_m2, 594);
  assert.ok(apres.emprise_max_m2! <= 1487 * 0.4, 'jamais au-dessus de la règle');
  assert.ok(apres.hypotheses.some((h) => /arrondis au m² inférieur/.test(h)));
  // Synthèse : seulement avec `urbaChiffres` (lu par plu-reglement-v1 dans COPILOT_URBA_CHIFFRES).
  const e = { dateConsultation: '2026-12-09T12:00:00.000Z', point: { lat: 43.35, lon: -1.62, idu: '64065000AB0001' }, zonage: FICTIF.zonage('UC', '64065_PLU_20170712'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(pagesAscainUC()), { zone: 'UC', idurba: '64065_PLU_20170712', du_type: 'PLU', date: '2017-07-12', url: null }), parcelle: { surface_m2: 1487, geometrie: geo } };
  assert.equal(construireSynthese(e).enveloppe?.emprise_max_m2, 595);
  assert.equal(construireSynthese({ ...e, urbaChiffres: true }).enveloppe?.emprise_max_m2, 594);
  // Rejeu réel (fixture, interrupteur allumé) : 594 m², SDP 1 188 m².
  const env = ASCAIN.synthese.enveloppe as Record<string, unknown>;
  assert.equal(env.emprise_max_m2, 594); assert.equal(env.surface_plancher_brute_m2, 1188);
});

test('lecture sans confiance : `chiffres` d’une autre version ou mal formé → null ; champ sans valeur ramené à null', () => {
  const c = ASCAIN.synthese.chiffres;
  assert.ok(chiffresDeDonnees(c));
  assert.equal(chiffresDeDonnees(null), null);
  assert.equal(chiffresDeDonnees({ ...(c as object), version: 'autre' }), null);
  assert.equal(chiffresDeDonnees({ ...(c as object), non_chiffres: 'x' }), null);
  const abime = chiffresDeDonnees({ ...(c as object), hauteur_max_m: { valeur: '7', source: {} } })!;
  assert.equal(abime.hauteur_max_m, null, 'jamais de valeur fabriquée');
});

test('Ascain (réel) : niveaux tirés des valeurs lues (7 m ÷ 3 m → 2), emprise 40 % × 1 487 m² → 594 m² (arrondi bas)', () => {
  const c = chiffresDeDonnees(ASCAIN.synthese.chiffres)!;
  const n = niveauxDepuisChiffres(c, 3)!;
  assert.equal(n.niveaux, 2); assert.equal(n.hauteur_m, 7);
  assert.match(n.lu, /7 m.*Article UC 10, p\. 28/); assert.deepEqual(n.references, ['Article UC 10, p. 28']);
  const e = empriseDepuisChiffres(c, 1487)!;
  assert.equal(e.emprise_m2, 594); assert.match(e.source, /Article UC 9, p\. 28/);
  assert.equal(hauteurNonChiffree(c), null);
});

test('Lyon 3e (réel) : hauteur NON chiffrée « valeur reportée au document graphique » (§ 2.5, p. 411) → question avec le motif ; implantation sur limite lue', () => {
  const c = chiffresDeDonnees(LYON.synthese.chiffres)!;
  assert.equal(niveauxDepuisChiffres(c, 3), null);
  const nc = hauteurNonChiffree(c)!;
  assert.match(nc.raison, /document graphique/); assert.equal(nc.page, 411); assert.match(String(nc.article), /2\.5/);
  const q = questionHauteurNonChiffree(nc);
  assert.match(q, /document graphique/); assert.match(q, /p\. 411/); assert.match(q, /quel nombre de niveaux/);
  assert.equal(c.recul_limites_m?.type, 'implantation_sur_limite'); assert.equal(c.recul_limites_m?.valeur, 0); assert.equal(c.recul_limites_m?.source.page, 407);
  assert.equal(c.recul_voie_m?.valeur, 0); assert.equal(c.recul_voie_m?.source.page, 405);
  assert.equal(empriseDepuisChiffres(c, 4696), null, 'emprise non réglementée sauf document graphique : rien de déduit');
});

test('gabarit du moteur Ascain (R+1, 7,44 m mesurés, 595 m², retrait 3 m transmis) : dépassements à vérifier — hauteur 7 m (UC 10) et prospect (H − 3) → 4,44 m', () => {
  const c = chiffresDeDonnees(ASCAIN.synthese.chiffres)!;
  const g = gabaritDepuisMoteur(MOTEUR_ASCAIN, { surfaceTerrainM2: 1487, reculs: { limites_m: 3 } })!;
  assert.deepEqual(g.gabarit, { niveaux: 2, hauteur_totale_m: 7.44, emprise_m2: 595, surface_terrain_m2: 1487, recul_limites_m: 3, reference_hauteur: 'point_le_plus_haut' });
  assert.match(g.description, /R\+1, 42,5 × 14 m, 7,44 m mesurés/);
  const k = controlerGabarit(c, g.gabarit);
  const dep = k.alertes.filter((a) => a.nature === 'depassement_a_verifier');
  assert.deepEqual(dep.map((a) => a.champ).sort(), ['emprise_max_pct', 'hauteur_max_m', 'recul_limites_m']);
  assert.match(dep.find((a) => a.champ === 'hauteur_max_m')!.message, /7,44 m mesurés > 7 m à l'égout du toit ou à l'acrotère \(Article UC 10, p\. 28\)/);
  const p = dep.find((a) => a.champ === 'recul_limites_m')!;
  assert.equal(p.valeur_reglement, 4.44); assert.match(p.message, /limite la hauteur à 6 m/);
  assert.ok(k.alertes.some((a) => a.champ === 'recul_voie_m' && a.nature === 'non_controle'));
  // Recul non transmis : non supposé (non contrôlé), jamais 0 m inventé.
  const sansRecul = controlerGabarit(c, gabaritDepuisMoteur(MOTEUR_ASCAIN, { surfaceTerrainM2: 1487 })!.gabarit);
  assert.equal(sansRecul.alertes.find((a) => a.champ === 'recul_limites_m')?.nature, 'non_controle');
  // Affichage : Markdown + bloc « contraintes réglementaires » avec alertesGabarit, validé ; jamais « conforme ».
  const md = markdownControle(k, g.description);
  assert.match(md, /Dépassement à vérifier/); assert.ok(!RE_CONFORME.test(md));
  const bloc = blocControleGabarit(ASCAIN.bloc, k, g.description)!;
  assert.equal(bloc.regles.length, 0, 'aucune règle recopiée');
  const v = validerBloc(JSON.parse(JSON.stringify(bloc))).bloc;
  assert.equal(v.type, 'contraintes_reglementaires', JSON.stringify(v));
  assert.equal((v as typeof bloc).alertesGabarit?.alertes.filter((a) => a.nature === 'depassement_a_verifier').length, 3);
  assert.equal(blocControleGabarit(null, k, 'x'), null, 'sans bloc M03 : aucun en-tête inventé');
  // Résultat moteur sans gabarit lisible : null.
  assert.equal(gabaritDepuisMoteur({ donnees: { dossierProjet: {} } }, { surfaceTerrainM2: 1487 }), null);
});

test('blocs.ts : alertesGabarit facultatif — absent = bloc d’avant ; clé inconnue, nature inconnue, « conforme » → refusés', () => {
  const k = controlerGabarit(chiffresDeDonnees(ASCAIN.synthese.chiffres)!, { niveaux: 2, hauteur_par_niveau_m: 3, emprise_m2: 594, surface_terrain_m2: 1487 });
  const base = JSON.parse(JSON.stringify(ASCAIN.bloc)) as Record<string, unknown>;
  assert.deepEqual(validerBloc(base).bloc, validerBloc(JSON.parse(JSON.stringify(ASCAIN.bloc))).bloc);
  assert.equal(validerBloc(base).bloc.type, 'contraintes_reglementaires');
  assert.equal('alertesGabarit' in (validerBloc(base).bloc as object), false);
  const ok = { ...base, alertesGabarit: alertesAffichees(k, 'programme M06') };
  assert.equal(validerBloc(ok).bloc.type, 'contraintes_reglementaires');
  assert.equal(validerBloc({ ...base, alertesGabarit: null }).bloc.type, 'contraintes_reglementaires');
  const refus = (x: unknown) => assert.equal(validerBloc({ ...base, alertesGabarit: x }).bloc.type, 'bloc_invalide', JSON.stringify(x).slice(0, 80));
  const a0 = alertesAffichees(k, 'programme M06');
  refus({ ...a0, autre: 1 });
  refus({ ...a0, alertes: [{ champ: 'hauteur_max_m', nature: 'valide', message: 'x' }] });
  refus({ ...a0, alertes: [{ champ: 'hauteur_max_m', nature: 'information', message: 'Projet conforme au PLU.' }] });
  refus({ ...a0, message: 'Gabarit conforme.' });
  refus({ ...a0, alertes: [{ champ: 'Hauteur <b>', nature: 'information', message: 'x' }] });
});
