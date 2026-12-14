// supabase/functions/smartscore-enriched-v3/coordonnees.ts — COORDONNEES-1 (diagnostic de production du 14/12/2026)
// Fonctions PURES (aucun réseau, aucune base) :
//   1. ordreResolutionPoint : un centre de commune MARQUÉ `point_precision: 'centre_commune'` (copilot-chat) ne passe plus
//      devant le parcel_id (Paris 16e : score calculé à Châtelet, ~4,7 km de 75116000DT0032).
//   2. extraireMobiliteGtfs : contrat RÉEL de transport-score-gtfs-v1 `{ score: { total, is_urban, pillars: { x: { score,
//      details } }, top_stops } }`. L'ancien lecteur cherchait `scoring.scoreTransport ?? total` → null → GTFS jamais
//      retenu (repli OSM puis IDFM : 30/100 au cœur de Paris).
//   3. statsDvfDepuisEstimationBase : repli marché sur la base propre (RPC get_dvf_estimate_v3, vue `dvf`, 3 semestres,
//      fenêtre ancrée sur dvf_date_max) au lieu de get_dvf_market_stats_radius sur `dvf_geo` (table vide → 0 vente →
//      pilier marché 22/100). Le périmètre est la COMMUNE (ou l'arrondissement), et il est dit.
//   4. cleCacheDvf / dvfAMettreEnCache : la clé du cache DVF ignorait le point et le rayon (« dvf:75116:24:Appartement »
//      a gardé 24 h le 0 vente calculé autour de Châtelet) ; un résultat vide n'est plus mis en cache.

