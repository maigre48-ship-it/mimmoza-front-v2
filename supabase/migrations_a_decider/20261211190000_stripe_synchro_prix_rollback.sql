-- =============================================================================
-- STRIPE-TARIFS-1 — RETOUR ARRIÈRE (11/12/2026)
-- -----------------------------------------------------------------------------
-- Retire le journal des synchronisations Stripe. Les prix Stripe déjà créés ou archivés NE SONT PAS touchés (ils
-- vivent chez Stripe) ; la fonction admin-tarifs-v1 continue de fonctionner sans journal (état non conservé).
-- Aucune grille, aucun solde, aucune transaction de crédit n'est modifié.
-- =============================================================================

begin;

drop table if exists public.billing_stripe_synchro;

commit;
