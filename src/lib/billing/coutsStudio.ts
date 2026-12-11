// src/lib/billing/coutsStudio.ts
// Coûts complets au pire cas des offres Studio 3D (audit du 21/10/2026). Si un prix, moins 3 % de frais de paiement,
// passe sous son coût, Mimmoza perd de l'argent : studio3d.test.ts le vérifie pour la grille du code, et
// Administration › Tarifs l'affiche en alerte quand un prix est modifié (TARIFS-ADMIN, 11/12/2026).
export const COUTS_COMPLETS_PIRE_CAS: Readonly<Record<string, number>> = {
  studio_essentiel: 177, studio_pro: 635, studio_entreprise: 1711,
  image_4k: 16.43, pack_5_images: 82, film_60s: 134.52, visite_6_mois: 502, pack_lancement: 584,
  // Dépassements abonnés : même acte que l'offre à l'unité.
  image_sup: 16.43, film_sup: 134.52,
};

export const FRAIS_PAIEMENT = 0.03;

/** Alerte si le prix encaissé (après frais de paiement) ne couvre pas le coût complet au pire cas. */
export function alerteCout(code: string, prixHT: number): string | null {
  const cout = COUTS_COMPLETS_PIRE_CAS[code];
  if (cout == null) return null;
  return prixHT * (1 - FRAIS_PAIEMENT) > cout ? null : `Sous le coût au pire cas (${cout.toLocaleString("fr-FR")} € + 3 % de frais)`;
}
