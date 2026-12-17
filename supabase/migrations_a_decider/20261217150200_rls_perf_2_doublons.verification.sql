-- RLS-PERF-2 — VÉRIFICATION (lecture seule). UNE SEULE requête : l'éditeur SQL de Supabase n'affiche que le dernier résultat.
-- Résultat attendu AVANT la migration : 1 ligne « AVANT (non appliquée) | 16 | 15 | <total> | | <liste> »
-- Résultat attendu APRÈS la migration : 1 ligne « APRÈS (appliquée) | 10 | 4 | <total − 6> | <liste> | »
-- « AUTRE » : NE RIEN appliquer, me le signaler (colonnes ecart_* : politiques en trop / en moins).
with avant (t, p, perm, r, c, q, w) as (values
  ($t$credit_accounts$t$, $t$User can read own credit account$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$credit_transactions$t$, $t$User can read own credit transactions$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$logements_sociaux_sne$t$, $t$read_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sne$t$, $t$sne_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sne$t$, $t$sne_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sru$t$, $t$read logements sociaux sru$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sru$t$, $t$sru_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sru$t$, $t$sru_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$promoteur_studies$t$, $t$promoteur_studies_owner$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
  ($t$promoteur_studies$t$, $t$users_own_studies$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
  ($t$sources_donnees_reference$t$, $t$sources_donnees_ecriture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$),
  ($t$sources_donnees_reference$t$, $t$sources_donnees_lecture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$is_current_user_admin()$t$, null)
), apres (t, p, perm, r, c, q, w) as (values
  ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = ( SELECT auth.uid() AS uid)) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$SELECT$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, null),
  ($t$logements_sociaux_sne$t$, $t$sne_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sne$t$, $t$sne_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sru$t$, $t$sru_select_anon$t$, $t$PERMISSIVE$t$, $t${anon}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$logements_sociaux_sru$t$, $t$sru_select_authenticated$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$SELECT$t$, $t$true$t$, null),
  ($t$promoteur_studies$t$, $t$promoteur_studies_owner$t$, $t$PERMISSIVE$t$, $t${public}$t$, $t$ALL$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$, $t$(( SELECT auth.uid() AS uid) = user_id)$t$),
  ($t$sources_donnees_reference$t$, $t$sources_donnees_ecriture_admin$t$, $t$PERMISSIVE$t$, $t${authenticated}$t$, $t$ALL$t$, $t$is_current_user_admin()$t$, $t$is_current_user_admin()$t$)
), a as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from avant),
   b as (select t, p, perm, r, c, replace(q, chr(13), '') as q, replace(w, chr(13), '') as w from apres),
   reel as (select tablename::text as t, policyname::text as p, permissive::text as perm, roles::text as r, cmd::text as c,
                   qual as q, with_check as w
              from pg_policies where schemaname = 'public' and tablename in ('credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference'))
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
           where pp.schemaname = 'public' and pp.tablename = any (array['credit_accounts', 'credit_transactions', 'logements_sociaux_sne', 'logements_sociaux_sru', 'promoteur_studies', 'sources_donnees_reference']) and pp.permissive = 'PERMISSIVE'
             and (pp.cmd = ac.a or pp.cmd = 'ALL') and (ro.r = any (pp.roles) or 'public'::name = any (pp.roles))
           group by 1, 2, 3 having count(*) > 1) x) as alertes_multiples,
       (select count(*) from pg_policies where schemaname = 'public') as politiques_public,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from a) x) as en_plus_vs_avant,
       (select string_agg(t || '.' || p, ', ') from (select t, p from reel except select t, p from b) x) as en_plus_vs_apres;
