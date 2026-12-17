-- =============================================================================
-- SECU-AUDIT-2 — RETOUR ARRIÈRE de la migration 2/4 (sourcing_items / analyses fermées à anon).
-- Remet la politique « Anonymous can insert items », les conditions « OR user_id IS NULL », le rôle PUBLIC des
-- 3 politiques d'analyses et les droits d'anon relevés le 17/12/2026
-- (INSERT, SELECT, UPDATE, DELETE, REFERENCES, TRIGGER sur les 2 tables).
-- UN SEUL bloc DO ; garde : état « après migration » exact, sinon rien n'est fait.
-- =============================================================================

do $do$
declare
  v_apres jsonb;
  v_reel  jsonb;
  v_ecart text;
begin
  perform set_config('lock_timeout', '5s', true);
  perform set_config('statement_timeout', '60s', true);

  select jsonb_agg(jsonb_build_object('t', t, 'p', p, 'r', r, 'c', c, 'q', q, 'w', w)) into v_apres
    from (values
      ($t$analyses$t$, $t$analyses_insert_own$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
      ($t$analyses$t$, $t$analyses_select_own$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$analyses$t$, $t$analyses_update_own$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
      ($t$sourcing_items$t$, $t$Service role has full access$t$, $t${service_role}$t$, $t$ALL$t$, $t$true$t$, $t$true$t$),
      ($t$sourcing_items$t$, $t$Users can delete their own items$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null),
      ($t$sourcing_items$t$, $t$Users can insert their own items$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$(user_id = ( SELECT auth.uid() AS uid))$t$),
      ($t$sourcing_items$t$, $t$Users can update their own items$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$),
      ($t$sourcing_items$t$, $t$Users can view their own items$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(user_id = ( SELECT auth.uid() AS uid))$t$, null)
    ) x(t, p, r, c, q, w);
  select coalesce(jsonb_agg(jsonb_build_object('t', tablename::text, 'p', policyname::text, 'r', roles::text,
                            'c', cmd, 'q', qual, 'w', with_check)), '[]'::jsonb) into v_reel
    from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items');
  select string_agg(distinct (e->>'t') || '.' || (e->>'p'), ', ') into v_ecart
    from ((select e from jsonb_array_elements(v_apres) e except select e from jsonb_array_elements(v_reel) e)
          union all
          (select e from jsonb_array_elements(v_reel) e except select e from jsonb_array_elements(v_apres) e)) d;
  if v_ecart is not null then
    raise exception 'SECU-AUDIT-2/2 retour : politiques différentes de l''état « après migration » : %. Rien n''est fait.', v_ecart;
  end if;

  create policy "Anonymous can insert items" on public.sourcing_items as permissive for insert to anon
    with check (user_id is null);
  alter policy "Users can insert their own items" on public.sourcing_items
    with check ((user_id = (select auth.uid())) or (user_id is null));
  alter policy analyses_insert_own on public.analyses to public
    with check (((select auth.uid()) = user_id) or (user_id is null));
  alter policy analyses_select_own on public.analyses to public
    using (((select auth.uid()) = user_id) or (user_id is null));
  alter policy analyses_update_own on public.analyses to public;
  grant select, insert, update, delete, references, trigger on table public.sourcing_items to anon;
  grant select, insert, update, delete, references, trigger on table public.analyses to anon;

  if (select count(*) from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items')) <> 9
     or not has_table_privilege('anon', 'public.sourcing_items', 'INSERT') then
    raise exception 'SECU-AUDIT-2/2 retour : état final inattendu. Tout est annulé.';
  end if;
  raise notice 'SECU-AUDIT-2/2 retour : politiques et droits d''anon remis (état du 17/12/2026).';
end;
$do$;
