// IMAGES-3 — URL de dépôt renouvelées pour la machine louée (capacité signée, durée liée au nombre de vues).
// Stockage, base et RunPod SIMULÉS : aucun appel réseau.
// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTRAT_DEPOT, DUREE_MAX_S, dureeCapaciteS, lireCapacite, preparerRenouvellement, renouvelerDepot, signerCapacite,
  type CommandePourDepot, type DependancesDepot,
} from '../renouvellementDepot.ts';
import { ExecuteurRunPod } from '../executeurs.ts';
import { signerDevis } from '../commandeImage.ts';

const SECRET = 'secret-de-test-assez-long-1234';
const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const CID = '20000000-0000-4000-8000-000000000001';
const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);

function deps(ligne: CommandePourDepot | null, maintenant = T0 + 3 * 3600_000) {
  const urls: string[] = [];
  const d: DependancesDepot = {
    secret: SECRET, maintenant,
    lireCommande: async () => ligne,
    creerUrl: async (chemin) => { urls.push(chemin); return `https://projet.supabase.co/storage/v1/object/upload/sign/studio-rendus/${chemin}?token=frais`; },
  };
  return { d, urls };
}
const ligneOk: CommandePourDepot = { user_id: A, executeur: 'runpod', statut: 'soumise', vues: ['face', 'trois_quarts_gauche'] };

test('durée de la capacité : 2 h d’attente + 1 h par vue, plafond 12 h', () => {
  assert.equal(dureeCapaciteS(1), 3 * 3600);
  assert.equal(dureeCapaciteS(6), 8 * 3600);
  assert.equal(dureeCapaciteS(60), 8 * 3600); // borné à 6 vues
  assert.ok(dureeCapaciteS(6) <= DUREE_MAX_S);
});

test('capacité préparée : bornée à la commande, aux vues et à la durée ; relue ; expirée refusée', async () => {
  const p = preparerRenouvellement('https://projet.supabase.co/functions/v1/commande-image-depot-v1', SECRET, () => T0);
  const r = await p({ commandeId: CID, userId: A }, ['face', 'trois_quarts_gauche']);
  assert.equal(r.contrat, CONTRAT_DEPOT);
  assert.equal(r.expire_le, new Date(T0 + 4 * 3600_000).toISOString());
  const c = await lireCapacite(r.jeton, SECRET, T0 + 3600_000);
  assert.ok(c && c !== 'expiree');
  assert.deepEqual(c.vues, ['face', 'trois_quarts_gauche']);
  assert.equal(await lireCapacite(r.jeton, SECRET, T0 + 4 * 3600_000 + 1), 'expiree');
  assert.equal(await lireCapacite(r.jeton, 'un-autre-secret-de-test-123', T0), null);
  const [corps, sig] = r.jeton.split('.');
  assert.equal(await lireCapacite(`${corps}x.${sig}`, SECRET, T0), null);
});

test('un jeton de DEVIS ne vaut pas capacité de dépôt (domaine distinct)', async () => {
  const devis = await signerDevis({ v: 1, uid: A, src: CID, vues: ['face'], amb: 'jour', jetons: 1490, exp: T0 + 3600_000 } as never, SECRET);
  assert.equal(await lireCapacite(devis, SECRET, T0), null);
});

test('renouvellement : URL fraîche pour le chemin CALCULÉ par le serveur', async () => {
  const jeton = await signerCapacite({ v: 1, cid: CID, uid: A, vues: ['face', 'trois_quarts_gauche'], exp: T0 + 4 * 3600_000 }, SECRET);
  const { d, urls } = deps(ligneOk);
  const r = await renouvelerDepot({ contrat: CONTRAT_DEPOT, commande_id: CID, vue: 'trois_quarts_gauche', jeton, chemin: 'autre/chose.jpg' }, d);
  assert.equal(r.statutHttp, 200);
  assert.equal(r.corps['chemin'], `${A}/${CID}/image-trois_quarts_gauche.jpg`);
  assert.deepEqual(urls, [`${A}/${CID}/image-trois_quarts_gauche.jpg`]);
  assert.match(String(r.corps['url']), /token=frais$/);
});

