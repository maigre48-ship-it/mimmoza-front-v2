// bpe-proxy/bpe-proxy-1.test.ts — BPE-PROXY-1 (10/12/2026)
// Handler COMPLET (index.ts) sous Node, Supabase et réseau simulés (_shared/commune/__banc__/banc.mjs).
// Constat : le 10/12/2026 ~12:26 UTC, ODS a renvoyé 0 équipement autour de 48.86319, 2.28341 (Paris 16e)
// alors que `bpe_equipements` en compte 353 à 800 m. Rouges sur 4fec9857 : pas de repli (0 renvoyé tel quel,
// ODS en panne = échec sans repli), pas de champ `source` distinguant le repli.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { chargerHandler, fauxSupabase } from '../_shared/commune/__banc__/banc.mjs';

// deno-lint-ignore no-explicit-any
type Q = any;
const CLE = 'cle-service-banc-bpe-proxy-1-0123456789';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= CLE;
const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);

const P = { lat: 48.863185, lon: 2.283408 };
const CODES = ['A203', 'B207', 'B311', 'B304', 'D307', 'B202', 'B105', 'C610', 'C108', 'D302'];

/** n points à moins de rMax mètres de P (spirale déterministe). */
function points(n: number, rMax: number, prefixe: string) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 137.508 * Math.PI) / 180;
    const r = rMax * Math.sqrt((i + 0.5) / n);
    return {
      typequ: CODES[i % CODES.length],
      nomrs: `${prefixe} ${i}`,
      latitude: P.lat + (r * Math.cos(a)) / 111320,
      longitude: P.lon + (r * Math.sin(a)) / (111320 * Math.cos((P.lat * Math.PI) / 180)),
      libcom: 'PARIS 16E ARRONDISSEMENT',
      depcom: '75116',
    };
  });
}
/** Points dans les COINS de la boîte de 800 m mais à ~1 000 m : à écarter par la haversine. */
const coins = Array.from({ length: 40 }, (_, i) => {
  const sx = i % 2 ? 1 : -1, sy = i % 4 < 2 ? 1 : -1;
  return { typequ: 'B207', nomrs: `COIN ${i}`, latitude: P.lat + (sy * 707) / 111320, longitude: P.lon + (sx * 707) / (111320 * Math.cos((P.lat * Math.PI) / 180)), libcom: 'PARIS 16E ARRONDISSEMENT', depcom: '75116' };
});
const lyon = { typequ: 'B207', nomrs: 'LYON', latitude: 45.769, longitude: 4.85, libcom: 'LYON 6E', depcom: '69386' };

/** Faux Supabase : applique réellement gte/lte/in/range/limit sur `table`. `erreur` : la base tombe. */
function base(table: Q[], { erreur = false } = {}) {
  return fauxSupabase((q: Q) => {
    if (q.table === 'bpe_typequ_mapping') return { data: CODES.map((c) => ({ type_code: c, type_libelle: `Libellé ${c}` })) };
    if (q.table !== 'bpe_equipements') return { data: [] };
    if (erreur) return { error: { message: 'connexion base simulée coupée' } };
    let lignes = table.filter((l) => q.filtres.every((f: Q) => {
      if (f[0] === 'gte') return l[f[1]] >= f[2];
      if (f[0] === 'lte') return l[f[1]] <= f[2];
      if (f[0] === 'in') return f[2].includes(l[f[1]]);
      return true;
    }));
    const count = lignes.length;
    const range = q.filtres.find((f: Q) => f[0] === 'range');
    if (range) lignes = lignes.slice(range[1], range[2] + 1);
    const limit = q.filtres.find((f: Q) => f[0] === 'limit');
    if (limit) lignes = lignes.slice(0, limit[1]);
    return { data: lignes, count };
  });
}

