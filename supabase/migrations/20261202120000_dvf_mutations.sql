-- =============================================================================
-- DVF-IMPORT-1 — dépôt national des mutations DVF (geo-dvf, Etalab, Licence Ouverte 2.0), 5 millésimes.
-- Décision d'Albé du 02/12/2026 10:23 (coût visé : 1 à 2 $ / mois de disque).
-- NE PAS APPLIQUER sans avoir lu docs/mon-petit-promoteur/DVF-IMPORT-1-journal.md (§ 3 taille et coût).
--
-- Crée (rien n'est modifié ni supprimé dans l'existant ; dvf_2025_s1, dvf_prix_m2, dvf_geo… restent intacts) :
--   1. public.dvf_mutations      table partitionnée par millésime (année du fichier geo-dvf), une ligne par ligne
--                                de fichier, clé déterministe `cle` (uuid = SHA-256 de la ligne brute + rang) ;
--   2. public.dvf_imports        suivi des imports (millésime, département, lignes, empreinte, dates, statut) ;
--   3. RPC de lecture            dvf_mutations_rayon (rayon + période, ignore les limites de commune),
--                                dvf_couverture (ce qui est chargé) — authenticated et service_role ;
--   4. RPC d'import              dvf_cles_lot, dvf_supprimer_cles, dvf_comptages — service_role SEULEMENT.
-- Sécurité : RLS activée partout ; lecture authenticated + service_role ; écriture service_role seulement ;
-- toutes les fonctions en SECURITY INVOKER (la RLS de l'appelant s'applique) et search_path fixé ;
-- EXECUTE retiré à PUBLIC et à anon (le droit par défaut de PostgreSQL passe par PUBLIC).
-- Idempotente (IF NOT EXISTS / CREATE OR REPLACE). Retour arrière :
--   supabase/migrations_rollback/20261202120000_dvf_mutations_rollback.sql
-- =============================================================================

-- PostGIS est déjà installé dans le schéma public (3.3.7, lu le 02/12/2026) : on ne le recrée pas.

-- ── 1. Table des mutations ─────────────────────────────────────────────────────
create table if not exists public.dvf_mutations (
  cle                       uuid             not null,
  millesime                 smallint         not null,
  code_departement          text             not null,
  id_mutation               text             not null,
  date_mutation             date             not null,
  nature_mutation           text,
  valeur_fonciere           numeric(15,2),
  nombre_lots               integer,
  code_commune              text             not null,
  nom_commune               text,
  code_postal               text,
  adresse                   text,
  id_parcelle               text,
  type_local                text,
  surface_reelle_bati       integer,
  nombre_pieces_principales smallint,
  lot1_surface_carrez       numeric(9,2),
  lot2_surface_carrez       numeric(9,2),
  lot3_surface_carrez       numeric(9,2),
  lot4_surface_carrez       numeric(9,2),
  lot5_surface_carrez       numeric(9,2),
  surface_terrain           integer,
  longitude                 double precision,
  latitude                  double precision,
  -- Point géographique calculé par la base (l'importeur n'envoie que longitude / latitude).
  geog                      public.geography(Point, 4326) generated always as (
    case when longitude is not null and latitude is not null
         then public.geography(public.st_setsrid(public.st_makepoint(longitude, latitude), 4326)) end
  ) stored,
  constraint dvf_mutations_pk primary key (code_departement, millesime, cle),
  constraint dvf_mutations_millesime_ck check (millesime between 2010 and 2100),
  constraint dvf_mutations_position_ck check ((longitude is null) = (latitude is null))
) partition by range (millesime);

comment on table public.dvf_mutations is
  'DVF-IMPORT-1 : mutations geo-dvf (Etalab, Licence Ouverte 2.0), une ligne par ligne de fichier. Alimentée par '
  'scripts/dvf/importer-dvf.mjs (service_role). Lecture : RPC dvf_mutations_rayon.';
comment on column public.dvf_mutations.cle is
  'uuid déterministe = SHA-256(ligne brute) (n-ième occurrence identique : SHA-256(empreinte#n)). Rend l''import idempotent.';
comment on column public.dvf_mutations.millesime is 'Année du fichier geo-dvf (= année de date_mutation). Clé de partition.';

-- Partitions annuelles 2019 → 2030 (+ défaut). Une partition vide coûte quelques dizaines de Ko.
do $$
declare a int;
begin
  for a in 2019..2030 loop
    execute format(
      'create table if not exists public.dvf_mutations_%s partition of public.dvf_mutations for values from (%s) to (%s)',
      a, a, a + 1);
  end loop;
  execute 'create table if not exists public.dvf_mutations_autres partition of public.dvf_mutations default';
end $$;

-- Index (créés sur la table mère : propagés à chaque partition, présente et future).
create index if not exists dvf_mutations_commune_date_idx on public.dvf_mutations (code_commune, date_mutation);
create index if not exists dvf_mutations_id_mutation_idx  on public.dvf_mutations (id_mutation);
create index if not exists dvf_mutations_geog_gix         on public.dvf_mutations using gist (geog);

