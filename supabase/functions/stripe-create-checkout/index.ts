// supabase/functions/stripe-create-checkout/index.ts
// =============================================================================
// Crée une session Stripe Checkout.
// STRIPE-TARIFS-1 (11/12/2026) : le client demande un PRODUIT de la grille, plus un identifiant de prix :
//   POST { produit: 'pro' | 'tokens_1000' | …, periodicite?: 'mensuel' | 'annuel', successUrl, cancelUrl }
// Le prix Stripe est retrouvé par sa clé de recherche (lookup_key mimmoza_…, tenue à jour par admin-tarifs-v1) et
// vérifié contre la grille ACTIVE (logique.ts). Mode (abonnement / paiement unique) déduit du produit.
// STRIPE-SERVICE-1 (11/12/2026) : l'utilisateur est celui du JETON DE SESSION (Authorization: Bearer <JWT>, vérifié
// par GoTrue via _shared/auth/appelant.ts) ; sans session : 401. Un `userId` dans le corps est ignoré.
// Variables : STRIPE_SECRET_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY ; STRIPE_TAXE_AUTO=1 pour
// activer Stripe Tax (prix de la grille HORS TAXES, tax_behavior « exclusive ») ; MIMMOZA_ORIGINES_PAIEMENT
// (facultatif) : origines autorisées pour les adresses de retour, séparées par des virgules.
// =============================================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { lignesCatalogue } from "../_shared/billing/catalogue.ts";
import { assurerGrilleServeur } from "../_shared/billing/grilleServeur.ts";
import { clientStripeDepuisEnvironnement } from "../_shared/billing/clientStripeHttp.ts";
import { utilisateurDuJwt } from "../_shared/auth/appelant.ts";
import { traiterCheckout, type ProfilFacturation } from "./logique.ts";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") ?? "", {
  apiVersion: "2024-06-20",
  httpClient: Stripe.createFetchHttpClient(),
});

const supabase = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const ORIGINES = (Deno.env.get("MIMMOZA_ORIGINES_PAIEMENT") ?? "")
  .split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, code: "METHODE", error: "POST attendu." }, 405);

  const r = await traiterCheckout(req, {
    authentifier: (q) => utilisateurDuJwt(q),
    clientPrix: clientStripeDepuisEnvironnement(),
    lignes: async () => {
      await assurerGrilleServeur(); // prix de la grille ACTIVE en mémoire (cache 60 s)
      return lignesCatalogue();
    },
    profils: {
      async lire(userId) {
        const { data, error } = await supabase
          .from("billing_profiles")
          .select("stripe_customer_id, email")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) throw error;
        return (data as ProfilFacturation | null) ?? null;
      },
      async enregistrerClientStripe(userId, customerId) {
        // upsert : crée le profil s'il n'existe pas encore (plan_code garde son défaut serveur) ; sinon ne touche
        // QUE stripe_customer_id. Sans ce lien, le webhook retrouve quand même le compte par les métadonnées.
        const { error } = await supabase
          .from("billing_profiles")
          .upsert({ user_id: userId, stripe_customer_id: customerId }, { onConflict: "user_id" });
        if (error) throw error;
      },
    },
    stripe: {
      async creerClient({ email, userId }) {
        const customer = await stripe.customers.create({
          email: email ?? undefined,
          metadata: { supabase_user_id: userId },
        });
        return customer.id;
      },
      async creerSession(p) {
        const session = await stripe.checkout.sessions.create({
          customer: p.customer,
          client_reference_id: p.metadata.supabase_user_id,
          mode: p.mode,
          line_items: [{ price: p.prixId, quantity: 1 }],
          success_url: p.successUrl,
          cancel_url: p.cancelUrl,
          metadata: p.metadata,
          ...(p.taxeAuto && { automatic_tax: { enabled: true }, customer_update: { address: "auto" as const } }),
          ...(p.mode === "subscription"
            ? { subscription_data: { metadata: p.metadata } }
            // Paiement unique (pack de jetons) : une facture est émise, et c'est son « invoice.paid » qui crédite les jetons.
            : { invoice_creation: { enabled: true, invoice_data: { metadata: p.metadata } } }),
        });
        return { url: session.url };
      },
    },
    taxeAuto: Deno.env.get("STRIPE_TAXE_AUTO") === "1",
    originesAutorisees: ORIGINES,
  });
  return json(r.corps, r.statut);
});
