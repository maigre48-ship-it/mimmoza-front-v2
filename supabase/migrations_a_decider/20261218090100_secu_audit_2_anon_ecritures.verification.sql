-- SECU-AUDIT-2 migration 2/4 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT : « AVANT (non appliquée) | 9 | 1 | t | t | 2 »
-- Attendu APRÈS : « APRÈS (appliquée)     | 8 | 0 | f | f | 0 »
-- « AUTRE » : ne rien appliquer, me le signaler.
select case
         when n_pol = 9 and n_anon_pol = 1 and anon_si and anon_an and n_null = 2 then 'AVANT (non appliquée)'
         when n_pol = 8 and n_anon_pol = 0 and not anon_si and not anon_an and n_null = 0 then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat,
       n_pol as politiques,
       n_anon_pol as politiques_anon_ou_public,
       anon_si as anon_ecrit_sourcing_items,
       anon_an as anon_ecrit_analyses,
       n_null as conditions_user_id_null
  from (select
          (select count(*) from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items')) as n_pol,
          (select count(*) from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items')
              and (roles @> array['anon'::name] or roles @> array['public'::name]) and cmd <> 'SELECT' and cmd <> 'UPDATE'
              and policyname = 'Anonymous can insert items') as n_anon_pol,
          has_table_privilege('anon', 'public.sourcing_items', 'INSERT') as anon_si,
          has_table_privilege('anon', 'public.analyses', 'INSERT') as anon_an,
          (select count(*) from pg_policies where schemaname = 'public' and tablename in ('analyses', 'sourcing_items')
              and coalesce(qual, '') || coalesce(with_check, '') like '%OR (user_id IS NULL)%'
              and tablename = 'analyses') as n_null) x;
