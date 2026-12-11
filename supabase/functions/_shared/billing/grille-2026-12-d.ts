// supabase/functions/_shared/billing/grille-2026-12-d.ts
// =============================================================================
// OFFRE-GRILLE-1 — GRILLE CANDIDATE 2026-12-d (PROPOSÉE, INACTIVE, À VALIDER PAR ALBÉ).
// -----------------------------------------------------------------------------
// INACTIVE : catalogue.ts porte `GRILLE_2026_12_D_ACTIVE = false`. Tant que cette constante vaut false, la grille
// active reste 2026-12-b À L'IDENTIQUE (mêmes objets, même empreinte 99a1fa79 : un test le vérifie) et rien de ce
// fichier n'est utilisé par le devis, le configurateur ou la base.
// Activer = passer cette constante à true dans catalogue.ts (une ligne) ET appliquer la migration
// supabase/migrations_a_decider/20261210120000_offre_grille_2026_12_d.sql (procédure : OFFRE-GRILLE-1-journal.md).
//
// Ce fichier n'importe QUE des types de catalogue.ts (aucun import à l'exécution) : catalogue.ts peut l'importer
// sans dépendance circulaire. Toutes les fonctions prennent la grille de base en paramètre et sont idempotentes.
//
// Changements par rapport à la grille active 2026-12-b (et RIEN d'autre : un test le vérifie) :
//   · 3 packs « Dossier complet » (décision D-7, OFFRE-DOSSIER-1) : P1 Étude 790 €, P2 Dossier complet 2 290 €,
//     P3 Dossier complet + lancement 3 690 € HT ;
//   · pack Dossier banque corrigé : M17 (inclus, 0 €) retiré de sa composition — un pack ne s'applique qu'à des lignes
//     au tarif plein (mission.ts, étape 7) : avec M17 dedans, il ne pouvait JAMAIS s'appliquer — et prix ramené sous
//     la somme de ses modules, avec la remise des autres packs (≈ −21 %) ;
//   · prix de M07 (D-M07-1), deux options : A = pack « Dossier projet » distinct (M07 + M08 + M09 + M12b), M07 seul
//     reste à 49 € ; B = M07 devient le forfait « Dossier projet » (390 €), M08, M09 et M12b inclus (0 €) ;
//   · AUCUN statut ne change : les modules fermés restent « bientot » ; les nouveaux packs sont « bientot » (ils
//     contiennent des modules fermés) ; le pack Dossier banque reste « bientot ».
// Composition des packs : uniquement des modules à prix > 0 (M02, M17, M18 sont à 0 € : ajoutés au devis à part,
// en « inclus »). Le pack Commercialisation n'est PAS touché (il contient M18 à 0 € : il ne peut pas s'appliquer —
// décision D-OG-6 du journal).
// =============================================================================

import type { CodeModule, GrilleMission, LignePack, ModuleMission, PackMission } from './catalogue.ts';

export const VERSION_GRILLE_D = '2026-12-d' as const;

/** Codes des packs ajoutés par la grille 2026-12-d. */
export const CODES_PACKS_MISSION_D = ['dossier_etude', 'dossier_complet', 'dossier_complet_lancement', 'dossier_projet'] as const;
export type CodePackMissionD = (typeof CODES_PACKS_MISSION_D)[number];

/** D-M07-1 : A = pack « Dossier projet » distinct (M07 seul à 49 €) ; B = M07 forfait « Dossier projet » 390 €. */
export type OptionM07 = 'A' | 'B';
/** Option appliquée par la grille 2026-12-d (recommandation OFFRE-GRILLE-1 : A). Changer ici si Albé choisit B. */
export const OPTION_M07_D: OptionM07 = 'A';

/** Prix HT proposés (euros ; jetons = euros × 10). `null` = pack absent dans cette option. */
export const PRIX_D: Readonly<Record<OptionM07, {
  readonly dossier_etude: number;
  readonly dossier_complet: number;
  readonly dossier_complet_lancement: number;
  readonly dossier_banque: number;
  readonly dossier_projet: number | null;
  readonly M07: number | null;
}>> = {
  // A : somme 1 001 / 2 932 / 4 422 / 456 / 496 € → −21 % / −22 % / −17 % / −21 % / −21 %. M07 inchangé (49 €).
  A: { dossier_etude: 790, dossier_complet: 2290, dossier_complet_lancement: 3690, dossier_banque: 359, dossier_projet: 390, M07: null },
  // B : M07 = 390 €, M08/M09/M12b inclus → somme 895 / 2 826 / 4 316 / 797 € → −22 % / −19 % / −15 % / −21 %.
  // P1 à 699 € (et non 790 €) : à 790 €, le devis préférerait « Dossier banque 629 € + M10 + M11 » (727 €).
  B: { dossier_etude: 699, dossier_complet: 2290, dossier_complet_lancement: 3690, dossier_banque: 629, dossier_projet: null, M07: 390 },
};

/** Option B : libellé de M07 et modules inclus dans le forfait M07. */
export const LIBELLE_M07_DOSSIER_PROJET = 'Dossier projet : maquette 3D, plans, IFC et DPGF';
export const INCLUS_DANS_M07_OPTION_B: readonly CodeModule[] = ['M08', 'M09', 'M12b'];

