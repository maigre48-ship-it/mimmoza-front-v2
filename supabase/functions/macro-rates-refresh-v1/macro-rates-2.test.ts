// node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/macro-rates-refresh-v1/macro-rates-2.test.ts
// (ou : deno test --no-lock --no-check -A supabase/functions/macro-rates-refresh-v1/macro-rates-2.test.ts)
// =============================================================================
// MACRO-RATES-2 — nouveaux essais avec attente progressive, budget de temps, statut 200/207/500,
// reprise d'historique. Aucun réseau : horloge et appels BCE simulés.
// La page 503 ci-dessous reprend le début de la réponse BCE vue dans les journaux du 09/12 (06:10 UTC).
// =============================================================================
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  avecReessais, BUDGET_MS, DELAIS_REESSAI_MS, ErreurBce, estStatutReessayable, lireParametres, lireRetryAfter,
  rafraichir, resumerCorpsErreur, SERIES, statutHttp, urlBce, urlBceDepuis,
  type LigneMacro, type SeriesSpec,
} from './logique.ts';

const PAGE_503 = '<html lang="en"><head><title>European Central Bank</title><style type="text/css"> body{ font-family: "Droid Sans", sans-serif; }</style></head><body><h1>Service temporarily unavailable</h1></body></html>';

const reponse = (dates: string[], valeurs: number[]) => ({
  dataSets: [{ series: { '0:0:0:0:0:0:0': { observations: Object.fromEntries(valeurs.map((v, i) => [String(i), [v, 0]])) } } }],
  structure: { dimensions: { observation: [{ id: 'TIME_PERIOD', values: dates.map((id) => ({ id })) }] } },
});

/** Horloge simulée : dormir() avance le temps sans attendre. */
function horloge(depart = 1_000_000) {
  let t = depart;
  const attentes: number[] = [];
  return {
    maintenant: () => t,
    dormir: async (ms: number) => { attentes.push(ms); t += ms; },
    avancer: (ms: number) => { t += ms; },
    attentes,
  };
}

const err503 = () => new ErreurBce(`ECB fetch failed 503: ${resumerCorpsErreur(PAGE_503, 300)}`, 503, true);

Deno.test('Clé et URL de la série 10 ans AAA : inchangées (clé officielle YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y)', () => {
  const yc = SERIES.find((s) => s.seriesKey === 'YC_10Y_AAA_EA')!;
  na.equal(`${yc.flowRef}.${yc.cle}`, 'YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y');
  na.equal(urlBce(yc.flowRef, yc.cle, 15),
    'https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?lastNObservations=15&format=jsondata');
  na.equal(urlBceDepuis(yc.flowRef, yc.cle, '2026-11-01'),
    'https://data-api.ecb.europa.eu/service/data/YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?startPeriod=2026-11-01&format=jsondata');
  na.equal(urlBceDepuis('YC', 'YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y', '2026-11-01'), urlBceDepuis(yc.flowRef, yc.cle, '2026-11-01'));
});

Deno.test('Statuts réessayables : 429 et 5xx oui ; 400, 404 non ; Retry-After borné à 30 s', () => {
  for (const s of [429, 500, 502, 503, 504]) na.equal(estStatutReessayable(s), true, String(s));
  for (const s of [400, 401, 403, 404, 406]) na.equal(estStatutReessayable(s), false, String(s));
  na.equal(lireRetryAfter('5', 0), 5_000);
  na.equal(lireRetryAfter('120', 0), 30_000);
  na.equal(lireRetryAfter(null, 0), null);
  na.equal(lireRetryAfter('n’importe quoi', 0), null);
  const maintenant = Date.parse('2026-12-09T06:10:00Z');
  na.equal(lireRetryAfter('Wed, 09 Dec 2026 06:10:10 GMT', maintenant), 10_000);
});

Deno.test('Page HTML 503 de la BCE → message lisible (titre + texte, sans CSS)', () => {
  const r = resumerCorpsErreur(PAGE_503);
  na.match(r, /^European Central Bank/);
  na.match(r, /Service temporarily unavailable/);
  na.equal(r.includes('font-family'), false);
});

Deno.test('503 puis succès : attentes de 2 s puis 8 s, 3 essais', async () => {
  const h = horloge();
  let n = 0;
  const r = await avecReessais(async () => { n++; if (n < 3) throw err503(); return 'ok'; },
    { ...h, echeance: h.maintenant() + BUDGET_MS });
  na.deepEqual(r, { ok: true, valeur: 'ok', essais: 3 });
  na.deepEqual(h.attentes, [2_000, 8_000]);
});

