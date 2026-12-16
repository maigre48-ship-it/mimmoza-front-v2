// supabase/functions/banque-risques-v1/banque-risques-1.test.ts — BANQUE-RISQUES-1 (08/12/2026)
// Contrat de banque-risques-v1 : appel SANS dossier (rien n'est écrit), `lon` = `lng`, dossier d'un autre compte refusé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Aucun réseau : GoTrue est simulé, la base et Géorisques sont remplacés par des doublures. Clés et JWT FACTICES.
import * as na from 'node:assert/strict';
import { identifierAppelant } from '../_shared/auth/appelant.ts';
import { lireContrat, lngDepuisEntree, peutAccederAuDossier, traiterBanqueRisques, type DossierLu, type ParamsAnalyse } from './contrat.ts';

const CLE_SECRETE = 'sb_secret_' + 'x'.repeat(30);
const JWT_ALICE = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhIn0.signature-factice-alice';
const JWT_BOB = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJiIn0.signature-factice-bob';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
};
const fauxGoTrue = (async (_url: string, init: { headers: Record<string, string> }) => {
  const j = init.headers.Authorization.slice(7);
  if (j === JWT_ALICE) return new Response(JSON.stringify({ id: ALICE, role: 'authenticated' }), { status: 200 });
  if (j === JWT_BOB) return new Response(JSON.stringify({ id: BOB, role: 'authenticated' }), { status: 200 });
  return new Response(JSON.stringify({ msg: 'invalid claim: missing sub claim' }), { status: 403 });
}) as unknown as typeof fetch;

const DOSSIER_ALICE: DossierLu = { id: 'dossier-alice', user_id: ALICE, lat: 43.48, lng: -1.56, adresse: '1 rue Factice, Ascain', commune_insee: '64065', parcelle_id: null };
const DOSSIER_SANS_PROPRIETAIRE: DossierLu = { ...DOSSIER_ALICE, id: 'dossier-orphelin', user_id: null };
const RISKS = { provider: 'georisques', scoring: { score: 70, grade: 'B', level_label: 'Modéré', confidence: 0.8, rationale: [], items: [] } };

function doublures(o: { cached?: boolean } = {}) {
  const journal = { dossiers: [] as string[], analyses: [] as ParamsAnalyse[], ecritures: [] as Array<[string, string | null]> };
  const deps = {
    identifier: (r: Request) => identifierAppelant(r, ['service', 'utilisateur'], { env: (k: string) => ENV[k], fetch: fauxGoTrue }),
    chargerDossier: async (id: string) => {
      journal.dossiers.push(id);
      const d = [DOSSIER_ALICE, DOSSIER_SANS_PROPRIETAIRE].find((x) => x.id === id) ?? null;
      return { dossier: d, erreur: d ? undefined : { code: 'PGRST116' } };
    },
    analyser: async (p: ParamsAnalyse) => { journal.analyses.push(p); return { ok: true as const, risks: RISKS, cached: o.cached === true, code_insee: '64065' }; },
    enregistrer: async (id: string, _r: unknown, insee: string | null) => { journal.ecritures.push([id, insee]); return {}; },
  };
  return { deps, journal };
}
const post = (jeton: string | null, corps: unknown) => new Request('https://x/functions/v1/banque-risques-v1', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: ENV.SUPABASE_ANON_KEY, ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
  body: JSON.stringify(corps),
});

Deno.test('Pré-vol CORS : OPTIONS → 200 avec en-têtes CORS, sans contrôle ni lecture', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(new Request('https://x', { method: 'OPTIONS' }), deps);
  na.equal(r.status, 200);
  na.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  na.match(r.headers.get('Access-Control-Allow-Headers') ?? '', /authorization/);
  na.equal(journal.analyses.length, 0);
});

Deno.test('Clé anon seule ou aucun jeton : 401 (CORS), ni dossier lu, ni analyse', async () => {
  for (const jeton of [JWT_ANON, null]) {
    const { deps, journal } = doublures();
    const r = await traiterBanqueRisques(post(jeton, { lat: 43.48, lng: -1.56 }), deps);
    na.equal(r.status, 401);
    na.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    na.deepEqual(await r.json(), { success: false, error: 'UNAUTHORIZED' });
    na.equal(journal.dossiers.length + journal.analyses.length + journal.ecritures.length, 0);
  }
});

