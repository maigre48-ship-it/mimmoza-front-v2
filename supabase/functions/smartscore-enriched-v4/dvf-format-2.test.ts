// smartscore-enriched-v4/dvf-format-2.test.ts — DVF-FORMAT-2 (10/12/2026)
// Handler COMPLET (index.ts, Deno.serve capturé) sous Node, Supabase et réseau simulés (_shared/commune/__banc__/banc.mjs).
// Rouges sur 4fec9857 :
//   · dvf_2025_s1.code_postal est stocké SANS zéro de tête (« 6000 » : 391 172 lignes à 4 caractères) → l'RPC
//     get_dvf_stats_for_cp_type('06000') rend 0 transaction (4 368 pour '6000', Appartement) ;
//   · insee_communes_stats ne contient que des communes (0 arrondissement) → 69386 / 13216 / 75116 : « aucune donnée » ;
//   · le front (quartierApi.ts) envoie `commune_insee`, clé que la fonction ne lisait pas → module socio-éco toujours absent.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxFetch, fauxSupabase } from '../_shared/commune/__banc__/banc.mjs';

// deno-lint-ignore no-explicit-any
type Q = any;
// Deno.serve (et non std/http) : on capture le handler pour le banc.
(globalThis as Q).Deno.serve = (h: Q) => { (globalThis as Q).__bancHandler = h; return { finished: Promise.resolve() }; };
const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);

const COMMUNES = new Set(['75056', '69123', '13055', '64065', '06088']);
function base() {
  const sb = fauxSupabase((q: Q) => {
    if (q.table === 'insee_communes_stats') {
      const c = eq(q, 'code_commune');
      return COMMUNES.has(c) ? { data: [{ code_commune: c, commune: 'C' + c, population: 1000, pct_moins_25: 30, pct_plus_65: 20 }] } : { data: [] };
    }
    return { data: [] };
  });
  const rpcs: Q[] = [];
  sb.client.rpc = (nom: string, params: Q) => {
    rpcs.push({ nom, params });
    const cp = String(params?.p_code_postal ?? '');
    return Promise.resolve({ data: [{ total_transactions: /^\d{5}$/.test(cp) && cp.startsWith('0') ? 0 : 42, median_price_m2: 4000, avg_price_m2: 4100, min_price_m2: 1000, max_price_m2: 9000 }], error: null });
  };
  return { ...sb, rpcs };
}

for (const [cp, attendu] of [['06000', '6000'], ['01000', '1000'], ['64310', '64310'], ['20000', '20000'], ['97400', '97400']]) {
  Deno.test(`smartscore-enriched-v4 cp ${cp} → RPC DVF interrogée sur « ${attendu} » (format dvf_2025_s1)`, async () => {
    const sb = base();
    (globalThis as Q).__bancSupabase = () => sb.client;
    const r = await appeler(handler, { cp, type_local: 'Appartement' }, fauxFetch());
    assertEquals(r.status, 200);
    assertEquals(sb.rpcs.map((x: Q) => x.params.p_code_postal), [attendu]);
    assertEquals(r.corps.dvfSummary.transactions, 42);
  });
}

for (const [cle, code, lu] of [
  ['commune_insee', '64065', ['64065']],
  ['commune_insee', '69386', ['69386', '69123']],
  ['code_insee', '13216', ['13216', '13055']],
  ['code_insee', '75116', ['75116', '75056']],
  ['code_insee', '64065', ['64065']],
] as const) {
  Deno.test(`smartscore-enriched-v4 ${cle}=${code} → insee_communes_stats lue sur ${lu.join(' puis ')}`, async () => {
    const sb = base();
    (globalThis as Q).__bancSupabase = () => sb.client;
    const r = await appeler(handler, { [cle]: code }, fauxFetch());
    assertEquals(r.status, 200);
    const lus = sb.requetes.filter((q: Q) => q.table === 'insee_communes_stats').map((q: Q) => eq(q, 'code_commune'));
    assertEquals(lus, [...lu]);
    const socio = r.corps.enrichedModules.socioEco;
    assertEquals(socio.status, 'ok');
    assertEquals(socio.code_commune, lu[lu.length - 1]);
    assertEquals(r.corps.insee_stats.code_commune, lu[lu.length - 1]);
    if (lu.length > 1) assert((socio.notes as string[]).some((n) => n.includes(code) && n.includes(lu[1])), JSON.stringify(socio.notes));
  });
}

Deno.test('smartscore-enriched-v4 : code inconnu → status missing inchangé', async () => {
  const sb = base();
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { code_insee: '99999' }, fauxFetch());
  assertEquals(r.corps.enrichedModules.socioEco.status, 'missing');
});
