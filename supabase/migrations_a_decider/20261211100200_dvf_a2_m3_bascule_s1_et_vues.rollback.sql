-- =============================================================================
-- DVF-IMPORT-A2 / M3 — RETOUR ARRIÈRE de 20261211100200_dvf_a2_m3_bascule_s1_et_vues.sql (À DÉCIDER) : INVERSE EXACT.
--   · tables : dvf_2025_s1 (neuve) → dvf_2025_s1b ; dvf_2025_s1_ancienne → dvf_2025_s1 ; index et politiques reprennent
--     leurs noms d'avant la bascule (dvf_2025_s1_commune_idx… sur l'ancienne ; dvf_2025_s1b_code_commune_idx… sur la
--     neuve ; dvf_2025_s1_read_auth / dvf_2025_s1b_read_auth) ;
--   · vues : dvf_2025_s1_typed, dvf et dvf_all reprennent leur définition EXACTE du 10/12/2026 (texte de pg_get_viewdef
--     recopié tel quel ; md5 contrôlés : dvf_2025_s1_typed 5696eb5e895a9b388f9791f43a0c2f5f, dvf
--     9319753f1cb6ef5751f100cec587f7dd, dvf_all eb5582616d5de321eac12abe6f9fdd85) ; « dvf_2025_s1 » y désigne de nouveau
--     l'ancienne table (2 376 905 lignes) ;
--   · dvf_marche_historique_cp_type est rafraîchie dans une SECONDE transaction (de nouveau sur le seul 1er semestre
--     2025 ancien : 14 738 lignes le 10/12/2026).
-- AUCUNE donnée n'est supprimée : dvf_2025_s1b (neuve), dvf_2025_s2 et dvf_2026_s1 restent remplies ; on peut
-- ensuite rejouer M3 telle quelle. Retour de M2 puis de M1 : fichiers à part, dans cet ordre.
-- Impossible après M4 (ancienne table supprimée) : le contrôle ci-dessous l'arrête.
-- Remarque : dvf lira toujours dvf_2025_s2_typed, comme le 10/12/2026 (le 2e semestre 2025 importé y reste visible).
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
set local search_path = "$user", public, extensions;

do $$
declare
  deps text;
begin
  if to_regclass('public.dvf_2025_s1_ancienne') is null then
    raise exception 'retour M3 : dvf_2025_s1_ancienne absente (M3 non appliquée, ou M4 déjà appliquée : retour impossible)';
  end if;
  if to_regclass('public.dvf_2025_s1b') is not null then
    raise exception 'retour M3 : dvf_2025_s1b existe : état inattendu (M3 non appliquée ?)';
  end if;
  if not exists (
    select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
    where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass
      and d.refobjid = coalesce(to_regclass('public.dvf_2026_s1_typed')::oid, 0::oid)) then
    raise exception 'retour M3 : la vue dvf ne lit pas dvf_2026_s1_typed (M3 non appliquée ?)';
  end if;
  select string_agg(distinct v.relname, ', ') into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1_ancienne'::regclass;
  if deps is not null then
    raise exception 'retour M3 : des vues lisent dvf_2025_s1_ancienne (%) : état inattendu', deps;
  end if;
  if (select count(*) from public.dvf_2025_s1_ancienne) <> 2376905 then
    raise exception 'retour M3 : dvf_2025_s1_ancienne ne contient plus 2 376 905 lignes : état inattendu, ne rien faire sans relire';
  end if;
end $$;

-- Tables, index, politiques : noms d'avant la bascule (libérer le nom avant de le donner)
alter policy dvf_2025_s1_read_auth on public.dvf_2025_s1 rename to dvf_2025_s1b_read_auth;
alter policy dvf_2025_s1_ancienne_read_auth on public.dvf_2025_s1_ancienne rename to dvf_2025_s1_read_auth;
alter index public.dvf_2025_s1_commune_idx    rename to dvf_2025_s1b_code_commune_idx;
alter index public.dvf_2025_s1_cp_idx         rename to dvf_2025_s1b_code_postal_idx;
alter index public.dvf_2025_s1_dep_idx        rename to dvf_2025_s1b_code_departement_idx;
alter index public.dvf_2025_s1_type_local_idx rename to dvf_2025_s1b_type_local_idx;
alter index public.dvf_2025_s1_ancienne_commune_idx    rename to dvf_2025_s1_commune_idx;
alter index public.dvf_2025_s1_ancienne_cp_idx         rename to dvf_2025_s1_cp_idx;
alter index public.dvf_2025_s1_ancienne_dep_idx        rename to dvf_2025_s1_dep_idx;
alter index public.dvf_2025_s1_ancienne_type_local_idx rename to dvf_2025_s1_type_local_idx;
alter table public.dvf_2025_s1 rename to dvf_2025_s1b;
alter table public.dvf_2025_s1_ancienne rename to dvf_2025_s1;

