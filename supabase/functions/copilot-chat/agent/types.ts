// supabase/functions/copilot-chat/agent/types.ts
// =============================================================
// Types partagés du moteur de mission.
//
// Volontairement AUTONOMES : aucun import de ../index.ts. L'index importe le
// moteur, le moteur ne doit jamais importer l'index (import circulaire, et
// surtout `Deno.serve` exécuté au chargement des tests). Les fonctions de
// l'index (executeTool, streamLLMTurn, facturation…) sont INJECTÉES via
// `MoteurDeps`. Les formes ci-dessous sont des sous-ensembles structurels des
// types de l'index : TypeScript vérifie la compatibilité au point d'injection.
// =============================================================

export type ModeCopilot = 'quick' | 'advanced' | 'report';
export type Tier = 'haiku' | 'sonnet' | 'opus';

export type TypeMission = 'prospection_fonciere' | 'faisabilite' | 'etude_marche' | 'veille' | 'libre' | 'conception';
export const TYPES_MISSION: readonly TypeMission[] = [
  'prospection_fonciere', 'faisabilite', 'etude_marche', 'veille', 'libre', 'conception',
];

export type StatutMission =
  | 'devis' | 'en_attente' | 'en_cours' | 'attente_utilisateur'
  | 'terminee' | 'budget_atteint' | 'echec' | 'annulee';

export const STATUTS_FINAUX: readonly StatutMission[] = ['terminee', 'budget_atteint', 'echec', 'annulee'];

/** Sous-ensemble structurel de `ToolDef` (index.ts). */
export interface OutilDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
  available_in_modes: ModeCopilot[];
}

/** Sous-ensemble structurel de `ToolResult` (index.ts). */
export interface ResultatOutil {
  status: string;
  source: string;
  data?: Record<string, unknown>;
  message?: string;
}

export type MessageLLM = { role: 'user' | 'assistant'; content: string | unknown[] };

/** Sous-ensemble structurel de `LLMTurnResult` (index.ts). */
export interface TourLLM {
  textBlocks: string[];
  contentBlocks: Record<string, unknown>[];
  toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
  webSearches: number;
  stopReason: string;
  inputTokens: number;
  outputTokens: number;
}

export interface Devis {
  jetons_min: number;
  jetons_max: number;
  etapes_max: number;
  duree_estimee_min: number;
  tier: Tier;
  explication: string;
  /** Pire cas d'une étape au plafond d'entrée (base du devis). */
  pire_cas_etape?: number;
  entree_max_tokens?: number;
  emis_le?: string;
  expire_le?: string;
}

export interface MissionRow {
  id: string;
  user_id: string;
  projet_id: string | null;
  conversation_id: string | null;
  origine: 'chat' | 'proactif';
  type: TypeMission;
  objectif: string;
  criteres: Record<string, unknown>;
  statut: StatutMission;
  devis: Devis | null;
  reservation_id: string | null;
  jetons_reserves: number;
  jetons_consommes: number;
  etapes_faites: number;
  etapes_max: number;
  etat: Partial<EtatMission> | null;
  question_en_attente: string | null;
  rapport: Record<string, unknown> | null;
  erreur: string | null;
  regle_le?: string | null;
  worker?: string | null;
  cree_le?: string | null;
  maj_le?: string | null;
}

/** Un « tour » d'historique : toujours une paire assistant → user. */
export interface TourHistorique {
  n: number;
  assistant: unknown[];
  user: unknown[];
}

/** Tour LLM déjà payé, pas encore traité (revue B2) : rejoué sans nouvel appel ni débit. */
export interface EtapeEnVol {
  n: number;
  phase: 'plan' | 'travail' | 'rapport' | 'lecture';
  textBlocks: string[];
  contentBlocks: Record<string, unknown>[];
  toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
  cout: number;
  /** stop_reason du tour ('max_tokens' = sortie coupée : l'appel d'outil en cours est perdu). */
  stopReason?: string;
  /** Résultats déjà obtenus (outils à effet de bord) : jamais rejoués à la reprise. */
  resultats: Record<string, string>;
}

