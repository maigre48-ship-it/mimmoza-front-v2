-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 30 (FACTURES-ADMIN-1, lot SECU-ADMIN-1, par l'éditeur SQL ; vérifiée à 15 h 33 : 0 politique « admin full », 8 politiques factures / devis). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (SECU-ADMIN-1, 17/12/2026). Jamais de db push. Retour arrière : _rollback.sql.
-- =============================================================================
-- FACTURES-ADMIN-1 (17/12/2026) — texte de la migration telle que relue et appliquée par Albé.
-- Décision d'Albé (17/12/2026, 15 h 07) : factures et devis : garder la règle administrateur la plus stricte
-- (is_active = true, comme is_current_user_admin()). invoices, invoice_lines, quotes, quote_lines avaient chacune DEUX
-- politiques administrateur ALL : « admin full … » (is_active IS NOT FALSE) et « …_admin_all » (is_current_user_admin()).
-- On supprime les 4 « admin full … ». Droits des clients inchangés. Aucun droit effectif ne change aujourd'hui
-- (admin_users.is_active est NOT NULL : un administrateur inactif n'avait déjà accès ni par l'une ni par l'autre).
-- Vérification : 20261217150100_factures_admin_1_regle_stricte.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217150100_factures_admin_1_regle_stricte_rollback.sql.
-- Application : éditeur SQL de Supabase uniquement, UNE fois (jamais `supabase db push`).
-- Forme : UN SEUL bloc DO (aucune table temporaire : dans l'éditeur SQL de Supabase, une table temporaire « on commit
--   drop » créée par une instruction n'est plus visible dans la suivante — incident RLS-PERF-1 du 17/12/2026). Le bloc
--   est atomique : gardes, changements et contrôle final dans la même transaction ; la moindre exception annule TOUT.
-- Verrou : DROP / ALTER POLICY prennent un verrou exclusif bref sur chaque table ; lock_timeout = 5 s : si une table est
--   occupée, la migration échoue proprement (rien n'est fait) ; relancer.
-- =============================================================================

do $do$
declare
  v_avant  jsonb;
  v_apres  jsonb;
  v_reel   jsonb;
  v_ecart  text;
  v_alertes_avant int;
  v_alertes_apres int;
  v_total_public  bigint;
  v_sonde  boolean;
  v_admin  uuid;
  v_u      uuid;
  v_n      bigint;
  v_e      bigint;
  v_err    text := '';
  v_r      uuid := gen_random_uuid();  -- utilisateur quelconque (aucune ligne)
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  -- ── Politiques relues en base (pg_policies) le 17/12/2026, AVANT puis APRÈS ──────────────────────────
  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'perm', perm, 'r', r, 'c', c,
                            'q', replace(q, chr(13), ''), 'w', replace(w, chr(13), '')))
    into v_avant
    from (values
      ($t$invoices$t$, $t$admin full invoices$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$),
      ($t$invoices$t$, $t$client reads own invoices$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(recipient_user_id = ( SELECT auth.uid() AS uid))$t$, null),
      ($t$invoices$t$, $t$invoices_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$invoice_lines$t$, $t$admin full invoice_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$),
      ($t$invoice_lines$t$, $t$client reads own invoice_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_lines.invoice_id) AND (i.recipient_user_id = ( SELECT auth.uid() AS uid)))))$t$, null),
      ($t$invoice_lines$t$, $t$invoice_lines_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$quotes$t$, $t$admin full quotes$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$),
      ($t$quotes$t$, $t$client reads own quotes$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$((recipient_user_id = ( SELECT auth.uid() AS uid)) AND (status <> 'draft'::text))$t$, null),
      ($t$quotes$t$, $t$quotes_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$quote_lines$t$, $t$admin full quote_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = ( SELECT auth.uid() AS uid)) AND (a.is_active IS NOT FALSE))))$t$),
      ($t$quote_lines$t$, $t$client reads own quote_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_lines.quote_id) AND (q.recipient_user_id = ( SELECT auth.uid() AS uid)) AND (q.status <> 'draft'::text))))$t$, null),
      ($t$quote_lines$t$, $t$quote_lines_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$)
    ) as x(t, p, perm, r, c, q, w);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'perm', perm, 'r', r, 'c', c,
                            'q', replace(q, chr(13), ''), 'w', replace(w, chr(13), '')))
    into v_apres
    from (values
      ($t$invoices$t$, $t$client reads own invoices$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(recipient_user_id = ( SELECT auth.uid() AS uid))$t$, null),
      ($t$invoices$t$, $t$invoices_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$invoice_lines$t$, $t$client reads own invoice_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_lines.invoice_id) AND (i.recipient_user_id = ( SELECT auth.uid() AS uid)))))$t$, null),
      ($t$invoice_lines$t$, $t$invoice_lines_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$quotes$t$, $t$client reads own quotes$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$((recipient_user_id = ( SELECT auth.uid() AS uid)) AND (status <> 'draft'::text))$t$, null),
      ($t$quotes$t$, $t$quotes_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
      ($t$quote_lines$t$, $t$client reads own quote_lines$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_lines.quote_id) AND (q.recipient_user_id = ( SELECT auth.uid() AS uid)) AND (q.status <> 'draft'::text))))$t$, null),
      ($t$quote_lines$t$, $t$quote_lines_admin_all$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$)
    ) as x(t, p, perm, r, c, q, w);

  -- ── 0. Gardes : l'état en base doit être EXACTEMENT celui relu, sinon rien n'est fait ────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['invoices', 'invoice_lines', 'quotes', 'quote_lines']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_avant) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_avant) e)) d;
  if v_ecart is not null then
    raise exception 'FACTURES-ADMIN-1 : politiques différentes du relevé du 17/12/2026 (déjà appliquée ou modifiée ?) : %. Rien n''est fait.', v_ecart;
  end if;
  if (select attnotnull from pg_attribute where attrelid = 'public.admin_users'::regclass and attname = 'is_active') is not true then
    raise exception 'FACTURES-ADMIN-1 : admin_users.is_active n''est plus NOT NULL : les deux règles ne sont plus équivalentes, me le signaler. Rien n''est fait.';
  end if;
  if pg_get_functiondef('public.is_current_user_admin()'::regprocedure) !~ 'a\.is_active = true' then
    raise exception 'FACTURES-ADMIN-1 : is_current_user_admin() a changé depuis le relevé : rien n''est fait.';
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_avant from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['invoices', 'invoice_lines', 'quotes', 'quote_lines']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  select count(*) into v_total_public from pg_policies where schemaname = 'public';

  -- ── 1. Changements ──────────────────────────────────────────────────────────────────────────────
  -- « admin full … » (is_active IS NOT FALSE) est supprimée ; reste « …_admin_all » = is_current_user_admin()
  -- (is_active = true), la règle la plus stricte, la même que tout le reste de l'administration. admin_users.is_active
  -- est NOT NULL (défaut true) : les deux règles donnent aujourd'hui exactement les mêmes droits ; la stricte reste juste
  -- si la contrainte NOT NULL disparaissait un jour. Droits des clients (« client reads own … ») inchangés.
  drop policy "admin full invoices" on public.invoices;
  drop policy "admin full invoice_lines" on public.invoice_lines;
  drop policy "admin full quotes" on public.quotes;
  drop policy "admin full quote_lines" on public.quote_lines;

  -- ── 2. Contrôle final : sinon TOUT est annulé ─────────────────────────────────────────────────────
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'perm', permissive,
                            'r', roles::text, 'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb)
    into v_reel
    from pg_policies where schemaname = 'public' and tablename = any (array['invoices', 'invoice_lines', 'quotes', 'quote_lines']);
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_apres) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_apres) e)) d;
  if v_ecart is not null then
    raise exception 'FACTURES-ADMIN-1 : état final différent de l''attendu : %. Tout est annulé.', v_ecart;
  end if;
  if (select count(*) from pg_policies where schemaname = 'public') <> v_total_public - 4 then
    raise exception 'FACTURES-ADMIN-1 : le nombre de politiques du schéma public n''a pas baissé de 4 exactement : tout est annulé.';
  end if;
  -- alerte « multiple_permissive_policies » (rôles anon et authenticated) : combinaisons table × rôle × action
  -- couvertes par plus d'une politique permissive.
  select count(*) into v_alertes_apres from (
    select pp.tablename, ro.r, ac.a
      from pg_policies pp
      cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
     where pp.schemaname = 'public' and pp.tablename = any (array['invoices', 'invoice_lines', 'quotes', 'quote_lines']) and pp.permissive = 'PERMISSIVE'
       and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
     group by 1, 2, 3 having count(*) > 1) x;
  if v_alertes_apres <> 4 or v_alertes_apres >= v_alertes_avant then
    raise exception 'FACTURES-ADMIN-1 : alerte multiple_permissive_policies : % avant, % après (attendu 16 → 4) : tout est annulé.', v_alertes_avant, v_alertes_apres;
  end if;

  -- Sonde des droits effectifs (rôle authenticated / anon simulé comme PostgREST), si l'éditeur le permet.
  v_sonde := pg_has_role(current_user, 'authenticated', 'MEMBER') and pg_has_role(current_user, 'anon', 'MEMBER');
  if not v_sonde then
    raise notice 'FACTURES-ADMIN-1 : sonde des droits sautée (le rôle courant ne peut pas prendre authenticated / anon).';
  else
    select user_id into v_admin from public.admin_users where is_active = true order by created_at limit 1;
    -- client : un destinataire de facture qui n'est pas administrateur (s'il y en a)
    select i.recipient_user_id into v_u from public.invoices i
     where i.recipient_user_id is not null
       and not exists (select 1 from public.admin_users a where a.user_id = i.recipient_user_id and a.is_active)
     limit 1;
    select count(*) into v_e from public.invoices;
    if v_admin is not null then
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.invoices;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de invoices ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.invoices;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de invoices ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.invoices;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de invoices ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select count(*) into v_e from public.invoice_lines;
    if v_admin is not null then
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.invoice_lines;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de invoice_lines ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.invoice_lines;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de invoice_lines ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.invoice_lines;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de invoice_lines ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select count(*) into v_e from public.quotes;
    if v_admin is not null then
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.quotes;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de quotes ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.quotes;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de quotes ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.quotes;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de quotes ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    select count(*) into v_e from public.quote_lines;
    if v_admin is not null then
      perform set_config('request.jwt.claim.sub', (v_admin)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_admin)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.quote_lines;
      if v_n <> v_e then v_err := v_err || format('admin lit %s / %s lignes de quote_lines ; ', v_n, v_e); end if;
      perform set_config('role', 'none', true);
      perform set_config('request.jwt.claim.sub', '', true);
      perform set_config('request.jwt.claims', '', true);
    end if;
    perform set_config('request.jwt.claim.sub', (v_r)::text, true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_r)::text, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from public.quote_lines;
    if v_n <> 0 then v_err := v_err || format('un utilisateur quelconque lit %s lignes de quote_lines ; ', v_n); end if;
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '{"role": "anon"}', true);
    perform set_config('role', 'anon', true);
    begin
      select count(*) into v_n from public.quote_lines;
      if v_n <> 0 then v_err := v_err || format('anonyme lit %s lignes de quote_lines ; ', v_n); end if;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
    if v_u is not null then
      select count(*) into v_e from public.invoices where recipient_user_id = v_u;
      perform set_config('request.jwt.claim.sub', (v_u)::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', (v_u)::text, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      select count(*) into v_n from public.invoices;
      if v_n <> v_e then v_err := v_err || format('le client lit %s / %s de ses factures ; ', v_n, v_e); end if;
    end if;
    perform set_config('role', 'none', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
  end if;
  if v_err <> '' then
    raise exception 'FACTURES-ADMIN-1 : droits effectifs inattendus : %. Tout est annulé.', v_err;
  end if;

  raise notice 'FACTURES-ADMIN-1 : 4 politiques « admin full … » supprimées ; règle admin unique is_current_user_admin(). Alertes multiple_permissive_policies (anon + authenticated) sur ces tables : % → %.', v_alertes_avant, v_alertes_apres;
end;
$do$;