-- ── 2. Suivi des imports ───────────────────────────────────────────────────────
create table if not exists public.dvf_imports (
  id                  bigint generated always as identity primary key,
  millesime           smallint    not null,
  code_departement    text        not null,
  statut              text        not null check (statut in ('en_cours', 'termine', 'absent', 'echec')),
  publication         text,                 -- Last-Modified du fichier (repère de la publication semestrielle)
  url                 text,
  http_etag           text,
  http_last_modified  text,
  octets              bigint,
  empreinte_sha256    text,                 -- SHA-256 des octets compressés téléchargés
  nb_lignes_fichier   integer,
  nb_lignes_retenues  integer,
  nb_rejets           integer,
  nb_sans_position    integer,
  nb_inserees         integer,
  nb_supprimees       integer,
  nb_en_base          integer,
  debut               timestamptz not null default now(),
  fin                 timestamptz,
  erreur              text,
  machine             text
);
create index if not exists dvf_imports_lot_idx on public.dvf_imports (millesime, code_departement, fin desc);
comment on table public.dvf_imports is 'DVF-IMPORT-1 : journal des imports geo-dvf (un enregistrement par fichier traité).';

-- ── 3. Droits et RLS ───────────────────────────────────────────────────────────
-- Supabase accorde par défaut ALL à anon et authenticated sur toute nouvelle table de public : on le retire.
revoke all on table public.dvf_mutations from public, anon, authenticated;
revoke all on table public.dvf_imports   from public, anon, authenticated;
grant select on table public.dvf_mutations to authenticated;
grant select on table public.dvf_imports   to authenticated;
grant select, insert, update, delete on table public.dvf_mutations to service_role;
grant select, insert, update, delete on table public.dvf_imports   to service_role;

alter table public.dvf_mutations enable row level security;
alter table public.dvf_imports   enable row level security;

-- Partitions : jamais lues directement par l'API. RLS activée SANS politique (= tout refusé) et droits retirés,
-- pour qu'aucune partition ne soit un contournement de la table mère.
do $$
declare p record;
begin
  for p in select c.oid::regclass as t from pg_inherits i join pg_class c on c.oid = i.inhrelid
           where i.inhparent = 'public.dvf_mutations'::regclass loop
    execute format('alter table %s enable row level security', p.t);
    execute format('revoke all on table %s from public, anon, authenticated', p.t);
    execute format('grant select, insert, update, delete on table %s to service_role', p.t);
  end loop;
end $$;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_mutations' and policyname = 'dvf_mutations_lecture') then
    create policy dvf_mutations_lecture on public.dvf_mutations for select to authenticated, service_role using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_mutations' and policyname = 'dvf_mutations_ecriture_service') then
    create policy dvf_mutations_ecriture_service on public.dvf_mutations for all to service_role using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_imports' and policyname = 'dvf_imports_lecture') then
    create policy dvf_imports_lecture on public.dvf_imports for select to authenticated, service_role using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_imports' and policyname = 'dvf_imports_ecriture_service') then
    create policy dvf_imports_ecriture_service on public.dvf_imports for all to service_role using (true) with check (true);
  end if;
end $$;

-- ── 4. RPC de lecture : mutations dans un rayon et une période ─────────────────
-- Ignore les limites de commune (le cercle peut chevaucher plusieurs communes, voire départements).
-- Garde-fous : rayon borné à [10 m ; 10 km], période bornée à 12 ans (défaut : 24 derniers mois), au plus
-- 5 000 lignes, coordonnées hors bornes → aucune ligne. `p_natures` NULL = toutes natures (défaut : Vente seule).
create or replace function public.dvf_mutations_rayon(
  p_lat          double precision,
  p_lon          double precision,
  p_rayon_m      integer default 1000,
  p_date_min     date    default null,
  p_date_max     date    default null,
  p_types_local  text[]  default null,
  p_natures      text[]  default array['Vente'],
  p_limite       integer default 500
)
returns table (
  id_mutation text, date_mutation date, nature_mutation text, valeur_fonciere numeric, nombre_lots integer,
  code_commune text, nom_commune text, code_postal text, adresse text, id_parcelle text, type_local text,
  surface_reelle_bati integer, nombre_pieces_principales smallint,
  lot1_surface_carrez numeric, lot2_surface_carrez numeric, lot3_surface_carrez numeric,
  lot4_surface_carrez numeric, lot5_surface_carrez numeric, surface_terrain integer,
  longitude double precision, latitude double precision, distance_m double precision
)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  with b as (
    select public.geography(public.st_setsrid(public.st_makepoint(p_lon, p_lat), 4326)) as centre,
           least(greatest(coalesce(p_rayon_m, 1000), 10), 10000)::double precision        as rayon,
           coalesce(p_date_max, current_date)                                            as dmax,
           least(greatest(coalesce(p_limite, 500), 1), 5000)                             as lim
    where p_lat between -90 and 90 and p_lon between -180 and 180
  ), p as (
    select b.*, greatest(coalesce(p_date_min, (b.dmax - interval '24 months')::date),
                         (b.dmax - interval '12 years')::date) as dmin
    from b
  )
  select m.id_mutation, m.date_mutation, m.nature_mutation, m.valeur_fonciere, m.nombre_lots,
         m.code_commune, m.nom_commune, m.code_postal, m.adresse, m.id_parcelle, m.type_local,
         m.surface_reelle_bati, m.nombre_pieces_principales,
         m.lot1_surface_carrez, m.lot2_surface_carrez, m.lot3_surface_carrez, m.lot4_surface_carrez,
         m.lot5_surface_carrez, m.surface_terrain, m.longitude, m.latitude,
         public.st_distance(m.geog, p.centre)::double precision as distance_m
  from p
  join public.dvf_mutations m
    on m.millesime between extract(year from p.dmin)::int and extract(year from p.dmax)::int
   and m.date_mutation between p.dmin and p.dmax
   and public.st_dwithin(m.geog, p.centre, p.rayon)
  where (p_types_local is null or m.type_local = any (p_types_local))
    and (p_natures is null or m.nature_mutation = any (p_natures))
  order by distance_m asc, m.date_mutation desc, m.id_mutation
  limit (select lim from p)