export type MobiliteGtfs = {
  total: number;
  pillars: { rail: number | null; urban: number | null; employment: number | null; multimodal: number | null };
  nearest_stop_m: number | null;
  has_metro_train: boolean;
  has_tram: boolean;
  is_urban: boolean;
  label: string;
  summary: string;
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const nb = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function libelleScoreGtfs(score: number): string {
  if (score >= 80) return 'Très bien desservi';
  if (score >= 60) return 'Bien desservi';
  if (score >= 40) return 'Desservi';
  if (score >= 20) return 'Peu desservi';
  return 'Faiblement desservi';
}

/** Pilier : nombre (ancien format) ou `{ score, details }` (transport-score-gtfs-v1 v2). */
const pilier = (v: unknown): number | null => (typeof v === 'object' && v !== null ? nb(obj(v).score) : nb(v));

const MODES_LOURDS = new Set(['metro', 'rer', 'transilien', 'tgv', 'ter']);

/** Lecture de la réponse de transport-score-gtfs-v1 (nouveau contrat ET ancien), ou null si inexploitable / total ≤ 0. */
export function extraireMobiliteGtfs(json: unknown): MobiliteGtfs | null {
  if (!json || typeof json !== 'object') return null;
  const j = json as Obj;
  // Contrat réel : `score` est l'OBJET MobilityScore. Ancien : `scoring` (ou la racine) porte scoreTransport/total.
  const s = typeof j.score === 'object' && j.score !== null ? obj(j.score) : obj(j.scoring ?? j);
  const total = nb(s.total ?? s.scoreTransport);
  if (total == null || total <= 0) return null;
  const p = obj(s.pillars);
  const arrets = Array.isArray(s.top_stops) ? s.top_stops.map(obj) : [];
  const modes = new Set(arrets.map((a) => txt(a.mode)?.toLowerCase()).filter((m): m is string => !!m));
  const distances = arrets.map((a) => nb(a.distance_m)).filter((d): d is number => d !== null);
  const plusProche = distances.length ? Math.min(...distances) : nb(s.nearest_stop_m ?? s.nearestStopM);
  const details = ['urban', 'rail'].map((k) => txt(obj(p[k]).details)).filter((d): d is string => !!d);
  const t = Math.round(total);
  return {
    total: t,
    pillars: { rail: pilier(p.rail), urban: pilier(p.urban), employment: pilier(p.employment), multimodal: pilier(p.multimodal) },
    nearest_stop_m: plusProche,
    has_metro_train: [...modes].some((m) => MODES_LOURDS.has(m)) || s.has_metro_train === true || s.hasMetroTrain === true,
    has_tram: modes.has('tram') || s.has_tram === true || s.hasTram === true,
    is_urban: s.is_urban === true || s.isUrban === true,
    label: txt(s.label) ?? libelleScoreGtfs(t),
    summary: txt(s.summary) ?? (details.length ? `${details.join(' · ')} (GTFS, rayon ${nb(s.radius_m) ?? 1000} m)` : ''),
  };
}

/**
 * Ordre de résolution du point d'analyse. `point_precision: 'centre_commune'` = lat/lon sont le centre de la commune
 * (copilot-chat le marque) : le parcel_id, s'il est fourni, passe d'abord ; le centre n'est gardé qu'en dernier recours.
 */
export function ordreResolutionPoint(p: { lat?: unknown; lon?: unknown; parcel_id?: unknown; point_precision?: unknown }):
  'payload' | 'parcelle_puis_payload' | 'parcelle' | 'aucun' {
  const aPoint = nb(p.lat) !== null && nb(p.lon) !== null;
  const aParcelle = !!txt(p.parcel_id);
  if (aPoint && aParcelle && p.point_precision === 'centre_commune') return 'parcelle_puis_payload';
  if (aPoint) return 'payload';
  return aParcelle ? 'parcelle' : 'aucun';
}

export type StatsDvf = {
  transactions_count: number; transactions_count_previous: number;
  price_median_eur_m2: number | null; price_mean_eur_m2: number | null; price_q1_eur_m2: number | null; price_q3_eur_m2: number | null;
  evolution_pct: number | null; volume_total_eur: number | null; surface_mean_m2: number | null;
};

/**
 * Réponse de get_dvf_estimate_v3 (jsonb : success, stats{transactions_count, price_m2_median, price_m2_p25, price_m2_p75},
 * meta{scope, date_max_donnees, months, commune_insee}) → statistiques du pilier marché + libellé du périmètre. Pure.
 */
export function statsDvfDepuisEstimationBase(r: unknown): { stats: StatsDvf; perimetre: string } | null {
  const o = obj(Array.isArray(r) ? r[0] : r);
  if (o.success !== true) return null;
  const s = obj(o.stats), m = obj(o.meta);
  const n = nb(s.transactions_count) ?? 0;
  if (n <= 0) return null;
  const fin = txt(m.date_max_donnees);
  const mois = nb(m.months);
  const code = txt(m.commune_insee);
  return {
    stats: {
      transactions_count: n, transactions_count_previous: 0,
      price_median_eur_m2: nb(s.price_m2_median), price_mean_eur_m2: null,
      price_q1_eur_m2: nb(s.price_m2_p25), price_q3_eur_m2: nb(s.price_m2_p75),
      evolution_pct: null, volume_total_eur: null, surface_mean_m2: null,
    },
    perimetre: `Base DVF Mimmoza (vue dvf), périmètre COMMUNE${code ? ` ${code}` : ''}${mois ? `, ${mois} mois` : ''}`
      + `${fin ? ` jusqu'au ${fin}` : ''} : ${n} ventes — pas un rayon autour du point.`,
  };
}

/** Code commune DVF à interroger en base : un code de ville PLM global (75056, 69123, 13055) ne porte aucune vente. */
export function codeCommuneBase(code: string | null | undefined): string | null {
  const c = txt(code)?.toUpperCase() ?? null;
  if (!c || c === '75056' || c === '69123' || c === '13055') return null;
  return c;
}

/** Clé du cache DVF : commune ET point (≈ 100 m) ET rayon ET horizon ET type. */
export function cleCacheDvf(o: { commune: string | null; lat: number; lon: number; rayonM: number; mois: number; typeLocal: string | null }): string {
  const r3 = (x: number) => (Math.round(x * 1000) / 1000).toFixed(3);
  return `dvf2:${o.commune ?? 'x'}:${r3(o.lat)}:${r3(o.lon)}:${Math.round(o.rayonM)}:${o.mois}:${o.typeLocal || 'all'}`;
}

/** Un résultat vide (0 vente) ne se met plus en cache : il venait d'un mauvais point et restait 24 h. */
export function dvfAMettreEnCache(r: { coverage?: unknown; kpis?: { n?: unknown } }): boolean {
  return r.coverage === 'ok' && (nb(r.kpis?.n) ?? 0) > 0;
}