/** État interne du moteur, persisté dans agent_missions.etat après CHAQUE étape. */
export interface EtatMission {
  version: 1;
  phase: 'plan' | 'travail' | 'rapport' | 'fini';
  plan: string[];
  carnet: string[];
  /** Les derniers tours, intacts (appariement tool_use/tool_result garanti). */
  tours: TourHistorique[];
  /** Résumés des tours plus anciens (≤ ~400 tokens chacun). */
  resumes: string[];
  /** Dernier n d'étape débité ET traité (clé d'idempotence du débit). */
  n_etape: number;
  /** Étape payée mais pas encore traitée. */
  en_vol?: EtapeEnVol | null;
  /** Dernier verdict de `agent_mission_debiter`. */
  peut_continuer: boolean;
  /** Question posée à l'utilisateur, en attente de réponse. */
  attente?: { question: string } | null;
  /** Écrit par la RPC agent_mission_repondre ; consommé par le moteur à la reprise. */
  derniere_reponse?: { question?: string | null; reponse: string; le?: string } | null;
  actions_ids: string[];
  memoire_ajoutee: number;
  erreurs_consecutives: number;
  /** Tentatives de rédaction du rapport (sauvegardé AVANT l'appel, revue I1). */
  tentatives_rapport: number;
  /** Raison de passage en phase rapport. */
  raison_rapport?: 'budget_atteint' | 'etapes_max' | 'erreurs' | null;
  /** Rapport normalisé et statut final, sauvegardés AVANT la clôture (revue I8). */
  cloture?: { statut: StatutMission; rapport: Record<string, unknown>; erreur: string | null } | null;
  /** Vrai une fois le briefing écrit (missions de veille). */
  briefing_ecrit?: boolean;
  /** Rapport v2 en construction (rapport.ts : BrouillonRapport). */
  brouillon?: unknown;
  /** Mission de conception : dossier en préparation (mission.ts : EtatConception). */
  conception?: unknown;
  /** Lot Q1 : zones PLU lues par les outils, par idu (rapport.ts : LectureZonage[]) — libellés et écarts de zone. */
  zonages_lus?: unknown;
  /** CHAT-FAISA-2 (COPILOT_CHAT_FAISA_2) : hauteur lue par une synthèse d'urbanisme de la mission (chat-faisa-2-mission.ts). */
  hauteur_lue?: unknown;
  /** Lot Q3 : dernière erreur d'étape (signature normalisée, occurrences consécutives) — clôture à la 3e identique. */
  derniere_erreur?: { signature: string; n: number; le?: string } | null;
  /** VIS-21 : mission mise en pause (attente_utilisateur) par une panne du fournisseur d'IA ; « Reprendre » la relance. */
  pause_fournisseur?: { panne: 'credit_epuise' | 'surcharge' | 'acces_refuse'; le: string } | null;
  /** Lot Q3 : occurrences journalisées par signature d'erreur (journal dédoublonné). */
  journal_erreurs?: Record<string, number>;
  /** Lot Q3 : étapes techniques débitées (lecture IA du règlement, sortie coupée) — hors budget « métier » dans la limite réservée. */
  etapes_techniques?: number;
  /** Lot Q3 : centroïdes [lon, lat] des parcelles lus par rechercher_parcelles, par idu (adresse BAN des fiches). */
  centroides_lus?: Record<string, [number, number]>;
}

export type GenreJournal =
  | 'plan' | 'pensee' | 'outil' | 'resultat' | 'question' | 'reponse'
  | 'memoire' | 'action' | 'erreur' | 'fin';

export type GenreMemoire = 'fait' | 'hypothese' | 'decision' | 'preference' | 'document' | 'contact';
export const GENRES_MEMOIRE: readonly GenreMemoire[] = ['fait', 'hypothese', 'decision', 'preference', 'document', 'contact'];

export interface ElementMemoire {
  id?: string;
  genre: GenreMemoire;
  cle: string | null;
  contenu: string;
  source: string | null;
  confiance: 'confirme' | 'estime' | 'a_verifier' | null;
  epingle: boolean;
  projet_id: string | null;
  maj_le?: string | null;
}

export interface ActionExterne {
  user_id: string;
  mission_id: string | null;
  projet_id: string | null;
  canal: 'email' | 'courrier';
  destinataire: { nom: string; qualite: string; email?: string; adresse?: string };
  objet: string;
  corps: string;
}

