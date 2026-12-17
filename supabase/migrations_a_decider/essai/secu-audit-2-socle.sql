-- SECU-AUDIT-2 — complément du socle du banc (PostgreSQL JETABLE, jamais la production).
-- À charger APRÈS rls-perf-1-socle.sql + RLS-PERF-1 + secu-admin-1-socle/donnees + SECU-ADMIN-1 + FACTURES-ADMIN-1
-- + RLS-PERF-2 (= état de la production au 17/12/2026 pour les tables touchées).
-- Reproduit, d'après la production relue le 17/12/2026 :
--   · le rôle `postgres` de Supabase, qui N'EST PAS superutilisateur : rôle `prod_postgres` (membre d'anon,
--     authenticated, service_role, droit CREATE sur public) — la migration 1 est jouée avec ce rôle ;
--   · public.spatial_ref_sys appartenant à `supabase_admin` (non superutilisateur ici), relacl de production ;
--   · dvf_fraicheur, dvf_date_max (DEFINER), les 3 fonctions de marché INVOKER (ACL avec PUBLIC), get_dvf_estimate_v3
--     (DEFINER, appelle dvf_date_max) ;
--   · usage_couts (colonnes utiles, droits et 2 politiques de production) ;
--   · droits de table d'anon / authenticated sur analyses et sourcing_items (sans TRUNCATE, comme en production).
do $$ begin create role supabase_admin nologin; exception when duplicate_object then null; end $$;
do $$ begin create role prod_postgres login; exception when duplicate_object then null; end $$;
grant anon, authenticated, service_role to prod_postgres;
grant create, usage on schema public to prod_postgres;

-- spatial_ref_sys (PostGIS) : structure et contraintes de production, 3 lignes utiles.
create table public.spatial_ref_sys (srid integer primary key check (srid > 0 and srid <= 998999),
  auth_name varchar(256), auth_srid integer, srtext varchar(2048), proj4text varchar(2048));
insert into public.spatial_ref_sys values
  (2154, 'EPSG', 2154, 'RGF93 v1 / Lambert-93', '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +units=m +no_defs'),
  (3857, 'EPSG', 3857, 'WGS 84 / Pseudo-Mercator', '+proj=merc +a=6378137 +b=6378137 +units=m +no_defs'),
  (4326, 'EPSG', 4326, 'WGS 84', '+proj=longlat +datum=WGS84 +no_defs');
alter table public.spatial_ref_sys owner to supabase_admin;
set role supabase_admin;
-- relacl de production : {supabase_admin=arwdDxtm, postgres=arwdDxtm, anon=arwdDxtm, authenticated=arwdDxtm,
--                        service_role=arwdDxtm, =r}/supabase_admin
grant all on public.spatial_ref_sys to prod_postgres, anon, authenticated, service_role;
grant select on public.spatial_ref_sys to public;
reset role;

