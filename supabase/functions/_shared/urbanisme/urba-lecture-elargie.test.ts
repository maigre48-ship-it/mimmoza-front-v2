// supabase/functions/_shared/urbanisme/urba-lecture-elargie.test.ts
// FAISA-URBA-1 — lecture élargie des règles (interrupteur COPILOT_URBA_LECTURE_ELARGIE, ÉTEINT par défaut) :
// CES écrit en fraction, « N places de stationnement par logement », « une place par tranche de 60 m² de SDP ».
// Phrases d'essai rédigées pour le test (FICTIVES, formulations courantes des règlements), jeux réels de fixtures/jeux.ts.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/urba-lecture-elargie.test.ts
import * as na from 'node:assert/strict';
import { extraireRegles, type ResultatExtraction } from './regles.ts';
import { DECOUPAGE_EST_ENSEMBLE, FICTIF, PAGES_EST_ENSEMBLE, PAGES_GRANDE_VILLE_FICTIF, pagesAscainUC, texteMarque } from './fixtures/jeux.ts';
import { construireSynthese, type EntreeSynthese } from './synthese.ts';

const doc = { libelle: 'PLU (essai)', url: 'https://www.geoportail-urbanisme.gouv.fr/api/document/fictif/files/reglement.pdf' };
const EMPRISE = 'ARTICLE UB 9 - Emprise au sol\n';
const STATIONNEMENT = 'ARTICLE UB 12 - Stationnement\n';
const lire = (titre: string, phrase: string, lectureElargie?: boolean) =>
  extraireRegles({ pages: [{ page: 10, texte: titre + phrase }], zone: 'UB', document: doc, ...(lectureElargie === undefined ? {} : { lectureElargie }) });
const regle = (r: ResultatExtraction, cle: string) => r.regles.find((x) => x.cle === cle);

const CAS: ReadonlyArray<[string, string]> = [
  [EMPRISE, 'Le coefficient d’emprise au sol (CES) est fixé à 0,40.'],
  [EMPRISE, 'Le CES maximal est de 0,5.'],
  [EMPRISE, 'CES : 0,35'],
  [STATIONNEMENT, 'Il est exigé 2 places de stationnement par logement.'],
  [STATIONNEMENT, 'Trois places de stationnement par logement sont exigées.'],
  [STATIONNEMENT, 'Il est exigé une place de stationnement par tranche de 60 m² de surface de plancher.'],
];

Deno.test('éteint (absent ou false) : extraction strictement identique à celle d’avant, aucune de ces formulations lue', () => {
  for (const [t, p] of CAS) {
    const avant = lire(t, p);
    na.deepEqual(lire(t, p, false), avant);
    na.equal(regle(avant, 'emprise_sol_max_pct'), undefined, p);
    na.equal(regle(avant, 'stationnement_par_logement'), undefined, p);
  }
});

Deno.test('allumé : CES en fraction → pourcentage, cité tel quel (mesure « CES 0,40 »), article et page', () => {
  const r = lire(EMPRISE, 'Le coefficient d’emprise au sol (CES) est fixé à 0,40.', true);
  const e = regle(r, 'emprise_sol_max_pct')!;
  na.equal(e.statut, 'extraite'); na.equal(e.valeur, 40); na.equal(e.mesure, 'CES 0,40');
  na.equal(e.citation.article, 'Article UB 9'); na.equal(e.citation.page, 10);
  na.equal(regle(lire(EMPRISE, 'Le CES maximal est de 0,5.', true), 'emprise_sol_max_pct')!.valeur, 50);
  na.equal(regle(lire(EMPRISE, 'CES : 0,35', true), 'emprise_sol_max_pct')!.valeur, 35);
});

Deno.test('allumé : pas de faux positif — CES non réglementé, « 0,6 fois la superficie », CES suivi d’un « % », valeur hors [0 ; 1]', () => {
  na.equal(regle(lire(EMPRISE, 'Le CES n’est pas réglementé.', true), 'emprise_sol_max_pct'), undefined);
  na.equal(regle(lire(EMPRISE, 'L’emprise au sol est limitée à 0,6 fois la superficie du terrain.', true), 'emprise_sol_max_pct'), undefined);
  // Phrase avec un pourcentage : lue par la règle d'avant (50 %), jamais par la fraction.
  const pct = regle(lire(EMPRISE, 'L’emprise au sol ne peut excéder 50 % (CES de 0,5).', true), 'emprise_sol_max_pct')!;
  na.equal(pct.valeur, 50); na.equal(pct.mesure, null);
  na.equal(regle(lire(EMPRISE, 'Le CES maximal est de 2.', true), 'emprise_sol_max_pct'), undefined);
});

