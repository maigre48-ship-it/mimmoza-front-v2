// supabase/functions/couts-construction-v1/zone.ts
// =============================================================================
// CHIFFRAGE-2 (16/12/2026) — correctif « zone A bis jamais appliquée ».
//
// Défaut corrigé : la zone ABC était mise en MAJUSCULES (« ABIS ») avant d'être cherchée dans la table
// `couts_zone_coefficient`, dont la clé est écrite « Abis » (lecture seule du 16/12/2026 : A, Abis, B1, B2, C ; la table
// `zonage_abc` écrit elle aussi « Abis »). La recherche ne trouvait donc rien : coefficient neutre 1,00 au lieu de 1,30
// et avertissement « aucune zone ABC appliquée » pour les 134 communes en A bis.
//
// Ce module rend la CLÉ EXACTE de la table, quelle que soit l'écriture reçue (« A bis », « ABIS », « abis », « a_bis »).
// Pour A, B1, B2 et C le résultat est le même qu'avant (majuscules) : seuls les montants en A bis changent.
// Une valeur non reconnue est rendue en majuscules, comme avant (la recherche échoue, comportement d'avant inchangé).
// Module PUR (aucun réseau, aucune base) : testé sous Node.
// =============================================================================

/** Clés de `couts_zone_coefficient` (périmètre `zone_abc`), écrites comme en base. */
export const CLES_ZONE_ABC = ['Abis', 'A', 'B1', 'B2', 'C'] as const;
export type CleZoneAbc = typeof CLES_ZONE_ABC[number];

/** Écriture reçue → clé exacte de la table ; vide → undefined ; inconnue → majuscules (comme avant). */
export function cleZoneAbc(brut: unknown): string | undefined {
  if (typeof brut !== 'string' || !brut.trim()) return undefined;
  const k = brut.trim().toUpperCase().replace(/[\s_-]+/g, '');
  const connue = CLES_ZONE_ABC.find((c) => c.toUpperCase() === k);
  return connue ?? brut.trim().toUpperCase();
}
