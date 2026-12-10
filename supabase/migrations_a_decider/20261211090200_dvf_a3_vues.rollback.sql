-- =============================================================================
-- DVF-IMPORT-A / M3 — RETOUR ARRIÈRE de 20261211090200_dvf_a3_vues.sql (À DÉCIDER).
-- Rétablit les définitions EXACTES du 10/12/2026 des vues dvf et dvf_all (texte de pg_get_viewdef recopié tel quel ;
-- empreintes md5 contrôlées : dvf 9319753f1cb6ef5751f100cec587f7dd, dvf_all eb5582616d5de321eac12abe6f9fdd85),
-- puis rafraîchit dvf_marche_historique_cp_type (qui ne lit alors plus que le 1er semestre 2025).
-- Les tables dvf_2025_s2 et dvf_2026_s1 et leurs données ne sont PAS touchées (retour de M2 : fichier à part).
-- Remarque : dvf lira toujours dvf_2025_s2_typed, comme le 10/12/2026 (le 2e semestre 2025 importé y reste visible).
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '15min';
set local search_path = "$user", public, extensions;

do $$
begin
  if not exists (
    select 1 from pg_depend d join pg_rewrite r on r.oid = d.objid
    where d.refclassid = 'pg_class'::regclass and r.ev_class = 'public.dvf'::regclass
      and d.refobjid = coalesce(to_regclass('public.dvf_2026_s1_typed')::oid, 0::oid)) then
    raise exception 'retour M3 : la vue dvf ne lit pas dvf_2026_s1_typed (M3 non appliquée ?)';
  end if;
end $$;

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

refresh materialized view public.dvf_marche_historique_cp_type;

do $$
begin
  if md5(pg_get_viewdef('public.dvf'::regclass, true)) <> '9319753f1cb6ef5751f100cec587f7dd' then
    raise exception 'retour M3 : définition de dvf différente de celle du 10/12/2026';
  end if;
  if md5(pg_get_viewdef('public.dvf_all'::regclass, true)) <> 'eb5582616d5de321eac12abe6f9fdd85' then
    raise exception 'retour M3 : définition de dvf_all différente de celle du 10/12/2026';
  end if;
  if exists (select 1 from public.dvf_marche_historique_cp_type where annee <> 2025) then
    raise notice 'retour M3 : dvf_marche_historique_cp_type contient d''autres années que 2025 (lignes de 2025 S1 datées autrement ?)';
  end if;
  raise notice 'retour M3 OK : dvf et dvf_all identiques au 10/12/2026 ; vue matérialisée = % lignes',
    (select count(*) from public.dvf_marche_historique_cp_type);
end $$;

commit;
