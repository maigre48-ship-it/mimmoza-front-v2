// src/spaces/copilot/lib/copilotClient.ts
// PATCH V1.1 : buildEnrichedContext inclut activeDeal + pageContext
// PATCH V1.2 : predictive_snapshot transmis explicitement (LOT 6)
// PATCH V1.3 : valuation_engine transmis explicitement (LOT 7)
// PATCH V1.4 : pageSnapshot transmis explicitement (donnees visibles a l'ecran)
// PATCH V1.5 : risk_study transmis explicitement (LOT 9 — etude de risques deja calculee)
// =============================================================

import { supabase } from '@/lib/supabase';
import { getActiveCopilotContext } from '../store/activeCopilotContext.store';
import { track } from '@/lib/mimmozia/track';
import { followupContext } from '../followup/followupRepository';
import type {
  ActionRun,
  ActiveToolCall,
  ChatMessage,
  CopilotChatRequest,
  CopilotConversation,
  CopilotMimmozaContext,
  CopilotStreamEvent,
} from '../types/copilot.types';
import { SSEParser } from './streamParser';
import {
  MESSAGES_REPRISE,
  fusionnerSuites,
  porteMarqueurInterruption,
  type ReponseServeur,
} from '../store/repriseFlux';
import { getChainState } from '@/spaces/promoteur/shared/promoteurChain';
import { getActiveStudyId } from '../actions/copilotActions';
import { pageContextPourEnvoi } from './codeInseeDeal';

export class CopilotClientError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = 'CopilotClientError';
  }
}

function functionsBaseUrl(): string {
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (!url) throw new CopilotClientError('CONFIG', 'VITE_SUPABASE_URL manquant');
  return `${url}/functions/v1`;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token)
    throw new CopilotClientError('UNAUTHORIZED', 'Aucune session active. Reconnecte-toi.');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (anon) headers['apikey'] = anon;

  return headers;
}

function extractText(content: unknown): string {
  if (typeof content === 'string') return content;

  if (Array.isArray(content)) {
    return content
      .filter((b) => b && typeof b === 'object' && (b as { type?: string }).type === 'text')
      .map((b) => (b as { text?: string }).text ?? '')
      .join('\n');
  }

  return '';
}

