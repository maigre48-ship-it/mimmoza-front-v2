// node --experimental-transform-types --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/macro-rates-refresh-v1/logique.test.ts
// (ou : deno test --no-lock --no-check -A supabase/functions/macro-rates-refresh-v1/logique.test.ts)
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 — macro-rates-refresh-v1 : URL de l'API de la BCE et lecture SDMX-JSON. Aucun réseau.
//
// ⚠ La réponse ci-dessous n'est PAS un enregistrement de l'API : l'hôte data-api.ecb.europa.eu n'était
// joignable ni depuis la VM ni depuis le conteneur de travail (07/12/2026). Elle est CONSTRUITE selon le
// format SDMX-JSON 1.0 renvoyé par `format=jsondata` (dataSets[0].series["0:0:0"].observations,
// structure.dimensions.observation[0].values = périodes), valeurs fictives.
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BCE_API, parseSdmxJson, SERIES, urlBce } from './logique.ts';

const REPONSE_CONSTRUITE = {
  header: { id: 'test', prepared: '2026-12-07T06:10:00Z' },
  dataSets: [{
    action: 'Replace',
    series: {
      '0:0:0': {
        attributes: [],
        observations: { '0': [3.1, 0], '1': [3.12, 0], '2': [3.15, 0] },
      },
    },
  }],
  structure: {
    dimensions: {
      series: [
        { id: 'FREQ', values: [{ id: 'B' }] },
        { id: 'BENCHMARK_ITEM', values: [{ id: 'EU000A2X2A25' }] },
        { id: 'DATA_TYPE_EST', values: [{ id: 'WT' }] },
      ],
      observation: [{ id: 'TIME_PERIOD', values: [{ id: '2026-12-02' }, { id: '2026-12-03' }, { id: '2026-12-04' }] }],
    },
  },
};

Deno.test('URL BCE : clé SANS identifiant de flux, format=jsondata (cause du 500 quotidien)', () => {
  na.equal(urlBce('EST', 'B.EU000A2X2A25.WT', 15),
    'https://data-api.ecb.europa.eu/service/data/EST/B.EU000A2X2A25.WT?lastNObservations=15&format=jsondata');
  na.equal(urlBce('YC', 'B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y', 15),
    'https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?lastNObservations=15&format=jsondata');
  // Garde-fou : l'ancienne clé « EST.B.… » est ramenée à la bonne forme.
  na.equal(urlBce('EST', 'EST.B.EU000A2X2A25.WT', 15), urlBce('EST', 'B.EU000A2X2A25.WT', 15));
  na.equal(BCE_API, 'https://data-api.ecb.europa.eu/service/data');
});

Deno.test('Séries : €STR (3 dimensions) et taux 10 ans AAA zone euro (7 dimensions), clés sans flux', () => {
  na.deepEqual(SERIES.map((s) => [s.seriesKey, s.flowRef, s.cle]), [
    ['ESTR', 'EST', 'B.EU000A2X2A25.WT'],
    ['YC_10Y_AAA_EA', 'YC', 'B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y'],
  ]);
  for (const s of SERIES) na.equal(s.cle.startsWith(`${s.flowRef}.`), false, s.seriesKey);
  na.equal(SERIES[0].cle.split('.').length, 3);
  na.equal(SERIES[1].cle.split('.').length, 7);
});

Deno.test('Lecture SDMX-JSON : observations datées, ordre croissant ; réponse vide ou inattendue → []', () => {
  na.deepEqual(parseSdmxJson(REPONSE_CONSTRUITE), [
    { date: '2026-12-02', value: 3.1 }, { date: '2026-12-03', value: 3.12 }, { date: '2026-12-04', value: 3.15 },
  ]);
  na.deepEqual(parseSdmxJson({}), []);
  na.deepEqual(parseSdmxJson(null), []);
  na.deepEqual(parseSdmxJson({ dataSets: [{ series: {} }], structure: REPONSE_CONSTRUITE.structure }), []);
});

Deno.test('index.ts : URL construite par logique.ts, plus de « sdmx-json », erreurs journalisées, contrôle d’appelant inchangé', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  na.equal(src.includes('sdmx-json'), false);
  na.equal(src.includes('EST.B.EU000A2X2A25.WT'), false);
  na.match(src, /import \{ parseSdmxJson, SERIES, urlBce \} from "\.\/logique\.ts";/);
  na.match(src, /const url = urlBce\(flowRef, series, lastN\);/);
  na.match(src, /console\.error\("\[macro-rates\] échec :"/);
  na.match(src, /identifierAppelant\(req, \["cron", "service"\]\)/);
});
