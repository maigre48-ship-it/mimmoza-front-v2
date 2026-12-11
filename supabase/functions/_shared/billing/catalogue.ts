// supabase/functions/_shared/billing/catalogue.ts
// =============================================================================
// CATALOGUE DE FACTURATION MIMMOZA — SOURCE UNIQUE ET VERSIONNÉE (lot MC-0, 01/12/2026)
// -----------------------------------------------------------------------------
// Un seul catalogue pour :
//   · les packs de jetons ;
//   · les prix à l'acte (Studio 3D, rapport express, actions IA en jetons) ;
//   · les modules de la mission à la carte et les packs de mission.
//
// Lu par le front (alias `@shared/billing/…` ; chemin relatif dans grille.ts, importé par les tests Node)
// ET par les fonctions serveur (import relatif Deno). Module PUR : aucune dépendance, aucun accès réseau.
//
// Table sœur : `public.billing_catalogue` (migration 20261201120000_mc0_catalogue_facturation.sql), recopiée
// depuis CE fichier ; `billing_catalogue_versions.empreinte` = empreinteCatalogue(). Un test compare les deux
// (catalogue-table.test.ts). Changer un prix = changer ce fichier, monter VERSION_GRILLE, régénérer le bloc SQL
// (catalogue-sql.ts) dans une NOUVELLE migration.
//
// Décisions d'Albé du 01/12/2026 (MISSION-A-LA-CARTE.md § 8) : prix des modules et des packs VALIDÉS ;
// remboursement seulement si AUCUN résultat n'a été visible ; plafond = devis ; une mission à la carte active par
// compte ; jetons maintenant, Stripe plus tard au-delà de 500 € ; pas de délai garanti ; actualisation à 50 % pour
// les modules calculés, prix plein pour les rendus ; mention « à valider par un professionnel » obligatoire ;
// messages inclus ; rapport express à 29 € ; lecture de plan incluse.
// Décision d'Albé du 01/12/2026, 17 h 30 (MC-0b) : grille de packs de jetons 2026-12-a VALIDÉE, prix inchangés.
// Grille 2026-12-b (MISSION-CARTE-3, ouverte sur décision d'Albé) : M17 Dossier banque et M18 Brochure « disponible »,
// dépendances sur des modules ouverts, prix de grille-2026-12-b.ts ; tout le reste identique à 2026-12-a.
//
// Tous les montants sont HORS TAXES, en euros. 1 jeton = 0,10 € HT : un prix en jetons = prix en euros ÷ 0,10.
// =============================================================================

import { OPTION_M07_D, VERSION_GRILLE_D, modulesGrilleD, packsGrilleD, type CodePackMissionD } from './grille-2026-12-d.ts';
import { OPTIONS_GRILLE_H, VERSION_GRILLE_H, construireGrilleH, type OptionsGrilleH } from './grille-2026-12-h.ts';

/**
 * OFFRE-GRILLE-1 : grille candidate 2026-12-d (grille-2026-12-d.ts : packs « Dossier complet », pack Dossier banque
 * corrigé, prix de M07). INACTIVE : false = la grille active reste 2026-12-b à l'identique (testé). Activer = passer à
 * true APRÈS validation d'Albé, avec la migration 20261210120000_offre_grille_2026_12_d.sql (OFFRE-GRILLE-1-journal.md).
 */
export const GRILLE_2026_12_D_ACTIVE = false as boolean;

/**
 * GRILLE-UNIQUE-1 : grille unique 2026-12-h (grille-2026-12-h.ts : packs de 2026-12-d option A + ouverture de M07 et de
 * M15, libellé de M07 « Maquette 3D et volumétrie »). REMPLACE 2026-12-d (ne plus passer GRILLE_2026_12_D_ACTIVE à true).
 * INACTIVE : false = la grille active reste 2026-12-b à l'identique (testé). Activer = passer à true APRÈS validation
 * d'Albé (D-PI4-1), avec la migration 20261211120000_grille_unique_2026_12_h.sql (GRILLE-UNIQUE-1-journal.md).
 */
