// supabase/functions/_shared/registre/contrat.ts
// T1.4 — CONTRAT DU TOOL REGISTRY (§ 8 du cahier, ARCHITECTURE_CIBLE § 4.1). TypeScript pur : importable par Deno et Node.
//
// Règle d'or (ARCHITECTURE_CIBLE § 4.3) : ces métadonnées ne changent RIEN à ce que voit le modèle. `description` et
// `schemaEntree` sont ceux du ToolDef existant, recopiés à la construction ; rien du registre n'est injecté dans le texte
// envoyé à Anthropic (golden test T0.4). Elles servent à l'EXÉCUTION : validation de l'entrée, journalisation, retry,
// idempotence, confirmation des risques élevés (§ 25).
//
// Valeurs inconnues : `'inconnu'`, JAMAIS un nombre inventé (coût, durée). Une valeur chiffrée porte sa source.

/** Version du CONTRAT (ce fichier). Toute modification de forme incrémente la version. */
export const VERSION_CONTRAT_REGISTRE = '1.0.0';

export type Inconnu = 'inconnu';
export type JSONSchema = { type?: string | string[]; [cle: string]: unknown };

/** Classe d'exécution (§ 4.1). `mcp` : outil d'un serveur MCP tiers (§ 4.4). */
export type Executant = 'edge' | 'moteur' | 'job' | 'studio-onglet' | 'mcp';
/** Vocabulaire du catalogue Studio (`effets.nature`). */
export type Effet = 'lecture' | 'modification' | 'production' | 'destruction';
export type Risque = 'faible' | 'moyen' | 'eleve';

/**
 * Qui obtient l'accord de l'utilisateur (§ 25) :
 * - `jamais`           : aucun accord (lecture, geste sans conséquence) ;
 * - `outil-deux-temps` : l'OUTIL applique déjà son protocole aperçu → `confirmer: true` (statut `confirmation_requise`),
 *                        ou l'accord lu dans le message (BIM-17 `accordDestruction`) — le registre ne double pas la garde ;
 * - `carte`            : l'outil ne fait que PROPOSER (carte, devis) ; l'utilisateur agit lui-même en cliquant ;
 * - `registre`         : le REGISTRE exige `confirmer: true` dans l'entrée avant d'exécuter (outils nouveaux, MCP tiers).
 */
export type Confirmation = 'jamais' | 'outil-deux-temps' | 'carte' | 'registre';

/** Codes d'erreur du registre (classement d'un échec, pour le retry et le journal). */
export type CodeErreur =
  | 'entree-invalide'        // entrée refusée par le schéma (mode bloquant)
  | 'confirmation-requise'   // garde du registre
  | 'indisponible'           // réseau, 5xx, 429, fetch échoué : transitoire
  | 'delai'                  // délai dépassé (25 s des fonctions internes) : NON relancé (doublerait l'attente)
  | 'budget-trace'           // budget d'appels imbriqués Supabase épuisé : NON relancé (consommerait le budget)
  | 'metier'                 // statut métier (not_found, not_configured, error explicite) : NON relancé
  | 'exception';             // exception non classée

export interface PolitiqueRetry {
  /** Nombre TOTAL de tentatives (1 = pas de nouvelle tentative). */
  tentatives: number;
  backoffMs: number;
  surCodes: CodeErreur[];
}

export interface PolitiqueIdempotence {
  /**
   * Portée : la REQUÊTE entrante (un tour de chat). Jamais partagée entre utilisateurs ni entre requêtes : une Edge
   * Function sert plusieurs comptes dans le même isolat. Toute exécution d'un outil non `lecture` vide la portée
   * (une lecture après une écriture n'est jamais servie depuis la mémoire).
   */
  portee: 'requete';
  dureeS: number;
}

export interface Precondition {
  /** Nœud du graphe projet (DEPENDENCY_GRAPH § 2) ou élément de contexte. */
  sujet: string;
  etat: 'present' | 'absent' | 'valide' | 'libre';
  /** Texte libre quand la précondition n'est pas encore vérifiable par le code (Project Core, T1.3). */
  note?: string;
  /** Vérifiée par le registre à l'exécution ? (faux : documentaire, l'outil la vérifie lui-même). */
  verifieeParRegistre: boolean;
}

