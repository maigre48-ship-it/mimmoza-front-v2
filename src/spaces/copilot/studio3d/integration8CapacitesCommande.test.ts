// INTEGRATION-8 — la carte « Commander en 4K » ne propose que ce que l'exécutant ACTIF sait produire (capacités données
// par commande-image-v1) ; PC d'Albé (aucune capacité) : comportement d'avant ; phrase honnête sur le cadrage.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/integration8CapacitesCommande.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CarteCommandeImage } from './CarteCommandeImage.tsx';
import { clientCommandeImage, lireCapacites, type CapacitesCommande } from '../../../lib/studio/commandeImageLogique.ts';
import { ambianceDeDepart, ambiancesProposees, noteCapacites, vuesProposees } from '../../../lib/studio/commandeImageParcours.ts';
import type { TravailStudio } from '../../../lib/studio/travauxLogique.ts';

const RUNPOD: CapacitesCommande = { vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'], ambiances: ['jour', 'crepuscule'] };

const apercu = (vues: string[], ambiance = 'fin_de_journee'): TravailStudio => ({
  id: 'a1', conversation_id: 'c1', type: 'image', statut: 'termine', progression: 100, etape: null,
  options: { vues, ambiance, qualite: 'apercu' },
  resultat: {
    image_path: 'u/a1/0.jpg', qualite: 'apercu', avertissements: [], photomontage: null,
    images: vues.map((vue, i) => ({ vue, libelle: vue, jpeg_path: `u/a1/${i}.jpg` })),
  } as unknown as TravailStudio['resultat'],
  elements_omis: [], erreur: null, cree_le: '2026-12-03T09:00:00Z', maj_le: '2026-12-03T09:07:00Z', demarre_le: null, termine_le: null,
});

const appels: Record<string, unknown>[] = [];
const client = clientCommandeImage(async (c) => { appels.push(c); return { ok: false, code: 'x', message: 'x' }; });
const carte = (source: TravailStudio, capacites?: CapacitesCommande | null) => renderToStaticMarkup(createElement(CarteCommandeImage, {
  source, client, lireSolde: async () => 5000, onFermer: () => {}, initial: capacites === undefined ? undefined : { capacites },
}));

test('règles pures : sans capacités rien ne change ; avec celles de la machine louée, vues et ambiances restreintes', () => {
  const t = apercu(['aerienne', 'face', 'trois_quarts_gauche'], 'fin_de_journee');
  assert.deepEqual(vuesProposees(t), ['aerienne', 'face', 'trois_quarts_gauche']);
  assert.deepEqual(vuesProposees(t, null), ['aerienne', 'face', 'trois_quarts_gauche']);
  assert.deepEqual(vuesProposees(t, RUNPOD), ['face', 'trois_quarts_gauche']);
  assert.deepEqual(ambiancesProposees(null), ['jour', 'fin_de_journee', 'crepuscule']);
  assert.deepEqual(ambiancesProposees(RUNPOD), ['jour', 'crepuscule']);
  assert.equal(ambianceDeDepart(t), 'fin_de_journee');
  assert.equal(ambianceDeDepart(t, RUNPOD), 'jour');
  assert.equal(ambianceDeDepart(apercu(['face'], 'crepuscule'), RUNPOD), 'crepuscule');
  assert.equal(noteCapacites(t, null), null);
  assert.equal(noteCapacites(apercu(['face'], 'jour'), RUNPOD), null);
  const n = noteCapacites(t, RUNPOD)!;
  assert.equal(n, 'En version 4K aujourd’hui, la vue aérienne n’est pas proposée et l’ambiance « fin de journée » n’est pas proposée (vues : face, 3/4 gauche, 3/4 droite ; ambiances : jour, crépuscule).');
  assert.doesNotMatch(n, /RunPod|Unreal|Blender|PC/);
});

test('carte : machine louée → seules face / 3/4 cochables, ambiances jour et crépuscule, phrase de cadrage', () => {
  const h = carte(apercu(['aerienne', 'face', 'trois_quarts_gauche']), RUNPOD);
  assert.equal((h.match(/type="checkbox" checked=""/g) ?? []).length, 2);
  assert.doesNotMatch(h, />\s*Vue aérienne<\/label>/);
  assert.doesNotMatch(h, /Fin de journée<\/button>/);
  assert.match(h, /aria-pressed="true" class="is-actif">Jour<\/button>/);
  assert.match(h, /Crépuscule<\/button>/);
  assert.match(h, /rendu de commercialisation du projet/);
  assert.match(h, /peuvent différer de ceux de l’aperçu/);
  assert.doesNotMatch(h, /RunPod|Supabase|Unreal|Blender|BFL/);
  assert.equal(appels.length, 0);
});

test('carte : PC d’Albé (aucune capacité) → choix d’avant intacts, phrase de cadrage présente', () => {
  const h = carte(apercu(['aerienne', 'face']), null);
  assert.equal((h.match(/type="checkbox" checked=""/g) ?? []).length, 2);
  assert.match(h, /aria-pressed="true" class="is-actif">Fin de journée<\/button>/);
  assert.match(h, /rendu de commercialisation du projet/);
});

test('carte : aucune vue de l’aperçu productible → dit, et pas de « Cochez au moins une vue »', () => {
  const h = carte(apercu(['aerienne'], 'jour'), RUNPOD);
  assert.match(h, /Aucune vue de cet aperçu n’est produite en 4K aujourd’hui\./);
  assert.doesNotMatch(h, /Cochez au moins une vue/);
  assert.match(h, /<button type="button" class="is-primaire" disabled="">Voir le devis<\/button>/);
});

test('client : capacités lues prudemment (forme inattendue → null) ; devis et action « capacites »', async () => {
  assert.equal(lireCapacites(null), null);
  assert.equal(lireCapacites({ vues: 'face' }), null);
  assert.deepEqual(lireCapacites({ vues: ['face', 3], ambiances: ['jour', 'nuit'] }), { vues: ['face'], ambiances: ['jour'] });
  const recus: Record<string, unknown>[] = [];
  const c = clientCommandeImage(async (corps) => {
    recus.push(corps);
    if (corps['action'] === 'capacites') return { ok: true, capacites: RUNPOD };
    return { ok: true, jeton_devis: 'j', texte: 't', note: null, capacites: RUNPOD,
      devis: { jetons: 1490, prix_ht_eur: 149, vues: ['face'], ambiance: 'jour', expire_le: '2026-12-04T10:00:00.000Z' } };
  });
  assert.deepEqual(await c.capacites(), RUNPOD);
  const d = await c.devis({ sourceTravailId: 'a1', vues: ['face'], ambiance: 'jour' });
  assert.ok(d.ok && d.valeur.capacites && d.valeur.capacites.vues.length === 3);
  assert.deepEqual(recus[0], { action: 'capacites' });
  // Ancienne fonction (action inconnue) ou panne : null, rien n'est restreint.
  const vieux = clientCommandeImage(async () => ({ ok: false, code: 'action_inconnue', message: 'Action inconnue.' }));
  assert.equal(await vieux.capacites(), null);
  const pc = clientCommandeImage(async () => ({ ok: true, jeton_devis: 'j', texte: 't', note: null,
    devis: { jetons: 1490, prix_ht_eur: 149, vues: ['face'], ambiance: 'jour', expire_le: '2026-12-04T10:00:00.000Z' } }));
  const dp = await pc.devis({ sourceTravailId: 'a1', vues: ['face'] });
  assert.ok(dp.ok && !('capacites' in dp.valeur), 'devis du PC d’Albé : forme d’avant');
});
