// supabase/functions/copilot-chat/agent/mission-carte.ts
// =============================================================================
// CONFIG-1 — Outil de l'agent `mission_carte` : proposer une mission à la carte DANS le chat (configurateur), lire la
// sélection (devis recalculé par le code), puis — après la validation EXPLICITE de l'utilisateur, lue dans son message —
// exécuter module par module.
//
// INTERRUPTEUR : COPILOT_MISSION_CARTE=actif (ÉTEINT par défaut). Éteint, l'outil n'est PAS dans TOOLS : ce que voit
// le modèle (golden T0.4) et le registre (registre.json) sont inchangés.
//
// Deux modes :
//   · RÉEL (MISSION-CARTE-2) : `deps.reel` fourni par index.ts quand l'interrupteur est allumé — solde de credit_accounts,
//     port Supabase (RPC MC-0, _shared/mission-carte/port-supabase.ts), exécutants branchés sur les moteurs existants
//     (agent/mission-carte-reels.ts), pré-vol des services, délai par module et durée maximale ;
//   · SIMULATION (CONFIG-1) : sans `deps.reel` — modules FICTIFS (simulation.ts), port EN MÉMOIRE ; tests et démonstration.
// =============================================================================

import { grilleUniqueActive, moduleMission, packMission } from '../../_shared/billing/catalogue.ts';
// MISSION-ECARTS-1 (point 1) : modules nommés dans le message reçu → cochés au configurateur (visuels seulement si nommés).
import { CODES_VISUELS, modulesNommesDansMessage, noteModulesNommes, selectionNommee } from './modules-demandes.ts';
import type { Bloc, BlocConfigurateurMission, ChoixUniteMission, MessageBlocs, ModuleImpossible } from '../../_shared/conversation/blocs.ts';
import {
  PACK_PAR_DEFAUT, blocConfigurateur, devisDeSelection, lireValidation, selectionDuPack,
  type ValidationMission,
} from '../../_shared/mission-carte/configurateur.ts';
import { missionCarteActive } from '../../_shared/config/interrupteurs-figes.ts';
import {
  PortFacturationMemoire, executerMission, reprendreMission, type Executeurs, type PortFacturationMission, type Prealable, type RapportExecution, type ResultatModule,
} from '../../_shared/mission-carte/execution.ts';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { DevisMission } from '../../_shared/billing/mission.ts';
import {
  CHAMP_HAUTEUR_SAISIE, CHAMP_PRIX_SAISI, CHAMP_PROJET_BATI, QUESTION_HAUTEUR, QUESTION_PROJET_BATI, TEXTE_TERRAIN_BATI, programmeConfirme,
  type HauteurSaisie, type ProjetBati, type ReponseMission,
  // MISSION-M06-1 (interrupteur COPILOT_MISSION_M06_QUESTION, éteint par défaut) : règles déclarées ou « je ne sais pas ».
  CHAMP_REGLES_DECLAREES, EXEMPLE_REGLES_M06, QUESTION_REGLES_M06, m06QuestionActif, type ReglesDeclarees,
  // M06-NIVEAUX-1 : question de l'emprise seule (hauteur lue par Mimmoza, emprise non lue).
  EXEMPLE_EMPRISE_M06, estQuestionEmpriseM06,
  // MIXITE-SUITE-1 (interrupteur COPILOT_URBA_MIXITE, éteint par défaut) : prix payé par le bailleur social (M13).
  CHAMP_PRIX_BAILLEUR, EXEMPLE_PRIX_BAILLEUR, QUESTION_PRIX_BAILLEUR, urbaMixiteSaisieActive, type PrixBailleurSaisi,
} from './mission-carte-saisie.ts';
import { MARQUE_FICTIF, executeursFictifs } from '../../_shared/mission-carte/simulation.ts';
import { blocsDuRapport } from '../../_shared/mission-carte/recapitulatif.ts';
import { noteCouvertures } from '../../_shared/mission-carte/couverture.ts';
import { projetMissionDuRapport } from './mission-carte-documents.ts';
// TOUT-EN-LIGNE-1 : carte de la maquette proposée par M07 (présente seulement si M07 « maquette » a été livré).
import { carteMaquetteDuRapport } from './mission-m07-maquette.ts';
// MULTI-PARCELLES-1 (interrupteur COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut) : plusieurs parcelles dans le terrain.
import { MAX_PARCELLES_UNITE, MENTION_UF, lireReferencesCadastrales, multiParcellesActif } from '../../_shared/mission-carte/unite-fonciere.ts';
// M01-COMMUNE-1 (interrupteur COPILOT_M01_COMMUNE_GARDEE, éteint par défaut) : terrain STRUCTURÉ (idu / parcel_ids).
import { idusStructures, m01CommuneGardeeActif, terrainDepuisIdus } from '../../_shared/mission-carte/commune-gardee.ts';
// FACE-UNIQUE-1 (interrupteur COPILOT_MISSION_FACE_UNIQUE, éteint par défaut) : seule porte d'étude d'un terrain, mode quick.
import { faceUniqueActive } from './face-unique.ts';
// PARCOURS-INTEGRATION-1 : mission en tâche de fond (COPILOT_MISSION_ASYNC, éteint par défaut ; `reel.fond` absent sinon).
import { sortieMissionDeFond, type IssueFond } from '../../_shared/mission-file/fond.ts';
// BANQUE-DECLENCHEMENT-1 : document demandé dans le message reçu (M17 / M18) → coché au configurateur avec ses prérequis.
import { documentsDuContexte, selectionDocumentMission } from './document-mission.ts';
// MISSION-UX-1 (D-MF-2) : « Ajouter ce module » (contexte du tour `mission_carte_commande`, posé par index.ts seulement
// interrupteurs COPILOT_M07_LIVRABLES_ACHETES et COPILOT_MISSION_CARTE allumés ; absent : calcul d'avant, identique).
import { commandeDuContexte, selectionCommandeModule } from './commande-module.ts';
// MISSION-M07-1 (interrupteur COPILOT_MISSION_M07, éteint par défaut ; `reel.m07` absent sinon) : grille 2026-12-c-m07.
import { CODE_M07, VERSION_GRILLE_M07, grilleM07 } from '../../_shared/billing/grille-m07.ts';
// FILM-MISSION-1 (interrupteur COPILOT_MISSION_FILM, éteint par défaut ; `reel.film` absent sinon) : grille 2026-12-f.
import { CODE_M15, VERSION_GRILLE_FILM, grilleFilm } from '../../_shared/billing/grille-film.ts';
// FILM-L5-1 (lot L5) : scénario du film choisi au devis (présent seulement via `reel.film.scenarios`).
import type { CandidatScenarioFilm } from './mission-film.ts';
import { saisieDuScenario } from './mission-film.ts';
// MISSION-IMAGES-1 : bons des rendus lancés depuis la maquette, joints à la carte de M07.
import { bonsDuRapport, carteAvecBons, noteRendusMaquette } from './mission-rendus-maquette.ts';
// FILM-PONT-ATELIER-1 (D-FM-2) : version de l'Atelier 3D choisie au devis (présent seulement via `reel.film.versions`).
import {
  RAISON_SANS_VERSION_ATELIER, RAISON_VERSIONS_ILLISIBLES, choisirVersionAtelier, versionsAtelierDevis, type VersionAtelier,
  // PARCOURS-INTEGRATION-6 : entrée « Maquette produite par M07 (à venir) » (COPILOT_M07_VERSION_ATELIER).
  CLE_VERSION_ATELIER_M07, ENTREE_VERSION_M07_DEVIS, LIBELLE_VERSION_ATELIER_M07, VERSIONS_ATELIER_MAX,
} from '../../_shared/mission-file/versionsAtelier.ts';
import { VERSION_N_M07 } from '../../_shared/mission-file/versionM07.ts';
// IMAGES-MISSION-1 (interrupteur COPILOT_MISSION_IMAGES, éteint par défaut ; `reel.images` absent sinon) : grille 2026-12-g,
// vues de M14 choisies au devis.
import { CODE_M14, VERSION_GRILLE_IMAGES, grilleImages } from '../../_shared/billing/grille-images.ts';
import type { VueImageDevis } from '../../_shared/conversation/blocs.ts';
import { quantitesDeValidation } from '../../_shared/mission-carte/configurateur.ts';
import { m13DepuisM12aActif } from '../../_shared/mission-carte/sans-amont.ts';
import { choixVuesImages } from './mission-images.ts';
// CARTE-FONCIER-1 (interrupteur COPILOT_CARTE_PRIX_FONCIER, éteint par défaut) : prix d'acquisition du foncier au configurateur.
import {
  PROPRIETE_PRIX_ACQUISITION, avecPrixFoncier, cartePrixFoncierActif, notePrixFoncier, prixFoncierPrerempli, saisiePrixFoncier,
} from './carte-prix-foncier.ts';
import type { PrixFoncierDevis } from '../../_shared/conversation/blocs.ts';
// CARTE-PROGRAMME-1 (interrupteur COPILOT_CARTE_PROGRAMME, éteint par défaut) : nombre de logements souhaité et marge cible.
import {
  PROPRIETES_PROGRAMME_SOUHAITE, avecProgrammeSouhaite, carteProgrammeActif, noteProgrammeSouhaite, programmeSouhaiteDeValidation,
  programmeSouhaitePrerempli, saisieProgrammeSouhaite,
} from './carte-programme.ts';
import type { ProgrammeSouhaiteDevis } from '../../_shared/conversation/blocs.ts';

export const OUTIL_MISSION_CARTE = 'mission_carte';

export const OUTIL_MISSION_CARTE_DEF = {
  name: OUTIL_MISSION_CARTE,
  description:
    'Mission à la carte dans le chat (pas de nouvel écran). « proposer » : affiche le configurateur (modules à cocher, ' +
    'dépendances, prix en jetons du catalogue Mimmoza, total calculé par le code) pour l’adresse donnée, pack Faisabilité ' +
    'coché par défaut. « devis » : recalcule le devis d’une liste de modules (codes M01…). « valider » : à appeler ' +
    'UNIQUEMENT quand le message de l’utilisateur porte la validation explicite du configurateur (bouton « Valider la ' +
    'mission » puis confirmation) ; le serveur relit la sélection dans ce message, recalcule le devis et exécute module ' +
    'par module. N’annonce jamais un prix ou un total qui ne vient pas de cet outil.',
  input_schema: {
    type: 'object' as const,
    properties: {
      operation: { type: 'string', enum: ['proposer', 'devis', 'valider'], description: 'proposer | devis | valider' },
      adresse: { type: 'string', description: 'Adresse du terrain donnée par l’utilisateur (proposer).' },
      pack: { type: 'string', enum: ['faisabilite', 'express'], description: 'Pack coché au départ (défaut : faisabilite).' },
      modules: { type: 'array', items: { type: 'string' }, description: 'Codes des modules (devis), ex. ["M01","M05"].' },
    },
    required: ['operation'],
  },
  available_in_modes: ['advanced', 'report'] as Array<'quick' | 'advanced' | 'report'>,
};

/**
 * FACE-UNIQUE-1 (COPILOT_MISSION_FACE_UNIQUE, éteint par défaut : définition d'avant, golden inchangé) : le configurateur
 * est la seule porte pour étudier UN terrain ou UNE assiette → offert aussi en mode quick (le mode par défaut du site),
 * description qui le dit.
 */
export const DESCRIPTION_MISSION_CARTE_FACE_UNIQUE =
  'SEULE PORTE pour étudier UN terrain ou UNE assiette de parcelles : faisabilité, mission complète, dossier, étude, ' +
  'mission à la carte (plusieurs terrains à trouver ou comparer : proposer_mission, prospection). ' + OUTIL_MISSION_CARTE_DEF.description;

