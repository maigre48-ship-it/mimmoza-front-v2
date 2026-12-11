// supabase/functions/stripe-webhook/index.ts
//
// Edge Function Supabase qui reçoit les webhooks Stripe et orchestre
// la mise à jour de billing_profiles, des jetons (credit_accounts via apply_token_ledger_entry) et billing_invoices.
//
// STRIPE-SERVICE-1 (11/12/2026) : la logique est dans logique.ts (testée sous Node) ; ce fichier ne fait que
// vérifier la signature, garder l'idempotence par identifiant d'événement, et brancher le PORT sur Supabase.
//   · jetons inclus : une fois par facture de période (invoice.paid), plus jamais sur customer.subscription.updated ;
//   · packs : une fois par facture ; remboursement total : un seul retrait ;
//   · abonnements studio_* / api_* : table billing_abonnements_famille, la formule plateforme n'est pas touchée.
// Déduplication : RPC appliquer_mouvement_stripe_unique (migration 20261211200000, à appliquer AVANT le déploiement) ;
// à défaut, lecture préalable de credit_transactions.
//
// Variables d'environnement requises :
//   STRIPE_SECRET_KEY        — clé secrète Stripe
//   STRIPE_WEBHOOK_SECRET    — secret du endpoint webhook Stripe
//   SUPABASE_URL             — URL du projet
//   SUPABASE_SERVICE_ROLE_KEY — clé service role (accès total sans RLS)

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { assurerGrilleServeur } from "../_shared/billing/grilleServeur.ts";
import { traiterEvenement, type EvenementStripe, type MouvementJetons, type PortWebhook } from "./logique.ts";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", {
  apiVersion: "2024-06-20",
  httpClient: Stripe.createFetchHttpClient(),
});

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);

const WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";

const MIGRATION = "20261211200000_stripe_service_dedup_familles.sql";

type ErreurPg = { code?: string; message?: string } | null;
/** Fonction ou table absente (migration pas encore appliquée). */
const absente = (e: ErreurPg) =>
  !!e && (["PGRST202", "PGRST205", "42883", "42P01"].includes(e.code ?? "") || /could not find|does not exist/i.test(e.message ?? ""));

async function appliquerSansRegistre(m: MouvementJetons): Promise<"applique" | "deja_applique"> {
  // Repli (migration absente) : apply_token_ledger_entry écrit « <raison> · <référence> » dans credit_transactions.
  const { data: deja, error: eLecture } = await supabase
    .from("credit_transactions")
    .select("id")
    .eq("user_id", m.userId)
    .eq("description", `${m.raison} · ${m.sourceRef}`)
    .limit(1);
  if (eLecture) throw eLecture;
  if ((deja ?? []).length > 0) return "deja_applique";
  const { error } = await supabase.rpc("apply_token_ledger_entry", {
    p_user_id: m.userId, p_direction: m.direction, p_amount: m.montant, p_reason: m.raison,
    p_source_ref: m.sourceRef, p_metadata: m.metadata, p_is_admin_action: false,
  });
  if (error) throw error;
  return "applique";
}

