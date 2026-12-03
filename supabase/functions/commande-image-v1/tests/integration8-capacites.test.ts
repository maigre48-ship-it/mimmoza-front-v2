// INTEGRATION-8 — commande-image-v1 dit ce que l'exécutant ACTIF sait produire (action « capacites » et devis),
// pour que la carte « Commander en 4K » ne propose rien d'autre. Exécutants et base SIMULÉS : aucun appel réseau.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/commande-image-v1/tests/integration8-capacites.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { traiterCommandeImage } from '../handler.ts';
import { etablirDevis, lireCapacites, type DependancesCommande, type PortCommandes } from '../../_shared/rendu/commande.ts';
import { CAPACITES_RUNPOD, capacitesExecuteur, ExecuteurPcAlbe, ExecuteurRunPod } from '../../_shared/rendu/executeurs.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const SRC = '10000000-0000-4000-8000-000000000001';
const appelsReseau: string[] = [];
const fetchInterdit = (async (u: string) => { appelsReseau.push(u); throw new Error('aucun appel réseau'); }) as unknown as typeof fetch;

function deps(souhait: string | undefined, runpodConfigure: boolean): DependancesCommande {
  const port: PortCommandes = {
    lireTravailSource: async (u, id) => (u === A && id === SRC ? { id, user_id: A, type: 'image', statut: 'termine', fiche: { b: 1 }, options: {} } : null),
    reserver: async () => ({ ok: false, raison: 'solde_insuffisant', message: 'Solde insuffisant.' }),
    marquerSoumise: async () => {},
    lireCommande: async () => null,
    regler: async () => ({ dejaRegle: false, jetonsFactures: 0, jetonsRembourses: 0 }),
    urlSignee: async () => null,
  };
  const cfg = runpodConfigure
    ? { apiKey: 'cle-simulee', endpointId: 'endpoint-simule', usdParSeconde: 0.0004, usdVersEur: 0.95 }
    : { apiKey: null, endpointId: null, usdParSeconde: 0.0004, usdVersEur: 0.95 };
  return {
    port,
    executeurs: {
      pc_albe: new ExecuteurPcAlbe({ inserer: async () => 'x', lire: async () => null, annuler: async () => {} }),
      runpod: new ExecuteurRunPod(cfg, fetchInterdit),
    },
    executeurSouhaite: souhait, secretDevis: 'secret-de-test-assez-long', maintenant: () => Date.UTC(2026, 11, 3),
  };
}
const post = (corps: unknown) => new Request('https://exemple.invalid/commande-image-v1', { method: 'POST', body: JSON.stringify(corps) });

test('capacités : PC d’Albé → aucune restriction ; RunPod actif → face + deux trois-quarts, jour + crépuscule', () => {
  assert.equal(capacitesExecuteur('pc_albe'), null);
  assert.deepEqual(capacitesExecuteur('runpod'), { vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'], ambiances: ['jour', 'crepuscule'] });
  assert.equal(CAPACITES_RUNPOD.ambiances.includes('fin_de_journee'), false);
  assert.deepEqual(lireCapacites(deps(undefined, false)).corps, { ok: true, etape: 'capacites', capacites: null });
  // RENDU_EXECUTEUR=runpod mais machine non configurée : repli sur le PC → aucune restriction.
  assert.equal(lireCapacites(deps('runpod', false)).corps['capacites'], null);
  assert.deepEqual(lireCapacites(deps('runpod', true)).corps['capacites'], { vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'], ambiances: ['jour', 'crepuscule'] });
  // Le nom de l'exécutant (machine) n'est jamais renvoyé au navigateur.
  assert.doesNotMatch(JSON.stringify(lireCapacites(deps('runpod', true)).corps), /runpod|pc_albe/i);
});

test('devis : capacités jointes pour RunPod ; réponse du PC d’Albé INCHANGÉE (pas de clé « capacites »)', async () => {
  const pc = (await etablirDevis(A, { sourceTravailId: SRC, vues: ['face', 'aerienne'], ambiance: 'fin_de_journee' }, deps(undefined, false))).corps;
  assert.equal(pc['ok'], true);
  assert.equal('capacites' in pc, false);
  const rp = (await etablirDevis(A, { sourceTravailId: SRC, vues: ['face'], ambiance: 'jour' }, deps('runpod', true))).corps;
  assert.equal(rp['ok'], true);
  assert.deepEqual(rp['capacites'], { vues: ['face', 'trois_quarts_gauche', 'trois_quarts_droite'], ambiances: ['jour', 'crepuscule'] });
  assert.deepEqual(appelsReseau, [], 'un devis n’appelle jamais la machine');
});

test('routage HTTP : action « capacites » → 200, rien de lu ni réservé', async () => {
  const r = await traiterCommandeImage(post({ action: 'capacites' }), A, deps('runpod', true));
  assert.equal(r.status, 200);
  const c = await r.json();
  assert.equal(c.ok, true);
  assert.deepEqual(c.capacites.vues, ['face', 'trois_quarts_gauche', 'trois_quarts_droite']);
  const r2 = await traiterCommandeImage(post({ action: 'capacites' }), A, deps(undefined, false));
  assert.equal((await r2.json()).capacites, null);
  assert.deepEqual(appelsReseau, []);
});
