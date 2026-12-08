// src/spaces/copilot/types/copilot.types.ts
// PATCH V1.1 : ajout PageContextRef + ActiveDealRef dans MimmozaContext
// PATCH V1.2 : ajout PredictiveSnapshotContext dans MimmozaContext (LOT 6)
// PATCH V1.3 : ajout ValuationEngineContext dans MimmozaContext (LOT 7)
// PATCH V1.4 : ajout TransportGtfsSnapshot + transport_gtfs dans PredictiveSnapshotContext (v4.4)
// PATCH V1.5 : ajout risk_study dans MimmozaContext (LOT 9 — etude de risques deja calculee)
// PATCH V1.7 : ajout CopilotAttachment + attachments dans CopilotChatRequest (pieces jointes)
// =============================================================

// BRANCHEMENTS-CHAT-2 : forme de la DPGF transmise au chat (contexte de page).
import type { TravauxDpgfChat } from '../../../lib/bim/dpgfContexteChat';

export type Vertical =
  | 'promoteur'
  | 'investisseur'
  | 'marchand'
  | 'apporteur'
  | 'particulier'
  | 'generique';

export const ALL_VERTICALS: Vertical[] = [
  'promoteur', 'investisseur', 'marchand',
  'apporteur', 'particulier', 'generique',
];

export type CopilotMode = 'quick' | 'advanced' | 'report';

/** Niveau de modèle demandé. Doit rester aligné sur TIER_RATES et PLAN_POLICY
 *  dans supabase/functions/copilot-chat/index.ts — le serveur revalide toute
 *  valeur reçue via resolveTier(plan, tier). */
export type ModelTier = 'haiku' | 'sonnet' | 'opus';

export const CREDIT_COST: Record<CopilotMode, number> = {
  quick: 5,
  advanced: 15,
  report: 30,
};

export const V1_AVAILABLE_MODES: CopilotMode[] = ['quick', 'advanced'];
export const V1_MODES: CopilotMode[] = V1_AVAILABLE_MODES;

export interface PluContextRef {
  zone_code?: string;
  zone_libelle?: string;
  source?: string;
  ruleset?: unknown;
  oap?: unknown;
}

// ─── V1.1 — Contexte de page ──────────────────────────────────────────────────

export interface PageContextRef {
  pathname: string;
  space?: string;
  mode?: string;
  tab?: string;
  /** BILAN-INDICES-5 : code commune INSEE du deal, SEULEMENT sur la page d'un deal (lib/codeInseeDeal.ts). */
  code_insee?: string;
  code_insee_origine?: 'deal';
}

export interface ActiveDealRef {
  id: string;
  title?: string;
  address?: string;
  parcelId?: string | null;
  surface?: number | null;
  purchasePrice?: number | null;
  resalePrice?: number | null;
  worksBudget?: number | null;
  status?: string;
}

// ─── V1.4 — Transport GTFS PostGIS ───────────────────────────────────────────
// Score de mobilité calculé depuis la table mobility_stops (56k stops).
// Plus précis que transport legacy (OSM/IDFM). Prioritaire pour le Copilot.
//
// Règle Copilot 4dodicies :
//   - Utiliser transport_gtfs.total plutôt que transport.score (legacy)
//   - Citer les pillars si pertinent : rail (RER/Métro/TGV/TER), urban, employment, multimodal
//   - Ne jamais confondre pillars.rail avec le SmartScore global (règle 4decies)
//   - Si is_urban=false ET pillars.rail > 0 → mentionner TER/TGV même hors agglo

export interface TransportGtfsSnapshot {
  /** Score global /100 */
  total: number;
  pillars: {
    /** Métro, RER, TGV, TER */
    rail:       number | null;
    /** Bus, tram, réseau urbain */
    urban:      number | null;
    /** Accessibilité bassins d'emploi */
    employment: number | null;
    /** Qualité des correspondances */
    multimodal: number | null;
  };
  /** Distance au stop le plus proche (mètres) */
  nearest_stop_m:  number | null;
  has_metro_train: boolean;
  has_tram:        boolean;
  /** false = zone rurale / péri-urbaine */
  is_urban:        boolean;
  /** Label humain ex. "Bien desservi" */
  label:   string;
  summary: string;
}

