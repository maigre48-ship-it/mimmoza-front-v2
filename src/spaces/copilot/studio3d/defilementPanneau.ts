// src/spaces/copilot/studio3d/defilementPanneau.ts
// =============================================================================
// UX-IMAGES-1 (03/12/2026) — défaut n° 7 : le panneau de droite remontait tout seul en haut pendant le suivi d'un rendu.
// Cause : FilmVisitePanel (commande d'étape, `jeton`) et StyleFiche de FicheProjet3D (section habillage, `jeton`) font
// `scrollIntoView` dans un effet qui se rejoue quand le composant est REMONTÉ (rendu prêt / fiche relue pendant le suivi) :
// leur mémoire du dernier jeton traité repart de zéro, et le même vieux jeton refait défiler.
// Règle : on ne fait défiler qu'à la suite d'une demande FRAÎCHE (émise à l'instant par un clic), jamais au remontage.
// Module PUR (testé par node --test : defilementPanneau.test.ts).
// =============================================================================

/** Délai (ms) au-delà duquel une demande de défilement est considérée comme ancienne (remontage, relecture). */
export const DELAI_DEMANDE_FRAICHE_MS = 2000;

/**
 * Faut-il faire défiler vers la section ? Oui seulement pour un jeton nouveau (> 0, différent du dernier traité) ET émis
 * il y a moins de `delai` ms. Sans date d'émission (appelant non migré) : seul le jeton compte (comportement d'avant).
 */
export function demandeDeDefilementFraiche(p: { jeton: number; dejaTraite: number; emiseLe?: number | null; maintenant: number; delai?: number }): boolean {
  if (!(p.jeton > 0) || p.jeton === p.dejaTraite) return false;
  if (p.emiseLe === undefined || p.emiseLe === null) return true;
  return p.maintenant - p.emiseLe >= 0 && p.maintenant - p.emiseLe <= (p.delai ?? DELAI_DEMANDE_FRAICHE_MS);
}

/**
 * UX-IMAGES-1 (défaut n° 4) — type de rendu à LANCER pour une commande d'étape venue du chat, ou null. Jamais sans
 * demande fraîche (un remontage ne relance rien) ; jamais un film quand il se commande par la carte de scénario du chat.
 */
export function commandeLanceType<T extends string>(c: { lancer?: boolean; feuille: T | null; emiseLe?: number } | null | undefined, fraiche: boolean, filmParScenario: boolean): T | null {
  if (!c?.lancer || !fraiche || c.emiseLe === undefined || !c.feuille) return null;
  if (c.feuille === 'film' && filmParScenario) return null;
  return c.feuille;
}
