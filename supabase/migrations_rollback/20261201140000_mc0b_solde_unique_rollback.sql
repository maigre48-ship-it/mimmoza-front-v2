-- =============================================================================
-- RETOUR ARRIÈRE de 20261201140000_mc0b_solde_unique.sql (MC-0b)
-- =============================================================================
-- ⚠ Rétablit AUSSI la faille I-6 : un administrateur pourra de nouveau écrire un
--   solde depuis le navigateur sans journal. À n'utiliser qu'en cas de panne, avec
--   l'ancien site (Utilisateurs.tsx d'avant MC-0b), puis réappliquer MC-0b.
-- Aucun solde n'est modifié. Les lignes de credit_transactions écrites par les RPC
-- MC-0b sont CONSERVÉES ; seules les colonnes admin_id, motif, solde_avant,
-- solde_apres sont supprimées (le texte de « description » garde le motif et,
-- pour une correction, l'ancien et le nouveau solde).
-- Rétablit exactement l'état de production du 01/12/2026 (après SÉCURITÉ P0).
-- Idempotent.
-- =============================================================================

begin;

-- 5. Vue : définition de production
create or replace view public.admin_user_billing_summary with (security_invoker = true) as
 SELECT bp.user_id, bp.email, bp.plan_code, bp.subscription_status, bp.subscription_current_period_end, bp.subscription_canceled_at,
    bp.token_balance, bp.is_admin, bp.created_at,
    COALESCE(tl_credit.total_credited, (0)::bigint) AS tokens_total_purchased,
    COALESCE(tl_debit.total_debited, (0)::bigint) AS tokens_total_consumed,
    COALESCE(inv.total_billed, (0)::bigint) AS total_billed_cents,
    COALESCE(inv.total_paid, (0)::bigint) AS total_paid_cents,
    CASE WHEN (bp.subscription_status = ANY (ARRAY['active'::text, 'trialing'::text])) THEN COALESCE(pc.monthly_price_cents, 0) ELSE 0 END AS mrr_cents
   FROM ((((billing_profiles bp
     LEFT JOIN LATERAL ( SELECT sum(token_ledger.amount) AS total_credited FROM token_ledger WHERE ((token_ledger.user_id = bp.user_id) AND (token_ledger.direction = 'credit'::text))) tl_credit ON (true))
     LEFT JOIN LATERAL ( SELECT sum(token_ledger.amount) AS total_debited FROM token_ledger WHERE ((token_ledger.user_id = bp.user_id) AND (token_ledger.direction = 'debit'::text))) tl_debit ON (true))
     LEFT JOIN LATERAL ( SELECT sum(billing_invoices.total_cents) AS total_billed, sum(CASE WHEN (billing_invoices.status = 'succeeded'::text) THEN billing_invoices.total_cents ELSE 0 END) AS total_paid FROM billing_invoices WHERE (billing_invoices.user_id = bp.user_id)) inv ON (true))
     LEFT JOIN LATERAL ( SELECT CASE bp.plan_code WHEN 'starter'::text THEN 4900 WHEN 'pro'::text THEN 9900 WHEN 'promoteur_starter'::text THEN 7900 WHEN 'promoteur_pro'::text THEN 14900 WHEN 'financeur_pro'::text THEN 19900 ELSE 0 END AS monthly_price_cents) pc ON (true));
comment on view public.admin_user_billing_summary is null;

-- 4. apply_token_ledger_entry : définition de production (token_balance + token_ledger)
create or replace function public.apply_token_ledger_entry(p_user_id uuid, p_direction text, p_amount integer, p_reason text, p_feature_code text default null::text, p_source_ref text default null::text, p_metadata jsonb default '{}'::jsonb, p_is_admin_action boolean default false)
 returns json language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp' as $function$
declare
  v_current_balance integer; v_new_balance integer; v_entry_id uuid; v_caller uuid := auth.uid();
  v_privilegie boolean := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role';
  v_cible uuid; v_admin boolean;
begin
  if v_privilegie then
    v_cible := p_user_id; v_admin := coalesce(p_is_admin_action, false);
  else
    if v_caller is null then raise exception 'NON_AUTHENTIFIE'; end if;
    if p_user_id is not null and p_user_id <> v_caller then raise exception 'INTERDIT: mouvement sur le compte d''un tiers'; end if;
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    v_cible := v_caller; v_admin := false;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'montant invalide: %', p_amount; end if;
  select token_balance into v_current_balance from billing_profiles where user_id = v_cible for update;
  if not found then raise exception 'billing_profile introuvable pour user_id=%', v_cible; end if;
  if p_direction = 'credit' then v_new_balance := v_current_balance + p_amount;
  elsif p_direction = 'debit' then
    if v_current_balance < p_amount then raise exception 'solde insuffisant: % < %', v_current_balance, p_amount; end if;
    v_new_balance := v_current_balance - p_amount;
  else raise exception 'direction invalide: %', p_direction; end if;
  update billing_profiles set token_balance = v_new_balance, updated_at = now() where user_id = v_cible;
  insert into token_ledger (user_id, direction, amount, balance_after, reason, feature_code, source_ref, metadata, is_admin_action)
  values (v_cible, p_direction, p_amount, v_new_balance, p_reason, p_feature_code, p_source_ref, p_metadata, v_admin) returning id into v_entry_id;
  return json_build_object('id', v_entry_id, 'user_id', v_cible, 'direction', p_direction, 'amount', p_amount, 'balance_after', v_new_balance, 'reason', p_reason);
end;
$function$;
comment on function public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean) is 'Depuis une session utilisateur : debit de soi-meme uniquement, p_user_id ignore au profit de auth.uid(). Credit et action sur un tiers reserves au service_role.';

