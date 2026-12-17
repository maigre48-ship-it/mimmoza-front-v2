-- =============================================================================
-- RLS-PERF-3 (SECU-AUDIT-2, 17/12/2026) — migration 4/4 : fusion « sa ligne » + « administrateur » en UNE politique
-- de lecture sur credit_accounts, credit_transactions et usage_couts. PERFORMANCE seulement : AUCUN droit ne change.
-- Gravité : À SURVEILLER (docs/mon-petit-promoteur/SECU-AUDIT-2.md, point S4). Facultative.
--
-- Constat (production, 17/12/2026) : conseiller « multiple_permissive_policies » = 24 alertes, dont 13 sur ces 3 tables :
--   · credit_accounts / credit_transactions : `…_select_admin` + `…_select_own`, rôle PUBLIC → 6 rôles × 2 tables = 12 ;
--   · usage_couts : `usage_couts_select_admin` + `usage_couts_select_proprietaire` (authenticated) = 1.
-- Correction : pour chaque table, UNE politique SELECT réservée à authenticated, condition = OU des deux conditions
--   d'origine, texte d'origine conservé (même sous-requête admin_users / is_current_user_admin()).
--   anon : avant, les politiques PUBLIC s'évaluaient pour rien (auth.uid() nul, admin_users illisible pour anon) → 0
--   ligne ; après, aucune politique pour anon → 0 ligne. Identique.
-- Non traitées (droits DIFFÉRENTS, voulus) : projects / projet_versions (propriétaire, organisation, bail du moteur),
--   revue_commentaires (propriétaire connecté / relecteur par lien), factures / devis (client + ALL administrateur :
--   fusionner obligerait à découper ALL en 4 politiques).
-- Forme : UN SEUL bloc DO, gardes (texte exact), contrôle final (texte attendu), alertes 13 → 0.
-- =============================================================================

do $do$
declare
  v_avant jsonb;
  v_reel  jsonb;
  v_ecart text;
  v_n     int;
  c_admin text := $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$;
begin
  c_admin := replace(c_admin, chr(13), '');  -- fichier ouvert sous Windows (CRLF) : même texte qu'en base
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'r', r, 'c', c, 'q', q)) into v_avant
    from (values
      ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t${public}$t$, $t$SELECT$t$, c_admin),
      ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t${public}$t$, $t$SELECT$t$, c_admin),
      ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$usage_couts$t$, $t$usage_couts_select_admin$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$( SELECT is_current_user_admin() AS is_current_user_admin)$t$),
      ($t$usage_couts$t$, $t$usage_couts_select_proprietaire$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$)
    ) x(t, p, r, c, q);

  -- ── 0. Gardes : TOUTES les politiques des 3 tables = relevé du 17/12 (aucune écriture côté client) ──
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'r', roles::text, 'c', cmd,
                            'q', replace(qual, chr(13), ''))), '[]'::jsonb) into v_reel
    from pg_policies where schemaname = 'public' and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')
     and permissive = 'PERMISSIVE' and with_check is null;
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_avant) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_avant) e)) d;
  if v_ecart is not null or (select count(*) from pg_policies where schemaname = 'public'
                               and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')) <> 6 then
    raise exception 'RLS-PERF-3 : politiques différentes du relevé du 17/12/2026 (déjà appliquée ou modifiée ?) : %. Rien n''est fait.', coalesce(v_ecart, 'nombre');
  end if;

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  create policy credit_accounts_select_own_or_admin on public.credit_accounts as permissive for select to authenticated
    using (((select auth.uid()) = user_id) or (exists (select 1 from admin_users
            where ((admin_users.user_id = (select auth.uid())) and (admin_users.is_active = true)))));
  drop policy credit_accounts_select_admin on public.credit_accounts;
  drop policy credit_accounts_select_own on public.credit_accounts;

  create policy credit_transactions_select_own_or_admin on public.credit_transactions as permissive for select to authenticated
    using (((select auth.uid()) = user_id) or (exists (select 1 from admin_users
            where ((admin_users.user_id = (select auth.uid())) and (admin_users.is_active = true)))));
  drop policy credit_transactions_select_admin on public.credit_transactions;
  drop policy credit_transactions_select_own on public.credit_transactions;

  create policy usage_couts_select_proprietaire_ou_admin on public.usage_couts as permissive for select to authenticated
    using ((user_id = (select auth.uid())) or (select is_current_user_admin()));
  drop policy usage_couts_select_admin on public.usage_couts;
  drop policy usage_couts_select_proprietaire on public.usage_couts;

  -- ── 2. Contrôle final ───────────────────────────────────────────────────────────────────────────
  select count(*) into v_n from pg_policies
   where schemaname = 'public' and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')
     and cmd = 'SELECT' and roles = array['authenticated'::name] and permissive = 'PERMISSIVE'
     and policyname in ('credit_accounts_select_own_or_admin', 'credit_transactions_select_own_or_admin', 'usage_couts_select_proprietaire_ou_admin')
     and replace(qual, chr(13), '') in (
       '((( SELECT auth.uid() AS uid) = user_id) OR ' || c_admin || ')',
       '((user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_current_user_admin() AS is_current_user_admin))');
  if v_n <> 3 or (select count(*) from pg_policies where schemaname = 'public'
                    and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')) <> 3 then
    raise exception 'RLS-PERF-3 : % politique(s) au texte attendu au lieu de 3. Tout est annulé.', v_n;
  end if;

  raise notice 'RLS-PERF-3 : credit_accounts, credit_transactions, usage_couts : 6 politiques de lecture → 3 (aucun droit ne change). Alertes multiple_permissive_policies attendues : 24 → 11.';
end;
$do$;