// =============================================================
// buildEnrichedContext — V1.5
// ─────────────────────────────────────────────────────────────
// Injecte les données listing, deal actif, pageContext,
// le predictive_snapshot (LOT 6 — 17 sources prédictives),
// le valuation_engine (LOT 7 — valorisation + rendements + analyse),
// le pageSnapshot (donnees visibles a l'ecran de la page courante)
// ET le risk_study (LOT 9 — etude de risques deja calculee, page Risques).
// =============================================================
function buildEnrichedContext(
  requestContext: CopilotChatRequest['context'],
): CopilotMimmozaContext {
  const reqCtx = requestContext ?? {};
  const active = getActiveCopilotContext();

  // ── Données listing depuis le store ────────────────────────
  const listingFromStore = {
    listing_id: active.activeListingId,
    url: active.listingUrl,
    city: active.city,
    zip_code: active.zipCode,
    price: active.price,
    surface: active.surface,
    property_type: active.propertyType,
  };

  const mergedListing = {
    ...listingFromStore,
    ...(reqCtx.listing ?? {}),
  };

  const hasListingData = Object.values(mergedListing).some(
    (v) => v !== undefined && v !== null && v !== '',
  );

  // Le serveur attend `code_insee`, `lat` et `lng` sur la parcelle : ils
  // évitent aux outils géolocalisés de re-résoudre la commune à chaque appel,
  // et lèvent les homonymies. Ils n'étaient jamais transmis.
  // `id` est obligatoire dans ParcelContextRef : sans référence cadastrale il
  // n'y a pas de parcelle à décrire, et les coordonnées seules n'en font pas une.
  const parcelFromActive = active.parcelId
    ? {
        id: active.parcelId,
        ...(active.codeInsee ? { code_insee: active.codeInsee } : {}),
        ...(active.latitude != null ? { lat: active.latitude } : {}),
        ...(active.longitude != null ? { lng: active.longitude } : {}),
      }
    : undefined;

  // Si la page a fourni sa propre parcelle, on la complète des champs
  // géographiques du contexte actif qu'elle n'aurait pas renseignés.
  const parcel = reqCtx.parcel
    ? {
        ...reqCtx.parcel,
        ...(reqCtx.parcel.code_insee == null && active.codeInsee ? { code_insee: active.codeInsee } : {}),
        ...(reqCtx.parcel.lat == null && active.latitude != null ? { lat: active.latitude } : {}),
        ...(reqCtx.parcel.lng == null && active.longitude != null ? { lng: active.longitude } : {}),
      }
    : parcelFromActive;

  const listingRootFields = hasListingData
    ? {
        listing_id: mergedListing.listing_id,
        url: mergedListing.url,
        city: mergedListing.city,
        zip_code: mergedListing.zip_code,
        price: mergedListing.price,
        surface: mergedListing.surface,
        property_type: mergedListing.property_type,
      }
    : {};

  // ── V1.1 — Deal actif et contexte de page ─────────────────
  const activeDeal = active.activeDeal;
  const pageContext = active.pageContext;

  // ── V1.2 — Snapshot prédictif (LOT 6) ─────────────────────
  // Transmis explicitement depuis reqCtx (buildContext l'a lu
  // depuis contextHints.predictive_snapshot du copilotStore).
  const predictiveSnapshot = reqCtx.predictive_snapshot ?? null;

  // ── V1.3 — Valuation Engine (LOT 7) ───────────────────────
  // Transmis explicitement depuis reqCtx (buildContext l'a lu
  // depuis contextHints.valuation_engine du copilotStore).
  const valuationEngine = reqCtx.valuation_engine ?? null;

  // ── V1.4 — Snapshot libre de page ─────────────────────────
  // Donnees visibles a l'ecran de la page courante (ex : valorisation
  // rehabilitation). Pousse par la page via setActiveCopilotContext.
  const pageSnapshot = active.pageSnapshot ?? null;
  console.log("[copilotClient] active.pageSnapshot au moment de l'envoi:", JSON.stringify(active.pageSnapshot));

  // ── V1.5 — Étude de risques (LOT 9) ───────────────────────
  // Résultat risk-study déjà calculé sur la page Risques, poussé par
  // la page via setActiveCopilotContext. Le Copilot répond aux
  // questions de risques sans appeler d'outil.
  const riskStudy = active.risk_study ?? null;

  // ── BRANCHEMENTS-CHAT-2 — DPGF de la maquette ─────────────
  // Poussée par l'écran « BIM & coût des travaux » (EcranBimCout) ; relue sans confiance par copilot-chat.
  const travauxDpgf = active.travauxDpgf ?? null;

  // ── Construction du contexte enrichi ──────────────────────
  const enriched: CopilotMimmozaContext = {
    // Spread du context appelant (study, user, plu…)
    ...reqCtx,

    // Champs listing à la racine (priorité sur le spread reqCtx)
    ...listingRootFields,

    // vertical/route calculés AVEC fallback, réaffectés APRÈS le
    // spread reqCtx pour que le fallback ne soit pas écrasé.
    vertical: reqCtx.vertical ?? active.vertical ?? 'generique',
    route: reqCtx.route ?? active.route ?? window.location.pathname,

    // Parcel enrichi
    parcel,

    // Listing en objet imbriqué (compatibilité future)
    ...(hasListingData ? { listing: mergedListing } : {}),

    // V1.1 — Deal actif (donne le contexte projet au LLM)
    ...(activeDeal ? { activeDeal } : {}),

    // V1.1 — Page context (espace / mode / onglet)
    // BILAN-INDICES-5 : le code commune du deal n'est envoyé que depuis la page de deal qui l'a posé.
    ...(pageContext ? { pageContext: pageContextPourEnvoi(pageContext, window.location.pathname) } : {}),

    // V1.4 — Snapshot libre de la page courante (donnees a l'ecran)
    ...(pageSnapshot ? { pageSnapshot } : {}),

    // V1.5 — Étude de risques déjà calculée (page Risques)
    ...(riskStudy ? { risk_study: riskStudy } : {}),

    // BRANCHEMENTS-CHAT-2 — DPGF de la maquette (bilan programme du chat)
    ...(travauxDpgf ? { travauxDpgf } : {}),

    // V1.2 — Snapshot prédictif : réaffecté APRÈS le spread pour
    // éviter tout écrasement par un champ homonyme dans reqCtx.
    predictive_snapshot: predictiveSnapshot,

    // V1.3 — Valuation Engine : réaffecté APRÈS le spread pour
    // éviter tout écrasement par un champ homonyme dans reqCtx.
    valuation_engine: valuationEngine,
  };

  return enriched;
}

