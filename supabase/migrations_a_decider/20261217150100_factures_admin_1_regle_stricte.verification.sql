-- FACTURES-ADMIN-1 — VÉRIFICATION (lecture seule). UNE SEULE requête : l'éditeur SQL de Supabase n'affiche que le dernier résultat.
-- Résultat attendu AVANT la migration : 1 ligne « AVANT (non appliquée) | 12 | 16 | <total> | | <liste> »
-- Résultat attendu APRÈS la migration : 1 ligne « APRÈS (appliquée) | 8 | 4 | <total − 4> | <liste> | »
-- « AUTRE » : NE RIEN appliquer, me le signaler (colonnes ecart_* : politiques en trop / en moins).
with avant (t, p, perm, r, c, q, w) as (values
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
), apres (t, p, perm, r, c, q, w) as (values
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
), a as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from avant),
   b as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from apres),
   reel as (select tablename::text as t, policyname::text as p, permissive::text as perm, roles::text as r, cmd::text as c,
                   qual as q, with_check as w
              from pg_policies where schemaname = 'public' and tablename in ('invoices', 'invoice_lines', 'quotes', 'quote_lines'))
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
           where pp.schemaname = 'public' and pp.tablename = any (array['invoices', 'invoice_lines', 'quotes', 'quote_lines']) and pp.permissive = 'PERMISSIVE'
             and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
           group by 1, 2, 3 having count(*) > 1) x) as alertes_multiples,
       (select count(*) from pg_policies where schemaname = 'public') as politiques_public,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from a) x) as en_plus_vs_avant,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from b) x) as en_plus_vs_apres;