/** Outils ajoutés à TOOLS : AUCUN quand l'interrupteur est éteint. */
export function outilsMissionCarte(lire: (k: string) => string | undefined): typeof OUTIL_MISSION_CARTE_DEF[] {
  if (!missionCarteActive(lire)) return [];
  // MULTI-PARCELLES-1 (COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut : définition d'avant, golden inchangé).
  // M01-COMMUNE-1 (COPILOT_M01_COMMUNE_GARDEE, éteint par défaut : définition d'avant, golden inchangé) : idu / parcel_ids.
  const multi = multiParcellesActif(lire), garde = m01CommuneGardeeActif(lire), face = faceUniqueActive(lire);
  // CARTE-FONCIER-1 (COPILOT_CARTE_PRIX_FONCIER, éteint par défaut : définition d'avant, golden inchangé) : prix_acquisition_eur.
  const foncier = cartePrixFoncierActif(lire);
  // CARTE-PROGRAMME-1 (COPILOT_CARTE_PROGRAMME, éteint par défaut : définition d'avant, golden inchangé) : logements, surface, marge.
  const programme = carteProgrammeActif(lire);
  if (!multi && !garde && !face && !foncier && !programme) return [OUTIL_MISSION_CARTE_DEF];
  return [{
    ...OUTIL_MISSION_CARTE_DEF,
    ...(face ? { description: DESCRIPTION_MISSION_CARTE_FACE_UNIQUE, available_in_modes: ['quick', 'advanced', 'report'] as Array<'quick' | 'advanced' | 'report'> } : {}),
    input_schema: {
      ...OUTIL_MISSION_CARTE_DEF.input_schema,
      properties: {
        ...OUTIL_MISSION_CARTE_DEF.input_schema.properties,
        ...(multi ? { adresse: { type: 'string', description: DESCRIPTION_ADRESSE_MULTI } } : {}),
        ...(garde ? PROPRIETES_TERRAIN_STRUCTURE : {}),
        ...(foncier ? PROPRIETE_PRIX_ACQUISITION : {}),
        ...(programme ? PROPRIETES_PROGRAMME_SOUHAITE : {}),
      },
    },
  }];
}

/**
 * M01-COMMUNE-1 (lot 1) — terrain STRUCTURÉ, comme proposer_mission : l'identifiant cadastral connu est passé tel quel,
 * la parcelle est lue au cadastre par son identifiant (API Carto), jamais retrouvée par le géocodage d'un texte.
 */
export const PROPRIETES_TERRAIN_STRUCTURE = {
  idu: {
    type: 'string',
    description: 'Identifiant cadastral à 14 caractères de la parcelle (ex. 64065000AI0002) dès qu’il est connu (donné par ' +
      'l’utilisateur ou rendu par un outil). Prioritaire sur `adresse` : la parcelle est lue au cadastre par cet identifiant, sans géocodage.',
  },
  parcel_ids: {
    type: 'array', items: { type: 'string' },
    description: 'Terrain de PLUSIEURS parcelles (unité foncière, 8 au plus) : identifiants cadastraux à 14 caractères de ' +
      'TOUTES les parcelles, la première = parcelle principale. Mets aussi la commune dans `adresse` (ex. « Ascain ») : elle est vérifiée.',
  },
} as const;

/** MULTI-PARCELLES-1 : description du champ `adresse` quand plusieurs parcelles sont admises. */
export const DESCRIPTION_ADRESSE_MULTI =
  'Adresse du terrain donnée par l’utilisateur (proposer). Si l’utilisateur désigne PLUSIEURS parcelles (unité foncière), ' +
  'mets ici TOUTES leurs références cadastrales, séparées par des virgules, telles qu’il les a données (identifiants à 14 ' +
  'caractères, ou « section AI n° 2, 3 et 5 à Ascain », ou plusieurs sections « AI 2 et AK 14 à Ascain ») : n’en retire ' +
  'aucune, n’en ajoute aucune, 8 parcelles au plus.';

const RE_MISSION = /\b(mission|dossier complet|pack|faisabilit[ée]|configurateur|devis|à la carte|a la carte)\b/i;
/** Le tour parle d'une mission à la carte, ou porte la validation du configurateur. Toujours faux si l'interrupteur est éteint. */
export function missionCartePertinente(textes: readonly string[], lire: (k: string) => string | undefined): boolean {
  if (!missionCarteActive(lire)) return false;
  return textes.some((t) => typeof t === 'string' && ((t.includes('```mimmoza-action') && lireValidation(t) !== null) || RE_MISSION.test(t)));
}

/** Consigne du tour quand le message porte la validation explicite (sinon null). */
export function consigneMissionCarte(validation: ValidationMission | null): string | null {
  if (!validation) return null;
  return `VALIDATION DE MISSION (clic « Valider la mission » puis confirmation explicite dans le configurateur, ${validation.selection.length} module(s), ` +
    `${validation.totalJetons} jetons) : appelle l’outil ${OUTIL_MISSION_CARTE} avec operation « valider », sans redemander d’accord ni de prix. ` +
    'Ne recopie aucun montant de mémoire : restitue ceux de l’outil.';
}

/** Validation explicite portée par le message reçu (posée dans le contexte du tour par index.ts). */
export const actionMissionDuMessage = (texte: string): ValidationMission | null => lireValidation(texte);

/**
 * MISSION-CARTE-2 — mode RÉEL (fourni par index.ts quand l'interrupteur est allumé) : solde lu dans credit_accounts,
 * port de facturation Supabase (RPC MC-0), exécutants branchés sur les moteurs existants, pré-vol des services.
 * Absent : SIMULATION de CONFIG-1 (données fictives, port en mémoire) — tests et démonstration seulement.
 */
export interface ModeReelMissionCarte {
  /** Identité VÉRIFIÉE (JWT du chat) ; null → refus, rien n'est lancé ni débité. */
  readonly userId: string | null;
  lireSolde(): Promise<number | null>;
  creerPort(v: ValidationMission): PortFacturationMission;
  executeurs(v: ValidationMission): Executeurs;
  /** Modules impossibles sur ce serveur (service non branché) : retirés du devis, au configurateur comme à la validation. */
  readonly impossibles: readonly ModuleImpossible[];
  /** Délai d'un module et durée maximale de la mission (horloge murale de la fonction). */
  readonly delaiModuleMs?: number;
  readonly dureeMaxMs?: number;
  /** BANQUE-DECLENCHEMENT-1 phase 2 : préalables des modules (M13 : prix du neuf « élargir puis demander »). */
  prealables?(v: ValidationMission): Partial<Record<CodeModule, Prealable>>;
  /**
   * MULTI-PARCELLES-1 (interrupteur COPILOT_MISSION_MULTI_PARCELLES, éteint par défaut : absent) : récapitulatif des
   * parcelles quand le terrain en désigne plusieurs, affiché AVANT le configurateur ; null : une seule parcelle ou adresse.
   */
  recapParcelles?(terrain: string): Promise<{ bloc: Bloc; note: string; donnees?: Record<string, unknown>; choix?: ChoixUniteMission } | null>;
  /** Phase 2 : rattache la mission de l'utilisateur en attente de réponse (null si aucune). */
  rattacher?(filtre?: { champ?: string; cle?: string }): Promise<{ port: PortFacturationMission; reprise: Record<string, unknown>; executeurs: Executeurs } | null>;
  /**
   * PARCOURS-INTEGRATION-1 : mode « tâche de fond » (fourni par `avecMissionDeFond`, interrupteur COPILOT_MISSION_ASYNC).
   * Absent : exécution synchrone existante, inchangée.
   */
  /**
   * MISSION-M07-1 : présent SEULEMENT quand COPILOT_MISSION_M07=actif (fourni par `avecMissionM07`). Une sélection qui
   * contient M07 est alors chiffrée dans la grille candidate 2026-12-c-m07 (M07 ouvert, prix inchangés) ; `raisonImpossible`
   * non nulle → M07 « impossible ici » (tâche de fond, moteur ou cœur de projet non branchés : jamais vendu pour rien).
   */
  readonly m07?: {
    readonly raisonImpossible: string | null;
    /**
     * PARCOURS-INTEGRATION-6 : présent (true) SEULEMENT quand COPILOT_M07_VERSION_ATELIER=actif (`avecMissionM07`) : M07
     * écrira sa maquette comme version de l'Atelier → le choix de version de M14 / M15 propose « Maquette produite par
     * M07 (à venir) » (clé `va1-m07`, saisie `version_n: 'm07'`). Absent : calcul d'avant, à l'identique.
     */
    readonly versionAtelier?: true;
  };
  /**
   * FILM-MISSION-1 : présent SEULEMENT quand COPILOT_MISSION_FILM=actif (fourni par `avecMissionFilm`). Une sélection qui
   * contient M15 est alors chiffrée dans la grille candidate 2026-12-f (M07 et M15 ouverts, prix inchangés) ;
   * `raisonImpossible` non nulle → M15 « impossible ici » avec sa raison (jamais vendu pour rien).
   */
  readonly film?: {
    readonly raisonImpossible: string | null;
    /**
     * FILM-L5-1 : scénarios proposés au devis (scénarios du chat, le premier par défaut). Présent seulement quand le choix
     * au devis est ouvert (`avecMissionFilm` avec une source) ; M15 est alors vendable et son scénario OBLIGATOIRE.
     */
    readonly scenarios?: () => Promise<readonly CandidatScenarioFilm[]>;
    /**
     * FILM-PONT-ATELIER-1 : versions enregistrées de l'Atelier 3D du projet de la conversation (plus récentes d'abord).
     * Présent seulement quand la source est branchée (`avecMissionFilm` avec `versions`) : la version à filmer est alors
     * choisie au devis (OBLIGATOIRE) ; aucune version → M15 « impossible ici ». Absent : comportement de FILM-L5-1.
     */
    readonly versions?: () => Promise<readonly VersionAtelier[]>;
    /**
     * MISSION-IMAGES-1 (COPILOT_MISSION_RENDUS_MAQUETTE) : film de la maquette de M07, lancé depuis la maquette (bon) — ni
     * scénario ni version au devis. Absent : règles d'avant (FILM-L5-1, FILM-PONT-ATELIER-1).
     */
    readonly depuisMaquette?: true;
  };
  /**
   * IMAGES-MISSION-1 : présent SEULEMENT quand COPILOT_MISSION_IMAGES=actif (fourni par `avecMissionImages`). Une sélection
   * qui contient M14 (sans M15 chiffré dans la grille du film) est alors chiffrée dans la grille candidate 2026-12-g (M07 et
   * M14 ouverts, prix inchangés), M14 × nombre de vues choisies ; `raisonImpossible` non nulle → M14 « impossible ici ».
   */
  readonly images?: {
    readonly raisonImpossible: string | null; readonly vues: readonly VueImageDevis[]; readonly vuesDefaut: readonly string[];
    /**
     * PARCOURS-INTEGRATION-5B (D-PI5-2) : même source de versions de l'Atelier que `film.versions`, branchée par
     * `avecMissionImages` (avec `versions`). Présente : la version à rendre est OBLIGATOIRE pour M14 ; aucune version → M14
     * « impossible ici » avec la consigne Atelier. Absente : règle d'avant (D-FPA-3 par la source du film, sinon rien).
     */
    readonly versions?: () => Promise<readonly VersionAtelier[]>;
    /** MISSION-IMAGES-1 (COPILOT_MISSION_RENDUS_MAQUETTE) : images de la maquette de M07, lancées depuis la maquette (bon). */
    readonly depuisMaquette?: true;
  };
  readonly fond?: {
    /**
     * MISSION-FOND-2 : `exterieur` = exécutants et préalables du mode réel COMPLET (enveloppes posées autour du mode fond :
     * M02, bons de M14 / M15, préalables de M07 / M14 / M15), comme le chemin synchrone ; absent : ceux d'avant.
     */
    lancer(v: ValidationMission, devis: DevisMission, saisies: Readonly<Record<string, unknown>>, exterieur?: { readonly executeurs: Executeurs; readonly prealables?: Partial<Record<CodeModule, Prealable>> }): Promise<IssueFond>;
    reprendre(a: {
      port: PortFacturationMission; executeurs: Executeurs; prealables?: Partial<Record<CodeModule, Prealable>>;
      saisies: Readonly<Record<string, unknown>>; remplacements?: Partial<Record<CodeModule, ResultatModule>>; cle: string;
    }): Promise<IssueFond | null>;
  };
}

