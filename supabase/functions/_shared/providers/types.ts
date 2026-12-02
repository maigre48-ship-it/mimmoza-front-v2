// Types communs des fournisseurs de données (smartscore-enriched-v3).
// Fichier recréé le 21/10/2026 : il était importé mais absent des deux dépôts,
// ce qui empêchait de redéployer smartscore-enriched-v3 depuis le code source.

/** État de couverture d'une source pour une adresse donnée. */
export type Coverage = "ok" | "no_data" | "not_covered" | "error";

// INTEGRATION-4 (B5) — types importés par finess.ts mais jamais exportés (import de type effacé à l'exécution : aucun
// effet au fonctionnement, mais les objets n'étaient plus typés). Forme exacte produite par finessEhpadNearby.

/** Établissement FINESS (EHPAD) trouvé dans le rayon. */
export interface FinessEhpad {
  name: string;
  finess?: string;
  lat: number;
  lon: number;
  address: string;
  city?: string;
  distance_m?: number;
}

/** Résultat de finessEhpadNearby (API FHIR de l'annuaire santé, avec cache). */
export interface FinessResult {
  provider: "finess";
  source: "api";
  coverage: Coverage;
  reason?: string;
  cached?: boolean;
  fetched_at?: string;
  radius_m: number;
  count: number;
  nearest: FinessEhpad | null;
  items: FinessEhpad[];
}