-- DVF
create table public.dvf_fraicheur (source text primary key, date_max date);
insert into public.dvf_fraicheur values ('dvf', date '2025-06-30');
alter table public.dvf_fraicheur enable row level security;
revoke all on public.dvf_fraicheur from anon, authenticated;
create table public.dvf_ventes (code_commune text, date_mutation date, valeur numeric);
insert into public.dvf_ventes values ('75056', date '2025-05-01', 500000), ('75056', date '2025-06-01', 600000);
alter table public.dvf_ventes enable row level security;
create policy dvf_ventes_read_auth on public.dvf_ventes for select to authenticated using (true);
grant select on public.dvf_ventes to anon, authenticated, service_role;
-- comme en production (le socle RLS-PERF-1 ne donnait auth.uid() qu'à anon / authenticated)
grant usage on schema auth to service_role; grant execute on function auth.uid() to service_role;

create function public.dvf_date_max() returns date language sql stable security definer set search_path to 'public' as $f$
  select coalesce((select f.date_max from public.dvf_fraicheur f where f.source = 'dvf'), current_date)
$f$;
revoke all on function public.dvf_date_max() from public;
grant execute on function public.dvf_date_max() to anon, authenticated, service_role;

create function public.dvf_market_kpis_depcom_v1(p_code_departement text, p_code_commune text, p_horizon_months integer,
  p_type_local text, p_code_postal text) returns table (n bigint, date_max date) language sql stable as $f$
  select count(*), public.dvf_date_max() from public.dvf_ventes v where v.code_commune = p_code_commune
$f$;
create function public.dvf_market_trend_depcom_v1(p_code_departement text, p_code_commune text, p_horizon_months integer,
  p_type_local text, p_code_postal text) returns table (n bigint, date_max date) language sql stable as $f$
  select count(*), public.dvf_date_max() from public.dvf_ventes v where v.code_commune = p_code_commune
$f$;
create function public.dvf_market_trend_commune_v1(p_code_commune text, p_horizon_months integer, p_type_local text,
  p_code_postal text) returns table (n bigint, date_max date) language sql stable as $f$
  select count(*), public.dvf_date_max() from public.dvf_ventes v where v.code_commune = p_code_commune
$f$;
-- ACL de production : =X, anon, authenticated, service_role (PUBLIC garde son droit par défaut)
grant execute on function public.dvf_market_kpis_depcom_v1(text, text, integer, text, text) to anon, authenticated, service_role;
grant execute on function public.dvf_market_trend_depcom_v1(text, text, integer, text, text) to anon, authenticated, service_role;
grant execute on function public.dvf_market_trend_commune_v1(text, integer, text, text) to anon, authenticated, service_role;

create function public.get_dvf_estimate_v3(p_commune_insee text) returns date language sql stable security definer
  set search_path to 'public' as $f$ select public.dvf_date_max() $f$;
revoke all on function public.get_dvf_estimate_v3(text) from public;
grant execute on function public.get_dvf_estimate_v3(text) to authenticated, service_role;

-- usage_couts
create table public.usage_couts (id uuid primary key default gen_random_uuid(), user_id uuid, categorie text, cout_eur numeric, cree_le timestamptz default now());
alter table public.usage_couts enable row level security;
revoke all on public.usage_couts from anon, authenticated;
grant select on public.usage_couts to authenticated;
grant all on public.usage_couts to service_role;
create policy usage_couts_select_admin on public.usage_couts as permissive for select to authenticated
  using ((select is_current_user_admin()));
create policy usage_couts_select_proprietaire on public.usage_couts as permissive for select to authenticated
  using (user_id = (select auth.uid()));
insert into public.usage_couts (user_id, categorie, cout_eur) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'llm', 0.1), ('aaaaaaaa-0000-0000-0000-00000000000a', 'gpu', 1.2),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'llm', 0.3);

