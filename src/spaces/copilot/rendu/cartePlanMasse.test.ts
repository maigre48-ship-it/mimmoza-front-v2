// src/spaces/copilot/rendu/cartePlanMasse.test.ts
// LECTURE-PLANS-10 — clé `masse` de la carte « plan reconnu » (plan de masse : emprises et surfaces, espaces extérieurs,
// accès, niveaux et hauteurs) validée sans confiance ; et suite serveur (import-plans-v1/suitePlanReconnu.ts) : un plan
// de masse reconnu donne la maquette de VOLUMES du paquet, un paquet ancien garde le refus. Données SYNTHÉTIQUES.
// node --experimental-transform-types --no-warnings --test src/spaces/copilot/rendu/cartePlanMasse.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { validerCartePlan, validerMasseCarte } from './cartePlan.ts';
import { executerDepuisPlanReconnu, type ModuleSuitePlan } from '../../../../supabase/functions/import-plans-v1/suitePlanReconnu.ts';

const MASSE = {
  indices: ['échelle 1/500', 'titre « Plan de masse »', 'limite de site fermée (7 200 m²)'],
  limiteSite: 7200, empriseBatieTotale: 1100,
  emprises: [{ surface: 900, niveauxHorsSol: 3 }, { surface: 200, niveauxHorsSol: null }],
  espacesExterieurs: [
    { code: null, nom: 'Aire dallée extérieure', surfaceEcrite: null, isole: true, surface: 899.5 },
    { code: 'EXT1.1', nom: 'Stationnement', surfaceEcrite: 250, isole: true, surface: 250 },
  ],
  espacesExterieursEnPlus: 0,
  locauxEtiquetes: { nombre: 1, sommeEcrite: 424.04 },
  niveauxEtHauteurs: [{ genre: 'niveau', texte: 'R+2', emprise: 0 }, { genre: 'altitude-ngf', texte: '42,40 NGF', emprise: null }],
  acces: [{ texte: 'ACCÈS PIÉTONS', nature: 'pietons' }],
};
const CARTE = {
  statut: 'exploitable', fichier: 'masse.pdf', resume: 'Planche lue comme PLAN DE MASSE (synthétique).', echelle: { valeur: 0.5, nature: 'mesure' },
  nombreNiveaux: 1, niveaux: [], incertitudes: [], incertitudesEnPlus: 0, questions: [], questionsEnPlus: 0,
};

test('carte d’un plan de masse : la clé masse est validée et gardée ; absente des cartes de plans de niveau', () => {
  const c = validerCartePlan({ ...CARTE, masse: MASSE });
  assert.ok(c);
  assert.equal(c.masse?.empriseBatieTotale, 1100);
  assert.deepEqual(c.masse?.emprises, MASSE.emprises);
  assert.deepEqual(c.masse?.espacesExterieurs[0], { code: null, nom: 'Aire dallée extérieure', surfaceEcrite: null, surface: 899.5, isole: true });
  assert.deepEqual(c.masse?.niveauxEtHauteurs, MASSE.niveauxEtHauteurs);
  assert.deepEqual(c.masse?.acces, MASSE.acces);
  assert.deepEqual(c.masse?.locauxEtiquetes, { nombre: 1, sommeEcrite: 424.04 });
  const sans = validerCartePlan(CARTE);
  assert.ok(sans);
  assert.equal('masse' in sans, false);
});

test('clé masse illisible ou hostile : bornée, nettoyée, jamais bloquante pour la carte', () => {
  assert.equal(validerMasseCarte('x'), null);
  const c = validerCartePlan({ ...CARTE, masse: 42 });
  assert.ok(c);
  assert.equal(c.masse, undefined);
  const m = validerMasseCarte({
    emprises: Array.from({ length: 50 }, () => ({ surface: 10 })),
    espacesExterieurs: Array.from({ length: 80 }, (_, i) => ({ nom: `E${i}`, surfaceEcrite: 1 })),
    niveauxEtHauteurs: [{ genre: 'script', texte: 'R+1' }, { genre: 'hauteur', texte: 'x'.repeat(500) }, { genre: 'hauteur', texte: 'H = 9,00 m', emprise: -1 }],
    acces: [{ texte: 'Accès\u0007' }, { texte: 'Entrée' }],
    locauxEtiquetes: { nombre: 'beaucoup' },
  });
  assert.ok(m);
  assert.equal(m.emprises.length, 20);
  assert.equal(m.espacesExterieurs.length, 40);
  assert.deepEqual(m.niveauxEtHauteurs, [{ genre: 'hauteur', texte: 'H = 9,00 m', emprise: null }]);
  assert.deepEqual(m.acces, [{ texte: 'Entrée', nature: 'autre' }]);
  assert.deepEqual(m.locauxEtiquetes, { nombre: 0, sommeEcrite: null });
  assert.equal(m.limiteSite, null);
});

// Module factice (forme ModuleSuitePlan) : versModeleBatiment refuse tout plan sans niveau, comme le paquet.
const appels: string[] = [];
const moduleFactice = (avecMasse: boolean): ModuleSuitePlan => ({
  versModeleBatiment: () => { appels.push('batiment'); return { ok: false, raison: 'Plan de masse : aucun plan de niveau.' }; },
  versProjectGraph: async () => ({ ok: true, graphe: { g: 1 }, avertissements: [] }),
  donneesCarte: () => ({ statut: 'exploitable' }),
  blocPlan: () => '```mimmoza-plan\n{}\n```',
  ...(avecMasse ? { versModeleMasse: () => { appels.push('masse'); return { ok: true as const, modele: { volumes: [1, 2] }, hypotheses: [], notes: ['pas un relevé'] }; } } : {}),
});
const PLAN_MASSE = { statut: 'exploitable', resume: 'Plan de masse.', niveaux: [], masse: { planche: { type: 'plan-de-masse' }, emprises: [] } };
const d = { maintenant: () => '2026-12-08T12:00:00.000Z', projet: { nom: 'Essai' }, precedent: null };

test('suite serveur : plan de masse reconnu → maquette de volumes ; paquet ancien → refus d’avant ; plan sans planche → pas de maquette de volumes', async () => {
  appels.length = 0;
  const r = await executerDepuisPlanReconnu(PLAN_MASSE, {}, d, moduleFactice(true));
  assert.equal(r.status, 'ok');
  assert.deepEqual(appels, ['batiment', 'masse']);
  assert.deepEqual((r.data as { modele: unknown }).modele, { volumes: [1, 2] });
  appels.length = 0;
  const ancien = await executerDepuisPlanReconnu(PLAN_MASSE, {}, d, moduleFactice(false));
  assert.equal(ancien.status, 'partial');
  assert.match(ancien.message, /Maquette non construite : Plan de masse/);
  appels.length = 0;
  const niveau = await executerDepuisPlanReconnu({ ...PLAN_MASSE, masse: null }, {}, d, moduleFactice(true));
  assert.equal(niveau.status, 'partial');
  assert.deepEqual(appels, ['batiment']);
});
