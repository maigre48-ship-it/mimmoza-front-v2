// src/spaces/investisseur/services/codeCommuneBien.ts — BILAN-INDICES-3
// Code commune INSEE du bien actif, transmis au simulateur de travaux (coefficient régional du barème rénovation :
// 75 → Paris ; 77, 78, 91 à 95 → Île-de-France ; sinon province). Ordre : code déjà porté par le bien (deal marchand,
// puis asset investisseur), sinon géocodage de son adresse par la Base Adresse Nationale (citycode, comme le Deal
// Center). Sans code : le simulateur applique le tarif province et l'affiche (« zone inconnue : tarif province »).
// Module PUR (aucun store importé : testable sous node --test) ; la lecture du bien actif est dans SimulationTravauxPage.

const FORME = /^(\d{5}|2[AB]\d{3})$/;
const CHAMPS = ["codeCommune", "codeInsee", "code_insee", "communeInsee", "commune_insee", "citycode"] as const;
const BAN_API = "https://api-adresse.data.gouv.fr";

/** Code commune valide porté par un objet (deal, asset), sinon undefined. */
export function codeCommuneStocke(o: unknown): string | undefined {
  if (!o || typeof o !== "object") return undefined;
  for (const k of CHAMPS) {
    const v = (o as Record<string, unknown>)[k];
    if (typeof v === "string" && FORME.test(v.trim().toUpperCase())) return v.trim().toUpperCase();
  }
  return undefined;
}

/** Adresse géocodable (« adresse, CP ville »), sinon undefined. */
export function adresseGeocodable(o: { address?: string; zipCode?: string; zip?: string; city?: string } | undefined): string | undefined {
  if (!o) return undefined;
  const cp = o.zipCode ?? o.zip;
  const parts = [o.address, [cp, o.city].filter(Boolean).join(" ")].map((x) => (x ?? "").trim()).filter(Boolean);
  return parts.length && (cp || o.city) ? parts.join(", ") : undefined;
}

/** citycode de la Base Adresse Nationale pour une adresse ; undefined si introuvable ou réseau indisponible. */
export async function codeCommuneDepuisAdresse(adresse: string, f: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const res = await f(`${BAN_API}/search/?q=${encodeURIComponent(adresse)}&limit=1`);
    if (!res.ok) return undefined;
    const data = await res.json() as { features?: Array<{ properties?: { citycode?: unknown } }> };
    return codeCommuneStocke({ citycode: data?.features?.[0]?.properties?.citycode });
  } catch {
    return undefined;
  }
}
