// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/auth/secu-audit-2.test.ts
// =============================================================================
// SECU-AUDIT-2 (17/12/2026) — smartscore-enriched-v2 et smartscore-report-v1 (verify_jwt = false en production) :
// l'ancien contrôle « x-api-key » laissait passer TOUTE requête portant un en-tête Origin (n'importe quel navigateur,
// n'importe quel site) ou toute requête si API_SECRET_KEY manquait. Elles passent désormais par exigerAppelant
// (clé de service ou compte connecté). Aucun réseau : GoTrue est simulé ; clés FACTICES.
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exigerAppelant } from './exigerAppelant.ts';
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const CLE_SECRETE = 'sb_secret_' + 'y'.repeat(30);
const JWT_UTILISATEUR = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice-utilisateur';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
};
const env = (k: string) => ENV[k];
const CORS = { 'Access-Control-Allow-Origin': '*' };
const fauxGoTrue = (async (_url: string, init: { headers: Record<string, string> }) =>
  init.headers.Authorization.slice(7) === JWT_UTILISATEUR
    ? new Response(JSON.stringify({ id: '33333333-3333-4333-8333-333333333333', role: 'authenticated' }), { status: 200 })
    : new Response('{}', { status: 403 })) as unknown as typeof fetch;

const FONCTIONS = ['smartscore-enriched-v2', 'smartscore-report-v1'];

Deno.test('Câblage : les 2 fonctions passent par exigerAppelant(service, utilisateur) ; plus de contournement « Origin »', () => {
  for (const f of FONCTIONS) {
    const src = sansCR(readFileSync(`supabase/functions/${f}/index.ts`, 'utf8'));
    na.ok(src.includes('import { exigerAppelant } from "../_shared/auth/exigerAppelant.ts";'), `${f} : import`);
    na.ok(src.includes('Deno.serve(exigerAppelant(["service", "utilisateur"], corsHeaders, handlePost));'), `${f} : câblage`);
    na.equal(src.match(/Deno\.serve\(/g)?.length, 1, `${f} : un seul Deno.serve`);
    na.ok(!src.includes('checkApiKey'), `${f} : ancien contrôle retiré`);
    na.ok(!src.includes('on autorise temporairement'), `${f} : plus de passe-droit navigateur`);
  }
});

Deno.test('verify_jwt reste false pour ces 2 fonctions (le contrôle est dans le code)', () => {
  const toml = sansCR(readFileSync('supabase/config.toml', 'utf8'));
  for (const f of FONCTIONS) {
    const bloc = toml.split(`[functions.${f}]`)[1]?.split('\n[')[0] ?? '';
    na.match(bloc, /verify_jwt = false/, f);
  }
});

Deno.test('Navigateur quelconque (Origin, sans jeton ou clé anon) : 401, gestionnaire jamais appelé', async () => {
  let appels = 0;
  const g = async () => { appels++; return new Response('{}', { status: 200 }); };
  for (const h of [{ Origin: 'https://site-tiers.example' }, { Origin: 'https://site-tiers.example', Authorization: `Bearer ${JWT_ANON}` }]) {
    const req = new Request('https://x/functions/v1/smartscore-enriched-v2', { method: 'POST', headers: h, body: '{"postal_code":"75001","type_local":"Appartement"}' });
    const r = await exigerAppelant(['service', 'utilisateur'], CORS, g, { env, fetch: fauxGoTrue })(req);
    na.equal(r.status, 401);
  }
  na.equal(appels, 0);
});

Deno.test('Compte connecté et clé de service : acceptés ; OPTIONS libre', async () => {
  let appels = 0;
  const g = async () => { appels++; return new Response('{}', { status: 200 }); };
  const h = exigerAppelant(['service', 'utilisateur'], CORS, g, { env, fetch: fauxGoTrue });
  na.equal((await h(new Request('https://x/f', { method: 'POST', headers: { Authorization: `Bearer ${JWT_UTILISATEUR}` }, body: '{}' }))).status, 200);
  na.equal((await h(new Request('https://x/f', { method: 'POST', headers: { Authorization: `Bearer ${CLE_SECRETE}` }, body: '{}' }))).status, 200);
  na.equal((await h(new Request('https://x/f', { method: 'OPTIONS' }))).status, 200);
  na.equal(appels, 3);
});
