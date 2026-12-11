-- =============================================================================
-- STRIPE-SERVICE-1 — RETOUR ARRIÈRE (11/12/2026)
-- -----------------------------------------------------------------------------
-- Retire la RPC de mouvement unique, le registre des mouvements Stripe et la table des abonnements Studio / API.
-- ⚠️ Après ce retour arrière, le webhook ne dédoublonne plus que par lecture préalable de credit_transactions, et
-- refuse les abonnements Studio / API (500, Stripe réessaie). Les soldes (credit_accounts) et le journal
-- (credit_transactions) NE SONT PAS touchés ; les abonnements Studio / API enregistrés sont perdus (ils restent
-- visibles chez Stripe et seraient réécrits au prochain événement après réapplication).
-- =============================================================================

begin;

drop function if exists public.appliquer_mouvement_stripe_unique(text, uuid, text, integer, text, jsonb);
drop table if exists public.billing_stripe_mouvements;
drop table if exists public.billing_abonnements_famille;

commit;
