// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/valuation-engine/analyseRapide.test.ts
// =============================================================================
// ANALYSE-RAPIDE-SERVEUR-1 — le serveur (valuation-engine) clôt / rembourse le ticket d'analyse rapide.
// Aucun réseau : GoTrue et PostgREST sont simulés. Toutes les clés ci-dessous sont FACTICES.
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traiterAnalyseRapide, type ReponseMoteur } from './analyseRapide.ts';

const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');
const CLE_SECRETE = 'sb_secret_' + 'x'.repeat(30);
const JWT_UTILISATEUR = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice-utilisateur';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const UID = '22222222-2222-4222-8222-222222222222';
const TICKET = '33333333-3333-4333-8333-333333333333';
const BASE: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
};
const envDe = (extra: Record<string, string> = {}) => (k: string) => ({ ...BASE, ...extra } as Record<string, string>)[k];
const ALLUME = { ANALYSE_RAPIDE_CLOTURE_SERVEUR: 'actif' };
const OBLIGATOIRE = { ANALYSE_RAPIDE_TICKET_OBLIGATOIRE: 'actif' };

/** GoTrue + PostgREST simulés ; `cloture` = réponse de cloturer_analyse_rapide_serveur. */
function faux(cloture: (corps: { p_ticket: string; p_user: string; p_reussi: boolean }) => Response) {
  const appels: { url: string; corps?: Record<string, unknown>; auth?: string }[] = [];
  const f = (async (url: string, init: { headers: Record<string, string>; body?: string }) => {
    const corps = init.body ? JSON.parse(init.body) : undefined;
    appels.push({ url, corps, auth: init.headers.Authorization });
    if (url.endsWith('/auth/v1/user')) {
      if (init.headers.Authorization.slice(7) === JWT_UTILISATEUR) return new Response(JSON.stringify({ id: UID, role: 'authenticated' }), { status: 200 });
      return new Response('{}', { status: 403 });
    }
    if (url.endsWith('/rest/v1/rpc/cloturer_analyse_rapide_serveur')) return cloture(corps);
    return new Response('inattendu', { status: 500 });
  }) as unknown as typeof fetch;
  return { f, appels };
}
const okBd = (statut: string | null, rembourse: boolean, raison: string | null) =>
  () => new Response(JSON.stringify({ statut, rembourse, raison }), { status: 200 });

const req = (auth?: string) => new Request('https://x/functions/v1/valuation-engine', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: '{}',
});
const RESULTAT = { estimatedValue: 300000, comparables: [] };
const reussit = (): ReponseMoteur => ({ status: 200, body: RESULTAT });
const echoue = (): ReponseMoteur => ({ status: 400, body: { error: 'latitude/longitude requis' } });

Deno.test('ÉTEINT : réponse identique (même objet), aucun appel réseau, même avec un ticket', async () => {
  for (const calculer of [reussit, echoue]) {
    const attendu = calculer();
    const { f, appels } = faux(okBd('termine', false, null));
    const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, () => attendu, { env: envDe(), fetch: f });
    na.equal(r, attendu);
    na.equal(appels.length, 0);
  }
  // valeur autre que « actif » : éteint
  const { f, appels } = faux(okBd('termine', false, null));
  const attendu = reussit();
  const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, () => attendu,
    { env: envDe({ ANALYSE_RAPIDE_CLOTURE_SERVEUR: 'oui', ANALYSE_RAPIDE_TICKET_OBLIGATOIRE: 'true' }), fetch: f });
  na.equal(r, attendu); na.equal(appels.length, 0);
});

Deno.test('ALLUMÉ : la liste COPILOT_INTERRUPTEURS allume aussi', async () => {
  const { f, appels } = faux(okBd('termine', false, null));
  const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit,
    { env: envDe({ COPILOT_INTERRUPTEURS: 'ANALYSE_RAPIDE_CLOTURE_SERVEUR' }), fetch: f });
  na.equal(r.status, 200);
  na.equal(appels.filter((a) => a.url.endsWith('cloturer_analyse_rapide_serveur')).length, 1);
});

Deno.test('ALLUMÉ, réussite : ticket clos par le SERVEUR (p_reussi = true, compte vérifié par GoTrue, clé de service)', async () => {
  const { f, appels } = faux(okBd('termine', false, null));
  const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit, { env: envDe(ALLUME), fetch: f });
  na.equal(r.status, 200);
  na.deepEqual(r.body, { ...RESULTAT, analyseRapide: { statut: 'termine', rembourse: false, raison: null } });
  const rpc = appels.find((a) => a.url.endsWith('cloturer_analyse_rapide_serveur'))!;
  na.deepEqual(rpc.corps, { p_ticket: TICKET, p_user: UID, p_reussi: true });
  na.equal(rpc.auth, `Bearer ${CLE_SECRETE}`);
});

