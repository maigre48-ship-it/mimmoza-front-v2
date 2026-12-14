// supabase/functions/bpe-proxy/index.ts
// ✅ VERSION v4.5 — Early-stop + category + refine seulement si type_codes fourni (évite 0 résultats)
// ✅ VERSION v4.6 (BPE-PROXY-1, 10/12/2026) — repli sur la table interne `bpe_equipements` quand
//    OpenDataSoft échoue (HTTP, réseau, JSON) OU renvoie 0 équipement ; champ `source` explicite ;
//    « 0 trouvé » n'est affirmé que si la base interne le confirme, sinon réponse « indisponible ».

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { identifierAppelant, reponseNonAutorise } from "../_shared/auth/appelant.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ODS_API_URL = "https://public.opendatasoft.com/api/records/1.0/search/";
const ODS_DATASET = "buildingref-france-bpe-all-geolocated";
const ODS_API_KEY = Deno.env.get("ODS_API_KEY") ?? "";

// ⚠️ Liste conservée (utile si dataset compatible / ou si caller force type_codes)
const TYPES_ESSENTIELS = new Set<string>([
  "D301", "D201", "D202", "D203", "D204", "D205", "D206", "D207", "D208", "D209", "D210", "D211",
  "D221", "D232", "D233",
  "A203", "A206", "A207", "A208", "A101", "A104",
  "B101", "B102", "B103", "B201", "B202", "B203", "B204",
  "B306",
]);

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function toNum(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function ensureArray<T = unknown>(x: unknown): T[] {
  if (x == null) return [];
  return Array.isArray(x) ? (x as T[]) : ([x] as T[]);
}

function normalizeTypeCode(x: unknown): string | null {
  if (x == null) return null;
  const s = String(x).trim().toUpperCase();
  return s.length ? s : null;
}

function pickFirstString(x: unknown): string | null {
  const arr = ensureArray(x);
  const v = arr.length ? arr[0] : null;
  const s = v == null ? "" : String(v).trim();
  return s ? s : null;
}

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) *
      Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseGeoPoint2d(geo: unknown): { lat: number; lon: number } | null {
  if (!geo) return null;

  if (Array.isArray(geo) && geo.length >= 2) {
    const a = toNum(geo[0]);
    const b = toNum(geo[1]);
    if (a == null || b == null) return null;
    if (Math.abs(a) > 90 && Math.abs(b) <= 90) return { lat: b, lon: a };
    return { lat: a, lon: b };
  }

  if (typeof geo === "object") {
    const o = geo as any;
    const lat = toNum(o.lat ?? o.latitude);
    const lon = toNum(o.lon ?? o.lng ?? o.longitude);
    if (lat == null || lon == null) return null;
    return { lat, lon };
  }

  if (typeof geo === "string" && geo.includes(",")) {
    const [p1, p2] = geo.split(",").map((s) => s.trim());
    const a = toNum(p1);
    const b = toNum(p2);
    if (a == null || b == null) return null;
    if (Math.abs(a) > 90 && Math.abs(b) <= 90) return { lat: b, lon: a };
    return { lat: a, lon: b };
  }

  return null;
}

function buildRefineQuery(field: string, values: string[], maxValues = 30): string {
  const uniq = Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
  const clipped = uniq.slice(0, Math.max(0, maxValues));
  return clipped.map((v) => `&refine.${encodeURIComponent(field)}=${encodeURIComponent(v)}`).join("");
}

