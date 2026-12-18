// supabase/functions/dvf-comparables-v1/handler.ts
// MARCHE-1 : logique de la fonction, SANS `serve` (importable par les tests sous Node / Deno). Point d'entrée : index.ts.
// VERSION 2.4.0 — DVF-COMPARABLES-2 (14/12/2026)
//   - geo-dvf (comparables au rayon) s'arrête à sa dernière publication (31/12/2025 le 14/12/2026) alors que la base
//     Mimmoza (vue `dvf`) va jusqu'au 30/06/2026. La sortie a désormais DEUX blocs distincts, chacun sa source et sa période :
//       · `ventes_geolocalisees` : « ventes géolocalisées jusqu'au JJ/MM/AAAA » = date de la DERNIÈRE vente du fichier lu ;
//       · `ventes_recentes_commune` : ventes de la commune lues dans la base, STRICTEMENT postérieures à cette date (aucun
//         doublon), par type (appartement / maison) et segment demandé (type_projet / type_local) — ventesRecentesCommune.ts ;
//       · `evolution_un_an` : la plus récente FIABLE (base : 1er semestre 2026 vs 1er semestre 2025 ; geo-dvf si celle de
//         la base est indicative ou non calculée), période et source dites.
//   - `summary` / `etude.synthese` : « Données DVF jusqu'au … (publication décalée …) » → « Ventes géolocalisées (geo-dvf,
//     comparables au rayon) jusqu'au … (dernière vente du fichier) » + phrase du bloc commune + évolution la plus récente.
//   - `stats`, `comps`, `etude` (hors synthèse) et la clé de cache de l'étude : INCHANGÉS. Bloc commune en cache 1 jour
//     (clé « dvfr1:… »). Base injoignable ou non configurée : bloc « indisponible » qui le dit, jamais bloquant.
// VERSION 2.3.0 — MARCHE-TYPE-1 (12/12/2026)
//   - Entrée facultative `type_projet` ('collectif' | 'individuel') : passée au moteur (typeProjet) → type de référence =
//     type du projet (stats / comps historiques et élargissement visé), SANS filtre dur (l'autre type reste dans
//     l'étude, pour l'élargissement par type fait côté copilot-chat). Absente ou autre valeur : comportement inchangé.
//   - Cache : suffixe « :tp-<type> » seulement quand le type de projet est fourni (clés existantes inchangées).
// VERSION 2.2.0 — MARCHE-2 (02/12/2026, essai sur DVF réelles)
//   - Période ancrée sur la dernière date des données (plus sur la date du jour) ; 12 mois de plus lus.
//   - Neuf : VEFA sans surface bâtie lues par la surface Carrez du lot unique ; appartements et maisons séparés.
//   - `stats` / `comps` = ancien du TYPE DE RÉFÉRENCE ; `evolution_pct` null quand l'évolution n'est qu'indicative.
//   - Cache : clé « dvfc3:… » (forme de l'étude changée).
// VERSION 2.1.0 — MARCHE-1 (02/12/2026)
//   - Le calcul passe par le moteur PARTAGÉ _shared/marche/etudeMarche.ts : regroupement par mutation (les lignes
//     répétées par parcelle ne comptent plus deux fois), ventes groupées écartées (la valeur foncière est celle de
//     toute la mutation), neuf (VEFA) et ancien SÉPARÉS, valeurs aberrantes écartées, élargissement rayon → période →
//     commune entière DÉCLARÉ, typologies, carte, évolution 12 mois vs 12 mois, sources datées (licence, millésimes,
//     « données jusqu'au »).
//   - Sortie : champ `etude` AJOUTÉ ; `stats` et `comps` gardent leur forme et décrivent l'ANCIEN (comme avant :
//     seules les « Vente » étaient lues), `evolution_pct` est enfin rempli quand il est mesurable.
//   - Cache : clé « dvfc2:… » (point compris) ; échantillon faible → relecture sur 60 mois.
// VERSION 2.0.1
//   - Fix communeFromLatLon : repli BAN (reverse) si geo.api ne rattache aucune
//     commune (points limites / bord de cours d'eau). Filet de secours utilisé
//     uniquement quand le contexte n'a pas de code INSEE.
// VERSION 2.0.0
//   - DVF en lecture LIVE depuis geo-dvf (files.data.gouv.fr/geo-dvf/latest/csv),
//     exactement comme smartscore-enriched-v3 (fonction dvfMarketKpis).
//   - AUCUN stockage de transactions en base (coût ~0) : seul le résultat compact
//     est mis en cache dans la table api_cache.
//   - Le CSV geo-dvf est déjà géolocalisé (lat/lon par ligne) et nettoyé : pas de
//     géocodage, pas d'import, données officielles toujours à jour.
//   - Remplace la v1 (qui appelait get_dvf_market_stats_radius sur dvf_geo, vide).
//   - Contrat de sortie INCHANGÉ : { status, summary, stats, comps, params }
//     → copilot-chat (LOT 4.1) ne bouge pas.
//
//   POST body : { lat?, lon?, commune_insee?, parcel_id?, radius_km?, horizon_months?, type_local? }

