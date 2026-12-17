-- RLS-PERF-3 (migration 4/4) — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT : « AVANT (non appliquée) | 6 | 0 | 13 »
-- Attendu APRÈS : « APRÈS (appliquée)     | 3 | 3 | 0 »
-- (colonnes : politiques des 3 tables / politiques fusionnées / alertes multiple_permissive_policies sur ces 3 tables,
--  comptées comme le conseiller : 6 rôles connus pour PUBLIC — anon, authenticated, authenticator, cli_login_postgres,
--  dashboard_user, supabase_privileged_role)
with r(role) as (values ('anon'::name), ('authenticated'), ('authenticator'), ('cli_login_postgres'), ('dashboard_user'), ('supabase_privileged_role')),
pol as (select * from pg_policies where schemaname = 'public' and tablename in ('credit_accounts', 'credit_transactions', 'usage_couts')),
al as (select p.tablename, r.role from pol p join r on (r.role = any (p.roles) or 'public'::name = any (p.roles))
        where p.permissive = 'PERMISSIVE' and p.cmd in ('SELECT', 'ALL') group by 1, 2 having count(*) > 1),
d as (select (select count(*) from pol) as n_pol,
             (select count(*) from pol where policyname in ('credit_accounts_select_own_or_admin', 'credit_transactions_select_own_or_admin', 'usage_couts_select_proprietaire_ou_admin')) as n_fus,
             (select count(*) from al) as n_alertes)
select case when n_pol = 6 and n_fus = 0 and n_alertes = 13 then 'AVANT (non appliquée)'
            when n_pol = 3 and n_fus = 3 and n_alertes = 0 then 'APRÈS (appliquée)'
            else 'AUTRE' end as etat, n_pol, n_fus, n_alertes
  from d;
