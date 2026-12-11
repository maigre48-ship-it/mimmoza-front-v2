// src/lib/maquette3d-bim/etatVueBim.ts — MAQUETTE-BIM-3 (11/12/2026)
// =============================================================================
// Deux règles d'affichage de la couche BIM, pures (testées sans DOM) :
//   1. affichageVueBim(actif, inactif) : état VISIBLE de la vue, seule source du bouton « Maquette / BIM » ET de la
//      recoloration. En pause (inactif : Extérieur, Finitions, Images & film pro), la scène montre les vraies matières :
//      le bouton met « Maquette » en avant, est désactivé et le dit dans son infobulle — même si la vue BIM reste
//      demandée et reviendra à la fin de la pause.
//   2. gaucheDuPanneauBim(...) : bord gauche du panneau BIM, mesuré sur le sélecteur d'étage `.m3d-niveaux` de la
//      maquette (posé à gauche, centré en hauteur), pour ne jamais le recouvrir, quelle que soit la largeur d'écran.
// =============================================================================

/** Écart entre le sélecteur d'étage (ou le bord) et le panneau BIM, en px. */
export const ECART_PANNEAU_BIM_PX = 12;

/**
 * Repli CSS quand la mesure n'est pas faite (premier rendu) : 12 px de bord + 72 px de sélecteur (puce « R+10 »
 * ≈ 58 px + 2 × 6 px de marge intérieure + 2 px de bordure) + 12 px d'écart. Le sélecteur ordinaire (RDC, R+1) en
 * fait 66 : son bord droit est à 78 px, d'où les 14 px recouverts par l'ancien `left: 64px`.
 */
export const GAUCHE_PANNEAU_BIM_REPLI_PX = 96;

export type EtatVueBim = "maquette" | "bim" | "pause";

export interface AffichageVueBim {
  /** maquette : vue normale ; bim : vue BIM visible ; pause : BIM demandé mais coupé (vraies matières affichées). */
  readonly etat: EtatVueBim;
  /** La scène est recolorée par lot (faux : matériaux d'origine). */
  readonly recolorer: boolean;
  /** aria-pressed du bouton. */
  readonly appuye: boolean;
  readonly desactive: boolean;
  /** Libellé souligné dans « Maquette / BIM » : toujours celui des matériaux réellement affichés. */
  readonly misEnAvant: "Maquette" | "BIM";
  /** Infobulle du bouton. */
  readonly titre: string;
}

export function affichageVueBim(actif: boolean, inactif: boolean): AffichageVueBim {
  if (inactif) {
    return {
      etat: actif ? "pause" : "maquette", recolorer: false, appuye: false, desactive: true, misEnAvant: "Maquette",
      titre: actif
        ? "Vue BIM en pause pendant Extérieur, Finitions ou Images & film pro : la maquette montre ses vraies matières. Elle revient à la fermeture du panneau."
        : "Vue BIM indisponible pendant Extérieur, Finitions ou Images & film pro (vraies matières affichées).",
    };
  }
  return actif
    ? { etat: "bim", recolorer: true, appuye: true, desactive: false, misEnAvant: "BIM", titre: "Revenir à la maquette" }
    : { etat: "maquette", recolorer: false, appuye: false, desactive: false, misEnAvant: "Maquette", titre: "Voir les lots de travaux et le chiffrage sur la maquette" };
}

/**
 * Bord gauche du panneau BIM, en px, relatif au conteneur où il est rendu (`.m3d-racine`).
 * `niveaux` : rectangle du sélecteur d'étage (`.m3d-niveaux`), null s'il n'y en a pas (maquette d'un seul niveau) ou
 * s'il est masqué (largeur nulle).
 */
export function gaucheDuPanneauBim(
  niveaux: { readonly left: number; readonly right: number; readonly width: number } | null,
  conteneur: { readonly left: number },
): number {
  if (!niveaux || niveaux.width <= 0) return ECART_PANNEAU_BIM_PX;
  return Math.max(ECART_PANNEAU_BIM_PX, Math.ceil(niveaux.right - conteneur.left) + ECART_PANNEAU_BIM_PX);
}