import { valeurInterrupteur } from "../_shared/config/interrupteurs.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
// ⚠️ CET IMPORT MANQUAIT — c'est LA cause de la panne DVF.
//
// `statsPrixM2` est appelée plus bas sans avoir jamais été importée : à
// l'exécution, ReferenceError, attrapé par le catch de getDvfComparables et
// transformé en « Erreur lors de la lecture des données DVF (geo-dvf) ». Le
// message accusait la source de données alors que le fichier ne compilait
// simplement pas — et le motif réel n'était nulle part.
// MARCHE-1 (v2.1.0) : le calcul passe par le moteur d'étude partagé (doublons, ventes groupées, neuf / ancien,
// aberrants, élargissement déclaré, sources datées). `statsPrixM2` n'est plus appelée ici.
import { construireEtudeMarche, type EtudeMarcheDvf } from "../_shared/marche/etudeMarche.ts";
// MISSION-ECARTS-1 (point 4) : étude du cache ramenée à la date du jour.
import { etudeAuJour } from "../_shared/marche/etudeAuJour.ts";
// NEUF-CARREZ-1 : lecture geo-dvf communale partagée (déplacée d'ici, comportement inchangé).
import { DVF_CSV_BASE, lireLignesGeoDvfCommune } from "../_shared/dvf/lectureCommuneGeoDvf.ts";
// DVF-COMPARABLES-2 : ventes plus récentes de la commune (base Mimmoza), bloc distinct du rayon géolocalisé.
import {
  type ClientBaseDvf, COLONNES_BASE, evolutionGeo, evolutionLaPlusRecente, lireVentesRecentesCommune, NATURES_LUES,
  syntheseDeuxBlocs, TYPES_LOCAL_LUS, type VentesRecentesCommune,
} from "./ventesRecentesCommune.ts";

/** MARCHE-1 : `fetch` injectable (tests hors réseau). Production : fetch global. */
let fetchHttp: typeof fetch = (...a) => fetch(...a);
export function definirFetchPourTests(f: typeof fetch | null): void {
  fetchHttp = f ?? ((...a) => fetch(...a));
}

// ── CORS inline ─────────────────────────────────────────────────────────────────
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEO_API_BASE = "https://geo.api.gouv.fr";
const CACHE_TTL_SECONDS = 7 * 24 * 3600; // 7 jours (le DVF bouge rarement)
/** Doit rester constant : il fait partie de la clé unique d'api_cache. */
const CACHE_PROVIDER = "dvf-live";
/** MARCHE-1 : source de chaque chiffre (nom, adresse, licence, millésimes lus). */
const SOURCE_DVF = (millesimes: number[]) => ({
  nom: "DVF géolocalisées (DGFiP, mise en forme Etalab — geo-dvf)",
  url: DVF_CSV_BASE,
  licence: "Licence Ouverte 2.0",
  millesimes,
});