export interface Cout {
  /** Jetons Mimmoza débités PAR L'OUTIL lui-même (hors message du chat). `devis` : montant variable annoncé avant. */
  jetonsMimmoza: number | 'devis' | Inconnu;
  /** Coût fournisseur estimé en euros par appel (API tierce, GPU). */
  eurFournisseur: number | Inconnu;
  gpu: boolean | Inconnu;
  /** Source de la valeur chiffrée (commentaire du code, catalogue, documentation). */
  source?: string;
}

export interface Duree {
  typiqueS: number | Inconnu;
  maxS: number | Inconnu;
  source?: string;
}

export interface Permissions {
  portee: 'utilisateur' | 'projet' | 'public';
  /** Session (JWT) requise pour exécuter. */
  sessionRequise: boolean;
  role?: 'proprietaire' | 'editeur' | 'lecteur';
}

/** Enveloppe de sortie commune : ToolResult de copilot-chat, INCHANGÉE (§ 4.1). */
export type StatutResultat = 'ok' | 'confirmation_requise' | 'not_configured' | 'not_found' | 'partial' | 'error';
export interface ResultatOutil {
  status: StatutResultat | string;
  source: string;
  data?: Record<string, unknown>;
  message?: string;
}

export interface MetaOutil {
  alias?: string[];                 // noms du § 8 (documentation, MCP, planificateur) — le modèle garde ses noms
  famille: string;
  executant: Executant;
  effet: Effet;
  permissions: Permissions;
  preconditions: Precondition[];
  dependances: { lit: string[]; ecrit: string[]; services?: string[] };
  cout: Cout;
  duree: Duree;
  risque: Risque;
  confirmation: Confirmation;
  /** Validation de l'entrée : `signalee` (journal seulement, comportement inchangé) ou `bloquante` (refus). */
  validationEntree: 'signalee' | 'bloquante';
  retry: PolitiqueRetry;
  journalisation: 'complete' | 'sans-entrees-sensibles';
  idempotence: PolitiqueIdempotence | 'non-idempotent';
  /** Schéma de `data` dans l'enveloppe. `null` : non décrit champ par champ (non vérifié), seule l'enveloppe l'est. */
  schemaDonnees: JSONSchema | null;
  /** Risque qui dépend de l'entrée (ex. studio_commande : risque de la commande du catalogue). */
  risqueDe?: (entree: Record<string, unknown>) => Risque;
  note?: string;
}

/** Définition complète d'un outil du registre (§ 8). */
export interface DefinitionOutil extends MetaOutil {
  id: string;
  version: string;
  description: string;
  schemaEntree: JSONSchema;
  schemaSortie: JSONSchema;
  modes: Array<'quick' | 'advanced' | 'report'>;
  visibleDuModele: boolean;
  origine: 'copilot-chat' | 'catalogue-studio' | 'mcp';
}

/** Schéma de l'enveloppe ToolResult (vérifié sur index.ts : interface ToolResult). */
export const SCHEMA_ENVELOPPE: JSONSchema = {
  type: 'object',
  required: ['status', 'source'],
  properties: {
    status: { type: 'string', enum: ['ok', 'confirmation_requise', 'not_configured', 'not_found', 'partial', 'error'] },
    source: { type: 'string' },
    data: { type: 'object' },
    message: { type: 'string' },
  },
};

export function schemaSortieDe(donnees: JSONSchema | null): JSONSchema {
  return donnees ? { ...SCHEMA_ENVELOPPE, properties: { ...(SCHEMA_ENVELOPPE.properties as Record<string, unknown>), data: donnees } } : SCHEMA_ENVELOPPE;
}

/** Politiques par défaut (nommées, pour que le journal dise d'où vient une valeur). */
export const RETRY_AUCUN: PolitiqueRetry = { tentatives: 1, backoffMs: 0, surCodes: [] };
/** Lecture : une nouvelle tentative, seulement sur panne transitoire (jamais sur délai ni budget de trace). */
export const RETRY_LECTURE: PolitiqueRetry = { tentatives: 2, backoffMs: 400, surCodes: ['indisponible'] };
export const IDEMPOTENCE_LECTURE: PolitiqueIdempotence = { portee: 'requete', dureeS: 120 };
export const COUT_INCONNU: Cout = { jetonsMimmoza: 'inconnu', eurFournisseur: 'inconnu', gpu: 'inconnu' };
export const DUREE_INCONNUE: Duree = { typiqueS: 'inconnu', maxS: 'inconnu' };
