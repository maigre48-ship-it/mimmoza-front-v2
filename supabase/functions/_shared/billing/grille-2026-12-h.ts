// supabase/functions/_shared/billing/grille-2026-12-h.ts
// =============================================================================
// GRILLE-UNIQUE-1 — GRILLE UNIQUE 2026-12-h (PROPOSÉE, INACTIVE, À VALIDER PAR ALBÉ : décision D-PI4-1).
// -----------------------------------------------------------------------------
// Nom : D-PI4-1 proposait « 2026-12-g », mais IMAGES-MISSION-1 (branche images-mission-1, non fusionnée) a déjà publié
// sous ce nom SA grille candidate (grille-images.ts : 2026-12-c + M14 « disponible », empreinte b64a6d32). Deux contenus
// sous un même numéro sont interdits (procédure MC-0) : la grille unique s'appelle donc « 2026-12-h ».
// INACTIVE : catalogue.ts porte `GRILLE_2026_12_H_ACTIVE = false`. Tant que cette constante vaut false, la grille active
// reste 2026-12-b À L'IDENTIQUE (mêmes objets, empreinte 99a1fa79 : un test le vérifie) et rien de ce fichier n'est lu par
// le devis, le configurateur ou la base.
// Activer = passer cette constante à true dans catalogue.ts (UNE ligne) ET appliquer la migration
// supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h.sql (procédure : GRILLE-UNIQUE-1-journal.md).
//
// Contenu (et RIEN d'autre : un test le vérifie), tout construit sur la grille 2026-12-b FIGÉE (jamais sur la grille
// active, pour que 2026-12-h soit la même avant et après son activation) :
//   · packs de 2026-12-d, option A (OFFRE-GRILLE-1, D-OG-3) : Dossier banque 359 € (M17 retiré), Dossier complet —
//     Étude 790 €, Dossier complet 2 290 €, Dossier complet + lancement 3 690 €, Dossier projet (M07 + M08 + M09 +
//     M12b) 390 € ; M07 seul reste à 49 € ;
//   · M07 « bientot » → « disponible » (ouverture de MISSION-M07-1), libellé « Maquette 3D et volumétrie » (D-MF-1 de
//     M07-FILTRAGE-1 : M07 seul ne livre ni plans, ni IFC, ni DPGF détaillée), mention « professionnel » de 2026-12-b
//     (false) gardée — décision D-GU-3 du journal ;
//   · M15 « bientot » → « disponible » (ouverture de FILM-MISSION-1), prix inchangé (1 490 €) ;
//   · M14 : option `ouvrirM14`, DÉSACTIVÉE (OPTIONS_GRILLE_H) ; allumée, seul le statut change (149 € HT la vue, palier
//     5 vues 590 €, unité « vue » : les prix de 2026-12-b, ceux de la grille « images » 2026-12-g). Raccord
//     IMAGES-MISSION-1 (D-IM-3) : à décider AVANT la publication de 2026-12-h ; après, ouvrir M14 = une grille suivante
//     complète (2026-12-i), jamais une retouche de 2026-12-h. La grille « images » 2026-12-g est alors FIGÉE comme c et f
//     (packs PACKS_MISSION_2026_12_B au lieu de PACKS_MISSION : une ligne, au moment de la fusion) et ne sert plus qu'à
//     relire ses devis déjà émis.
// AUCUN prix de module ne change ; aucun pack de jetons, aucun acte ne change.
//
// Ce fichier n'importe QUE des types de catalogue.ts (et les fonctions pures de grille-2026-12-d.ts, qui n'importe lui
// aussi que des types) : catalogue.ts peut l'importer sans dépendance circulaire à l'exécution.
// =============================================================================

import type { GrilleMission, ModuleMission, PackMission } from './catalogue.ts';
import { packsGrilleD } from './grille-2026-12-d.ts';

export const VERSION_GRILLE_H = '2026-12-h' as const;

/** D-MF-1 : libellé de M07 dans 2026-12-h (celui de 2026-12-b, et non « Conception 3D, plans, IFC et DPGF par le moteur »). */
export const LIBELLE_M07_H = 'Maquette 3D et volumétrie';

/** Modules ouverts par 2026-12-h (M14 seulement si l'option `ouvrirM14` est allumée). */
export const MODULES_OUVERTS_H = ['M07', 'M15'] as const;

export interface OptionsGrilleH {
  /** Raccord IMAGES-MISSION-1 : ouvrir M14 (« Perspective photoréaliste ») dans 2026-12-h. DÉSACTIVÉ. */
  readonly ouvrirM14: boolean;
}

/** Options appliquées par 2026-12-h. À décider AVANT la publication (la changer après = changer une grille publiée). */
export const OPTIONS_GRILLE_H: OptionsGrilleH = { ouvrirM14: false };

/** Applique 2026-12-h aux modules de 2026-12-b (idempotent ; aucun prix, aucune dépendance ne change). */
export function modulesGrilleH(base: readonly ModuleMission[], options: OptionsGrilleH = OPTIONS_GRILLE_H): ModuleMission[] {
  return base.map((m) => {
    if (m.code === 'M07') return { ...m, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const };
    if (m.code === 'M15') return { ...m, statutOffre: 'disponible' as const };
    if (m.code === 'M14' && options.ouvrirM14) return { ...m, statutOffre: 'disponible' as const };
    return m;
  });
}

/** Packs de 2026-12-h : ceux de 2026-12-d option A, calculés sur les modules de 2026-12-h. Idempotent. */
export function packsGrilleH(modules: readonly ModuleMission[], base: readonly PackMission[]): PackMission[] {
  return packsGrilleD(modules, base, 'A');
}

/** La grille 2026-12-h complète, depuis les modules et packs de 2026-12-b (passés par catalogue.ts : `grilleH()`). */
export function construireGrilleH(
  modulesB: readonly ModuleMission[],
  packsB: readonly PackMission[],
  options: OptionsGrilleH = OPTIONS_GRILLE_H,
): GrilleMission {
  const modules = modulesGrilleH(modulesB, options);
  return { version: VERSION_GRILLE_H, modules, packs: packsGrilleH(modules, packsB) };
}
