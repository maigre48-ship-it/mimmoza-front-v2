import { supabase } from "@/lib/supabase";
import type {
  TokenLedgerDirection,
  TokenLedgerEntry,
  TokenLedgerReason,
} from "./billing.types";

// ─── Lecture solde ────────────────────────────────────────────────────────────

/**
 * Lit le solde de jetons actuel.
 * Source de vérité UNIQUE (MC-0b, 01/12/2026) : credit_accounts.current_credits.
 * billing_profiles.token_balance est obsolète (valeur figée, plus lue).
 */
export async function getTokenBalance(userId: string): Promise<number> {
  const { data, error } = await supabase
    .from("credit_accounts")
    .select("current_credits")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return (data as { current_credits: number } | null)?.current_credits ?? 0;
}

// ─── Écriture ledger ──────────────────────────────────────────────────────────

type WriteLedgerParams = {
  userId: string;
  direction: TokenLedgerDirection;
  amount: number;
  reason: TokenLedgerReason;
  featureCode?: string | null;
  sourceRef?: string | null;
  metadata?: Record<string, unknown>;
  isAdminAction?: boolean;
};

/**
 * Inscrit un mouvement et met à jour le solde atomiquement.
 *
 * Utilise la RPC `apply_token_ledger_entry` côté Supabase pour garantir
 * l'atomicité (lecture + calcul + écriture en une transaction). Depuis MC-0b,
 * elle déplace credit_accounts et journalise dans credit_transactions (plus
 * token_balance ni token_ledger).
 *
 * Retourne l'entrée créée avec le solde après mouvement.
 */
export async function writeLedgerEntry(
  params: WriteLedgerParams
): Promise<TokenLedgerEntry> {
  const {
    userId,
    direction,
    amount,
    reason,
    featureCode = null,
    sourceRef = null,
    metadata = {},
    isAdminAction = false,
  } = params;

  if (amount <= 0) {
    throw new Error(`[tokenLedger] amount invalide : ${amount}`);
  }

  const { data, error } = await supabase.rpc("apply_token_ledger_entry", {
    p_user_id: userId,
    p_direction: direction,
    p_amount: amount,
    p_reason: reason,
    p_feature_code: featureCode,
    p_source_ref: sourceRef,
    p_metadata: metadata,
    p_is_admin_action: isAdminAction,
  });

  if (error) throw error;

  return data as TokenLedgerEntry;
}

// ─── Crédit ───────────────────────────────────────────────────────────────────
//
// ⚠️ Les trois fonctions qui suivent ne marchent PLUS depuis le navigateur, et
// c'est voulu.
//
// `apply_token_ledger_entry` est une fonction SECURITY DEFINER : elle tourne
// avec les droits du propriétaire de la base. Elle acceptait `p_user_id` sans
// jamais vérifier que l'appelant était bien cet utilisateur, et elle était
// exécutable par `anon`. Autrement dit, la clé publique du bundle suffisait à
// se créditer des jetons — ou à en créditer n'importe qui.
//
// Depuis le 2026-08-04, la règle est : depuis une session utilisateur, on ne
// peut que se débiter soi-même. Créditer, ou toucher au compte d'un tiers,
// exige le `service_role` — donc une Edge Function ou un webhook Stripe.
//
// Ces trois helpers sont exportés mais appelés nulle part. Quand vous les
// brancherez, ce sera côté serveur, pas ici. Un appel depuis le front lèvera
// « INTERDIT: un credit ne part pas du client ».
// Voir supabase/security/2026-08-04_billing_definer_functions.sql

/** Crédite des jetons suite à un achat de pack. À appeler depuis un webhook. */
export async function creditTokensForPackPurchase(params: {
  userId: string;
  amount: number;
  packCode: string;
  stripePaymentIntentId: string;
}): Promise<TokenLedgerEntry> {
  return writeLedgerEntry({
    userId: params.userId,
    direction: "credit",
    amount: params.amount,
    reason: "pack_purchase",
    sourceRef: params.stripePaymentIntentId,
    metadata: { pack_code: params.packCode },
  });
}