// ── Client Supabase (uniquement pour le cache ; optionnel) ───────────────────────
const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? Deno.env.get("REST_URL") ?? "";
const serviceKey =
  Deno.env.get("SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const supabase =
  supabaseUrl && serviceKey
    ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
    : null;

// ── Types ─────────────────────────────────────────────────────────────────────
type DvfTypeLocal = "Appartement" | "Maison" | "Local" | null;
type DvfTypeProjet = "collectif" | "individuel" | null;
/** MARCHE-TYPE-1 : seules deux valeurs agissent sur le moteur ; tout le reste est ignoré (comportement inchangé). */
export function typeProjetDvf(v: unknown): DvfTypeProjet {
  return v === "collectif" || v === "individuel" ? v : null;
}
type DvfStatus = "ok" | "no_data" | "no_localization" | "error";

interface DvfComp {
  adresse: string | null;
  price_m2: number | null;
  surface_m2: number | null;
  date: string | null;
  type_local: string | null;
  distance_m: number | null;
  commune: string | null;
}

interface DvfStats {
  transactions_count: number;
  price_median_eur_m2: number | null;
  price_mean_eur_m2: number | null;
  price_q1_eur_m2: number | null;
  price_q3_eur_m2: number | null;
  evolution_pct: number | null;
  surface_mean_m2: number | null;
}

// ── Helpers généraux ─────────────────────────────────────────────────────────────
function numOrNull(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function safeStr(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}
function formatEur(n: number | null): string {
  return n == null ? "n.c." : Math.round(n).toLocaleString("fr-FR") + " €/m²";
}
// Parser CSV minimal (porté de smartscore-enriched-v3 : geo-dvf est sans guillemets).
// ── Résolution commune / arrondissement (Paris / Lyon / Marseille) ──────────────
const ARR_CITIES = new Set(["75056", "69123", "13055"]);
const CP_TO_ARR: Record<string, string> = {};
for (let i = 1; i <= 20; i++) CP_TO_ARR["750" + String(i).padStart(2, "0")] = "751" + String(i).padStart(2, "0");
for (let i = 1; i <= 9; i++) CP_TO_ARR["6900" + i] = "6938" + i;
for (let i = 1; i <= 16; i++) CP_TO_ARR["130" + String(i).padStart(2, "0")] = "132" + String(i).padStart(2, "0");

/**
 * PARCOURS-INTEGRATION-1 (2 d) — code d'ARRONDISSEMENT déjà connu (Paris / Lyon / Marseille).
 * INTERRUPTEUR : DVF_ARRONDISSEMENT_FOURNI=actif (ÉTEINT par défaut : rien ne change). Allumé : quand la commune reçue est
 * une ville à arrondissements et que l'identifiant de parcelle (`parcel_id`, IDU) commence par un arrondissement de
 * CETTE ville, ce code est pris tel quel (plus besoin de la BAN inverse ni d'un point). Un code d'arrondissement reçu
 * directement dans `commune_insee` était déjà accepté (inchangé). Pure.
 */
export const INTERRUPTEUR_DVF_ARRONDISSEMENT = "DVF_ARRONDISSEMENT_FOURNI";
const PLAGES_ARR: Record<string, [number, number]> = { "75056": [75101, 75120], "69123": [69381, 69389], "13055": [13201, 13216] };
export function arrondissementFourni(
  communeCode: string | null, parcelId: string | null,
  lire: (k: string) => string | undefined = (k) => (typeof Deno !== "undefined" ? Deno.env.get(k) : undefined),
): string | null {
  if (valeurInterrupteur(lire, INTERRUPTEUR_DVF_ARRONDISSEMENT) !== "actif" || !communeCode || !parcelId) return null;
  const plage = PLAGES_ARR[communeCode];
  if (!plage) return null;
  const n = Number(/^\d{5}/.exec(parcelId)?.[0] ?? NaN);
  return Number.isInteger(n) && n >= plage[0] && n <= plage[1] ? String(n) : null;
}

async function communeFromLatLon(lat: number, lon: number): Promise<string | null> {
  // 1) geo.api (rattachement officiel à la commune)
  try {
    const r = await fetchHttp(`${GEO_API_BASE}/communes?lat=${lat}&lon=${lon}&fields=code&limit=1`, {
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const d = await r.json();
      if (Array.isArray(d) && d[0]?.code) return d[0].code;
    }
  } catch { /* */ }
  // 2) repli BAN (renvoie un citycode même près d'une limite / d'un cours d'eau)
  try {
    const r = await fetchHttp(`https://api-adresse.data.gouv.fr/reverse/?lat=${lat}&lon=${lon}&limit=1`, {
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const d = await r.json();
      const cc = d?.features?.[0]?.properties?.citycode;
      if (cc) return cc;
    }
  } catch { /* */ }
  return null;
}

async function geocodeCommuneCenter(insee: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const r = await fetchHttp(`${GEO_API_BASE}/communes/${insee}?fields=centre`, { signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = await r.json();
      const c = d?.centre?.coordinates;
      if (Array.isArray(c) && c.length >= 2) return { lat: c[1], lon: c[0] };
    }
  } catch { /* */ }
  return null;
}

// Le CSV geo-dvf de Paris/Lyon/Marseille est rangé par code d'arrondissement
// (75101-75120, etc.), pas par le code "ville" (75056). On le résout via la BAN.
async function resolveDvfCode(communeCode: string, lat: number | null, lon: number | null): Promise<string> {
  if (!ARR_CITIES.has(communeCode) || lat == null || lon == null) return communeCode;
  try {
    const r = await fetchHttp(`https://api-adresse.data.gouv.fr/reverse/?lat=${lat}&lon=${lon}&limit=1`, {
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const d = await r.json();
      const pc = d?.features?.[0]?.properties?.postcode;
      if (pc && CP_TO_ARR[pc]) return CP_TO_ARR[pc];
    }
  } catch { /* */ }
  return communeCode;
}

// ── Cache (table api_cache) ─────────────────────────────────────────────────────
//
// ⚠️ Ce cache n'a JAMAIS fonctionné. Le schéma réel d'`api_cache` est :
//   id, provider, cache_key, request (jsonb NOT NULL), response (jsonb),
//   status, fetched_at, ttl_seconds, expires_at
//
// La lecture demandait `select=data` — colonne inexistante — d'où un HTTP 400 à
// chaque appel, visible dans les journaux :
//   GET | 400 | /rest/v1/api_cache?select=data&cache_key=eq.dvfc:92064:24:2:all
//
// L'écriture était tout aussi cassée : `data` et `hit_count` n'existent pas, et
// `request` (NOT NULL) n'était pas fournie.
//
// Conséquence : chaque appel retéléchargeait plusieurs Mo de CSV geo-dvf. Le
// commentaire d'en-tête promettait « seul le résultat compact est mis en cache »
// — c'était vrai en intention, faux en pratique.
async function getFromCache(key: string): Promise<any | null> {
  if (!supabase) return null;
  try {
    // `provider` fait partie de la clé : l'index unique porte sur
    // (provider, cache_key), pas sur cache_key seul. Filtrer sur la seule clé
    // pourrait ramener la ligne d'un autre fournisseur et faire échouer
    // maybeSingle() en PGRST116.
    const { data, error } = await supabase
      .from("api_cache")
      .select("response")
      .eq("provider", CACHE_PROVIDER)
      .eq("cache_key", key)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (error) {
      console.error("[dvf] lecture du cache impossible :", error.message);
      return null;
    }
    return data?.response ?? null;
  } catch (e) {
    console.error("[dvf] lecture du cache : exception", e);
    return null;
  }
}
async function saveToCache(key: string, payload: any, ttlSeconds = CACHE_TTL_SECONDS): Promise<void> {
  if (!supabase) return;
  try {
    const { error } = await supabase.from("api_cache").upsert(
      {
        cache_key: key,
        provider: CACHE_PROVIDER,
        request: { cache_key: key },   // colonne NOT NULL : on y trace la clé
        response: payload,
        status: 200,
        fetched_at: new Date().toISOString(),
        ttl_seconds: ttlSeconds,
        expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      },
      // L'index unique de la table est api_cache_provider_key_uq (provider,
      // cache_key). Viser `cache_key` seul produirait un 42P10 : « no unique or
      // exclusion constraint matching the ON CONFLICT specification ».
      { onConflict: "provider,cache_key" },
    );
    if (error) console.error("[dvf] écriture du cache impossible :", error.message);
  } catch (e) {
    console.error("[dvf] écriture du cache : exception", e);
  }
}

// ── DVF-COMPARABLES-2 : base Mimmoza (vue `dvf`, table `dvf_fraicheur`), lecture seule ──────────────────────────
/** Bloc « ventes récentes » en cache 1 jour (la base change au plus une fois par semestre). */
const CACHE_TTL_BASE_SECONDS = 24 * 3600;
let clientBaseTests: ClientBaseDvf | null | undefined;
/** Tests : client de base fictif (null = base absente ; undefined = client réel). */
export function definirClientBasePourTests(c: ClientBaseDvf | null | undefined): void {
  clientBaseTests = c;
}
function clientBase(): ClientBaseDvf | null {
  if (clientBaseTests !== undefined) return clientBaseTests;
  if (!supabase) return null;
  const sb = supabase;
  return {
    async fraicheur() {
      const { data, error } = await sb.from("dvf_fraicheur").select("date_min,date_max").eq("source", "dvf")
        .abortSignal(AbortSignal.timeout(5000)).maybeSingle();
      if (error) throw new Error(`dvf_fraicheur : ${error.message}`);
      return data ? { du: (data as any).date_min ?? null, au: (data as any).date_max ?? null } : null;
    },
    async page(q) {
      // Ordre sur TOUTES les colonnes lues : pagination stable (deux lignes à égalité sont identiques pour le calcul).
      const { data, error } = await sb.from("dvf").select(COLONNES_BASE)
        .eq("code_departement", q.departement).eq("code_commune", q.commune)
        .gte("date_mutation", q.du).lte("date_mutation", q.au)
        .in("nature_mutation", [...NATURES_LUES]).in("type_local", [...TYPES_LOCAL_LUS])
        .order("date_mutation").order("valeur_fonciere").order("nature_mutation").order("type_local")
        .order("surface_reelle_bati").order("nombre_pieces_principales").order("code_postal").order("commune")
        .range(q.offset, q.offset + q.limite - 1)
        .abortSignal(AbortSignal.timeout(9000));
      if (error) throw new Error(`vue dvf : ${error.message}`);
      return (data ?? []) as any[];
    },
  };
}

// ── Lecture DVF live (CSV geo-dvf par commune) ──────────────────────────────────
/**
 * Lit les fichiers geo-dvf de la commune (un par année) couvrant au moins `moisMin` mois avant aujourd'hui.
 * Les lignes brutes vont au moteur d'étude (_shared/marche/etudeMarche.ts) : doublons, ventes groupées, VEFA,
 * aberrants et élargissement y sont traités (MARCHE-1).
 * NEUF-CARREZ-1 : le corps est dans _shared/dvf/lectureCommuneGeoDvf.ts (déplacé tel quel, réutilisé par l'étude de
 * marché) ; même lecture, mêmes journaux, même erreur.
 */
async function lireLignesDvf(dvfCode: string, moisMin: number): Promise<{ rows: Array<Record<string, string>>; anneesLues: number[] }> {
  const { rows, anneesLues } = await lireLignesGeoDvfCommune(dvfCode, moisMin, { fetchFn: fetchHttp });
  return { rows, anneesLues };
}

/** MARCHE-1 : étude complète (moteur partagé), puis contrat historique { stats, comps } dérivé de l'ANCIEN. */
async function fetchDvfLive(params: {
  communeCode: string;
  refLat: number;
  refLon: number;
  pointSource: "payload" | "commune" | "none";
  radiusM: number;
  horizonMonths: number;
  typeLocal: DvfTypeLocal;
  typeProjet?: DvfTypeProjet;
}): Promise<{ stats: DvfStats; comps: DvfComp[]; etude: EtudeMarcheDvf }> {
  const { communeCode, refLat, refLon, pointSource, radiusM, horizonMonths, typeLocal } = params;
  const typeProjet = params.typeProjet ?? null;
  const dvfCode = await resolveDvfCode(communeCode, refLat, refLon);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const typeBien = typeLocal === "Appartement" || typeLocal === "Maison" ? typeLocal : null;

  // 24 mois au moins : l'évolution compare les 12 derniers mois de données aux 12 précédents.
  let moisLus = Math.max(horizonMonths, 24);
  let lu = await lireLignesDvf(dvfCode, moisLus);
  const etudier = () => construireEtudeMarche(lu.rows, {
    centre: { lat: refLat, lon: refLon },
    centreOrigine: pointSource === "payload" ? "point" : "centre_commune",
    rayonM: radiusM, mois: horizonMonths, aujourdhui, moisDisponibles: 12 * lu.anneesLues.length, typeBien,
    ...(typeProjet ? { typeProjet } : {}),
    commune: { insee: dvfCode, nom: lu.rows.find((r) => r.nom_commune)?.nom_commune ?? null },
    source: SOURCE_DVF(lu.anneesLues),
  });
  let etude = etudier();
  // Échantillon faible : on relit jusqu'à 60 mois (élargissement de période, déclaré par le moteur).
  if (etude.echantillonFaible && moisLus < 60) {
    moisLus = 60;
    lu = await lireLignesDvf(dvfCode, moisLus);
    etude = etudier();
  }

  // MARCHE-2 : contrat historique = ANCIEN du type de référence (type demandé, sinon le plus vendu), jamais tous types mêlés.
  const a = etude.reference.ancien;
  const q = a.fourchette?.nature === "q1_q3" ? a.fourchette : null;
  const stats: DvfStats = {
    transactions_count: a.transactions,
    price_median_eur_m2: a.mediane,
    price_mean_eur_m2: a.moyenne,
    price_q1_eur_m2: q ? q.bas : null,
    price_q3_eur_m2: q ? q.haut : null,
    evolution_pct: etude.evolution.indicatif ? null : etude.evolution.pct, // MARCHE-2 : jamais un % brut indicatif sans son avertissement
    surface_mean_m2: a.surfaceMoyenne,
  };
  const comps: DvfComp[] = etude.comparables.filter((c) => c.segment === "ancien" && c.type === etude.reference.type).slice(0, 8).map((c) => ({
    adresse: c.adresse, price_m2: c.prixM2, surface_m2: c.surfaceM2, date: c.date, type_local: c.type, distance_m: c.distanceM, commune: c.commune,
  }));
  return { stats, comps, etude };
}

export async function getDvfComparables(input: {
  lat?: number | null;
  lon?: number | null;
  commune_insee?: string | null;
  parcel_id?: string | null;
  radius_km?: number;
  horizon_months?: number;
  type_local?: DvfTypeLocal;
  type_projet?: string | null;
  debug?: boolean;
}) {
  const radius_km = input.radius_km ?? 2;
  const horizon_months = input.horizon_months ?? 24;
  const type_local = input.type_local ?? null;
  const type_projet = typeProjetDvf(input.type_projet);

  // 1. Résolution : code commune (pour récupérer le bon CSV) + point de référence.
  let lat = numOrNull(input.lat);
  let lon = numOrNull(input.lon);
  let communeCode = safeStr(input.commune_insee);
  let pointSource: "payload" | "commune" | "none" = lat != null && lon != null ? "payload" : "none";

  if (!communeCode && lat != null && lon != null) {
    communeCode = await communeFromLatLon(lat, lon);
  }
  if (communeCode && (lat == null || lon == null)) {
    const c = await geocodeCommuneCenter(communeCode);
    if (c) { lat = c.lat; lon = c.lon; pointSource = "commune"; }
  }

  // PARCOURS-INTEGRATION-1 (2 d, interrupteur éteint par défaut) : arrondissement lu dans l'IDU de la parcelle.
  communeCode = arrondissementFourni(communeCode, safeStr(input.parcel_id)) ?? communeCode;

  const params = {
    lat, lon, commune_insee: communeCode, radius_km, horizon_months, type_local, point_source: pointSource,
    ...(type_projet ? { type_projet } : {}),
  };

  if (!communeCode || lat == null || lon == null) {
    return {
      status: "no_localization" as DvfStatus,
      summary:
        "Impossible de localiser la parcelle (ni commune INSEE ni coordonnées exploitables). " +
        "Sélectionne un terrain ou une adresse dans Foncier & PLU avant l'analyse de marché.",
      stats: null, comps: [] as DvfComp[], params,
    };
  }

  // 2. Cache (résultat compact uniquement).
  // MARCHE-1 : préfixe « dvfc2 » — les anciennes entrées (sans étude, doublons non traités) ne sont plus relues.
  // Le point (parcelle) entre dans la clé : deux parcelles d'une même commune n'ont pas le même rayon.
  const cacheKey = `dvfc3:${communeCode}:${lat.toFixed(4)},${lon.toFixed(4)}:${horizon_months}:${radius_km}:${type_local ?? "all"}${type_projet ? `:tp-${type_projet}` : ""}`;
  const cached = await getFromCache(cacheKey);

  // 3. Lecture live (ou cache).
  let stats: DvfStats;
  let comps: DvfComp[];
  let etude: EtudeMarcheDvf | null = null;
  try {
    if (cached?.stats && cached?.etude) {
      stats = cached.stats;
      comps = cached.comps ?? [];
      // MISSION-ECARTS-1 (point 4) : étude du cache (7 jours) → décalage de publication recalculé à la date du jour.
      etude = etudeAuJour(cached.etude as EtudeMarcheDvf, new Date().toISOString().slice(0, 10));
    } else {
      const r = await fetchDvfLive({
        communeCode, refLat: lat, refLon: lon, pointSource,
        radiusM: Math.round(radius_km * 1000), horizonMonths: horizon_months, typeLocal: type_local, typeProjet: type_projet,
      });
      stats = r.stats;
      comps = r.comps;
      etude = r.etude;
      await saveToCache(cacheKey, { stats, comps, etude });
    }
  } catch (e) {
    // Le motif réel était perdu : il partait dans `error`, que les appelants
    // n'affichent pas (l'étude de parcelle ne restitue que `summary`). Résultat,
    // une panne DVF se lisait « Erreur lors de la lecture des données DVF » sans
    // qu'aucun journal ne dise pourquoi. On le trace ET on le met dans le
    // résumé, qui est le seul champ que l'utilisateur verra.
    const motif = e instanceof Error ? e.message : String(e);
    console.error("[dvf] échec de lecture :", motif, { params });
    return {
      status: "error" as DvfStatus,
      summary: `Erreur lors de la lecture des données DVF (geo-dvf) : ${motif}`,
      stats: null, comps: [] as DvfComp[], params, error: motif,
    };
  }

  // 3 bis. DVF-COMPARABLES-2 : deux blocs distincts — rayon géolocalisé (geo-dvf, jusqu'à sa dernière vente) et ventes
  // plus récentes de la commune (base Mimmoza, strictement après cette date). Jamais fusionnés.
  const deuxBlocs = etude ? await blocsDvf(etude, communeCode, type_local, type_projet) : null;
  if (deuxBlocs) etude = deuxBlocs.etude;

  // 4. Aucune transaction → statut explicite.
  if (etude && etude.transactions > 0) {
    return { status: "ok" as DvfStatus, summary: etude.synthese, stats, comps, params, etude, ...(deuxBlocs?.sortie ?? {}) };
  }
  if (stats.transactions_count === 0) {
    return {
      status: "no_data" as DvfStatus,
      summary:
        `Aucune transaction DVF dans un rayon de ${radius_km} km sur les ${horizon_months} ` +
        `derniers mois${type_local ? ` (type : ${type_local})` : ""}. ` +
        "Le périmètre a déjà été élargi (rayon, période, puis commune entière sur 60 mois) sans trouver de vente exploitable.",
      stats, comps: [], params, ...(etude ? { etude } : {}), ...(deuxBlocs?.sortie ?? {}),
    };
  }

  // 5. Résumé compact pré-LLM.
  const summary =
    `${stats.transactions_count} transaction(s) DVF dans ${radius_km} km sur ${horizon_months} mois` +
    `${type_local ? ` (type : ${type_local})` : ""}. ` +
    `Prix médian ${formatEur(stats.price_median_eur_m2)} ` +
    `(Q1 ${formatEur(stats.price_q1_eur_m2)} – Q3 ${formatEur(stats.price_q3_eur_m2)}).`;

  return { status: "ok" as DvfStatus, summary, stats, comps, params };
}

/**
 * DVF-COMPARABLES-2 : bloc « ventes géolocalisées jusqu'au … », bloc « ventes plus récentes de la commune » (base),
 * évolution sur un an la plus récente, et synthèse réécrite (copie de l'étude ; l'étude en cache n'est pas modifiée).
 */
async function blocsDvf(etude: EtudeMarcheDvf, communeCode: string, typeLocal: DvfTypeLocal, typeProjet: DvfTypeProjet): Promise<{
  etude: EtudeMarcheDvf;
  sortie: { ventes_geolocalisees: Record<string, unknown>; ventes_recentes_commune: VentesRecentesCommune; evolution_un_an: unknown };
}> {
  const geoJusquau = etude.sources?.[0]?.donneesJusquau ?? null;
  const codeInsee = etude.perimetre?.commune?.insee ?? communeCode;
  const typeDemande = typeLocal === "Appartement" || typeLocal === "Maison" ? typeLocal
    : typeProjet === "collectif" ? "Appartement" : typeProjet === "individuel" ? "Maison" : null;
  const choix = typeLocal === "Appartement" || typeLocal === "Maison" ? "filtre" as const : typeDemande ? "type_projet" as const : null;
  const cleBase = `dvfr1:${codeInsee}:${geoJusquau ?? "aucune"}:${typeDemande ?? "all"}:${choix ?? "-"}:${etude.reference?.type ?? "-"}`;
  let bloc = (await getFromCache(cleBase)) as VentesRecentesCommune | null;
  if (!bloc?.version) {
    bloc = await lireVentesRecentesCommune(clientBase(), {
      codeInsee, nomCommune: etude.perimetre?.commune?.nom ?? null, apres: geoJusquau, typeDemande, choix,
      typeReference: etude.reference?.type ?? null,
    });
    if (bloc.statut !== "indisponible" && bloc.statut !== "partiel") await saveToCache(cleBase, bloc, CACHE_TTL_BASE_SECONDS);
  }
  const evoGeo = evolutionGeo(etude.evolution, `périmètre géolocalisé retenu (${etude.perimetre?.libelle ?? "rayon"})`);
  const evolution = evolutionLaPlusRecente(evoGeo, bloc.evolution);
  const synthese = syntheseDeuxBlocs(etude.synthese, { geoJusquau, evolutionGeo: evoGeo, bloc, evolutionRetenue: evolution });
  const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return {
    etude: { ...etude, synthese },
    sortie: {
      ventes_geolocalisees: {
        source: SOURCE_DVF([]).nom, jusquau: geoJusquau, perimetre: etude.perimetre?.libelle ?? null,
        libelle: geoJusquau ? `Ventes géolocalisées (geo-dvf) jusqu’au ${fr(geoJusquau)} (dernière vente du fichier lu)` : "Aucune vente géolocalisée lue",
      },
      ventes_recentes_commune: bloc,
      evolution_un_an: evolution,
    },
  };
}

// ── Handler ─────────────────────────────────────────────────────────────────────
