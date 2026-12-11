// supabase/functions/_shared/billing/grille-2026-12-h.ts
// =============================================================================
// GRILLE-UNIQUE-1 — GRILLE UNIQUE 2026-12-h (VALIDÉE PAR ALBÉ le 11/12/2026 à 9 h 24 — D-PI4-1, D-OG-1 à 6, D-IM-3 —,
// TOUJOURS INACTIVE : activation avec l'ouverture de M07, D-OG-5).
// -----------------------------------------------------------------------------
// Nom : D-PI4-1 proposait « 2026-12-g », mais IMAGES-MISSION-1 (branche images-mission-1, non fusionnée) a déjà publié
// sous ce nom SA grille candidate (grille-images.ts : 2026-12-c-m07 + M14 « disponible », empreinte b64a6d32). Deux contenus
// sous un même numéro sont interdits (procédure MC-0) : la grille unique s'appelle donc « 2026-12-h ».
// INACTIVE : catalogue.ts porte `GRILLE_2026_12_H_ACTIVE = false`. Tant que cette constante vaut false, la grille active
// reste la grille de PRODUCTION 2026-12-c À L'IDENTIQUE (mêmes objets que main, empreinte a52c885a : un test le vérifie)
// et rien de ce fichier n'est lu par le devis, le configurateur ou la base.
// Activer = passer cette constante à true dans catalogue.ts (UNE ligne) ET appliquer la migration
// supabase/migrations_a_decider/20261211160000_grille_unique_2026_12_h.sql dans le même déploiement (procédure :
// PARCOURS-INTEGRATION-7-journal.md § 4 ; Administration › Tarifs ne peut pas le faire : changement de structure).
//
// PARCOURS-INTEGRATION-7 : 2026-12-h est REFONDÉE sur la grille de production 2026-12-c FIGÉE (copies du code dans
// catalogue.ts : modules, packs, actes, abonnements, paramètres) et non plus sur 2026-12-b. Mêmes prix de modules et
// d'actes que la production (film 149 €, film_sup 99 €, pack_lancement 2 049 €) ; empreinte a9921d1e → 50943552 (actes de
// production, abonnements et paramètres ajoutés ; contenu « mission » identique).
//
// Contenu (et RIEN d'autre : un test le vérifie), tout construit sur la grille de production 2026-12-c FIGÉE (jamais sur
// le catalogue en mémoire, pour que 2026-12-h soit la même avant et après son activation et quels que soient les prix
// publiés depuis l'administration) :
//   · packs de 2026-12-d, option A (D-OG-1 à D-OG-3) : Dossier banque 359 € (M17 retiré), Dossier complet — Étude
//     790 €, Dossier complet 1 249 €, Dossier complet + lancement 2 399 € (film à 149 € : PRIX_PACKS_FILM_149_H, P2 et P3
//     À VALIDER PAR ALBÉ ; les trois restent « bientot » jusqu'à Stripe :
//     paiement direct obligatoire au-delà de 500 €, D-OG-4), Dossier projet (M07 + M08 + M09 + M12b) 390 € ; M07 seul
//     reste à 49 € ;
//   · pack Commercialisation : M18 (inclus, 0 €) retiré de sa composition (D-OG-6) pour qu'il puisse s'appliquer ; prix
//     2 129 € (prix de production) ;
//   · M07 « bientot » → « disponible » (ouverture de MISSION-M07-1), libellé « Maquette 3D et volumétrie » (D-MF-1 de
//     M07-FILTRAGE-1 : M07 seul ne livre ni plans, ni IFC, ni DPGF détaillée), mention « professionnel » de 2026-12-b
//     (false) remplacée par true — décision D-GU-3 (étendue le 11/12 à tous les modules, PARCOURS-INTEGRATION-5B) ;
//   · M15 « bientot » → « disponible » (ouverture de FILM-MISSION-1) et, DÉCISION ALBÉ 11/12 (18 h 30, GRILLE-FILM-149) :
//     « Film à 149 €. Je pourrai ajuster plus tard. » — 1 490 € → 149 € HT (1 490 jetons), comme la grille de production
//     2026-12-c (main) ; les packs qui contiennent M15 sont recalculés (PRIX_PACKS_FILM_149_H, à valider par Albé) ;
//   · M14 « bientot » → « disponible » (D-IM-3 : grille commune M14 + M15, M14 vendable dans la même mission que M15) ;
//     option `ouvrirM14` ALLUMÉE (OPTIONS_GRILLE_H) ; seul le statut change (149 € HT la vue, palier 5 vues 590 €, unité
//     « vue » : les prix de 2026-12-b, ceux de la grille « images » 2026-12-g). Sur cette branche (sans l'exécutant
//     d'IMAGES-MISSION-1), M14 reste « impossible ici » au devis (mission-carte.ts). La grille « images » 2026-12-g est
//     FIGÉE comme c et f au moment de la fusion (packs PACKS_MISSION_2026_12_B : une ligne) et ne sert plus qu'à relire
//     ses devis déjà émis.
// Aucun prix de module ne change par rapport à la production (M15 y est déjà à 149 € ; PRIX_M15_H le confirme) ; aucun pack
// de jetons, aucun acte, aucun abonnement ne change : ce sont ceux de 2026-12-c (D-F149-4 réglé par PARCOURS-INTEGRATION-7).
//
// Ce fichier n'importe QUE des types de catalogue.ts (et les fonctions pures de grille-2026-12-d.ts, qui n'importe lui
// aussi que des types) : catalogue.ts peut l'importer sans dépendance circulaire à l'exécution.
// =============================================================================

