-- SECU-ADMIN-1 — VÉRIFICATION (lecture seule). UNE SEULE requête : l'éditeur SQL de Supabase n'affiche que le dernier résultat.
-- Résultat attendu AVANT la migration : 1 ligne « AVANT (non appliquée) | 13 | 5 | true | <total, 325 si rien d'autre> | | <liste> »
-- Résultat attendu APRÈS la migration : 1 ligne « APRÈS (appliquée) | 1 | 0 | false | <total − 12, 313 si seule> | <liste> | »
-- « AUTRE » : NE RIEN appliquer, me le signaler (colonnes ecart_* : politiques en trop / en moins).
with avant (t, p, perm, r, c, q, w) as (values
  ($t$admin_users$t$, $t$admin_users_delete_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$is_current_user_admin()$t$, null),
  ($t$admin_users$t$, $t$admin_users_delete_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$false$t$, null),
  ($t$admin_users$t$, $t$admin_users_insert_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$is_current_user_admin()$t$),
  ($t$admin_users$t$, $t$admin_users_insert_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$false$t$),
  ($t$admin_users$t$, $t$admin_users_no_delete$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$DELETE$t$, $t$false$t$, null),
  ($t$admin_users$t$, $t$admin_users_no_insert$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$INSERT$t$, null, $t$false$t$),
  ($t$admin_users$t$, $t$admin_users_no_update$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$false$t$, $t$false$t$),
  ($t$admin_users$t$, $t$admin_users_select_own_row$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$admin_users$t$, $t$admin_users_select_self_or_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$is_current_user_admin()$t$, null),
  ($t$admin_users$t$, $t$admin_users_update_admin_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
  ($t$admin_users$t$, $t$admin_users_update_service_only$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$UPDATE$t$, $t$false$t$, $t$false$t$),
  ($t$admin_users$t$, $t$user can read own admin row$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$admin_users$t$, $t$users can read own admin row$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null)
), apres (t, p, perm, r, c, q, w) as (values
  ($t$admin_users$t$, $t$admin_users_select_self_or_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$((( SELECT auth.uid() AS uid) = user_id) OR is_current_user_admin())$t$, null)
), a as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from avant),
   b as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from apres),
   reel as (select tablename::text as t, policyname::text as p, permissive::text as perm, roles::text as r, cmd::text as c,
                   qual as q, with_check as w
              from pg_policies where schemaname = 'public' and tablename in ('admin_users'))
select case
         when not exists (select * from a except select * from reel) and not exists (select * from reel except select * from a)
           then 'AVANT (non appliquée)'
         when not exists (select * from b except select * from reel) and not exists (select * from reel except select * from b)
           then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat,
       (select count(*) from reel) as politiques_tables,
       (select count(*) from (
          select pp.tablename, ro.r, ac.a
            from pg_policies pp
            cross join (values ('anon'::name), ('authenticated'::name)) ro(r)
            cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) ac(a)
           where pp.schemaname = 'public' and pp.tablename = any (array['admin_users']) and pp.permissive = 'PERMISSIVE'
             and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
           group by 1, 2, 3 having count(*) > 1) x) as alertes_multiples,
       has_table_privilege('authenticated', 'public.admin_users', 'INSERT')
         or has_table_privilege('authenticated', 'public.admin_users', 'UPDATE')
         or has_table_privilege('authenticated', 'public.admin_users', 'DELETE')
         or has_table_privilege('anon', 'public.admin_users', 'INSERT')
         or has_table_privilege('anon', 'public.admin_users', 'UPDATE')
         or has_table_privilege('anon', 'public.admin_users', 'DELETE') as site_peut_ecrire_admin_users,
       (select count(*) from pg_policies where schemaname = 'public') as politiques_public,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from a) x) as en_plus_vs_avant,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from b) x) as en_plus_vs_apres;
