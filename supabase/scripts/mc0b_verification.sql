-- =============================================================================
-- MC-0b — vérification EN LECTURE SEULE (préproduction puis production, après la migration).
-- Uniquement de la structure et des comptages : aucune donnée personnelle affichée.
-- Chaque ligne : OK | ECHEC | INFO, puis le contrôle. Attendu après migration : 0 ECHEC.
-- =============================================================================
with ctl(ok, quoi) as (
  select not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'credit_accounts' and cmd <> 'SELECT'),
         'credit_accounts : aucune politique d''écriture'
  union all select not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name = 'credit_accounts' and grantee = 'anon'),
         'credit_accounts : aucun privilège pour anon'
  union all select coalesce((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
                              where table_schema = 'public' and table_name = 'credit_accounts' and grantee = 'authenticated'), '') = 'SELECT',
         'credit_accounts : authenticated en lecture seule'
  union all select exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'credit_accounts' and cmd = 'SELECT' and qual like '%auth.uid() = user_id%'),
         'credit_accounts : lecture de son propre compte conservée'
  union all select coalesce((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
                              where table_schema = 'public' and table_name = 'token_ledger' and grantee in ('anon', 'authenticated')), '') = 'SELECT',
         'token_ledger : plus aucune écriture client'
  union all select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.prosecdef and p.proname in ('admin_attribuer_jetons', 'admin_retirer_jetons', 'admin_corriger_solde', '_admin_mouvement_jetons')
                       and p.prosrc like '%_garde_admin_uniquement()%') = 4,
         'RPC admin : 4 fonctions SECURITY DEFINER gardées par _garde_admin_uniquement()'
  union all select (case when to_regprocedure('public.admin_retirer_jetons(uuid,integer,text)') is null then false else not has_function_privilege('anon', to_regprocedure('public.admin_retirer_jetons(uuid,integer,text)'), 'execute') end)
               and (case when to_regprocedure('public.admin_corriger_solde(uuid,integer,integer,text)') is null then false else not has_function_privilege('anon', to_regprocedure('public.admin_corriger_solde(uuid,integer,integer,text)'), 'execute') end)
               and (case when to_regprocedure('public.admin_attribuer_jetons(uuid,integer,text)') is null then false else not has_function_privilege('anon', to_regprocedure('public.admin_attribuer_jetons(uuid,integer,text)'), 'execute') end),
         'RPC admin : non exécutables par anon'
  union all select (case when to_regprocedure('public.admin_retirer_jetons(uuid,integer,text)') is null then false else has_function_privilege('authenticated', to_regprocedure('public.admin_retirer_jetons(uuid,integer,text)'), 'execute') end)
               and (case when to_regprocedure('public.admin_corriger_solde(uuid,integer,integer,text)') is null then false else has_function_privilege('authenticated', to_regprocedure('public.admin_corriger_solde(uuid,integer,integer,text)'), 'execute') end),
         'RPC admin : exécutables par authenticated (la garde filtre les non-admins)'
  union all select (case when to_regprocedure('public._admin_mouvement_jetons(uuid,text,integer,integer,integer,text)') is null then false else not has_function_privilege('authenticated', to_regprocedure('public._admin_mouvement_jetons(uuid,text,integer,integer,integer,text)'), 'execute') end),
         '_admin_mouvement_jetons : interne, non exécutable par authenticated'
  union all select coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.admin_attribuer_jetons(uuid,integer,text)')), '') like '%_admin_mouvement_jetons%',
         'admin_attribuer_jetons : motif obligatoire (passe par _admin_mouvement_jetons)'
  union all select exists (select 1 from pg_constraint where conrelid = 'public.credit_transactions'::regclass and conname = 'credit_transactions_admin_motif'),
         'credit_transactions : contrainte motif obligatoire pour admin_*'
  union all select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'credit_transactions'
                     and column_name in ('admin_id', 'motif', 'solde_avant', 'solde_apres')) = 4,
         'credit_transactions : colonnes admin_id, motif, solde_avant, solde_apres'
  union all select coalesce((select prosrc from pg_proc where oid = to_regprocedure('public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)')), 'token_balance') !~* 'token_balance|insert into token_ledger',
         'apply_token_ledger_entry : n''écrit plus token_balance ni token_ledger'
  union all select not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                where n.nspname = 'public' and p.prosrc ~* 'update\s+(public\.)?billing_profiles\s+set\s+token_balance'),
         'aucune fonction n''écrit plus billing_profiles.token_balance'
  union all select pg_get_viewdef('public.admin_user_billing_summary'::regclass) like '%credit_accounts%',
         'admin_user_billing_summary : token_balance lu dans credit_accounts'
  union all select coalesce(col_description('public.billing_profiles'::regclass,
                     (select attnum from pg_attribute where attrelid = 'public.billing_profiles'::regclass and attname = 'token_balance')), '') like 'OBSOLÈTE%',
         'billing_profiles.token_balance : documentée obsolète (colonne conservée)'
  union all select (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public' and p.prosecdef and p.proname in (
                       'copilot_reserve_credits', 'copilot_settle_credits', 'copilot_refund_credits', 'feature_spend_credits',
                       'feature_refund_credits', 'spend_credits', 'debit_quick_analysis', 'refund_quick_analysis',
                       'debloquer_apporteur_deal', 'unlock_project', 'purchase_credit_pack', 'handle_new_user_credits',
                       'admin_attribuer_jetons')) = 13,
         'les 13 fonctions SECURITY DEFINER de débit/crédit sont présentes'
)
select case when ok then 'OK' else 'ECHEC' end || ' | ' || quoi from ctl
union all
select 'INFO | comptes ' || count(*) || ' ; token_balance ≠ current_credits : ' || count(*) filter (where ca.current_credits <> bp.token_balance)
       || ' (credit_accounts plus grand : ' || count(*) filter (where ca.current_credits > bp.token_balance)
       || ', plus petit : ' || count(*) filter (where ca.current_credits < bp.token_balance)
       || ') ; Σ current_credits ' || coalesce(sum(ca.current_credits), 0) || ' ; Σ token_balance ' || coalesce(sum(bp.token_balance), 0)
  from public.credit_accounts ca join public.billing_profiles bp on bp.user_id = ca.user_id;
