-- DEALS-BASE-1 (bis) — socle du banc (PostgreSQL 16 JETABLE, jamais Supabase), à lancer par un SUPERUTILISATEUR
-- qui n'est pas « postgres » (initdb -U sup) : comme sur Supabase, postgres n'est ni superutilisateur ni membre de
-- supabase_admin. Privilèges par défaut de public relevés en production le 08/12/2026 (MAINTAIN n'existe qu'en 17).
do $$ begin create role postgres login nosuperuser createrole createdb; exception when duplicate_object then null; end $$;
do $$ begin create role supabase_admin login superuser; exception when duplicate_object then null; end $$;
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
alter schema public owner to postgres;
do $$ begin execute format($f$grant create, connect, temporary on database %I to postgres$f$, current_database()); end $$; -- comme sur Supabase
grant usage on schema public to anon, authenticated, service_role;
grant anon, authenticated, service_role to postgres; -- comme sur Supabase (SET ROLE possible)
alter default privileges for role postgres in schema public grant select, insert, update, delete, references, trigger on tables to anon, authenticated;
alter default privileges for role postgres in schema public grant all on tables to service_role;
alter default privileges for role supabase_admin in schema public grant all on tables to postgres, anon, authenticated, service_role;
create schema sauvegardes_securite authorization postgres;
create table sauvegardes_securite.integ14_truncate_avant (objet text, role text); alter table sauvegardes_securite.integ14_truncate_avant owner to postgres;