export interface DependancesMissionCarte {
  maintenant?: () => number;
  nouvelId?: () => string;
  executeurs?: Executeurs;
  port?: (soldeJetons: number) => PortFacturationMission;
  reel?: ModeReelMissionCarte;
  /**
   * MULTI-PARCELLES-2 — SIMULATION seulement (sans `reel`) : récapitulatif des parcelles affiché avant le devis fictif.
   * Fourni (tests, démonstration : cadastre et zonage injectés) : il est affiché tel quel. Absent : récapitulatif LOCAL
   * (`recapParcellesSimulation` : références lues dans le texte, rien n'est lu au cadastre), seulement si
   * `multiParcelles` est vrai (défaut : interrupteur COPILOT_MISSION_MULTI_PARCELLES, éteint → sortie d'avant).
   */
  recapParcelles?(terrain: string): Promise<{ bloc: Bloc; note: string; donnees?: Record<string, unknown>; choix?: ChoixUniteMission } | null>;
  multiParcelles?: boolean;
  /** M01-COMMUNE-1 : défaut : interrupteur COPILOT_M01_COMMUNE_GARDEE (éteint : `idu` / `parcel_ids` ignorés, comme avant). */
  communeGardee?: boolean;
  /** CARTE-FONCIER-1 : défaut : interrupteur COPILOT_CARTE_PRIX_FONCIER (éteint : aucun champ, aucune saisie, comme avant). */
  prixFoncier?: boolean;
  /** CARTE-PROGRAMME-1 : défaut : interrupteur COPILOT_CARTE_PROGRAMME (éteint : aucun champ, aucune saisie, comme avant). */
  carteProgramme?: boolean;
  /** ORDRE-M12-M13-1 : défaut : interrupteur COPILOT_MISSION_M13_DEPUIS_M12A (éteint : ordre du devis d'avant). */
  ordreSubstituables?: boolean;
}

/**
 * MULTI-PARCELLES-2 — récapitulatif d'avant devis en SIMULATION, sans cadastre ni zonage (pur) : il liste les références
 * LUES dans le texte et dit ce qui n'est pas vérifié. null : moins de deux références (configurateur d'avant).
 */
export function recapParcellesSimulation(terrain: string): { bloc: Bloc; note: string; donnees?: Record<string, unknown>; choix?: ChoixUniteMission } | null {
  const refs = lireReferencesCadastrales(terrain);
  if (refs.length < 2) return null;
  const noms = refs.map((r) => (r.forme === 'idu' ? r.idu : `section ${r.section.replace(/^0/, '')} n° ${Number(r.numero)} à ${r.commune}`));
  const trop = refs.length > MAX_PARCELLES_UNITE;
  const markdown = [
    `### Parcelles désignées (${refs.length}) — SIMULATION`,
    ...noms.map((n) => `- \`${n}\``),
    trop ? `\n**${refs.length} parcelles désignées : une mission porte sur ${MAX_PARCELLES_UNITE} parcelles au plus — découpez la demande.**` : '',
    `\n**[${MARQUE_FICTIF}]** En simulation, rien n’est lu au cadastre ni au Géoportail de l’urbanisme : l’existence des parcelles, leur contenance, leur contiguïté et leur zone du PLU ne sont PAS vérifiées, et les livrables simulés sont fictifs.`,
    `En mission réelle, ce récapitulatif donne avant le devis : la contenance et la surface totale, la contiguïté mesurée sur les contours du cadastre, et la zone du PLU de chaque parcelle — avec, si l’unité est à cheval sur plusieurs zones ou n’est pas d’un seul tenant, le choix entre traiter séparément et continuer sur la parcelle de référence (réserve « ${MENTION_UF} »).`,
    '\nDans ce devis, chaque module est compté une fois pour la mission, quel que soit le nombre de parcelles.',
  ].filter(Boolean).join('\n');
  return {
    bloc: { type: 'texte', markdown, resume: `${refs.length} parcelles désignées (simulation : cadastre et zonage non lus).` },
    note: `Un récapitulatif des ${refs.length} parcelles désignées est affiché AVANT le devis : ne le recopie pas. SIMULATION : ni le cadastre ni le zonage ne sont lus, ne dis rien de la contiguïté, de la surface ou de la zone. `,
    donnees: { parcelles: noms, simulation: true },
  };
}

/**
 * MULTI-PARCELLES-UI-2 — pose le choix explicite sur le configurateur quand le récapitulatif en rend un (unité à cheval
 * sur plusieurs zones, parcelles non contiguës…). Sans choix : le bloc est rendu tel quel (même objet).
 */
function avecChoixUnite(bloc: BlocConfigurateurMission, choix: ChoixUniteMission | undefined): BlocConfigurateurMission {
  return choix ? { ...bloc, choixUnite: choix } : bloc;
}

/** Durées par défaut du mode réel (fonction Edge : ≈ 150 s d'horloge murale par requête, modèle compris). */
export const DELAI_MODULE_MS = 40_000;
export const DUREE_MAX_MISSION_MS = 95_000;

/** Solde FICTIF de la simulation (aucun solde réel n'est lu ni modifié dans ce lot). */
export const SOLDE_FICTIF_JETONS = 2000;

type Sortie = { status: 'ok' | 'error'; source: string; message?: string; data?: Record<string, unknown> };
const SOURCE = 'mission-carte (CONFIG-1)';

function message(blocs: Bloc[], projetId?: string | null): MessageBlocs {
  return { version: 1, ...(projetId ? { projetId } : {}), blocs };
}

export async function executerOutilMissionCarte(
  input: Record<string, unknown>,
  ctx: { projet_id?: unknown; mission_carte_action?: unknown; mission_carte_document?: unknown; mission_carte_reprise?: unknown; mission_carte_commande?: unknown; message_utilisateur?: unknown },
  deps: DependancesMissionCarte = {},
): Promise<Sortie> {
  const maintenant = (deps.maintenant ?? Date.now)();
  const projetId = typeof ctx.projet_id === 'string' ? ctx.projet_id : null;
  const nouvelId = deps.nouvelId ?? (() => `mc-${crypto.randomUUID()}`);
  const operation = input.operation;
  let adresseBrute = typeof input.adresse === 'string' && input.adresse.trim() ? input.adresse.trim().slice(0, 200) : null;
  // M01-COMMUNE-1 (lot 1, interrupteur éteint : rien n'est lu, calcul d'avant) : `idu` / `parcel_ids` fournis → le terrain
  // de la mission devient « IDU, IDU à <commune nommée> » : M01 lit ces identifiants au cadastre, sans géocodage du texte.
  if ((operation === 'proposer' || operation === 'devis') && (deps.communeGardee ?? m01CommuneGardeeActif())) {
    const st = idusStructures(input, MAX_PARCELLES_UNITE);
    if (st.invalides.length || st.trop) {
      return {
        status: 'error', source: deps.reel ? 'mission-carte' : SOURCE,
        message: (st.invalides.length ? `Identifiant(s) cadastral(aux) illisible(s) : ${st.invalides.join(', ')} (14 caractères attendus, ex. 64065000AI0002). ` : '') +
          (st.trop ? `${st.idus.length} parcelles : une mission porte sur ${MAX_PARCELLES_UNITE} parcelles au plus. ` : '') +
          'Rien n’est affiché ni débité : corrige les identifiants (ou demande-les à l’utilisateur), n’en invente aucun.',
      };
    }
    if (st.idus.length) adresseBrute = terrainDepuisIdus(st.idus, adresseBrute);
  }
  // CARTE-FONCIER-1 (éteint : null partout, rien n'est lu ni ajouté) : champ du prix d'acquisition, prérempli.
  const foncierActif = deps.prixFoncier ?? cartePrixFoncierActif();
  const prixFoncier = foncierActif && (operation === 'proposer' || operation === 'devis') ? prixFoncierPrerempli(input, ctx.message_utilisateur) : null;
  // CARTE-PROGRAMME-1 (éteint : null partout, rien n'est lu ni ajouté) : logements souhaités et marge cible, préremplis.
  const programmeActif = deps.carteProgramme ?? carteProgrammeActif();
  const programme = programmeActif && (operation === 'proposer' || operation === 'devis') ? programmeSouhaitePrerempli(input, ctx.message_utilisateur) : null;
  // ORDRE-M12-M13-1 (éteint : clé absente, devis d'avant) : dépendance substituable cochée (M12a) = dépendance d'ordre.
  const ordreSub = deps.ordreSubstituables ?? m13DepuisM12aActif();
  if (deps.reel) return await executerReel(input, ctx, deps.reel, { maintenant, horloge: deps.maintenant ?? Date.now, projetId, nouvelId, adresseBrute, prixFoncier, foncierActif, programme, programmeActif, ...(ordreSub ? { ordreSubstituables: true } : {}) });

  if (operation === 'proposer' || operation === 'devis') {
    const documents = operation === 'proposer' ? documentsDuContexte(ctx.mission_carte_document) : [];
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : documents.length ? selectionDocumentMission(documents).selection
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
    const bloc0 = blocConfigurateur({
      missionId: nouvelId(),
      titre: adresseBrute ? `Votre dossier pour ${adresseBrute}` : 'Votre dossier à la carte',
      adresse: adresseBrute, selection, soldeJetons: SOLDE_FICTIF_JETONS, fictif: true,
    });
    const bloc1 = prixFoncier ? avecPrixFoncier(bloc0, prixFoncier) : bloc0;
    const bloc = programme ? avecProgrammeSouhaite(bloc1, programme) : bloc1;
    const devis = devisDeSelection(bloc.selection, { maintenant });
    // MULTI-PARCELLES-2 : récapitulatif avant le devis, en simulation aussi (interrupteur éteint et rien d'injecté : `recap` null, sortie d'avant).
    const recap = operation === 'proposer' && adresseBrute
      ? (deps.recapParcelles ? await deps.recapParcelles(adresseBrute) : (deps.multiParcelles ?? multiParcellesActif()) ? recapParcellesSimulation(adresseBrute) : null)
      : null;
    return {
      status: 'ok', source: SOURCE,
      message: 'Configurateur affiché dans le chat. Les prix et le total viennent du catalogue et du calcul du devis : ne les recalcule pas. ' +
        'Invite l’utilisateur à cocher ses modules puis à cliquer « Valider la mission » ; rien n’est débité avant sa confirmation explicite. ' +
        `SIMULATION (${MARQUE_FICTIF}) : l’exécution de ce lot produit des résultats fictifs.` + (recap ? ` ${recap.note}` : '') + (prixFoncier ? notePrixFoncier(prixFoncier) : '') + (programme ? noteProgrammeSouhaite(programme) : ''),
      data: {
        kind: 'mission_carte_v1', operation, simulation: true, mission_id: bloc.missionId,
        devis: {
          total_jetons: devis.total_jetons, total_eur: devis.total_eur, economie_jetons: devis.economie_jetons,
          packs: devis.packs_appliques.map((p) => p.libelle),
          lignes: devis.lignes.map((l) => ({ code: l.code, libelle: l.libelle, prix_jetons: l.prix_jetons, origine: l.origine })),
          indisponibles: devis.indisponibles, informations: devis.informations, version_grille: devis.version_grille,
        },
        ...(recap?.donnees ? { unite_fonciere: recap.donnees } : {}),
        mimmoza_blocs: message(recap ? [recap.bloc, avecChoixUnite(bloc, recap.choix)] : [bloc], projetId),
      },
    };
  }

  if (operation === 'valider') {
    const validation = (ctx.mission_carte_action ?? null) as ValidationMission | null;
    if (!validation) {
      return {
        status: 'error', source: SOURCE,
        message: 'Aucune validation explicite dans le message de l’utilisateur : rien n’est lancé ni débité. Demande-lui de cliquer « Valider la mission » dans le configurateur, puis de confirmer.',
      };
    }
    const devis = devisDeSelection(validation.selection, { maintenant });
    const port = (deps.port ?? ((s: number) => new PortFacturationMemoire(s, () => maintenant)))(SOLDE_FICTIF_JETONS);
    const rapport = await executerMission({ devis, validation, executeurs: deps.executeurs ?? executeursFictifs(), port, maintenant });
    const blocs = blocsDuRapport(devis, rapport, { fictif: true, missionId: validation.missionId });
    if (rapport.statut === 'refusee') {
      const bloc = blocConfigurateur({ missionId: nouvelId(), titre: 'Nouveau devis', selection: validation.selection, soldeJetons: SOLDE_FICTIF_JETONS, fictif: true });
      return {
        status: 'error', source: SOURCE, message: `${rapport.raison} Aucun jeton n’est débité.`,
        data: { kind: 'mission_carte_v1', operation, simulation: true, refus: rapport.raison, mimmoza_blocs: message([...blocs, bloc], projetId) },
      };
    }
    const b = rapport.bilan!;
    return {
      status: 'ok', source: SOURCE,
      message: `SIMULATION (${MARQUE_FICTIF}) : mission exécutée module par module. Dis-le clairement : les résultats sont fictifs et aucun jeton réel n’est débité. ` +
        'Restitue uniquement les montants du récapitulatif.',
      data: {
        kind: 'mission_carte_v1', operation, simulation: true, mission_id: validation.missionId,
        total_devis_jetons: devis.total_jetons, total_debite_jetons: b.totalDebite, total_rembourse_jetons: b.totalRembourse, rendu_jetons: b.rendu,
        modules: b.lignes.map((l) => ({ code: l.code, statut: l.statut, jetons_debites: l.jetonsDebites, jetons_rembourses: l.jetonsRembourses, raison: l.raison })),
        journal: rapport.journal,
        mimmoza_blocs: message(blocs, projetId),
      },
    };
  }

  return { status: 'error', source: SOURCE, message: 'operation attendue : proposer, devis ou valider.' };
}

