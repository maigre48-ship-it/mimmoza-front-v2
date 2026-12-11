// src/lib/maquette3d/gestesTactiles.ts — VISITE-MOBILE-1 (11/12/2026)
// Gestes au doigt sur la maquette 3D : reconnaissance du double-tap (recadrer la vue), sans dépendance au DOM.

/** Un tap : instant (ms) et position écran (px). */
export interface Tape {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

/** Délai maximal entre deux taps (ms) et écart maximal (px) pour un double-tap. */
export const DELAI_DOUBLE_TAPE_MS = 320;
export const ECART_DOUBLE_TAPE_PX = 32;
/** Un tap est un appui relâché sans glisser (px) : au-delà, c'est une rotation ou un pincement. */
export const GLISSE_MAX_TAPE_PX = 10;

/** Appui puis relâche à moins de GLISSE_MAX_TAPE_PX : un tap (et pas le début d'une rotation). */
export function estTape(appui: Tape, relache: Tape, dureeMaxMs = 350): boolean {
  return relache.t - appui.t <= dureeMaxMs && Math.hypot(relache.x - appui.x, relache.y - appui.y) <= GLISSE_MAX_TAPE_PX;
}

/** Deux taps rapprochés dans le temps et sur l'écran : un double-tap. */
export function estDoubleTape(precedent: Tape | null, actuel: Tape, delaiMs = DELAI_DOUBLE_TAPE_MS, ecartPx = ECART_DOUBLE_TAPE_PX): boolean {
  if (!precedent) return false;
  const dt = actuel.t - precedent.t;
  return dt > 0 && dt <= delaiMs && Math.hypot(actuel.x - precedent.x, actuel.y - precedent.y) <= ecartPx;
}
