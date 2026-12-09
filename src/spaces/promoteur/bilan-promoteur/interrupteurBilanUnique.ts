// src/spaces/promoteur/bilan-promoteur/interrupteurBilanUnique.ts
// =============================================================================
// BILAN-BASCULE-1 — interrupteur de la bascule des écrans de bilan sur le moteur
// unique (`supabase/functions/_shared/finance/bilan`).
//
//   VITE_BILAN_MOTEUR_UNIQUE non posé (ou toute autre valeur) → « eteint » :
//       les pages et le rapport Excel calculent EXACTEMENT comme avant ;
//   VITE_BILAN_MOTEUR_UNIQUE=parallele → les deux moteurs calculent, l'affichage
//       reste celui de l'ancien moteur, un encadré discret montre l'écart poste par poste ;
//   VITE_BILAN_MOTEUR_UNIQUE=unique → l'affichage bascule sur le moteur unique.
//
// Module pur : aucune lecture réseau ni navigateur. Hors Vite (Node, Deno),
// `import.meta.env` n'existe pas : l'interrupteur vaut alors « eteint ».
// =============================================================================

export type ModeBilanMoteurUnique = 'eteint' | 'parallele' | 'unique';

/** Normalise une valeur brute de l'interrupteur (casse et espaces ignorés). Tout le reste : « eteint ». */
export function lireModeBilanMoteurUnique(valeur: unknown): ModeBilanMoteurUnique {
  if (typeof valeur !== 'string') return 'eteint';
  const v = valeur.trim().toLowerCase();
  if (v === 'parallele' || v === 'parallèle') return 'parallele';
  if (v === 'unique') return 'unique';
  return 'eteint';
}

/** Mode courant, lu dans les variables Vite (`VITE_BILAN_MOTEUR_UNIQUE`). */
export function modeBilanMoteurUnique(): ModeBilanMoteurUnique {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    return lireModeBilanMoteurUnique(env?.VITE_BILAN_MOTEUR_UNIQUE);
  } catch {
    return 'eteint';
  }
}
