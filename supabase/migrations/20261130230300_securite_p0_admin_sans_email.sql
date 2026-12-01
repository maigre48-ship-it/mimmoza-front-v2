-- =============================================================================
-- SÉCURITÉ P0 (7/7) — plus d'adresse e-mail admin écrite en dur dans la RLS
-- =============================================================================
-- Constat (30/11/2026, pg_policies) : deux politiques comparent auth.email() à une
-- adresse littérale :
--   · public.admin_users      « admin only »            (ALL, rôle public)
--   · public.credit_accounts  « admin_credit_accounts » (ALL, rôle public)
-- Vérifié (comptages, sans lire l'adresse) : l'adresse correspond au seul
-- administrateur actif de public.admin_users. La notion d'admin est donc déjà
-- portée par la table de rôles `admin_users` et la fonction
-- `public.is_current_user_admin()` (SECURITY DEFINER, search_path fixé).
--
-- Couverture après suppression (politiques PERMISSIVE existantes, inchangées) :
--   admin_users     : SELECT/INSERT/UPDATE/DELETE via is_current_user_admin() ;
--                     lecture de sa propre ligne via auth.uid() = user_id ;
--   credit_accounts : SELECT/INSERT/UPDATE admin via EXISTS(admin_users actif) ;
--                     lecture de son propre compte via auth.uid() = user_id.
--   Seul droit retiré : DELETE d'un compte de jetons par l'admin depuis le
--   navigateur (aucun code ne le fait ; la clé de service et les RPC le peuvent).
--
-- Une adresse e-mail n'est pas une preuve d'identité stable (changement d'adresse,
-- compte recréé) ; user_id + admin_users l'est.
-- Idempotente : DROP POLICY IF EXISTS.
-- =============================================================================

begin;

drop policy if exists "admin only" on public.admin_users;
drop policy if exists admin_credit_accounts on public.credit_accounts;

commit;