export const GRILLE_2026_12_H_ACTIVE = false as boolean;

/** Version de la grille. À monter à chaque changement de prix (format AAAA-MM-lettre). */
export const VERSION_GRILLE = GRILLE_2026_12_H_ACTIVE ? VERSION_GRILLE_H : GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-b';

/** Valeur nominale d'un jeton, partout (débit, devis, affichage). Ne change pas : les soldes existants la gardent. */
export const JETON_VALEUR_EUR = 0.1;

/** Marge du chat : débit = coût fournisseur × MARGE_CHAT ÷ JETON_VALEUR_EUR (copilot-chat, agent-proactif-v1). */
export const MARGE_CHAT = 3;

/** Taux USD → EUR prudent du débit du chat. */
export const USD_VERS_EUR = 0.95;

/** Seuil au-delà duquel le paiement direct (Stripe) sera proposé (D-MC4) — inactif tant que Stripe n'est pas déployé. */
export const SEUIL_PAIEMENT_DIRECT_EUR = 500;

/** Validité d'un devis de mission (identique à DEVIS_VALIDITE_MS de copilot-chat/agent/devis.ts). */
export const DEVIS_VALIDITE_MS = 24 * 60 * 60 * 1000;

/** Nombre maximal de missions à la carte actives par compte (D-MC3). */
export const MISSIONS_CARTE_ACTIVES_MAX = 1;

/** Mention obligatoire (D-MC7), non masquable, sur le devis et les livrables concernés. */
export const MENTION_PROFESSIONNEL = 'Document indicatif, à valider par un professionnel.';

/** Taux d'actualisation d'un livrable périmé (D-MC6). */
export const TAUX_ACTUALISATION = { calcul: 0.5, rendu: 1 } as const;

/** Euros HT → jetons (entier). */
export function jetonsDepuisEur(eur: number): number {
  return Math.round(eur / JETON_VALEUR_EUR);
}

/** Jetons → euros HT, arrondi au centime, sans erreur de virgule flottante (1 jeton = 10 centimes). */
export function eurDepuisJetons(jetons: number): number {
  return Math.round(jetons * 10) / 100;
}

// ── Packs de jetons ──────────────────────────────────────────────────────────

export const CODES_PACKS_JETONS = ['tokens_200', 'tokens_1000', 'tokens_2500', 'tokens_5000'] as const;
export type CodePackJetons = (typeof CODES_PACKS_JETONS)[number];

/** Codes des anciens packs de grille.ts (avant MC-0) : plus vendus, encore lisibles (factures, webhook). */
export const CODES_PACKS_JETONS_HISTORIQUES = ['tokens_100', 'tokens_500', 'tokens_2000'] as const;
export type CodePackJetonsHistorique = (typeof CODES_PACKS_JETONS_HISTORIQUES)[number];

export interface PackJetons {
  code: CodePackJetons;
  libelle: string;
  jetons: number;
  /** Prix HT payé. */
  prixHT: number;
  /** Remise par rapport à la valeur nominale (jetons × 0,10 €), en %. */
  remisePct: number;
}

/**
 * Statut de la grille de packs de jetons de la version 2026-12-a. Hors empreinte (empreinteCatalogue ne lit que la
 * version, la valeur du jeton et les lignes) : changer le statut ne change ni un prix ni la table sœur.
 */
export const STATUT_GRILLE_PACKS = 'validée par Albé le 01/12/2026' as const;

/**
 * Grille unique VALIDÉE par Albé le 01/12/2026 (proposée par MC-0 le même jour ; prix inchangés) : 200 j. = 20 €,
 * 1 000 j. = 95 €, 2 500 j. = 225 €, 5 000 j. = 425 € HT. Remise dégressive modérée, plafonnée à 15 %, pour que le débit
 * du chat rapporte encore au moins 2,55 × le coût fournisseur (marge ×3 × 0,85). Le pack Faisabilité (1 190 jetons)
 * tient dans 1 000 + 200 jetons.
 */
