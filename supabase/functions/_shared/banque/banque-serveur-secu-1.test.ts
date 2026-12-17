// supabase/functions/_shared/banque/banque-serveur-secu-1.test.ts — BANQUE-SERVEUR-SECU-1 (17-18/12/2026)
// Les quatre fonctions qui écrivent dans banque_dossiers avec la clé de service n'y touchent plus qu'au dossier de
// l'appelant authentifié : B ne lit ni ne réécrit le dossier de A ; A le peut ; sans JWT (ou clé anon seule) → 401.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
// Aucun réseau : GoTrue simulé ; la base est une FAUSSE base en mémoire derrière un faux client supabase-js
// (le vrai adaptateur depotSupabase est utilisé). Clés et JWT FACTICES.
import * as na from 'node:assert/strict';
import { identifierAppelant, type TypeAppelant } from '../auth/appelant.ts';
import { depotSupabase, estProprietaire, type LigneDossier } from './dossierProprietaire.ts';
import { traiterBanqueMarket } from '../../banque-market-v1/gestionnaire.ts';
import { traiterBanqueSmartscore } from '../../banque-smartscore-v1/gestionnaire.ts';
import { traiterRisksRefresh } from '../../risks-refresh-v1/gestionnaire.ts';
import { traiterEnrich, type StepResult } from '../../banque-operation-enrich-v1/gestionnaire.ts';

// Garde : aucun appel réseau réel pendant ces tests.
globalThis.fetch = (async (u: unknown) => { throw new Error(`réseau interdit dans ce test : ${String(u)}`); }) as typeof fetch;

const CLE_SECRETE = 'sb_secret_' + 'x'.repeat(30);
const JWT_A = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhIn0.signature-factice-a';
const JWT_B = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJiIn0.signature-factice-b';
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.signature-factice-anon';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ENV: Record<string, string> = {
  SUPABASE_URL: 'https://projet-test.supabase.co',
  SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: CLE_SECRETE }),
};
const fauxGoTrue = (async (_url: string, init: { headers: Record<string, string> }) => {
  const j = init.headers.Authorization.slice(7);
  if (j === JWT_A) return new Response(JSON.stringify({ id: A, role: 'authenticated' }), { status: 200 });
  if (j === JWT_B) return new Response(JSON.stringify({ id: B, role: 'authenticated' }), { status: 200 });
  return new Response(JSON.stringify({ msg: 'invalid claim: missing sub claim' }), { status: 403 });
}) as unknown as typeof fetch;
const identifier = (types: readonly TypeAppelant[]) => (r: Request) => identifierAppelant(r, types, { env: (k: string) => ENV[k], fetch: fauxGoTrue });

// ── Fausse base : table banque_dossiers en mémoire, faux client supabase-js (from / select / eq / update / insert) ──
type Ligne = LigneDossier;
function fausseBase(lignes: Ligne[]) {
  const table = new Map<string, Ligne>(lignes.map((l) => [l.id, structuredClone(l)]));
  const journal = { lectures: [] as string[], ecritures: [] as Array<{ id: string; patch: Record<string, unknown> }>, insertions: [] as Ligne[], upserts: 0 };
  const projeter = (l: Ligne, cols: string) => {
    if (cols.trim() === '*') return structuredClone(l);
    const o: Record<string, unknown> = {};
    for (const c of cols.split(',').map((x) => x.trim()).filter(Boolean)) o[c] = l[c] ?? null;
    return o;
  };
  const client = {
    from(nom: string) {
      na.equal(nom, 'banque_dossiers');
      return {
        select(cols: string) {
          const filtres: Array<[string, unknown]> = [];
          const q = {
            eq(c: string, v: unknown) { filtres.push([c, v]); return q; },
            async maybeSingle() {
              const l = [...table.values()].filter((x) => filtres.every(([c, v]) => x[c] === v));
              journal.lectures.push(String(filtres.find(([c]) => c === 'id')?.[1]));
              return { data: l[0] ? projeter(l[0], cols) : null, error: null };
            },
          };
          return q;
        },
        update(patch: Record<string, unknown>) {
          const filtres: Array<[string, unknown]> = [];
          const q = {
            eq(c: string, v: unknown) { filtres.push([c, v]); return q; },
            select(_c: string) {
              return {
                async maybeSingle() {
                  const l = [...table.values()].filter((x) => filtres.every(([c, v]) => x[c] === v));
                  for (const x of l) { Object.assign(x, structuredClone(patch)); journal.ecritures.push({ id: x.id, patch }); }
                  return { data: l[0] ? { id: l[0].id } : null, error: null };
                },
              };
            },
          };
          return q;
        },
        async insert(ligne: Ligne) {
          if (table.has(ligne.id)) return { error: { code: '23505', message: 'duplicate key value violates unique constraint "banque_dossiers_pkey"' } };
          table.set(ligne.id, structuredClone(ligne));
          journal.insertions.push(ligne);
          return { error: null };
        },
        upsert() { journal.upserts++; throw new Error('upsert interdit'); },
      };
    },
  };
  return { table, journal, depot: depotSupabase(client) };
}

