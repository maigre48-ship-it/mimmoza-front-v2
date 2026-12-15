-- [APPLIQUÉE EN PRODUCTION] avant le 12/12/2026 09:00 (DVF-IMPORT-A2 M3, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (DVF-IMPORT-A2). Jamais de db push.
-- =============================================================================
-- DVF-IMPORT-A2 / M3 — BASCULE du 1er semestre 2025 (dvf_2025_s1 → dvf_2025_s1_ancienne, dvf_2025_s1b → dvf_2025_s1)
--                      + vues dvf et dvf_all sur 3 semestres + rafraîchissement de dvf_marche_historique_cp_type (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), APRÈS M1, M2 et
-- les TROIS imports (dvf_2025_s1b, dvf_2025_s2, dvf_2026_s1) vérifiés, puis vérifier avec
-- 20261211100200_dvf_a2_m3_bascule_s1_et_vues.verification.sql. Retour arrière : ….rollback.sql (inverse exact).
-- Plan : docs/mon-petit-promoteur/PLAN-DVF-IMPORT-A.md (étape 6). Remplace l'ancienne M3 « 20261211090200_dvf_a3_vues »
-- du lot DVF-IMPORT-A (jamais appliquée) : les vues ne sont recréées qu'UNE fois, ici.
-- RIEN N'EST SUPPRIMÉ : l'ancienne table reste sous le nom dvf_2025_s1_ancienne (suppression = migration M4, à part).
--
-- MÉTHODE — renommage des tables + CREATE OR REPLACE des vues (et pas l'inverse) :
--   · une vue est liée à l'OID de sa table, pas à son nom : renommer dvf_2025_s1 ne redirige PAS dvf_2025_s1_typed ni
--     dvf_all (elles suivraient l'ancienne table sous son nouveau nom). On les REDÉFINIT donc (CREATE OR REPLACE, même
--     texte pour dvf_2025_s1_typed) après les renommages : le nom « dvf_2025_s1 » y est alors résolu vers la table neuve ;
--   · CREATE OR REPLACE garde l'OID, les droits, le propriétaire et les objets qui dépendent de la vue : dvf (qui lit
--     dvf_2025_s1_typed par OID) et la vue matérialisée (qui lit dvf_all par OID) suivent sans être recréées ;
--   · les FONCTIONS qui nomment dvf_2025_s1 / dvf_2025_s1_typed (toutes plpgsql ou sql NON « atomic », vérifié le
--     10/12/2026 : get_dvf_stats, get_dvf_stats_for_commune, get_dvf_stats_for_cp_type → dvf_2025_s1 ; get_dvf_comps_v1,
--     get_dvf_estimate_v1, get_dvf_estimate_v3, dvf_market_kpis_commune_v1, dvf_market_trend_commune_v1 →
--     dvf_2025_s1_typed) résolvent le nom à l'exécution (search_path figé public, …) : elles liront la table neuve sans
--     modification (les plans plpgsql en cache sont invalidés par le DDL). La fonction Edge promoteur-v1
--     (DVF_TABLE = "dvf_2025_s1_typed") aussi ;
--   · on garde ainsi le NOM dvf_2025_s1 (aucune fonction, aucun code front ni Edge à changer) et l'opération est
--     instantanée (aucune copie de données) ; une seule transaction : tout ou rien, les lecteurs attendent au plus
--     quelques secondes (verrous) puis voient directement les données neuves.
--   Écartée : « CREATE OR REPLACE VIEW dvf_2025_s1_typed … FROM dvf_2025_s1b » sans renommage — les 3 fonctions
--   get_dvf_stats* (qui lisent la TABLE par son nom) resteraient sur les anciennes données.
--
-- OBJETS DÉPENDANTS (pg_depend / pg_rewrite, lecture seule du 10/12/2026 — liste EXHAUSTIVE, contrôlée ci-dessous) :
--   dvf_2025_s1 ← dvf_2025_s1_typed (vue) ← dvf (vue) ;  dvf_2025_s1 ← dvf_all (vue) ← dvf_marche_historique_cp_type
--   (vue matérialisée) ; + 4 index, 1 politique, le type ligne et la table TOAST de dvf_2025_s1. AUCUNE fonction
--   « atomic », aucune contrainte, aucun déclencheur, aucune publication, aucune statistique étendue, aucun commentaire,
--   aucun droit de colonne. Les index et la politique suivent leur table : ils sont RENOMMÉS pour que la table neuve
--   porte les noms d'origine (dvf_2025_s1_commune_idx, _cp_idx, _dep_idx, _type_local_idx, dvf_2025_s1_read_auth) et la
--   sauvegarde des noms en « _ancienne ».
--   NON SUIVI : public.dvf_prix_m2 (table figée de 381 399 lignes, 01/01 → 30/06/2025, aucune fonction en base ne la
--   remplit ; lue par refresh_market_cp_features_monthly_fast) reste calculée sur l'ANCIEN semestre — à reconstruire dans
--   un lot à part si elle sert encore.
--
-- AVANT (10/12/2026 + M1 + M2 + imports) : dvf = s1_typed ∪ s2_typed (md5 9319753f…), dvf_all = dvf_2025_s1 seule
--   (md5 eb558261…), dvf_2025_s1_typed (md5 5696eb5e…) lit la table de 2 376 905 lignes ; dvf_2025_s1b = 1 720 824 lignes ;
--   dvf_2025_s2 = 2 072 289 lignes ; dvf_2026_s1 non vide.
-- APRÈS : dvf_2025_s1 = la table neuve (1 720 824 lignes) ; dvf_2025_s1_ancienne = l'ancienne (2 376 905 lignes, plus
--   aucun lecteur) ; dvf = 3 vues typées ; dvf_all = 3 tables ; vue matérialisée rafraîchie (2025 + 2026).
-- DEUX transactions dans ce fichier : (1) contrôles + ANALYZE + bascule + vues, tout ou rien, verrous exclusifs ≈ 1 s
-- seulement ; (2) rafraîchissement de la vue matérialisée (≈ 30 s à 2 min, sur ≈ 5,7 M lignes). Durée totale 1 à 4 min.
-- Si (1) échoue : rien n'est modifié. Si (2) échoue : la bascule est faite ; relancer le seul « refresh » (voir § 5).
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
set local search_path = "$user", public, extensions;

