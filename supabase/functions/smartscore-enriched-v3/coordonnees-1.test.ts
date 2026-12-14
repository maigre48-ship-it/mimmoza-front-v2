// smartscore-enriched-v3/coordonnees-1.test.ts — COORDONNEES-1 (diagnostic de production du 14/12/2026).
// Contrat GTFS réel (transport-score-gtfs-v1 évalué sur les arrêts RÉELS lus le 14/12), ordre parcelle / centre de
// commune marqué, repli marché sur la base propre (réponse RÉELLE de get_dvf_estimate_v3 pour 75116), clé de cache DVF.
// Échoue sur l'ancien code (module ./coordonnees.ts absent ; ancien lecteur GTFS → null sur ces réponses).
import { assert, assertEquals, assertMatch } from 'jsr:@std/assert';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cleCacheDvf, codeCommuneBase, dvfAMettreEnCache, extraireMobiliteGtfs, ordreResolutionPoint, statsDvfDepuisEstimationBase } from './coordonnees.ts';

/** computeMobilityScore de transport-score-gtfs-v1, chargé tel quel (sans serve ni imports réseau). */
async function scoreGtfsReel(): Promise<(groups: unknown[], r: number) => unknown> {
  const src = readFileSync(new URL('../transport-score-gtfs-v1/index.ts', import.meta.url), 'utf8');
  const corps = src.slice(0, src.indexOf('serve(async')).replace(/^import .*$/gm, '');
  const dossier = mkdtempSync(join(tmpdir(), 'coord1-gtfs-'));
  const f = join(dossier, 'gtfs.ts');
  writeFileSync(f, `${corps}\nexport { computeMobilityScore };\n`);
  return (await import(pathToFileURL(f).href)).computeMobilityScore;
}
/** Arrêts lus le 14/12 (mobility_deduplicate_by_mode, rayon 1 000 m). */
const ARRETS = {
  mandel: [
    { mode: 'metro', nearest_name: 'Sablons - Cortambert', nearest_dist_m: 137, stop_count: 32, has_tgv: false, has_ter: false, line_ids: [], minutes_to_cbd: null },
    { mode: 'ter', nearest_name: 'Avenue Henri Martin', nearest_dist_m: 829, stop_count: 3, has_tgv: false, has_ter: true, line_ids: [], minutes_to_cbd: null },
  ],
  rivoli: [{ mode: 'metro', nearest_name: 'Saint-Paul (Le Marais)', nearest_dist_m: 130, stop_count: 39, has_tgv: false, has_ter: false, line_ids: [], minutes_to_cbd: null }],
};

/** Ancien lecteur (v4.4), recopié pour mesurer l'AVANT. */
function ancienLecteur(json: any): number | null {
  const scoring = (json.scoring ?? json);
  const t = typeof (scoring.scoreTransport ?? scoring.total) === 'number' ? (scoring.scoreTransport ?? scoring.total) : null;
  return t == null || t <= 0 ? null : t;
}

Deno.test('GTFS : la réponse RÉELLE { score: { total, pillars: { x: { score } } } } est lue (l’ancien lecteur rendait null)', async () => {
  const calc = await scoreGtfsReel();
  for (const [nom, groupes] of Object.entries(ARRETS)) {
    const reponse = JSON.parse(JSON.stringify({ score: calc(groupes, 1000), cached: false }));
    assertEquals(ancienLecteur(reponse), null, `${nom} : AVANT, GTFS jamais retenu`);
    const m = extraireMobiliteGtfs(reponse)!;
    assert(m && m.total > 0, nom);
    assertEquals(m.total, reponse.score.total);
    assertEquals(m.pillars.urban, reponse.score.pillars.urban.score);
    assertEquals(m.pillars.rail, reponse.score.pillars.rail.score);
    assertEquals(m.has_metro_train, true);
    assertEquals(m.nearest_stop_m, groupes[0].nearest_dist_m);
    assertMatch(m.summary, /METRO à 1\d\d m/);
  }
  // Réponse vide (aucun arrêt) : total 0 → null (repli OSM/IDFM inchangé).
  assertEquals(extraireMobiliteGtfs({ score: { total: 0, pillars: {} } }), null);
  // Ancien format toujours accepté.
  assertEquals(extraireMobiliteGtfs({ scoring: { scoreTransport: 55, pillars: { rail: 10 } } })!.pillars.rail, 10);
});

Deno.test('Point : centre de commune MARQUÉ + parcel_id → parcelle d’abord ; sinon comportement d’avant', () => {
  assertEquals(ordreResolutionPoint({ lat: 48.8589, lon: 2.347, parcel_id: '75116000DT0032', point_precision: 'centre_commune' }), 'parcelle_puis_payload');
  assertEquals(ordreResolutionPoint({ lat: 48.863185, lon: 2.283408, parcel_id: '75116000DT0032' }), 'payload');
  assertEquals(ordreResolutionPoint({ lat: 48.8589, lon: 2.347, point_precision: 'centre_commune' }), 'payload');
  assertEquals(ordreResolutionPoint({ parcel_id: '75116000DT0032' }), 'parcelle');
  assertEquals(ordreResolutionPoint({}), 'aucun');
});

Deno.test('Marché : réponse RÉELLE de get_dvf_estimate_v3 (75116, 14/12) → stats + périmètre COMMUNE dit', () => {
  const r = { meta: { dep: '75', scope: 'commune', months: 24, type_local: 'Appartement', commune_insee: '75116', date_max_donnees: '2026-06-30' },
    stats: { price_m2_p25: 9299, price_m2_p75: 12958, price_m2_median: 11000, transactions_count: 4005 }, success: true };
  const l = statsDvfDepuisEstimationBase(r)!;
  assertEquals(l.stats.transactions_count, 4005);
  assertEquals(l.stats.price_median_eur_m2, 11000);
  assertEquals([l.stats.price_q1_eur_m2, l.stats.price_q3_eur_m2], [9299, 12958]);
  assertMatch(l.perimetre, /COMMUNE 75116, 24 mois jusqu'au 2026-06-30 : 4005 ventes — pas un rayon/);
  assertEquals(statsDvfDepuisEstimationBase({ success: false, error: 'NO_DATA' }), null);
  assertEquals(codeCommuneBase('75056'), null);
  assertEquals(codeCommuneBase('75116'), '75116');
});

Deno.test('Cache DVF : la clé porte le point et le rayon ; un 0 vente n’est plus mis en cache', () => {
  const k = (lat: number, lon: number) => cleCacheDvf({ commune: '75116', lat, lon, rayonM: 2000, mois: 24, typeLocal: 'Appartement' });
  assert(k(48.8589, 2.347) !== k(48.863185, 2.283408));
  assertEquals(k(48.863185, 2.283408), 'dvf2:75116:48.863:2.283:2000:24:Appartement');
  assertEquals(dvfAMettreEnCache({ coverage: 'no_data', kpis: { n: 0 } }), false);
  assertEquals(dvfAMettreEnCache({ coverage: 'ok', kpis: { n: 12 } }), true);
});

Deno.test('index.ts : plus de lecture de dvf_geo, repli sur get_dvf_estimate_v3, point marqué respecté', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  assert(!/rpc\("get_dvf_market_stats_radius"/.test(src));
  assert(!/rpc\("get_dvf_comps_radius"/.test(src));
  assert(/rpc\("get_dvf_estimate_v3"/.test(src));
  assertEquals((src.match(/ordreResolutionPoint\(payload\) === "parcelle_puis_payload"/g) ?? []).length, 2);
  assertEquals((src.match(/dvfAMettreEnCache\(result\)/g) ?? []).length, 1);
});