// ── MISSION-CARTE-2 : mode réel ─────────────────────────────────────────────

const SOURCE_REEL = 'mission-carte';

async function executerReel(
  input: Record<string, unknown>,
  ctx: { projet_id?: unknown; mission_carte_action?: unknown; mission_carte_document?: unknown; mission_carte_reprise?: unknown; mission_carte_commande?: unknown; message_utilisateur?: unknown },
  reel: ModeReelMissionCarte,
  o: { maintenant: number; horloge: () => number; projetId: string | null; nouvelId: () => string; adresseBrute: string | null; prixFoncier: PrixFoncierDevis | null; foncierActif: boolean; programme?: ProgrammeSouhaiteDevis | null; programmeActif?: boolean; ordreSubstituables?: boolean },
): Promise<Sortie> {
  const operation = input.operation;
  if (!reel.userId) {
    return { status: 'error', source: SOURCE_REEL, message: 'Identité non vérifiée : la mission à la carte demande d’être connecté. Rien n’est lancé ni débité.' };
  }
  const impossiblesBase = reel.impossibles;
  // MISSION-M07-1 : grille 2026-12-c-m07 seulement si l'interrupteur est allumé ET que la sélection contient M07 ; sinon tout
  // est calculé exactement comme avant (grille active, mêmes impossibles), même interrupteur allumé.
  const impossiblesM07: readonly ModuleImpossible[] = reel.m07?.raisonImpossible
    ? [...impossiblesBase, { code: CODE_M07, raison: reel.m07.raisonImpossible }] : impossiblesBase;
  // FILM-MISSION-1 : grille 2026-12-f seulement si COPILOT_MISSION_FILM est allumé ET que la sélection contient M15 ; sinon
  // exactement le calcul d'avant (reel.film absent : les deux lignes d'origine, inchangées).
  // FILM-PONT-ATELIER-1 : versions de l'Atelier lues UNE fois par appel, seulement si la source est branchée (undefined
  // sinon : calcul d'avant) ; erreur → null (M15 « impossible ici », jamais vendu à l'aveugle) ; [] → aucune version.
  // PARCOURS-INTEGRATION-5B (D-PI5-2, D-FPA-3) : UNE source, UNE lecture — celle du film si elle est branchée (calcul
  // d'avant), sinon celle des images (M14 seul, film éteint). Aucune des deux : undefined, calcul d'avant.
  const sourceVersions = reel.film?.versions ?? reel.images?.versions;
  const versionsFilm: readonly VersionAtelier[] | null | undefined = sourceVersions ? await sourceVersions().catch(() => null) : undefined;
  // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » proposable — interrupteur allumé, M07 vendable ici et
  // source des versions branchée (sinon le choix de version n'existe pas). Une liste VIDE ne rend alors plus M14 / M15
  // « impossible ici » (M14 et M15 exigent M07 : la version existera quand ils démarreront). Liste illisible : d'avant.
  const versionM07 = !!(reel.m07?.versionAtelier && !reel.m07.raisonImpossible && sourceVersions);
  const raisonVersions = versionsFilm === null ? RAISON_VERSIONS_ILLISIBLES : versionsFilm && !versionsFilm.length && !versionM07 ? RAISON_SANS_VERSION_ATELIER : null;
  // D-PI5-2 : M14 « impossible ici » faute de version seulement quand les IMAGES ont branché la source (sinon : d'avant).
  const raisonVersionsImages = reel.images?.versions && !reel.images.raisonImpossible ? raisonVersions : null;
  const impossiblesFilm: readonly ModuleImpossible[] = [
    ...impossiblesBase,
    ...(!reel.m07 ? [{ code: CODE_M07, raison: 'maquette 3D non ouverte sur ce serveur' }] : reel.m07.raisonImpossible ? [{ code: CODE_M07, raison: reel.m07.raisonImpossible }] : []),
    ...(reel.film?.raisonImpossible ? [{ code: CODE_M15, raison: reel.film.raisonImpossible }] : reel.film && raisonVersions ? [{ code: CODE_M15, raison: raisonVersions }] : []),
  ];
  // IMAGES-MISSION-1 : grille 2026-12-g seulement si COPILOT_MISSION_IMAGES est allumé ET que la sélection contient M14 (le
  // film garde la priorité quand M15 y est aussi) ; `reel.images` absent : expressions d'avant, mêmes résultats.
  const impossiblesImages: readonly ModuleImpossible[] = [
    ...impossiblesBase,
    ...(!reel.m07 ? [{ code: CODE_M07, raison: 'maquette 3D non ouverte sur ce serveur' }] : reel.m07.raisonImpossible ? [{ code: CODE_M07, raison: reel.m07.raisonImpossible }] : []),
    ...(reel.images?.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }] : raisonVersionsImages ? [{ code: CODE_M14, raison: raisonVersionsImages }] : []),
  ];
  // GRILLE-UNIQUE-1 : grille unique 2026-12-h ACTIVE → tout NOUVEAU devis est fait dans la grille active (les interrupteurs ne
  // choisissent plus la grille) ; M07 / M15 y sont « disponibles » mais restent impossibles si leur interrupteur est éteint.
  // Grille unique inactive (aujourd'hui) : `unique` est undefined et les lignes d'avant s'appliquent à l'identique.
  const unique = grilleUniqueActive();
  // GRILLE-H-1 : grille unique = grille PUBLIÉE (2026-12-e…) où M07 / M14 / M15 peuvent être « bientôt » : un module que la
  // grille ne vend pas garde son état « bientôt » (jamais requalifié « impossible ici » faute d'exécutant). En 2026-12-h,
  // les trois sont « disponibles » : filtre sans effet (calcul d'avant).
  const vendableUnique = (code: string) => unique?.modules.find((m) => m.code === code)?.statutOffre === 'disponible';
  const impossiblesUnique: readonly ModuleImpossible[] = [
    ...impossiblesBase,
    ...[
      ...impossiblesFilm.slice(impossiblesBase.length),
      ...(!reel.film ? [{ code: CODE_M15, raison: 'film non ouvert sur ce serveur' }] : []),
      // D-IM-3 (raccord PARCOURS-INTEGRATION-5, GRILLE-UNIQUE-1 § 7) : M14 impossible seulement sans son exécutant
      // (COPILOT_MISSION_IMAGES éteint) ; allumé, avec la raison de `raisonImagesImpossible` s'il en a une (comme en 2026-12-g).
      ...(!reel.images ? [{ code: CODE_M14, raison: 'perspectives non ouvertes sur ce serveur' }]
        : reel.images.raisonImpossible ? [{ code: CODE_M14, raison: reel.images.raisonImpossible }]
        : raisonVersionsImages ? [{ code: CODE_M14, raison: raisonVersionsImages }] : []),
    ].filter((i) => vendableUnique(i.code)),
  ];
  const grilleDe = (sel: readonly string[]) => (unique ? unique : reel.film && sel.includes(CODE_M15) ? grilleFilm()
    : reel.images && sel.includes(CODE_M14) ? grilleImages() : reel.m07 && sel.includes(CODE_M07) ? grilleM07() : undefined);
  const options = (g: ReturnType<typeof grilleDe>) => (unique && g === unique ? { grille: g, impossibles: impossiblesUnique }
    : g && g.version === VERSION_GRILLE_FILM ? { grille: g, impossibles: impossiblesFilm }
    : g && g.version === VERSION_GRILLE_IMAGES ? { grille: g, impossibles: impossiblesImages } : g ? { grille: g, impossibles: impossiblesM07 } : { impossibles: impossiblesBase });
  let impossibles = impossiblesBase;

  if (operation === 'proposer' || operation === 'devis') {
    // MISSION-UX-1 : module demandé par le bouton « Ajouter ce module » (null sans lui : tout est calculé comme avant).
    const commande = operation === 'proposer' ? commandeDuContexte(ctx.mission_carte_commande) : null;
    const adresseBrute = o.adresseBrute ?? commande?.adresse ?? null;
    if (operation === 'proposer' && !adresseBrute) {
      return { status: 'error', source: SOURCE_REEL, message: 'Il manque l’adresse du terrain : demande-la (numéro, voie, commune) avant d’afficher le configurateur. Rien n’est débité.' };
    }
    // BANQUE-DECLENCHEMENT-1 : un document demandé dans le message (M17 / M18, posé par index.ts) est coché d'office,
    // avec ses prérequis ; un module non cochable ici n'est pas ajouté et sa raison est dite au modèle.
    const documents = operation === 'proposer' ? documentsDuContexte(ctx.mission_carte_document) : [];
    const doc = documents.length ? selectionDocumentMission(documents, impossibles) : null;
    // MISSION-UX-1 : module demandé coché avec ses prérequis, dans la grille et avec les impossibles de son devis.
    const gCommande = commande ? grilleDe([commande.module]) : undefined;
    const cmd = commande ? selectionCommandeModule(commande, options(gCommande).impossibles, gCommande) : null;
    // MISSION-ECARTS-1 (point 1) : modules NOMMÉS dans le message reçu (au moins deux) → cochés exactement, avec leurs
    // prérequis ; visuels seulement s'ils sont nommés. Aucun nommé : sélection d'avant (documents, pack), à l'identique.
    const nommes = operation === 'proposer' && !cmd ? selectionNommee(modulesNommesDansMessage(ctx.message_utilisateur), (sel) => {
      const oN = options(grilleDe(sel));
      return { impossibles: oN.impossibles, ...('grille' in oN && oN.grille ? { grille: oN.grille } : {}) };
    }) : null;
    const selection = operation === 'devis' && Array.isArray(input.modules)
      ? input.modules.filter((x): x is string => typeof x === 'string')
      : cmd ? cmd.selection
      : nommes ? nommes.selection
      : doc ? doc.selection
      : selectionDuPack(typeof input.pack === 'string' && packMission(input.pack) ? input.pack : PACK_PAR_DEFAUT);
    const solde = await reel.lireSolde();
    const g = grilleDe(selection);
    impossibles = options(g).impossibles;
    const bloc0 = avecVuesImages(reel, avecVersionsAtelier(versionsFilm, versionM07, await avecScenariosFilm(reel, blocConfigurateur({
      missionId: o.nouvelId(),
      titre: adresseBrute ? `Votre dossier pour ${adresseBrute}` : 'Votre dossier à la carte',
      adresse: adresseBrute, selection, soldeJetons: solde, ...options(g),
    }))));
    // CARTE-FONCIER-1 (éteint : `o.prixFoncier` null, bloc d'avant, même objet).
    const bloc1 = o.prixFoncier ? avecPrixFoncier(bloc0, o.prixFoncier) : bloc0;
    // CARTE-PROGRAMME-1 (éteint : `o.programme` null, bloc d'avant, même objet).
    const bloc = o.programme ? avecProgrammeSouhaite(bloc1, o.programme) : bloc1;
    const devis = devisDeSelection(bloc.selection, { maintenant: o.maintenant, ...options(g), ...(o.ordreSubstituables ? { ordreSubstituables: true } : {}) });
    // MULTI-PARCELLES-1 : `reel.recapParcelles` absent (interrupteur éteint) → `recap` null, sortie d'avant à l'identique.
    const recap = operation === 'proposer' && reel.recapParcelles && o.adresseBrute ? await reel.recapParcelles(o.adresseBrute) : null;
    return {
      status: 'ok', source: SOURCE_REEL,
      message: 'Configurateur affiché dans le chat. Les prix et le total viennent du catalogue et du calcul du devis : ne les recalcule pas. ' +
        'Invite l’utilisateur à cocher ses modules puis à cliquer « Valider la mission » ; rien n’est réservé ni débité avant sa confirmation explicite. ' +
        (impossibles.length ? `Modules indisponibles ici : ${impossibles.map((i) => `${i.code} (${i.raison})`).join(', ')}. ` : '') +
        (nommes ? noteModulesNommes({ nommes: nommes.nommes, libelle: (c) => moduleMission(c)?.libelle ?? c, refus: nommes.refus, visuelsNonDemandes: !nommes.nommes.some((c) => CODES_VISUELS.includes(c)) })
          : doc?.refus.length ? `Document demandé non disponible ici : ${doc.refus.join(' ')} ` : '') +
        (cmd?.refus ? `Module demandé non commandable ici : ${cmd.refus} Dis-le ; rien n’est coché d’office. ` : cmd ? `Module ${commande?.module ?? ''} coché à la demande de l’utilisateur (bouton « Ajouter ce module »), avec ses prérequis. ` : '') +
        noteScenarioFilm(bloc) + noteVersionAtelier(bloc) + noteVuesImages(bloc) + (recap ? ` ${recap.note}` : '') + (o.prixFoncier ? notePrixFoncier(o.prixFoncier) : '') + (o.programme ? noteProgrammeSouhaite(o.programme) : ''),
      data: {
        kind: 'mission_carte_v1', operation, simulation: false, mission_id: bloc.missionId, solde_jetons: solde,
        devis: {
          total_jetons: devis.total_jetons, total_eur: devis.total_eur, economie_jetons: devis.economie_jetons,
          packs: devis.packs_appliques.map((p) => p.libelle),
          lignes: devis.lignes.map((l) => ({ code: l.code, libelle: l.libelle, prix_jetons: l.prix_jetons, origine: l.origine })),
          indisponibles: devis.indisponibles, informations: devis.informations, version_grille: devis.version_grille,
        },
        ...(recap?.donnees ? { unite_fonciere: recap.donnees } : {}),
        mimmoza_blocs: message(recap ? [recap.bloc, avecChoixUnite(bloc, recap.choix)] : [bloc], o.projetId),
      },
    };
  }

  if (operation === 'valider') {
    const validation = (ctx.mission_carte_action ?? null) as ValidationMission | null;
    // Phase 2 : réponse de l'utilisateur à une mission en attente (prix lu par le serveur dans son message).
    const reponse = reponseDuContexte(ctx.mission_carte_reprise);
    if (!validation && reponse && reel.rattacher) return await reprendreReel(reel, reponse, o);
    if (!validation) {
      return {
        status: 'error', source: SOURCE_REEL,
        message: 'Aucune validation explicite dans le message de l’utilisateur : rien n’est lancé ni débité. Demande-lui de cliquer « Valider la mission » dans le configurateur, puis de confirmer.',
      };
    }
    // MISSION-M07-1 : la grille 2026-12-c-m07 n'est reprise que si l'interrupteur est allumé ET que la validation la désigne ;
    // sinon le devis est recalculé dans la grille active et une validation 2026-12-c-m07 est refusée (grille changée).
    // GRILLE-UNIQUE-1 : 2026-12-c-m07 / 2026-12-f (figées) relisent les devis déjà émis ; sinon, grille unique active si elle l'est.
    // GRILLE-H-1 : la grille publiée (unique) d'abord quand la validation la désigne — jamais une grille figée de même nom.
    const gv = unique && validation.versionGrille === unique.version ? unique
      : reel.film && validation.versionGrille === VERSION_GRILLE_FILM ? grilleFilm()
      : reel.images && validation.versionGrille === VERSION_GRILLE_IMAGES ? grilleImages()
      : reel.m07 && validation.versionGrille === VERSION_GRILLE_M07 ? grilleM07() : unique;
    // IMAGES-MISSION-1 : M14 × nombre de vues choisies (seulement `reel.images` présent ; sinon appel d'avant, identique).
    const quantites = reel.images ? quantitesDeValidation(validation) : undefined;
    const devis = devisDeSelection(validation.selection, { maintenant: o.maintenant, ...options(gv), ...(quantites ? { quantites } : {}), ...(o.ordreSubstituables ? { ordreSubstituables: true } : {}) });
    const nouveau0 = async (titre: string) => avecVuesImages(reel, avecVersionsAtelier(versionsFilm, versionM07, await avecScenariosFilm(reel, blocConfigurateur({
      missionId: o.nouvelId(), titre, adresse: validation.adresse ?? null, selection: validation.selection, soldeJetons: await reel.lireSolde(), ...options(grilleDe(validation.selection)),
    }))));
    // CARTE-FONCIER-1 (éteint : nouveau0, appel d'avant) : le nouveau devis garde le prix d'acquisition de la validation refusée.
    const foncierValide = o.foncierActif ? saisiePrixFoncier(validation) : {};
    const nouveau1 = !o.foncierActif ? nouveau0 : async (titre: string) => avecPrixFoncier(await nouveau0(titre),
      validation.prixAcquisitionEur !== undefined ? { valeurEur: validation.prixAcquisitionEur, origine: 'validation' } : { valeurEur: null, origine: null });
    // CARTE-PROGRAMME-1 (éteint : nouveau1, appel d'avant) : le nouveau devis garde logements souhaités et marge cible.
    const programmeValide = o.programmeActif ? saisieProgrammeSouhaite(validation) : {};
    const nouveau = !o.programmeActif ? nouveau1 : async (titre: string) => avecProgrammeSouhaite(await nouveau1(titre), programmeSouhaiteDeValidation(validation));
    if (!validation.adresse) {
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: 'La validation ne porte pas l’adresse du terrain : rien n’est lancé ni débité. Demande l’adresse puis affiche un nouveau configurateur.',
        data: { kind: 'mission_carte_v1', operation, simulation: false, mimmoza_blocs: message([bloc], o.projetId) },
      };
    }
    // FILM-L5-1 : M15 au devis → scénario choisi OBLIGATOIRE, relu par son empreinte parmi ceux proposés ; refusé AVANT toute
    // réservation (rien n'est lancé ni débité). `reel.film` absent (interrupteur éteint) : aucun changement.
    let saisieFilm: Record<string, unknown> = {};
    // FILM-PONT-ATELIER-1 : M15 confirmé alors qu'aucune version de l'Atelier n'est filmable ici → refus motivé AVANT toute
    // réservation (le devis recalculé l'a retiré ; jamais lancé sans lui). Source de versions absente : aucun changement.
    if (reel.film && versionsFilm !== undefined && raisonVersions && validation.selection.includes(CODE_M15)) {
      const raison = `Le film (M15) est impossible ici : ${raisonVersions}.`;
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: `${raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché (sans le film) : dis à l’utilisateur d’enregistrer d’abord une version dans l’Atelier 3D.`,
        data: { kind: 'mission_carte_v1', operation, simulation: false, refus: raison, mimmoza_blocs: message([bloc], o.projetId) },
      };
    }
    // PARCOURS-INTEGRATION-5B (D-PI5-2) : même refus pour M14 quand les images ont branché la source et qu'aucune version
    // n'est rendable ici (liste vide ou illisible). Source des images absente : aucun changement.
    if (raisonVersionsImages && validation.selection.includes(CODE_M14)) {
      const raison = `Les images (M14) sont impossibles ici : ${raisonVersionsImages}.`;
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: `${raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché (sans les images) : dis à l’utilisateur d’enregistrer d’abord une version dans l’Atelier 3D.`,
        data: { kind: 'mission_carte_v1', operation, simulation: false, refus: raison, mimmoza_blocs: message([bloc], o.projetId) },
      };
    }
    // MISSION-IMAGES-1 : film de la maquette (bon) → ni scénario ni version à relire (aucune saisie : rien à transmettre).
    if (reel.film && !reel.film.depuisMaquette && devis.lignes.some((l) => l.code === CODE_M15)) {
      const choix = await choixScenarioFilm(reel.film, validation);
      if (!choix.ok) {
        const bloc = await nouveau('Nouveau devis');
        return {
          status: 'error', source: SOURCE_REEL, message: `${choix.raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché : demande à l’utilisateur de choisir le scénario du film puis de valider.`,
          data: { kind: 'mission_carte_v1', operation, simulation: false, refus: choix.raison, mimmoza_blocs: message([bloc], o.projetId) },
        };
      }
      // FILM-PONT-ATELIER-1 : version de l'Atelier choisie au devis, OBLIGATOIRE et relue parmi celles du projet MAINTENANT.
      let version: VersionAtelier | typeof VERSION_N_M07 | null = null;
      // PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » choisie → relue ici (proposée ? M07 dans la mission ?).
      const refusM07 = validation.versionAtelier === CLE_VERSION_ATELIER_M07 ? refusVersionM07(versionM07, validation, 'M15') : null;
      if (refusM07) {
        const bloc = await nouveau('Nouveau devis');
        return {
          status: 'error', source: SOURCE_REEL, message: `${refusM07} Rien n’est lancé ni débité. Un nouveau configurateur est affiché : demande à l’utilisateur de choisir la version de l’Atelier 3D à filmer puis de valider.`,
          data: { kind: 'mission_carte_v1', operation, simulation: false, refus: refusM07, mimmoza_blocs: message([bloc], o.projetId) },
        };
      }
      if (validation.versionAtelier === CLE_VERSION_ATELIER_M07) version = VERSION_N_M07;
      else if (versionsFilm !== undefined) {
        const v = choixVersionAtelier(versionsFilm, validation, versionM07);
        if (!v.ok) {
          const bloc = await nouveau('Nouveau devis');
          return {
            status: 'error', source: SOURCE_REEL, message: `${v.raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché : demande à l’utilisateur de choisir la version de l’Atelier 3D à filmer puis de valider.`,
            data: { kind: 'mission_carte_v1', operation, simulation: false, refus: v.raison, mimmoza_blocs: message([bloc], o.projetId) },
          };
        }
        version = v.version;
      }
      saisieFilm = saisieDuScenario(choix.candidat, version);
    }
    // IMAGES-MISSION-1 : M14 au devis → vues choisies OBLIGATOIRES, relues parmi celles proposées ; refusé AVANT toute
    // réservation (rien n'est lancé ni débité). `reel.images` absent (interrupteur éteint) : aucun changement.
    if (reel.images && devis.lignes.some((l) => l.code === CODE_M14)) {
      // DÉCISION ALBÉ 11/12 (D-FPA-3) : quand le projet a des versions de l'Atelier (source branchée, au moins une), la version
      // choisie au devis est OBLIGATOIRE pour M14 aussi, relue parmi celles du projet MAINTENANT ; c'est la MÊME clé que
      // celle du film (un seul choix par mission). Sans version (source absente ou liste vide) : règle d'avant.
      let versionImages: VersionAtelier | typeof VERSION_N_M07 | null = null;
      // PARCOURS-INTEGRATION-6 : le choix est aussi OBLIGATOIRE quand la seule entrée est « M07 (à venir) » (liste lisible).
      // Choix « M07 (à venir) » reçu : toujours relu (refusé s'il n'est pas proposé ici ou si M07 n'est pas dans la mission).
      const choixM07 = validation.versionAtelier === CLE_VERSION_ATELIER_M07;
      if (choixM07 && !refusVersionM07(versionM07, validation, 'M14')) versionImages = VERSION_N_M07;
      if (versionsFilm?.length || (versionM07 && versionsFilm) || choixM07) {
        const raisonV = choixM07
          ? refusVersionM07(versionM07, validation, 'M14')
          : !validation.versionAtelier
          ? 'Les images (M14) demandent de choisir la version de l’Atelier 3D à rendre dans le configurateur avant de valider.'
          : !(versionImages = choisirVersionAtelier(versionsFilm ?? [], validation.versionAtelier))
            ? 'La version de l’Atelier 3D choisie n’est pas (ou plus) une version enregistrée de ce projet.' : null;
        if (raisonV) {
          const bloc = await nouveau('Nouveau devis');
          return {
            status: 'error', source: SOURCE_REEL, message: `${raisonV} Rien n’est lancé ni débité. Un nouveau configurateur est affiché : demande à l’utilisateur de choisir la version de l’Atelier 3D à rendre puis de valider.`,
            data: { kind: 'mission_carte_v1', operation, simulation: false, refus: raisonV, mimmoza_blocs: message([bloc], o.projetId) },
          };
        }
      }
      const choix = choixVuesImages(reel.images.vues, validation, versionImages === VERSION_N_M07 ? VERSION_N_M07
        : versionImages ? { conceptionId: versionImages.conceptionId, n: versionImages.n } : null);
      if (!choix.ok) {
        const bloc = await nouveau('Nouveau devis');
        return {
          status: 'error', source: SOURCE_REEL, message: `${choix.raison} Rien n’est lancé ni débité. Un nouveau configurateur est affiché : demande à l’utilisateur de choisir les vues des images puis de valider.`,
          data: { kind: 'mission_carte_v1', operation, simulation: false, refus: choix.raison, mimmoza_blocs: message([bloc], o.projetId) },
        };
      }
      saisieFilm = { ...saisieFilm, ...choix.saisie };
    }
    const debut = o.maintenant;
    // PARCOURS-INTEGRATION-1 (COPILOT_MISSION_ASYNC) : réservation + première tranche, la suite en tâche de fond.
    const fond = reel.fond
      ? await reel.fond.lancer(validation, devis, { ...(validation.prixVenteHtM2 !== undefined ? { [CHAMP_PRIX_SAISI]: validation.prixVenteHtM2 } : {}), ...saisieFilm, ...foncierValide, ...programmeValide },
        // MISSION-FOND-2 (D-M02-4) : mêmes exécutants / préalables que le chemin synchrone ci-dessous (M02 lu dans cette tranche).
        { executeurs: reel.executeurs(validation), ...(reel.prealables ? { prealables: reel.prealables(validation) } : {}) })
      : null;
    if (fond && fond.rapport.statut === 'a_suivre') return sortieMissionDeFond(fond, { missionId: validation.missionId, projetId: o.projetId, operation }) as Sortie;
    const rapport = fond ? fond.rapport : await executerMission({
      devis, validation, executeurs: reel.executeurs(validation), port: reel.creerPort(validation), maintenant: o.maintenant,
      delaiModuleMs: reel.delaiModuleMs ?? DELAI_MODULE_MS, echeance: debut + (reel.dureeMaxMs ?? DUREE_MAX_MISSION_MS), horloge: o.horloge,
      ...(reel.prealables ? { prealables: reel.prealables(validation) } : {}),
      // PARCOURS-MISSION-1 (PC-B, D-1) : prix de vente HT saisi au configurateur (facultatif) → retenu par M13 avant DVF / ECLN.
      // CARTE-FONCIER-1 : prix d'acquisition du foncier saisi au configurateur (éteint : `foncierValide` vide, saisies d'avant).
      // CARTE-PROGRAMME-1 : logements souhaités et marge cible (éteint : `programmeValide` vide, saisies d'avant).
      ...(validation.prixVenteHtM2 !== undefined || Object.keys(saisieFilm).length || Object.keys(foncierValide).length || Object.keys(programmeValide).length
        ? { saisies: { ...(validation.prixVenteHtM2 !== undefined ? { [CHAMP_PRIX_SAISI]: validation.prixVenteHtM2 } : {}), ...saisieFilm, ...foncierValide, ...programmeValide } } : {}),
    });
    const blocs = fond ? fond.blocs : blocsDuRapport(devis, rapport, { fictif: false, missionId: validation.missionId });
    if (rapport.statut === 'en_attente_saisie') return sortieAttente(rapport, blocs, operation, validation.missionId, o.projetId);
    if (rapport.statut === 'refusee') {
      const bloc = await nouveau('Nouveau devis');
      return {
        status: 'error', source: SOURCE_REEL, message: `${rapport.raison} Aucun jeton n’est débité.`,
        data: { kind: 'mission_carte_v1', operation, simulation: false, refus: rapport.raison, mimmoza_blocs: message([...blocs, bloc], o.projetId) },
      };
    }
    const b = rapport.bilan!;
    // MISSION-CARTE-3 : parcelle et programme pour les boutons « Dossier banque » / « Brochure » du site, SEULEMENT si
    // M17 ou M18 a été livré (grille active 2026-12-a : jamais ; la sortie est alors inchangée).
    const projetMission = projetMissionDuRapport(rapport.donneesLivrees);
    // MISSION-IMAGES-1 : bons de M14 / M15 remis (rapport.aLaLivraison) → portés par la carte de M07 (sinon : carte d'avant).
    const maquetteM07 = carteAvecBons(carteMaquetteDuRapport(rapport.donneesLivrees), bonsDuRapport(rapport.aLaLivraison));
    return {
      status: 'ok', source: SOURCE_REEL,
      message: 'Mission exécutée module par module, résultats affichés dans le chat. Restitue uniquement les montants du récapitulatif ; ' +
        'un module remboursé n’a rien produit (dis pourquoi, sans inventer de résultat) ; ne dis jamais qu’un terrain ou un projet est « conforme ».' +
        noteTerrainBati(rapport) + noteRendusMaquette(rapport.aLaLivraison),
      data: {
        kind: 'mission_carte_v1', operation, simulation: false, mission_id: validation.missionId,
        total_devis_jetons: devis.total_jetons, total_debite_jetons: b.totalDebite, total_rembourse_jetons: b.totalRembourse, rendu_jetons: b.rendu,
        modules: b.lignes.map((l) => ({ code: l.code, statut: l.statut, jetons_debites: l.jetonsDebites, jetons_rembourses: l.jetonsRembourses, raison: l.raison })),
        journal: rapport.journal,
        mimmoza_blocs: message(blocs, o.projetId),
        // PARCOURS-INTEGRATION-8 : après les blocs (le bilan de M13 qu'il porte ne doit pas pousser le récapitulatif hors
        // de la part de la sortie lue par le modèle, tronquée à 24 000 caractères).
        ...(projetMission ? { projet_mission: projetMission } : {}),
        // TOUT-EN-LIGNE-1 : carte « Ouvrir la maquette 3D » du M07 livré (maquette proposée) ; absente sinon (sortie d'avant).
        ...(maquetteM07 ? { maquette_3d: maquetteM07 } : {}),
      },
    };
  }

  return { status: 'error', source: SOURCE_REEL, message: 'operation attendue : proposer, devis ou valider.' };
}