-- 3. RPC : admin_attribuer_jetons revient à la version SÉCURITÉ P0 ; nouvelles RPC supprimées
create or replace function public.admin_attribuer_jetons(p_user_id uuid, p_amount integer, p_description text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_solde integer;
begin
  perform public._garde_admin_uniquement();
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then raise exception 'INVALID_AMOUNT'; end if;
  insert into public.credit_accounts (user_id, current_credits) values (p_user_id, p_amount)
  on conflict (user_id) do update set current_credits = public.credit_accounts.current_credits + excluded.current_credits, updated_at = now()
  returning current_credits into v_solde;
  insert into public.credit_transactions (user_id, type, amount, description)
  values (p_user_id, 'admin_grant', p_amount, coalesce(nullif(btrim(p_description), ''), 'Attribution manuelle admin'));
  return v_solde;
end;
$$;
comment on function public.admin_attribuer_jetons(uuid, integer, text) is 'SÉCURITÉ P0 : attribution manuelle de jetons (admin uniquement) — solde + journal dans la même transaction.';
revoke all on function public.admin_attribuer_jetons(uuid, integer, text) from public, anon;
grant execute on function public.admin_attribuer_jetons(uuid, integer, text) to authenticated, service_role;

drop function if exists public.admin_corriger_solde(uuid, integer, integer, text);
drop function if exists public.admin_retirer_jetons(uuid, integer, text);
drop function if exists public._admin_mouvement_jetons(uuid, text, integer, integer, integer, text);

-- 2. Privilèges et politiques de production
grant all on public.credit_accounts to anon, authenticated;
grant all on public.token_ledger to anon, authenticated;
drop policy if exists credit_accounts_insert_admin on public.credit_accounts;
create policy credit_accounts_insert_admin on public.credit_accounts for insert to public
  with check (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
drop policy if exists credit_accounts_update_admin on public.credit_accounts;
create policy credit_accounts_update_admin on public.credit_accounts for update to public
  using (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
comment on table public.credit_accounts is null;
comment on table public.token_ledger is null;
comment on column public.billing_profiles.token_balance is null;

-- 1. Journal
alter table public.credit_transactions drop constraint if exists credit_transactions_admin_motif;
alter table public.credit_transactions
  drop column if exists solde_apres,
  drop column if exists solde_avant,
  drop column if exists motif,
  drop column if exists admin_id;

commit;
