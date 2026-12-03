// IMAGES-1 — routage HTTP de commande-image-v1 (exécutants et base SIMULÉS ; index.ts non chargé : aucun réseau).
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-v1/tests/handler.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { traiterCommandeImage } from '../handler.ts';
import type { DependancesCommande, PortCommandes } from '../../_shared/rendu/commande.ts';
import { ExecuteurPcAlbe, ExecuteurRunPod } from '../../_shared/rendu/executeurs.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const SRC = '10000000-0000-4000-8000-000000000001';
const appelsReseau: string[] = [];
const fetchInterdit = (async (u: string) => { appelsReseau.push(u); throw new Error('aucun appel réseau'); }) as unknown as typeof fetch;

function deps(): DependancesCommande {
  const port: PortCommandes = {
    lireTravailSource: async (u, id) => (u === A && id === SRC ? { id, user_id: A, type: 'image', statut: 'termine', fiche: { b: 1 }, options: {} } : null),
    reserver: async () => ({ ok: false, raison: 'solde_insuffisant', message: 'Solde insuffisant : 1490 jetons nécessaires.' }),
    marquerSoumise: async () => {},
    lireCommande: async () => null,
    regler: async () => ({ dejaRegle: false, jetonsFactures: 0, jetonsRembourses: 0 }),
    urlSignee: async () => null,
  };
  return {
    port,
    executeurs: {
      pc_albe: new ExecuteurPcAlbe({ inserer: async () => 'x', lire: async () => null, annuler: async () => {} }),
      runpod: new ExecuteurRunPod({ apiKey: null, endpointId: null, usdParSeconde: 0.0004, usdVersEur: 0.95 }, fetchInterdit),
    },
    executeurSouhaite: 'runpod', secretDevis: 'secret-de-test-assez-long', maintenant: () => Date.UTC(2026, 11, 3),
  };
}
const post = (corps: unknown) => new Request('https://exemple.invalid/commande-image-v1', { method: 'POST', body: typeof corps === 'string' ? corps : JSON.stringify(corps) });

test('devis → 200 ; confirmer sans solde → 402 ; aucun appel réseau (RunPod sans clé)', async () => {
  const d = deps();
  const r1 = await traiterCommandeImage(post({ action: 'devis', source_travail_id: SRC, vues: ['face'] }), A, d);
  assert.equal(r1.status, 200);
  const c1 = await r1.json();
  assert.equal(c1.devis.jetons, 1490);
  assert.equal(r1.headers.get('Access-Control-Allow-Origin'), '*');
  const r2 = await traiterCommandeImage(post({ action: 'confirmer', jeton_devis: c1.jeton_devis }), A, d);
  assert.equal(r2.status, 402);
  assert.equal((await r2.json()).code, 'solde_insuffisant');
  assert.deepEqual(appelsReseau, []);
});

test('le prix envoyé par le client est ignoré ; JSON invalide, action inconnue, méthode → refus propres', async () => {
  const d = deps();
  const r = await traiterCommandeImage(post({ action: 'devis', source_travail_id: SRC, vues: ['face'], jetons: 1, prix: 0 }), A, d);
  assert.equal((await r.json()).devis.jetons, 1490);
  assert.equal((await traiterCommandeImage(post('{pas du json'), A, d)).status, 400);
  assert.equal((await (await traiterCommandeImage(post({ action: 'payer' }), A, d)).json()).code, 'action_inconnue');
  assert.equal((await traiterCommandeImage(new Request('https://exemple.invalid/x', { method: 'GET' }), A, d)).status, 405);
  assert.equal((await traiterCommandeImage(post({ action: 'suivre', commande_id: 'zzz' }), A, d)).status, 404);
});