Deno.test('503 persistant : 4 essais (1 + 3), attentes 2 s, 8 s, 30 s, puis échec avec le statut 503', async () => {
  na.deepEqual([...DELAIS_REESSAI_MS], [2_000, 8_000, 30_000]);
  const h = horloge();
  const journal: string[] = [];
  const r = await avecReessais(async () => { throw err503(); },
    { ...h, echeance: h.maintenant() + BUDGET_MS, journal: (m) => journal.push(m) });
  na.equal(r.ok, false);
  na.equal(r.essais, 4);
  if (!r.ok) na.equal(r.erreur.status, 503);
  na.deepEqual(h.attentes, [2_000, 8_000, 30_000]);
  na.equal(journal.length, 4);
  na.match(journal[0], /^essai 1\/4 : ECB fetch failed 503: European Central Bank/);
});

Deno.test('404 (URL ou clé fausse) : aucun nouvel essai', async () => {
  const h = horloge();
  let n = 0;
  const r = await avecReessais(async () => { n++; throw new ErreurBce('ECB fetch failed 404: No results found', 404, false); },
    { ...h, echeance: h.maintenant() + BUDGET_MS });
  na.equal(n, 1);
  na.equal(r.ok, false);
  na.deepEqual(h.attentes, []);
});

Deno.test('429 avec Retry-After plus long que l’attente prévue : on attend le Retry-After', async () => {
  const h = horloge();
  let n = 0;
  const r = await avecReessais(async () => { n++; if (n === 1) throw new ErreurBce('ECB fetch failed 429', 429, true, 6_000); return 1; },
    { ...h, echeance: h.maintenant() + BUDGET_MS });
  na.equal(r.ok, true);
  na.deepEqual(h.attentes, [6_000]);
});

Deno.test('Erreur réseau et délai dépassé : réessayés', async () => {
  const h = horloge();
  let n = 0;
  const r = await avecReessais(async () => {
    n++;
    if (n === 1) throw new TypeError('error sending request');
    if (n === 2) { const e = new Error('The signal has been aborted'); e.name = 'AbortError'; throw e; }
    return 'ok';
  }, { ...h, echeance: h.maintenant() + BUDGET_MS });
  na.deepEqual(r, { ok: true, valeur: 'ok', essais: 3 });
});

Deno.test('Budget de temps : pas d’attente de 30 s si elle dépasse l’échéance ; délai d’appel borné au temps restant', async () => {
  const h = horloge();
  const delaisAppel: number[] = [];
  const echeance = h.maintenant() + 25_000;
  const r = await avecReessais(async (_e, delai) => { delaisAppel.push(delai); h.avancer(1_000); throw err503(); },
    { ...h, echeance });
  na.equal(r.ok, false);
  na.deepEqual(h.attentes, [2_000, 8_000]);   // l'attente de 30 s est refusée
  na.equal(r.essais, 3);
  na.deepEqual(delaisAppel, [15_000, 15_000, 13_000]);
  // Budget déjà épuisé : aucun essai.
  const h2 = horloge();
  const r2 = await avecReessais(async () => 'jamais', { ...h2, echeance: h2.maintenant() + 1_000 });
  na.equal(r2.ok, false);
  na.equal(r2.essais, 0);
});

Deno.test('Cas du 09/12 : €STR OK, YC en 503 persistant → €STR enregistrée, statut 207 avec le détail', async () => {
  const h = horloge();
  const enregistrees: LigneMacro[][] = [];
  const res = await rafraichir(SERIES, {
    ...h,
    echeance: h.maintenant() + BUDGET_MS,
    recuperer: async (spec: SeriesSpec) => {
      if (spec.seriesKey === 'YC_10Y_AAA_EA') throw err503();
      return reponse(['2026-12-04', '2026-12-07'], [1.93, 1.931]);
    },
    enregistrer: async (l) => { enregistrees.push(l); return null; },
  });
  na.equal(statutHttp(res), 207);
  na.equal(enregistrees.length, 1);
  na.deepEqual(enregistrees[0].map((l) => [l.series_key, l.rate_date, l.value_pct, l.source, l.raw]), [
    ['ESTR', '2026-12-04', 1.93, 'ECB Data Portal', null],
    ['ESTR', '2026-12-07', 1.931, 'ECB Data Portal', null],
  ]);
  na.deepEqual(res[0], {
    seriesKey: 'ESTR', ok: true, essais: 1, observations: 2, from: '2026-12-04', to: '2026-12-07',
    last: { date: '2026-12-07', value: 1.931 },
  });
  na.equal(res[1].ok, false);
  if (!res[1].ok) {
    na.equal(res[1].seriesKey, 'YC_10Y_AAA_EA');
    na.equal(res[1].status, 503);
    na.equal(res[1].essais, 4);
    na.match(res[1].error, /ECB fetch failed 503/);
  }
});

