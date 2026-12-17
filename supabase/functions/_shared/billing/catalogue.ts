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
// Grille 2026-12-c (décision d'Albé du 11/12/2026) : film 60 s à 149 € HT (M15 et acte film_60s, au lieu de 1 490 €),
// film supplémentaire abonnés 99 € (au lieu de 990 €), pack lancement commercial 2 049 € (au lieu de 3 290 €),
// pack de mission Commercialisation 2 129 € (au lieu de 3 390 €). Tout le reste identique à 2026-12-b.
//
// Tous les montants sont HORS TAXES, en euros. 1 jeton = 0,10 € HT : un prix en jetons = prix en euros ÷ 0,10.
// =============================================================================

import { OPTION_M07_D, VERSION_GRILLE_D, modulesGrilleD, packsGrilleD, type CodePackMissionD } from './grille-2026-12-d.ts';
import { OPTIONS_GRILLE_H, VERSION_GRILLE_H, construireGrilleH, type OptionsGrilleH } from './grille-2026-12-h.ts';

/**
 * OFFRE-GRILLE-1 : grille candidate 2026-12-d (grille-2026-12-d.ts : packs « Dossier complet », pack Dossier banque
 * corrigé, prix de M07). INACTIVE : false = la grille active reste celle de PRODUCTION (2026-12-c, film à 149 €) à
 * l'identique (testé). REMPLACÉE par 2026-12-h : ne plus passer à true.
 */
export const GRILLE_2026_12_D_ACTIVE = false as boolean;

/**
 * GRILLE-UNIQUE-1 : grille unique 2026-12-h (grille-2026-12-h.ts : packs de 2026-12-d option A + ouverture de M07, M14 et
 * M15, libellé de M07 « Maquette 3D et volumétrie », mention « à valider par un professionnel » partout).
 * PARCOURS-INTEGRATION-7 : REFONDÉE sur la grille de PRODUCTION 2026-12-c (film 149 €, actes, abonnements et paramètres
 * de TARIFS-ADMIN) et non plus sur 2026-12-b. INACTIVE : false = la grille active reste 2026-12-c à l'identique (testé).
 * Activer = passer à true APRÈS décision d'Albé, AVEC la migration 20261211160000_grille_unique_2026_12_h.sql (même
 * déploiement : PARCOURS-INTEGRATION-7-journal.md § 4).
 */
export const GRILLE_2026_12_H_ACTIVE = false as boolean;

/**
 * GRILLE-H-1 (15/12/2026) — REMPLAÇANT de GRILLE_2026_12_H_ACTIVE pour la VENTE. true = la grille PUBLIÉE (version active
 * en base, appliquée par grilleDynamique.ts : aujourd'hui 2026-12-e = 2026-12-c + M07 « disponible », publiée par Albé
 * depuis Administration › Tarifs) est la grille UNIQUE de tout nouveau devis de mission : les interrupteurs du film (M15),
 * des images (M14) et de M07 ne choisissent plus de grille candidate figée (2026-12-c-m07, 2026-12-f, 2026-12-g, que la
 * base refuse : CATALOGUE_DESYNCHRONISE). M14 / M15 sont alors vendables dès qu'Administration › Tarifs les publie
 * « disponibles » (aucune migration, aucun changement de structure : M14 149 € HT la vue, 590 € les 5 ; M15 149 € HT),
 * et restent « impossibles ici » tant que leur exécutant n'est pas ouvert sur le serveur (interrupteurs).
 * La STRUCTURE de 2026-12-h (mention « à valider par un professionnel » partout, packs Dossier complet, Dossier banque
 * sans M17, Commercialisation sans M18) n'est PAS livrée ici : GRILLE_2026_12_H_ACTIVE reste false (lot à part, à
 * régénérer sur la grille alors active, avec Stripe). Retour arrière : false (comportement d'avant à l'identique).
 * Ne vaut que pour une grille LUE EN BASE et appliquée (grilleDynamique.ts : `appliquerGrilleServeur` réussi) : sans grille
 * publiée en mémoire (tests Node sans base, lecture impossible, grille en base incompatible avec le code), le calcul
 * d'avant s'applique à l'identique — et la base refuse de toute façon un devis hors de sa grille active.
 */
