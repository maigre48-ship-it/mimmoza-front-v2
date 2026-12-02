-- supabase/tests/dvf_mutations.test.sql
-- DVF-IMPORT-1 — tests SQL de la migration 20261202120000_dvf_mutations (droits, RLS, partitions, idempotence, RPC).
-- Base locale JETABLE uniquement. Deux façons de lancer :
--   A. PostgreSQL vierge SANS PostGIS (bouchon, géométrie sphérique, GiST remplacé par btree) :
--        createdb dvftest
--        psql -d dvftest -f supabase/tests/dvf_postgis_stub.sql
--        sed -e 's/public.geography(Point, 4326) generated/public.geography generated/' -e 's/using gist (geog)/(geog)/' \
--            supabase/migrations/20261202120000_dvf_mutations.sql | psql -d dvftest -v ON_ERROR_STOP=1 -f -
--        psql -d dvftest -v ON_ERROR_STOP=1 -f supabase/tests/dvf_mutations.test.sql
--   B. Base Supabase locale (`supabase start`, PostGIS réel) : appliquer la migration telle quelle, puis ce fichier.
-- Chaque bloc lève une exception au premier écart (ON_ERROR_STOP) ; la dernière ligne affiche « DVF SQL : OK ».
\set ON_ERROR_STOP 1
set client_min_messages = notice;
begin;