/** Tous les calculs d'un dossier complet (M02, M17, M18 à 0 € : hors pack, ajoutés « inclus »). */
export const CALCULS_DOSSIER: readonly CodeModule[] = [
  'M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11', 'M12a', 'M12b', 'M13', 'M13b',
];
/** Pack Dossier banque 2026-12-a/b, sans M17. */
export const MODULES_DOSSIER_BANQUE: readonly CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M07', 'M12a', 'M13b'];
export const MODULES_DOSSIER_PROJET: readonly CodeModule[] = ['M07', 'M08', 'M09', 'M12b'];

/** Applique la grille 2026-12-d aux modules (option A : aucun module ne change). Idempotent. */
export function modulesGrilleD(base: readonly ModuleMission[], option: OptionM07 = OPTION_M07_D): ModuleMission[] {
  if (option === 'A') return [...base];
  return base.map((m) => {
    if (m.code === 'M07') return { ...m, libelle: LIBELLE_M07_DOSSIER_PROJET, prixHT: PRIX_D.B.M07!, mentionProfessionnel: true };
    if (INCLUS_DANS_M07_OPTION_B.includes(m.code)) return { ...m, prixHT: 0 };
    return m;
  });
}

/** Lignes d'un pack : seulement les modules à prix > 0 dans `modules` (un module inclus ne peut pas être dans un pack). */
function lignes(codes: readonly CodeModule[], modules: readonly ModuleMission[], vues = 0): LignePack[] {
  const payant = (c: CodeModule) => (modules.find((m) => m.code === c)?.prixHT ?? 0) > 0;
  const l: LignePack[] = codes.filter(payant).map((code) => ({ code, quantite: 1 }));
  if (vues > 0) l.push({ code: 'M14', quantite: vues });
  return l;
}

/** Les packs de la grille 2026-12-d, calculés sur les modules DÉJÀ transformés par modulesGrilleD. */
export function packsNeufsD(modules: readonly ModuleMission[], option: OptionM07 = OPTION_M07_D): PackMission[] {
  const p = PRIX_D[option];
  const packs: PackMission[] = [
    { code: 'dossier_etude', libelle: 'Pack Dossier complet — Étude', modules: lignes(CALCULS_DOSSIER, modules, 1), prixHT: p.dossier_etude, statutOffre: 'bientot' },
    {
      code: 'dossier_complet', libelle: 'Pack Dossier complet',
      modules: [...lignes(CALCULS_DOSSIER, modules, 5), ...lignes(['M15'], modules)], prixHT: p.dossier_complet, statutOffre: 'bientot',
    },
    {
      code: 'dossier_complet_lancement', libelle: 'Pack Dossier complet + lancement',
      modules: [...lignes(CALCULS_DOSSIER, modules, 5), ...lignes(['M15', 'M16'], modules)], prixHT: p.dossier_complet_lancement, statutOffre: 'bientot',
    },
  ];
  if (p.dossier_projet != null) {
    packs.push({ code: 'dossier_projet', libelle: 'Pack Dossier projet (maquette, plans, IFC, DPGF)', modules: lignes(MODULES_DOSSIER_PROJET, modules), prixHT: p.dossier_projet, statutOffre: 'bientot' });
  }
  return packs;
}

/** Packs 2026-12-d : packs de base (Dossier banque corrigé, les autres inchangés, même objet) + nouveaux packs. Idempotent. */
export function packsGrilleD(modules: readonly ModuleMission[], base: readonly PackMission[], option: OptionM07 = OPTION_M07_D): PackMission[] {
  const neufs = packsNeufsD(modules, option);
  const codesNeufs = new Set<string>(CODES_PACKS_MISSION_D);
  const conserves = base.filter((p) => !codesNeufs.has(p.code)).map((p) => (p.code === 'dossier_banque'
    ? { ...p, modules: [...lignes(MODULES_DOSSIER_BANQUE, modules, 1)], prixHT: PRIX_D[option].dossier_banque }
    : p));
  return [...conserves, ...neufs];
}

/** La grille candidate complète, construite depuis une grille de base (la grille active 2026-12-b). */
export function grilleD(base: GrilleMission, option: OptionM07 = OPTION_M07_D): GrilleMission {
  const modules = modulesGrilleD(base.modules, option);
  return { version: VERSION_GRILLE_D, modules, packs: packsGrilleD(modules, base.packs, option) };
}

// ── Paiement direct au-delà de 500 € (D-MC4, D-7b) ───────────────────────────
// Le devis actuel (mission.ts) ne fait que CONSEILLER le paiement direct (`paiement_direct_conseille`) ; aucun code ne
// l'impose (vérifié : le champ n'est lu par aucun chemin de copilot-chat ni du site). Règle proposée pour 2026-12-d :
// au-delà de 500 € HT, le paiement direct en euros est OBLIGATOIRE (pas de règlement en jetons) — sinon le client paie
// le pack « Dossier complet » en packs de 5 000 jetons (−15 %) : ≈ 1 946 € au lieu de 2 290 €. Fonction PURE, branchée
// nulle part : elle ne pourra être appliquée qu'avec Stripe (paiement direct) en place.

/** Seuil (HT) au-delà duquel le paiement direct devient obligatoire ; égal à SEUIL_PAIEMENT_DIRECT_EUR (testé). */
export const SEUIL_PAIEMENT_DIRECT_OBLIGATOIRE_EUR = 500;
export type ModePaiement = 'jetons' | 'paiement_direct';

/** Mode de paiement imposé pour un devis de `totalEur` HT (strictement au-delà du seuil, comme mission.ts). */
export function modePaiementD(totalEur: number): ModePaiement {
  return totalEur > SEUIL_PAIEMENT_DIRECT_OBLIGATOIRE_EUR ? 'paiement_direct' : 'jetons';
}