// ─── V1.2 — Snapshot prédictif (17 sources moteur Mimmoza) ───────────────────
// Transmis par le front depuis le localStorage (snapshot Marchand + Investisseur).
// Injecté directement dans le system prompt de copilot-chat — zéro appel réseau.

export interface PredictiveSnapshotContext {
  // ── DVF ──────────────────────────────────────────────────────
  dvf?: {
    prix_m2_median?:     number | null;
    nb_transactions?:    number | null;
    evolution_prix_pct?: number | null;
    prix_m2_min?:        number | null;
    prix_m2_max?:        number | null;
  } | null;
  // ── Scores marché ─────────────────────────────────────────────
  market_scores?: {
    global?:          number | null;
    demande?:         number | null;
    offre?:           number | null;
    accessibilite?:   number | null;
    environnement?:   number | null;
    transport_exclu?: boolean;
  } | null;
  // ── INSEE / Démographie ───────────────────────────────────────
  insee?: {
    population?:    number | null;
    densite?:       number | null;
    revenu_median?: number | null;
    taux_chomage?:  number | null;
    taux_pauvrete?: number | null;
    pct_75_plus?:   number | null;
    pct_etudiants?: number | null;
    commune_nom?:   string | null;
    departement?:   string | null;
  } | null;
  // ── BPE — équipements ─────────────────────────────────────────
  bpe?: {
    score?:              number | null;
    total_equipements?:  number | null;
    nb_ecoles?:          number | null;
    nb_pharmacies?:      number | null;
    nb_supermarches?:    number | null;
    commerces_count?:    number | null;
    sante_count?:        number | null;
    education_count?:    number | null;
    loisirs_count?:      number | null;
  } | null;
  // ── Transport legacy (OSM/IDFM) — maintenu pour rétro-compat ─
  transport?: {
    score?:           number | null;
    has_metro_train?: boolean;
    has_tram?:        boolean;
    nearest_stop_m?:  number | null;
    is_urban?:        boolean;
  } | null;
  // ── Transport GTFS PostGIS (v4.4) — prioritaire pour le Copilot
  transport_gtfs?: TransportGtfsSnapshot | null;
  // ── Géorisques ───────────────────────────────────────────────
  georisques?: {
    nb_risques?:          number | null;
    inondation?:          boolean | null;
    sismique?:            number | null;
    retrait_gonflement?:  boolean | null;
    radon?:               number | null;
    cavites?:             boolean | null;
  } | null;
  // ── Rentabilité ───────────────────────────────────────────────
  rentabilite?: {
    rendement_brut?:     number | null;
    rendement_net?:      number | null;
    cashflow_mensuel?:   number | null;
    marge_brute?:        number | null;
    marge_brute_pct?:    number | null;
    prix_revente_cible?: number | null;
    /** TRI equity en %, tel que persisté par le panneau Rentabilité. */
    tri_pct?: number | null;
    /** Coût de projet : prix d'achat + travaux + frais. */
    cout_projet?: number | null;
    /** Coût d'acquisition seul. */
    cout_achat?: number | null;
  } | null;
  // ── Sources individuelles ─────────────────────────────────────
  dpe?:               string | null;   // "A"–"G"
  dpe_source?:        string | null;   // "ademe" | "snap" | "manual"
  plu_zone?:          string | null;
  sitadel_score?:     number | null;
  demographie_score?: number | null;
  loyer_median_zone?: number | null;   // €/m²/mois
  travaux_budget?:    number | null;   // € HT (simulateur de travaux ou travaux saisis HT)
  // INTÉGRATION 14 (D-MB2) : régime de TVA de la revente ; « exoneree » → travaux comptés TTC au bilan.
  travaux_regime_tva_revente?: 'exoneree' | 'marge' | 'prix_total' | null;
  fiscal_regime?:     string | null;
  bce_rate?:          number | null;
  bce_pressure_label?: string | null;
  horizon_mois?:      number | null;
  // ── Méta ──────────────────────────────────────────────────────
  deal_id?:           string | null;
  deal_label?:        string | null;
  generated_at?:      string | null;
  sources_count?:     number | null;
}

// ─── V1.3 — Valuation Engine (moteur de valorisation Mimmoza) ────────────────
// Transmis par AnalysePage quand le valuation engine a produit un résultat.
// Complète predictive_snapshot avec les données financières et de valorisation.

