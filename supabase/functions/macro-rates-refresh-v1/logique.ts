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

// =============================================================================
// MACRO-RATES-2 (09/12/2026) — robustesse face aux pannes passagères de la BCE.
//
// Constat du 09/12 à 06:10 UTC (v84) : €STR enregistrée ; YC_10Y_AAA_EA → « ECB fetch failed 503 » (page
// HTML « European Central Bank ») DEUX fois en 12 ms : l'ancienne boucle réessayait sans attendre, puis
// l'exception de la 2e série faisait échouer toute la fonction (HTTP 500).
// La clé YC/B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y est la bonne (page officielle de la série sur
// data.ecb.europa.eu) : le 503 vient du service de la BCE, pas de l'URL.
//
// Désormais :
//   · 1 essai + 3 nouveaux essais après 2 s, 8 s puis 30 s, seulement pour 5xx, 429, erreur réseau
//     ou délai dépassé (un 404/400 = URL fausse : on s'arrête tout de suite) ; « Retry-After » respecté
//     (borné à 30 s) ;
//   · budget de temps global (BUDGET_MS) : on n'attend pas si l'attente dépasserait le budget
//     (pg_net du cron coupe à 120 s, une Edge Function est arrêtée à 150 s sur l'offre gratuite) ;
//   · séries traitées en parallèle et indépendamment : statut 200 (toutes OK), 207 (au moins une OK,
//     au moins une en échec), 500 (aucune) — chaque série réussie est enregistrée quoi qu'il arrive ;
//   · reprise d'historique : corps {"startPeriod":"AAAA-MM-JJ","series":["YC_10Y_AAA_EA"]}.
// =============================================================================

/** Attentes avant les nouveaux essais (1 essai + 3 nouveaux essais). */
export const DELAIS_REESSAI_MS: readonly number[] = [2_000, 8_000, 30_000];
/** Budget total de la fonction, sous les 120 s de pg_net et les 150 s d'une Edge Function. */
export const BUDGET_MS = 100_000;
/** Délai maximal d'un appel à la BCE. */
export const DELAI_APPEL_MS = 15_000;
/** En dessous de ce temps restant, on ne lance plus d'essai. */
export const TEMPS_MIN_ESSAI_MS = 3_000;
/** Borne basse acceptée pour `startPeriod` (garde-fou, antérieure aux deux séries). */
export const DATE_MIN_HISTORIQUE = "2004-01-01";

export class ErreurBce extends Error {
  status: number | null;
  reessayable: boolean;
  retryAfterMs: number | null;
  constructor(message: string, status: number | null, reessayable: boolean, retryAfterMs: number | null = null) {
    super(message);
    this.name = "ErreurBce";
    this.status = status;
    this.reessayable = reessayable;
    this.retryAfterMs = retryAfterMs;
  }
}

