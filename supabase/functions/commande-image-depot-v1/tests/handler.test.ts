// IMAGES-3 — routage HTTP de commande-image-depot-v1 (base et stockage simulés).
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-depot-v1/tests/handler.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { traiterDepot } from '../handler.ts';
import { CONTRAT_DEPOT, signerCapacite, type DependancesDepot } from '../../_shared/rendu/renouvellementDepot.ts';

const SECRET = 'secret-de-test-assez-long-1234';
const A = '00000000-0000-4000-8000-00000000000a';
const CID = '20000000-0000-4000-8000-000000000001';
const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
const d = (panne = false): DependancesDepot => ({
  secret: SECRET, maintenant: T0,
  lireCommande: async () => { if (panne) throw new Error('relation "rendu_commandes" : détail interne'); return { user_id: A, executeur: 'runpod', statut: 'soumise', vues: ['face'] }; },
  creerUrl: async (c) => `https://projet.supabase.co/storage/v1/object/upload/sign/studio-rendus/${c}?token=t`,
});
const req = (corps: unknown, methode = 'POST') => new Request('https://x.supabase.co/functions/v1/commande-image-depot-v1', { method: methode, body: methode === 'POST' ? (typeof corps === 'string' ? corps : JSON.stringify(corps)) : undefined });

test('POST valide → URL fraîche ; GET → 405 ; JSON illisible → 400', async () => {
  const jeton = await signerCapacite({ v: 1, cid: CID, uid: A, vues: ['face'], exp: T0 + 3600_000 }, SECRET);
  const ok = await traiterDepot(req({ contrat: CONTRAT_DEPOT, commande_id: CID, vue: 'face', jeton }), d());
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
  assert.equal((await ok.json()).chemin, `${A}/${CID}/image-face.jpg`);
  assert.equal((await traiterDepot(req(null, 'GET'), d())).status, 405);
  assert.equal((await traiterDepot(req('{pas du json'), d())).status, 400);
  assert.equal((await traiterDepot(req('x'.repeat(5000)), d())).status, 400);
});

test('panne de la base → 503 sans aucun détail interne', async () => {
  const jeton = await signerCapacite({ v: 1, cid: CID, uid: A, vues: ['face'], exp: T0 + 3600_000 }, SECRET);
  const r = await traiterDepot(req({ contrat: CONTRAT_DEPOT, commande_id: CID, vue: 'face', jeton }), d(true));
  assert.equal(r.status, 503);
  const texte = await r.text();
  assert.ok(!texte.includes('rendu_commandes') && !texte.includes(jeton));
});
