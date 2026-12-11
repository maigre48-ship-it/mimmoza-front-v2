// supabase/functions/_shared/billing/grille-2026-12-h.ts
// =============================================================================
// GRILLE-UNIQUE-1 — GRILLE UNIQUE 2026-12-h (VALIDÉE PAR ALBÉ le 11/12/2026 à 9 h 24 — D-PI4-1, D-OG-1 à 6, D-IM-3 —,
// TOUJOURS INACTIVE : activation avec l'ouverture de M07, D-OG-5).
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
//   · packs de 2026-12-d, option A (D-OG-1 à D-OG-3) : Dossier banque 359 € (M17 retiré), Dossier complet — Étude
//     790 €, Dossier complet 2 290 €, Dossier complet + lancement 3 690 € (les trois restent « bientot » jusqu'à Stripe :
//     paiement direct obligatoire au-delà de 500 €, D-OG-4), Dossier projet (M07 + M08 + M09 + M12b) 390 € ; M07 seul
//     reste à 49 € ;
//   · pack Commercialisation : M18 (inclus, 0 €) retiré de sa composition (D-OG-6) pour qu'il puisse s'appliquer ; prix
//     3 390 € inchangé ;
//   · M07 « bientot » → « disponible » (ouverture de MISSION-M07-1), libellé « Maquette 3D et volumétrie » (D-MF-1 de
//     M07-FILTRAGE-1 : M07 seul ne livre ni plans, ni IFC, ni DPGF détaillée), mention « professionnel » de 2026-12-b
//     (false) remplacée par true — décision D-GU-3 (étendue le 11/12 à tous les modules, PARCOURS-INTEGRATION-5B) ;
//   · M15 « bientot » → « disponible » (ouverture de FILM-MISSION-1), prix inchangé (1 490 €) ;
//   · M14 « bientot » → « disponible » (D-IM-3 : grille commune M14 + M15, M14 vendable dans la même mission que M15) ;
//     option `ouvrirM14` ALLUMÉE (OPTIONS_GRILLE_H) ; seul le statut change (149 € HT la vue, palier 5 vues 590 €, unité
//     « vue » : les prix de 2026-12-b, ceux de la grille « images » 2026-12-g). Sur cette branche (sans l'exécutant
//     d'IMAGES-MISSION-1), M14 reste « impossible ici » au devis (mission-carte.ts). La grille « images » 2026-12-g est
//     FIGÉE comme c et f au moment de la fusion (packs PACKS_MISSION_2026_12_B : une ligne) et ne sert plus qu'à relire
//     ses devis déjà émis.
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

/** Modules ouverts par 2026-12-h (M14 seulement si l'option `ouvrirM14` est allumée : c'est le cas, D-IM-3). */
export const MODULES_OUVERTS_H = ['M07', 'M14', 'M15'] as const;

export interface OptionsGrilleH {
  /** Ouvrir M14 (« Perspective photoréaliste ») dans 2026-12-h. ALLUMÉ (D-IM-3, 11/12/2026). */
  readonly ouvrirM14: boolean;
}

/** Options appliquées par 2026-12-h (la changer après publication = changer une grille publiée : interdit). */
export const OPTIONS_GRILLE_H: OptionsGrilleH = { ouvrirM14: true };

/**
 * DÉCISION ALBÉ 11/12 à 9 h 55 (D-GU-3 étendu, PARCOURS-INTEGRATION-5B) : « laisser PARTOUT à valider par un
 * professionnel pour se couvrir ». Modules de 2026-12-b qui ne portaient pas la mention et la reçoivent dans 2026-12-h :
 * tous ceux qui livrent un résultat (calcul, lecture, étude, bilan, rendu ou document chiffré). Ceux qui la portaient déjà
 * (M03, M06, M08 à M12b, M17, M19) la gardent : après 2026-12-h, TOUS les modules de la grille la portent.
 */
export const MENTION_PROFESSIONNEL_AJOUTEE_H: readonly string[] = [
  'M01', 'M02', 'M04', 'M05', 'M07', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M18',
];

/** Applique 2026-12-h aux modules de 2026-12-b (idempotent ; aucun prix, aucune dépendance ne change). */
export function modulesGrilleH(base: readonly ModuleMission[], options: OptionsGrilleH = OPTIONS_GRILLE_H): ModuleMission[] {
  return base.map((m) => {
    // DÉCISION ALBÉ 11/12 (D-GU-3) : la mention « à valider par un professionnel » est mise PARTOUT (M07 avec le libellé
    // « Maquette 3D et volumétrie », comme 2026-12-c ; M14, M15 et les autres modules de MENTION_PROFESSIONNEL_AJOUTEE_H).
    const n = MENTION_PROFESSIONNEL_AJOUTEE_H.includes(m.code) ? { ...m, mentionProfessionnel: true } : m;
    if (m.code === 'M07') return { ...n, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const };
    if (m.code === 'M15') return { ...n, statutOffre: 'disponible' as const };
    if (m.code === 'M14' && options.ouvrirM14) return { ...n, statutOffre: 'disponible' as const };
    return n;
  });
}

/** D-OG-6 : modules retirés du pack Commercialisation (inclus à 0 € : un pack ne s'applique qu'à des lignes payantes). */
export const RETIRES_DE_COMMERCIALISATION_H: readonly string[] = ['M18'];

/**
 * Packs de 2026-12-h : ceux de 2026-12-d option A, calculés sur les modules de 2026-12-h, plus Commercialisation sans M18
 * (D-OG-6, prix et statut inchangés). Idempotent.
 */
export function packsGrilleH(modules: readonly ModuleMission[], base: readonly PackMission[]): PackMission[] {
  return packsGrilleD(modules, base, 'A').map((p) => (p.code === 'commercialisation'
    ? { ...p, modules: p.modules.filter((l) => !RETIRES_DE_COMMERCIALISATION_H.includes(l.code)) }
    : p));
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
