-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026) — PROPOSITION NON APPLIQUÉE (décision Q9 d'Albé).
-- public.maires_rne (34 873 élus) est lisible par anon (politique maires_rne_read_all : anon, authenticated).
-- Lecteurs constatés dans main : src/spaces/promoteur/services/rechercheContacts.service.ts (espace connecté),
-- copilot-chat (clé de service), import-maires-rne-v1 (clé de service). Aucun lecteur anonyme trouvé.
-- Retour arrière : .rollback.sql
-- =============================================================================
alter policy maires_rne_read_all on public.maires_rne to authenticated;
revoke select on public.maires_rne from anon;