test('renouvellement refusé : expirée, autre commande, vue hors capacité, commande close, autre compte, autre exécutant', async () => {
  const jeton = await signerCapacite({ v: 1, cid: CID, uid: A, vues: ['face'], exp: T0 + 3 * 3600_000 }, SECRET);
  const base = { contrat: CONTRAT_DEPOT, commande_id: CID, vue: 'face', jeton };
  const cas: [Record<string, unknown>, CommandePourDepot | null, number, number, string][] = [
    [base, ligneOk, T0 + 3 * 3600_000 + 1, 403, 'expiree'],
    [{ ...base, commande_id: '20000000-0000-4000-8000-000000000002' }, ligneOk, T0, 403, 'refuse'],
    [{ ...base, vue: 'trois_quarts_gauche' }, ligneOk, T0, 403, 'refuse'],
    [base, { ...ligneOk, statut: 'livree' }, T0, 409, 'commande_close'],
    [base, { ...ligneOk, statut: 'annulee' }, T0, 409, 'commande_close'],
    [base, { ...ligneOk, user_id: B }, T0, 403, 'refuse'],
    [base, { ...ligneOk, executeur: 'pc_albe' }, T0, 403, 'refuse'],
    [base, null, T0, 403, 'refuse'],
    [{ ...base, jeton: 'nimporte.quoi' }, ligneOk, T0, 403, 'refuse'],
    [{ ...base, contrat: 'autre' }, ligneOk, T0, 400, 'contrat'],
    [{ ...base, vue: '../x' }, ligneOk, T0, 400, 'invalide'],
  ];
  for (const [corps, ligne, maintenant, statut, code] of cas) {
    const { d, urls } = deps(ligne, maintenant);
    const r = await renouvelerDepot(corps, d);
    assert.equal(r.statutHttp, statut, JSON.stringify({ corps: { ...corps, jeton: '…' }, code }));
    assert.equal(r.corps['code'], code);
    assert.equal(urls.length, 0, 'aucune URL créée sur un refus');
    assert.ok(!JSON.stringify(r.corps).includes(jeton), 'la capacité ne revient jamais dans la réponse');
  }
});

test('RunPod : la soumission joint la capacité de renouvellement (et rien sans elle)', async () => {
  const requetes: unknown[] = [];
  const f = (async (_url: string | URL, init?: RequestInit) => { requetes.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ id: 'rp-1' })); }) as typeof fetch;
  const config = { apiKey: 'cle-simulee', endpointId: 'endpoint-simule', usdParSeconde: 1, usdVersEur: 1 };
  const t = { commandeId: CID, userId: A, conversationId: null, sourceTravailId: '10000000-0000-4000-8000-000000000001', fiche: { a: 1 }, options: { vues: ['face'] } };
  await new ExecuteurRunPod(config, f, async () => [], preparerRenouvellement('https://projet.supabase.co/functions/v1/commande-image-depot-v1', SECRET, () => T0)).soumettre(t);
  await new ExecuteurRunPod(config, f, async () => []).soumettre(t);
  const avec = (requetes[0] as { input: Record<string, unknown> }).input;
  const sans = (requetes[1] as { input: Record<string, unknown> }).input;
  const r = avec['renouvellement'] as Record<string, unknown>;
  assert.equal(r['contrat'], CONTRAT_DEPOT);
  assert.equal(r['url'], 'https://projet.supabase.co/functions/v1/commande-image-depot-v1');
  assert.equal(r['expire_le'], new Date(T0 + 3 * 3600_000).toISOString());
  assert.ok(await lireCapacite(r['jeton'], SECRET, T0));
  assert.equal('renouvellement' in sans, false);
});

test('ports Supabase : lecture service_role de la commande (4 colonnes), URL créée sur le bucket studio-rendus', async () => {
  const { portDepotSupabase } = await import('../depotSupabase.ts');
  const traces: string[] = [];
  const serveur = {
    from: (table: string) => ({
      select: (cols: string) => ({
        eq: (col: string, val: string) => ({
          maybeSingle: async () => { traces.push(`${table}|${cols}|${col}=${val}`); return { data: ligneOk, error: null }; },
        }),
      }),
    }),
    storage: { from: (b: string) => ({ createSignedUploadUrl: async (c: string) => { traces.push(`${b}|${c}`); return { data: { signedUrl: `https://p.supabase.co/x/${c}` }, error: null }; } }) },
  };
  const p = portDepotSupabase(serveur);
  assert.deepEqual(await p.lireCommande(CID), ligneOk);
  assert.equal(await p.creerUrl(`${A}/${CID}/image-face.jpg`), `https://p.supabase.co/x/${A}/${CID}/image-face.jpg`);
  assert.deepEqual(traces, [`rendu_commandes|user_id, executeur, statut, vues|id=${CID}`, `studio-rendus|${A}/${CID}/image-face.jpg`]);
  const enPanne = portDepotSupabase({ storage: { from: () => ({ createSignedUploadUrl: async () => ({ data: null, error: { message: 'x' } }) }) } });
  await assert.rejects(enPanne.creerUrl('a/b.jpg'));
});
