-- =============================================================================
-- MC-0b — Un seul solde de jetons, et un journal pour chaque modification par l'administrateur
-- =============================================================================
-- Décisions d'Albé (01/12/2026, 17 h 30) :
--   · public.credit_accounts est la SEULE source de vérité du solde de jetons ;
--   · toute modification d'un solde passe par une fonction journalisée.
--
-- Constat (01/12/2026, SELECT sur pg_policies, role_table_grants, pg_proc ; voir
-- docs/mon-petit-promoteur/MC-0-jetons-journal.md, section MC-0b) :
--   I-6 · credit_accounts : politiques credit_accounts_insert_admin et
--         credit_accounts_update_admin + privilèges INSERT/UPDATE/DELETE/TRUNCATE
--         accordés à anon ET authenticated : un administrateur peut écrire un
--         solde depuis le navigateur SANS ligne dans credit_transactions.
--   I-7 · billing_profiles.token_balance : second solde, écrit seulement par
--         apply_token_ledger_entry (journal token_ledger, vide) ; les 13 comptes
--         diffèrent de credit_accounts (847 contre 4 921 jetons au total).
--
-- Ce que fait cette migration :
--   1. credit_transactions : colonnes de traçabilité admin (admin_id, motif,
--      solde_avant, solde_apres), contrainte « motif obligatoire » pour les types
--      admin_* (NOT VALID : les 35 lignes admin_grant existantes ne sont pas touchées).
--   2. credit_accounts et token_ledger : plus AUCUNE écriture côté client
--      (politiques d'écriture supprimées, privilèges retirés) ; lecture conservée.
--   3. RPC admin SECURITY DEFINER, gardées par _garde_admin_uniquement() :
--      admin_attribuer_jetons (motif désormais obligatoire), admin_retirer_jetons,
--      admin_corriger_solde ; chacune écrit le solde ET une ligne de journal dans la
--      même transaction.
--   4. apply_token_ledger_entry (webhook Stripe) : déplace credit_accounts et
--      journalise dans credit_transactions ; ne touche plus token_balance.
--   5. admin_user_billing_summary : token_balance = credit_accounts.current_credits.
--   6. billing_profiles.token_balance et token_ledger documentés OBSOLÈTES
--      (colonne et table conservées, valeurs figées).
--
-- AUCUN solde de credit_accounts n'est modifié par cette migration.
-- Les 13 fonctions SECURITY DEFINER qui débitent ou créditent (propriétaire
-- postgres, BYPASSRLS) ne dépendent ni des privilèges ni des politiques retirés.
--
-- NON APPLIQUÉE. Préproduction d'abord (éditeur SQL ou apply_migration), jamais
-- `supabase db push`. Déployer le site (nouvel écran Utilisateurs) AVANT ou en même
-- temps. Idempotente. Retour arrière :
-- supabase/migrations_rollback/20261201140000_mc0b_solde_unique_rollback.sql
-- =============================================================================

begin;

-- 0. Prérequis : SÉCURITÉ P0 appliquée (garde admin et RPC d'attribution)
do $$
begin
  if to_regprocedure('public._garde_admin_uniquement()') is null
     or to_regprocedure('public.admin_attribuer_jetons(uuid,integer,text)') is null then
    raise exception 'MC0B_PREREQUIS : appliquer d''abord SÉCURITÉ P0 (20261130230000)';
  end if;
end $$;

-- 1. Journal : traçabilité des modifications par l'administrateur ----------------
alter table public.credit_transactions
  add column if not exists admin_id    uuid,
  add column if not exists motif       text,
  add column if not exists solde_avant integer,
  add column if not exists solde_apres integer;

comment on column public.credit_transactions.admin_id is
  'MC-0b : administrateur (auth.uid()) auteur d''une modification manuelle ; NULL si clé de service ou mouvement automatique.';
comment on column public.credit_transactions.motif is
  'MC-0b : motif saisi par l''administrateur, obligatoire pour les types admin_grant, admin_retrait, admin_correction.';
comment on column public.credit_transactions.solde_avant is 'MC-0b : solde credit_accounts avant une modification manuelle.';
comment on column public.credit_transactions.solde_apres is 'MC-0b : solde credit_accounts après une modification manuelle.';

do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.credit_transactions'::regclass and conname = 'credit_transactions_admin_motif') then
    -- NOT VALID : contrôle toute nouvelle ligne, sans réécrire ni rejeter l'historique.
    alter table public.credit_transactions add constraint credit_transactions_admin_motif
      check (type not in ('admin_grant', 'admin_retrait', 'admin_correction')
             or (motif is not null and length(btrim(motif)) >= 3)) not valid;
  end if;
end $$;

-- 2. credit_accounts : plus aucune écriture directe côté client (I-6) -----------
do $$
declare v_pol record;
begin
  for v_pol in select policyname from pg_policies
               where schemaname = 'public' and tablename = 'credit_accounts' and cmd <> 'SELECT' loop
    execute format('drop policy if exists %I on public.credit_accounts', v_pol.policyname);
  end loop;
end $$;
drop policy if exists credit_accounts_insert_admin on public.credit_accounts;
drop policy if exists credit_accounts_update_admin on public.credit_accounts;
drop policy if exists admin_credit_accounts        on public.credit_accounts;

revoke insert, update, delete, truncate, references, trigger on public.credit_accounts from authenticated;
revoke all on public.credit_accounts from anon;
grant select on public.credit_accounts to authenticated;   -- politiques de lecture (propriétaire, admin) inchangées

-- token_ledger : ancien journal (vide), même traitement
revoke insert, update, delete, truncate, references, trigger on public.token_ledger from authenticated;
revoke all on public.token_ledger from anon;
grant select on public.token_ledger to authenticated;

comment on table public.credit_accounts is
  'MC-0b (01/12/2026) : SEULE source de vérité du solde de jetons (current_credits). Aucune écriture client : '
  'toute modification passe par une fonction SECURITY DEFINER qui écrit aussi credit_transactions.';

-- 3. Mouvement admin journalisé (interne) -------------------------------------
create or replace function public._admin_mouvement_jetons(
  p_user_id         uuid,
  p_type            text,      -- admin_grant | admin_retrait | admin_correction
  p_delta           integer,   -- ignoré pour admin_correction
  p_nouveau_solde   integer,   -- admin_correction seulement
  p_ancien_attendu  integer,   -- admin_correction seulement
  p_motif           text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_motif  text := btrim(coalesce(p_motif, ''));
  v_avant  integer;
  v_apres  integer;
  v_delta  integer;
  v_desc   text;
begin
  perform public._garde_admin_uniquement();          -- FORBIDDEN_ADMIN_ONLY sinon (service_role accepté)
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  if length(v_motif) < 3 then raise exception 'MOTIF_OBLIGATOIRE'; end if;
  if length(v_motif) > 500 then raise exception 'MOTIF_TROP_LONG'; end if;

  if p_type = 'admin_grant' then
    if p_delta is null or p_delta <= 0 or p_delta > 100000 then raise exception 'INVALID_AMOUNT'; end if;
    insert into public.credit_accounts (user_id, current_credits) values (p_user_id, 0)
    on conflict (user_id) do nothing;
  elsif p_type = 'admin_retrait' then
    if p_delta is null or p_delta <= 0 or p_delta > 100000 then raise exception 'INVALID_AMOUNT'; end if;
  elsif p_type = 'admin_correction' then
    if p_nouveau_solde is null or p_nouveau_solde < 0 or p_nouveau_solde > 1000000 then raise exception 'INVALID_BALANCE'; end if;
    if p_ancien_attendu is null then raise exception 'ANCIEN_SOLDE_OBLIGATOIRE'; end if;
    if p_ancien_attendu = 0 then
      insert into public.credit_accounts (user_id, current_credits) values (p_user_id, 0)
      on conflict (user_id) do nothing;
    end if;
  else
    raise exception 'INVALID_TYPE';
  end if;

  select current_credits into v_avant from public.credit_accounts where user_id = p_user_id for update;
  if v_avant is null then raise exception 'NO_ACCOUNT'; end if;

  if p_type = 'admin_grant' then
    v_delta := p_delta;
    v_desc  := v_motif;
  elsif p_type = 'admin_retrait' then
    if v_avant < p_delta then raise exception 'SOLDE_INSUFFISANT: % < %', v_avant, p_delta; end if;
    v_delta := -p_delta;
    v_desc  := 'Retrait admin : ' || v_motif;
  else
    if v_avant <> p_ancien_attendu then
      raise exception 'SOLDE_MODIFIE: attendu %, actuel %', p_ancien_attendu, v_avant;
    end if;
    if p_nouveau_solde = v_avant then raise exception 'SOLDE_INCHANGE'; end if;
    v_delta := p_nouveau_solde - v_avant;
    v_desc  := format('Correction admin : %s → %s. Motif : %s', v_avant, p_nouveau_solde, v_motif);
  end if;

  update public.credit_accounts
     set current_credits = v_avant + v_delta, updated_at = now()
   where user_id = p_user_id
  returning current_credits into v_apres;

  insert into public.credit_transactions
    (user_id, type, amount, feature_key, description, admin_id, motif, solde_avant, solde_apres)
  values
    (p_user_id, p_type, v_delta, 'admin', left(v_desc, 600), auth.uid(), v_motif, v_avant, v_apres);

  return v_apres;
end;
$$;
revoke all on function public._admin_mouvement_jetons(uuid, text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public._admin_mouvement_jetons(uuid, text, integer, integer, integer, text) to service_role;
comment on function public._admin_mouvement_jetons(uuid, text, integer, integer, integer, text) is
  'MC-0b : mouvement manuel admin (solde + journal, même transaction). Interne : appelé par admin_attribuer_jetons, admin_retirer_jetons, admin_corriger_solde.';

-- 3a. Attribution (existante, SÉCURITÉ P0) : même signature, motif désormais obligatoire
create or replace function public.admin_attribuer_jetons(
  p_user_id uuid,
  p_amount integer,
  p_description text default null      -- = motif, obligatoire depuis MC-0b (défaut conservé pour la signature)
) returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._garde_admin_uniquement();
  return public._admin_mouvement_jetons(p_user_id, 'admin_grant', p_amount, null, null, p_description);
end;
$$;
comment on function public.admin_attribuer_jetons(uuid, integer, text) is
  'SÉCURITÉ P0 + MC-0b : attribution manuelle de jetons (admin uniquement), motif obligatoire — solde + journal dans la même transaction.';
revoke all on function public.admin_attribuer_jetons(uuid, integer, text) from public, anon;
grant execute on function public.admin_attribuer_jetons(uuid, integer, text) to authenticated, service_role;

-- 3b. Retrait
create or replace function public.admin_retirer_jetons(
  p_user_id uuid,
  p_amount integer,
  p_motif text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._garde_admin_uniquement();
  return public._admin_mouvement_jetons(p_user_id, 'admin_retrait', p_amount, null, null, p_motif);
end;
$$;
comment on function public.admin_retirer_jetons(uuid, integer, text) is
  'MC-0b : retrait manuel de jetons (admin uniquement), motif obligatoire, jamais sous zéro — solde + journal admin_retrait.';
revoke all on function public.admin_retirer_jetons(uuid, integer, text) from public, anon;
grant execute on function public.admin_retirer_jetons(uuid, integer, text) to authenticated, service_role;

-- 3c. Correction : l'administrateur fixe le nouveau solde en indiquant l'ancien qu'il a lu
create or replace function public.admin_corriger_solde(
  p_user_id uuid,
  p_ancien_solde integer,
  p_nouveau_solde integer,
  p_motif text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._garde_admin_uniquement();
  return public._admin_mouvement_jetons(p_user_id, 'admin_correction', null, p_nouveau_solde, p_ancien_solde, p_motif);
end;
$$;
comment on function public.admin_corriger_solde(uuid, integer, integer, text) is
  'MC-0b : correction manuelle d''un solde (admin uniquement). Refusée si le solde a changé depuis la lecture (SOLDE_MODIFIE). '
  'Journal admin_correction : montant = écart, solde_avant, solde_apres, motif.';
revoke all on function public.admin_corriger_solde(uuid, integer, integer, text) from public, anon;
grant execute on function public.admin_corriger_solde(uuid, integer, integer, text) to authenticated, service_role;

-- 4. apply_token_ledger_entry (stripe-webhook) : écrit le solde unique ------------
--    Signature, autorisation et forme du retour inchangées ; token_balance et
--    token_ledger ne sont plus écrits.
create or replace function public.apply_token_ledger_entry(
  p_user_id uuid, p_direction text, p_amount integer, p_reason text,
  p_feature_code text default null::text, p_source_ref text default null::text,
  p_metadata jsonb default '{}'::jsonb, p_is_admin_action boolean default false
) returns json
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $$
declare
  v_avant      integer;
  v_apres      integer;
  v_entry_id   uuid;
  v_caller     uuid    := auth.uid();
  v_privilegie boolean := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role';
  v_cible      uuid;
  v_admin      boolean;
  v_type       text;
  v_motif      text;
begin
  -- Autorisation (inchangée)
  if v_privilegie then
    v_cible := p_user_id;
    v_admin := coalesce(p_is_admin_action, false);
  else
    if v_caller is null then raise exception 'NON_AUTHENTIFIE'; end if;
    if p_user_id is not null and p_user_id <> v_caller then
      raise exception 'INTERDIT: mouvement sur le compte d''un tiers';
    end if;
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    v_cible := v_caller;
    v_admin := false;
  end if;
  if v_cible is null then raise exception 'INVALID_USER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'montant invalide: %', p_amount; end if;
  if p_direction not in ('credit', 'debit') then raise exception 'direction invalide: %', p_direction; end if;

  if p_direction = 'credit' then
    insert into public.credit_accounts (user_id, current_credits) values (v_cible, 0)
    on conflict (user_id) do nothing;
  end if;
  select current_credits into v_avant from public.credit_accounts where user_id = v_cible for update;
  if v_avant is null then raise exception 'NO_ACCOUNT'; end if;

  if p_direction = 'credit' then
    v_apres := v_avant + p_amount;
  else
    if v_avant < p_amount then raise exception 'solde insuffisant: % < %', v_avant, p_amount; end if;
    v_apres := v_avant - p_amount;
  end if;

  if v_admin then
    v_type  := case when p_direction = 'credit' then 'admin_grant' else 'admin_retrait' end;
    v_motif := left(coalesce(nullif(btrim(p_metadata ->> 'note'), ''), p_reason), 500);
  else
    v_type  := coalesce(nullif(btrim(p_reason), ''), p_direction);
  end if;

  update public.credit_accounts set current_credits = v_apres, updated_at = now() where user_id = v_cible;

  insert into public.credit_transactions
    (user_id, type, amount, feature_key, description, motif, solde_avant, solde_apres)
  values
    (v_cible, v_type, case when p_direction = 'credit' then p_amount else -p_amount end, p_feature_code,
     left(coalesce(p_reason, '') || coalesce(' · ' || p_source_ref, ''), 600), v_motif,
     case when v_admin then v_avant end, case when v_admin then v_apres end)
  returning id into v_entry_id;

  return json_build_object('id', v_entry_id, 'user_id', v_cible, 'direction', p_direction,
                           'amount', p_amount, 'balance_after', v_apres, 'reason', p_reason);
end;
$$;
comment on function public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean) is
  'MC-0b : mouvement sur le solde unique credit_accounts, journal credit_transactions (token_balance et token_ledger ne sont plus écrits). '
  'Depuis une session utilisateur : debit de soi-meme uniquement. Credit et action sur un tiers reserves au service_role.';

-- 5. Vue admin : le solde affiché est celui de credit_accounts --------------------
create or replace view public.admin_user_billing_summary with (security_invoker = true) as
 select bp.user_id,
    bp.email,
    bp.plan_code,
    bp.subscription_status,
    bp.subscription_current_period_end,
    bp.subscription_canceled_at,
    coalesce(ca.current_credits, 0) as token_balance,          -- MC-0b : dérivé de credit_accounts
    bp.is_admin,
    bp.created_at,
    coalesce(ct.total_credite, (0)::bigint) as tokens_total_purchased,
    coalesce(ct.total_debite, (0)::bigint) as tokens_total_consumed,
    coalesce(inv.total_billed, (0)::bigint) as total_billed_cents,
    coalesce(inv.total_paid, (0)::bigint) as total_paid_cents,
    case when (bp.subscription_status = any (array['active'::text, 'trialing'::text]))
         then coalesce(pc.monthly_price_cents, 0) else 0 end as mrr_cents
   from billing_profiles bp
     left join credit_accounts ca on ca.user_id = bp.user_id
     left join lateral (select sum(t.amount) filter (where t.amount > 0) as total_credite,
                               sum(-t.amount) filter (where t.amount < 0) as total_debite
                          from credit_transactions t where t.user_id = bp.user_id) ct on true
     left join lateral (select sum(billing_invoices.total_cents) as total_billed,
                               sum(case when billing_invoices.status = 'succeeded'::text then billing_invoices.total_cents else 0 end) as total_paid
                          from billing_invoices where billing_invoices.user_id = bp.user_id) inv on true
     left join lateral (select case bp.plan_code
                                 when 'starter'::text then 4900 when 'pro'::text then 9900
                                 when 'promoteur_starter'::text then 7900 when 'promoteur_pro'::text then 14900
                                 when 'financeur_pro'::text then 19900 else 0 end as monthly_price_cents) pc on true;
comment on view public.admin_user_billing_summary is
  'MC-0b : token_balance = credit_accounts.current_credits (solde unique) ; totaux = credit_transactions.';

-- 6. Ancien second solde : conservé, documenté obsolète -----------------------------
comment on column public.billing_profiles.token_balance is
  'OBSOLÈTE depuis MC-0b (01/12/2026) : ne plus lire ni écrire. Solde de jetons = public.credit_accounts.current_credits '
  '(seule source de vérité). Valeur figée, plus mise à jour ; réalignement historique facultatif : '
  'supabase/scripts/mc0b_rapprochement_token_balance.sql. Colonne conservée (non supprimée).';
comment on table public.token_ledger is
  'OBSOLÈTE depuis MC-0b (01/12/2026) : plus écrit. Journal des jetons = public.credit_transactions.';

commit;