// ── FILM-L5-1 : scénario du film choisi au devis ────────────────────────────────────────────────────────────

/**
 * Ajoute au bloc les scénarios du film proposés au devis, SEULEMENT si le choix au devis est ouvert (`reel.film.scenarios`),
 * que le bloc est dans la grille du film (2026-12-f) et que M15 y est vendable. Sinon : bloc rendu tel quel (même objet).
 */
async function avecScenariosFilm(reel: ModeReelMissionCarte, bloc: BlocConfigurateurMission): Promise<BlocConfigurateurMission> {
  const source = reel.film?.scenarios;
  // GRILLE-UNIQUE-1 : aussi dans la grille unique 2026-12-h quand elle est active (M15 y est ouvert).
  const grilleDuFilm = bloc.versionGrille === VERSION_GRILLE_FILM || bloc.versionGrille === grilleUniqueActive()?.version;
  if (!source || !grilleDuFilm || (bloc.impossibles ?? []).some((i) => i.code === CODE_M15)) return bloc;
  const candidats = await source();
  if (!candidats.length) return bloc;
  return { ...bloc, scenariosFilm: candidats.map((c) => c.devis), scenarioFilmDefaut: candidats[0].devis.empreinte };
}

// ── FILM-PONT-ATELIER-1 : version de l'Atelier 3D choisie au devis ─────────────────────────────────────────────