-- dvf_2025_s1_typed : définition du 10/12/2026 (même texte) ; « FROM dvf_2025_s1 » désigne de nouveau l'ancienne table
create or replace view public.dvf_2025_s1_typed with (security_invoker = on) as
 SELECT identifiant_document,
    reference_document,
        CASE
            WHEN date_mutation IS NULL OR btrim(date_mutation) = ''::text THEN NULL::date
            WHEN btrim(date_mutation) ~ '^\d{2}/\d{2}/\d{4}$'::text THEN to_date(btrim(date_mutation), 'DD/MM/YYYY'::text)
            WHEN btrim(date_mutation) ~ '^\d{4}-\d{2}-\d{2}$'::text THEN to_date(btrim(date_mutation), 'YYYY-MM-DD'::text)
            ELSE NULL::date
        END AS date_mutation,
    nature_mutation,
    replace(valeur_fonciere, ','::text, '.'::text)::numeric AS valeur_fonciere,
    code_departement,
    code_commune,
    commune,
    code_postal,
    type_local,
    NULLIF(replace(surface_reelle_bati, ','::text, '.'::text), ''::text)::numeric AS surface_reelle_bati,
    NULLIF(replace(surface_terrain, ','::text, '.'::text), ''::text)::numeric AS surface_terrain,
    NULLIF(nombre_pieces_principales, ''::text)::integer AS nombre_pieces_principales,
    nature_culture,
    nature_culture_speciale
   FROM dvf_2025_s1;

-- dvf : définition du 10/12/2026
create or replace view public.dvf with (security_invoker = on) as
 SELECT identifiant_document,
    reference_document,
    date_mutation,
    nature_mutation,
    valeur_fonciere,
    code_departement,
    code_commune,
    commune,
    code_postal,
    type_local,
    surface_reelle_bati,
    surface_terrain,
    nombre_pieces_principales,
    nature_culture,
    nature_culture_speciale,
        CASE
            WHEN surface_reelle_bati > 0::numeric AND valeur_fonciere > 0::numeric THEN round(valeur_fonciere / surface_reelle_bati)
            ELSE NULL::numeric
        END AS prix_m2
   FROM ( SELECT dvf_2025_s1_typed.identifiant_document,
            dvf_2025_s1_typed.reference_document,
            dvf_2025_s1_typed.date_mutation,
            dvf_2025_s1_typed.nature_mutation,
            dvf_2025_s1_typed.valeur_fonciere,
            dvf_2025_s1_typed.code_departement,
            dvf_2025_s1_typed.code_commune,
            dvf_2025_s1_typed.commune,
            dvf_2025_s1_typed.code_postal,
            dvf_2025_s1_typed.type_local,
            dvf_2025_s1_typed.surface_reelle_bati,
            dvf_2025_s1_typed.surface_terrain,
            dvf_2025_s1_typed.nombre_pieces_principales,
            dvf_2025_s1_typed.nature_culture,
            dvf_2025_s1_typed.nature_culture_speciale
           FROM dvf_2025_s1_typed
        UNION ALL
         SELECT dvf_2025_s2_typed.identifiant_document,
            dvf_2025_s2_typed.reference_document,
            dvf_2025_s2_typed.date_mutation,
            dvf_2025_s2_typed.nature_mutation,
            dvf_2025_s2_typed.valeur_fonciere,
            dvf_2025_s2_typed.code_departement,
            dvf_2025_s2_typed.code_commune,
            dvf_2025_s2_typed.commune,
            dvf_2025_s2_typed.code_postal,
            dvf_2025_s2_typed.type_local,
            dvf_2025_s2_typed.surface_reelle_bati,
            dvf_2025_s2_typed.surface_terrain,
            dvf_2025_s2_typed.nombre_pieces_principales,
            dvf_2025_s2_typed.nature_culture,
            dvf_2025_s2_typed.nature_culture_speciale
           FROM dvf_2025_s2_typed) u;