export interface Briefing {
  titre: string;
  resume: string;
  elements: unknown[];
}

export interface ResultatDebit {
  ok: boolean;
  deja_debite?: boolean;
  reste: number;
  peut_continuer: boolean;
  jetons_consommes?: number;
  jetons_reserves?: number;
  statut?: string;
  raison?: string;
}

/**
 * Accès aux données du moteur — une méthode par RPC / requête de la migration
 * 20261030_agent_autonome.sql. Implémentation réelle : `depotSupabase`
 * (depot.ts) ; implémentation de test : en mémoire (mission.test.ts).
 */
export interface DepotMission {
  /** VIS-21 : alerte administrateur (client_errors, page admin « Erreurs ») ; facultatif (tests). */
  alerteAdmin?(code: string, message: string, userId: string | null, contexte?: Record<string, string | number | boolean | null>): Promise<void>;
  /** agent_mission_prendre : en_attente, en_cours, closes non réglées ; pose le bail. */
  prendreMissions(worker: string, bailS: number): Promise<MissionRow[]>;
  /** agent_mission_reserver : réserve devis.jetons_max ET passe en_cours (atomique). */
  reserver(id: string): Promise<{ ok: boolean; raison?: string; jetons_reserves?: number }>;
  /**
   * MISSION-CARTE-2 : mission_carte_cloturer (modules restants réglés selon la règle d'Albé, reste de la réservation
   * rendu). Facultatif (tests) : sans lui, une mission à la carte prise par le tick est seulement relâchée.
   */
  cloturerMissionCarte?(id: string): Promise<void>;
  prolongerBail(id: string, worker: string, bailS: number): Promise<boolean>;
  libererBail(id: string, worker: string): Promise<void>;
  chargerMission(id: string): Promise<MissionRow | null>;
  /** Sauvegarde de l'état interne (jamais du statut). */
  sauverEtat(id: string, etat: EtatMission): Promise<void>;
  /** en_cours → attente_utilisateur (conditionnel : false si la mission a changé de statut). */
  mettreEnAttente(id: string, question: string, etat: EtatMission): Promise<boolean>;
  /**
   * agent_mission_debiter(p_id, p_n, p_jetons, p_pire_cas_suivant, p_etat) :
   * idempotent par (mission, n), sauve `etat` dans la même transaction ;
   * raison 'etat_trop_gros' (> 512 Ko) → rien débité, rien sauvé.
   */
  debiter(id: string, n: number, jetons: number, pireCasSuivant: number, etat: EtatMission | null): Promise<ResultatDebit>;
  /** agent_proactif_etat : veille proactive toujours autorisée ? */
  proactifEtat(userId: string): Promise<{ actif: boolean; learning_enabled: boolean; restant?: number }>;
  cloturer(id: string, statut: StatutMission, rapport: Record<string, unknown> | null, erreur: string | null): Promise<void>;
  /** agent_mission_regler : facture least(consommé, réservé), rembourse le reste. Idempotent. */
  regler(id: string): Promise<{ ok: boolean; deja_regle?: boolean; jetons_factures?: number; jetons_rembourses?: number; raison?: string }>;
  journal(missionId: string, genre: GenreJournal, outil: string | null, entree: unknown, resume: string, jetons: number): Promise<void>;
  creerActionBrouillon(a: ActionExterne): Promise<string>;
  memoriser(userId: string, missionId: string | null, e: ElementMemoire): Promise<void>;
  lireMemoire(userId: string, projetId: string | null, limite: number): Promise<ElementMemoire[]>;
  creerBriefing(userId: string, missionId: string, b: Briefing): Promise<void>;
  creerMission(row: Record<string, unknown>): Promise<string>;
  listerMissions(userId: string, limite: number): Promise<MissionRow[]>;
  /** VIS-21 : missions de conception d'une conversation (garde « conception déjà faite ») ; facultatif (tests). */
  conceptionsDeLaConversation?(userId: string, conversationId: string): Promise<Array<Pick<MissionRow, 'id' | 'statut' | 'criteres' | 'objectif'> & { cree_le?: string | null }>>;
  chargerMissionUtilisateur(userId: string, id: string): Promise<MissionRow | null>;
  /** Le projet existe ET appartient à l'utilisateur (créateur ou membre de l'organisation). */
  projetAccessible(userId: string, id: string): Promise<boolean>;
  /** Règlements PLU déjà importés dans Mimmoza pour (commune, zone), par priorité. */
  reglesPluImportees(codeInsee: string, zone: string): Promise<Array<{ table: string; libelle: string | null; document: string | null; ruleset: unknown }>>;
  /** Crée ou met à jour la ligne agent_conceptions de la mission ; renvoie son id. */
  enregistrerConception(missionId: string, userId: string, champs: Record<string, unknown>): Promise<string>;
  /** Télécharge un fichier du bucket (base64), ou null. */
  telechargerFichier(bucket: string, chemin: string, maxOctets: number): Promise<{ base64: string; octets: number } | { trop_gros: true; octets: number } | null>;
  /** V1.8 : fichier JSON du Storage (texte extrait d'un règlement) ; null si absent, trop gros ou illisible. */
  telechargerJson?(bucket: string, chemin: string, maxOctets: number): Promise<unknown | null>;
}