Deno.test('allumé : valeur propre à un sous-secteur → « à vérifier », jamais appliquée à la zone', () => {
  const e = regle(lire(EMPRISE, 'En secteur UBa, le CES est fixé à 0,30.', true), 'emprise_sol_max_pct')!;
  na.equal(e.statut, 'a_verifier'); na.equal(e.valeur, null);
});

Deno.test('allumé : places « de stationnement » par logement (chiffres et lettres)', () => {
  const s2 = regle(lire(STATIONNEMENT, 'Il est exigé 2 places de stationnement par logement.', true), 'stationnement_par_logement')!;
  na.equal(s2.statut, 'extraite'); na.equal(s2.valeur, 2);
  na.equal(regle(lire(STATIONNEMENT, 'Trois places de stationnement par logement sont exigées.', true), 'stationnement_par_logement')!.valeur, 3);
  na.equal(regle(lire(STATIONNEMENT, 'Il est exigé 1,5 place de parking par logement.', true), 'stationnement_par_logement')!.valeur, 1.5);
});

Deno.test('allumé : « par tranche de 60 m² de SDP » → formule citée, AUCUNE valeur par logement déduite, point non résolu', () => {
  const r = lire(STATIONNEMENT, 'Il est exigé une place de stationnement par tranche de 60 m² de surface de plancher.', true);
  const s = regle(r, 'stationnement_par_logement')!;
  na.equal(s.statut, 'a_verifier'); na.equal(s.valeur, null);
  na.match(s.formule ?? '', /tranche de 60 m² de surface de plancher/);
  na.ok(r.non_resolues.some((n) => n.sujet === 'Stationnement (places par logement)' && /formule citée/.test(n.raison)));
});

Deno.test('allumé : « 1 place par tranche … avec un minimum d’une place par logement » reste lu comme avant (1 place / logement)', () => {
  const p = 'Il est exigé 1 place par tranche entamée de 70 m² de surface de plancher, avec un minimum d’une place par logement.';
  na.deepEqual(lire(STATIONNEMENT, p, true), lire(STATIONNEMENT, p));
});

Deno.test('jeux réels (Ascain UC, Est Ensemble) et fictif « grande ville » : lecture élargie sans effet sur leurs règles', () => {
  const est = Object.entries(PAGES_EST_ENSEMBLE).map(([n, t]) => ({ page: Number(n), texte: t }));
  const jeux: Parameters<typeof extraireRegles>[0][] = [
    { pages: pagesAscainUC(), zone: 'UC', document: doc },
    { pages: est, zone: 'UC91Jb2', indices: DECOUPAGE_EST_ENSEMBLE, document: doc },
    { pages: PAGES_GRANDE_VILLE_FICTIF, zone: 'UG', document: doc },
  ];
  for (const j of jeux) na.deepEqual(extraireRegles({ ...j, lectureElargie: true }), extraireRegles(j));
});

Deno.test('synthèse : l’option urbaLectureElargie est transmise à l’extraction (absente : inchangé)', () => {
  // Page 43 (emprise 75 %) remplacée par un CES en fraction.
  const pages = PAGES_GRANDE_VILLE_FICTIF.map((p) => p.page === 43 ? { page: 43, texte: 'ARTICLE UG 9 - Emprise au sol\nLe coefficient d’emprise au sol (CES) est fixé à 0,40.' } : p);
  const entree: EntreeSynthese = {
    dateConsultation: '2026-12-12T09:00:00.000Z', point: { lat: 48.85, lon: 2.35, idu: '99999000AB0001' },
    zonage: FICTIF.zonage('UG', '99999_PLU_20230101'), prescriptions: FICTIF.prescriptions([]),
    reglement: FICTIF.reglementLu(texteMarque(pages), { zone: 'UG', idurba: '99999_PLU_20230101', du_type: 'PLU', date: '2023-01-01', url: doc.url }),
    servitudes: FICTIF.servitudes([]), risques: FICTIF.risques({ argiles: { niveau_alea: 'Faible' }, seisme: { zone: 1 }, radon: { classe: 1 }, sites_pollues_sis: { count: 0 } }), ppr: FICTIF.ppr([]), monuments: FICTIF.monuments(false, null),
    parcelle: { surface_m2: 900, geometrie: null },
  };
  const ces = (s: ReturnType<typeof construireSynthese>) => s.regles.find((r) => r.cle === 'emprise_sol_max_pct');
  const sans = ces(construireSynthese(entree)), avec = ces(construireSynthese({ ...entree, urbaLectureElargie: true }));
  na.notEqual(sans?.valeur, 40);
  na.equal(avec?.valeur, 40); na.equal(avec?.citation.page, 43);
});
