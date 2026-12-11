// market-study-promoteur-v1/commune-resolution-3.test.ts — COMMUNE-RESOLUTION-3 (10/12/2026)
// Handler COMPLET (index.ts) sous Node, Supabase et réseau simulés (_shared/commune/__banc__/banc.mjs).
// Rouges sur mpp-integration-19 : code du payload ignoré (75056 retenu), geo.api muet → étude vide,
// code DVF hors Paris/Lyon/Marseille = INSEE complet ('64065' au lieu de '65').
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxFetch, fauxSupabase, POINTS, REVERSE, ventesDvf } from '../_shared/commune/__banc__/banc.mjs';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);

// deno-lint-ignore no-explicit-any
type Q = any;
function base(attendu: { dep: string; dvf: string; insee: string }) {
  return fauxSupabase((q: Q) => {
    if (q.table === 'dvf') {
      if (eq(q, 'code_departement') !== attendu.dep) return { data: [], count: 0 };
      const cc = eq(q, 'code_commune');
      if (cc === undefined) return { data: ventesDvf(60, 'DEPARTEMENT'), count: 6000 };
      return cc === attendu.dvf ? { data: ventesDvf(40, 'COMMUNE'), count: 40 } : { data: [], count: 0 };
    }
    if (q.table === 'bpe_depcom_aggregates') {
      return eq(q, 'depcom') === attendu.insee
        ? { data: [{ nb_commerces: 120, nb_sante: 80, nb_services: 60, nb_education: 30, nb_loisirs: 20, nb_ecoles: 12, nb_supermarches: 9, nb_universites: 1, total_equipements: 850, score: 88 }] }
        : { data: [] };
    }
    return { data: [] };
  });
}
const communaleDvf = (sb: Q) => sb.requetes.filter((q: Q) => q.table === 'dvf' && eq(q, 'code_commune') !== undefined);
const depcomBpe = (sb: Q) => [...new Set(sb.requetes.filter((q: Q) => q.table === 'bpe_depcom_aggregates').map((q: Q) => eq(q, 'depcom')))];

for (const nom of ['paris16', 'lyon6', 'marseille16'] as const) {
  const p = POINTS[nom];
  const rev = REVERSE[p.reverse as keyof typeof REVERSE];
  Deno.test(`promoteur ${p.insee} transmis + geo.api ne rendant que ${rev.code} : arrondissement retenu, DVF « ${p.dvf} », BPE ${p.insee}`, async () => {
    const sb = base({ dep: p.dep, dvf: p.dvf, insee: p.insee });
    (globalThis as Q).__bancSupabase = () => sb.client;
    const r = await appeler(handler, { commune_insee: p.insee, lat: p.lat, lon: p.lon, project_type: 'logement' }, fauxFetch({ reverse: rev }));
    assertEquals(r.status, 200);
    assertEquals(r.corps.meta.commune_insee, p.insee);
    assertEquals(r.corps.meta.departement, p.dep);
    const dvf = communaleDvf(sb);
    assert(dvf.length > 0 && dvf.every((q: Q) => eq(q, 'code_commune') === p.dvf && eq(q, 'code_departement') === p.dep), JSON.stringify(dvf.map((q: Q) => q.filtres)));
    assertEquals(depcomBpe(sb), [p.insee]);
    assertEquals(r.corps.core.bpe.total_equipements, 850);
  });
}

Deno.test('promoteur 75116 transmis, geo.api hors délai : code conservé, étude NON vide (DVF communal, BPE)', async () => {
  const p = POINTS.paris16;
  const sb = base({ dep: '75', dvf: '116', insee: '75116' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { commune_insee: '75116', lat: p.lat, lon: p.lon, project_type: 'logement' }, fauxFetch({ geo: 'hors_delai' }));
  assertEquals(r.status, 200);
  assertEquals(r.corps.meta.commune_insee, '75116');
  assertEquals(r.corps.meta.departement, '75');
  assertEquals(r.corps.meta.commune_nom, 'Paris 16e Arrondissement');
  assertEquals(r.corps.core.dvf.nb_transactions, 40);
  assert(communaleDvf(sb).every((q: Q) => eq(q, 'code_commune') === '116'));
  assertEquals(r.corps.core.bpe.total_equipements, 850);
});

Deno.test('promoteur parcel_id seul en forme (IDU 75116000DT0032) + coordonnées, geo.api hors délai : 75116 retenu', async () => {
  const p = POINTS.paris16;
  const sb = base({ dep: '75', dvf: '116', insee: '75116' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { commune_insee: 'Paris', parcel_id: '75116000DT0032', lat: p.lat, lon: p.lon, project_type: 'logement' }, fauxFetch({ geo: 'hors_delai' }));
  assertEquals(r.corps.meta.commune_insee, '75116');
});

Deno.test('promoteur hors PLM (Ascain 64065) : code DVF « 65 » (pas « 64065 »), périmètre communal', async () => {
  const sb = base({ dep: '64', dvf: '65', insee: '64065' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { commune_insee: '64065', lat: 43.3436, lon: -1.6189, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.ascain }));
  assertEquals(r.corps.meta.commune_insee, '64065');
  const dvf = communaleDvf(sb);
  assert(dvf.length > 0 && dvf.every((q: Q) => eq(q, 'code_commune') === '65'), JSON.stringify(dvf.map((q: Q) => q.filtres)));
  assertEquals(r.corps.core.dvf.nb_transactions, 40);
});

Deno.test('promoteur outre-mer (Saint-Denis 97411), geo.api hors délai : département « 974 », code DVF « 11 »', async () => {
  const sb = base({ dep: '974', dvf: '11', insee: '97411' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { commune_insee: '97411', lat: -20.8823, lon: 55.4504, project_type: 'logement' }, fauxFetch({ geo: 'hors_delai' }));
  assertEquals(r.corps.meta.departement, '974');
  assert(communaleDvf(sb).length > 0 && communaleDvf(sb).every((q: Q) => eq(q, 'code_commune') === '11'));
});

Deno.test('promoteur sans code transmis (point du 16e) : résolution par le point inchangée → 75116', async () => {
  const p = POINTS.paris16;
  const sb = base({ dep: '75', dvf: '116', insee: '75116' });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const r = await appeler(handler, { lat: p.lat, lon: p.lon, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.paris, arrondissement: { code: '75116' } }));
  assertEquals(r.corps.meta.commune_insee, '75116');
  assertEquals(r.corps.meta.commune_nom, 'Paris');
  assert(communaleDvf(sb).every((q: Q) => eq(q, 'code_commune') === '116'));
});