Deno.test('ALLUMÉ, échec du moteur : remboursement décidé par le SERVEUR (p_reussi = false), statut d\'erreur conservé', async () => {
  const { f, appels } = faux(okBd('rembourse', true, null));
  const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, echoue, { env: envDe(ALLUME), fetch: f });
  na.equal(r.status, 400);
  na.deepEqual(r.body, { error: 'latitude/longitude requis', analyseRapide: { statut: 'rembourse', rembourse: true, raison: null } });
  na.equal(appels.find((a) => a.url.endsWith('cloturer_analyse_rapide_serveur'))!.corps!.p_reussi, false);
});

Deno.test('ALLUMÉ : le compte est celui du JWT, jamais un identifiant du corps', async () => {
  const { f, appels } = faux(okBd('termine', false, null));
  await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET, userId: 'autre', p_user: 'autre' }, reussit, { env: envDe(ALLUME), fetch: f });
  na.equal(appels.find((a) => a.url.endsWith('cloturer_analyse_rapide_serveur'))!.corps!.p_user, UID);
});

Deno.test('ALLUMÉ (non obligatoire) : sans ticket, ticket mal formé, clé anon ou clé de service → calcul comme avant, aucune clôture', async () => {
  const cas: [string | undefined, unknown][] = [
    [JWT_UTILISATEUR, {}], [JWT_UTILISATEUR, { ticketAnalyseRapide: 'pas-un-uuid' }],
    [JWT_ANON, { ticketAnalyseRapide: TICKET }], [undefined, { ticketAnalyseRapide: TICKET }],
    [CLE_SECRETE, { ticketAnalyseRapide: TICKET }],
  ];
  for (const [auth, corps] of cas) {
    const { f, appels } = faux(okBd('termine', false, null));
    const attendu = reussit();
    const r = await traiterAnalyseRapide(req(auth), corps, () => attendu, { env: envDe(ALLUME), fetch: f });
    na.equal(r, attendu);
    na.equal(appels.filter((a) => a.url.includes('/rest/v1/')).length, 0);
  }
});

Deno.test('ALLUMÉ (non obligatoire) : ticket déjà clos / clôture impossible → résultat rendu quand même (pas de régression)', async () => {
  for (const cl of [okBd('termine', false, 'DEJA_CLOS'), () => new Response('x', { status: 500 })]) {
    const { f } = faux(cl);
    const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit, { env: envDe(ALLUME), fetch: f });
    na.equal(r.status, 200);
    na.equal((r.body as { estimatedValue: number }).estimatedValue, 300000);
  }
});

Deno.test('OBLIGATOIRE : sans compte → 401 ; compte sans ticket → 402 ; moteur non appelé', async () => {
  let appelsMoteur = 0;
  const calculer = () => { appelsMoteur++; return reussit(); };
  const { f } = faux(okBd('termine', false, null));
  na.equal((await traiterAnalyseRapide(req(JWT_ANON), { ticketAnalyseRapide: TICKET }, calculer, { env: envDe(OBLIGATOIRE), fetch: f })).status, 401);
  na.equal((await traiterAnalyseRapide(req(), {}, calculer, { env: envDe(OBLIGATOIRE), fetch: f })).status, 401);
  const r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), {}, calculer, { env: envDe(OBLIGATOIRE), fetch: f });
  na.equal(r.status, 402); na.equal((r.body as { code: string }).code, 'TICKET_REQUIS');
  na.equal(appelsMoteur, 0);
});

Deno.test('OBLIGATOIRE : ticket déjà utilisé → 402 sans résultat ; clôture impossible → 503 (réessayable) ; valide → 200', async () => {
  let r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit, { env: envDe(OBLIGATOIRE), fetch: faux(okBd('termine', false, 'DEJA_CLOS')).f });
  na.equal(r.status, 402); na.equal((r.body as { estimatedValue?: number }).estimatedValue, undefined);
  r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit, { env: envDe(OBLIGATOIRE), fetch: faux(() => new Response('x', { status: 500 })).f });
  na.equal(r.status, 503);
  r = await traiterAnalyseRapide(req(JWT_UTILISATEUR), { ticketAnalyseRapide: TICKET }, reussit, { env: envDe(OBLIGATOIRE), fetch: faux(okBd('termine', false, null)).f });
  na.equal(r.status, 200);
});

Deno.test('OBLIGATOIRE : la clé de service (api-gateway) n\'est pas concernée', async () => {
  const { f, appels } = faux(okBd('termine', false, null));
  const attendu = reussit();
  const r = await traiterAnalyseRapide(req(CLE_SECRETE), {}, () => attendu, { env: envDe(OBLIGATOIRE), fetch: f });
  na.equal(r, attendu); na.equal(appels.length, 0);
});

Deno.test('Câblage : index.ts passe par traiterAnalyseRapide ; verify_jwt inchangé (true)', () => {
  const src = sansCR(readFileSync(new URL('./index.ts', import.meta.url), 'utf8'));
  na.match(src, /import \{ traiterAnalyseRapide \} from '\.\/analyseRapide\.ts';/);
  na.match(src, /const r = await traiterAnalyseRapide\(req, input, evaluer\);\n  return json\(r\.body, r\.status\);/);
  const cfg = sansCR(readFileSync(new URL('../../config.toml', import.meta.url), 'utf8'));
  na.match(cfg, /\[functions\.valuation-engine\]\nverify_jwt = true/);
});
