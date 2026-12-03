// IMAGES-2 — port Supabase : une soumission refusée par la base (commande déjà remboursée par le balayage) LÈVE,
// pour que confirmerCommande arrête le travail parti (cas couvert par commande.test.ts : « travail parti mais
// commande non marquée → travail annulé et remboursé »). Client Supabase SIMULÉ, aucun appel réseau.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/depotSupabase.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { portCommandesSupabase } from '../depotSupabase.ts';

function serveurSimule(reponse: { data: unknown; error: { message: string } | null }) {
  const appels: { nom: string; args: unknown }[] = [];
  return { appels, client: { rpc: async (nom: string, args: unknown) => { appels.push({ nom, args }); return reponse; } } };
}

test('marquerSoumise : true → rien ; false (déjà réglée) → erreur ; erreur SQL → erreur', async () => {
  const ok = serveurSimule({ data: true, error: null });
  await portCommandesSupabase({}, ok.client).marquerSoumise('c1', 'job-1');
  assert.deepEqual(ok.appels, [{ nom: 'rendu_commande_soumise', args: { p_id: 'c1', p_ref: 'job-1' } }]);

  const regle = serveurSimule({ data: false, error: null });
  await assert.rejects(portCommandesSupabase({}, regle.client).marquerSoumise('c1', 'job-1'), /déjà réglée/);

  const panne = serveurSimule({ data: null, error: { message: 'connexion' } });
  await assert.rejects(portCommandesSupabase({}, panne.client).marquerSoumise('c1', 'job-1'), /soumission : connexion/);
});