/** 429 et 5xx : panne passagère probable → nouvel essai. 4xx (400, 404…) : requête fausse → pas de nouvel essai. */
export function estStatutReessayable(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** En-tête Retry-After (secondes ou date HTTP) → millisecondes, borné à 30 s ; null si absent ou illisible. */
export function lireRetryAfter(valeur: string | null | undefined, maintenantMs: number): number | null {
  if (!valeur) return null;
  const v = valeur.trim();
  if (/^\d+$/.test(v)) return Math.min(Number(v) * 1000, 30_000);
  const t = Date.parse(v);
  if (Number.isFinite(t)) return Math.min(Math.max(t - maintenantMs, 0), 30_000);
  return null;
}

/** Corps d'erreur de la BCE (souvent une page HTML) → texte lisible et court pour les journaux. */
export function resumerCorpsErreur(corps: string, max = 200): string {
  const titre = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(corps)?.[1]?.trim();
  const texte = corps
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const resume = titre && !texte.startsWith(titre) ? `${titre} — ${texte}` : texte;
  return resume.slice(0, max);
}

/** Toute erreur levée par un appel → ErreurBce (erreur réseau, délai dépassé, JSON illisible : réessayables). */
export function versErreurBce(e: unknown): ErreurBce {
  if (e instanceof ErreurBce) return e;
  const msg = String((e as Error)?.message ?? e);
  const nom = (e as Error)?.name;
  const delai = nom === "AbortError" || nom === "TimeoutError";
  return new ErreurBce(delai ? `ECB fetch timeout: ${msg}` : `ECB fetch error: ${msg}`, null, true);
}

export type Horloge = { maintenant: () => number; dormir: (ms: number) => Promise<void> };

export type ResultatEssais<T> =
  | { ok: true; valeur: T; essais: number }
  | { ok: false; erreur: ErreurBce; essais: number };

/** Lance `op` avec nouveaux essais et attente progressive, sans dépasser `echeance` (horodatage en ms). */
export async function avecReessais<T>(
  op: (essai: number, delaiAppelMs: number) => Promise<T>,
  o: Horloge & { echeance: number; delais?: readonly number[]; journal?: (m: string) => void },
): Promise<ResultatEssais<T>> {
  const delais = o.delais ?? DELAIS_REESSAI_MS;
  const total = delais.length + 1;
  let derniere = new ErreurBce("aucun essai : budget de temps épuisé", null, false);
  for (let essai = 1; essai <= total; essai++) {
    const reste = o.echeance - o.maintenant();
    if (reste < TEMPS_MIN_ESSAI_MS) return { ok: false, erreur: derniere, essais: essai - 1 };
    try {
      const valeur = await op(essai, Math.min(DELAI_APPEL_MS, reste));
      return { ok: true, valeur, essais: essai };
    } catch (e) {
      derniere = versErreurBce(e);
      o.journal?.(`essai ${essai}/${total} : ${derniere.message.slice(0, 300)}`);
      if (!derniere.reessayable || essai === total) return { ok: false, erreur: derniere, essais: essai };
      const attente = Math.max(delais[essai - 1], derniere.retryAfterMs ?? 0);
      if (o.maintenant() + attente + TEMPS_MIN_ESSAI_MS > o.echeance) {
        o.journal?.(`abandon : attendre ${attente} ms dépasserait le budget de temps`);
        return { ok: false, erreur: derniere, essais: essai };
      }
      await o.dormir(attente);
    }
  }
  return { ok: false, erreur: derniere, essais: total };
}

/** URL de reprise d'historique : toutes les observations depuis `startPeriod` (AAAA-MM-JJ). */
export function urlBceDepuis(flowRef: string, cle: string, startPeriod: string): string {
  const base = urlBce(flowRef, cle, 1).replace(/\?.*$/, "");
  return `${base}?startPeriod=${encodeURIComponent(startPeriod)}&format=jsondata`;
}

export type Parametres = { ok: true; startPeriod: string | null; series: SeriesSpec[] } | { ok: false; erreur: string };

/**
 * Corps de la requête. `{}` (cron) → les deux séries, 15 dernières observations.
 * Reprise : {"startPeriod":"2026-11-01"} et, au choix, "series":["YC_10Y_AAA_EA"].
 */
export function lireParametres(corps: unknown, aujourdHui: string): Parametres {
  const c = (corps && typeof corps === "object" && !Array.isArray(corps)) ? corps as Record<string, unknown> : {};
  let startPeriod: string | null = null;
  if (c.startPeriod !== undefined && c.startPeriod !== null && c.startPeriod !== "") {
    const sp = c.startPeriod;
    if (typeof sp !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(sp) || Number.isNaN(Date.parse(`${sp}T00:00:00Z`)) ||
      new Date(`${sp}T00:00:00Z`).toISOString().slice(0, 10) !== sp) {
      return { ok: false, erreur: "startPeriod attendu au format AAAA-MM-JJ" };
    }
    if (sp < DATE_MIN_HISTORIQUE || sp > aujourdHui) {
      return { ok: false, erreur: `startPeriod doit être entre ${DATE_MIN_HISTORIQUE} et ${aujourdHui}` };
    }
    startPeriod = sp;
  }
  let series = SERIES;
  if (c.series !== undefined) {
    const demandees = c.series;
    if (!Array.isArray(demandees) || demandees.length === 0 || demandees.some((s) => typeof s !== "string")) {
      return { ok: false, erreur: "series attendu : liste non vide de clés de séries" };
    }
    const inconnues = demandees.filter((s) => !SERIES.some((x) => x.seriesKey === s));
    if (inconnues.length) return { ok: false, erreur: `séries inconnues : ${inconnues.join(", ")}` };
    series = SERIES.filter((x) => demandees.includes(x.seriesKey));
  }
  return { ok: true, startPeriod, series };
}

export type LigneMacro = {
  rate_date: string;
  series_key: SeriesSpec["seriesKey"];
  value_pct: number;
  source: SeriesSpec["source"];
  raw: null;
};

export type ResultatSerie =
  | {
    seriesKey: SeriesSpec["seriesKey"];
    ok: true;
    essais: number;
    observations: number;
    from?: string;
    to?: string;
    last?: { date: string; value: number };
    inserted?: 0;
    warning?: string;
  }
  | { seriesKey: SeriesSpec["seriesKey"]; ok: false; essais: number; status: number | null; error: string };

export type Dependances = Horloge & {
  /** Appel BCE d'une série (lève une ErreurBce en cas de réponse non OK). */
  recuperer: (spec: SeriesSpec, delaiAppelMs: number) => Promise<unknown>;
  /** Upsert dans macro_rates ; renvoie le message d'erreur ou null. */
  enregistrer: (lignes: LigneMacro[]) => Promise<string | null>;
  echeance: number;
  delais?: readonly number[];
  journal?: (m: string) => void;
};

/** Rafraîchit chaque série indépendamment (en parallèle) : l'échec de l'une n'empêche pas l'enregistrement de l'autre. */
export async function rafraichir(series: readonly SeriesSpec[], d: Dependances): Promise<ResultatSerie[]> {
  return await Promise.all(series.map(async (spec): Promise<ResultatSerie> => {
    const r = await avecReessais((_essai, delai) => d.recuperer(spec, delai), {
      maintenant: d.maintenant,
      dormir: d.dormir,
      echeance: d.echeance,
      delais: d.delais,
      journal: (m) => d.journal?.(`${spec.seriesKey} ${m}`),
    });
    if (!r.ok) {
      return { seriesKey: spec.seriesKey, ok: false, essais: r.essais, status: r.erreur.status, error: r.erreur.message.slice(0, 400) };
    }
    const obs = parseSdmxJson(r.valeur);
    if (obs.length === 0) {
      return { seriesKey: spec.seriesKey, ok: true, essais: r.essais, observations: 0, inserted: 0, warning: "No observations parsed" };
    }
    const lignes: LigneMacro[] = obs.map((o) => ({
      rate_date: o.date,
      series_key: spec.seriesKey,
      value_pct: o.value,
      source: spec.source,
      raw: null,
    }));
    let erreurBase: string | null;
    try {
      erreurBase = await d.enregistrer(lignes);
    } catch (e) {
      erreurBase = String((e as Error)?.message ?? e);
    }
    if (erreurBase) {
      d.journal?.(`${spec.seriesKey} upsert : ${erreurBase.slice(0, 300)}`);
      return { seriesKey: spec.seriesKey, ok: false, essais: r.essais, status: null, error: `upsert: ${erreurBase.slice(0, 400)}` };
    }
    return {
      seriesKey: spec.seriesKey,
      ok: true,
      essais: r.essais,
      observations: obs.length,
      from: obs[0].date,
      to: obs[obs.length - 1].date,
      last: obs[obs.length - 1],
    };
  }));
}

/** 200 : toutes les séries OK ; 207 : au moins une OK et une en échec ; 500 : aucune OK. */
export function statutHttp(resultats: readonly ResultatSerie[]): 200 | 207 | 500 {
  const ok = resultats.filter((r) => r.ok).length;
  if (ok === resultats.length && ok > 0) return 200;
  return ok > 0 ? 207 : 500;
}
