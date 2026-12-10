// market-study-investisseur-v1/marche-donnees-1.test.ts — MARCHE-DONNEES-1 (10/12/2026)
// Trois défauts vus en production le 10/12 (29 av. Georges Mandel, Paris 16e, parcelle 75116000DT0032) :
//   1. « Score transport 0/100 faute d'arrêts OSM à moins d'1 km » à 281 m de Trocadéro ;
//   3. DVF « au moins 500 transactions » : statistiques sur un échantillon TRONQUÉ (1 960 ventes en base).
// (Le défaut 2, BPE à 1 500 m, vient de copilot-chat → bpe-proxy : hors de cette fonction.)
// Handler COMPLET sous Node, Supabase simulé qui applique filtres / limit / range / max_rows, réseau coupé.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, eq, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { ARRETS_GEORGES_MANDEL, avecOverpass, medianeExacte, servir, ventesParis16 } from './marche-donnees-1.faux.mjs';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const POINT = { lat: 48.86319, lon: 2.28341 };
const VENTES = ventesParis16(1960);

// deno-lint-ignore no-explicit-any
type Q = any;
function base({ maxRows = 1000, arrets = [] as unknown[] } = {}) {
  return fauxSupabase((q: Q) => {
    if (q.table === 'dvf') return servir(q, VENTES, { maxRows });
    if (q.table === 'mobility_stops') return servir(q, arrets, { maxRows });
    if (q.table === 'bpe_equipements') return eq(q, 'depcom') === '75116' ? { data: [{ depcom: '75116', typequ: 'D301', nomrs: 'Pharmacie', latitude: 48.863, longitude: 2.284 }] } : { data: [] };
    if (q.table === 'insee_grille_densite') return eq(q, 'code_insee') === '75056'
      ? { data: [{ code_insee: '75056', niveau_3: 1, niveau_7: 1, libelle_niveau_7: 'Grands centres urbains' }] } : { data: [] };
    return { data: [] };
  });
}
const appel = (sb: Q, overpass: unknown = 'coupe') => {
  (globalThis as Q).__bancSupabase = () => sb.client;
  const faux = avecOverpass(fauxFetch({ reverse: REVERSE.paris }), overpass);
  return appeler(handler, { commune_insee: '75116', ...POINT, project_type: 'logement' }, faux).then((r: Q) => ({ ...r, faux }));
};

// ── Défaut 3 : DVF ─────────────────────────────────────────────────────────
for (const maxRows of [1000, 500]) {
  Deno.test(`DVF Paris 16e : statistiques sur les 1 960 ventes (max_rows serveur ${maxRows}), pas sur 500`, async () => {
    const r = await appel(base({ maxRows }));
    const dvf = r.corps.core.dvf;
    assertEquals(dvf.perimetre, 'commune');
    assertEquals(dvf.nb_transactions, 1960);
    assertEquals(dvf.nb_transactions_plafonne, false);
    assertEquals(dvf.nb_transactions_total_periode, 1960);
    assertEquals(dvf.prix_m2_median, Math.round(medianeExacte(VENTES.map((v: Q) => v.prix_m2))));
    assertEquals(dvf.prix_m2_min, 8000);
    assertEquals(dvf.prix_m2_max, Math.max(...VENTES.map((v: Q) => v.prix_m2)));
    assertEquals(dvf.transactions.length, 20);
    assertEquals(dvf.transactions[0].date_mutation, VENTES[0].date_mutation); // les plus récentes d'abord
  });
}

// ── Défaut 1 : transport ───────────────────────────────────────────────────
Deno.test('transport Paris 16e, Overpass coupé : arrêts de la base GTFS → mesuré (Trocadéro ~30 m), pilier non écarté', async () => {
  const r = await appel(base({ arrets: ARRETS_GEORGES_MANDEL }));
  const t = r.corps.core.transport;
  assertEquals(t.regime, 'transports_commun');
  assertEquals(t.coverage, 'ok');
  assert(t.nearest_stop_m != null && t.nearest_stop_m < 300, `nearest=${t.nearest_stop_m}`);
  assert(!t.stops.some((s: Q) => /Georges Mandel|Hors rayon/.test(s.name)), 'accès de station ou arrêt hors rayon retenu');
  assertEquals(t.has_metro_train, true); // gare RER C Avenue Henri Martin (mode ter) à ~820 m
  assertEquals(t.score, 100);
  assertEquals(t.sources_desserte.gtfs_interne, 'ok');
  assertEquals(t.sources_desserte.overpass, 'erreur');
  assertEquals(r.corps.scores.transport_exclu, false);
  assertEquals(r.corps.scores.accessibilite, 100);
});

Deno.test('transport : Overpass en `out body` (coordonnées) — les nœuds OSM sont retenus', async () => {
  const corps = { elements: [
    { type: 'node', id: 1, lat: 48.8631, lon: 2.2873, tags: { railway: 'subway_entrance', name: 'Trocadéro' } },
    { type: 'node', id: 2, lat: 48.8640, lon: 2.2840, tags: { highway: 'bus_stop', name: 'Trocadéro - Bus' } },
  ] };
  const r = await appel(base(), { corps });
  assert(r.faux.requetesOverpass.length === 1 && /out body;$/.test(r.faux.requetesOverpass[0]), r.faux.requetesOverpass[0]);
  const t = r.corps.core.transport;
  assertEquals(t.coverage, 'ok');
  assertEquals(t.stops.length, 2);
  assertEquals(t.has_metro_train, true);
  assertEquals(t.sources_desserte.overpass, 'ok');
  assertEquals(r.corps.scores.transport_exclu, false);
});

Deno.test('transport : Overpass HTTP 200 + remark (délai), base GTFS vide → NON MESURÉ (score null), jamais 0', async () => {
  const r = await appel(base(), { corps: { elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 13 seconds.' } });
  const t = r.corps.core.transport;
  assertEquals(t.score, null);
  assertEquals(t.coverage, 'error');
  assertEquals(t.sources_desserte.overpass, 'erreur');
  assert(/timed out/.test(t.sources_desserte.overpass_motif));
  assertEquals(r.corps.scores.transport_exclu, true);
  assert(!('accessibilite' in r.corps.scores));
});

Deno.test('transport : Overpass et base muets → score null (et non 0), motif « n’a pas répondu »', async () => {
  const r = await appel(base());
  assertEquals(r.corps.core.transport.score, null);
  assertEquals(r.corps.core.transport.coverage, 'error');
  assert(r.corps.scoring_details.adjustments.some((a: Q) => /non mesuré — aucun arrêt dans la base GTFS interne et OpenStreetMap \(Overpass\) n'a pas répondu/.test(a.label)));
});

Deno.test('BPE commune > 1 000 équipements (8 communes en base, jusqu’à 2 163) : décompte complet malgré max_rows', async () => {
  const equipements = Array.from({ length: 1500 }, (_, i) => ({ depcom: '75116', typequ: 'D301', nomrs: `Pharmacie ${i}`, latitude: 48.86 + i / 1e6, longitude: 2.28 }));
  const sb = fauxSupabase((q: Q) => {
    if (q.table === 'bpe_equipements') return servir(q, equipements, { maxRows: 1000 });
    if (q.table === 'dvf') return servir(q, VENTES);
    return { data: [] };
  });
  const r = await appel(sb);
  assertEquals(r.corps.core.bpe.total_equipements, 1500);
  assertEquals(r.corps.core.bpe.nb_pharmacies, 1500);
});
