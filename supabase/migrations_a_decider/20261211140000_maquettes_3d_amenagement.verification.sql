-- Vérifications (lecture seule) après 20261211140000_maquettes_3d_amenagement.sql.
-- À lancer APRÈS la migration. Si la table n'existe pas encore, toutes les lignes sont à false (pas d'erreur).
select 'table' as controle, to_regclass('public.maquettes_3d') is not null as ok
union all
select 'rls active', coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.maquettes_3d')), false)
union all
select 'politiques (4)', count(*) = 4 from pg_policies where schemaname = 'public' and tablename = 'maquettes_3d'
union all
select 'anon sans droit', to_regclass('public.maquettes_3d') is not null and not has_table_privilege('anon', 'public.maquettes_3d', 'select')
union all
select 'unique (user_id, cle)', count(*) = 1 from pg_indexes where schemaname = 'public' and tablename = 'maquettes_3d' and indexdef ilike '%unique%(user_id, cle)%';
