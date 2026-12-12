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
/**
 * IMAGES-FILM-1 (12/12/2026) — deux compléments, ÉTEINTS par défaut (même allumage d'essai local, `VITE_IMAGES_SITE_ESSAI_LOCAL=1`) :
 *   · IMAGES_BILAN_SITE_ACTIF : rapprochement « vues commandées / livrées / non livrées — jetons débités sur le forfait »
 *     dans la section « Images du projet » du rapport de mission (imagesMissionLogique.ts, `bilanImagesMission`) ;
 *   · REPRISE_COMMANDE_IMAGE_SITE_ACTIF : une commande d'images EN COURS (jetons réservés) est retrouvée sur le COMPTE
 *     (table `rendu_commandes`, lecture du propriétaire) quand le navigateur n'en a plus la mémoire (autre appareil,
 *     stockage vidé) : la carte « Version 4K » la reprend au lieu de proposer un nouveau devis (commandeImageReprise.ts).
 * Aucun prix, aucune réservation, aucun débit n'est touché : lecture et affichage seulement.
 */
export const IMAGES_BILAN_SITE_ACTIF = false;
export const REPRISE_COMMANDE_IMAGE_SITE_ACTIF = false;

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

/** Bilan commande / règlement / livraison du rapport de mission : constante du code OU essai local en développement. */
export function imagesBilanSiteActif(env: EnvEssaiImages | undefined = envVite()): boolean {
  return IMAGES_BILAN_SITE_ACTIF || essaiLocalImagesActif(env);
}

/** Reprise d'une commande d'images en cours retrouvée sur le compte : constante du code OU essai local en développement. */
export function repriseCommandeImageSiteActif(env: EnvEssaiImages | undefined = envVite()): boolean {
  return REPRISE_COMMANDE_IMAGE_SITE_ACTIF || essaiLocalImagesActif(env);
}
