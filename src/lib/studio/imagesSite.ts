// src/lib/studio/imagesSite.ts
// =============================================================================
// IMAGES-MISSION-1 (11/12/2026) — INTERRUPTEUR DU SITE pour les images de la mission (M14) dans le rapport de mission.
//
//   · MISSION_IMAGES_SITE_ACTIF : section « Images du projet » du rapport de mission (RapportMission.tsx) : vues livrées en
//     définition finale (URL signées 1 h), attente (jusqu'à 7 jours), vues non livrées remboursées avec leur raison.
// ÉTEINT (false) : le site se comporte exactement comme avant (aucune lecture, aucun affichage de plus).
// Allumage d'ESSAI en développement LOCAL seulement (même règle que filmSite.ts) : serveur de développement de Vite
// (`DEV === true`, `PROD !== true`, donc jamais dans un `vite build`) ET la valeur exacte « 1 » de
// `VITE_IMAGES_SITE_ESSAI_LOCAL` dans `.env.development.local`. La constante seule décide pour la production.
// Pur : aucun réseau, aucune horloge.
// =============================================================================

export const MISSION_IMAGES_SITE_ACTIF = false;

export interface EnvEssaiImages {
  readonly DEV?: unknown;
  readonly PROD?: unknown;
  readonly VITE_IMAGES_SITE_ESSAI_LOCAL?: unknown;
}

function envVite(): EnvEssaiImages | undefined {
  try {
    return (import.meta as unknown as { env?: EnvEssaiImages }).env;
  } catch {
    return undefined;
  }
}

/** Essai local en développement (jamais en production). */
export function essaiLocalImagesActif(env: EnvEssaiImages | undefined = envVite()): boolean {
  return !!env && env.DEV === true && env.PROD !== true && env.VITE_IMAGES_SITE_ESSAI_LOCAL === '1';
}

/** Images de la mission dans le rapport actives : constante du code (production) OU essai local en développement. */
export function missionImagesSiteActif(env: EnvEssaiImages | undefined = envVite()): boolean {
  return MISSION_IMAGES_SITE_ACTIF || essaiLocalImagesActif(env);
}