-- analyses / sourcing_items : droits de production (pas de TRUNCATE pour anon / authenticated)
revoke truncate on public.analyses, public.sourcing_items from anon, authenticated;
insert into public.sourcing_items (id, user_id, status) values
  (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-00000000000a', 'analyzed'),
  (gen_random_uuid(), 'bbbbbbbb-0000-0000-0000-00000000000b', 'analyzed'),
  (gen_random_uuid(), null, 'orpheline');

-- Sonde SECU-AUDIT-2 : pour le profil courant (rôle + request.jwt.claim.sub), chaque action testée dans un
-- sous-bloc annulé (aucune trace) ; résultat = nombre de lignes / « ok » / « refus » / « erreur ».
create or replace function public.essai_sonde_sa2() returns table (cle text, val text)
language plpgsql security invoker as $$
declare n bigint; d date;
begin
  -- spatial_ref_sys
  begin select count(*) into n from public.spatial_ref_sys; cle := 'srs lire'; val := n::text; return next;
  exception when others then cle := 'srs lire'; val := 'refus'; return next; end;
  begin update public.spatial_ref_sys set proj4text = proj4text where srid = 2154; get diagnostics n = row_count;
        cle := 'srs modifier'; val := n::text; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'srs modifier'; val := 'refus'; return next; end;
  begin delete from public.spatial_ref_sys where srid = 3857; get diagnostics n = row_count;
        cle := 'srs effacer'; val := n::text; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'srs effacer'; val := 'refus'; return next; end;
  begin insert into public.spatial_ref_sys (srid, auth_name) values (998990, 'SONDE');
        cle := 'srs ajouter'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'srs ajouter'; val := 'refus'; return next; end;
  begin truncate public.spatial_ref_sys;
        cle := 'srs vider'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'srs vider'; val := 'refus'; return next; end;
  -- sourcing_items / analyses
  begin select count(*) into n from public.sourcing_items; cle := 'sourcing lire'; val := n::text; return next;
  exception when insufficient_privilege then cle := 'sourcing lire'; val := 'refus'; return next; end;
  begin insert into public.sourcing_items (user_id, status) values (null, 'sonde');
        cle := 'sourcing ajouter-sans-proprio'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'sourcing ajouter-sans-proprio'; val := 'refus'; return next; end;
  begin insert into public.sourcing_items (user_id, status) values (auth.uid(), 'sonde');
        cle := 'sourcing ajouter-sa-ligne'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'sourcing ajouter-sa-ligne'; val := 'refus'; return next; end;
  begin insert into public.analyses (user_id, status) values (null, 'sonde');
        cle := 'analyses ajouter-sans-proprio'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'analyses ajouter-sans-proprio'; val := 'refus'; return next; end;
  begin insert into public.analyses (user_id, status) values (auth.uid(), 'sonde');
        cle := 'analyses ajouter-sa-ligne'; val := 'ok'; return next; raise exception using errcode = 'P9999';
  exception when sqlstate 'P9999' then null; when insufficient_privilege then cle := 'analyses ajouter-sa-ligne'; val := 'refus'; return next; end;
  -- DVF
  begin d := public.dvf_date_max(); cle := 'dvf_date_max'; val := d::text; return next;
  exception when insufficient_privilege then cle := 'dvf_date_max'; val := 'refus'; return next; end;
  begin select date_max into d from public.dvf_market_kpis_depcom_v1('75', '75056', 12, null, null); cle := 'dvf_market_kpis'; val := coalesce(d::text, 'null'); return next;
  exception when insufficient_privilege then cle := 'dvf_market_kpis'; val := 'refus'; return next; end;
  begin select date_max into d from public.dvf_market_trend_depcom_v1('75', '75056', 12, null, null); cle := 'dvf_market_trend_depcom'; val := coalesce(d::text, 'null'); return next;
  exception when insufficient_privilege then cle := 'dvf_market_trend_depcom'; val := 'refus'; return next; end;
  begin select date_max into d from public.dvf_market_trend_commune_v1('75056', 12, null, null); cle := 'dvf_market_trend_commune'; val := coalesce(d::text, 'null'); return next;
  exception when insufficient_privilege then cle := 'dvf_market_trend_commune'; val := 'refus'; return next; end;
  begin d := public.get_dvf_estimate_v3('75056'); cle := 'get_dvf_estimate_v3'; val := d::text; return next;
  exception when insufficient_privilege then cle := 'get_dvf_estimate_v3'; val := 'refus'; return next; end;
  -- lectures crédits / coûts
  begin select count(*) into n from public.credit_accounts; cle := 'credit_accounts lire'; val := n::text; return next;
  exception when insufficient_privilege then cle := 'credit_accounts lire'; val := 'refus'; return next; end;
  begin select count(*) into n from public.credit_transactions; cle := 'credit_transactions lire'; val := n::text; return next;
  exception when insufficient_privilege then cle := 'credit_transactions lire'; val := 'refus'; return next; end;
  begin select count(*) into n from public.usage_couts; cle := 'usage_couts lire'; val := n::text; return next;
  exception when insufficient_privilege then cle := 'usage_couts lire'; val := 'refus'; return next; end;
end $$;
grant execute on function public.essai_sonde_sa2() to anon, authenticated, service_role;