/** Fonctions de l'index injectées dans le moteur (pas d'import circulaire). */
export interface MoteurDeps {
  executeTool(name: string, input: Record<string, unknown>, ctx: Record<string, unknown>): Promise<ResultatOutil>;
  streamLLMTurn(p: {
    model: string; system: string; messages: MessageLLM[]; tools: OutilDef[];
    maxTokens: number;
  }): Promise<TourLLM>;
  debitJetons(tier: Tier, inputTokens: number, outputTokens: number, webSearches?: number): number;
  /** Conservé pour compatibilité d'injection ; le moteur ne s'en sert plus (devis propre aux missions). */
  worstCaseJetons?(tier: Tier, mode: ModeCopilot): number;
  tierUtilisateur(userId: string): Promise<Tier>;
  modelePourTier(tier: Tier): string;
  /** Outils du chat utilisables en mission (le moteur retire lui-même les actions d'interface). */
  outilsChat(): OutilDef[];
  /** Fonction pure fournie par l'agent PROACTIF (briefing.ts) ; optionnelle. */
  briefingPourMissionVeille?: (mission: { id?: string; statut?: string; rapport?: unknown; criteres?: unknown }) => Briefing | null;
  now?: () => number;
  /** Comptage exact des tokens d'un appel (PDF) ; défaut : API Anthropic count_tokens. */
  compterTokens?: (p: { model: string; system: string; messages: unknown[] }) => Promise<number | null>;
  /** fetch injectable (cadastre, adresse BAN) ; défaut : globalThis.fetch. */
  fetch?: typeof fetch;
  /** Lot Q3 : attente injectable (file des appels internes) ; défaut : setTimeout. */
  dormir?: (ms: number) => Promise<void>;
  /** V1.8 : texte page par page d'un PDF du Storage (extraction serveur, plu-reglement-v1) ; null si indisponible ou inachevée. */
  extraireTextePdf?: (bucket: string, chemin: string) => Promise<string[] | null>;
  /** V1.8 : règlement écrit applicable au point, lu au Géoportail de l'urbanisme (plu-reglement-v1, action 'gpu'). */
  reglementGpu?: (p: { lat: number; lon: number; zone: string | null; fichier?: string | null; pages?: number[] | null }) => Promise<Record<string, unknown>>;
  /**
   * Lot E1 : outil Studio d'une mission (studio_preparer_3d uniquement ; jamais de rendu en mission).
   * Injecté par l'index (studio.ts tire le code du front : le moteur ne l'importe pas). Absent : indisponible.
   */
  outilStudio?: (nom: string, input: Record<string, unknown>, contexte: ContexteOutilStudio) => Promise<ResultatOutil>;
}

/** Lot E1 : contexte d'un outil Studio appelé par une mission (identité = propriétaire de la mission). */
export interface ContexteOutilStudio {
  userId: string;
  missionId: string;
  conversationId: string | null;
  /** Dossier de conception en mémoire de la mission (id, idu, commune, parcelle, regles_plu, programme). */
  conception: { id: string; idu: string; commune: string | null; parcelle: unknown; regles_plu: unknown; programme: unknown };
}
