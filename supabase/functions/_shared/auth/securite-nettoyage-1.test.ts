// node --experimental-transform-types --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/auth/securite-nettoyage-1.test.ts
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 — dvf-comparables-v1 et risk-study-v1 réservées aux comptes connectés et au serveur.
// Aucun réseau : GoTrue est simulé. Toutes les clés ci-dessous sont FACTICES, fabriquées pour le test.
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exigerAppelant } from './exigerAppelant.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const SECRET_CRON = 'c'.repeat(48);
const CLE_SECRETE = 'sb_secret_' + 'x'.repeat(30);
const CLE_LEGACY = 'eyJhbGciOiJIUzI1NiJ9.' + 'eyJyb2xlIjoic2VydmljZV9yb2xlIn0' + '.signature-factice-service';
const JWT_UTILISATEUR = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice-utilisateur';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const UID = '22222222-2222-4222-8222-222222222222';
const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
  SUPABASE_SERVICE_ROLE_KEY: CLE_LEGACY,
  MIMMOZA_CRON_SECRET: SECRET_CRON,
};
const env = (k: string) => ENV[k];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

function fauxGoTrue() {
  const appels: string[] = [];
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    appels.push(url);
    if (init.headers.Authorization.slice(7) === JWT_UTILISATEUR) return new Response(JSON.stringify({ id: UID, role: 'authenticated' }), { status: 200 });
    return new Response(JSON.stringify({ msg: 'invalid claim: missing sub claim' }), { status: 403 });
  }) as unknown as typeof fetch;
  return { f, appels };
}

/** Gestionnaire témoin : lit le corps (comme dvf-comparables-v1 / risk-study-v1) et répond 200. */
function temoin() {
  const recus: Request[] = [];
  const g = async (req: Request) => {
    recus.push(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const corps = await req.json().catch(() => ({}));
    return new Response(JSON.stringify({ ok: true, corps }), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });
  };
  return { g, recus };
}
const post = (h: Record<string, string>) => new Request('https://x/functions/v1/risk-study-v1', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify({ commune_insee: '75056' }),
});

Deno.test('Appel anonyme (clé anon publique, ou rien) : 401 JSON avec CORS, corps non lu, gestionnaire non appelé', async () => {
  const cas: Record<string, string>[] = [{ Authorization: `Bearer ${JWT_ANON}`, apikey: JWT_ANON }, { Authorization: 'Bearer sb_publishable_factice' }, {}];
  for (const h of cas) {
    const { g, recus } = temoin();
    const req = post(h);
    const r = await exigerAppelant(['service', 'utilisateur'], CORS, g, { env, fetch: fauxGoTrue().f })(req);
    na.equal(r.status, 401);
    na.equal(r.headers.get('Content-Type'), 'application/json');
    na.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    na.deepEqual(await r.json(), { success: false, error: 'UNAUTHORIZED' });
    na.equal(recus.length, 0);
    na.equal(req.bodyUsed, false);
  }
});

Deno.test('Utilisateur connecté (JWT vérifié par GoTrue) : accepté, réponse du gestionnaire inchangée', async () => {
  const { g, recus } = temoin();
  const go = fauxGoTrue();
  const r = await exigerAppelant(['service', 'utilisateur'], CORS, g, { env, fetch: go.f })(post({ Authorization: `Bearer ${JWT_UTILISATEUR}` }));
  na.equal(r.status, 200);
  na.deepEqual(await r.json(), { ok: true, corps: { commune_insee: '75056' } });
  na.equal(recus.length, 1);
  na.deepEqual(go.appels, ['https://projet-test.supabase.co/auth/v1/user']);
});

Deno.test('Serveur (clé sb_secret de copilot-chat / etude-parcelle-v1, clé legacy de smartscore-enriched-v3) : accepté sans appel GoTrue', async () => {
  for (const cle of [CLE_SECRETE, CLE_LEGACY]) {
    const { g, recus } = temoin();
    const go = fauxGoTrue();
    const r = await exigerAppelant(['service', 'utilisateur'], CORS, g, { env, fetch: go.f })(post({ Authorization: `Bearer ${cle}`, apikey: cle }));
    na.equal(r.status, 200);
    na.equal(recus.length, 1);
    na.equal(go.appels.length, 0);
  }
});

