// src/services/banqueRisques.service.ts
// BANQUE-RISQUES-1 (08/12/2026) : contrat d'appel de l'Edge Function banque-risques-v1.
//   · AVEC dossier : `{ dossierId }` — la fonction ne lit / n'écrit le dossier que s'il appartient au compte connecté ;
//   · SANS dossier : `{ lat, lng }` (et/ou `commune_insee`) — l'analyse est renvoyée, rien n'est écrit ;
//   · le jeton envoyé est celui de la session (la clé anon seule reçoit 401).
// `corpsAppelBanqueRisques` est pur (testé sous Node) ; le client Supabase n'est chargé qu'au moment de l'appel.

export type BanqueRisquesInput = {
  /** Facultatif depuis BANQUE-RISQUES-1 : sans dossier, fournir lat + lng, adresse, parcel_id ou commune_insee. */
  dossierId?: string;
  adresse?: string;
  lat?: number;
  lng?: number;
  parcel_id?: string;
  commune_insee?: string;
  rayon_m?: number;
  persist?: boolean;
  ttl_seconds?: number;
  debug?: boolean;
};

/** Paramètres de la « Lecture bancaire » des pages Risques (promoteur, investisseur). */
export type ParamsLectureBancaire = {
  dossierId?: string | null;
  lat?: number | null;
  /** Longitude ; `lon` (nom utilisé par les pages) est accepté comme synonyme. */
  lng?: number | null;
  lon?: number | null;
  commune_insee?: string | null;
};

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Corps envoyé à banque-risques-v1 par les pages Risques, ou null s'il n'y a rien à analyser.
 * Avec dossier : `{ dossierId }` seul (comme avant). Sans dossier : `lat` + `lng` (jamais `lon`) et `commune_insee`.
 */
export function corpsAppelBanqueRisques(p: ParamsLectureBancaire): Record<string, unknown> | null {
  const dossierId = typeof p.dossierId === "string" ? p.dossierId.trim() : "";
  if (dossierId) return { dossierId };
  const corps: Record<string, unknown> = {};
  const lng = fini(p.lng) ? p.lng : p.lon;
  if (fini(p.lat) && fini(lng)) {
    corps.lat = p.lat;
    corps.lng = lng;
  }
  const commune = typeof p.commune_insee === "string" ? p.commune_insee.trim() : "";
  if (commune) corps.commune_insee = commune;
  return Object.keys(corps).length > 0 ? corps : null;
}

export async function runBanqueRisques(input: BanqueRisquesInput) {
  const { supabase } = await import("../lib/supabaseClient");
  const { data, error } = await supabase.functions.invoke("banque-risques-v1", {
    body: {
      rayon_m: 1000,
      persist: true,
      debug: false,
      ...input,
    },
  });

  if (error) {
    throw new Error(`banque-risques-v1 failed: ${error.message}`);
  }

  return data;
}