export const GRILLE_PUBLIEE_UNIQUE = true as boolean;

/** GRILLE-H-1 : vrai quand la grille en mémoire est la grille ACTIVE lue en base (posé par grilleDynamique.ts seulement). */
let grillePublieeAppliquee = false;
/** Réservé à grilleDynamique.ts (application réussie de la grille active de la base ; instantané / restauration). */
export function definirGrillePubliee(v: boolean): void {
  grillePublieeAppliquee = v;
}
/** La grille en mémoire est-elle la grille active lue en base ? */
export function grillePublieeEnVigueur(): boolean {
  return grillePublieeAppliquee;
}

/**
 * Version de la grille. À monter à chaque changement de prix (format AAAA-MM-lettre).
 * TARIFS-ADMIN (11/12/2026) : valeur du CODE au démarrage ; remplacée par la version ACTIVE en base dès que
 * grilleDynamique.ts a appliqué la grille publiée (prix modifiables depuis Administration › Tarifs).
 */
export let VERSION_GRILLE: string = GRILLE_2026_12_H_ACTIVE ? VERSION_GRILLE_H : GRILLE_2026_12_D_ACTIVE ? VERSION_GRILLE_D : '2026-12-c';

/** Réservé à grilleDynamique.ts (liaison ES vivante : les modules qui importent VERSION_GRILLE voient la nouvelle valeur). */
export function definirVersionGrille(version: string): void {
  VERSION_GRILLE = version;
}

/**
 * PARCOURS-INTEGRATION-7 : prix de la grille 2026-12-b (PUBLIÉE) que 2026-12-c a changés. Mêmes valeurs que
 * grille-2026-12-b.ts (PRIX_FIGES_B_*, testé) : sert aux grilles figées construites sur 2026-12-b (2026-12-c-m07,
 * 2026-12-f, 2026-12-g), qui ne doivent changer ni de contenu ni d'empreinte.
 */
export const PRIX_FIGES_2026_12_B = {
  actes: { film_60s: 1490, film_sup: 990, pack_lancement: 3290 } as Readonly<Record<string, number>>,
  modules: { M15: 1490 } as Readonly<Record<string, number>>,
  packs: { commercialisation: 3390 } as Readonly<Record<string, number>>,
} as const;

/**
 * PARCOURS-INTEGRATION-7 : copie PROFONDE (structuredClone) des valeurs du CODE, prix figés éventuellement remplacés.
 * Indépendante du catalogue en mémoire : grilleDynamique.ts (Administration › Tarifs) modifie les objets de
 * MODULES_MISSION, PACKS_MISSION, ACTES_EUROS… EN PLACE ; une grille figée ne doit jamais les partager.
 */
function copieFigee<T extends { code: string; prixHT: number }>(l: readonly T[], prix: Readonly<Record<string, number>> = {}): T[] {
  return l.map((x) => {
    const c = structuredClone(x);
    if (prix[c.code] != null) c.prixHT = prix[c.code];
    return c;
  });
}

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
  { code: 'film_60s', famille: 'studio', libelle: 'Film 60 s 4K', prixHT: 149, detail: 'Storyboard, musique libre de droits, 1 reprise' },
  { code: 'visite_6_mois', famille: 'studio', libelle: 'Visite virtuelle 6 mois', prixHT: 1490, detail: '100 h de visite incluses' },
  { code: 'pack_lancement', famille: 'studio', libelle: 'Pack lancement commercial', prixHT: 2049, detail: '5 images 4K + film 60 s + visite virtuelle 6 mois' },
  { code: 'image_sup', famille: 'studio_depassement', libelle: 'Image 4K supplémentaire (abonnés)', prixHT: 49 },
  { code: 'film_sup', famille: 'studio_depassement', libelle: 'Film 60 s supplémentaire (abonnés)', prixHT: 99 },
  { code: 'visite_sup', famille: 'studio_depassement', libelle: 'Visite supplémentaire 6 mois, 50 h (abonnés)', prixHT: 690 },
  { code: 'heure_visite_abonne', famille: 'studio_depassement', libelle: 'Heure de visite au-delà (abonnés)', prixHT: 5 },
  { code: 'heure_visite', famille: 'studio_depassement', libelle: "Heure de visite au-delà (à l'acte)", prixHT: 6 },
  // D-MC9 : le « rapport de faisabilité d'une parcelle » est le Pack express de la mission (M01 + M03 + M04).
  { code: 'rapport_faisabilite_parcelle', famille: 'rapport', libelle: "Rapport de faisabilité d'une parcelle (PDF)", prixHT: 29, detail: 'Pack express : parcelle, PLU, risques' },
  { code: 'analyse_particulier_unite', famille: 'particulier', libelle: "Analyse express d'un bien (particulier)", prixHT: 4.9 },
];

