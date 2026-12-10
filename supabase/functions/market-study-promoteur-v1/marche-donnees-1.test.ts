// market-study-promoteur-v1/marche-donnees-1.test.ts — MARCHE-DONNEES-1 (10/12/2026)
// Mêmes défauts que market-study-investisseur-v1 (même code d'origine) :
//   · DVF : `.limit(500)` → médiane / moyenne / fourchette / évolution sur un échantillon tronqué ;
//   · transport : Overpass `out tags 50` (sans coordonnées) → aucun arrêt retenu ; score 0 compté comme une note.
// Handler COMPLET sous Node, Supabase simulé qui applique filtres / limit / range / max_rows, réseau coupé.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { ARRETS_GEORGES_MANDEL, avecOverpass, medianeExacte, servir, ventesParis16 } from '../market-study-investisseur-v1/marche-donnees-1.faux.mjs';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const POINT = { lat: 48.86319, lon: 2.28341 };
const VENTES = ventesParis16(1960);

// deno-lint-ignore no-explicit-any
type Q = any;
function base({ maxRows = 1000, arrets = [] as unknown[], dep = '75' } = {}) {
  return fauxSupabase((q: Q) => {
    if (q.table === 'dvf') return servir(q, dep === '75' ? VENTES : VENTES.map((v: Q) => ({ ...v, code_departement: dep })), { maxRows });
    if (q.table === 'mobility_stops') return servir(q, arrets, { maxRows });
    if (q.table === 'insee_communes_stats' || q.table === 'insee_socioeco_communes') return { data: [{ code_commune: '75116', population: 165000, densite: 21000 }] };
    return { data: [] };
  });
}
const appel = (sb: Q, overpass: unknown = 'coupe', insee = '75116') => {
  (globalThis as Q).__bancSupabase = () => sb.client;
  const faux = avecOverpass(fauxFetch({ geo: 'hors_delai', reverse: REVERSE.paris }), overpass);
  return appeler(handler, { commune_insee: insee, ...POINT, project_type: 'logement' }, faux).then((r: Q) => ({ ...r, faux }));
};

for (const maxRows of [1000, 500]) {
  Deno.test(`promoteur DVF Paris 16e : statistiques sur les 1 960 ventes (max_rows ${maxRows}), pas sur 500`, async () => {
    const r = await appel(base({ maxRows }));
    const dvf = r.corps.core.dvf;
    assertEquals(dvf.nb_transactions, 1960);
    assertEquals(dvf.nb_transactions_plafonne, false);
    assertEquals(dvf.nb_transactions_total_periode, 1960);
    assertEquals(dvf.prix_m2_median, Math.round(medianeExacte(VENTES.map((v: Q) => v.prix_m2))));
    assertEquals(dvf.prix_m2_max, Math.max(...VENTES.map((v: Q) => v.prix_m2)));
    assertEquals(dvf.transactions[0].date_mutation, VENTES[0].date_mutation);
  });
}

Deno.test('promoteur transport Paris 16e, Overpass coupé : arrêts GTFS en base → mesuré, plus d’estimation départementale', async () => {
  const r = await appel(base({ arrets: ARRETS_GEORGES_MANDEL }));
  const t = r.corps.core.transport;
  assertEquals(t.coverage, 'ok');
  assert(t.nearest_stop_m != null && t.nearest_stop_m < 300, `nearest=${t.nearest_stop_m}`);
  assert(t.stops.length > 0 && !t.stops.some((s: Q) => /estimation/.test(s.name)));
  assertEquals(t.sources_desserte.gtfs_interne, 'ok');
});

Deno.test('promoteur transport : Overpass `out body` — nœuds OSM retenus (out tags n’avait pas de coordonnées)', async () => {
  const corps = { elements: [{ type: 'node', id: 1, lat: 48.8631, lon: 2.2873, tags: { railway: 'subway_entrance', name: 'Trocadéro' } }] };
  const r = await appel(base({ dep: '64' }), { corps }, '64065');
  assert(r.faux.requetesOverpass.length > 0 && r.faux.requetesOverpass.every((q: string) => /out body;$/.test(q)), r.faux.requetesOverpass[0]);
  assertEquals(r.corps.core.transport.stops.length, 1);
  assertEquals(r.corps.core.transport.coverage, 'ok');
});

Deno.test('promoteur transport hors métropole, Overpass remark + base vide : score null, pilier écarté (pas 0 dans la moyenne)', async () => {
  const r = await appel(base({ dep: '64' }), { corps: { elements: [], remark: 'runtime error: Query timed out' } }, '64065');
  const t = r.corps.core.transport;
  assertEquals(t.score, null);
  assertEquals(t.coverage, 'error');
  assertEquals(r.corps.scores.transport_exclu, true);
});