export const PACKS_JETONS: readonly PackJetons[] = [
  { code: 'tokens_200', libelle: 'Pack 200 jetons', jetons: 200, prixHT: 20, remisePct: 0 },
  { code: 'tokens_1000', libelle: 'Pack 1 000 jetons', jetons: 1000, prixHT: 95, remisePct: 5 },
  { code: 'tokens_2500', libelle: 'Pack 2 500 jetons', jetons: 2500, prixHT: 225, remisePct: 10 },
  { code: 'tokens_5000', libelle: 'Pack 5 000 jetons', jetons: 5000, prixHT: 425, remisePct: 15 },
];

// ── Prix à l'acte ────────────────────────────────────────────────────────────

export type FamilleActe = 'studio' | 'studio_depassement' | 'rapport' | 'particulier';

export interface ActeEuros {
  code: string;
  famille: FamilleActe;
  libelle: string;
  prixHT: number;
  detail?: string;
}

/** Actes vendus en euros (le prix en jetons s'en déduit). Grille Studio du 21/10/2026, inchangée. */
export const ACTES_EUROS: readonly ActeEuros[] = [
  { code: 'image_4k', famille: 'studio', libelle: 'Image 4K', prixHT: 149, detail: '1 vue extérieure ou intérieure' },
  { code: 'pack_5_images', famille: 'studio', libelle: 'Pack 5 images 4K', prixHT: 590, detail: 'Extérieur et intérieur' },
  { code: 'film_60s', famille: 'studio', libelle: 'Film 60 s 4K', prixHT: 1490, detail: 'Storyboard, musique libre de droits, 1 reprise' },
  { code: 'visite_6_mois', famille: 'studio', libelle: 'Visite virtuelle 6 mois', prixHT: 1490, detail: '100 h de visite incluses' },
  { code: 'pack_lancement', famille: 'studio', libelle: 'Pack lancement commercial', prixHT: 3290, detail: '5 images 4K + film 60 s + visite virtuelle 6 mois' },
  { code: 'image_sup', famille: 'studio_depassement', libelle: 'Image 4K supplémentaire (abonnés)', prixHT: 49 },
  { code: 'film_sup', famille: 'studio_depassement', libelle: 'Film 60 s supplémentaire (abonnés)', prixHT: 990 },
  { code: 'visite_sup', famille: 'studio_depassement', libelle: 'Visite supplémentaire 6 mois, 50 h (abonnés)', prixHT: 690 },
  { code: 'heure_visite_abonne', famille: 'studio_depassement', libelle: 'Heure de visite au-delà (abonnés)', prixHT: 5 },
  { code: 'heure_visite', famille: 'studio_depassement', libelle: "Heure de visite au-delà (à l'acte)", prixHT: 6 },
  // D-MC9 : le « rapport de faisabilité d'une parcelle » est le Pack express de la mission (M01 + M03 + M04).
  { code: 'rapport_faisabilite_parcelle', famille: 'rapport', libelle: "Rapport de faisabilité d'une parcelle (PDF)", prixHT: 29, detail: 'Pack express : parcelle, PLU, risques' },
  { code: 'analyse_particulier_unite', famille: 'particulier', libelle: "Analyse express d'un bien (particulier)", prixHT: 4.9 },
];

/** Actions IA débitées en jetons (affichage : actionCosts.ts ; débit serveur : featureBilling.ts TARIFS). */
export const ACTES_JETONS = {
  copilot_quick: 5,
  copilot_advanced: 15,
  analyse_rapide: 10,
  facade_low: 10,
  facade_medium: 20,
  facade_high: 40,
  scan_opportunites: 5,
  refresh_veille: 30,
  rendu_ia: 15,
  export_rapport_ia: 10,
} as const;
export type CodeActeJetons = keyof typeof ACTES_JETONS;

// ── Mission à la carte : modules ─────────────────────────────────────────────

export const CODES_MODULES = [
  'M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10', 'M11',
  'M12a', 'M12b', 'M13', 'M13b', 'M14', 'M15', 'M16', 'M17', 'M18', 'M19',
] as const;
export type CodeModule = (typeof CODES_MODULES)[number];

