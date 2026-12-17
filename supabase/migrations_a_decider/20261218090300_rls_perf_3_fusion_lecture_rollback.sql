-- =============================================================================
-- RLS-PERF-3 — RETOUR ARRIÈRE de la migration 4/4 : remet les 6 politiques de lecture du 17/12/2026
-- (`…_select_admin` + `…_select_own` en rôle PUBLIC sur credit_accounts / credit_transactions ;
--  `usage_couts_select_admin` + `usage_couts_select_proprietaire` en authenticated).
-- UN SEUL bloc DO ; garde : état « après migration » exact (3 politiques fusionnées), sinon rien n'est fait.
-- =============================================================================

do $do$
declare
  v_n int;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')
     and policyname in ('credit_accounts_select_own_or_admin', 'credit_transactions_select_own_or_admin', 'usage_couts_select_proprietaire_ou_admin');
  if v_n <> 3 or (select count(*) from pg_policies where schemaname = 'public'
                    and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')) <> 3 then
    raise exception 'RLS-PERF-3 retour : pas dans l''état « après migration » (% politique(s) fusionnée(s)). Rien n''est fait.', v_n;
  end if;

  create policy credit_accounts_select_admin on public.credit_accounts as permissive for select to public
    using (exists (select 1 from admin_users where ((admin_users.user_id = (select auth.uid())) and (admin_users.is_active = true))));
  create policy credit_accounts_select_own on public.credit_accounts as permissive for select to public
    using ((select auth.uid()) = user_id);
  drop policy credit_accounts_select_own_or_admin on public.credit_accounts;

  create policy credit_transactions_select_admin on public.credit_transactions as permissive for select to public
    using (exists (select 1 from admin_users where ((admin_users.user_id = (select auth.uid())) and (admin_users.is_active = true))));
  create policy credit_transactions_select_own on public.credit_transactions as permissive for select to public
    using ((select auth.uid()) = user_id);
  drop policy credit_transactions_select_own_or_admin on public.credit_transactions;

  create policy usage_couts_select_admin on public.usage_couts as permissive for select to authenticated
    using ((select is_current_user_admin()));
  create policy usage_couts_select_proprietaire on public.usage_couts as permissive for select to authenticated
    using (user_id = (select auth.uid()));
  drop policy usage_couts_select_proprietaire_ou_admin on public.usage_couts;

  if (select count(*) from pg_policies where schemaname = 'public'
        and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')) <> 6 then
    raise exception 'RLS-PERF-3 retour : état final inattendu. Tout est annulé.';
  end if;
  raise notice 'RLS-PERF-3 retour : 6 politiques de lecture remises (état du 17/12/2026).';
end;
$do$;
