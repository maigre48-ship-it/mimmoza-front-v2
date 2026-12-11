// supabase/functions/_shared/billing/grille-images.ts
// =============================================================================
// IMAGES-MISSION-1 — GRILLE CANDIDATE 2026-12-g : ouverture de M14 « Perspective photoréaliste » (avec M07, dont il
// dépend obligatoirement).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_IMAGES=actif (ÉTEINT par défaut). Éteint, ce fichier n'est lu par AUCUN chemin.
// Base : la grille candidate 2026-12-c-m07 de MISSION-M07-1 (M07 ouvert, prix inchangés), car M14 exige M07 (obligatoire).
// Changements par rapport à 2026-12-c-m07 — et RIEN d'autre (un test le vérifie contre la grille ACTIVE) :
//   · M14 : « bientot » → « disponible ». PRIX : AUCUN changement (149 € HT la vue = 1 490 jetons, palier 5 vues 590 €
//     HT = 5 900 jetons, grille active), unité « vue », libellé, nature, exécutant « worker », dépendances (M07
//     obligatoire) inchangés ;
//   · packs : ceux de la grille active (le catalogue des packs n'est PAS touché : OFFRE-GRILLE-1 y travaille).
// Version « 2026-12-g » : format imposé par la base (^[0-9]{4}-[0-9]{2}-[a-z]$) ; « d » est pris par OFFRE-GRILLE-1,
// « f » par le film (FILM-MISSION-1), « e » laissé libre comme l'a laissé FILM-MISSION-1. Bloc SQL écrit dans AUCUNE
// migration (le devis est calculé côté serveur depuis le code, comme 2026-12-c-m07 et 2026-12-f).
// =============================================================================

// GRILLE-UNIQUE-1 § 7 (raccord PARCOURS-INTEGRATION-5) : 2026-12-g FIGÉE sur les packs de 2026-12-b, comme 2026-12-c-m07 et 2026-12-f.
import { ACTES_2026_12_B, PACKS_MISSION_2026_12_B, empreinteCatalogue, type GrilleMission, type ModuleMission } from './catalogue.ts';
import { modulesGrilleM07 } from './grille-m07.ts';

export const VERSION_GRILLE_IMAGES = '2026-12-g';
export const CODE_M14 = 'M14' as const;

/** Applique l'ouverture de M14 (et celle de M07) à une liste de modules ; prix, paliers, unité, dépendances inchangés. */
export function modulesGrilleImages(base: readonly ModuleMission[] = modulesGrilleM07()): ModuleMission[] {
  return base.map((m) => (m.code === CODE_M14 ? { ...m, statutOffre: 'disponible' as const } : m));
}

let memo: GrilleMission | null = null;
export function grilleImages(): GrilleMission {
  // PARCOURS-INTEGRATION-7 : actes de 2026-12-b, sans abonnements ni paramètres (TARIFS-ADMIN) : contenu et empreinte figés.
  memo ??= { version: VERSION_GRILLE_IMAGES, modules: modulesGrilleImages(), packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] };
  return memo;
}

let empreinteMemo: string | null = null;
export function empreinteGrilleImages(): string {
  empreinteMemo ??= empreinteCatalogue(grilleImages());
  return empreinteMemo;
}

/** Grille désignée par une version et une empreinte (validation) : 2026-12-g seulement si l'appelant l'autorise. */
export function grilleImagesDeVersion(version: unknown, empreinte: unknown, images: boolean): GrilleMission | null {
  return images && version === VERSION_GRILLE_IMAGES && empreinte === empreinteGrilleImages() ? grilleImages() : null;
}