$$;
comment on function public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer) is
  'DVF-IMPORT-1 : mutations geo-dvf dans un rayon (10 m-10 km) et une période (≤ 12 ans), toutes communes confondues, triées par distance.';

-- Couverture : ce qui est chargé (dernier import terminé ou « absent » par département et millésime).
create or replace function public.dvf_couverture(
  p_departements   text[]  default null,
  p_millesime_min  integer default null,
  p_millesime_max  integer default null
)
returns table (code_departement text, millesime smallint, statut text, nb_lignes integer, publication text, fin timestamptz)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select distinct on (i.code_departement, i.millesime)
         i.code_departement, i.millesime, i.statut, i.nb_en_base, i.publication, i.fin
  from public.dvf_imports i
  where i.statut in ('termine', 'absent')
    and (p_departements is null or i.code_departement = any (p_departements))
    and (p_millesime_min is null or i.millesime >= p_millesime_min)
    and (p_millesime_max is null or i.millesime <= p_millesime_max)
  order by i.code_departement, i.millesime, i.fin desc nulls last
$$;

-- ── 5. RPC d'import (service_role seulement) ───────────────────────────────────
-- Clés déjà en base d'un (département, millésime), par pages ordonnées (parcours de la clé primaire).
create or replace function public.dvf_cles_lot(
  p_departement text, p_millesime integer, p_apres uuid default null, p_limite integer default 100000
)
returns uuid[]
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select coalesce(array_agg(k.cle order by k.cle), '{}'::uuid[])
  from (
    select m.cle from public.dvf_mutations m
    where m.code_departement = p_departement and m.millesime = p_millesime
      and (p_apres is null or m.cle > p_apres)
    order by m.cle
    limit least(greatest(coalesce(p_limite, 100000), 1), 200000)
  ) k
$$;

-- Supprime les clés devenues absentes du fichier publié (au plus 10 000 par appel).
create or replace function public.dvf_supprimer_cles(p_departement text, p_millesime integer, p_cles uuid[])
returns integer
language plpgsql
volatile
security invoker
set search_path = pg_catalog, public
as $$
declare n integer;
begin
  if coalesce(cardinality(p_cles), 0) > 10000 then
    raise exception 'dvf_supprimer_cles : au plus 10 000 clés par appel (reçu %)', cardinality(p_cles);
  end if;
  delete from public.dvf_mutations m
  where m.code_departement = p_departement and m.millesime = p_millesime and m.cle = any (p_cles);
  get diagnostics n = row_count;
  return n;
end
$$;

-- Comptage par millésime pour un département (parcours d'index de la clé primaire).
create or replace function public.dvf_comptages(p_departement text)
returns table (millesime smallint, nb_lignes bigint)
language sql
stable
security invoker
set search_path = pg_catalog, public
as $$
  select m.millesime, count(*) from public.dvf_mutations m
  where m.code_departement = p_departement group by m.millesime order by m.millesime
$$;

-- ── 6. Droits d'exécution ──────────────────────────────────────────────────────
revoke all on function public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer) from public, anon;
revoke all on function public.dvf_couverture(text[], integer, integer) from public, anon;
revoke all on function public.dvf_cles_lot(text, integer, uuid, integer) from public, anon, authenticated;
revoke all on function public.dvf_supprimer_cles(text, integer, uuid[]) from public, anon, authenticated;
revoke all on function public.dvf_comptages(text) from public, anon, authenticated;
grant execute on function public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer) to authenticated, service_role;
grant execute on function public.dvf_couverture(text[], integer, integer) to authenticated, service_role;
grant execute on function public.dvf_cles_lot(text, integer, uuid, integer) to service_role;
grant execute on function public.dvf_supprimer_cles(text, integer, uuid[]) to service_role;
grant execute on function public.dvf_comptages(text) to service_role;