export interface ValuationEngineContext {
  // ── Valorisation ──────────────────────────────────────────────
  estimatedValue?:    number;
  minEstimatedValue?: number;
  maxEstimatedValue?: number;

  marketPriceM2?:   number;
  valuationBasis?:  string;

  // ── Scores ────────────────────────────────────────────────────
  confidenceScore?:  number;
  opportunityScore?: number;
  marketPosition?:   string;
  securityScore?:    number;

  // ── Localisation ──────────────────────────────────────────────
  locationScore?:     number;
  locationBreakdown?: Record<string, number>;

  // ── Rendements ────────────────────────────────────────────────
  estimatedRent?: number;
  grossYield?:    number;
  netYield?:      number;

  // ── Contextes spécialisés ─────────────────────────────────────
  rehab?:    unknown;
  promoteur?: unknown;

  // ── Analyse qualitative ───────────────────────────────────────
  strengths?:  string[];
  weaknesses?: string[];
  warnings?:   string[];

  recommendation?: string;

  // ── Méta ──────────────────────────────────────────────────────
  meta?: Record<string, unknown>;
}

// ─────────────────────────────────────────────────────────────────────────────

export interface MimmozaContext {
  vertical: Vertical;
  route: string;
  /** VIS-17 : instantané du parcours guidé (ce que seul l'écran connaît : brief projet local, réglages film / visite). */
  parcours?: unknown;
  parcel?: ParcelContextRef;
  study?: StudyContextRef;
  listing?: ListingContextRef;
  user?: UserContextRef;
  plu?: PluContextRef;
  // V1.1
  pageContext?: PageContextRef;
  activeDeal?: ActiveDealRef;
  // V1.2 — snapshot prédictif (17 sources, transmis par le front)
  predictive_snapshot?: PredictiveSnapshotContext | null;
  // V1.3 — résultat du valuation engine (valorisation + rendements + analyse)
  valuation_engine?: ValuationEngineContext | null;
  // V1.5 — étude de risques déjà calculée (risk-study), poussée par la page Risques.
  // Forme brute { meta, scores, data, categories, insights }. Injectée dans le
  // system prompt → le Copilot répond aux questions de risques sans appeler d'outil.
  risk_study?: Record<string, unknown> | null;
  /**
   * BRANCHEMENTS-CHAT-2 — DPGF de la maquette (écran « BIM & coût des travaux ») pour le bilan programme du chat :
   * `{ lots, totalLotsHT, source, aleasTaux, lignesARenseigner, complet }` (src/lib/bim/dpgfContexteChat.ts), relue sans
   * confiance par copilot-chat, utilisée seulement si COPILOT_CHAINE_RENDUS=actif.
   */
  travauxDpgf?: TravauxDpgfChat;
  // V1.6 — analyse de plan (Réhabilitation) : summary, pièces, surface, anomalies
  plan_analysis?: PlanAnalysisContext | null;
}

export interface PlanAnalysisContext {
  summary: string | null;
  surface_retenue_m2: number | null;
  room_count: number;
  rooms: Array<{ label: string; surfaceM2: number }>;
  anomalies: Array<{ severity?: string; title?: string; category?: string }>;
}

export interface ParcelContextRef {
  id: string;
  address?: string;
  commune?: string;
  code_postal?: string;
  code_insee?: string;
  cadastral_ref?: string;
  surface_m2?: number;
  plu_zone?: string;
  lat?: number;
  lng?: number;
}

export interface StudyContextRef {
  id: string;
  type: string;
  title?: string;
}

export interface ListingContextRef {
  listing_id?: string;
  url?: string;
  city?: string;
  zip_code?: string;
  price?: number;
  surface?: number;
  property_type?: string;
}

export interface UserContextRef {
  id: string;
  role?: string;
  plan?: 'free' | 'pro' | 'enterprise';
}

export type ContentBlock =
  | TextBlock
  | ToolUseBlock
  | ToolResultBlock
  | CitationBlock;

export interface TextBlock {
  type: 'text';
  text: string;
}

export interface ToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: unknown;
  is_error?: boolean;
}

export interface CitationBlock {
  type: 'citation';
  source: string;
  url?: string;
  snippet?: string;
}

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

export interface CopilotMessage {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MessageRole;
  content: ContentBlock[];
  mode?: CopilotMode;
  model?: string;
  input_tokens?: number;
  output_tokens?: number;
  credits_cost: number;
  latency_ms?: number;
  finish_reason?: string;
  error?: string;
  created_at: string;
}

