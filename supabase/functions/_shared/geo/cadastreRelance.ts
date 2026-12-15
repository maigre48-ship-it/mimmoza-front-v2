// supabase/functions/_shared/geo/cadastreRelance.ts
// =============================================================
// ESSAIS-REELS-1 (13/12/2026) — relance du cadastre (API Carto IGN) après une panne passagère.
//
// Constat (essai réel du 13/12, Paris 11e 75111000BL0012) : la synthèse d'urbanisme n'a pas calculé l'enveloppe, la
// surface cadastrale n'ayant pas été obtenue, et les servitudes sont restées « non vérifiées : le service cadastre n'a pas
// répondu ». Aucune des deux lectures du cadastre n'était relancée : une seule tentative par numéro (7 s / 8 s), puis
// l'échec. La lecture du CONTOUR (surface) n'avait pas non plus le second essai « commune + arrondissement » que la lecture
// du CENTROÏDE fait déjà pour Paris, Lyon et Marseille (CHAT-FIABILITE-2).
//
// Ce module (PUR, aucun réseau : l'attente est injectable) donne l'interrupteur et une relance générique. Interrupteur
// COPILOT_CADASTRE_RELANCE=actif (ÉTEINT par défaut : une seule tentative, comportement d'avant).
// Allumé : après une PANNE (HTTP 429 / 5xx, délai dépassé, réseau), UNE relance après ATTENTE_RELANCE_CADASTRE_MS ;
// une réponse négative (parcelle inexistante, 4xx) n'est jamais relancée.
// =============================================================

import { valeurInterrupteur } from "../config/interrupteurs.ts";
export const INTERRUPTEUR_CADASTRE_RELANCE = 'COPILOT_CADASTRE_RELANCE';
/** Attente avant la relance (le service répond d'ordinaire en moins d'une seconde quand il n'est pas en panne). */
export const ATTENTE_RELANCE_CADASTRE_MS = 1500;
/** Nombre de relances après une panne (2 essais au total). */
export const RELANCES_CADASTRE = 1;

const lecteurEnv = (k: string): string | undefined => {
  try { return typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined; } catch { return undefined; }
};

export function cadastreRelanceActif(lire: (k: string) => string | undefined = lecteurEnv): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_CADASTRE_RELANCE) === 'actif';
}

export const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Exécute `essai`, puis le relance (au plus `relances` fois, après `attenteMs`) tant que `enPanne(résultat)` est vrai.
 * Rend le dernier résultat. N'attrape pas les exceptions (l'essai doit les traduire en résultat).
 */
export async function avecRelance<T>(
  essai: () => Promise<T>,
  enPanne: (r: T) => boolean,
  o: { relances?: number; attenteMs?: number; attendre?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const relances = Math.max(0, Math.min(3, o.relances ?? RELANCES_CADASTRE));
  const attendre = o.attendre ?? dormir;
  let r = await essai();
  for (let i = 0; i < relances && enPanne(r); i++) {
    await attendre(o.attenteMs ?? ATTENTE_RELANCE_CADASTRE_MS);
    r = await essai();
  }
  return r;
}

/**
 * Paris / Lyon / Marseille : l'IDU porte le code d'ARRONDISSEMENT (75111…). Même repli que parcelCentroidDetaille
 * (copilot-chat/index.ts, CHAT-FIABILITE-2) : code de la commune + code_arr. null hors de ces trois villes. Pure.
 */
export function communeEtArrondissement(codeInsee: string): { commune: string; code_arr: string } | null {
  if (!/^(751\d\d|6938\d|132\d\d)$/.test(codeInsee)) return null;
  return { commune: codeInsee.startsWith('751') ? '75056' : codeInsee.startsWith('6938') ? '69123' : '13055', code_arr: codeInsee.slice(2) };
}
