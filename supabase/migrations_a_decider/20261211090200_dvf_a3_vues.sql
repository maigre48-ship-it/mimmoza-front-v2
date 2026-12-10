-- =============================================================================
-- DVF-IMPORT-A / M3 — Les vues dvf et dvf_all lisent aussi le 2e semestre 2025 et le 1er semestre 2026 ;
--                     rafraîchissement de dvf_marche_historique_cp_type (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), APRÈS M2 et
-- APRÈS l'import du 1er semestre 2026, puis vérifier avec 20261211090200_dvf_a3_vues.verification.sql.
-- Retour arrière : 20261211090200_dvf_a3_vues.rollback.sql (définitions EXACTES du 10/12/2026).
-- Plan : docs/mon-petit-promoteur/PLAN-DVF-IMPORT-A.md (étape 7).
--
-- AVANT (pg_get_viewdef, 10/12/2026) :
--   · dvf      (security_invoker) = 15 colonnes de dvf_2025_s1_typed UNION ALL dvf_2025_s2_typed, + prix_m2 ;
--   · dvf_all  (security_invoker) = les 43 colonnes texte de dvf_2025_s1 SEULE ;
--   · dvf_marche_historique_cp_type (vue matérialisée) lit dvf_all : 14 738 lignes, uniquement l'année 2025 (S1).
-- APRÈS :
--   · dvf      = dvf_2025_s1_typed UNION ALL dvf_2025_s2_typed UNION ALL dvf_2026_s1_typed (mêmes 16 colonnes, même
--                ordre, mêmes types, security_invoker) ;
--   · dvf_all  = dvf_2025_s1 UNION ALL dvf_2025_s2 UNION ALL dvf_2026_s1 (mêmes 43 colonnes texte) ;
--   · dvf_marche_historique_cp_type rafraîchie (2025 complète + 2026 S1).
-- CREATE OR REPLACE VIEW garde les droits, le propriétaire et les objets dépendants (la vue matérialisée).
-- Durée : le rafraîchissement relit ≈ 7 millions de lignes (mesure du 10/12/2026 : 12 s pour 2,4 millions) →
-- compter 30 s à 2 min ; pendant ce temps get_marche_historique_for_cp_type attend (verrou de la vue matérialisée).
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '15min';
set local search_path = "$user", public, extensions;

-- 1. État attendu AVANT
do $$
declare
  deps text;