// =============================================================
// Chaîne d'opération promoteur
// ─────────────────────────────────────────────────────────────
// Sans cet état, le copilote ne peut pas piloter : il ignore où en est le
// projet, ce qui est périmé et ce qui est lançable. On l'injecte dans le
// contexte plutôt que d'ajouter un outil — c'est une lecture systématique,
// pas une décision du modèle, et ça évite un aller-retour.
// =============================================================
async function withPromoteurChain(
  ctx: CopilotMimmozaContext,
): Promise<CopilotMimmozaContext> {
  const studyId = getActiveStudyId();
  if (!studyId) return ctx;
  try {
    const chain = await getChainState(studyId);
    if (!chain.length) return ctx;
    return {
      ...ctx,
      promoteur_chain: {
        study_id: studyId,
        steps: chain.map((s) => ({
          step: s.step,
          label: s.label,
          route: s.route,
          status: s.status,
          produced_by: s.producedBy,
          blocked_by: s.blockedBy,
          runnable: s.runnable,
        })),
      },
    } as CopilotMimmozaContext;
  } catch {
    return ctx;  // le chat doit répondre même si la chaîne est indisponible
  }
}

export async function streamCopilotChat(params: {
  request: CopilotChatRequest;
  signal?: AbortSignal;
  onEvent: (event: CopilotStreamEvent) => void;
}): Promise<void> {
  const { request, signal, onEvent } = params;
  const headers = await getAuthHeaders();

  let projectFollowup: Record<string,unknown>|null = null;
  try { projectFollowup = await followupContext(request.conversation_id ?? null); } catch { projectFollowup = { unavailable:true }; }
  const enrichedRequest: CopilotChatRequest = {
    ...request,
    context: { ...await withPromoteurChain(buildEnrichedContext(request.context)), project_followup: projectFollowup } as CopilotMimmozaContext,
  };

  // ── Signal d'apprentissage MimmozIA : une analyse copilot part. On verse au
  //    profil le vertical (→ module), la ville et le type de bien issus du
  //    contexte enrichi. Fire-and-forget, no-op si apprentissage désactivé.
  try {
    const ctx = enrichedRequest.context as unknown as Record<string, unknown>;
    const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const vertical = s(ctx.vertical);
    const mod = vertical && vertical !== 'generique' ? vertical : undefined;
    const city = s(ctx.city);
    const propertyType = s(ctx.property_type);
    const zip = s(ctx.zip_code);
    const surface = n(ctx.surface);
    const route = s(ctx.route);
    void track('tool_call', {
      ...(mod ? { module: mod } : {}),
      ...(city ? { city } : {}),
      ...(propertyType ? { property_type: propertyType } : {}),
      ...(zip ? { zip_code: zip } : {}),
      ...(surface != null ? { surface } : {}),
      ...(route ? { route } : {}),
    });
  } catch {
    /* silencieux */
  }

  const res = await fetch(`${functionsBaseUrl()}/copilot-chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify(enrichedRequest),
    signal,
  });

  if (!res.ok) {
    let code = 'HTTP_ERROR';
    let message = `Erreur ${res.status}`;

    try {
      const err = await res.json();
      code = err.code ?? code;
      message = err.message ?? message;
    } catch {
      // corps non-JSON
    }

    throw new CopilotClientError(code, message, res.status);
  }

  if (!res.body) {
    throw new CopilotClientError('NO_BODY', 'Réponse sans flux');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SSEParser(onEvent);

  // Garde d'inactivité : une connexion « pendue » (proxy, veille du poste, Wi-Fi
  // perdu sans fermeture TCP) laissait la réponse en cours indéfiniment — seul
  // « Arrêter » en sortait, avec un texte tronqué. Le serveur émet un battement
  // toutes les 15 s et ne reste jamais muet plus de ~60 s : au-delà de 95 s
  // sans un octet, on considère le flux coupé et la reprise prend le relais.
  const lireAvecGarde = async () => {
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          minuteur = setTimeout(
            () => reject(new CopilotClientError('STREAM_STALLED', 'Flux inactif depuis 95 s')),
            INACTIVITE_FLUX_MAX_MS,
          );
        }),
      ]);
    } finally {
      clearTimeout(minuteur);
    }
  };

  try {
    while (true) {
      const { value, done } = await lireAvecGarde();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
  } catch (err) {
    try { await reader.cancel(); } catch { /* déjà fermé */ }
    throw err;
  }

  parser.flush();
}

/** Silence maximal toléré sur le flux avant de le déclarer coupé. */
export const INACTIVITE_FLUX_MAX_MS = 95_000;

export async function fetchBalance(): Promise<number> {
  // Solde unifie : on lit credit_accounts.current_credits (le meme compteur
  // que "Mon compte" et l'Analyse rapide), pas l'ancien copilot_credits_balance.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;

  const { data, error } = await supabase
    .from('credit_accounts')
    .select('current_credits')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !data) return 0;
  const credits = (data as { current_credits: number }).current_credits;
  return typeof credits === 'number' ? credits : 0;
}

/**
 * Liste des conversations.
 *
 * La limite était à 50 pour 177 conversations non archivées : les plus
 * anciennes n'apparaissaient tout simplement pas dans la barre latérale, sans
 * message ni bouton « voir plus ». Un historique tronqué en silence est pire
 * qu'un historique paginé.
 *
 * On monte à 500 et on cesse de faire `select('*')` — les colonnes de contexte
 * (`context_parcel_id`, `context_route`, `context_study_id`) ne servent pas à
 * la liste. Le gain sur la charge compense largement les lignes en plus.
 */
export async function fetchConversations(limit = 500): Promise<CopilotConversation[]> {
  const { data, error } = await supabase
    .from('copilot_conversations')
    .select('id, title, vertical, pinned, archived, last_message_at, created_at, updated_at')
    .eq('archived', false)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (error) {
    throw new CopilotClientError('FETCH_CONVERSATIONS', error.message);
  }

  return (data ?? []) as CopilotConversation[];
}

/**
 * Appels d'outils d'une conversation, regroupés par message.
 *
 * Une seule requête pour toute la conversation : le N+1 par message ferait
 * autant d'allers-retours qu'il y a de réponses.
 *
 * Note sur l'ordre : l'Edge Function insère ces lignes en lot, donc elles
 * partagent le même `created_at` à la microseconde près et l'ordre au sein d'un
 * message n'est pas restituable. C'est sans conséquence ici — les cartes d'un
 * même message sont indépendantes — mais ça le deviendrait le jour où on
 * voudrait rejouer un enchaînement.
 */
async function fetchToolCalls(conversationId: string): Promise<Map<string, ActiveToolCall[]>> {
  const { data, error } = await supabase
    .from('copilot_tool_calls')
    .select('id, message_id, tool_name, tool_input, tool_output, status, error, duration_ms')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  const byMessage = new Map<string, ActiveToolCall[]>();
  // L'historique reste lisible sans ses cartes d'outils : on n'empêche pas la
  // conversation de s'ouvrir pour autant.
  if (error || !data) {
    if (error) console.warn('[copilot] tool calls non relus:', error.message);
    return byMessage;
  }

  for (const row of data as Record<string, unknown>[]) {
    const messageId = String(row.message_id);
    const list = byMessage.get(messageId) ?? [];
    list.push({
      id: String(row.id),
      name: String(row.tool_name),
      input: row.tool_input ?? undefined,
      output: row.tool_output ?? undefined,
      status: String(row.status),
      durationMs: typeof row.duration_ms === 'number' ? row.duration_ms : undefined,
      error: typeof row.error === 'string' ? row.error : undefined,
    });
    byMessage.set(messageId, list);
  }
  return byMessage;
}

/** Trace des actions exécutées dans cette conversation, dans l'ordre. */
export async function fetchActionRuns(conversationId: string): Promise<ActionRun[]> {
  const { data, error } = await supabase
    .from('copilot_action_runs')
    .select('message_id, action_kind, params, outcome, decided_by, message, study_id, navigated_to, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error || !data) {
    if (error) console.warn('[copilot] action runs non relus:', error.message);
    return [];
  }

  return (data as Record<string, unknown>[]).map((row) => ({
    messageId: String(row.message_id),
    actionKind: String(row.action_kind),
    params: (row.params ?? {}) as Record<string, unknown>,
    outcome: row.outcome as ActionRun['outcome'],
    decidedBy: row.decided_by === 'auto' ? 'auto' : 'user',
    message: typeof row.message === 'string' ? row.message : undefined,
    studyId: typeof row.study_id === 'string' ? row.study_id : undefined,
    navigatedTo: typeof row.navigated_to === 'string' ? row.navigated_to : undefined,
    createdAt: String(row.created_at),
  }));
}

export async function fetchMessages(conversationId: string): Promise<ChatMessage[]> {
  const [messagesRes, toolCallsByMessage] = await Promise.all([
    supabase
      .from('copilot_messages')
      .select('id, role, content, mode, created_at, finish_reason')
      .eq('conversation_id', conversationId)
      .in('role', ['user', 'assistant'])
      .order('created_at', { ascending: true }),
    fetchToolCalls(conversationId),
  ]);

  const { data, error } = messagesRes;
  if (error) {
    throw new CopilotClientError('FETCH_MESSAGES', error.message);
  }

  const lus = (data ?? []).map(
    (row: Record<string, unknown>): ChatMessage => {
      const id = String(row.id);
      const text = extractText(row.content);
      // Une réponse interrompue côté serveur n'est PAS une réponse complète :
      // elle était relue comme telle, sans aucun signal pour l'utilisateur.
      const incomplete = row.role === 'assistant'
        && (row.finish_reason === 'interrupted' || porteMarqueurInterruption(text));
      return {
        id,
        role: row.role as 'user' | 'assistant',
        text,
        toolCalls: toolCallsByMessage.get(id) ?? [],
        mode: (row.mode as ChatMessage['mode']) ?? undefined,
        status: incomplete ? 'error' : 'complete',
        ...(incomplete ? { error: MESSAGES_REPRISE.interrompueEnBase } : {}),
        createdAt: String(row.created_at),
      };
    },
  );

  // Les « demandes de suite » (reprise automatique d'une réponse coupée) sont
  // des messages techniques : on les masque et on recolle leur réponse à celle
  // qu'elles prolongent. Les cartes d'outils des deux morceaux sont conservées.
  return fusionnerSuites(lus, (precedent, suite, texte) => ({
    ...suite,
    text: texte,
    toolCalls: [...precedent.toolCalls, ...suite.toolCalls],
    createdAt: precedent.createdAt,
  }));
}

/**
 * Réponses assistant d'une conversation, les plus récentes d'abord — utilisé
 * pour RELIRE en base une réponse dont le flux s'est coupé côté navigateur
 * (le serveur, lui, va au bout et la persiste).
 */
export async function fetchRecentAssistantReplies(conversationId: string, limit = 5): Promise<ReponseServeur[]> {
  const { data, error } = await supabase
    .from('copilot_messages')
    .select('id, content, finish_reason, created_at')
    .eq('conversation_id', conversationId)
    .eq('role', 'assistant')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new CopilotClientError('FETCH_MESSAGES', error.message);
  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    text: extractText(row.content),
    finishReason: typeof row.finish_reason === 'string' ? row.finish_reason : null,
    createdAt: String(row.created_at),
  }));
}