-- dvf_all : définition du 10/12/2026
create or replace view public.dvf_all with (security_invoker = on) as
 SELECT identifiant_document,
    reference_document,
    articles_cgi_1,
    articles_cgi_2,
    articles_cgi_3,
    articles_cgi_4,
    articles_cgi_5,
    no_disposition,
    date_mutation,
    nature_mutation,
    valeur_fonciere,
    no_voie,
    btq,
    type_voie,
    code_voie,
    voie,
    code_postal,
    commune,
    code_departement,
    code_commune,
    prefixe_section,
    section,
    no_plan,
    no_volume,
    lot1,
    surface_carrez_lot1,
    lot2,
    surface_carrez_lot2,
    lot3,
    surface_carrez_lot3,
    lot4,
    surface_carrez_lot4,
    lot5,
    surface_carrez_lot5,
    nombre_lots,
    code_type_local,
    type_local,
    identifiant_local,
    surface_reelle_bati,
    nombre_pieces_principales,
    nature_culture,
    nature_culture_speciale,
    surface_terrain
   FROM dvf_2025_s1;

do $$
declare
  deps text;
begin
  if md5(pg_get_viewdef('public.dvf_2025_s1_typed'::regclass, true)) <> '5696eb5e895a9b388f9791f43a0c2f5f' then
    raise exception 'retour M3 : définition de dvf_2025_s1_typed différente de celle du 10/12/2026';
  end if;
  if md5(pg_get_viewdef('public.dvf'::regclass, true)) <> '9319753f1cb6ef5751f100cec587f7dd' then
    raise exception 'retour M3 : définition de dvf différente de celle du 10/12/2026';
  end if;
  if md5(pg_get_viewdef('public.dvf_all'::regclass, true)) <> 'eb5582616d5de321eac12abe6f9fdd85' then
    raise exception 'retour M3 : définition de dvf_all différente de celle du 10/12/2026';
  end if;
  select string_agg(distinct v.relname, ',' order by v.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1'::regclass and v.oid <> d.refobjid;
  if deps is distinct from 'dvf_2025_s1_typed,dvf_all' then
    raise exception 'retour M3 : lecteurs de dvf_2025_s1 = % (attendu dvf_2025_s1_typed,dvf_all)', deps;
  end if;
  if exists (select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
             where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1b'::regclass and r.ev_class <> 'public.dvf_2025_s1b'::regclass) then
    raise exception 'retour M3 : une vue lit encore dvf_2025_s1b';
  end if;
  if (select count(*) from public.dvf_2025_s1) <> 2376905 then
    raise exception 'retour M3 : dvf_2025_s1 n''est pas l''ancienne table (2 376 905 lignes)';
  end if;
  if (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1'::regclass)
     is distinct from 'dvf_2025_s1_commune_idx,dvf_2025_s1_cp_idx,dvf_2025_s1_dep_idx,dvf_2025_s1_type_local_idx'
     or (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1b'::regclass)
     is distinct from 'dvf_2025_s1b_code_commune_idx,dvf_2025_s1b_code_departement_idx,dvf_2025_s1b_code_postal_idx,dvf_2025_s1b_type_local_idx'
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1' and policyname = 'dvf_2025_s1_read_auth')
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1b' and policyname = 'dvf_2025_s1b_read_auth') then
    raise exception 'retour M3 : noms d''index ou de politiques non rétablis';
  end if;
  raise notice 'retour M3 OK (1/2) : état d''avant la bascule rétabli (dvf_2025_s1 = ancienne table, dvf_2025_s1b = neuve)';
end $$;

commit;

-- Seconde transaction (même raison que dans M3 : ne pas garder les verrous exclusifs pendant le rafraîchissement).
-- Si elle échoue, relancer seulement : refresh materialized view public.dvf_marche_historique_cp_type;
begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
set local search_path = "$user", public, extensions;

refresh materialized view public.dvf_marche_historique_cp_type;

do $$
begin
  if exists (select 1 from public.dvf_marche_historique_cp_type where annee <> 2025) then
    raise notice 'retour M3 : dvf_marche_historique_cp_type contient d''autres années que 2025 (lignes de 2025 S1 datées autrement ?)';
  end if;
  raise notice 'retour M3 OK (2/2) : vue matérialisée = % lignes', (select count(*) from public.dvf_marche_historique_cp_type);
end $$;

commit;
