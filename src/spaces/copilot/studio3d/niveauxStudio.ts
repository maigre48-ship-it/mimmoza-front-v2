// src/spaces/copilot/studio3d/niveauxStudio.ts
// =============================================================================
// Hauteurs des niveaux du Studio (rez, étages, attique) — déplacées telles quelles de briefCreatif.ts (allègement de
// copilot-chat, piste 1, 14/12) : c'est la seule partie de briefCreatif.ts que le serveur atteint (par
// ficheDimensions.ts). briefCreatif.ts les réexporte : rien ne change pour le site. Module PUR, aucun import.
// =============================================================================

// ── Dimensions du Studio (mimmozia-studio/src/core/architecture) ──────────────
/** defaults.ts DEFAULT_LEVELS / DEFAULT_FACADE ; BalconyGenerator.ts BALCONY_DEFAULTS. */
export const STUDIO = {
  hauteurRdc: 3.3, hauteurEtage: 2.8, hauteurAttique: 2.7, dalle: 0.22, retraitAttique: 2,
  trame: 3.2, margeExtremite: 0.9,
  balcon: { profondeur: 1.4, epaisseur: 0.18, gardeCorps: 1.05, retraitFilant: 0.3 },
  allegeMurRideau: 0.9,
} as const;

/** Niveaux d'un corps : rez + étages (+ attique), cote de plancher et hauteur libre. */
export function niveauxCorps(n: number, attique: boolean): { role: 'rdc' | 'etage' | 'attique'; cote: number; hauteur: number }[] {
  const out: { role: 'rdc' | 'etage' | 'attique'; cote: number; hauteur: number }[] = [{ role: 'rdc', cote: 0, hauteur: STUDIO.hauteurRdc }];
  let z = STUDIO.hauteurRdc;
  for (let i = 1; i < n; i++) { z += STUDIO.dalle; out.push({ role: 'etage', cote: z, hauteur: STUDIO.hauteurEtage }); z += STUDIO.hauteurEtage; }
  if (attique) { z += STUDIO.dalle; out.push({ role: 'attique', cote: z, hauteur: STUDIO.hauteurAttique }); }
  return out;
}

/** Hauteur totale (R+2 = 9,34 m ; + attique = 12,26 m, valeurs mesurées sur le Studio au lot E1-rendu). */
export function hauteurCorps(n: number, attique: boolean): number {
  const nv = niveauxCorps(n, attique);
  const d = nv[nv.length - 1];
  return Math.round((d.cote + d.hauteur) * 100) / 100;
}
