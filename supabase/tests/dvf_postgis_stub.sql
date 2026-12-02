-- supabase/tests/dvf_postgis_stub.sql
-- DVF-IMPORT-1 — bouchon de Supabase ET de PostGIS pour tester la migration 20261202120000_dvf_mutations sur un
-- PostgreSQL local VIERGE sans PostGIS (cas du poste de développement de l'agent). NE PAS APPLIQUER EN PRODUCTION.
--
-- Ce que le bouchon NE reproduit PAS : le type geography réel (remplacé par un type composite lon/lat), l'index
-- GiST (remplacé par un btree, voir le sed de supabase/tests/dvf_mutations.test.sql) et l'ellipsoïde (distance
-- calculée sur la sphère de 6 371 km : écart < 0,5 % avec ST_Distance(geography)). Les droits, la RLS, les
-- partitions, l'idempotence, les garde-fous et les filtres des RPC sont, eux, testés pour de vrai.
-- Sur une base Supabase locale (`supabase start`, PostGIS réel), appliquer la migration SANS ce bouchon.
\set ON_ERROR_STOP 1
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
-- Comme Supabase : toute nouvelle table de public est ouverte par défaut à anon / authenticated (la migration doit
-- donc retirer ces droits elle-même — c'est ce que le test vérifie).
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

do $$ begin
  if not exists (select 1 from pg_type where typname = 'geometry') then
    create type public.geometry as (x double precision, y double precision, srid integer);
  end if;
  if not exists (select 1 from pg_type where typname = 'geography') then
    create type public.geography as (lon double precision, lat double precision);
  end if;
end $$;
create or replace function public.st_makepoint(double precision, double precision) returns public.geometry
  language sql immutable strict as $$ select row($1, $2, 0)::public.geometry $$;
create or replace function public.st_setsrid(public.geometry, integer) returns public.geometry
  language sql immutable strict as $$ select row(($1).x, ($1).y, $2)::public.geometry $$;
create or replace function public.geography(public.geometry) returns public.geography
  language sql immutable strict as $$ select row(($1).x, ($1).y)::public.geography $$;
create or replace function public.st_distance(a public.geography, b public.geography) returns double precision
  language sql immutable strict as $$
  select 2 * 6371000 * asin(sqrt(power(sin(radians((b).lat - (a).lat) / 2), 2)
       + cos(radians((a).lat)) * cos(radians((b).lat)) * power(sin(radians((b).lon - (a).lon) / 2), 2))) $$;
create or replace function public.st_dwithin(a public.geography, b public.geography, d double precision) returns boolean
  language sql immutable strict as $$ select public.st_distance(a, b) <= d $$;