Deno.test('Secret cron seul : refusé (ces deux fonctions n’ont pas d’appel planifié) ; pré-vol OPTIONS : passe sans contrôle', async () => {
  const a = temoin();
  const r = await exigerAppelant(['service', 'utilisateur'], CORS, a.g, { env, fetch: fauxGoTrue().f })(post({ 'x-mimmoza-cron': SECRET_CRON }));
  na.equal(r.status, 401);
  na.equal(a.recus.length, 0);
  const b = temoin();
  const go = fauxGoTrue();
  const o = await exigerAppelant(['service', 'utilisateur'], CORS, b.g, { env, fetch: go.f })(new Request('https://x/f', { method: 'OPTIONS' }));
  na.equal(o.status, 204);
  na.equal(o.headers.get('Access-Control-Allow-Origin'), '*');
  na.equal(go.appels.length, 0);
});

// ── Câblage (lecture du code) ────────────────────────────────────────────────
const lire = (chemin: string) => sansCR(readFileSync(new URL(chemin, import.meta.url), 'utf8'));

Deno.test('Câblage — dvf-comparables-v1 et risk-study-v1 : serve(exigerAppelant(["service", "utilisateur"], corsHeaders, …)) avant toute lecture du corps', () => {
  for (const fn of ['dvf-comparables-v1', 'risk-study-v1']) {
    const src = lire(`../../${fn}/index.ts`);
    na.match(src, /import \{ exigerAppelant \} from "\.\.\/_shared\/auth\/exigerAppelant\.ts";/, fn);
    const i = src.indexOf('serve(exigerAppelant(["service", "utilisateur"], corsHeaders, async (req: Request): Promise<Response> => {');
    na.ok(i > 0, `${fn} : contrôle absent`);
    const j = src.indexOf('req.json()');
    na.ok(j > i, `${fn} : le corps est lu avant le contrôle`);
    na.equal((src.match(/serve\(/g) ?? []).length, 1, `${fn} : un seul point d'entrée`);
    na.ok(src.trimEnd().endsWith('}));'), `${fn} : enveloppe non refermée`);
  }
});

Deno.test('Câblage — appelants serveur inchangés : ils envoient déjà une clé de service', () => {
  const chat = lire('../../copilot-chat/index.ts');
  na.match(chat, /'Authorization': `Bearer \$\{serviceKey\}`/);
  na.match(chat, /readFirstJsonKey\(Deno\.env\.get\("SUPABASE_SECRET_KEYS"\)\)/);
  const etude = lire('../../etude-parcelle-v1/index.ts');
  na.match(etude, /headers: \{ Authorization: `Bearer \$\{key\}`, apikey: key, 'Content-Type': 'application\/json' \}/);
  na.match(etude, /try \{ key = serviceKey\(\); \}/);
  const ss3 = lire('../../smartscore-enriched-v3/index.ts');
  na.match(ss3, /if \(serviceKey\) \{ headers\["Authorization"\] = "Bearer " \+ serviceKey;/);
  na.match(ss3, /const serviceKey = Deno\.env\.get\("SERVICE_ROLE_KEY"\) \?\? Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\) \?\? "";/);
  na.match(lire('../../copilot-health-cases-v1/index.ts'), /const FN_AUTH = env\('SUPABASE_SERVICE_ROLE_KEY'\) \|\| env\('SUPABASE_ANON_KEY'\);/);
});

Deno.test('config.toml — verify_jwt reste false pour les deux fonctions (le contrôle est dans le code)', () => {
  const toml = lire('../../../config.toml');
  for (const fn of ['dvf-comparables-v1', 'risk-study-v1']) {
    na.match(toml, new RegExp(`\\[functions\\.${fn}\\]\\n(?:#[^\\n]*\\n)*verify_jwt = false`), fn);
  }
});
