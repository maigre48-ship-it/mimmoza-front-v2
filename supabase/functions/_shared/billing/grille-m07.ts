// supabase/functions/_shared/billing/grille-m07.ts
// =============================================================================
// MISSION-M07-1 — GRILLE CANDIDATE 2026-12-c-m07 : ouverture de M07 « Conception 3D, plans, IFC et DPGF par le moteur ».
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_MISSION_M07=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » l'allume). Éteint, ce
// fichier n'est lu par AUCUN chemin : catalogue, devis, configurateur et goldens sont ceux de la grille active.
//
// Changements par rapport à la grille ACTIVE (catalogue.ts, VERSION_GRILLE) — et RIEN d'autre (un test le vérifie) :
//   · M07 : « bientot » → « disponible » ; libellé → « Conception 3D, plans, IFC et DPGF par le moteur » (le travail
//     `dossier-projet` du service moteur produit d'un seul tenant maquette, plans, IFC et DPGF, puis le second bilan) ;
//     mention « à valider par un professionnel » obligatoire (plans, DPGF) ;
//   · PRIX : AUCUN changement. M07 garde le prix de la grille active (49 € HT = 490 jetons, prix validé par Albé le
//     01/12/2026, MISSION-A-LA-CARTE § 4.2). Aucun autre prix, aucune dépendance, aucun pack ne change.
//   · Dépendances inchangées : M06 Programme et M03 Urbanisme obligatoires (M01 par transitivité).
//   · M08, M09, M12a, M12b restent « bientot » ; les packs restent ceux de la grille active.
// Procédure MC-0 : une grille publiée ne se modifie pas ; nouvelle grille = nouvelle version. Le bloc SQL de cette
// version (`catalogueEnSql(grilleM07())`) n'est écrit dans AUCUNE migration : rien n'est lu en base par le devis (calcul
// côté serveur, catalogue.ts) ; à ajouter à une migration seulement si Albé décide de rendre 2026-12-c-m07 ACTIVE.
//
// GRILLE-UNIQUE-1 : 2026-12-c-m07 est FIGÉE. Elle est construite sur la grille 2026-12-b écrite en dur
// (MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B) et non plus sur la grille active : son contenu et son empreinte
// (08e6c3cc, dc82fd67 depuis le renommage) restent identiques quelle que soit la grille active (2026-12-h comprise ; testé). Elle ne sert plus qu'à
// RELIRE les devis déjà émis en 2026-12-c-m07 ; quand 2026-12-h est active, un nouveau devis est fait dans 2026-12-h.
// =============================================================================

import { ACTES_2026_12_B, MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, empreinteCatalogue, grilleActive, type GrilleMission, type ModuleMission } from './catalogue.ts';

export const INTERRUPTEUR_MISSION_M07 = 'COPILOT_MISSION_M07';
/** Seule la valeur exacte « actif » allume l'ouverture de M07. */
export const missionM07Active = (lire: (k: string) => string | undefined): boolean => lire(INTERRUPTEUR_MISSION_M07) === 'actif';

export const VERSION_GRILLE_M07 = '2026-12-c-m07';
export const CODE_M07 = 'M07' as const;
export const LIBELLE_M07_MOTEUR = 'Conception 3D, plans, IFC et DPGF par le moteur';

/** Applique l'ouverture de M07 à une liste de modules (idempotent ; prix, nature, exécutant, dépendances inchangés). */
export function modulesGrilleM07(base: readonly ModuleMission[] = MODULES_MISSION_2026_12_B): ModuleMission[] {
  return base.map((m) => (m.code === CODE_M07
    ? { ...m, libelle: LIBELLE_M07_MOTEUR, statutOffre: 'disponible' as const, mentionProfessionnel: true }
    : m));
}

let memo: GrilleMission | null = null;
/** La grille candidate complète (version 2026-12-c-m07, modules et packs de 2026-12-b FIGÉE : GRILLE-UNIQUE-1). */
export function grilleM07(): GrilleMission {
  // PARCOURS-INTEGRATION-7 : actes de 2026-12-b, sans abonnements ni paramètres (TARIFS-ADMIN) : contenu et empreinte figés.
  memo ??= { version: VERSION_GRILLE_M07, modules: modulesGrilleM07(), packs: PACKS_MISSION_2026_12_B, actes: ACTES_2026_12_B, abonnements: [], parametres: [] };
  return memo;
}

/** Empreinte de la grille 2026-12-c-m07 (calculée une fois). */
let empreinteMemo: string | null = null;
export function empreinteGrilleM07(): string {
  empreinteMemo ??= empreinteCatalogue(grilleM07());
  return empreinteMemo;
}

/**
 * Grille désignée par une version et une empreinte (bloc du configurateur, validation). 2026-12-c-m07 n'est rendue que si
 * l'appelant l'autorise (`m07` : interrupteur côté serveur ; le navigateur la lit dans le bloc envoyé par le serveur).
 * Toute autre combinaison → la grille active (le serveur refuse alors une validation d'une autre version).
 */
export function grilleDeVersion(version: unknown, empreinte: unknown, m07: boolean): GrilleMission {
  return m07 && version === VERSION_GRILLE_M07 && empreinte === empreinteGrilleM07() ? grilleM07() : grilleActive();
}