export interface CopilotConversation {
  id: string;
  user_id?: string;
  title: string;
  vertical: Vertical;
  context_parcel_id?: string | null;
  context_route?: string | null;
  context_study_id?: string | null;
  pinned: boolean;
  archived: boolean;
  last_message_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type ToolCallStatus = 'pending' | 'success' | 'error';

export interface CopilotToolCall {
  id: string;
  message_id: string;
  conversation_id: string;
  tool_name: string;
  tool_input: unknown;
  tool_output?: unknown;
  status: ToolCallStatus;
  error?: string;
  duration_ms?: number;
  created_at: string;
}

export type AnalysisType =
  | 'parcel' | 'study' | 'market' | 'risk' | 'financial' | 'custom';

export interface CopilotAnalysis {
  id: string;
  user_id: string;
  conversation_id?: string;
  message_id?: string;
  type: AnalysisType;
  vertical: Vertical;
  title: string;
  parcel_id?: string;
  study_id?: string;
  payload: AnalysisPayload;
  pdf_url?: string;
  created_at: string;
}

export interface AnalysisPayload {
  sections: AnalysisSection[];
  scores?: Record<string, number>;
  recommendations?: string[];
  warnings?: string[];
}

export interface AnalysisSection {
  id: string;
  title: string;
  content: string;
  citations?: Array<{ source: string; url?: string }>;
}

export type CreditKind =
  | 'monthly_grant' | 'purchase' | 'admin_grant'
  | 'reservation' | 'settlement' | 'refund' | 'rollover';

export interface CopilotCreditLedgerEntry {
  id: string;
  user_id: string;
  amount: number;
  kind: CreditKind;
  reason?: string;
  conversation_id?: string;
  message_id?: string;
  reservation_id?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface CopilotCreditState {
  balance: number;
  monthly_grant: number;
  used_this_month: number;
  next_reset?: string;
}

/** V1.7 — Pièce jointe d'un message (images + PDF).
 *  Le fichier est encodé en base64 côté front et transmis dans la requête ;
 *  il n'est PAS persisté. copilot-chat le convertit en bloc image/document
 *  Anthropic pour le tour courant uniquement — l'historique relu depuis
 *  copilot_messages est du texte, donc le modèle ne « revoit » pas le fichier
 *  aux tours suivants.
 *  Types acceptés (revalidés serveur) : image/png, image/jpeg, image/gif,
 *  image/webp, application/pdf. */
export interface CopilotAttachment {
  /** MIME type du fichier. */
  mediaType: string;
  /**
   * Contenu en base64, SANS le préfixe `data:…;base64,` (voie V1.7, images ≤ 3 Mo).
   * V1.8 : absent pour une pièce envoyée par stockage (référence ci-dessous).
   */
  data?: string;
  /** Nom d'origine, pour l'affichage des pastilles côté UI. */
  name?: string;
  /** V1.8 — chemin dans le bucket privé copilot-pieces-jointes (PDF ≤ 50 Mo, image ≤ 5 Mo). */
  storagePath?: string;
  /** V1.8 — taille en octets (revérifiée côté serveur). */
  size?: number;
  /** V1.8 — texte extrait page par page, déposé à côté du PDF (`storagePath + .texte.json`). */
  textePath?: string;
}

export interface CopilotChatRequest {
  conversation_id?: string;
  message: string;
  mode: CopilotMode;
  /** Niveau de modèle demandé. Revalidé par resolveTier côté serveur. */
  tier?: ModelTier;
  /** V1.7 — Pièces jointes du message courant. Max 5 ; base64 ~4,5 Mo cumulés, ou références Storage (V1.8, 50 Mo par fichier). */
  attachments?: CopilotAttachment[];
  context: MimmozaContext;
}

export type CopilotStreamEvent =
  | { type: 'reservation'; reserved_credits: number; remaining: number }
  | { type: 'conversation'; conversation_id: string }
  | { type: 'message_start'; message_id: string }
  | { type: 'token'; delta: string }
  | { type: 'tool_use_start'; call: { id: string; name: string; input: unknown } }
  | { type: 'tool_use_end'; call: { id: string; name: string; output: unknown; duration_ms: number; status: string; error?: string } }
  // `mode` et `tier` sont ceux RÉELLEMENT appliqués par le serveur, qui les
  // dérive du plan et écrase la demande du client. Optionnels : un serveur
  // antérieur à cette évolution ne les envoie pas.
  | { type: 'done'; message_id: string; final_credits: number; mode?: CopilotMode; tier?: ModelTier }
  // `message_id` n'est présent que si une réponse PARTIELLE a été persistée
  // côté serveur : le texte déjà écrit a été sauvegardé malgré l'interruption.
  | { type: 'error'; error: string; refunded_credits?: number; message_id?: string }
  // Agent autonome : MimmozIA propose une mission longue avec son devis.
  // Forme tolérante (champs à plat ou sous `mission`), lue par
  // agent/agentLogique.ts → lirePropositionDevis.
  | { type: 'mission_devis'; id?: string; mission_id?: string; objectif?: string; devis?: unknown; mission?: unknown }
  // ORCH (c) / intégration MPP 2 : réponse en composants (interrupteur COPILOT_REPONSE_BLOCS). `final: false` =
  // progression du tour (ignorée par l'interface) ; `final: true` = message de blocs validé par le serveur.
  | { type: 'blocs'; blocs: unknown; final: boolean }
  // V1.8 — documents lus à ce tour (pièces par stockage) et supplément de jetons réservé.
  | {
      type: 'documents';
      documents: Array<{ nom: string; mode: string; description: string; tokens: number; nouvelle: boolean }>;
      erreurs: string[]; tokens: number; jetons_supplementaires: number;
    };

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  vertical_scope?: Vertical[];
  available_in_modes: CopilotMode[];
}

export type CopilotErrorCode =
  | 'INSUFFICIENT_CREDITS'
  | 'INVALID_MODE'
  | 'CONTEXT_REQUIRED'
  | 'TOOL_ERROR'
  | 'LLM_ERROR'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface CopilotError {
  code: CopilotErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type ChatMessageStatus = 'streaming' | 'complete' | 'error';

export interface ActiveToolCall {
  id: string;
  name: string;
  input?: unknown;
  output?: unknown;
  status: 'running' | 'success' | 'error' | string;
  durationMs?: number;
  error?: string;
}

/**
 * Ce qu'une action est devenue. `copilot_tool_calls` n'enregistre que la
 * proposition du modèle ; sans cette trace, recharger une conversation
 * afficherait « action proposée » sur une opération déjà créée — et en mode
 * autonome, la carte se relancerait toute seule.
 */
export type ActionOutcome = 'done' | 'failed' | 'refused';

export interface ActionRun {
  messageId: string;
  actionKind: string;
  params: Record<string, unknown>;
  outcome: ActionOutcome;
  /** L'utilisateur a confirmé, ou le mode autonome a tranché. */
  decidedBy: 'user' | 'auto';
  message?: string;
  studyId?: string;
  navigatedTo?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ActiveToolCall[];
  mode?: CopilotMode;
  /**
   * Mode et niveau RÉELLEMENT appliqués, renvoyés par le serveur à la fin du
   * flux. À ne pas confondre avec `mode` ci-dessus, qui est celui DEMANDÉ :
   * le serveur écrase la demande selon le plan, et l'écart entre les deux est
   * précisément ce qui permet de dire à l'utilisateur qu'un niveau supérieur
   * existe. Absents sur les messages relus depuis la base.
   */
  effectiveMode?: CopilotMode;
  effectiveTier?: ModelTier;
  status: ChatMessageStatus;
  error?: string;
  createdAt: string;
  /**
   * Intégration MPP 2 (contrat UI-2 `_shared/conversation/blocs.ts`) : message de blocs reçu par l'événement SSE FINAL
   * `blocs` (`final: true`) de copilot-chat. Jamais rempli par les événements intermédiaires ni par les jetons ; absent
   * des messages relus (les blocs sont alors lus dans le ```mimmoza-blocs``` persisté du texte). Validé à l'affichage.
   */
  blocs?: unknown;
}

export type CopilotStatus = 'idle' | 'streaming' | 'error';

// ─── Alias pour copilotClient.ts ──────────────────────────────────────────────
export type CopilotMimmozaContext = MimmozaContext & {
  listing_id?: string;
  url?: string;
  city?: string;
  zip_code?: string;
  price?: number;
  surface?: number;
  property_type?: string;
};