const port: PortWebhook = {
  async utilisateurDuClient(customerId) {
    const { data } = await supabase
      .from("billing_profiles")
      .select("user_id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    return (data as { user_id: string } | null)?.user_id ?? null;
  },
  async lireProfil(userId) {
    const { data, error } = await supabase
      .from("billing_profiles")
      .select("stripe_subscription_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return (data as { stripe_subscription_id: string | null } | null) ?? null;
  },
  async majProfil(userId, champs) {
    const { error } = await supabase.from("billing_profiles").update(champs).eq("user_id", userId);
    if (error) throw error;
  },
  async enregistrerAbonnementFamille(l) {
    const { error } = await supabase
      .from("billing_abonnements_famille")
      .upsert({ ...l, maj_le: new Date().toISOString() }, { onConflict: "stripe_subscription_id" });
    if (absente(error)) {
      throw new Error(`Abonnement ${l.famille} ${l.plan_code} non enregistré : appliquer la migration ${MIGRATION} (la formule plateforme n'a pas été modifiée).`);
    }
    if (error) throw error;
  },
  async enregistrerFacture(ligne) {
    const { error } = await supabase.from("billing_invoices").upsert(ligne, { onConflict: "stripe_invoice_id" });
    if (error) throw error;
  },
  async majFacturesDuPaiement(pi, champs) {
    const { error } = await supabase.from("billing_invoices").update(champs).eq("stripe_payment_intent_id", pi);
    if (error) throw error;
  },
  async factureDuPaiement(pi) {
    const { data } = await supabase
      .from("billing_invoices")
      .select("stripe_invoice_id")
      .eq("stripe_payment_intent_id", pi)
      .limit(1)
      .maybeSingle();
    return (data as { stripe_invoice_id: string | null } | null)?.stripe_invoice_id ?? null;
  },
  async mouvementUnique(m) {
    const { data, error } = await supabase.rpc("appliquer_mouvement_stripe_unique", {
      p_source_ref: m.sourceRef, p_user_id: m.userId, p_direction: m.direction, p_amount: m.montant,
      p_reason: m.raison, p_metadata: m.metadata,
    });
    if (absente(error)) {
      console.warn(`[stripe-webhook] ${MIGRATION} non appliquée : déduplication par lecture préalable`);
      return await appliquerSansRegistre(m);
    }
    if (error) throw error;
    return (data as { deja_applique?: boolean } | null)?.deja_applique ? "deja_applique" : "applique";
  },
  async mouvementApplique(sourceRef) {
    const { data, error } = await supabase
      .from("billing_stripe_mouvements")
      .select("user_id, montant, direction")
      .eq("source_ref", sourceRef)
      .maybeSingle();
    if (!error) {
      const d = data as { user_id: string; montant: number; direction: string } | null;
      return d && d.direction === "credit" ? { userId: d.user_id, montant: d.montant } : null;
    }
    if (!absente(error)) throw error;
    const { data: tx, error: e2 } = await supabase
      .from("credit_transactions")
      .select("user_id, amount")
      .in("description", [`pack_purchase · ${sourceRef}`, `subscription_grant · ${sourceRef}`])
      .gt("amount", 0)
      .limit(1);
    if (e2) throw e2;
    const t = (tx ?? [])[0] as { user_id: string; amount: number } | undefined;
    return t ? { userId: t.user_id, montant: t.amount } : null;
  },
};

async function logWebhookEvent(
  stripeEventId: string,
  eventType: string,
  payload: unknown,
  error?: string
): Promise<void> {
  await supabase.from("stripe_webhook_logs").upsert(
    {
      stripe_event_id: stripeEventId,
      event_type:      eventType,
      processed:       !error,
      error:           error ?? null,
      payload,
    },
    { onConflict: "stripe_event_id" }
  );
}

// ─── Handler principal ────────────────────────────────────────────────────────

serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  await assurerGrilleServeur(); // TARIFS-ADMIN : jetons inclus des formules = grille active

  const body        = await req.text();
  const signature   = req.headers.get("stripe-signature") ?? "";

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, WEBHOOK_SECRET);
  } catch (err) {
    console.error("[stripe-webhook] signature invalide:", err);
    return new Response("Webhook signature verification failed", { status: 400 });
  }

  // Idempotence (1er niveau) : ignorer les événements déjà traités. Le 2e niveau est la référence de chaque
  // mouvement de jetons (stripe_invoice:<id>), qui protège aussi contre deux événements différents pour une facture.
  const { data: existing } = await supabase
    .from("stripe_webhook_logs")
    .select("processed")
    .eq("stripe_event_id", event.id)
    .maybeSingle();

  if (existing && (existing as { processed: boolean }).processed) {
    return new Response(JSON.stringify({ ok: true, skipped: true }), { status: 200 });
  }

  try {
    const compteRendu = await traiterEvenement(event as unknown as EvenementStripe, port);
    for (const a of compteRendu.alertes) console.warn(`[stripe-webhook] ${event.type} : ${a}`);
    await logWebhookEvent(event.id, event.type, event.data.object);
    return new Response(JSON.stringify({ ok: true, ...compteRendu }), { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[stripe-webhook] erreur sur ${event.type}:`, message);
    await logWebhookEvent(event.id, event.type, event.data.object, message);
    return new Response(JSON.stringify({ ok: false, error: message }), { status: 500 });
  }
});