/** PARCOURS-INTEGRATION-7 : actes de la grille de production 2026-12-c (valeurs du code, copie figée). */
export const ACTES_2026_12_C: readonly ActeEuros[] = copieFigee(ACTES_EUROS);
/** PARCOURS-INTEGRATION-7 : actes de la grille 2026-12-b (copie figée, anciens prix du film et du pack lancement). */
export const ACTES_2026_12_B: readonly ActeEuros[] = copieFigee(ACTES_EUROS, PRIX_FIGES_2026_12_B.actes);

/** Valeurs du CODE des actions IA (les clés définissent les codes ; les valeurs servent de repli). */
const ACTES_JETONS_DU_CODE = {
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
export type CodeActeJetons = keyof typeof ACTES_JETONS_DU_CODE;

/**
 * Actions IA débitées en jetons (affichage : actionCosts.ts ; débit serveur : featureBilling.ts TARIFS).
 * TARIFS-ADMIN : modifiable en place par grilleDynamique.ts (prix publiés depuis l'administration).
 */
export const ACTES_JETONS: Record<CodeActeJetons, number> = { ...ACTES_JETONS_DU_CODE };

/** Libellés des actions IA dans le catalogue (par défaut le code, comme dans les grilles déjà publiées). Modifiables. */
export const ACTES_JETONS_LIBELLES: Record<CodeActeJetons, string> = Object.fromEntries(
  Object.keys(ACTES_JETONS_DU_CODE).map((c) => [c, c]),
) as Record<CodeActeJetons, string>;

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
 * PARCOURS-INTEGRATION-7 : liste du CODE de la grille de production 2026-12-c (celle de main) ; les grilles figées en
 * dérivent par copie (MODULES_MISSION_2026_12_C, MODULES_MISSION_2026_12_B) pour ne plus dépendre de la grille active.
 */
const MODULES_MISSION_DU_CODE: ModuleMission[] = [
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
  // GRILLE-K-1 : dépendance par DÉFAUT (grilles a à j, grilles figées). La grille 2026-12-k (migration structurelle) porte
  // M07 obligatoire au lieu de M09 : variante reconnue (grille-2026-12-k.ts), appliquée quand c'est la grille active.
  { code: 'M12b', libelle: 'DPGF', groupe: 'economie', prixHT: 149, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M09'), co('M11')] },
  { code: 'M13', libelle: 'Bilan promoteur', groupe: 'economie', prixHT: 39, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M06'), su('M12a', 'ratio'), su('M05', 'saisie')] },
  { code: 'M13b', libelle: 'Trésorerie et TRI', groupe: 'economie', prixHT: 29, statutOffre: 'bientot', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M13')] },
  { code: 'M14', libelle: 'Perspective photoréaliste', groupe: 'visuels', prixHT: 149, unite: 'vue', paliers: [{ quantite: 5, prixHT: 590 }], statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07')] },
  { code: 'M15', libelle: 'Film 60 s', groupe: 'visuels', prixHT: 149, statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07'), co('M14')] },
  { code: 'M16', libelle: 'Visite virtuelle 360° (6 mois)', groupe: 'visuels', prixHT: 1490, statutOffre: 'bientot', nature: 'rendu', executant: 'worker', mentionProfessionnel: false, dependances: [ob('M07')] },
  { code: 'M17', libelle: 'Dossier banque', groupe: 'documents', prixHT: 0, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: true, dependances: [ob('M13'), ob('M05'), ob('M03'), ob('M04'), co('M13b')] },
  { code: 'M18', libelle: 'Brochure commerciale (hors images)', groupe: 'documents', prixHT: 0, statutOffre: 'disponible', nature: 'calcul', executant: 'edge', mentionProfessionnel: false, dependances: [ob('M06'), co('M05'), co('M14'), co('M08')] },
  { code: 'M19', libelle: 'Pièces préparatoires au permis', groupe: 'documents', prixHT: 290, statutOffre: 'bientot', nature: 'calcul', executant: 'moteur', mentionProfessionnel: true, dependances: [ob('M08'), ob('M03'), ob('M10'), co('M14')] },
];

/** PARCOURS-INTEGRATION-7 : modules de la grille de production 2026-12-c (copie figée : base de 2026-12-h). */
export const MODULES_MISSION_2026_12_C: readonly ModuleMission[] = copieFigee(MODULES_MISSION_DU_CODE);
/**
 * GRILLE-UNIQUE-1 : liste FIGÉE de 2026-12-b, pour que 2026-12-c-m07, 2026-12-f et 2026-12-g ne dépendent pas de la grille
 * active. PARCOURS-INTEGRATION-7 : copie du code avec l'ancien prix du film (PRIX_FIGES_2026_12_B).
 */
export const MODULES_MISSION_2026_12_B: readonly ModuleMission[] = copieFigee(MODULES_MISSION_DU_CODE, PRIX_FIGES_2026_12_B.modules);

/**
 * Modules de la grille active : ceux du code (2026-12-c, MÊMES objets que main) tant que GRILLE_2026_12_H_ACTIVE et
 * GRILLE_2026_12_D_ACTIVE valent false. Activée, une grille candidate est COPIÉE (structuredClone) : l'administration
 * peut alors modifier ses objets en place sans toucher aux copies figées.
 */
export const MODULES_MISSION: readonly ModuleMission[] = GRILLE_2026_12_H_ACTIVE
  ? structuredClone(construireGrilleH(MODULES_MISSION_2026_12_C, [], OPTIONS_GRILLE_H).modules)
  : GRILLE_2026_12_D_ACTIVE
  ? structuredClone(modulesGrilleD(MODULES_MISSION_2026_12_C, OPTION_M07_D))
  : MODULES_MISSION_DU_CODE;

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

/** Packs du CODE de la grille de production 2026-12-c (PARCOURS-INTEGRATION-7 : copies figées ci-dessous). */
const PACKS_MISSION_DU_CODE: PackMission[] = [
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
    prixHT: 2129,
    statutOffre: 'bientot',
  },
];

/** PARCOURS-INTEGRATION-7 : packs de la grille de production 2026-12-c (copie figée : base de 2026-12-h). */
export const PACKS_MISSION_2026_12_C: readonly PackMission[] = copieFigee(PACKS_MISSION_DU_CODE);
/** GRILLE-UNIQUE-1 : packs FIGÉS de 2026-12-b (PARCOURS-INTEGRATION-7 : copie du code, Commercialisation à 3 390 €). */
export const PACKS_MISSION_2026_12_B: readonly PackMission[] = copieFigee(PACKS_MISSION_DU_CODE, PRIX_FIGES_2026_12_B.packs);

/** Packs de la grille active : ceux du code (2026-12-c, mêmes objets que main) tant que les grilles candidates sont inactives. */
export const PACKS_MISSION: readonly PackMission[] = GRILLE_2026_12_H_ACTIVE
  ? structuredClone(construireGrilleH(MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_C, OPTIONS_GRILLE_H).packs)
  : GRILLE_2026_12_D_ACTIVE
  ? structuredClone(packsGrilleD(MODULES_MISSION, PACKS_MISSION_2026_12_C, OPTION_M07_D))
  : PACKS_MISSION_DU_CODE;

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
  /** Actes en euros de CETTE grille (facultatif : par défaut ACTES_EUROS). Sert à figer une grille publiée (2026-12-b). */
  readonly actes?: readonly ActeEuros[];
  /** TARIFS-ADMIN : abonnements et paramètres de CETTE grille (par défaut ceux de ce fichier ; [] pour 2026-12-b). */
  readonly abonnements?: readonly Abonnement[];
  readonly parametres?: readonly Parametre[];
}

/** La grille ACTIVE : celle de ce fichier (VERSION_GRILLE, MODULES_MISSION, PACKS_MISSION). */
export function grilleActive(): GrilleMission {
  return { version: VERSION_GRILLE, modules: MODULES_MISSION, packs: PACKS_MISSION };
}

/**
 * GRILLE-UNIQUE-1 : la grille unique 2026-12-h. PARCOURS-INTEGRATION-7 : construite sur la grille de PRODUCTION 2026-12-c
 * FIGÉE (modules, packs, actes, abonnements et paramètres : copies du code) : même contenu (même empreinte) qu'elle soit
 * active ou non, et quels que soient les prix publiés depuis l'administration. `options` : pour mesurer l'option M14
 * (raccord IMAGES-MISSION-1) sans la publier.
 */
export function grilleH(options: OptionsGrilleH = OPTIONS_GRILLE_H): GrilleMission {
  return {
    ...construireGrilleH(MODULES_MISSION_2026_12_C, PACKS_MISSION_2026_12_C, options),
    actes: ACTES_2026_12_C,
    abonnements: ABONNEMENTS_2026_12_C,
    parametres: PARAMETRES_2026_12_C,
  };
}

/**
 * GRILLE-UNIQUE-1 : la grille unique est-elle la grille active ? (choix de la grille d'un NOUVEAU devis)
 * GRILLE-H-1 : aussi quand GRILLE_PUBLIEE_UNIQUE est vrai ET qu'une grille publiée (lue en base) est en mémoire — la grille
 * unique est alors la grille PUBLIÉE (version active, ex. 2026-12-e).
 */
export function grilleUniqueActive(): GrilleMission | undefined {
  return GRILLE_2026_12_H_ACTIVE || (GRILLE_PUBLIEE_UNIQUE && grillePublieeAppliquee) ? grilleActive() : undefined;
}

// ── Catalogue complet, canonique, empreinte ─────────────────────────────────

export type GenreCatalogue = 'pack_jetons' | 'acte_euros' | 'acte_jetons' | 'module_mission' | 'pack_mission' | 'abonnement' | 'parametre';

// ── Abonnements et paramètres (TARIFS-ADMIN, 11/12/2026) ──────────────────────
// Prix des formules (plateforme, Studio 3D, API) et remises, modifiables depuis Administration › Tarifs comme le reste.
// Les textes des cartes tarifaires (src/lib/billing/grille.ts, src/lib/api/catalogueApi.ts) en sont déduits.

export type FamilleAbonnement = 'plateforme' | 'studio' | 'api';

export interface Abonnement {
  code: string;
  famille: FamilleAbonnement;
  libelle: string;
  /** Prix mensuel HT sans engagement (0 = gratuit). */
  prixMensuelHT: number;
  /** Prix mensuel HT équivalent en engagement annuel (null : sans objet). */
  prixMensuelAnnuelHT: number | null;
  /** Plateforme : jetons IA inclus chaque mois. */
  jetonsMensuels?: number;
  /** API : crédits inclus chaque mois. */
  credits?: number;
  /** API : prix HT de 1 000 crédits de recharge. */
  rechargeParMilleHT?: number;
}

export const ABONNEMENTS: readonly Abonnement[] = [
  { code: 'basique', famille: 'plateforme', libelle: 'Découverte', prixMensuelHT: 0, prixMensuelAnnuelHT: null, jetonsMensuels: 0 },
  { code: 'avance', famille: 'plateforme', libelle: 'Indépendant', prixMensuelHT: 49, prixMensuelAnnuelHT: 39, jetonsMensuels: 200 },
  { code: 'pro', famille: 'plateforme', libelle: 'Pro', prixMensuelHT: 149, prixMensuelAnnuelHT: 129, jetonsMensuels: 800 },
  { code: 'studio_essentiel', famille: 'studio', libelle: 'Essentiel', prixMensuelHT: 390, prixMensuelAnnuelHT: null },
  { code: 'studio_pro', famille: 'studio', libelle: 'Pro', prixMensuelHT: 1190, prixMensuelAnnuelHT: null },
  { code: 'studio_entreprise', famille: 'studio', libelle: 'Entreprise', prixMensuelHT: 2990, prixMensuelAnnuelHT: null },
  { code: 'api_starter', famille: 'api', libelle: 'Starter', prixMensuelHT: 49, prixMensuelAnnuelHT: 39, credits: 10_000, rechargeParMilleHT: 5.9 },
  { code: 'api_growth', famille: 'api', libelle: 'Growth', prixMensuelHT: 149, prixMensuelAnnuelHT: 119, credits: 50_000, rechargeParMilleHT: 3.5 },
  { code: 'api_scale', famille: 'api', libelle: 'Scale', prixMensuelHT: 499, prixMensuelAnnuelHT: 400, credits: 250_000, rechargeParMilleHT: 2.4 },
];

export interface Parametre {
  code: string;
  libelle: string;
  valeur: number;
  unite: 'pct';
}

/** Remises du Studio 3D, en %. */
export const PARAMETRES: readonly Parametre[] = [
  { code: 'studio_remise_abonnes_pct', libelle: 'Studio 3D — remise des abonnés Pro', valeur: 15, unite: 'pct' },
  { code: 'studio_remise_annuelle_pct', libelle: 'Studio 3D — remise du paiement annuel', valeur: 10, unite: 'pct' },
  { code: 'studio_offre_pilote_pct', libelle: 'Studio 3D — remise de l’offre pilote (pack lancement)', valeur: 40, unite: 'pct' },
];

/** PARCOURS-INTEGRATION-7 : abonnements et paramètres de la grille de production 2026-12-c (copies figées : base de 2026-12-h). */
export const ABONNEMENTS_2026_12_C: readonly Abonnement[] = structuredClone(ABONNEMENTS) as Abonnement[];
export const PARAMETRES_2026_12_C: readonly Parametre[] = structuredClone(PARAMETRES) as Parametre[];

/** Abonnement d'un code (lève une erreur si inconnu : grille désynchronisée). */
export function abonnement(code: string): Abonnement {
  const a = ABONNEMENTS.find((x) => x.code === code);
  if (!a) throw new Error(`Abonnement absent du catalogue : ${code}`);
  return a;
}

/** Valeur d'un paramètre (lève une erreur si inconnu). */
export function parametre(code: string): number {
  const p = PARAMETRES.find((x) => x.code === code);
  if (!p) throw new Error(`Paramètre absent du catalogue : ${code}`);
  return p.valeur;
}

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
  for (const a of grille.actes ?? ACTES_EUROS) {
    lignes.push({
      genre: 'acte_euros', code: a.code, libelle: a.libelle, prix_ht_eur: a.prixHT, prix_jetons: jetonsDepuisEur(a.prixHT),
      jetons_credites: null, statut_offre: 'disponible', details: a.detail ? { famille: a.famille, detail: a.detail } : { famille: a.famille },
    });
  }
  for (const [code, jetons] of Object.entries(ACTES_JETONS)) {
    lignes.push({
      genre: 'acte_jetons', code, libelle: ACTES_JETONS_LIBELLES[code as CodeActeJetons] ?? code, prix_ht_eur: eurDepuisJetons(jetons), prix_jetons: jetons,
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
  for (const a of grille.abonnements ?? ABONNEMENTS) {
    lignes.push({
      genre: 'abonnement', code: a.code, libelle: a.libelle, prix_ht_eur: a.prixMensuelHT, prix_jetons: jetonsDepuisEur(a.prixMensuelHT),
      jetons_credites: null, statut_offre: 'disponible',
      details: { famille: a.famille, prix_annuel_mensuel_ht: a.prixMensuelAnnuelHT, jetons_mensuels: a.jetonsMensuels, credits: a.credits, recharge_par_mille_ht: a.rechargeParMilleHT },
    });
  }
  for (const p of grille.parametres ?? PARAMETRES) {
    lignes.push({
      genre: 'parametre', code: p.code, libelle: p.libelle, prix_ht_eur: 0, prix_jetons: 0, jetons_credites: null, statut_offre: 'disponible',
      details: { valeur: p.valeur, unite: p.unite },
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