async function fetchBpeFromODS(
  lat: number,
  lon: number,
  radiusM: number,
  typeCodes: string[] | null,
  limit: number,
  debug: boolean,
): Promise<{ items: any[]; error: string | null; debug: any }> {
  const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 500));
  const targetItems = Math.max(50, Math.min(3000, safeLimit * 3));

  const filterCodes = (typeCodes ?? []).map(normalizeTypeCode).filter(Boolean) as string[];

  // ✅ refine SEULEMENT si caller fournit explicitement type_codes
  const refineEnabled = filterCodes.length > 0;
  const refineQS = refineEnabled ? buildRefineQuery("equipment_code", filterCodes, 40) : "";

  const debugInfo: any = {
    requests: [],
    totalRecords: 0,
    totalAvailable: 0,
    essentialItemsCount: 0,
    pagesFetched: 0,
    earlyStop: false,
    targetItems,
    ods_api_key_set: Boolean(ODS_API_KEY),
    refine: {
      enabled: refineEnabled,
      field: "equipment_code",
      codesCount: filterCodes.length,
      codesUsed: filterCodes.slice(0, 40),
    },
  };

  const allItems: any[] = [];
  let start = 0;

  const pageSize = 100;
  const maxPages = 30;

  for (let page = 0; page < maxPages; page++) {
    const apiKeyQS = ODS_API_KEY ? `&api_key=${encodeURIComponent(ODS_API_KEY)}` : "";
    const url =
      `${ODS_API_URL}?dataset=${ODS_DATASET}` +
      `&rows=${pageSize}&start=${start}` +
      `&geofilter.distance=${lat},${lon},${radiusM}` +
      refineQS +
      apiKeyQS;

    // SÉCURITÉ P0 : la clé ODS ne doit jamais sortir dans la réponse (mode debug public).
    const entry: any = { url: url.replace(/([?&]api_key=)[^&]*/, "$1***"), status: null, recordCount: 0 };
    debugInfo.requests.push(entry);

    const resp = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    });

    entry.status = resp.status;
    debugInfo.pagesFetched = page + 1;

    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      entry.error = txt.slice(0, 300);
      return { items: [], error: `ODS HTTP ${resp.status}`, debug: debugInfo };
    }

    const data = await resp.json();
    const records = ensureArray<any>(data.records);
    const total = toNum(data.nhits) ?? 0;

    entry.recordCount = records.length;
    debugInfo.totalAvailable = total;
    debugInfo.totalRecords += records.length;

    for (const rec of records) {
      const f = rec.fields ?? {};

      const codes = ensureArray(f.equipment_code).map(normalizeTypeCode).filter(Boolean) as string[];
      if (!codes.length) continue;

      // ✅ Filtrage :
      // - si type_codes fourni => filtre strict
      // - sinon => pas de filtre "TYPES_ESSENTIELS" (dataset pas compatible), on prend tout
      const matched =
        filterCodes.length > 0
          ? codes.find((c) => filterCodes.includes(c))
          : (codes[0] ?? null);

      if (!matched) continue;

      const geo = parseGeoPoint2d(f.geo_point_2d);
      if (!geo) continue;

      const d = haversineDistance(lat, lon, geo.lat, geo.lon);

      allItems.push({
        type_code: matched,
        nom: pickFirstString(f.equipment_name),
        commune: pickFirstString(f.com_arm_name),
        code_commune: pickFirstString(f.com_arm_code),
        category: pickFirstString((f as any).category),
        latitude: geo.lat,
        longitude: geo.lon,
        distance_m: Math.round(d),
      });

      if (allItems.length >= targetItems) {
        debugInfo.earlyStop = true;
        break;
      }
    }

    if (debugInfo.earlyStop) break;

    if (records.length < pageSize || start + pageSize >= total) break;
    start += pageSize;
  }

  allItems.sort((a, b) => a.distance_m - b.distance_m);
  debugInfo.essentialItemsCount = allItems.length;

  if (!debug) {
    debugInfo.requests = debugInfo.requests.map((r: any) => ({
      status: r.status,
      recordCount: r.recordCount,
      error: r.error,
    }));
  }

  return { items: allItems.slice(0, safeLimit), error: null, debug: debugInfo };
}

// ─── BPE-PROXY-1 : repli sur la table interne `bpe_equipements` ─────────────
// Colonnes réelles (vérifiées en base le 10/12/2026) : depcom, typequ, nomrs, latitude, longitude, libcom, dep.
// Pas d'index géographique ni de RPC fiable (bpe_nearby_v1 / get_bpe_proximite cassées) : boîte englobante
// lat/lon côté PostgREST, puis distance haversine ici. Les codes TYPEQU sont ceux de l'INSEE (comme
// `equipment_code` côté ODS) ; la catégorie est le libellé du DOMAINE INSEE (1re lettre du code).
const DOMAINES_BPE: Record<string, string> = {
  A: "Services aux particuliers",
  B: "Commerces",
  C: "Enseignement",
  D: "Santé et action sociale",
  E: "Transports et déplacements",
  F: "Sports, loisirs et culture",
  G: "Tourisme",
};
const REPLI_PAGE = 1000; // plafond de lignes par requête PostgREST
const REPLI_MAX_LIGNES = 20000; // au-delà, on resserre le rayon (signalé : tronque = true)

type ResultatRepli = {
  items: any[];
  error: string | null;
  tableVide: boolean;
  lignesBoite: number;
  pages: number;
  rayonEffectifM: number;
  tronque: boolean;
};