/** Crédite des jetons offerts à l'activation d'un plan. */
export async function creditTokensForSubscription(params: {
  userId: string;
  amount: number;
  planCode: string;
  stripeSubscriptionId: string;
}): Promise<TokenLedgerEntry> {
  return writeLedgerEntry({
    userId: params.userId,
    direction: "credit",
    amount: params.amount,
    reason: "subscription_grant",
    sourceRef: params.stripeSubscriptionId,
    metadata: { plan_code: params.planCode },
  });
}

/** Ajustement manuel admin (crédit). */
export async function adminCreditTokens(params: {
  userId: string;
  amount: number;
  note?: string;
}): Promise<TokenLedgerEntry> {
  return writeLedgerEntry({
    userId: params.userId,
    direction: "credit",
    amount: params.amount,
    reason: "admin_adjustment",
    metadata: { note: params.note ?? "" },
    isAdminAction: true,
  });
}

// ─── Débit ────────────────────────────────────────────────────────────────────

/**
 * Débite des jetons pour usage d'une feature.
 * Vérifie préalablement que le solde est suffisant.
 */
export async function debitTokensForFeature(params: {
  userId: string;
  amount: number;
  featureCode: string;
  metadata?: Record<string, unknown>;
}): Promise<TokenLedgerEntry> {
  const balance = await getTokenBalance(params.userId);
  if (balance < params.amount) {
    throw new Error(
      `[tokenLedger] solde insuffisant (${balance} < ${params.amount}) pour ${params.featureCode}`
    );
  }

  return writeLedgerEntry({
    userId: params.userId,
    direction: "debit",
    amount: params.amount,
    reason: "feature_usage",
    featureCode: params.featureCode,
    metadata: params.metadata ?? {},
  });
}

// ─── Historique ───────────────────────────────────────────────────────────────
//
// ⚠️ MC-0b : token_ledger est OBSOLÈTE (vide, plus écrit). Le journal des jetons
// est credit_transactions. getTokenLedgerHistory est conservé pour les anciens
// appelants (aucun dans src/) et renvoie donc une liste vide.

type LedgerHistoryParams = {
  userId: string;
  limit?: number;
  direction?: TokenLedgerDirection;
  reason?: TokenLedgerReason;
  since?: string;
};

export async function getTokenLedgerHistory(
  params: LedgerHistoryParams
): Promise<TokenLedgerEntry[]> {
  let query = supabase
    .from("token_ledger")
    .select("*")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false });

  if (params.limit) query = query.limit(params.limit);
  if (params.direction) query = query.eq("direction", params.direction);
  if (params.reason) query = query.eq("reason", params.reason);
  if (params.since) query = query.gte("created_at", params.since);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as TokenLedgerEntry[];
}

// ─── Agrégats ─────────────────────────────────────────────────────────────────

export type TokenLedgerSummary = {
  total_purchased: number;
  total_consumed: number;
  balance: number;
};

/**
 * Totaux crédités / consommés (journal credit_transactions : montant > 0 = crédit,
 * < 0 = débit) et solde (credit_accounts, source unique — MC-0b).
 */
export async function getTokenLedgerSummary(userId: string): Promise<TokenLedgerSummary> {
  const [{ data, error }, balance] = await Promise.all([
    supabase.from("credit_transactions").select("amount").eq("user_id", userId),
    getTokenBalance(userId),
  ]);

  if (error) throw error;

  const rows = (data ?? []) as { amount: number }[];

  const totalPurchased = rows
    .filter((r) => r.amount > 0)
    .reduce((sum, r) => sum + r.amount, 0);

  const totalConsumed = rows
    .filter((r) => r.amount < 0)
    .reduce((sum, r) => sum - r.amount, 0);

  return {
    total_purchased: totalPurchased,
    total_consumed: totalConsumed,
    balance,
  };
}