// src/lib/maquette3d-bim/lotsCouleurs.ts — MAQUETTE-BIM-1 (11/12/2026)
// =============================================================================
// Couleur de chaque lot de DPGF dans la vue « BIM » de la maquette 3D (module PUR).
// Les codes et libellés des lots viennent du contrat commun (src/lib/bim/contratChiffrage.ts, LOTS) : rien n'est
// redéfini ici, seule la teinte d'affichage est propre à la vue.
// =============================================================================

import { LOTS, type CodeLot } from "../bim/contratChiffrage.ts";

/** Teinte (#rrggbb) de chaque lot : voisins de DPGF bien distincts (gros œuvre, façades, menuiseries…). */
export const COULEURS_LOTS: Readonly<Record<CodeLot, string>> = {
  "00": "#94a3b8",
  "01": "#8b5e34",
  "02": "#5b4b8a",
  "03": "#e76f51",
  "04": "#b02e2e",
  "05": "#264653",
  "06": "#f4a261",
  "07": "#2a9d8f",
  "08": "#3d5a80",
  "09": "#e9c46a",
  "10": "#9c6644",
  "11": "#48cae4",
  "12": "#80b918",
  "13": "#f28482",
  "14": "#0077b6",
  "15": "#ef476f",
  "16": "#ffd60a",
  "17": "#6c757d",
  "18": "#2d6a4f",
};

/** Objets hors marché de travaux (mobilier, voiture) : gris neutre. */
export const COULEUR_HORS_DPGF = "#cfcdd6";
/** Objets d'un autre lot que celui mis en évidence. */
export const COULEUR_ATTENUEE = "#ecebf0";

const LIBELLES: ReadonlyMap<string, string> = new Map(LOTS.map((l) => [l.code, l.libelle]));

export function libelleLot(code: CodeLot): string {
  return LIBELLES.get(code) ?? `Lot ${code}`;
}

export function estCodeLot(v: unknown): v is CodeLot {
  return typeof v === "string" && LIBELLES.has(v);
}

/** Couleur « 0xrrggbb » (nombre) pour three.js. */
export function couleurNombre(hex: string): number {
  return Number.parseInt(hex.replace(/^#/, ""), 16);
}