function boiteEnglobante(lat: number, lon: number, rayonM: number) {
  const dLat = rayonM / 111320;
  const dLon = rayonM / (111320 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  return { latMin: lat - dLat, latMax: lat + dLat, lonMin: lon - dLon, lonMax: lon + dLon };
}

async function fetchBpeFromBase(
  lat: number,
  lon: number,
  radiusM: number,
  typeCodes: string[] | null,
  limit: number,
): Promise<ResultatRepli> {
  const res: ResultatRepli = {
    items: [], error: null, tableVide: false, lignesBoite: 0, pages: 0, rayonEffectifM: radiusM, tronque: false,
  };
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const cle = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !cle) return { ...res, error: "base interne non configurée (SUPABASE_URL / clé de service absentes)" };

  try {
    const sb = createClient(url, cle, { auth: { persistSession: false } });
    const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 500));
    const codes = (typeCodes ?? []).map(normalizeTypeCode).filter(Boolean) as string[];

    const page = (rayon: number, from: number, avecCompte: boolean) => {
      const b = boiteEnglobante(lat, lon, rayon);
      let q: any = sb
        .from("bpe_equipements")
        .select("typequ,nomrs,latitude,longitude,libcom,depcom", avecCompte ? { count: "exact" } : undefined)
        .gte("latitude", b.latMin).lte("latitude", b.latMax)
        .gte("longitude", b.lonMin).lte("longitude", b.lonMax);
      if (codes.length) q = q.in("typequ", codes);
      return q.order("latitude").order("longitude").order("typequ").order("nomrs").range(from, from + REPLI_PAGE - 1);
    };

    // 1re page avec compte : si la boîte dépasse REPLI_MAX_LIGNES (grand rayon en ville), on resserre le rayon.
    let rayon = radiusM;
    let premiere: any = null;
    let total = 0;
    for (let essai = 0; essai < 6; essai++) {
      const r: any = await page(rayon, 0, true);
      res.pages++;
      if (r.error) return { ...res, error: `base interne : ${r.error.message ?? String(r.error)}` };
      const data = ensureArray<any>(r.data);
      total = typeof r.count === "number" ? r.count : data.length;
      if (total <= REPLI_MAX_LIGNES) { premiere = data; break; }
      res.tronque = true;
      rayon = Math.max(100, rayon * Math.sqrt(REPLI_MAX_LIGNES / total) * 0.95);
    }
    if (!premiere) return { ...res, error: "base interne : trop d'équipements dans la zone, rayon non réductible" };
    res.rayonEffectifM = Math.round(rayon);

    const lignes: any[] = [...premiere];
    while (lignes.length < total && lignes.length < REPLI_MAX_LIGNES) {
      const r: any = await page(rayon, lignes.length, false);
      res.pages++;
      if (r.error) return { ...res, error: `base interne (page ${res.pages}) : ${r.error.message ?? String(r.error)}` };
      const data = ensureArray<any>(r.data);
      if (!data.length) break;
      lignes.push(...data); // pas d'arrêt sur page « courte » : le plafond PostgREST (max_rows) peut être < REPLI_PAGE
    }
    res.lignesBoite = lignes.length;

    if (!lignes.length) {
      // 0 ligne dans la boîte : zone réellement vide, ou table vide (import perdu) ? On vérifie.
      const sonde: any = await sb.from("bpe_equipements").select("typequ").limit(1);
      if (sonde.error) return { ...res, error: `base interne : ${sonde.error.message ?? String(sonde.error)}` };
      res.tableVide = ensureArray(sonde.data).length === 0;
      return res;
    }

    // Libellés des types (même rôle que `equipment_name` côté ODS) — facultatif.
    const libelles = new Map<string, string>();
    const typesPresents = [...new Set(lignes.map((l) => normalizeTypeCode(l.typequ)).filter(Boolean))] as string[];
    const lib: any = await sb.from("bpe_typequ_mapping").select("type_code,type_libelle").in("type_code", typesPresents);
    for (const l of ensureArray<any>(lib?.data)) {
      const c = normalizeTypeCode(l.type_code);
      if (c && l.type_libelle) libelles.set(c, String(l.type_libelle));
    }

    const items: any[] = [];
    for (const l of lignes) {
      const la = toNum(l.latitude);
      const lo = toNum(l.longitude);
      const code = normalizeTypeCode(l.typequ);
      if (la == null || lo == null || !code) continue;
      const d = haversineDistance(lat, lon, la, lo);
      if (d > rayon) continue;
      const nomrs = l.nomrs == null ? null : String(l.nomrs).trim() || null;
      items.push({
        type_code: code,
        nom: libelles.get(code) ?? nomrs ?? code,
        raison_sociale: nomrs,
        commune: l.libcom ?? null,
        code_commune: l.depcom ?? null,
        category: DOMAINES_BPE[code[0]] ?? null,
        latitude: la,
        longitude: lo,
        distance_m: Math.round(d),
      });
    }
    items.sort((a, b) => a.distance_m - b.distance_m);
    res.items = items.slice(0, safeLimit);
    return res;
  } catch (e) {
    return { ...res, error: `base interne : ${String(e)}` };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { success: false, error: "Method not allowed" });
  // SÉCURITÉ P0 : verify_jwt = false en production — l'appelant est vérifié ici (service, utilisateur).
  if (!(await identifierAppelant(req, ["service", "utilisateur"]))) return reponseNonAutorise(corsHeaders);

  const payload = await req.json().catch(() => null);
  if (!payload) return json(400, { success: false, error: "Invalid JSON" });

  const lat = toNum(payload.lat);
  const lon = toNum(payload.lon);
  const radius_m = toNum(payload.radius_m ?? 20000) ?? 20000;
  const limit = toNum(payload.limit ?? 500) ?? 500;
  const debug = Boolean(payload.debug);

  const type_codes = Array.isArray(payload.type_codes)
    ? payload.type_codes.map(normalizeTypeCode).filter(Boolean)
    : null;

  if (lat == null || lon == null) {
    return json(400, { success: false, error: "lat/lon required" });
  }

  console.log(`📦 bpe-proxy v4.6 lat=${lat} lon=${lon} radius=${radius_m} limit=${limit}`);

  try {
    // BPE-PROXY-1 : une exception réseau / JSON côté ODS n'est plus une erreur 500 : elle déclenche le repli.
    let ods: { items: any[]; error: string | null; debug: any };
    try {
      ods = await fetchBpeFromODS(lat, lon, radius_m, type_codes, limit, debug);
    } catch (e) {
      ods = { items: [], error: `ODS injoignable : ${String(e).slice(0, 200)}`, debug: null };
    }
    const { items, error, debug: dbg } = ods;
    console.log(
      `📦 bpe-proxy ODS error=${error ?? "-"} nhits=${dbg?.totalAvailable ?? "?"} records=${dbg?.totalRecords ?? "?"} ` +
        `pages=${dbg?.pagesFetched ?? "?"} items=${items.length}`,
    );

    if (!error && items.length > 0) {
      return json(200, {
        success: true,
        items,
        count: items.length,
        source: {
          provider: "opendatasoft-v1.0-geofilter",
          dataset: "bpe",
          ods_api_key_set: Boolean(ODS_API_KEY),
        },
        params: { lat, lon, radius_m, limit },
        ...(debug ? { debug: dbg } : {}),
      });
    }

    // ── Repli : ODS en panne OU 0 équipement (constaté le 10/12/2026 à Paris 16e alors que la base en a 353 à 800 m).
    const motif = error ? "ods_erreur" : "ods_zero";
    const repli = await fetchBpeFromBase(lat, lon, radius_m, type_codes, limit);
    console.log(
      `📦 bpe-proxy REPLI motif=${motif} error=${repli.error ?? "-"} tableVide=${repli.tableVide} ` +
        `lignesBoite=${repli.lignesBoite} pages=${repli.pages} items=${repli.items.length} tronque=${repli.tronque}`,
    );
    const source = {
      provider: "mimmoza-bpe_equipements",
      dataset: "bpe",
      table: "bpe_equipements",
      repli: true,
      motif_repli: motif,
      ods_error: error,
      rayon_effectif_m: repli.rayonEffectifM,
      tronque: repli.tronque,
      ods_api_key_set: Boolean(ODS_API_KEY),
    };
    const debugRepli = debug ? { debug: { ods: dbg, repli: { pages: repli.pages, lignesBoite: repli.lignesBoite } } } : {};

    if (repli.error || repli.tableVide) {
      // Aucune source fiable : ne JAMAIS répondre « 0 équipement » (un 0 d'ODS seul n'est plus cru).
      return json(200, {
        success: false,
        indisponible: true,
        items: [],
        count: 0,
        error: "BPE indisponible",
        details: `OpenDataSoft : ${error ?? "0 résultat (non confirmé)"} ; base interne : ${repli.error ?? "table bpe_equipements vide"}`,
        source,
        params: { lat, lon, radius_m, limit },
        ...debugRepli,
      });
    }

    // success:true + count 0 ici = zéro CONFIRMÉ par la base interne (table non vide, aucun équipement dans le rayon).
    return json(200, {
      success: true,
      items: repli.items,
      count: repli.items.length,
      source,
      params: { lat, lon, radius_m, limit },
      ...debugRepli,
    });
  } catch (e) {
    console.error("bpe-proxy error:", e);
    return json(500, { success: false, error: "Internal error", details: String(e) });
  }
});