export type StatutOffre = 'disponible' | 'bientot' | 'retire';
export type SorteDependance = 'obligatoire' | 'substituable' | 'conseillee';
export type GroupeModule = 'terrain' | 'conception' | 'economie' | 'visuels' | 'documents';

export interface DependanceModule {
  code: CodeModule;
  sorte: SorteDependance;
  /** Pour une dépendance substituable : le substitut gratuit proposé par défaut. */
  substitut?: string;
}

export interface PalierQuantite {
  quantite: number;
  prixHT: number;
}

export interface ModuleMission {
  code: CodeModule;
  libelle: string;
  groupe: GroupeModule;
  /** Prix HT pour une unité (forfait du module). 0 = inclus. */
  prixHT: number;
  /** Unité facturée quand le module se commande en quantité (M14 : par vue). */
  unite?: 'vue';
  /** Paliers dégressifs (M14 : 5 vues 590 €). */
  paliers?: readonly PalierQuantite[];
  /** Version réduite (M03 sans règlement lisible : 9 €). */
  prixReduitHT?: number;
  statutOffre: StatutOffre;
  /** `calcul` : actualisation à 50 % ; `rendu` : prix plein (D-MC6). */
  nature: 'calcul' | 'rendu';
  executant: 'edge' | 'moteur' | 'worker';
  /** Mention « à valider par un professionnel » obligatoire (D-MC7). */
  mentionProfessionnel: boolean;
  dependances: readonly DependanceModule[];
}

const ob = (code: CodeModule): DependanceModule => ({ code, sorte: 'obligatoire' });
const co = (code: CodeModule): DependanceModule => ({ code, sorte: 'conseillee' });
const su = (code: CodeModule, substitut: string): DependanceModule => ({ code, sorte: 'substituable', substitut });

/**
 * Modules : prix validés par Albé le 01/12/2026 (MISSION-A-LA-CARTE.md § 4.2). Offre : parcours chat seul, ce jour.
 * GRILLE-UNIQUE-1 : exportés (liste FIGÉE de 2026-12-b), pour que 2026-12-c, 2026-12-f et 2026-12-h ne dépendent plus de la
 * grille active.
 */
