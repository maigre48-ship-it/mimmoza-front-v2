// deno test --no-lock --no-check --node-modules-dir=none -A supabase/functions/_shared/auth/appelant.test.ts
// (sans Deno : node --import ./docs/securite/outils/deno-test-shim.mjs --test supabase/functions/_shared/auth/appelant.test.ts)
// =============================================================================
// SÉCURITÉ P0 — contrôle de l'appelant des Edge Functions publiques (verify_jwt = false)
// et des fonctions déclenchées par pg_cron. Aucun réseau : GoTrue est simulé.
// Toutes les clés ci-dessous sont FACTICES, fabriquées pour le test.
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clesService, estAppelCron, estAppelService, identifierAppelant, utilisateurDuJwt } from './appelant.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const SECRET_CRON = 'c'.repeat(48);
const CLE_SECRETE = 'sb_secret_' + 'x'.repeat(30);
const CLE_LEGACY = 'eyJhbGciOiJIUzI1NiJ9.' + 'eyJyb2xlIjoic2VydmljZV9yb2xlIn0' + '.signature-factice-service';
const JWT_UTILISATEUR = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice-utilisateur';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const UID = '11111111-1111-4111-8111-111111111111';

const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
  SUPABASE_SERVICE_ROLE_KEY: CLE_LEGACY,
  MIMMOZA_CRON_SECRET: SECRET_CRON,
};
const env = (k: string) => ENV[k];

/** Faux GoTrue : seul JWT_UTILISATEUR est un compte connecté. */
function fauxGoTrue() {
  const appels: string[] = [];
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    appels.push(url);
    const jeton = init.headers.Authorization.slice(7);
    if (jeton === JWT_UTILISATEUR) return new Response(JSON.stringify({ id: UID, role: 'authenticated' }), { status: 200 });
    return new Response(JSON.stringify({ msg: 'invalid claim: missing sub claim' }), { status: 403 });
  }) as unknown as typeof fetch;
  return { f, appels };
}

const req = (h: Record<string, string>) => new Request('https://x/functions/v1/f', { method: 'POST', headers: h });

Deno.test('cron : secret exact accepté ; faux secret, secret absent ou trop court refusés', () => {
  na.equal(estAppelCron(req({ 'x-mimmoza-cron': SECRET_CRON }), env), true);
  na.equal(estAppelCron(req({ 'x-mimmoza-cron': SECRET_CRON + 'x' }), env), false);
  na.equal(estAppelCron(req({}), env), false);
  na.equal(estAppelCron(req({ 'x-mimmoza-cron': 'court' }), (k) => (k === 'MIMMOZA_CRON_SECRET' ? 'court' : undefined)), false);
});

Deno.test('service : clé sb_secret et clé legacy acceptées ; clé anon et JWT utilisateur refusés', () => {
  na.deepEqual(clesService(env).sort(), [CLE_LEGACY, CLE_SECRETE].sort());
  na.equal(estAppelService(req({ Authorization: `Bearer ${CLE_SECRETE}` }), env), true);
  na.equal(estAppelService(req({ Authorization: `Bearer ${CLE_LEGACY}` }), env), true);
  na.equal(estAppelService(req({ Authorization: `Bearer ${JWT_ANON}` }), env), false);
  na.equal(estAppelService(req({ Authorization: `Bearer ${JWT_UTILISATEUR}` }), env), false);
  na.equal(estAppelService(req({}), env), false);
});

Deno.test('utilisateur : JWT d’un compte connecté accepté ; JWT anon (clé publique) refusé ; non-JWT refusé sans réseau', async () => {
  const g = fauxGoTrue();
  na.equal(await utilisateurDuJwt(req({ Authorization: `Bearer ${JWT_UTILISATEUR}` }), { env, fetch: g.f }), UID);
  na.equal(await utilisateurDuJwt(req({ Authorization: `Bearer ${JWT_ANON}` }), { env, fetch: g.f }), null);
  const avant = g.appels.length;
  na.equal(await utilisateurDuJwt(req({ Authorization: 'Bearer sb_publishable_factice' }), { env, fetch: g.f }), null);
  na.equal(await utilisateurDuJwt(req({}), { env, fetch: g.f }), null);
  na.equal(g.appels.length, avant);
  na.equal(g.appels[0], 'https://projet-test.supabase.co/auth/v1/user');
});

