// src/spaces/promoteur/services/promoteurPdf.prixAncien.ts
// =============================================================================
// MARCHE-MELANGES-5 (14/12/2026) — libellés du PDF promoteur (page « Étude de marché ») pour le prix de l'ancien et
// le prix moyen des transactions DVF.
//
// AVANT : « Prix ancien moyen » = `prixAncienMoyenM2` ou « N/A » ; « Prix moyen » des transactions = moyenne DVF
// « tous biens » sans le dire.
// APRÈS, seulement quand la synthèse porte `prixAncienStatut` (présent interrupteur VITE_ETUDE_MARCHE_SEGMENTS allumé,
// MARCHE-MELANGES-4) : « Prix ancien (segment DVF) » avec le prix du segment, ou « insuffisant » / « par type » /
// « non disponible » au lieu de « N/A » ; « Prix moyen tous biens » pour la moyenne mêlée (contexte).
// Sans statut : libellés et valeurs d'avant, à l'identique. Pur. Texte ASCII (police du PDF).
// =============================================================================

export type StatutPrixAncienPdf = 'ok' | 'insuffisant' | 'par_type' | 'non_disponible' | 'non_segmente';

export interface CellulePdf {
  readonly label: string;
  readonly valeur: string;
  /** Vrai : couleur « présent » ; faux : couleur d'alerte (comme « N/A » avant). */
  readonly present: boolean;
}

const MENTION: Readonly<Record<Exclude<StatutPrixAncienPdf, 'ok'>, string>> = {
  insuffisant: 'insuffisant', par_type: 'par type', non_disponible: 'non disponible', non_segmente: 'non disponible',
};

export function cellulePrixAncienPdf(
  m: { readonly prixAncienMoyenM2: number; readonly prixAncienStatut?: StatutPrixAncienPdf },
  fmtNum: (n: number) => string,
): CellulePdf {
  const present = m.prixAncienMoyenM2 > 0;
  if (!m.prixAncienStatut) {
    return { label: 'Prix ancien moyen', valeur: present ? `${fmtNum(m.prixAncienMoyenM2)} EUR/m2` : 'N/A', present };
  }
  if (present) return { label: 'Prix ancien (segment DVF)', valeur: `${fmtNum(m.prixAncienMoyenM2)} EUR/m2`, present };
  const st = m.prixAncienStatut === 'ok' ? 'non_disponible' : m.prixAncienStatut;
  return { label: 'Prix ancien (segment DVF)', valeur: MENTION[st], present: false };
}

/** Libellé de la ligne « Prix moyen » du tableau des transactions DVF. */
export function libellePrixMoyenTransactionsPdf(m: { readonly prixAncienStatut?: StatutPrixAncienPdf }): string {
  return m.prixAncienStatut ? 'Prix moyen tous biens' : 'Prix moyen';
}
