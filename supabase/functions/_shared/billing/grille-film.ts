// supabase/functions/_shared/billing/grille-film.ts
// =============================================================================
// FILM-MISSION-1 — GRILLE CANDIDATE 2026-12-f : ouverture de M15 « Film 60 s » (avec M07, dont il dépend).
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_FILM=actif (ÉTEINT par défaut). Éteint, ce fichier n'est lu par AUCUN chemin.
// Base : la grille candidate 2026-12-c-m07 de MISSION-M07-1 (M07 ouvert, prix inchangés), car M15 exige M07 (obligatoire).
// Changements par rapport à 2026-12-c-m07 — et RIEN d'autre (un test le vérifie contre la grille ACTIVE) :
//   · M15 : « bientot » → « disponible ». PRIX : AUCUN changement (1 490 € HT = 14 900 jetons, grille active),
//     libellé, nature, exécutant « worker », dépendances (M07 obligatoire, M14 conseillé) inchangés ;
//   · packs : ceux de la grille active (le catalogue des packs n'est PAS touché : OFFRE-GRILLE-1 y travaille).
// Version « 2026-12-f » : format imposé par la base (^[0-9]{4}-[0-9]{2}-[a-z]$) ; 2026-12-d est pris par OFFRE-GRILLE-1,
// « e » laissé libre. Bloc SQL écrit dans AUCUNE migration (le devis est calculé côté serveur depuis le code).
//
// GRILLE-UNIQUE-1 : 2026-12-f est FIGÉE (base 2026-12-c-m07 figée, packs de 2026-12-b écrits en dur) : contenu et empreinte
// (0dbc9c63) identiques quelle que soit la grille active (testé). Elle ne sert plus qu'à RELIRE les devis déjà émis.
// =============================================================================

import { ACTES_2026_12_B, PACKS_MISSION_2026_12_B, empreinteCatalogue, type GrilleMission, type ModuleMission } from './catalogue.ts';
import { modulesGrilleM07 } from './grille-m07.ts';

export const VERSION_GRILLE_FILM = '2026-12-f';
export const CODE_M15 = 'M15' as const;

/** Applique l'ouverture de M15 (et celle de M07) à une liste de modules ; prix, nature, exécutant, dépendances inchangés. */
export function modulesGrilleFilm(base: readonly ModuleMission[] = modulesGrilleM07()): ModuleMission[] {
  return base.map((m) => (m.code === CODE_M15 ? { ...m, statutOffre: 'disponible' as const } : m));
}

let memo: GrilleMission | null = null;
export function grilleFilm(): GrilleMission {
  // PARCOURS-INTEGRATION-7 : actes de 2026-12-b, sans abonnements ni paramètres (TARIFS-ADMIN) : contenu et empreinte figés.
  memo ??= { version: VERSION_GRILLE_FILM, modules: modulesGrilleFilm(), packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] };
  return memo;
}

let empreinteMemo: string | null = null;
export function empreinteGrilleFilm(): string {
  empreinteMemo ??= empreinteCatalogue(grilleFilm());
  return empreinteMemo;
}

/** Grille désignée par une version et une empreinte (validation) : 2026-12-f seulement si l'appelant l'autorise. */
export function grilleFilmDeVersion(version: unknown, empreinte: unknown, film: boolean): GrilleMission | null {
  return film && version === VERSION_GRILLE_FILM && empreinte === empreinteGrilleFilm() ? grilleFilm() : null;
}