-- 1. État attendu AVANT
do $$
declare
  -- Comptes attendus : --essai du 10/12/2026 sur ValeursFoncieres-2025.txt (DGFiP, 12/10/2026). Si un AUTRE fichier a
  -- été importé, remplacer ces valeurs par celles de son --essai (champ « retenues ») après --verifier sans écart.
  c_s1b constant bigint := 1720824;
  c_s2  constant bigint := 2072289;
  n bigint;
  inventaire text;
begin
  if to_regclass('public.dvf_2025_s1_ancienne') is not null then
    raise exception 'M3 : dvf_2025_s1_ancienne existe déjà (bascule déjà faite ?)';
  end if;
  if to_regclass('public.dvf_2025_s1b') is null then
    raise exception 'M3 : dvf_2025_s1b absente : appliquer d''abord M1 puis importer le 1er semestre 2025';
  end if;
  if to_regclass('public.dvf_2026_s1') is null or to_regclass('public.dvf_2026_s1_typed') is null then
    raise exception 'M3 : appliquer d''abord M2 (dvf_2026_s1 / dvf_2026_s1_typed absentes)';
  end if;
  -- vues : textes du 10/12/2026 (le retour arrière les rétablit à l'identique)
  if md5(pg_get_viewdef('public.dvf'::regclass, true)) <> '9319753f1cb6ef5751f100cec587f7dd'
     or md5(pg_get_viewdef('public.dvf_all'::regclass, true)) <> 'eb5582616d5de321eac12abe6f9fdd85'
     or md5(pg_get_viewdef('public.dvf_2025_s1_typed'::regclass, true)) <> '5696eb5e895a9b388f9791f43a0c2f5f' then
    raise exception 'M3 : dvf, dvf_all ou dvf_2025_s1_typed n''ont plus leur définition du 10/12/2026 : relire avant d''appliquer';
  end if;
  -- inventaire EXHAUSTIF de ce qui dépend de dvf_2025_s1, dvf_2025_s1_typed et de leurs types ligne
  select string_agg(x, ', ' order by x collate "C") into inventaire from (
    select distinct
      case d.classid
        when 'pg_rewrite'::regclass then 'vue ' || (select ev_class::regclass::text from pg_rewrite where oid = d.objid)
        when 'pg_class'::regclass then 'relation ' || (select relkind::text from pg_class where oid = d.objid)
        when 'pg_type'::regclass then 'type'
        when 'pg_policy'::regclass then 'politique ' || (select polname::text from pg_policy where oid = d.objid)
        else d.classid::regclass::text || ' ' || d.objid::text
      end || ' → ' || case d.refclassid when 'pg_class'::regclass then d.refobjid::regclass::text else 'type ' || d.refobjid::regtype::text end as x
    from pg_depend d
    where (d.refclassid = 'pg_class'::regclass and d.refobjid in ('public.dvf_2025_s1'::regclass, 'public.dvf_2025_s1_typed'::regclass))
       or (d.refclassid = 'pg_type'::regclass and d.refobjid in (select reltype from pg_class where oid in ('public.dvf_2025_s1'::regclass, 'public.dvf_2025_s1_typed'::regclass)))
  ) z where x not like 'vue dvf_2025_s1_typed → dvf_2025_s1_typed';
  if inventaire is distinct from
     'politique dvf_2025_s1_read_auth → dvf_2025_s1, relation i → dvf_2025_s1, relation t → dvf_2025_s1, type → dvf_2025_s1, type → dvf_2025_s1_typed, type → type dvf_2025_s1, type → type dvf_2025_s1_typed, vue dvf → dvf_2025_s1_typed, vue dvf_2025_s1_typed → dvf_2025_s1, vue dvf_all → dvf_2025_s1' then
    raise exception 'M3 : les objets qui dépendent de dvf_2025_s1 ne sont plus ceux du 10/12/2026 (lu : %) : un lecteur resterait sur l''ancienne table — relire avant d''appliquer', inventaire;
  end if;
  if exists (select 1 from pg_depend where refclassid = 'pg_class'::regclass and refobjid = 'public.dvf_2025_s1b'::regclass
             and classid = 'pg_rewrite'::regclass) then
    raise exception 'M3 : un objet lit déjà dvf_2025_s1b : état inattendu';
  end if;
  if (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1'::regclass)
     is distinct from 'dvf_2025_s1_commune_idx,dvf_2025_s1_cp_idx,dvf_2025_s1_dep_idx,dvf_2025_s1_type_local_idx'
     or (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1b'::regclass)
     is distinct from 'dvf_2025_s1b_code_commune_idx,dvf_2025_s1b_code_departement_idx,dvf_2025_s1b_code_postal_idx,dvf_2025_s1b_type_local_idx' then
    raise exception 'M3 : noms d''index inattendus sur dvf_2025_s1 ou dvf_2025_s1b';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1b' and policyname = 'dvf_2025_s1b_read_auth')
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1' and policyname = 'dvf_2025_s1_read_auth') then
    raise exception 'M3 : politiques dvf_2025_s1_read_auth / dvf_2025_s1b_read_auth absentes (M1 non appliquée ?)';
  end if;
  -- données : la table neuve doit être COMPLÈTE avant de remplacer l'ancienne
  select count(*) into n from public.dvf_2025_s1b;
  if n <> c_s1b then
    raise exception 'M3 : dvf_2025_s1b contient % lignes au lieu de % : import incomplet (relancer l''import puis --verifier)', n, c_s1b;
  end if;
  select count(*) into n from public.dvf_2025_s1b
  where not coalesce((case when date_mutation ~ '^\d{2}/\d{2}/\d{4}$' then to_date(date_mutation, 'DD/MM/YYYY') end)
                     between date '2025-01-01' and date '2025-06-30', false);
  if n <> 0 then
    raise exception 'M3 : % lignes de dvf_2025_s1b hors du 01/01/2025 – 30/06/2025', n;
  end if;
  select count(*) into n from public.dvf_2025_s2;
  if n <> c_s2 then
    raise exception 'M3 : dvf_2025_s2 contient % lignes au lieu de % : import du 2e semestre 2025 incomplet', n, c_s2;
  end if;
  if not exists (select 1 from public.dvf_2026_s1) then
    raise exception 'M3 : dvf_2026_s1 est vide : importer d''abord le 1er semestre 2026';
  end if;
end $$;

-- 1b. Statistiques du planificateur des tables neuves, AVANT de prendre les verrous exclusifs (ANALYZE ne bloque pas
--     les lectures ; les statistiques suivent la table quand elle est renommée)
analyze public.dvf_2025_s1b;
analyze public.dvf_2025_s2;
analyze public.dvf_2026_s1;

-- 2. Bascule des tables (l'ordre compte : libérer le nom avant de le donner). À partir d'ici, verrous exclusifs sur
--    dvf_2025_s1, dvf_2025_s1b, dvf_2025_s1_typed, dvf, dvf_all jusqu'au COMMIT (≈ 1 s) : les lectures attendent.
alter table public.dvf_2025_s1 rename to dvf_2025_s1_ancienne;
alter table public.dvf_2025_s1b rename to dvf_2025_s1;
alter index public.dvf_2025_s1_commune_idx    rename to dvf_2025_s1_ancienne_commune_idx;
alter index public.dvf_2025_s1_cp_idx         rename to dvf_2025_s1_ancienne_cp_idx;
alter index public.dvf_2025_s1_dep_idx        rename to dvf_2025_s1_ancienne_dep_idx;
alter index public.dvf_2025_s1_type_local_idx rename to dvf_2025_s1_ancienne_type_local_idx;
alter index public.dvf_2025_s1b_code_commune_idx     rename to dvf_2025_s1_commune_idx;
alter index public.dvf_2025_s1b_code_postal_idx      rename to dvf_2025_s1_cp_idx;
alter index public.dvf_2025_s1b_code_departement_idx rename to dvf_2025_s1_dep_idx;
alter index public.dvf_2025_s1b_type_local_idx       rename to dvf_2025_s1_type_local_idx;
alter policy dvf_2025_s1_read_auth on public.dvf_2025_s1_ancienne rename to dvf_2025_s1_ancienne_read_auth;
alter policy dvf_2025_s1b_read_auth on public.dvf_2025_s1 rename to dvf_2025_s1_read_auth;

-- 3a. Vue dvf_2025_s1_typed : MÊME texte qu'au 10/12/2026 ; « FROM dvf_2025_s1 » désigne maintenant la table neuve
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

-- 3b. Vue dvf : 3 semestres (dvf_2025_s1_typed garde son OID : elle lit désormais les données neuves)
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

-- 3c. Vue dvf_all : 3 tables texte (mêmes 43 colonnes, même ordre) ; « dvf_2025_s1 » désigne maintenant la table neuve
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

-- 4. État attendu APRÈS (bascule)
do $$
declare
  deps text;
  cols text;
  n bigint;
  ecart text;
begin
  -- tables
  if to_regclass('public.dvf_2025_s1b') is not null or to_regclass('public.dvf_2025_s1_ancienne') is null then
    raise exception 'M3 : renommage des tables incomplet';
  end if;
  select count(*) into n from public.dvf_2025_s1;
  if n <> 1720824 then
    raise exception 'M3 : dvf_2025_s1 (neuve) contient % lignes au lieu de 1720824', n;
  end if;
  -- plus AUCUN lecteur sur l'ancienne table ; dvf_2025_s1_typed et dvf_all lisent la neuve
  select string_agg(distinct v.relname, ', ') into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1_ancienne'::regclass;
  if deps is not null then
    raise exception 'M3 : des vues lisent encore l''ancienne table : %', deps;
  end if;
  select string_agg(distinct v.relname, ',' order by v.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1'::regclass and v.oid <> d.refobjid;
  if deps is distinct from 'dvf_2025_s1_typed,dvf_all' then
    raise exception 'M3 : lecteurs de la table neuve dvf_2025_s1 = % (attendu dvf_2025_s1_typed,dvf_all)', deps;
  end if;
  if md5(pg_get_viewdef('public.dvf_2025_s1_typed'::regclass, true)) <> '5696eb5e895a9b388f9791f43a0c2f5f' then
    raise exception 'M3 : le texte de dvf_2025_s1_typed a changé';
  end if;
  -- dvf : 3 vues typées, mêmes colonnes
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
  if exists (select 1 from pg_class where oid in ('public.dvf'::regclass, 'public.dvf_all'::regclass, 'public.dvf_2025_s1_typed'::regclass)
             and not coalesce('security_invoker=on' = any (reloptions), false)) then
    raise exception 'M3 : security_invoker perdu sur dvf, dvf_all ou dvf_2025_s1_typed';
  end if;
  -- index, politiques et droits de la table neuve = ceux de l'ancienne table
  if (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1'::regclass)
     is distinct from 'dvf_2025_s1_commune_idx,dvf_2025_s1_cp_idx,dvf_2025_s1_dep_idx,dvf_2025_s1_type_local_idx'
     or (select string_agg(c.relname, ',' order by c.relname) from pg_index i join pg_class c on c.oid = i.indexrelid
        where i.indrelid = 'public.dvf_2025_s1_ancienne'::regclass)
     is distinct from 'dvf_2025_s1_ancienne_commune_idx,dvf_2025_s1_ancienne_cp_idx,dvf_2025_s1_ancienne_dep_idx,dvf_2025_s1_ancienne_type_local_idx' then
    raise exception 'M3 : noms d''index inattendus après la bascule';
  end if;
  if (select string_agg(pg_get_indexdef(indexrelid), ' | ' order by pg_get_indexdef(indexrelid) collate "C") from pg_index where indrelid = 'public.dvf_2025_s1'::regclass)
     <> 'CREATE INDEX dvf_2025_s1_commune_idx ON public.dvf_2025_s1 USING btree (code_commune) | CREATE INDEX dvf_2025_s1_cp_idx ON public.dvf_2025_s1 USING btree (code_postal) | CREATE INDEX dvf_2025_s1_dep_idx ON public.dvf_2025_s1 USING btree (code_departement) | CREATE INDEX dvf_2025_s1_type_local_idx ON public.dvf_2025_s1 USING btree (type_local)' then
    raise exception 'M3 : définitions des index de dvf_2025_s1 différentes de celles du 10/12/2026';
  end if;
  if (select string_agg(policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '∅'), ' ; ')
        from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1') is distinct from 'dvf_2025_s1_read_auth SELECT {authenticated} true'
     or (select string_agg(policyname, ',') from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1_ancienne') is distinct from 'dvf_2025_s1_ancienne_read_auth'
     or not (select relrowsecurity from pg_class where oid = 'public.dvf_2025_s1'::regclass) then
    raise exception 'M3 : politique ou RLS inattendue après la bascule';
  end if;
  select string_agg(x, ', ') into ecart from (
    (select g.rolname || ':' || a.privilege_type as x from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1_ancienne'::regclass
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass)
    union all
    (select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1_ancienne'::regclass)
  ) z;
  if ecart is not null then
    raise exception 'M3 : droits de la table neuve différents de ceux de l''ancienne : %', ecart;
  end if;
  raise notice 'M3 OK (1/2) : dvf_2025_s1 = table neuve (1 720 824 lignes), ancienne gardée sous dvf_2025_s1_ancienne (sans lecteur) ; dvf et dvf_all sur 3 semestres';
end $$;

commit;

-- =============================================================================
-- 5. SECONDE transaction : rafraîchissement de la vue matérialisée (lit dvf_all, donc les 3 semestres neufs).
--    Séparée de la bascule pour ne pas garder les verrous exclusifs pendant ≈ 30 s à 2 min : les rôles de l'API ont un
--    statement_timeout de 8 s, une attente plus longue ferait échouer les appels DVF de l'application. Pendant ce
--    rafraîchissement, seule get_marche_historique_for_cp_type attend (verrou de la vue matérialisée).
--    Si CETTE partie échoue (délai, coupure), la bascule reste faite et correcte : relancer seulement
--      refresh materialized view public.dvf_marche_historique_cp_type;
--    (non concurrent : la vue matérialisée n'a pas d'index unique).
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
set local search_path = "$user", public, extensions;

refresh materialized view public.dvf_marche_historique_cp_type;

do $$
begin
  if not (select relispopulated from pg_class where oid = 'public.dvf_marche_historique_cp_type'::regclass)
     or not exists (select 1 from public.dvf_marche_historique_cp_type where annee = 2025)
     or not exists (select 1 from public.dvf_marche_historique_cp_type where annee = 2026) then
    raise exception 'M3 : dvf_marche_historique_cp_type sans 2025 ou sans 2026 après rafraîchissement';
  end if;
  raise notice 'M3 OK (2/2) : dvf_marche_historique_cp_type = % lignes',
    (select count(*) from public.dvf_marche_historique_cp_type);
end $$;

commit;
