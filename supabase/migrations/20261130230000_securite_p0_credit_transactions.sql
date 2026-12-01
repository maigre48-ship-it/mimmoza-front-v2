-- =============================================================================
-- SÉCURITÉ P0 (2/7) — credit_transactions : plus aucune écriture directe par le client
-- =============================================================================
-- Constat (30/11/2026, pg_policies + information_schema.role_table_grants) :
--   · politique `credit_transactions_insert_own` (rôle public) : tout compte connecté
--     peut insérer une ligne pour lui-même, type et montant libres ;
--   · politique `credit_transactions_insert_admin` : écriture directe depuis le navigateur
--     admin (src/spaces/admin/pages/Utilisateurs.tsx) ;
--   · privilèges INSERT, UPDATE, DELETE, TRUNCATE accordés à `anon` ET `authenticated`.
--
-- Écrivains légitimes (vérifiés dans pg_proc) : 13 fonctions SECURITY DEFINER dont le
-- propriétaire est `postgres` (BYPASSRLS, propriétaire de la table) — copilot_reserve/
-- settle/refund_credits, feature_spend/refund_credits, spend_credits, debit_quick_analysis,
-- refund_quick_analysis, debloquer_apporteur_deal, unlock_project, purchase_credit_pack,
-- handle_new_user_credits (trigger sur auth.users) — et la clé de service (Edge Functions,
-- delete-account-v1). Ni les uns ni les autres ne dépendent des privilèges de
-- `anon`/`authenticated` ni des politiques supprimées ici.
--
-- La seule écriture directe légitime (attribution admin) passe désormais par la RPC
-- `admin_attribuer_jetons`, gardée par `_garde_admin_uniquement()`, qui met à jour le
-- solde ET journalise dans la même transaction.
--
-- Idempotente : DROP … IF EXISTS, REVOKE/GRANT rejouables, CREATE OR REPLACE.
-- =============================================================================

begin;

-- 1. Politiques d'écriture côté client
drop policy if exists credit_transactions_insert_own   on public.credit_transactions;
drop policy if exists credit_transactions_insert_admin on public.credit_transactions;

-- 2. Privilèges : lecture seule pour `authenticated` (ses lignes, via les politiques SELECT
--    existantes), rien pour `anon` (auth.uid() est NULL : aucune ligne n'était lisible).
revoke insert, update, delete, truncate, references, trigger on public.credit_transactions from authenticated;
revoke all on public.credit_transactions from anon;
grant select on public.credit_transactions to authenticated;

-- 3. Attribution manuelle de jetons par un administrateur (remplace l'écriture directe)
create or replace function public.admin_attribuer_jetons(
  p_user_id uuid,
  p_amount integer,
  p_description text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_solde integer;
begin
  perform public._garde_admin_uniquement();          -- FORBIDDEN_ADMIN_ONLY sinon (service_role accepté)
  if p_user_id is null then
    raise exception 'INVALID_USER';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then
    raise exception 'INVALID_AMOUNT';
  end if;

  insert into public.credit_accounts (user_id, current_credits)
  values (p_user_id, p_amount)
  on conflict (user_id) do update
    set current_credits = public.credit_accounts.current_credits + excluded.current_credits,
        updated_at      = now()
  returning current_credits into v_solde;

  insert into public.credit_transactions (user_id, type, amount, description)
  values (p_user_id, 'admin_grant', p_amount, coalesce(nullif(btrim(p_description), ''), 'Attribution manuelle admin'));

  return v_solde;
end;
$$;

comment on function public.admin_attribuer_jetons(uuid, integer, text) is
  'SÉCURITÉ P0 : attribution manuelle de jetons (admin uniquement) — solde + journal dans la même transaction.';

revoke all on function public.admin_attribuer_jetons(uuid, integer, text) from public, anon;
grant execute on function public.admin_attribuer_jetons(uuid, integer, text) to authenticated, service_role;

commit;