Deno.test('YC en 503 puis OK au 2e essai → les deux séries enregistrées, statut 200', async () => {
  const h = horloge();
  let essaisYc = 0;
  const cles: string[] = [];
  const res = await rafraichir(SERIES, {
    ...h,
    echeance: h.maintenant() + BUDGET_MS,
    recuperer: async (spec: SeriesSpec) => {
      if (spec.seriesKey === 'YC_10Y_AAA_EA' && ++essaisYc === 1) throw err503();
      return reponse(['2026-12-08'], [2.6]);
    },
    enregistrer: async (l) => { cles.push(l[0].series_key); return null; },
  });
  na.equal(statutHttp(res), 200);
  na.deepEqual(cles.sort(), ['ESTR', 'YC_10Y_AAA_EA']);
  na.equal(res[1].essais, 2);
});

Deno.test('Erreur d’upsert sur une série → cette série en échec, l’autre réussit (207) ; tout en échec → 500', async () => {
  const h = horloge();
  const res = await rafraichir(SERIES, {
    ...h,
    echeance: h.maintenant() + BUDGET_MS,
    recuperer: async () => reponse(['2026-12-08'], [2.6]),
    enregistrer: async (l) => (l[0].series_key === 'ESTR' ? 'permission denied' : null),
  });
  na.equal(statutHttp(res), 207);
  na.equal(res[0].ok, false);
  if (!res[0].ok) na.match(res[0].error, /^upsert: permission denied/);
  na.equal(statutHttp([{ seriesKey: 'ESTR', ok: false, essais: 1, status: 503, error: 'x' }]), 500);
  na.equal(statutHttp([]), 500);
});

Deno.test('Paramètres : {} → deux séries ; reprise startPeriod + series ; entrées invalides refusées', () => {
  const j = '2026-12-09';
  const d = lireParametres({}, j);
  na.equal(d.ok, true);
  if (d.ok) { na.equal(d.startPeriod, null); na.equal(d.series.length, 2); }
  const n = lireParametres(null, j);
  na.equal(n.ok && n.series.length, 2);
  const r = lireParametres({ startPeriod: '2026-11-01', series: ['YC_10Y_AAA_EA'] }, j);
  na.equal(r.ok, true);
  if (r.ok) { na.equal(r.startPeriod, '2026-11-01'); na.deepEqual(r.series.map((s) => s.seriesKey), ['YC_10Y_AAA_EA']); }
  for (const mauvais of [
    { startPeriod: '01/11/2026' }, { startPeriod: '2026-02-30' }, { startPeriod: '2027-01-01' }, { startPeriod: '1999-01-01' },
    { startPeriod: 20261101 }, { series: [] }, { series: ['OAT_10Y'] }, { series: 'ESTR' },
  ]) {
    na.equal(lireParametres(mauvais, j).ok, false, JSON.stringify(mauvais));
  }
});

Deno.test('index.ts : essais via rafraichir, budget, statut 200/207/500, startPeriod, aucun autre appelant accepté', () => {
  const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  na.match(src, /const results = await rafraichir\(p\.series, \{/);
  na.match(src, /echeance: debut \+ BUDGET_MS/);
  na.match(src, /const status = statutHttp\(results\);/);
  na.match(src, /\}, status\);/);
  na.match(src, /const cible = startPeriod \? urlBceDepuis\(flowRef, series, startPeriod\) : url;/);
  na.match(src, /throw new ErreurBce\(/);
  na.match(src, /lireRetryAfter\(res\.headers\.get\("retry-after"\)/);
  na.match(src, /lireParametres\(corps,/);
  // L'ancienne boucle (2 essais sans attente, exception globale) a disparu.
  na.equal(src.includes('attempt <= 2'), false);
  na.equal(src.includes('if (!payload) throw lastErr'), false);
  na.equal((src.match(/identifierAppelant\(/g) ?? []).length, 1);
  na.match(src, /identifierAppelant\(req, \["cron", "service"\]\)/);
});
