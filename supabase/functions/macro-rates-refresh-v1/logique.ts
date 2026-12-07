// supabase/functions/macro-rates-refresh-v1/logique.ts
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — logique pure de macro-rates-refresh-v1 (sans `serve`, sans réseau),
// importable par les tests.
//
// Cause du HTTP 500 quotidien (cron refresh_macro_rates_daily, table macro_rates vide) :
//   l'URL envoyée à la BCE était  …/service/data/EST/EST.B.EU000A2X2A25.WT?…&format=sdmx-json
//   1. la CLÉ répétait l'identifiant du flux (« EST. » / « YC. ») : l'API attend
//      protocol://wsEntryPoint/resource/flowRef/key — la clé SANS le flux, ex. data/EXR/M.USD.EUR.SP00.A
//      pour la série « EXR.M.USD.EUR.SP00.A » (exemples officiels, data.ecb.europa.eu/help/api/data-examples).
//      La série €STR a 3 dimensions (FREQ B, BENCHMARK_ITEM EU000A2X2A25, DATA_TYPE WT) : « EST.B.… » en a 4 ;
//   2. `format=sdmx-json` n'est pas une valeur documentée ; les valeurs documentées sont
//      csvdata, jsondata, structurespecificdata, genericdata (data.ecb.europa.eu/help/api/data).
//   → URL corrigée : …/service/data/EST/B.EU000A2X2A25.WT?lastNObservations=15&format=jsondata
//   Le format `jsondata` est du SDMX-JSON (dataSets[0].series, structure.dimensions.observation) : le
//   lecteur parseSdmxJson est inchangé.
// =============================================================================

export type SeriesSpec = {
  seriesKey: "ESTR" | "YC_10Y_AAA_EA";
  flowRef: "EST" | "YC";
  /** Clé de la série SANS l'identifiant du flux (l'URL est …/data/<flowRef>/<cle>). */
  cle: string;
  source: "ECB Data Portal";
};

export const SERIES: SeriesSpec[] = [
  { seriesKey: "ESTR", flowRef: "EST", cle: "B.EU000A2X2A25.WT", source: "ECB Data Portal" },
  { seriesKey: "YC_10Y_AAA_EA", flowRef: "YC", cle: "B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y", source: "ECB Data Portal" },
];

export const BCE_API = "https://data-api.ecb.europa.eu/service/data";

/** URL de l'API de données de la BCE pour les `lastN` dernières observations d'une série. */
export function urlBce(flowRef: string, cle: string, lastN: number): string {
  // Garde-fou : une clé qui recommence par son flux (« EST.B.… ») est la cause du 500 du 01/12.
  const cleSansFlux = cle.startsWith(`${flowRef}.`) ? cle.slice(flowRef.length + 1) : cle;
  return `${BCE_API}/${encodeURIComponent(flowRef)}/${encodeURIComponent(cleSansFlux)}` +
    `?lastNObservations=${lastN}&format=jsondata`;
}

/**
 * Lit une réponse SDMX-JSON (BCE, format=jsondata) en [{date, value}] croissants.
 * Fonctionne pour une réponse à une seule série (celle qu'on demande). Code repris tel quel.
 */
// deno-lint-ignore no-explicit-any
export function parseSdmxJson(data: any): Array<{ date: string; value: number }> {
  const structure = data?.structure;
  const dataset = data?.dataSets?.[0];

  const obsDim = structure?.dimensions?.observation?.[0];
  const timeValues: Array<{ id: string }> = obsDim?.values ?? [];
  if (!dataset?.series) return [];

  const seriesKeys = Object.keys(dataset.series);
  if (seriesKeys.length === 0) return [];
  const firstSeries = dataset.series[seriesKeys[0]];

  const observations = firstSeries?.observations ?? {};
  const out: Array<{ date: string; value: number }> = [];

  for (const [obsIndexStr, obsArr] of Object.entries(observations)) {
    const obsIndex = Number(obsIndexStr);
    const date = timeValues?.[obsIndex]?.id;
    const value = Array.isArray(obsArr) ? Number(obsArr[0]) : NaN;
    if (date && Number.isFinite(value)) out.push({ date, value });
  }

  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}