-- ── 1. Structure : partitions, RLS, droits ─────────────────────────────────────
do $$
declare n int;
begin
  select count(*) into n from pg_inherits where inhparent = 'public.dvf_mutations'::regclass;
  if n <> 13 then raise exception '1.1 partitions : % au lieu de 13 (2019-2030 + défaut)', n; end if;
  select count(*) into n from pg_class c join pg_inherits i on i.inhrelid = c.oid
   where i.inhparent = 'public.dvf_mutations'::regclass and not c.relrowsecurity;
  if n <> 0 then raise exception '1.2 % partition(s) sans RLS', n; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.dvf_mutations'::regclass) then raise exception '1.3 RLS mère'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.dvf_imports'::regclass) then raise exception '1.4 RLS suivi'; end if;
  if has_table_privilege('anon', 'public.dvf_mutations', 'select') then raise exception '1.5 anon lit dvf_mutations'; end if;
  if has_table_privilege('anon', 'public.dvf_imports', 'select') then raise exception '1.6 anon lit dvf_imports'; end if;
  if not has_table_privilege('authenticated', 'public.dvf_mutations', 'select') then raise exception '1.7 authenticated ne lit pas'; end if;
  if has_table_privilege('authenticated', 'public.dvf_mutations', 'insert') or has_table_privilege('authenticated', 'public.dvf_mutations', 'delete')
     or has_table_privilege('authenticated', 'public.dvf_imports', 'update') then raise exception '1.8 authenticated écrit'; end if;
  if has_table_privilege('authenticated', 'public.dvf_mutations_2025', 'select') then raise exception '1.9 partition lisible en direct'; end if;
  if not has_table_privilege('service_role', 'public.dvf_mutations', 'insert') then raise exception '1.10 service_role n''écrit pas'; end if;
  if has_function_privilege('anon', 'public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer)', 'execute')
    then raise exception '1.11 anon exécute la RPC de rayon'; end if;
  if not has_function_privilege('authenticated', 'public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer)', 'execute')
    then raise exception '1.12 authenticated n''exécute pas la RPC de rayon'; end if;
  if has_function_privilege('authenticated', 'public.dvf_cles_lot(text, integer, uuid, integer)', 'execute')
     or has_function_privilege('authenticated', 'public.dvf_supprimer_cles(text, integer, uuid[])', 'execute')
     or has_function_privilege('authenticated', 'public.dvf_comptages(text)', 'execute')
    then raise exception '1.13 authenticated exécute une RPC d''import'; end if;
  select count(*) into n from pg_proc p where p.proname in ('dvf_mutations_rayon','dvf_couverture','dvf_cles_lot','dvf_supprimer_cles','dvf_comptages')
   and (p.prosecdef or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'));
  if n <> 0 then raise exception '1.14 % fonction(s) SECURITY DEFINER ou sans search_path', n; end if;
  raise notice '1 structure : OK';
end $$;

-- ── 2. Données d'essai (service_role), autour de Bayonne (43.4929 N, 1.4748 O) ─
set local role service_role;
insert into public.dvf_mutations (cle, millesime, code_departement, id_mutation, date_mutation, nature_mutation,
  valeur_fonciere, code_commune, nom_commune, type_local, surface_reelle_bati, longitude, latitude) values
 ('00000000-0000-0000-0000-00000000000a', 2025, '64', '2025-A', '2025-03-01', 'Vente', 300000, '64102', 'Bayonne', 'Appartement', 60, -1.4748, 43.4929),
 ('00000000-0000-0000-0000-00000000000b', 2024, '64', '2024-B', '2024-06-01', 'Vente', 450000, '64024', 'Anglet', 'Maison', 110, -1.4848, 43.4929),
 ('00000000-0000-0000-0000-00000000000c', 2025, '64', '2025-C', '2025-01-10', 'Vente', 200000, '64102', 'Bayonne', 'Appartement', 45, -1.4748, 43.5199),
 ('00000000-0000-0000-0000-00000000000d', 2023, '64', '2023-D', '2023-05-05', 'Vente', 900000, '64122', 'Biarritz', 'Maison', 150, -1.5560, 43.4832),
 ('00000000-0000-0000-0000-00000000000e', 2025, '64', '2025-E', '2025-02-02', 'Vente', 100000, '64102', 'Bayonne', 'Appartement', 30, -1.4748, 43.6279),
 ('00000000-0000-0000-0000-00000000000f', 2025, '64', '2025-F', '2025-02-01', 'Vente en l''état futur d''achèvement', 350000, '64102', 'Bayonne', 'Appartement', 62, -1.4749, 43.4930),
 ('00000000-0000-0000-0000-000000000010', 2025, '64', '2025-G', '2025-04-01', 'Vente', 50000, '64102', 'Bayonne', null, null, null, null),
 ('00000000-0000-0000-0000-000000000011', 2019, '64', '2019-H', '2019-07-01', 'Vente', 150000, '64102', 'Bayonne', 'Appartement', 50, -1.4748, 43.4929),
 ('00000000-0000-0000-0000-000000000012', 2025, '40', '2025-I', '2025-05-05', 'Vente', 250000, '40088', 'Labenne', 'Maison', 90, -1.4700, 43.4950),
 ('00000000-0000-0000-0000-000000000013', 2012, '64', '2012-J', '2012-06-01', 'Vente', 120000, '64102', 'Bayonne', 'Appartement', 50, -1.4748, 43.4929);
insert into public.dvf_imports (millesime, code_departement, statut, nb_en_base, fin) values
 (2025, '64', 'termine', 6, now()), (2024, '64', 'termine', 1, now()), (2025, '57', 'absent', 0, now()),
 (2025, '64', 'echec', 0, now() + interval '1 hour');

do $$
declare n int;
begin
  -- Rejeu (idempotence) : mêmes clés, ON CONFLICT DO NOTHING → aucune ligne de plus.
  insert into public.dvf_mutations (cle, millesime, code_departement, id_mutation, date_mutation, code_commune)
  values ('00000000-0000-0000-0000-00000000000a', 2025, '64', '2025-A', '2025-03-01', '64102')
  on conflict (code_departement, millesime, cle) do nothing;
  select count(*) into n from public.dvf_mutations;
  if n <> 10 then raise exception '2.1 rejeu : % lignes au lieu de 10', n; end if;
  -- Partitionnement : chaque ligne dans la partition de son millésime.
  select count(*) into n from public.dvf_mutations_2025;
  if n <> 6 then raise exception '2.2 partition 2025 : %', n; end if;
  -- Point calculé par la base, NULL sans coordonnées.
  select count(*) into n from public.dvf_mutations_autres;
  if n <> 1 then raise exception '2.2b partition par défaut (2012) : %', n; end if;
  select count(*) into n from public.dvf_mutations where geog is null;
  if n <> 1 then raise exception '2.3 geog nuls : %', n; end if;
  -- Contrainte : une seule des deux coordonnées → refus.
  begin
    insert into public.dvf_mutations (cle, millesime, code_departement, id_mutation, date_mutation, code_commune, longitude)
    values ('00000000-0000-0000-0000-0000000000ff', 2025, '64', 'x', '2025-01-01', '64102', -1.4);
    raise exception '2.4 coordonnée orpheline acceptée';
  exception when check_violation then null;
  end;
  raise notice '2 données, rejeu, partitions : OK';
end $$;

-- ── 3. RPC d'import (service_role) ────────────────────────────────────────────
do $$
declare k uuid[]; n int;
begin
  k := public.dvf_cles_lot('64', 2025);
  if cardinality(k) <> 5 then raise exception '3.1 clés 64/2025 : %', cardinality(k); end if;
  if k[1] > k[2] then raise exception '3.2 clés non ordonnées'; end if;
  k := public.dvf_cles_lot('64', 2025, null, 2);
  if cardinality(k) <> 2 then raise exception '3.3 page de 2 : %', cardinality(k); end if;
  k := public.dvf_cles_lot('64', 2025, k[2], 2);
  if cardinality(k) <> 2 or k[1] <> '00000000-0000-0000-0000-00000000000e' then raise exception '3.4 page suivante : %', k; end if;
  select sum(nb_lignes) into n from public.dvf_comptages('64');
  if n <> 9 then raise exception '3.5 comptages 64 : %', n; end if;
  begin
    perform public.dvf_supprimer_cles('64', 2025, array(select gen_random_uuid() from generate_series(1, 10001)));
    raise exception '3.6 plus de 10 000 clés acceptées';
  exception when raise_exception then
    if sqlerrm not like 'dvf_supprimer_cles : au plus%' then raise; end if;
  end;
  n := public.dvf_supprimer_cles('64', 2019, array['00000000-0000-0000-0000-000000000011'::uuid, '00000000-0000-0000-0000-00000000000a'::uuid]);
  if n <> 1 then raise exception '3.7 suppression ciblée (mauvais millésime ignoré) : %', n; end if;
  raise notice '3 RPC d''import : OK';
end $$;
reset role;

-- ── 4. RPC de lecture (authenticated) ─────────────────────────────────────────
set local role authenticated;
do $$
declare n int; ids text;
begin
  -- 1 km, 2024-2025 : A (centre), B (Anglet, 800 m : autre commune), Labenne (autre DÉPARTEMENT, ~500 m) ; F écarté (VEFA).
  select string_agg(id_mutation, ',' order by distance_m) into ids
    from public.dvf_mutations_rayon(43.4929, -1.4748, 1000, '2024-01-01', '2025-12-31');
  if ids <> '2025-A,2025-I,2024-B' then raise exception '4.1 rayon 1 km : %', ids; end if;
  -- Toutes natures : F apparaît.
  select count(*) into n from public.dvf_mutations_rayon(43.4929, -1.4748, 1000, '2024-01-01', '2025-12-31', null, null);
  if n <> 4 then raise exception '4.2 toutes natures : %', n; end if;
  -- Filtre de type.
  select string_agg(id_mutation, ',') into ids from public.dvf_mutations_rayon(43.4929, -1.4748, 1000, '2024-01-01', '2025-12-31', array['Maison']);
  if ids <> '2025-I,2024-B' then raise exception '4.3 type Maison : %', ids; end if;
  -- Période : 2025 seule.
  select count(*) into n from public.dvf_mutations_rayon(43.4929, -1.4748, 1000, '2025-01-01', '2025-12-31');
  if n <> 2 then raise exception '4.4 période 2025 : %', n; end if;
  -- 3,5 km : C (3 km) entre.
  select count(*) into n from public.dvf_mutations_rayon(43.4929, -1.4748, 3500, '2024-01-01', '2025-12-31');
  if n <> 4 then raise exception '4.5 rayon 3,5 km : %', n; end if;
  -- Rayon plafonné à 10 km : E (15 km) n'entre jamais ; D (6,6 km, 2023) entre avec la bonne période.
  select string_agg(id_mutation, ',' order by distance_m) into ids from public.dvf_mutations_rayon(43.4929, -1.4748, 100000, '2023-01-01', '2025-12-31');
  if ids <> '2025-A,2025-I,2024-B,2025-C,2023-D' then raise exception '4.6 plafond 10 km : %', ids; end if;
  -- Période plafonnée à 12 ans (H, 2019, a été supprimée en 3.7) : J (2012-06-01) sort si date_max = 2025-12-31
  -- (début ramené au 2013-12-31), entre si date_max = 2023-12-31 (début ramené au 2011-12-31).
  select string_agg(id_mutation, ',') into ids from public.dvf_mutations_rayon(43.4929, -1.4748, 10, '1990-01-01', '2025-12-31');
  if ids <> '2025-A' then raise exception '4.7 plafond 12 ans : %', ids; end if;
  select string_agg(id_mutation, ',') into ids from public.dvf_mutations_rayon(43.4929, -1.4748, 10, '1990-01-01', '2023-12-31');
  if ids <> '2012-J' then raise exception '4.7b plafond 12 ans : %', ids; end if;
  -- Limite.
  select count(*) into n from public.dvf_mutations_rayon(43.4929, -1.4748, 10000, '2023-01-01', '2025-12-31', null, null, 2);
  if n <> 2 then raise exception '4.8 limite : %', n; end if;
  -- Coordonnées invalides → aucune ligne, pas d'erreur.
  select count(*) into n from public.dvf_mutations_rayon(123, -1.4748);
  if n <> 0 then raise exception '4.9 latitude invalide : %', n; end if;
  select count(*) into n from public.dvf_mutations_rayon(null, null);
  if n <> 0 then raise exception '4.10 coordonnées nulles : %', n; end if;
  -- Distance : B à ~807 m.
  select round(distance_m) into n from public.dvf_mutations_rayon(43.4929, -1.4748, 1000, '2024-01-01', '2024-12-31');
  if n not between 790 and 820 then raise exception '4.11 distance B : %', n; end if;
  -- Couverture : dernier import TERMINÉ / ABSENT (l'échec plus récent est ignoré).
  select count(*) into n from public.dvf_couverture(array['64','57'], 2024, 2025);
  if n <> 3 then raise exception '4.12 couverture : %', n; end if;
  select nb_lignes into n from public.dvf_couverture(array['64'], 2025, 2025);
  if n <> 6 then raise exception '4.13 couverture 64/2025 : %', n; end if;
  -- Écriture refusée.
  begin
    insert into public.dvf_mutations (cle, millesime, code_departement, id_mutation, date_mutation, code_commune)
    values (gen_random_uuid(), 2025, '64', 'x', '2025-01-01', '64102');
    raise exception '4.14 authenticated a écrit';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.dvf_cles_lot('64', 2025);
    raise exception '4.15 authenticated a lu les clés';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.dvf_mutations_2025 limit 1;
    raise exception '4.16 partition lue en direct';
  exception when insufficient_privilege then null;
  end;
  raise notice '4 RPC de lecture : OK';
end $$;
reset role;

-- ── 5. anon : rien ────────────────────────────────────────────────────────────
set local role anon;
do $$ begin
  begin
    perform * from public.dvf_mutations_rayon(43.4929, -1.4748);
    raise exception '5.1 anon a exécuté la RPC';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.dvf_mutations limit 1;
    raise exception '5.2 anon a lu la table';
  exception when insufficient_privilege then null;
  end;
  raise notice '5 anon : OK';
end $$;
reset role;

rollback;
select 'DVF SQL : OK' as resultat;