begin
  if to_regclass('public.dvf_2026_s1_typed') is null or to_regclass('public.dvf_2026_s1') is null then
    raise exception 'M3 : appliquer d''abord M2 (dvf_2026_s1 / dvf_2026_s1_typed absentes)';
  end if;
  select string_agg(distinct s.relname, ',' order by s.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
  where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass and s.oid <> 'public.dvf'::regclass;
  if deps is distinct from 'dvf_2025_s1_typed,dvf_2025_s2_typed' then
    raise exception 'M3 : la vue dvf ne lit plus exactement dvf_2025_s1_typed + dvf_2025_s2_typed (lu : %) : relire avant d''appliquer', deps;
  end if;
  select string_agg(distinct s.relname, ',' order by s.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
  where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf_all'::regclass and s.oid <> 'public.dvf_all'::regclass;
  if deps is distinct from 'dvf_2025_s1' then
    raise exception 'M3 : la vue dvf_all ne lit plus exactement dvf_2025_s1 (lu : %) : relire avant d''appliquer', deps;
  end if;
  if (select count(*) from public.dvf_2025_s2) = 0 or (select count(*) from public.dvf_2026_s1) = 0 then
    raise notice 'M3 : attention, dvf_2025_s2 ou dvf_2026_s1 est vide (import non fait ?) — la migration reste valable';
  end if;
end $$;

-- 2. Vue dvf : 3 semestres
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
           FROM dvf_2025_s2_typed
        UNION ALL
         SELECT dvf_2026_s1_typed.identifiant_document,
            dvf_2026_s1_typed.reference_document,
            dvf_2026_s1_typed.date_mutation,
            dvf_2026_s1_typed.nature_mutation,
            dvf_2026_s1_typed.valeur_fonciere,
            dvf_2026_s1_typed.code_departement,
            dvf_2026_s1_typed.code_commune,
            dvf_2026_s1_typed.commune,
            dvf_2026_s1_typed.code_postal,
            dvf_2026_s1_typed.type_local,
            dvf_2026_s1_typed.surface_reelle_bati,
            dvf_2026_s1_typed.surface_terrain,
            dvf_2026_s1_typed.nombre_pieces_principales,
            dvf_2026_s1_typed.nature_culture,
            dvf_2026_s1_typed.nature_culture_speciale
           FROM dvf_2026_s1_typed) u;

-- 3. Vue dvf_all : 3 tables texte (mêmes 43 colonnes, même ordre)
create or replace view public.dvf_all with (security_invoker = on) as
 SELECT identifiant_document, reference_document, articles_cgi_1, articles_cgi_2, articles_cgi_3, articles_cgi_4,
    articles_cgi_5, no_disposition, date_mutation, nature_mutation, valeur_fonciere, no_voie, btq, type_voie, code_voie,
    voie, code_postal, commune, code_departement, code_commune, prefixe_section, section, no_plan, no_volume, lot1,
    surface_carrez_lot1, lot2, surface_carrez_lot2, lot3, surface_carrez_lot3, lot4, surface_carrez_lot4, lot5,
    surface_carrez_lot5, nombre_lots, code_type_local, type_local, identifiant_local, surface_reelle_bati,
    nombre_pieces_principales, nature_culture, nature_culture_speciale, surface_terrain
   FROM dvf_2025_s1
UNION ALL
 SELECT identifiant_document, reference_document, articles_cgi_1, articles_cgi_2, articles_cgi_3, articles_cgi_4,
    articles_cgi_5, no_disposition, date_mutation, nature_mutation, valeur_fonciere, no_voie, btq, type_voie, code_voie,
    voie, code_postal, commune, code_departement, code_commune, prefixe_section, section, no_plan, no_volume, lot1,
    surface_carrez_lot1, lot2, surface_carrez_lot2, lot3, surface_carrez_lot3, lot4, surface_carrez_lot4, lot5,
    surface_carrez_lot5, nombre_lots, code_type_local, type_local, identifiant_local, surface_reelle_bati,
    nombre_pieces_principales, nature_culture, nature_culture_speciale, surface_terrain
   FROM dvf_2025_s2
UNION ALL
 SELECT identifiant_document, reference_document, articles_cgi_1, articles_cgi_2, articles_cgi_3, articles_cgi_4,
    articles_cgi_5, no_disposition, date_mutation, nature_mutation, valeur_fonciere, no_voie, btq, type_voie, code_voie,
    voie, code_postal, commune, code_departement, code_commune, prefixe_section, section, no_plan, no_volume, lot1,
    surface_carrez_lot1, lot2, surface_carrez_lot2, lot3, surface_carrez_lot3, lot4, surface_carrez_lot4, lot5,
    surface_carrez_lot5, nombre_lots, code_type_local, type_local, identifiant_local, surface_reelle_bati,
    nombre_pieces_principales, nature_culture, nature_culture_speciale, surface_terrain
   FROM dvf_2026_s1;

-- 4. Vue matérialisée (non concurrente : elle n'a pas d'index unique)
refresh materialized view public.dvf_marche_historique_cp_type;

-- 5. État attendu APRÈS
do $$
declare
  deps text;
  cols text;
begin
  select string_agg(attname || ':' || format_type(atttypid, atttypmod), ', ' order by attnum) into cols
  from pg_attribute where attrelid = 'public.dvf'::regclass and attnum > 0 and not attisdropped;
  if cols <> 'identifiant_document:text, reference_document:text, date_mutation:date, nature_mutation:text, valeur_fonciere:numeric, code_departement:text, code_commune:text, commune:text, code_postal:text, type_local:text, surface_reelle_bati:numeric, surface_terrain:numeric, nombre_pieces_principales:integer, nature_culture:text, nature_culture_speciale:text, prix_m2:numeric' then
    raise exception 'M3 : colonnes de dvf modifiées : %', cols;
  end if;
  select string_agg(attname || ':' || format_type(atttypid, atttypmod), ', ' order by attnum) into cols
  from pg_attribute where attrelid = 'public.dvf_all'::regclass and attnum > 0 and not attisdropped;
  if cols <> (select string_agg(attname || ':' || format_type(atttypid, atttypmod), ', ' order by attnum)
                from pg_attribute where attrelid = 'public.dvf_2025_s1'::regclass and attnum > 0 and not attisdropped) then
    raise exception 'M3 : colonnes de dvf_all modifiées : %', cols;
  end if;
  select string_agg(distinct s.relname, ',' order by s.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
  where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass and s.oid <> 'public.dvf'::regclass;
  if deps is distinct from 'dvf_2025_s1_typed,dvf_2025_s2_typed,dvf_2026_s1_typed' then
    raise exception 'M3 : dvf lit % au lieu des 3 vues typées', deps;
  end if;
  select string_agg(distinct s.relname, ',' order by s.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class s on s.oid = d.refobjid
  where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf_all'::regclass and s.oid <> 'public.dvf_all'::regclass;
  if deps is distinct from 'dvf_2025_s1,dvf_2025_s2,dvf_2026_s1' then
    raise exception 'M3 : dvf_all lit % au lieu des 3 tables', deps;
  end if;
  if exists (select 1 from pg_class where oid in ('public.dvf'::regclass, 'public.dvf_all'::regclass)
             and not coalesce('security_invoker=on' = any (reloptions), false)) then
    raise exception 'M3 : security_invoker perdu sur dvf ou dvf_all';
  end if;
  if not (select relispopulated from pg_class where oid = 'public.dvf_marche_historique_cp_type'::regclass)
     or not exists (select 1 from public.dvf_marche_historique_cp_type where annee = 2025) then
    raise exception 'M3 : dvf_marche_historique_cp_type vide après rafraîchissement';
  end if;
  if exists (select 1 from public.dvf_2026_s1) and not exists (select 1 from public.dvf_marche_historique_cp_type where annee = 2026) then
    raise exception 'M3 : dvf_2026_s1 non vide mais aucune ligne 2026 dans dvf_marche_historique_cp_type';
  end if;
  raise notice 'M3 OK : dvf et dvf_all sur 3 semestres ; dvf_marche_historique_cp_type = % lignes',
    (select count(*) from public.dvf_marche_historique_cp_type);
end $$;

commit;