/**
 * Ajoute au bloc les versions de l'Atelier proposées au devis, SEULEMENT si la source est branchée et a rendu au moins une
 * version, que le bloc est dans la grille du film (2026-12-f) et que M15 y est vendable. Sinon : bloc rendu tel quel.
 */
function avecVersionsAtelier(versions: readonly VersionAtelier[] | null | undefined, versionM07: boolean, bloc: BlocConfigurateurMission): BlocConfigurateurMission {
  // DÉCISION ALBÉ 11/12 (D-FPA-3) : aussi dans la grille des images (2026-12-g) quand M14 y est vendable — la même version
  // sert à M14 et à M15. Grille du film : condition d'avant, inchangée.
  const vendable = (code: string) => !(bloc.impossibles ?? []).some((i) => i.code === code);
  // GRILLE-UNIQUE-1 (raccord PARCOURS-INTEGRATION-5) : grille unique 2026-12-h active → versions si M14 OU M15 y est vendable.
  const h = grilleUniqueActive()?.version;
  const film = (bloc.versionGrille === VERSION_GRILLE_FILM || bloc.versionGrille === h) && vendable(CODE_M15);
  const images = (bloc.versionGrille === VERSION_GRILLE_IMAGES || bloc.versionGrille === h) && vendable(CODE_M14);
  // PARCOURS-INTEGRATION-6 : entrée « M07 (à venir) » si proposable (interrupteur, source lisible) et M07 vendable dans le
  // bloc ; APRÈS les versions enregistrées (au plus 7 + elle), par défaut seulement s'il n'y en a aucune.
  const m07 = versionM07 && versions !== null && vendable(CODE_M07);
  if (!(versions?.length || m07) || !(film || images)) return bloc;
  const l = m07 ? [...versionsAtelierDevis(versions ?? []).slice(0, VERSIONS_ATELIER_MAX - 1), ENTREE_VERSION_M07_DEVIS] : versionsAtelierDevis(versions!);
  return { ...bloc, versionsAtelier: l, versionAtelierDefaut: l[0].cle };
}