Deno.test('SANS dossier (lat + lng) : analyse renvoyée, rien écrit, même si persist: true est demandé', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(post(JWT_ALICE, { lat: 43.48, lng: -1.56, persist: true }), deps);
  na.equal(r.status, 200);
  na.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
  const b = await r.json();
  na.equal(b.dossierId, null);
  na.equal(b.persisted, false);
  na.equal(b.cached, false);
  na.equal(b.risks.scoring.grade, 'B');
  na.equal(journal.dossiers.length, 0, 'aucune lecture de banque_dossiers');
  na.equal(journal.ecritures.length, 0, 'aucune écriture dans banque_dossiers');
  na.equal(journal.analyses.length, 1);
  const p = journal.analyses[0];
  na.deepEqual(p.entree, { lat: 43.48, lng: -1.56 });
  na.equal(p.dossierId, null);
  na.equal(p.origineBase, 'entree');
  na.equal(p.communeSeuleAutorisee, true);
  na.deepEqual(p.base, { lat: null, lng: null, adresse: null, commune_insee: null, parcelle_id: null });
});

Deno.test('`lon` accepté comme synonyme de `lng` (appel actuel des pages Risques) ; `lng` l’emporte si les deux sont là', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(post(JWT_ALICE, { lat: 48.8638, lon: 2.2797, commune_insee: '75116' }), deps);
  na.equal(r.status, 200);
  na.deepEqual(journal.analyses[0].entree, { lat: 48.8638, lng: 2.2797 });
  na.equal(journal.analyses[0].base.commune_insee, '75116');
  na.equal(lngDepuisEntree({ lng: 1, lon: 2 }), 1);
  na.equal(lngDepuisEntree({ lon: 2 }), 2);
  na.equal(lngDepuisEntree({ lon: '2' }), undefined);
  const c = lireContrat({ lat: 1, lon: 2 });
  na.ok(c.ok && c.entree.lng === 2);
});

Deno.test('SANS dossier : commune seule acceptée ; sans aucune localisation → 400 en français, sans analyse', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(post(JWT_ALICE, { commune_insee: '64065' }), deps);
  na.equal(r.status, 200);
  na.equal(journal.analyses[0].base.commune_insee, '64065');
  na.equal(journal.analyses[0].communeSeuleAutorisee, true);
  for (const corps of [{}, { commune_insee: '6406' }, { lat: 43.48 }, { lon: -1.56 }, { adresse: '   ' }, { dossierId: '   ' }]) {
    const d = doublures();
    const x = await traiterBanqueRisques(post(JWT_ALICE, corps), d.deps);
    na.equal(x.status, 400, JSON.stringify(corps));
    na.match((await x.json()).error, /Localisation manquante/);
    na.equal(d.journal.analyses.length, 0);
  }
  // adresse seule ou parcelle seule : acceptées (résolues comme avant par la fonction)
  for (const corps of [{ adresse: '1 rue Factice, Ascain' }, { parcel_id: '64065000AI0001' }]) na.equal(lireContrat(corps).ok, true);
});

Deno.test('AVEC dossier d’un AUTRE compte : 404 « Dossier not found », ni analyse ni écriture', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(post(JWT_BOB, { dossierId: 'dossier-alice' }), deps);
  na.equal(r.status, 404);
  na.deepEqual(await r.json(), { error: 'Dossier not found' });
  na.equal(journal.analyses.length, 0);
  na.equal(journal.ecritures.length, 0);
});

Deno.test('AVEC dossier sans propriétaire (user_id null) : refusé à un compte, accepté pour un appel serveur', async () => {
  const a = doublures();
  na.equal((await traiterBanqueRisques(post(JWT_ALICE, { dossierId: 'dossier-orphelin' }), a.deps)).status, 404);
  na.equal(a.journal.ecritures.length, 0);
  const s = doublures();
  const r = await traiterBanqueRisques(post(CLE_SECRETE, { dossierId: 'dossier-orphelin' }), s.deps);
  na.equal(r.status, 200);
  na.equal((await r.json()).persisted, true);
  na.deepEqual(s.journal.ecritures, [['dossier-orphelin', '64065']]);
});