export const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = [
  { code: 'M01', libelle: 'Identification foncière et cadastre', groupe: 'terrain', prixHT: 9, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [] },
  { code: 'M02', libelle: 'Lecture du plan déposé', groupe: 'terrain', prixHT: 0, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: false, dependances: [ob('M01')] },
  { code: 'M03', libelle: 'Urbanisme et PLU', groupe: 'terrain', prixHT: 19, prixReduitHT: 9, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: true, dependances: [ob('M01')] },
  { code: 'M04', libelle: 'Risques', groupe: 'terrain', prixHT: 5, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M01')] },
  { code: 'M05', libelle: 'Étude de marché', groupe: 'economie', prixHT: 29, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M01')] },
  { code: 'M06', libelle: 'Programme et faisabilité', groupe: 'conception', prixHT: 49, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: true, dependances: [ob('M03'), co('M05'), co('M02')] },
  { code: 'M07', libelle: 'Maquette 3D et volumétrie', groupe: 'conception', prixHT: 49, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: false, dependances: [ob('M06'), ob('M03')] },
  { code: 'M08', libelle: "Plans d'architecte", groupe: 'conception', prixHT: 149, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M07')] },
  { code: 'M09', libelle: 'Maquette BIM (IFC)', groupe: 'conception', prixHT: 149, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M07')] },
  { code: 'M10', libelle: 'Contrôle PMR', groupe: 'conception', prixHT: 49, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M08')] },
  { code: 'M11', libelle: 'Structure (prédimensionnement)', groupe: 'conception', prixHT: 49, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M09')] },
  { code: 'M12a', libelle: "Chiffrage par corps d'état", groupe: 'economie', prixHT: 79, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M07')] },
  { code: 'M12b', libelle: 'DPGF', groupe: 'economie', prixHT: 149, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M09'), co('M11')] },
  { code: 'M13', libelle: 'Bilan promoteur', groupe: 'economie', prixHT: 39, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M06'), su('M12a', 'ratio'), su('M05', 'saisie')] },
  { code: 'M13b', libelle: 'Trésorerie et TRI', groupe: 'economie', prixHT: 29, statutOffre: 'bientot', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M13')] },
  { code: 'M14', libelle: 'Perspective photoréaliste', groupe: 'visuels', prixHT: 149, unite: 'vue', paliers: [{ quantite: 5, prixHT: 590 }], statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07')] },
  { code: 'M15', libelle: 'Film 60 s', groupe: 'visuels', prixHT: 1490, statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07'), co('M14')] },
  { code: 'M16', libelle: 'Visite virtuelle 360° (6 mois)', groupe: 'visuels', prixHT: 1490, statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07')] },
  { code: 'M17', libelle: 'Dossier banque', groupe: 'documents', prixHT: 0, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: true, dependances: [ob('M13'), ob('M05'), ob('M03'), ob('M04'), co('M13b')] },
  { code: 'M18', libelle: 'Brochure commerciale (hors images)', groupe: 'documents', prixHT: 0, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M06'), co('M05'), co('M14'), co('M08')] },
  { code: 'M19', libelle: 'Pièces préparatoires au permis', groupe: 'documents', prixHT: 290, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M08'), ob('M03'), ob('M10'), co('M14')] },
];

/** Modules de la grille active (ceux de 2026-12-b tant que GRILLE_2026_12_H_ACTIVE et GRILLE_2026_12_D_ACTIVE valent false). */
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_H_ACTIVE
  ? construireGrilleH(MODULES_MISSION_2026_12_B, [], OPTIONS_GRILLE_H).modules
  : GRILLE_2026_12_D_ACTIVE
  ? modulesGrilleD(MODULES_MISSION_2026_12_B, OPTION_M07_D)
  : MODULES_MISSION_2026_12_B;

// ── Mission à la carte : packs ───────────────────────────────────────────────

export const CODES_PACKS_MISSION = ['express', 'faisabilite', 'dossier_banque', 'commercialisation'] as const;
/** OFFRE-GRILLE-1 : + les codes des packs de la grille candidate 2026-12-d (aucune ligne de la grille active ne change). */
export type CodePackMission = (typeof CODES_PACKS_MISSION)[number] | CodePackMissionD;

export interface LignePack {
  code: CodeModule;
  quantite: number;
}

export interface PackMission {
  code: CodePackMission;
  libelle: string;
  modules: readonly LignePack[];
  prixHT: number;
  statutOffre: StatutOffre;
}

const un = (...codes: CodeModule[]): LignePack[] => codes.map((code) => ({ code, quantite: 1 }));

/** GRILLE-UNIQUE-1 : exportés (packs FIGÉS de 2026-12-b), comme MODULES_MISSION_2026_12_B. */
export const PACKS_MISSION_2026_12_B: readonly PackMission[] = [
  { code: 'express', libelle: 'Pack express', modules: un('M01', 'M03', 'M04'), prixHT: 29, statutOffre: 'disponible' },
  { code: 'faisabilite', libelle: 'Pack Faisabilité', modules: un('M01', 'M03', 'M04', 'M05', 'M06', 'M13'), prixHT: 119, statutOffre: 'disponible' },
  {
    code: 'dossier_banque',
    libelle: 'Pack Dossier banque',
    modules: [...un('M01', 'M03', 'M04', 'M05', 'M06', 'M13', 'M07', 'M12a', 'M13b', 'M17'), { code: 'M14', quantite: 1 }],
    prixHT: 479,
    statutOffre: 'bientot',
  },
  {
    code: 'commercialisation',
    libelle: 'Pack Commercialisation',
    modules: [...un('M07'), { code: 'M14', quantite: 5 }, ...un('M15', 'M16', 'M18')],
    prixHT: 3390,
    statutOffre: 'bientot',
  },
];

/** Packs de la grille active (ceux de 2026-12-b tant que GRILLE_2026_12_H_ACTIVE et GRILLE_2026_12_D_ACTIVE valent false). */
export const PACKS_MISSION: readonly PackMission[] = GRILLE_2026_12_H_ACTIVE
  ? construireGrilleH(MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, OPTIONS_GRILLE_H).packs
  : GRILLE_2026_12_D_ACTIVE
  ? packsGrilleD(MODULES_MISSION, PACKS_MISSION_2026_12_B, OPTION_M07_D)
  : PACKS_MISSION_2026_12_B;

// ── Accès ────────────────────────────────────────────────────────────────────

export function moduleMission(code: string): ModuleMission | undefined {
  return MODULES_MISSION.find((m) => m.code === code);
}

export function packMission(code: string): PackMission | undefined {
  return PACKS_MISSION.find((p) => p.code === code);
}

/** Prix HT d'un module pour une quantité, paliers appliqués (M14 : 7 vues = 590 + 2 × 149 = 888 €). */
export function prixModuleHT(m: ModuleMission, quantite = 1, reduit = false): number {
  const unitaire = reduit && m.prixReduitHT != null ? m.prixReduitHT : m.prixHT;
  if (!m.paliers?.length || quantite <= 1) return unitaire * quantite;
  const paliers = [...m.paliers].sort((a, b) => b.quantite - a.quantite);
  let reste = quantite;
  let total = 0;
  for (const p of paliers) {
    const n = Math.floor(reste / p.quantite);
    total += n * p.prixHT;
    reste -= n * p.quantite;
  }
  return total + reste * unitaire;
}

/**
 * Somme des modules d'un pack au prix des modules (pour afficher l'économie). MISSION-CARTE-3 : `modules` facultatif
 * (par défaut ceux de la grille active), pour calculer une grille candidate sans la rendre active.
 */
export function sommeModulesPackHT(p: PackMission, modules: readonly ModuleMission[] = MODULES_MISSION): number {
  return p.modules.reduce((s, l) => s + prixModuleHT(modules.find((m) => m.code === l.code)!, l.quantite), 0);
}

// ── Grille de mission (MISSION-CARTE-3) ──────────────────────────────────────

/**
 * Une grille de mission complète : version, modules et packs de mission. Les packs de jetons et les actes ne changent
 * pas d'une grille de mission à l'autre (ils restent ceux de ce fichier).
 */
export interface GrilleMission {
  readonly version: string;
  readonly modules: readonly ModuleMission[];
  readonly packs: readonly PackMission[];
}

/** La grille ACTIVE : celle de ce fichier (VERSION_GRILLE, MODULES_MISSION, PACKS_MISSION). */
export function grilleActive(): GrilleMission {
  return { version: VERSION_GRILLE, modules: MODULES_MISSION, packs: PACKS_MISSION };
}

/**
 * GRILLE-UNIQUE-1 : la grille unique 2026-12-h, construite sur 2026-12-b FIGÉE : même contenu (même empreinte) qu'elle
 * soit active ou non. `options` : pour mesurer l'option M14 (raccord IMAGES-MISSION-1) sans la publier.
 */
export function grilleH(options: OptionsGrilleH = OPTIONS_GRILLE_H): GrilleMission {
  return construireGrilleH(MODULES_MISSION_2026_12_B, PACKS_MISSION_2026_12_B, options);
}

/** GRILLE-UNIQUE-1 : la grille unique 2026-12-h est-elle la grille active ? (choix de la grille d'un NOUVEAU devis) */
export function grilleUniqueActive(): GrilleMission | undefined {
  return GRILLE_2026_12_H_ACTIVE ? grilleActive() : undefined;
}

// ── Catalogue complet, canonique, empreinte ─────────────────────────────────

export type GenreCatalogue = 'pack_jetons' | 'acte_euros' | 'acte_jetons' | 'module_mission' | 'pack_mission';

/** Une ligne du catalogue, telle qu'elle est recopiée dans `public.billing_catalogue`. */
export interface LigneCatalogue {
  genre: GenreCatalogue;
  code: string;
  libelle: string;
  prix_ht_eur: number;
  /** Prix en jetons (0 pour un pack de jetons : il se paie en euros). */
  prix_jetons: number;
  /** Jetons crédités (packs de jetons seulement). */
  jetons_credites: number | null;
  statut_offre: StatutOffre;
  details: Record<string, unknown>;
}

/**
 * Lignes du catalogue. MISSION-CARTE-3 : `grille` facultative (par défaut la grille active, résultat inchangé) — sert à
 * générer le bloc SQL d'une grille candidate (nouvelle version) sans la rendre active.
 */
export function lignesCatalogue(grille: GrilleMission = grilleActive()): LigneCatalogue[] {
  const lignes: LigneCatalogue[] = [];
  for (const p of PACKS_JETONS) {
    lignes.push({
      genre: 'pack_jetons', code: p.code, libelle: p.libelle, prix_ht_eur: p.prixHT, prix_jetons: 0,
      jetons_credites: p.jetons, statut_offre: 'disponible', details: { remise_pct: p.remisePct },
    });
  }
  for (const a of ACTES_EUROS) {
    lignes.push({
      genre: 'acte_euros', code: a.code, libelle: a.libelle, prix_ht_eur: a.prixHT, prix_jetons: jetonsDepuisEur(a.prixHT),
      jetons_credites: null, statut_offre: 'disponible', details: a.detail ? { famille: a.famille, detail: a.detail } : { famille: a.famille },
    });
  }
  for (const [code, jetons] of Object.entries(ACTES_JETONS)) {
    lignes.push({
      genre: 'acte_jetons', code, libelle: code, prix_ht_eur: eurDepuisJetons(jetons), prix_jetons: jetons,
      jetons_credites: null, statut_offre: 'disponible', details: {},
    });
  }
  for (const m of grille.modules) {
    const details: Record<string, unknown> = {
      groupe: m.groupe,
      nature: m.nature,
      executant: m.executant,
      mention_professionnel: m.mentionProfessionnel,
      dependances: m.dependances.map((d) => (d.substitut ? { code: d.code, sorte: d.sorte, substitut: d.substitut } : { code: d.code, sorte: d.sorte })),
    };
    if (m.unite) details.unite = m.unite;
    if (m.paliers) details.paliers = m.paliers.map((p) => ({ quantite: p.quantite, prix_ht_eur: p.prixHT, prix_jetons: jetonsDepuisEur(p.prixHT) }));
    if (m.prixReduitHT != null) {
      details.prix_reduit_ht_eur = m.prixReduitHT;
      details.prix_reduit_jetons = jetonsDepuisEur(m.prixReduitHT);
    }
    lignes.push({
      genre: 'module_mission', code: m.code, libelle: m.libelle, prix_ht_eur: m.prixHT, prix_jetons: jetonsDepuisEur(m.prixHT),
      jetons_credites: null, statut_offre: m.statutOffre, details,
    });
  }
  for (const p of grille.packs) {
    lignes.push({
      genre: 'pack_mission', code: p.code, libelle: p.libelle, prix_ht_eur: p.prixHT, prix_jetons: jetonsDepuisEur(p.prixHT),
      jetons_credites: null, statut_offre: p.statutOffre,
      details: { modules: p.modules.map((l) => ({ code: l.code, quantite: l.quantite })), somme_modules_ht_eur: sommeModulesPackHT(p, grille.modules) },
    });
  }
  return lignes;
}

/** JSON canonique (clés triées, récursif) : même entrée → même texte, sur Deno, Node et navigateur. */
export function jsonCanonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonCanonique).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const cles = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${cles.map((k) => `${JSON.stringify(k)}:${jsonCanonique(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** FNV-1a 32 bits, en hexadécimal (8 caractères). Pas cryptographique : sert à détecter une désynchronisation. */
export function fnv1a(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * Empreinte de la grille : recopiée dans billing_catalogue_versions.empreinte par la migration. MISSION-CARTE-3 :
 * `grille` facultative (par défaut la grille active, résultat inchangé).
 */
export function empreinteCatalogue(grille: GrilleMission = grilleActive()): string {
  return fnv1a(jsonCanonique({ version: grille.version, jeton_valeur_eur: JETON_VALEUR_EUR, lignes: lignesCatalogue(grille) }));
}