/** Consigne au modèle quand le bloc propose des versions de l'Atelier (sinon chaîne vide : message d'avant inchangé). */
function noteVersionAtelier(bloc: BlocConfigurateurMission): string {
  const tout = bloc.versionsAtelier;
  if (!tout?.length) return '';
  // PARCOURS-INTEGRATION-6 : entrée « M07 (à venir) » dite à part ; sans elle, texte d'avant à l'identique.
  const avecM07 = tout.some((v) => v.cle === CLE_VERSION_ATELIER_M07);
  if (avecM07) return noteVersionAtelierM07(bloc, tout.filter((v) => v.cle !== CLE_VERSION_ATELIER_M07));
  const l = tout;
  const defaut = l.find((v) => v.cle === bloc.versionAtelierDefaut) ?? l[0];
  // DÉCISION ALBÉ 11/12 (D-FPA-3) : bloc de la grille des images → consigne pour M14 (grille du film : texte d'avant).
  if (bloc.versionGrille === VERSION_GRILLE_IMAGES || (bloc.versionGrille === grilleUniqueActive()?.version && !bloc.selection.includes(CODE_M15))) {
    return `Images (M14) : le CHOIX DE LA VERSION DE L’ATELIER 3D à rendre est OBLIGATOIRE dans le configurateur (${l.length} version(s) enregistrée(s), ` +
      `« ${defaut.libelle} » par défaut, la plus récente) ; les images rendent exactement cette version. N’invente aucune autre version. `;
  }
  return `Film (M15) : le CHOIX DE LA VERSION DE L’ATELIER 3D à filmer est OBLIGATOIRE dans le configurateur (${l.length} version(s) enregistrée(s), ` +
    `« ${defaut.libelle} » par défaut, la plus récente) ; le film filme exactement cette version. N’invente aucune autre version. `;
}

/** Version choisie dans la validation, relue parmi celles du projet (jamais prise du navigateur). */
function choixVersionAtelier(versions: readonly VersionAtelier[] | null, v: ValidationMission, versionM07 = false): { ok: true; version: VersionAtelier } | { ok: false; raison: string } {
  if (versions === null) return { ok: false, raison: 'Les versions de l’Atelier 3D sont illisibles pour le moment.' };
  // PARCOURS-INTEGRATION-6 : liste vide mais « M07 (à venir) » proposable → c'est le CHOIX qui manque (message ci-dessous).
  if (!versions.length && !versionM07) return { ok: false, raison: 'Le film (M15) demande une version enregistrée dans l’Atelier 3D : enregistrez d’abord une version dans l’Atelier 3D.' };
  if (!v.versionAtelier) return { ok: false, raison: 'Le film (M15) demande de choisir la version de l’Atelier 3D à filmer dans le configurateur avant de valider.' };
  const version = choisirVersionAtelier(versions, v.versionAtelier);
  if (!version) return { ok: false, raison: 'La version de l’Atelier 3D choisie n’est pas (ou plus) une version enregistrée de ce projet.' };
  return { ok: true, version };
}

// ── PARCOURS-INTEGRATION-6 : « Maquette produite par M07 (à venir) » ─────────────────────────────────────────

/** Refus motivé du choix « M07 (à venir) » à la validation (null : accepté). Relu ici, jamais cru du navigateur. */
function refusVersionM07(proposable: boolean, v: ValidationMission, module: 'M14' | 'M15'): string | null {
  const quoi = module === 'M15' ? 'Le film (M15)' : 'Les images (M14)';
  if (!proposable) return `${quoi} : « ${LIBELLE_VERSION_ATELIER_M07} » n’est pas proposée sur ce serveur.`;
  if (!v.selection.includes(CODE_M07)) return `${quoi} : « ${LIBELLE_VERSION_ATELIER_M07} » demande que la maquette 3D (M07) fasse partie de la mission.`;
  return null;
}

/** Consigne au modèle quand le bloc propose l'entrée « M07 (à venir) » (avec ou sans versions enregistrées). */
function noteVersionAtelierM07(bloc: BlocConfigurateurMission, enregistrees: readonly { libelle: string; cle: string }[]): string {
  const images = bloc.versionGrille === VERSION_GRILLE_IMAGES || (bloc.versionGrille === grilleUniqueActive()?.version && !bloc.selection.includes(CODE_M15));
  const qui = images ? 'Images (M14) : le CHOIX DE LA VERSION DE L’ATELIER 3D à rendre' : 'Film (M15) : le CHOIX DE LA VERSION DE L’ATELIER 3D à filmer';
  const defaut = enregistrees.find((v) => v.cle === bloc.versionAtelierDefaut);
  return `${qui} est OBLIGATOIRE dans le configurateur ; ` +
    (enregistrees.length ? `${enregistrees.length} version(s) enregistrée(s) (« ${defaut?.libelle ?? enregistrees[0].libelle} » par défaut, la plus récente) et ` : 'aucune version enregistrée : ') +
    `« ${LIBELLE_VERSION_ATELIER_M07} »${enregistrees.length ? '' : ' (proposée par défaut)'}, la maquette que M07 produira dans cette mission, proposée seulement si M07 est coché ; ` +
    'le film et les images l’attendent et sont remboursés si elle ne peut pas être enregistrée. N’invente aucune autre version. ';
}

// ── IMAGES-MISSION-1 : vues de M14 choisies au devis ─────────────────────────────────────────────────────────

/**
 * Ajoute au bloc les vues de M14 proposées au devis, SEULEMENT si `reel.images` est présent, que le bloc est dans la grille
 * des images (2026-12-g) et que M14 y est vendable. Sinon : bloc rendu tel quel (même objet).
 */
function avecVuesImages(reel: ModeReelMissionCarte, bloc: BlocConfigurateurMission): BlocConfigurateurMission {
  const im = reel.images;
  // GRILLE-UNIQUE-1 (raccord PARCOURS-INTEGRATION-5) : aussi dans la grille unique 2026-12-h quand elle est active (M14 y est
  // ouvert avec M15, D-IM-3), comme `avecScenariosFilm`. Grille unique inactive : condition d'avant, inchangée.
  const grilleDesImages = bloc.versionGrille === VERSION_GRILLE_IMAGES || bloc.versionGrille === grilleUniqueActive()?.version;
  if (!im || !im.vues.length || !grilleDesImages || (bloc.impossibles ?? []).some((i) => i.code === CODE_M14)) return bloc;
  return { ...bloc, vuesImages: [...im.vues], vuesImagesDefaut: [...im.vuesDefaut] };
}

/** Consigne au modèle quand le bloc propose des vues (sinon chaîne vide : message d'avant inchangé). */
function noteVuesImages(bloc: BlocConfigurateurMission): string {
  const l = bloc.vuesImages;
  if (!l?.length) return '';
  return `Images (M14) : le CHOIX DES VUES (1 à 6, parmi ${l.length} vues du catalogue) est OBLIGATOIRE dans le configurateur ; ` +
    'prix PAR VUE (le total se met à jour), seules les vues livrées en définition finale sont débitées, chaque vue non livrée sous 7 jours est remboursée. N’invente aucune autre vue. ';
}

/** Consigne au modèle quand le bloc propose des scénarios (sinon chaîne vide : message d'avant inchangé). */
function noteScenarioFilm(bloc: BlocConfigurateurMission): string {
  const l = bloc.scenariosFilm;
  if (!l?.length) return '';
  const defaut = l.find((s) => s.empreinte === bloc.scenarioFilmDefaut) ?? l[0];
  return `Film (M15) : le CHOIX DU SCÉNARIO est OBLIGATOIRE dans le configurateur (${l.length} scénario(s) du chat proposé(s), ` +
    `« ${defaut.titre} » par défaut) ; sans scénario choisi, la validation est refusée. N’invente aucun autre scénario. `;
}

/** Scénario choisi dans la validation, relu par son empreinte parmi ceux que le serveur propose (jamais pris du navigateur). */
async function choixScenarioFilm(film: NonNullable<ModeReelMissionCarte['film']>, v: ValidationMission): Promise<{ ok: true; candidat: CandidatScenarioFilm } | { ok: false; raison: string }> {
  if (!film.scenarios) return { ok: false, raison: 'Le choix du scénario du film au devis n’est pas ouvert sur ce serveur.' };
  if (!v.scenarioFilm) return { ok: false, raison: 'Le film (M15) demande de choisir son scénario dans le configurateur avant de valider.' };
  const candidat = (await film.scenarios()).find((c) => c.devis.empreinte === v.scenarioFilm);
  if (!candidat) return { ok: false, raison: 'Le scénario du film choisi n’est plus proposé dans cette conversation (il a changé depuis le devis).' };
  return { ok: true, candidat };
}

// ── BANQUE-DECLENCHEMENT-1 phase 2 : mission en attente d'une réponse, et reprise ─────────────────────────────

/** Réponse posée par index.ts dans le contexte du tour (lue par le serveur dans le message, jamais par le modèle). */
function reponseDuContexte(v: unknown): ReponseMission | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Partial<ReponseMission>;
  if (r.champ !== CHAMP_PRIX_SAISI && r.champ !== CHAMP_PROJET_BATI && r.champ !== CHAMP_HAUTEUR_SAISIE && !(r.champ === CHAMP_REGLES_DECLAREES && m06QuestionActif()) && !(r.champ === CHAMP_PRIX_BAILLEUR && urbaMixiteSaisieActive())) return null;
  return { champ: r.champ, valeur: r.valeur ?? null, origine: r.origine === 'carte' ? 'carte' : 'chat', ...(typeof r.missionCle === 'string' ? { missionCle: r.missionCle } : {}),
    // M06-NIVEAUX-1 : question de l'emprise seule en attente (absente sinon : objet d'avant).
    ...(r.champ === CHAMP_REGLES_DECLAREES && estQuestionEmpriseM06(r.question) ? { question: r.question } : {}) };
}

/** Phrase ajoutée au message de l'outil quand M06 a vu un terrain déjà bâti (M01). */
function noteTerrainBati(r: RapportExecution): string {
  // PARCOURS-INTEGRATION-1 (2 e, COPILOT_MISSION_PLAFOND_SAISI) : hauteur saisie → plafond « emprise × niveaux ».
  const auPlus = r.donneesLivrees?.M06?.logements_au_plus;
  const plafond = typeof auPlus === 'number'
    ? ` IMPORTANT : le résultat de M06 est un PLAFOND THÉORIQUE (emprise plafond × niveaux saisis par l’utilisateur), pas un programme : dis « au plus ${auPlus} logements », jamais « ${auPlus} logements ».`
    : '';
  // MISSION-M06-1 (interrupteur éteint : jamais présent) : M03 livré sans règle chiffrée, M06 sur règles déclarées.
  const vide = r.donneesLivrees?.M03?.a_completer === true
    ? ` IMPORTANT : la synthèse d’urbanisme (M03) est livrée mais SANS AUCUNE RÈGLE CHIFFRÉE LUE — dis « aucune règle chiffrée lue, à compléter »${r.donneesLivrees?.M06?.regles_declarees === true ? ' ; le programme M06 repose sur une hauteur et une emprise DÉCLARÉES PAR L’UTILISATEUR, NON VÉRIFIÉES : dis-le' : ''}.`
    : '';
  // M06-NIVEAUX-1 (jamais présent sans COPILOT_MISSION_M06_QUESTION et COPILOT_URBA_CHIFFRES) : emprise déclarée, niveaux lus.
  const m06n = r.donneesLivrees?.M06;
  const empriseDeclaree = m06n?.emprise_declaree === true
    ? ` IMPORTANT : le programme M06 repose sur une emprise au sol DÉCLARÉE PAR L’UTILISATEUR, NON VÉRIFIÉE (Mimmoza ne l’a pas lue) et sur ${m06n.niveaux_origine === 'lus' ? `des niveaux LUS par Mimmoza (${String(m06n.niveaux_lus_texte ?? '')})` : 'des niveaux DÉCLARÉS par l’utilisateur, différents de la valeur lue'} : dis-le, ne présente jamais l’emprise comme une règle d’urbanisme lue ; c’est un plafond théorique, à valider par un professionnel.` +
      (m06n.perimetre_attente === true ? ' IMPORTANT : un périmètre d’attente de projet d’aménagement global est signalé sur la parcelle — constructibilité gelée, à vérifier en mairie : dis-le clairement, le plafond n’en tient pas compte.' : '')
    : '';
  return (r.donneesLivrees?.M06?.terrain_bati === true || r.donneesLivrees?.M01?.terrain_bati === true
    ? ` IMPORTANT, à dire à l’utilisateur : « ${TEXTE_TERRAIN_BATI} » ; ne présente pas le nombre de logements comme un projet.`
    : '') + plafond + vide + empriseDeclaree + noteArrets(r) + (r.couvertures?.length ? noteCouvertures(r.couvertures) : '');
}