Deno.test('identifierAppelant : chaque fonction n’accepte que les appelants prévus', async () => {
  const g = fauxGoTrue();
  const o = { env, fetch: g.f };
  // Fonction cron (macro, gtfs, ao-watch) : un utilisateur connecté ne déclenche PAS l'ingestion.
  na.equal(await identifierAppelant(req({ Authorization: `Bearer ${JWT_UTILISATEUR}` }), ['cron', 'service'], o), null);
  na.deepEqual(await identifierAppelant(req({ 'x-mimmoza-cron': SECRET_CRON }), ['cron', 'service'], o), { type: 'cron' });
  // Ancien appel de pg_cron (Bearer anon) : refusé partout.
  na.equal(await identifierAppelant(req({ Authorization: `Bearer ${JWT_ANON}` }), ['cron', 'service', 'utilisateur'], o), null);
  // Fonction publique (bpe-proxy…) : utilisateur ou service.
  na.deepEqual(await identifierAppelant(req({ Authorization: `Bearer ${JWT_UTILISATEUR}` }), ['service', 'utilisateur'], o), { type: 'utilisateur', userId: UID });
  na.deepEqual(await identifierAppelant(req({ Authorization: `Bearer ${CLE_LEGACY}` }), ['service', 'utilisateur'], o), { type: 'service' });
  na.equal(await identifierAppelant(req({ 'x-mimmoza-cron': SECRET_CRON }), ['service', 'utilisateur'], o), null);
});

// ── Câblage dans les fonctions (lecture du code) ─────────────────────────────
const lire = (chemin: string) => sansCR(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
const ATTENDU: Record<string, string> = {
  'bpe-proxy': '"service", "utilisateur"',
  'plu-from-parcelle-v2': '"service", "utilisateur"',
  'terrain-analysis-v1': '"service", "utilisateur"',
  'macro-rates-refresh-v1': '"cron", "service"',
  'gtfs-ingest-v1': '"cron", "service"',
  'opportunity-watch-run': '"cron", "service", "utilisateur"',
  'ao-watch-run-v1': "'cron', 'service'",
};

Deno.test('Câblage — les 7 fonctions vérifient l’appelant AVANT de lire le corps de la requête', () => {
  for (const [fn, liste] of Object.entries(ATTENDU)) {
    const src = lire(`../../${fn}/index.ts`);
    const i = src.indexOf(`identifierAppelant(req, [${liste}])`);
    na.ok(i > 0, `${fn} : contrôle absent`);
    const j = src.indexOf('req.json()');
    na.ok(j < 0 || i < j, `${fn} : le corps est lu avant le contrôle`);
  }
});

Deno.test('Câblage — auth-bridge répond 410, bpe-proxy masque la clé ODS, opportunity-watch-run borne l’utilisateur', () => {
  const bridge = lire('../../auth-bridge/index.ts');
  na.match(bridge, /status: 410/);
  na.equal(bridge.includes('req.json()'), false);
  na.match(lire('../../bpe-proxy/index.ts'), /url\.replace\(\/\(\[\?&\]api_key=\)\[\^&\]\*\/, "\$1\*\*\*"\)/);
  const opp = lire('../../opportunity-watch-run/index.ts');
  na.match(opp, /query = query\.eq\("user_id", appelant\.userId\);/);
  na.match(opp, /watch_id requis/);
});

Deno.test('Câblage — config.toml : verify_jwt = false uniquement là où le code contrôle', () => {
  const toml = lire('../../../config.toml');
  for (const fn of [...Object.keys(ATTENDU), 'auth-bridge']) {
    na.match(toml, new RegExp(`\\[functions\\.${fn}\\]\\n# SÉCURITÉ P0[^\\n]*\\nverify_jwt = false`), fn);
  }
});
