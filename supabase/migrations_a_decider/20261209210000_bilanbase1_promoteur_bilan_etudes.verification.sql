-- BILAN-BASE-1 — contrôles en LECTURE SEULE pour 20261209210000_bilanbase1_promoteur_bilan_etudes.sql (SELECT uniquement).

-- AVANT (attendu : 0 | 0 | 0 | true)
-- table, politiques, fonction du déclencheur absentes ; auth.users présente (clé étrangère).
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = 'promoteur_bilan_etudes')                                    as table_etudes,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'promoteur_bilan_etudes')  as politiques,
       (select count(*) from pg_proc where proname = 'promoteur_bilan_etudes_avant_ecriture')                    as fonctions,
       to_regclass('auth.users') is not null                                                                     as auth_users_presente;

-- APRÈS (attendu : 1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 1 | 0) — sans erreur même avant l'application
-- (les cases portent alors 0 / vide).
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = 'promoteur_bilan_etudes')                                    as table_etudes,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'promoteur_bilan_etudes')  as politiques,
       (select count(*) from pg_proc where proname = 'promoteur_bilan_etudes_avant_ecriture')                    as fonctions,
       (select relrowsecurity from pg_class where oid = to_regclass('public.promoteur_bilan_etudes'))           as rls,
       (select count(*) from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'promoteur_bilan_etudes' and grantee = 'anon')           as privileges_anon,
       (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'promoteur_bilan_etudes' and grantee = 'authenticated')  as privileges_authenticated,
       (select count(*) = 1 from pg_trigger where tgrelid = to_regclass('public.promoteur_bilan_etudes') and not tgisinternal) as declencheur,
       (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'promoteur_bilan_etudes'
          and indexname = 'promoteur_bilan_etudes_user_maj_idx')                                                 as index_maj,
       coalesce((select n_live_tup from pg_stat_user_tables
                  where schemaname = 'public' and relname = 'promoteur_bilan_etudes'), 0)                       as lignes_estimees;

-- Détail des politiques (APRÈS) : 3 lignes, toutes pour {authenticated}, aucune DELETE.
select policyname, cmd, roles::text from pg_policies where schemaname = 'public' and tablename = 'promoteur_bilan_etudes' order by 1;