import type { GrilleMission, ModuleMission, PackMission } from './catalogue.ts';
import { packsGrilleD } from './grille-2026-12-d.ts';

export const VERSION_GRILLE_H = '2026-12-h' as const;

/** D-MF-1 : libellé de M07 dans 2026-12-h (celui de 2026-12-b, et non « Conception 3D, plans, IFC et DPGF par le moteur »). */
export const LIBELLE_M07_H = 'Maquette 3D et volumétrie';

/** DÉCISION ALBÉ 11/12 à 18 h 30 (GRILLE-FILM-149) : prix HT de M15 « Film 60 s » dans 2026-12-h (1 490 jetons). */
export const PRIX_M15_H = 149;

/**
 * GRILLE-FILM-149 — prix HT des packs qui contiennent M15, recalculés avec le film à 149 € (À VALIDER PAR ALBÉ, D-F149-1
 * à D-F149-3). Remise ≈ −21,5 % comme P1 (−21,1 %) et l'ancien P2 (−21,9 %), prix finissant par 9 comme les autres packs :
 *   · dossier_complet (P2)            : somme 1 591 € → 1 249 € (−21,5 %) — avant 2 290 € (somme 2 932 €) ;
 *   · dossier_complet_lancement (P3)  : somme 3 081 € → 2 399 € (−22,1 %) — avant 3 690 € (somme 4 422 €) ;
 *   · commercialisation               : somme 2 278 € → 2 129 € (−6,5 %), prix de PRODUCTION (grille 2026-12-c de main,
 *                                       même remise qu'avant) — avant 3 390 € (somme 3 619 €).
 */
export const PRIX_PACKS_FILM_149_H: Readonly<Record<string, number>> = {
  commercialisation: 2129,
  dossier_complet: 1249,
  dossier_complet_lancement: 2399,
};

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

/** Applique 2026-12-h aux modules de 2026-12-c (idempotent ; aucun prix, aucune dépendance ne change). */
export function modulesGrilleH(base: readonly ModuleMission[], options: OptionsGrilleH = OPTIONS_GRILLE_H): ModuleMission[] {
  return base.map((m) => {
    // DÉCISION ALBÉ 11/12 (D-GU-3) : la mention « à valider par un professionnel » est mise PARTOUT (M07 avec le libellé
    // « Maquette 3D et volumétrie », comme 2026-12-c-m07 ; M14, M15 et les autres modules de MENTION_PROFESSIONNEL_AJOUTEE_H).
    const n = MENTION_PROFESSIONNEL_AJOUTEE_H.includes(m.code) ? { ...m, mentionProfessionnel: true } : m;
    if (m.code === 'M07') return { ...n, libelle: LIBELLE_M07_H, statutOffre: 'disponible' as const };
    if (m.code === 'M15') return { ...n, prixHT: PRIX_M15_H, statutOffre: 'disponible' as const }; // GRILLE-FILM-149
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
  return packsGrilleD(modules, base, 'A')
    .map((p) => (p.code === 'commercialisation'
      ? { ...p, modules: p.modules.filter((l) => !RETIRES_DE_COMMERCIALISATION_H.includes(l.code)) }
      : p))
    // GRILLE-FILM-149 : prix des packs qui contiennent M15 (film à 149 €).
    .map((p) => (p.code in PRIX_PACKS_FILM_149_H ? { ...p, prixHT: PRIX_PACKS_FILM_149_H[p.code] } : p));
}

/** La grille 2026-12-h (version, modules, packs), depuis les modules et packs de 2026-12-c FIGÉE (catalogue.ts : `grilleH()`). */
export function construireGrilleH(
  modulesB: readonly ModuleMission[],
  packsB: readonly PackMission[],
  options: OptionsGrilleH = OPTIONS_GRILLE_H,
): GrilleMission {
  const modules = modulesGrilleH(modulesB, options);
  return { version: VERSION_GRILLE_H, modules, packs: packsGrilleH(modules, packsB) };
}
