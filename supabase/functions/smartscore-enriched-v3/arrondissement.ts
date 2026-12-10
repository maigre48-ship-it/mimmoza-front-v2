// supabase/functions/smartscore-enriched-v3/arrondissement.ts
// =============================================================
// COMMUNE-RESOLUTION-3 (10/12/2026) — arrondissement municipal d'un point de Paris, Lyon ou Marseille.
// Extrait de index.ts (ARRONDISSEMENT RESOLVER) pour être testé ; seule la résolution change.
//
// AVANT : geo.api /communes?lat&lon SANS `type=arrondissement-municipal` rend la COMMUNE (75056) ; la boucle sur
// ses `codesPostaux` prenait le PREMIER (75001 → 75101) : 1er arrondissement pour tout point de Paris / Lyon /
// Marseille (DVF et BPE du mauvais quartier). Le repli BAN (code postal → arrondissement) n'existait que pour Paris,
// et le code postal 75116 (Paris 16e, nord) n'était pas dans la table.
// APRÈS : geo.api avec `type=arrondissement-municipal` (paramètre accepté par /communes, déjà utilisé par
// market-study-promoteur-v1 `resolveArrondissementInsee`) ; plus de boucle codesPostaux ; repli BAN pour les trois
// villes, le code postal n'étant retenu que s'il désigne un arrondissement de la ville attendue.
// Un code d'arrondissement transmis (75116…) est conservé tel quel (source "direct").
// =============================================================

const GEO_API_BASE = "https://geo.api.gouv.fr";
const BAN_REVERSE = "https://api-adresse.data.gouv.fr/reverse/";

export const COMMUNES_A_ARRONDISSEMENTS: Record<string, { dep: string; prefix: string; arrStart: number; arrEnd: number; codeStart: number }> = {
  "75056": { dep: "75", prefix: "751", arrStart: 1, arrEnd: 20, codeStart: 75101 },
  "69123": { dep: "69", prefix: "6938", arrStart: 1, arrEnd: 9, codeStart: 69381 },
  "13055": { dep: "13", prefix: "132", arrStart: 1, arrEnd: 16, codeStart: 13201 },
};
export const CP_TO_ARRONDISSEMENT: Record<string, string> = {};
for (let i = 1; i <= 20; i++) CP_TO_ARRONDISSEMENT["750" + String(i).padStart(2,"0")] = "751" + String(i).padStart(2,"0");
CP_TO_ARRONDISSEMENT["75116"] = "75116"; // Paris 16e a deux codes postaux : 75016 et 75116
for (let i = 1; i <= 9; i++) CP_TO_ARRONDISSEMENT["6900" + String(i)] = "6938" + String(i);
for (let i = 1; i <= 16; i++) CP_TO_ARRONDISSEMENT["130" + String(i).padStart(2,"0")] = "132" + String(i).padStart(2,"0");

/** Arrondissement d'un code postal, seulement s'il appartient à la commune attendue (75056 → 751xx…). */
function arrondissementDuCp(cp: unknown, communeCode: string): string | null {
  const mapped = CP_TO_ARRONDISSEMENT[String(cp ?? "").trim().slice(0, 5)];
  const prefix = COMMUNES_A_ARRONDISSEMENTS[communeCode]?.prefix;
  return mapped && prefix && mapped.startsWith(prefix) ? mapped : null;
}

export async function resolveArrondissementCode(communeCode: string, lat: number | null, lon: number | null, cp?: string | null, debug = false): Promise<{ dvfCode: string; arrondissement: string | null; source: string }> {
  if (!COMMUNES_A_ARRONDISSEMENTS[communeCode]) return { dvfCode: communeCode, arrondissement: null, source: "direct" };
  if (cp) { const mapped = arrondissementDuCp(cp, communeCode); if (mapped) return { dvfCode: mapped, arrondissement: mapped, source: "cp" }; }
  if (lat != null && lon != null) {
    try {
      const geoUrl = GEO_API_BASE + "/communes?lat=" + String(lat) + "&lon=" + String(lon) + "&type=arrondissement-municipal&fields=code,nom&limit=1";
      const resp = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
      if (resp.ok) {
        const communes = await resp.json();
        const code = Array.isArray(communes) && communes.length > 0 ? String(communes[0]?.code ?? "") : "";
        if (code.length === 5 && code !== communeCode && code.startsWith(COMMUNES_A_ARRONDISSEMENTS[communeCode].prefix)) {
          return { dvfCode: code, arrondissement: code, source: "geoapi_direct" };
        }
      }
    } catch (e) { if (debug) console.warn("[DVF Arrondissement] geoapi error:"); }
    try {
      const revResp = await fetch(BAN_REVERSE + "?lat=" + String(lat) + "&lon=" + String(lon) + "&limit=1", { signal: AbortSignal.timeout(5000) });
      if (revResp.ok) { const revData = await revResp.json(); const mapped = arrondissementDuCp(revData?.features?.[0]?.properties?.postcode, communeCode); if (mapped) return { dvfCode: mapped, arrondissement: mapped, source: "ban_reverse" }; }
    } catch (e) { if (debug) console.warn("[DVF Arrondissement] BAN reverse error:"); }
  }
  return { dvfCode: communeCode, arrondissement: null, source: "fallback" };
}