const DOSSIER_A: Ligne = { id: 'DOSS-A', user_id: A, adresse: '1 rue Factice, Ascain', commune_insee: '64065', code_postal: '64310', lat: 43.31, lng: -1.62, market_data: { avant: true }, risks_data: { avant: true }, smartscore_data: null };
const ORPHELIN: Ligne = { ...DOSSIER_A, id: 'DOSS-2026-ORPHELIN', user_id: null };
const base = () => fausseBase([DOSSIER_A, ORPHELIN]);

const post = (jeton: string | null, corps: unknown, fonction = 'f') => new Request(`https://x/functions/v1/${fonction}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', apikey: ENV.SUPABASE_ANON_KEY, ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
  body: JSON.stringify(corps),
});

// ── Dépendances de calcul (aucun réseau) ──
const rpc = async (nom: string) => ({ data: { rpc: nom, valeur: 42 }, error: null });
const risksDeps = (b: ReturnType<typeof base>) => {
  const appels = { analyses: 0 };
  return {
    appels,
    deps: {
      identifier: identifier(['service', 'utilisateur']),
      depot: b.depot,
      geocodeBan: async () => ({ lat: 43.31, lng: -1.62, label: 'Ascain' }),
      reverseBan: async () => ({ citycode: '64065' }),
      analyser: async () => { appels.analyses++; return { raw: {}, summary: { flags: { inondation: 'none' } }, risks: [], scoring: { score: 80 }, unknownKeys: [] }; },
    },
  };
};

// ═══════════════════════════ module commun ═══════════════════════════
Deno.test('estProprietaire : propriétaire seul ; ligne sans propriétaire refusée à tout compte ; clé de service acceptée', () => {
  na.equal(estProprietaire({ type: 'utilisateur', userId: A }, { user_id: A }), true);
  na.equal(estProprietaire({ type: 'utilisateur', userId: B }, { user_id: A }), false);
  na.equal(estProprietaire({ type: 'utilisateur', userId: A }, { user_id: null }), false);
  na.equal(estProprietaire({ type: 'utilisateur', userId: '' }, { user_id: '' }), false);
  na.equal(estProprietaire({ type: 'service' }, { user_id: null }), true);
  na.equal(estProprietaire({ type: 'cron' }, { user_id: A }), false);
});

// ═══════════════════════════ banque-market-v1 ═══════════════════════════
const marketDeps = (b: ReturnType<typeof base>) => ({ identifier: identifier(['service', 'utilisateur']), depot: b.depot, rpc });

Deno.test('banque-market-v1 : sans JWT ou clé anon → 401, rien lu ni écrit', async () => {
  for (const j of [null, JWT_ANON]) {
    const b = base();
    const r = await traiterBanqueMarket(post(j, { dossierId: 'DOSS-A' }), marketDeps(b));
    na.equal(r.status, 401);
    na.equal(b.journal.lectures.length + b.journal.ecritures.length, 0);
  }
});
Deno.test('banque-market-v1 : B ne lit ni ne réécrit le dossier de A (403) ; dossier sans propriétaire → 403', async () => {
  for (const [j, id] of [[JWT_B, 'DOSS-A'], [JWT_A, 'DOSS-2026-ORPHELIN']] as const) {
    const b = base();
    const r = await traiterBanqueMarket(post(j, { dossierId: id, commune_insee: '75056' }), marketDeps(b));
    na.equal(r.status, 403);
    const c = await r.json();
    na.deepEqual(c, { success: false, error: 'FORBIDDEN' });
    na.equal(JSON.stringify(c).includes('64065'), false, 'aucune donnée du dossier renvoyée');
    na.equal(b.journal.ecritures.length, 0);
    na.deepEqual(b.table.get(id)!.market_data, { avant: true });
  }
});
Deno.test('banque-market-v1 : A lit et met à jour SON dossier (écriture filtrée par user_id)', async () => {
  const b = base();
  const r = await traiterBanqueMarket(post(JWT_A, { dossierId: 'DOSS-A' }), marketDeps(b));
  na.equal(r.status, 200);
  const c = await r.json();
  na.equal(c.persisted, true);
  na.equal(c.market.params.commune_insee, '64065', 'commune lue dans le dossier de A');
  na.equal(b.journal.ecritures.length, 1);
  na.equal((b.table.get('DOSS-A')!.market_data as { source: string }).source, 'dvf');
  na.equal(b.table.get('DOSS-A')!.user_id, A);
});
Deno.test('banque-market-v1 : dossier inexistant → 404 comme avant ; clé de service → accès par id', async () => {
  const b = base();
  na.equal((await traiterBanqueMarket(post(JWT_A, { dossierId: 'INCONNU' }), marketDeps(b))).status, 404);
  const r = await traiterBanqueMarket(post(CLE_SECRETE, { dossierId: 'DOSS-A', persist: false }), marketDeps(b));
  na.equal(r.status, 200);
});

// ═══════════════════════════ banque-smartscore-v1 ═══════════════════════════
const smartDeps = (b: ReturnType<typeof base>) => ({ identifier: identifier(['service', 'utilisateur']), depot: b.depot, rpc });

Deno.test('banque-smartscore-v1 : sans JWT → 401 ; B sur le dossier de A → 403 sans rien écrire ; A → 200', async () => {
  let b = base();
  na.equal((await traiterBanqueSmartscore(post(null, { dossierId: 'DOSS-A' }), smartDeps(b))).status, 401);
  na.equal(b.journal.lectures.length, 0);

  b = base();
  const rb = await traiterBanqueSmartscore(post(JWT_B, { dossierId: 'DOSS-A' }), smartDeps(b));
  na.equal(rb.status, 403);
  na.equal(JSON.stringify(await rb.json()).includes('43.31'), false);
  na.equal(b.journal.ecritures.length, 0);
  na.equal(b.table.get('DOSS-A')!.smartscore_data, null);

  b = base();
  na.equal((await traiterBanqueSmartscore(post(JWT_A, { dossierId: 'DOSS-2026-ORPHELIN' }), smartDeps(b))).status, 403);

  b = base();
  const ra = await traiterBanqueSmartscore(post(JWT_A, { dossierId: 'DOSS-A' }), smartDeps(b));
  na.equal(ra.status, 200);
  na.deepEqual((await ra.json()).smartscore, { rpc: 'compute_smartscore_v1', valeur: 42 });
  na.deepEqual(b.table.get('DOSS-A')!.smartscore_data, { rpc: 'compute_smartscore_v1', valeur: 42 });
});

// ═══════════════════════════ risks-refresh-v1 ═══════════════════════════
Deno.test('risks-refresh-v1 : OPTIONS sans contrôle ; sans JWT → 401 avec CORS', async () => {
  const b = base();
  const { deps } = risksDeps(b);
  na.equal((await traiterRisksRefresh(new Request('https://x', { method: 'OPTIONS' }), deps)).status, 200);
  const r = await traiterRisksRefresh(post(null, { dossierId: 'DOSS-A' }), deps);
  na.equal(r.status, 401);
  na.equal(r.headers.get('access-control-allow-origin'), '*');
  na.equal(b.journal.lectures.length, 0);
});
Deno.test('risks-refresh-v1 : B sur le dossier de A → 403 AVANT Géorisques, rien écrit (même avec lat/lng fournis)', async () => {
  const b = base();
  const { deps, appels } = risksDeps(b);
  const r = await traiterRisksRefresh(post(JWT_B, { dossierId: 'DOSS-A', lat: 48.85, lng: 2.35 }), deps);
  na.equal(r.status, 403);
  na.equal(appels.analyses, 0);
  na.equal(b.journal.ecritures.length, 0);
  na.equal(b.table.get('DOSS-A')!.lat, 43.31);
  na.equal((await traiterRisksRefresh(post(JWT_A, { dossierId: 'DOSS-2026-ORPHELIN' }), deps)).status, 403);
});
Deno.test('risks-refresh-v1 : A met à jour SON dossier ; dossier inexistant → 404 comme avant', async () => {
  const b = base();
  const { deps } = risksDeps(b);
  const r = await traiterRisksRefresh(post(JWT_A, { dossierId: 'DOSS-A' }), deps);
  na.equal(r.status, 200);
  na.equal((await r.json()).ok, true);
  na.equal(b.table.get('DOSS-A')!.risks_status, 'ok');
  na.equal(b.table.get('DOSS-A')!.user_id, A);
  const r404 = await traiterRisksRefresh(post(JWT_A, { dossierId: 'INCONNU', lat: 43.3, lng: -1.6 }), deps);
  na.equal(r404.status, 404);
  na.equal(b.table.has('INCONNU'), false);
});

// ═══════════════════════════ banque-operation-enrich-v1 ═══════════════════════════
function enrichDeps(b: ReturnType<typeof base>) {
  const appels: Array<{ slug: string; auth: string | null }> = [];
  return {
    appels,
    deps: {
      identifier: identifier(['utilisateur']),
      depot: b.depot,
      appelerFonction: async (req: Request, slug: string): Promise<StepResult> => {
        appels.push({ slug, auth: req.headers.get('authorization') });
        return { ok: true, data: { slug }, durationMs: 1 };
      },
    },
  };
}
const corpsEnrich = (dossierId: string, adresse = '9 rue Pirate') => ({
  dossierId, profile: 'promoteur', operation: { project: { address: adresse, city: 'Bayonne', lat: 43.49, lng: -1.47 } },
  options: { withRiskStudy: true, withMarketStudy: true },
});

Deno.test('banque-operation-enrich-v1 : sans JWT, clé anon ou clé de service → 401, aucune création', async () => {
  for (const j of [null, JWT_ANON, CLE_SECRETE]) {
    const b = base();
    const { deps, appels } = enrichDeps(b);
    const r = await traiterEnrich(post(j, corpsEnrich('NOUVEAU')), deps);
    na.equal(r.status, 401);
    na.equal(r.headers.get('Access-Control-Allow-Origin'), '*');
    na.equal(b.table.has('NOUVEAU'), false);
    na.equal(appels.length, 0);
  }
});
Deno.test('banque-operation-enrich-v1 : B ne réécrit NI ne s\'approprie le dossier de A (faille d\'avant) → 403', async () => {
  const b = base();
  const { deps, appels } = enrichDeps(b);
  const avant = structuredClone(b.table.get('DOSS-A'));
  const r = await traiterEnrich(post(JWT_B, { ...corpsEnrich('DOSS-A'), userId: B, user_id: B }), deps);
  na.equal(r.status, 403);
  na.deepEqual(b.table.get('DOSS-A'), avant, 'ligne de A intacte (user_id, adresse, études)');
  na.equal(b.journal.ecritures.length + b.journal.insertions.length + b.journal.upserts, 0);
  na.equal(appels.length, 0, 'aucune sous-fonction appelée');
});
Deno.test('banque-operation-enrich-v1 : dossier sans propriétaire → 403 pour tout compte (plus d\'appropriation)', async () => {
  const b = base();
  const { deps } = enrichDeps(b);
  na.equal((await traiterEnrich(post(JWT_A, corpsEnrich('DOSS-2026-ORPHELIN')), deps)).status, 403);
  na.equal(b.table.get('DOSS-2026-ORPHELIN')!.user_id, null);
});
Deno.test('banque-operation-enrich-v1 : A met à jour SON dossier ; études écrites ; plus d\'appel à banque-committee-report-v1', async () => {
  const b = base();
  const { deps, appels } = enrichDeps(b);
  const r = await traiterEnrich(post(JWT_A, corpsEnrich('DOSS-A', '2 place Neuve')), deps);
  na.equal(r.status, 200);
  const c = await r.json();
  na.equal(c.ok, true);
  na.deepEqual(c.sources, ['risks-refresh-v1', 'risk-study-v1', 'market-study-promoteur-v1']);
  na.deepEqual(c.warnings, []);
  na.equal(c.operation_enriched.committee, null);
  na.equal(appels.some((x) => x.slug === 'banque-committee-report-v1'), false);
  na.ok(appels.every((x) => x.auth === `Bearer ${JWT_A}`), 'Authorization de A transmise aux sous-fonctions');
  const l = b.table.get('DOSS-A')!;
  na.equal(l.user_id, A);
  na.equal(l.adresse, '2 place Neuve');
  na.deepEqual(l.market_data, { slug: 'market-study-promoteur-v1' });
  na.deepEqual(l.risk_study_data, { slug: 'risk-study-v1' });
  na.equal(b.journal.upserts, 0);
});
Deno.test('banque-operation-enrich-v1 : id absent → créé par INSERT au nom de l\'appelant (identité du JWT, pas du corps)', async () => {
  const b = base();
  const { deps } = enrichDeps(b);
  const r = await traiterEnrich(post(JWT_B, { ...corpsEnrich('DOSS-B'), userId: A, user_id: A }), deps);
  na.equal(r.status, 200);
  na.equal(b.journal.insertions.length, 1);
  na.equal(b.table.get('DOSS-B')!.user_id, B);
  na.equal(b.table.get('DOSS-B')!.adresse, '9 rue Pirate');
  // A ne peut ensuite ni le relire ni le réécrire par une autre fonction
  na.equal((await traiterBanqueMarket(post(JWT_A, { dossierId: 'DOSS-B', commune_insee: '64102' }), marketDeps(b))).status, 403);
  na.equal((await traiterEnrich(post(JWT_A, corpsEnrich('DOSS-B')), deps)).status, 403);
  na.equal(b.table.get('DOSS-B')!.user_id, B);
});
Deno.test('banque-operation-enrich-v1 : création concurrente par un autre compte (conflit d\'id) → 403, rien réécrit', async () => {
  const b = base();
  const { deps } = enrichDeps(b);
  // La lecture voit « absent », puis un autre compte crée l'id juste avant l'INSERT.
  const lire = b.depot.lire.bind(b.depot);
  let premier = true;
  b.depot.lire = async (id, cols) => {
    if (premier && id === 'COURSE') { premier = false; const r = await lire(id, cols); b.table.set('COURSE', { id: 'COURSE', user_id: A, adresse: 'à A' }); return r; }
    return lire(id, cols);
  };
  const r = await traiterEnrich(post(JWT_B, corpsEnrich('COURSE')), deps);
  na.equal(r.status, 403);
  na.deepEqual(b.table.get('COURSE'), { id: 'COURSE', user_id: A, adresse: 'à A' });
});
Deno.test('Sources : plus de merge-duplicates, plus de banque-committee-report-v1, contrôle d\'appelant dans les 4 index.ts', () => {
  const lire = (f: string) => Deno.readTextFileSync(new URL(`../../${f}/index.ts`, import.meta.url));
  const g = (f: string) => Deno.readTextFileSync(new URL(`../../${f}/gestionnaire.ts`, import.meta.url));
  for (const f of ['banque-operation-enrich-v1', 'risks-refresh-v1', 'banque-smartscore-v1', 'banque-market-v1']) {
    const tout = (lire(f) + g(f)).replace(/^\s*\/\/.*$/gm, ''); // code seul, commentaires retirés
    na.doesNotMatch(tout, /merge-duplicates|\.upsert\(/, f);
    na.match(lire(f), /identifierAppelant\(r, \[/, f);
    na.match(g(f), /ouvrirDossier\(/, f);
  }
  na.doesNotMatch((lire('banque-operation-enrich-v1') + g('banque-operation-enrich-v1')).replace(/^\s*\/\/.*$/gm, ''), /banque-committee-report-v1/);
  na.match(lire('banque-operation-enrich-v1'), /identifierAppelant\(r, \["utilisateur"\]\)/);
});
