-- DEALS-BASE-1 — contrôles en LECTURE SEULE pour 20261208180000_deals1_marchand_deals.sql (SELECT uniquement).

-- AVANT (attendu : 0 | 0 | 0 | false | true | true)
-- table, politiques, fonction du déclencheur absentes ; TRUNCATE (lettre D) déjà retiré à authenticated dans les
-- privilèges par défaut de postgres (MEP 14) ;
-- dépendances présentes : is_org_member(uuid, text[]) et public.organisations.
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = 'marchand_deals')                                   as table_deals,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'marchand_deals') as politiques,
       (select count(*) from pg_proc where proname = 'marchand_deals_avant_ecriture')                    as fonctions,
       coalesce((select bool_or(a::text like 'authenticated=%D%/postgres')
                   from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace,
                        unnest(d.defaclacl) a
                  where n.nspname = 'public' and d.defaclobjtype = 'r'
                    and d.defaclrole = 'postgres'::regrole and a::text like 'authenticated=%'), false) as truncate_par_defaut,
       to_regprocedure('public.is_org_member(uuid, text[])') is not null                               as is_org_member_present,
       to_regclass('public.organisations') is not null                                                  as organisations_presente;

-- APRÈS (attendu : 1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 2 | 0) — sans erreur même avant l'application
-- (les cases portent alors 0 / vide).
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = 'marchand_deals')                                   as table_deals,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'marchand_deals') as politiques,
       (select count(*) from pg_proc where proname = 'marchand_deals_avant_ecriture')                    as fonctions,
       (select relrowsecurity from pg_class where oid = to_regclass('public.marchand_deals'))           as rls,
       (select count(*) from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'marchand_deals' and grantee = 'anon')           as privileges_anon,
       (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'marchand_deals' and grantee = 'authenticated')  as privileges_authenticated,
       (select count(*) = 1 from pg_trigger where tgrelid = to_regclass('public.marchand_deals') and not tgisinternal) as declencheur,
       (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'marchand_deals'
          and indexname in ('marchand_deals_user_maj_idx', 'marchand_deals_org_maj_idx'))                as index_partiels,
       coalesce((select n_live_tup from pg_stat_user_tables
                  where schemaname = 'public' and relname = 'marchand_deals'), 0)                       as lignes_estimees;

-- Détail des politiques (APRÈS) : 3 lignes, toutes pour {authenticated}, aucune DELETE.
select policyname, cmd, roles::text from pg_policies where schemaname = 'public' and tablename = 'marchand_deals' order by 1;
