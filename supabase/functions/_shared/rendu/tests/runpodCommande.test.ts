// IMAGES-2 — contrat de la machine louée (mimmoza-rendu-commande-v1) : entrée = données + URL signées de dépôt ;
// sortie du worker Studio (cloud-render-worker/commande_rendu.py) relue par ExecuteurRunPod. RunPod et le stockage
// sont SIMULÉS : aucun appel réseau.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/runpodCommande.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTRAT_COMMANDE_RUNPOD, ExecuteurRunPod, cheminImageCommande, type TravailRendu } from '../executeurs.ts';
import { preparerDepotsSupabase } from '../depotSupabase.ts';

const A = '00000000-0000-4000-8000-00000000000a';
const CID = '20000000-0000-4000-8000-000000000001';
const travail: TravailRendu = {
  commandeId: CID, userId: A, conversationId: null, sourceTravailId: '10000000-0000-4000-8000-000000000001',
  fiche: { schema: 'mimmoza-projet-v2', batiments: [] },
  options: { vues: ['face', 'aerienne'], ambiance: 'jour', qualite: 'finale', livraison: { mention: 'Rendu du projet — non contractuel' } },
};
const config = { apiKey: 'cle-simulee', endpointId: 'endpoint-simule', usdParSeconde: 1.34 / 3600, usdVersEur: 0.95 };

function fauxRunPod(reponses: Record<string, unknown>[]) {
  const requetes: { url: string; corps: unknown; auth: string | null }[] = [];
  const f = (async (url: string | URL, init?: RequestInit) => {
    requetes.push({ url: String(url), corps: init?.body ? JSON.parse(String(init.body)) : null, auth: new Headers(init?.headers).get('Authorization') });
    return new Response(JSON.stringify(reponses.shift() ?? {}));
  }) as typeof fetch;
  return { f, requetes };
}

function fauxStockage(erreur: string | null = null) {
  const demandes: { bucket: string; chemin: string }[] = [];
  const client = {
    storage: {
      from: (bucket: string) => ({
        createSignedUploadUrl: async (chemin: string) => {
          demandes.push({ bucket, chemin });
          return erreur ? { data: null, error: { message: erreur } }
            : { data: { signedUrl: `https://projet.supabase.co/storage/v1/object/upload/sign/${bucket}/${chemin}?token=jeton`, path: chemin, token: 'jeton' }, error: null };
        },
      }),
    },
  };
  return { client, demandes };
}

test('soumission : contrat, fiche, options et une URL signée de dépôt par vue ; clé seulement dans l’en-tête', async () => {
  const s = fauxStockage();
  const rp = fauxRunPod([{ id: 'rp-1', status: 'IN_QUEUE' }]);
  const ex = new ExecuteurRunPod(config, rp.f, preparerDepotsSupabase(s.client));
  assert.deepEqual(await ex.soumettre(travail), { ref: 'rp-1' });
  assert.deepEqual(s.demandes, [
    { bucket: 'studio-rendus', chemin: `${A}/${CID}/image-face.jpg` },
    { bucket: 'studio-rendus', chemin: `${A}/${CID}/image-aerienne.jpg` },
  ]);
  const input = (rp.requetes[0]!.corps as { input: Record<string, unknown> }).input;
  assert.equal(input['contrat'], CONTRAT_COMMANDE_RUNPOD);
  assert.deepEqual(input['fiche'], travail.fiche);
  assert.deepEqual(input['options'], travail.options);
  assert.deepEqual((input['depots'] as { vue: string; chemin: string }[]).map((d) => [d.vue, d.chemin]),
    [['face', cheminImageCommande(A, CID, 'face')], ['aerienne', cheminImageCommande(A, CID, 'aerienne')]]);
  assert.equal(rp.requetes[0]!.auth, 'Bearer cle-simulee');
  assert.ok(!JSON.stringify(rp.requetes[0]!.corps).includes('cle-simulee'));
});

test('dépôt impossible ou vue hors charte : rien n’est envoyé à la machine louée ; inactive : aucune URL créée', async () => {
  const rp = fauxRunPod([]);
  await assert.rejects(new ExecuteurRunPod(config, rp.f, preparerDepotsSupabase(fauxStockage('bucket introuvable').client)).soumettre(travail), /dépôt : bucket introuvable/);
  await assert.rejects(new ExecuteurRunPod(config, rp.f, preparerDepotsSupabase(fauxStockage().client))
    .soumettre({ ...travail, options: { vues: ['../x'] } }), /vue invalide/);
  assert.equal(rp.requetes.length, 0);
  const s = fauxStockage();
  await assert.rejects(new ExecuteurRunPod({ ...config, apiKey: null }, rp.f, preparerDepotsSupabase(s.client)).soumettre(travail), /non configuré/);
  assert.equal(s.demandes.length, 0);
});

test('sortie du worker Studio (commande_rendu.py) relue : images sous le dossier du client, vues non produites', async () => {
  const sortie = {
    ok: true, contrat: CONTRAT_COMMANDE_RUNPOD, commande_id: CID,
    images: [{ vue: 'face', chemin: `${A}/${CID}/image-face.jpg`, octets: 812345 }],
    vues_non_produites: ['aerienne'], raisons: { aerienne: 'compilateur de la maquette absent' }, duree_s: 1820.4,
  };
  const rp = fauxRunPod([{ id: 'rp-1', status: 'COMPLETED', executionTime: 1_820_400, output: sortie }]);
  const e = await new ExecuteurRunPod(config, rp.f).etat('rp-1', A);
  assert.equal(e.statut, 'termine');
  assert.deepEqual(e.images, [{ vue: 'face', chemin: `${A}/${CID}/image-face.jpg` }]);
  assert.deepEqual(e.vuesNonProduites, ['aerienne']);
  // Aucune image (compilateur absent) : terminé sans image → le parcours rembourse (commande.test.ts, « terminé sans image »).
  const vide = fauxRunPod([{ id: 'rp-2', status: 'COMPLETED', executionTime: 2000, output: { ok: false, images: [], vues_non_produites: ['face', 'aerienne'] } }]);
  const e2 = await new ExecuteurRunPod(config, vide.f).etat('rp-2', A);
  assert.deepEqual([e2.statut, e2.images.length, e2.vuesNonProduites], ['termine', 0, ['face', 'aerienne']]);
});
