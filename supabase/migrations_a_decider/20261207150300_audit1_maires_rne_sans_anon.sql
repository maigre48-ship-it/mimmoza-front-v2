-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026), relu par SÉCURITÉ-NETTOYAGE-1 — À DÉCIDER (Q9 d'Albé).
-- public.maires_rne (34 873 élus) est lisible par anon (politique maires_rne_read_all : anon, authenticated).
--
-- Lecteurs vérifiés (07/12, main 3a1bc1c5 + MimmozIA Studio main) :
--   · site : src/spaces/promoteur/services/rechercheContacts.service.ts, seule lecture, utilisée par
--     RechercheContactsPage (/promoteur/recherche-contacts, derrière PrivateRoute : compte connecté) ;
--   · copilot-chat (l. 8392) et import-maires-rne-v1 : clé de service (contournent RLS et privilèges) ;
--   · aucune vue, aucune fonction SQL ne lit la table ; le Studio ne la lit pas.
--   → aucun lecteur anonyme : rien ne casse.
--
-- Écart avec la proposition de l'audit : `revoke ALL` au lieu de `revoke select`. En production, anon a
-- aussi INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER sur cette table (privilèges par défaut du
-- schéma public) ; RLS bloque les écritures, mais pas TRUNCATE. Aucun usage anonyme de ces droits.
-- Retour arrière : .rollback.sql (rend exactement les 7 privilèges et la politique d'origine).
-- =============================================================================
alter policy maires_rne_read_all on public.maires_rne to authenticated;
revoke all on public.maires_rne from anon;
