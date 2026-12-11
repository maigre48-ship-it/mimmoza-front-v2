import { supabase } from "@/lib/supabase";
import type {
  BillingProfile,
  PlanCode,
  SubscriptionStatus,
} from "./billing.types";
import { getPlanEntry, planCodeFromStripePriceId } from "./catalog";
import { construireRequeteAchat, ErreurAchat, messageErreurAchat, type PeriodiciteAchat } from "./achat";

// ─── Lecture profil ───────────────────────────────────────────────────────────

export async function getBillingProfile(userId: string): Promise<BillingProfile | null> {
  const { data, error } = await supabase
    .from("billing_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return (data ?? null) as BillingProfile | null;
}

/**
 * Récupère ou crée le profil de facturation pour un utilisateur.
 * Appelé à la première connexion ou lors de l'onboarding.
 */
export async function getOrCreateBillingProfile(
  userId: string,
  email: string | null
): Promise<BillingProfile> {
  const existing = await getBillingProfile(userId);
  if (existing) return existing;

  const { data, error } = await supabase
    .from("billing_profiles")
    .insert({
      user_id: userId,
      email,
      plan_code: "free",
      subscription_status: null,
      // MC-0b : plus de token_balance (colonne obsolète). Le bonus d'inscription est
      // crédité dans credit_accounts par le déclencheur handle_new_user_credits.
      is_admin: false,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data as BillingProfile;
}

// ─── Mise à jour abonnement ───────────────────────────────────────────────────

/**
 * Met à jour le profil suite à un événement Stripe subscription.
 * Appelé depuis le webhook Supabase Edge Function.
 */
export async function updateSubscriptionFromStripe(params: {
  userId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  stripeCustomerId: string;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  canceledAt: string | null;
  trialEnd: string | null;
}): Promise<void> {
  const planCode = planCodeFromStripePriceId(params.stripePriceId) ?? "free";

  const { error } = await supabase
    .from("billing_profiles")
    .update({
      stripe_customer_id: params.stripeCustomerId,
      stripe_subscription_id: params.stripeSubscriptionId,
      stripe_price_id: params.stripePriceId,
      plan_code: planCode,
      subscription_status: params.status,
      subscription_current_period_start: params.currentPeriodStart,
      subscription_current_period_end: params.currentPeriodEnd,
      subscription_canceled_at: params.canceledAt,
      trial_end: params.trialEnd,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", params.userId);

  if (error) throw error;
}

/**
 * Annule localement l'abonnement (ex: subscription.deleted).
 * Le plan repasse à "free" en fin de période.
 */
export async function markSubscriptionCanceled(params: {
  userId: string;
  canceledAt: string;
}): Promise<void> {
  const { error } = await supabase
    .from("billing_profiles")
    .update({
      subscription_status: "canceled",
      subscription_canceled_at: params.canceledAt,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", params.userId);

  if (error) throw error;
}

/**
 * Downgrade vers free une fois l'abonnement expiré.
 */
export async function downgradeToPlan(userId: string, plan: PlanCode): Promise<void> {
  const { error } = await supabase
    .from("billing_profiles")
    .update({
      plan_code: plan,
      stripe_subscription_id: plan === "free" ? null : undefined,
      stripe_price_id: plan === "free" ? null : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) throw error;
}

// ─── Helpers abonnement ───────────────────────────────────────────────────────

export function isSubscriptionActive(profile: BillingProfile | null): boolean {
  if (!profile) return false;
  if (profile.plan_code === "free") return true; // free = toujours actif
  const activeStatuses: SubscriptionStatus[] = ["active", "trialing"];
  if (!activeStatuses.includes(profile.subscription_status ?? "incomplete")) return false;
  if (profile.subscription_current_period_end) {
    return new Date(profile.subscription_current_period_end) > new Date();
  }
  return false;
}

export function daysUntilRenewal(profile: BillingProfile | null): number | null {
  if (!profile?.subscription_current_period_end) return null;
  const end = new Date(profile.subscription_current_period_end);
  const now = new Date();
  const diffMs = end.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1_000 * 3_600 * 24)));
}

/**
 * Calcule le MRR en centimes pour un profil.
 */
export function profileMrr(profile: BillingProfile): number {
  if (!isSubscriptionActive(profile)) return 0;
  const entry = getPlanEntry(profile.plan_code);
  return entry.monthly_price_cents;
}

// ─── Checkout Stripe ──────────────────────────────────────────────────────────
//
// Ces fonctions appellent une Edge Function Supabase qui crée la session Stripe.
// L'Edge Function a accès à STRIPE_SECRET_KEY côté serveur.

// STRIPE-TARIFS-1 (11/12/2026) : on demande un PRODUIT de la grille (code de formule + périodicité, ou code de pack
// de jetons) ; le serveur retrouve le prix Stripe à jour par sa clé de recherche (lookup_key). Plus de priceId.
// STRIPE-SERVICE-1 (11/12/2026) : plus de userId dans le corps ; le serveur identifie l'utilisateur par le JETON DE
// SESSION (Authorization: Bearer). Corps construit par achat.ts (testé) ; erreurs traduites en messages clairs.
export async function createCheckoutSession(params: {
  /** Code d'abonnement (« avance », « pro », « studio_pro », « api_growth »…) ou de pack (« tokens_1000 »…). */
  produit: string;
  /** Abonnements : « mensuel » (défaut) ou « annuel ». */
  periodicite?: PeriodiciteAchat;
  /** Page où revenir après Stripe (défaut : page courante). */
  cheminRetour?: string;
}): Promise<{ url: string }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const jeton = sessionData.session?.access_token;
  if (!jeton) throw new ErreurAchat(messageErreurAchat(401, null), 401, "UNAUTHORIZED");

  const corps = construireRequeteAchat({
    produit: params.produit,
    periodicite: params.periodicite,
    origine: window.location.origin,
    cheminRetour: params.cheminRetour ?? window.location.pathname,
  });
  const { data, error } = await supabase.functions.invoke("stripe-create-checkout", {
    body: corps,
    headers: { Authorization: `Bearer ${jeton}` },
  });

  if (error) {
    const reponse = (error as { context?: Response }).context;
    const detail = await reponse?.json?.().catch(() => null) as { code?: string; error?: string } | null;
    throw new ErreurAchat(messageErreurAchat(reponse?.status ?? null, detail), reponse?.status ?? null, detail?.code ?? null);
  }
  if (!data?.url) throw new ErreurAchat(messageErreurAchat(null, null));
  return { url: data.url as string };
}

/** Démarre l'achat : crée la session Stripe puis quitte la page vers le paiement. Lève ErreurAchat (message clair). */
export async function lancerAchat(params: Parameters<typeof createCheckoutSession>[0]): Promise<void> {
  const { url } = await createCheckoutSession(params);
  window.location.assign(url);
}

export async function createBillingPortalSession(params: {
  userId: string;
  returnUrl: string;
}): Promise<{ url: string }> {
  const { data, error } = await supabase.functions.invoke("stripe-billing-portal", {
    body: params,
  });

  if (error) throw error;
  if (!data?.url) throw new Error("URL du portail manquante dans la réponse.");
  return { url: data.url as string };
}