Deno.test('AVEC son propre dossier : lu, analysé à partir du dossier, enregistré (comportement d’avant)', async () => {
  const { deps, journal } = doublures();
  const r = await traiterBanqueRisques(post(JWT_ALICE, { dossierId: ' dossier-alice ', lon: 5 }), deps);
  na.equal(r.status, 200);
  const b = await r.json();
  na.equal(b.dossierId, 'dossier-alice');
  na.equal(b.persisted, true);
  na.equal(b.cached, false);
  const p = journal.analyses[0];
  na.equal(p.origineBase, 'dossier');
  na.equal(p.communeSeuleAutorisee, false);
  na.deepEqual(p.base, { lat: 43.48, lng: -1.56, adresse: '1 rue Factice, Ascain', commune_insee: '64065', parcelle_id: null });
  na.deepEqual(p.entree, { lng: 5 });
  na.deepEqual(journal.ecritures, [['dossier-alice', '64065']]);
});

Deno.test('AVEC dossier : persist: false ou réponse du cache → aucune écriture (comme avant) ; dossier inexistant → 404 avec détails', async () => {
  const a = doublures();
  const r1 = await (await traiterBanqueRisques(post(JWT_ALICE, { dossierId: 'dossier-alice', persist: false }), a.deps)).json();
  na.equal(r1.persisted, false);
  na.equal(a.journal.ecritures.length, 0);
  const c = doublures({ cached: true });
  const r2 = await (await traiterBanqueRisques(post(JWT_ALICE, { dossierId: 'dossier-alice' }), c.deps)).json();
  na.deepEqual([r2.cached, r2.persisted], [true, false]);
  na.equal(c.journal.ecritures.length, 0);
  const n = doublures();
  const r3 = await traiterBanqueRisques(post(JWT_ALICE, { dossierId: 'inconnu' }), n.deps);
  na.equal(r3.status, 404);
  na.deepEqual(await r3.json(), { error: 'Dossier not found', details: { code: 'PGRST116' } });
});

Deno.test('peutAccederAuDossier : service oui ; propriétaire oui ; autre compte, user_id vide ou absent non', () => {
  na.equal(peutAccederAuDossier({ type: 'service' }, { user_id: null }), true);
  na.equal(peutAccederAuDossier({ type: 'utilisateur', userId: ALICE }, { user_id: ALICE }), true);
  na.equal(peutAccederAuDossier({ type: 'utilisateur', userId: BOB }, { user_id: ALICE }), false);
  na.equal(peutAccederAuDossier({ type: 'utilisateur', userId: '' }, { user_id: '' }), false);
  na.equal(peutAccederAuDossier({ type: 'utilisateur', userId: ALICE }, {}), false);
  na.equal(peutAccederAuDossier({ type: 'cron' }, { user_id: ALICE }), false);
});

Deno.test('GET → 405 « POST only » (inchangé) ; corps non JSON → 500 « Unhandled error » (inchangé)', async () => {
  const { deps } = doublures();
  na.equal((await traiterBanqueRisques(new Request('https://x', { method: 'GET' }), deps)).status, 405);
  const r = await traiterBanqueRisques(new Request('https://x', { method: 'POST', headers: { Authorization: `Bearer ${JWT_ALICE}` }, body: 'pas du json' }), deps);
  na.equal(r.status, 500);
  na.equal((await r.json()).error, 'Unhandled error');
});

Deno.test('index.ts branché sur le contrat : contrôle d’appelant, propriétaire lu, banque_dossiers touchée en 2 points seulement', () => {
  const src = Deno.readTextFileSync(new URL('./index.ts', import.meta.url));
  na.match(src, /serve\(\(req\) =>\s*\n\s*traiterBanqueRisques\(req,/);
  na.match(src, /identifierAppelant\(r, \["service", "utilisateur"\]\)/);
  na.match(src, /select\("id, lat, lng, adresse, commune_insee, parcelle_id, user_id"\)/);
  na.equal((src.match(/\.from\("banque_dossiers"\)/g) ?? []).length, 2);
  na.doesNotMatch(src, /Missing dossierId/);
  const commune = src.slice(src.indexOf('function buildCandidatesCommune'), src.indexOf('// SCORING INLINE'));
  na.match(commune, /gaspar\/catnat\?code_insee=/);
  na.match(commune, /urlPprCommune\(f, codeGaspar\)/);
  na.doesNotMatch(commune, /latlon/);
});