/** fetch simulé : seul ODS répond (mode : zero | panne | reseau | ok). */
function fauxOds(mode: 'zero' | 'panne' | 'reseau' | 'ok') {
  const appels: string[] = [];
  const fetch = async (entree: Q) => {
    const url = String(entree?.url ?? entree);
    appels.push(url);
    if (!url.startsWith('https://public.opendatasoft.com/')) throw new TypeError('réseau simulé coupé : ' + url.slice(0, 60));
    if (mode === 'reseau') throw new TypeError('fetch failed (dns error)');
    if (mode === 'panne') return new Response('Service Unavailable', { status: 503 });
    const records = mode === 'zero' ? [] : [
      { fields: { equipment_code: 'B207', equipment_name: 'Boulangerie', com_arm_name: 'Paris 16e Arrondissement', com_arm_code: '75116', category: 'Commerces', geo_point_2d: [48.8635, 2.2837] } },
      { fields: { equipment_code: 'D307', equipment_name: 'Pharmacie', com_arm_name: 'Paris 16e Arrondissement', com_arm_code: '75116', category: 'Santé', geo_point_2d: [48.8640, 2.2840] } },
    ];
    return new Response(JSON.stringify({ nhits: records.length, records }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetch, appels };
}

async function appeler(payload: Q, sb: Q, ods: Q) {
  (globalThis as Q).__bancSupabase = () => sb.client;
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = ods.fetch;
  const log = console.log, err = console.error;
  console.log = () => {}; console.error = () => {};
  try {
    const res = await handler(new Request('http://banc.local/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
      body: JSON.stringify(payload),
    }));
    return { status: res.status, corps: await res.json() };
  } finally {
    globalThis.fetch = fetchOrigine; console.log = log; console.error = err;
  }
}

const TABLE = [...points(353, 795, 'EQ'), ...coins, lyon];
const CHAMPS = ['type_code', 'nom', 'commune', 'code_commune', 'category', 'latitude', 'longitude', 'distance_m'];

Deno.test('ODS renvoie 0 → repli sur bpe_equipements : 353 équipements à 800 m, triés, source = repli', async () => {
  const sb = base(TABLE);
  const r = await appeler({ ...P, radius_m: 800, limit: 500 }, sb, fauxOds('zero'));
  assertEquals(r.status, 200);
  assertEquals(r.corps.success, true);
  assertEquals(r.corps.count, 353);
  assertEquals(r.corps.items.length, 353);
  assertEquals(r.corps.source.provider, 'mimmoza-bpe_equipements');
  assertEquals(r.corps.source.repli, true);
  assertEquals(r.corps.source.motif_repli, 'ods_zero');
  for (const c of CHAMPS) assert(c in r.corps.items[0], 'champ manquant : ' + c);
  assert(r.corps.items.every((it: Q) => it.distance_m <= 800), 'un équipement hors rayon');
  assert(!r.corps.items.some((it: Q) => String(it.raison_sociale).startsWith('COIN')), 'les coins de la boîte doivent être écartés');
  const d = r.corps.items.map((it: Q) => it.distance_m);
  assertEquals(d, [...d].sort((a: number, b: number) => a - b));
  const banque = r.corps.items.find((it: Q) => it.type_code === 'A203');
  assertEquals(banque.category, 'Services aux particuliers');
  assertEquals(banque.nom, 'Libellé A203');
  assertEquals(r.corps.items.find((it: Q) => it.type_code === 'D307').category, 'Santé et action sociale');
  const req = sb.requetes.filter((q: Q) => q.table === 'bpe_equipements');
  assert(req[0].filtres.some((f: Q) => f[0] === 'gte' && f[1] === 'latitude'), 'boîte englobante absente');
});

for (const mode of ['panne', 'reseau'] as const) {
  Deno.test(`ODS en panne (${mode}) → repli, pas d'erreur 500, motif ods_erreur`, async () => {
    const r = await appeler({ ...P, radius_m: 800, limit: 500 }, base(TABLE), fauxOds(mode));
    assertEquals(r.status, 200);
    assertEquals(r.corps.success, true);
    assertEquals(r.corps.count, 353);
    assertEquals(r.corps.source.motif_repli, 'ods_erreur');
    assert(String(r.corps.source.ods_error).length > 0);
  });
}

Deno.test('ODS ok → réponse ODS inchangée, base interne non interrogée', async () => {
  const sb = base(TABLE);
  const r = await appeler({ ...P, radius_m: 800, limit: 500 }, sb, fauxOds('ok'));
  assertEquals(r.corps.success, true);
  assertEquals(r.corps.count, 2);
  assertEquals(r.corps.source, { provider: 'opendatasoft-v1.0-geofilter', dataset: 'bpe', ods_api_key_set: false });
  assertEquals(r.corps.items[0].nom, 'Boulangerie');
  assertEquals(sb.requetes.filter((q: Q) => q.table === 'bpe_equipements').length, 0);
});

Deno.test('ODS en panne ET base vide → « indisponible » honnête, jamais « 0 équipement »', async () => {
  const r = await appeler({ ...P, radius_m: 800, limit: 500 }, base([]), fauxOds('panne'));
  assertEquals(r.status, 200);
  assertEquals(r.corps.success, false);
  assertEquals(r.corps.indisponible, true);
  assertEquals(r.corps.count, 0);
  assert(/base interne/.test(r.corps.details) && /OpenDataSoft/.test(r.corps.details), r.corps.details);
});

Deno.test('ODS 0 ET base en erreur → « indisponible » (le 0 d’ODS seul n’est pas cru)', async () => {
  const r = await appeler({ ...P, radius_m: 800, limit: 500 }, base(TABLE, { erreur: true }), fauxOds('zero'));
  assertEquals(r.corps.success, false);
  assertEquals(r.corps.indisponible, true);
  assert(/0 résultat \(non confirmé\)/.test(r.corps.details), r.corps.details);
});

Deno.test('zéro CONFIRMÉ : ODS en panne, base non vide mais rien dans le rayon → success, count 0, source repli', async () => {
  const r = await appeler({ lat: 43.0, lon: 0.0, radius_m: 800, limit: 500 }, base(TABLE), fauxOds('panne'));
  assertEquals(r.corps.success, true);
  assertEquals(r.corps.count, 0);
  assertEquals(r.corps.source.repli, true);
});

Deno.test('plus de 1 000 lignes → pagination range 0-999, 1000-1999, 2000-2999 ; type_codes respectés', async () => {
  const gros = points(2400, 1490, 'GROS');
  const sb = base(gros);
  const r = await appeler({ ...P, radius_m: 1500, limit: 2000 }, sb, fauxOds('zero'));
  assertEquals(r.corps.success, true);
  assertEquals(r.corps.count, 2000);
  const ranges = sb.requetes.filter((q: Q) => q.table === 'bpe_equipements').map((q: Q) => q.filtres.find((f: Q) => f[0] === 'range')?.slice(1));
  assertEquals(ranges, [[0, 999], [1000, 1999], [2000, 2999]]);
  const r2 = await appeler({ ...P, radius_m: 1500, limit: 2000, type_codes: ['D307'] }, base(gros), fauxOds('zero'));
  assertEquals(r2.corps.count, 240);
  assert(r2.corps.items.every((it: Q) => it.type_code === 'D307'));
});

Deno.test('boîte > 20 000 lignes (grand rayon en ville) → rayon resserré, tronque = true, plus proches gardés', async () => {
  const r = await appeler({ ...P, radius_m: 3000, limit: 500 }, base(points(30000, 2990, 'DENSE')), fauxOds('zero'));
  assertEquals(r.corps.success, true);
  assertEquals(r.corps.source.tronque, true);
  assert(r.corps.source.rayon_effectif_m < 3000, String(r.corps.source.rayon_effectif_m));
  assertEquals(r.corps.count, 500);
  assert(r.corps.items[499].distance_m < 400, 'les 500 plus proches doivent être gardés');
});