/**
 * ARRET-DEPENDANTS-1 (interrupteur COPILOT_MISSION_ARRET_DEPENDANTS ; éteint : `arretes` absent → chaîne vide) : modules
 * arrêtés parce qu'un module dont ils dépendent n'a pas été livré.
 */
function noteArrets(r: RapportExecution): string {
  const a = r.arretes ?? [];
  if (!a.length) return '';
  const origines = [...new Set(a.map((x) => x.origine))];
  return ` IMPORTANT : ${origines.map((o) => `${o} n’a pas été livré (panne) ; ${a.filter((x) => x.origine === o).map((x) => x.code).join(', ')}, qui en dépend${a.filter((x) => x.origine === o).length > 1 ? 'ent' : ''}, arrêté(s) sans démarrer et remboursé(s)`).join(' ; ')} — dis-le avec les libellés du récapitulatif (« Modules arrêtés après une panne »), sans inventer de résultat.`;
}

function sortieAttente(rapport: RapportExecution, blocs: Bloc[], operation: unknown, missionId: string, projetId: string | null): Sortie {
  const s = rapport.saisie!;
  return {
    status: 'ok', source: SOURCE_REEL,
    message: `Mission EN ATTENTE de la réponse de l’utilisateur (rien n’est clos ; modules en attente non démarrés, rien de débité pour eux). ` +
      `Explique la situation en 2 à 4 lignes avec les constats de l’outil, puis pose la question telle quelle : « ${s.question} ». ` +
      'N’invente ni ne suggère aucun prix ; n’estime jamais le neuf à partir de l’ancien. Restitue uniquement les montants du récapitulatif.' +
      noteTerrainBati(rapport),
    data: {
      kind: 'mission_carte_v1', operation, simulation: false, mission_id: missionId, en_attente: true,
      saisie: { module: s.code, champ: s.champ, question: s.question, explication: s.explication },
      modules_en_attente: rapport.enAttente ?? [],
      total_debite_jetons: rapport.bilan?.totalDebite ?? 0,
      journal: rapport.journal,
      mimmoza_blocs: message(blocs, projetId),
    },
  };
}

/** Reprise : rattache la mission en attente, rejoue les modules restants avec la réponse, puis clôt (ou remet en attente). */
async function reprendreReel(reel: ModeReelMissionCarte, reponse: ReponseMission, o: { maintenant: number; horloge: () => number; projetId: string | null }): Promise<Sortie> {
  // Réponse illisible : la mission reste en attente (rien n'est repris ni débité) ; la question est reposée.
  if (reponse.valeur === null || (reponse.champ === CHAMP_PRIX_SAISI && typeof reponse.valeur !== 'number')) {
    // PARCOURS-MISSION-1 : question et exemple propres à la hauteur saisie.
    const question = reponse.champ === CHAMP_PRIX_SAISI ? 'Quel est votre prix de vente HT au m² habitable (logements neufs) pour ce projet ?' : reponse.champ === CHAMP_PRIX_BAILLEUR ? QUESTION_PRIX_BAILLEUR : reponse.champ === CHAMP_HAUTEUR_SAISIE ? QUESTION_HAUTEUR : reponse.champ === CHAMP_REGLES_DECLAREES ? (estQuestionEmpriseM06(reponse.question) ? reponse.question : QUESTION_REGLES_M06) : QUESTION_PROJET_BATI;
    const exemple = reponse.champ === CHAMP_PRIX_SAISI ? '« 7 500 € HT/m² »' : reponse.champ === CHAMP_PRIX_BAILLEUR ? `${EXEMPLE_PRIX_BAILLEUR} — un prix TTC ou sans unité n’est pas repris` : reponse.champ === CHAMP_HAUTEUR_SAISIE ? '« 12 m », « 4 niveaux », « R+3 »' : reponse.champ === CHAMP_REGLES_DECLAREES ? (estQuestionEmpriseM06(reponse.question) ? EXEMPLE_EMPRISE_M06 : EXEMPLE_REGLES_M06) : '« démolition-reconstruction », « surélévation de 600 m² de SDP », « 40 logements »';
    return {
      status: 'error', source: SOURCE_REEL,
      message: `Réponse non comprise : la mission reste en attente, rien n’est débité. Repose la question telle quelle : « ${question} » (exemple : ${exemple}).`,
    };
  }
  const r = await reel.rattacher!({ champ: reponse.champ, ...(reponse.missionCle ? { cle: reponse.missionCle } : {}) });
  if (!r) {
    return { status: 'error', source: SOURCE_REEL, message: 'Aucune mission à la carte n’attend de réponse sur ce compte (déjà reprise, close, ou délai de 72 heures dépassé) : rien n’est lancé ni débité.' };
  }
  const devis = r.reprise.devis as DevisMission | undefined;
  const missionId = typeof r.reprise.cle_mission === 'string' && r.reprise.cle_mission ? r.reprise.cle_mission : 'mission';
  if (!devis || !Array.isArray(devis.lignes)) {
    return { status: 'error', source: SOURCE_REEL, message: 'Données de reprise illisibles : la mission ne peut pas reprendre. Rien n’est débité de plus.' };
  }
  const livres = new Map<CodeModule, ResultatModule>(Object.entries((r.reprise.livres ?? {}) as Record<string, ResultatModule>) as [CodeModule, ResultatModule][]);
  // Phase 3 : réponses déjà données (reprises successives) + celle-ci ; projet sur terrain bâti → programme confirmé.
  const saisies: Record<string, unknown> = { ...((r.reprise.saisies ?? {}) as Record<string, unknown>) };
  let noteReponse = '';
  if (reponse.champ === CHAMP_PRIX_SAISI) {
    saisies[CHAMP_PRIX_SAISI] = reponse.valeur;
    noteReponse = `prix de vente saisi par l’utilisateur (${reponse.valeur} € HT/m² SHAB)`;
  } else if (reponse.champ === CHAMP_HAUTEUR_SAISIE) {
    // PARCOURS-MISSION-1 (PC-C) : hauteur / niveaux saisis → M06 reprend (préalable), puis M13, M17, M18.
    const h = reponse.valeur as HauteurSaisie;
    saisies[CHAMP_HAUTEUR_SAISIE] = h;
    noteReponse = `hauteur ou niveaux saisis par l’utilisateur (${h.lu})`;
  } else if (reponse.champ === CHAMP_REGLES_DECLAREES) {
    // MISSION-M06-1 : règles déclarées → M06 reprend (préalable) ; « je ne sais pas » → M06 remboursé, la mission continue.
    const rd = reponse.valeur as ReglesDeclarees;
    saisies[CHAMP_REGLES_DECLAREES] = rd;
    noteReponse = rd.inconnu ? 'l’utilisateur ne connaît pas les règles : programme M06 remboursé, modules indépendants poursuivis'
      // M06-NIVEAUX-1 : emprise seule (hauteur lue par Mimmoza) — `hauteur` null seulement dans ce cas.
      : rd.hauteur ? `hauteur (${rd.hauteur.lu}) et emprise (${rd.emprise.lu}) déclarées par l’utilisateur, non vérifiées`
      : `emprise (${rd.emprise.lu}) déclarée par l’utilisateur, non vérifiée`;
  } else if (reponse.champ === CHAMP_PRIX_BAILLEUR) {
    // MIXITE-SUITE-1 : prix bailleur saisi → M13 reprend (préalable) ; « je ne sais pas » → M13 non calculé, remboursé.
    const pb = reponse.valeur as PrixBailleurSaisi;
    saisies[CHAMP_PRIX_BAILLEUR] = pb;
    noteReponse = 'inconnu' in pb ? 'prix payé par le bailleur social inconnu : bilan M13 non calculé (remboursé), jamais au prix du libre' : `prix payé par le bailleur social saisi par l’utilisateur (${pb.lu})`;
  } else {
    const projet = reponse.valeur as ProjetBati;
    const m06 = livres.get('M06');
    const confirme = m06 ? programmeConfirme(m06, projet) : null;
    if (confirme) { livres.set('M06', confirme); delete saisies[CHAMP_PROJET_BATI]; noteReponse = `projet confirmé : ${String(confirme.donnees?.projet_libelle ?? projet.type)}, ${String(confirme.donnees?.sdp_m2)} m² de SDP`; }
    else { saisies[CHAMP_PROJET_BATI] = projet.type; noteReponse = 'précision du projet incomplète : surface ou nombre de logements à préciser'; }
  }
  const prealablesReprise = reel.fond && reel.prealables ? reel.prealables({ missionId, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue }) : undefined;
  // PARCOURS-INTEGRATION-1 (COPILOT_MISSION_ASYNC) : mission de fond → tranche avec la réponse ; null → reprise synchrone.
  const confirmeM06 = reponse.champ === CHAMP_PROJET_BATI && !(CHAMP_PROJET_BATI in saisies) ? livres.get('M06') : undefined;
  const fond = reel.fond
    ? await reel.fond.reprendre({ port: r.port, executeurs: r.executeurs, ...(prealablesReprise ? { prealables: prealablesReprise } : {}), saisies, ...(confirmeM06 ? { remplacements: { M06: confirmeM06 } } : {}), cle: missionId })
    : null;
  if (fond && fond.rapport.statut === 'a_suivre') return sortieMissionDeFond(fond, { missionId, projetId: o.projetId, operation: 'valider' }) as Sortie;
  const rapport = fond ? fond.rapport : await reprendreMission({
    devis, livres, executeurs: r.executeurs, port: r.port, maintenant: o.maintenant, horloge: o.horloge,
    delaiModuleMs: reel.delaiModuleMs ?? DELAI_MODULE_MS, echeance: o.maintenant + (reel.dureeMaxMs ?? DUREE_MAX_MISSION_MS),
    ...(reel.prealables ? { prealables: reel.prealables({ missionId, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue }) } : {}),
    saisies,
  });
  const blocs = fond ? fond.blocs : blocsDuRapport(devis, rapport, { fictif: false, missionId });
  if (rapport.statut === 'en_attente_saisie') return sortieAttente(rapport, blocs, 'valider', missionId, o.projetId);
  const b = rapport.bilan!;
  const projetMission = projetMissionDuRapport(rapport.donneesLivrees);
  const maquetteM07 = carteAvecBons(carteMaquetteDuRapport(rapport.donneesLivrees), bonsDuRapport(rapport.aLaLivraison));
  return {
    status: 'ok', source: SOURCE_REEL,
    message: `Mission REPRISE (${noteReponse}), puis close. Restitue uniquement les montants du récapitulatif ; ` +
      'un module remboursé n’a rien produit (dis pourquoi) ; ne dis jamais qu’un terrain ou un projet est « conforme ».' + noteTerrainBati(rapport) + noteRendusMaquette(rapport.aLaLivraison),
    data: {
      kind: 'mission_carte_v1', operation: 'valider', simulation: false, mission_id: missionId, reprise: true,
      total_devis_jetons: devis.total_jetons, total_debite_jetons: b.totalDebite, total_rembourse_jetons: b.totalRembourse, rendu_jetons: b.rendu,
      modules: b.lignes.map((l) => ({ code: l.code, statut: l.statut, jetons_debites: l.jetonsDebites, jetons_rembourses: l.jetonsRembourses, raison: l.raison })),
      journal: rapport.journal,
      mimmoza_blocs: message(blocs, o.projetId),
      ...(projetMission ? { projet_mission: projetMission } : {}), // PARCOURS-INTEGRATION-8 : après les blocs (voir plus haut)
      ...(maquetteM07 ? { maquette_3d: maquetteM07 } : {}), // TOUT-EN-LIGNE-1 : maquette proposée par M07 (absente sinon)
    },
  };
}
