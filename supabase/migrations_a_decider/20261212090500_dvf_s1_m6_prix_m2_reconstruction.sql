-- [APPLIQUÉE EN PRODUCTION] dans la nuit du 15 au 16/12/2026 (DVF-SUITE-1 M6, en 8 blocs, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (nuit du 15 au 16/12/2026). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M6 — Reconstruction de public.dvf_prix_m2 depuis la vue dvf propre (3 semestres) + recalcul de
--                    market_cp_features_monthly (2025-01 → 2026-06)   (FACULTATIVE — voir « UTILITÉ »)
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase, APRÈS M1. 8 BLOCS À LANCER L'UN APRÈS L'AUTRE (sélectionner
-- le bloc « BLOC n » jusqu'à son « commit; » puis Run ; attendre « Success » avant le suivant). Chaque bloc est une
-- transaction autonome, protégée par des garde-fous RAISE EXCEPTION ; les blocs 1 à 5 sont REJOUABLES sans risque
-- (ON CONFLICT DO NOTHING). Vérifier avec ….verification.sql. Retour arrière : ….rollback.sql.
--
-- CONSTAT (lecture seule, 12/12/2026) :
--   dvf_prix_m2 (dm date, code_postal text à 5 chiffres, prix_m2 numeric ; PK (dm, code_postal, prix_m2) ; 381 399
--   lignes ; 01/01/2025 → 30/06/2025) a été calculée sur l'ANCIENNE table corrompue du 1er semestre 2025. Aucune
--   fonction ne la remplit. Seul lecteur : refresh_market_cp_features_monthly_fast(date) → market_cp_features_monthly
--   (34 427 lignes, mois 2025-01 → 2025-06, calculées le 25/02/2026) → vue market_cp_latest.
-- UTILITÉ (⚠ DÉCISION) : market_cp_latest n'est lue que par supabase/functions/market-veille-v1/index.ts l. 375, avec
--   .eq("zip_code", …) alors que la vue n'a pas de colonne zip_code (elle a code_postal) et des champs (unique_listings,
--   tension_signal…) qu'elle ne contient pas : la requête échoue, l'erreur est avalée (catch), le repli est utilisé.
--   ⇒ AUJOURD'HUI, PERSONNE NE CONSOMME RÉELLEMENT dvf_prix_m2. Cette migration ne sert que si l'on répare aussi
--   market-veille-v1 (voir DVF-SUITE-1.md § 4) ou si un futur lecteur en a besoin.
--
-- RÈGLE DE CONSTRUCTION (reproduit l'ancienne, contrôlée sur Ascain 64310 : 80 lignes anciennes / 88 recalculées sur
-- le 1er semestre 2025 propre) : une ligne par triplet DISTINCT (date de mutation, code postal sur 5 chiffres avec zéro
-- de tête, valeur foncière / surface réelle bâtie), pour valeur > 0, surface > 0, code postal renseigné, prix < 200 000.
-- Volume attendu ≈ 1,6 M lignes (dép. 64 : 18 104 lignes pour 61 002 lignes DVF) ; ≈ 200 Mo avec les index.
--
-- MÉTHODE : construire public.dvf_prix_m2_neuve par tranches de départements (blocs 1–5), indexer et contrôler
--   (bloc 6), puis BASCULER par renommage (bloc 6, instantané) : l'ancienne table reste sous le nom
--   dvf_prix_m2_ancienne (RIEN N'EST SUPPRIMÉ). refresh_market_cp_features_monthly_fast (plpgsql) résout le nom à
--   l'exécution : aucune fonction à modifier. Bloc 7 : sauvegarde de market_cp_features_monthly puis recalcul des mois
--   2025-01 → 2026-06 (l'ancien contenu reste dans market_cp_features_monthly_avant_dvf_suite_1).
-- DURÉE estimée : blocs 1–5 ≈ 20 s à 1 min 30 chacun ; bloc 6 ≈ 30 s à 1 min (index + ANALYZE) ; bloc 7 ≈ 1 à 3 min.
-- Droits : la table neuve reçoit les droits par défaut du schéma (comme l'ancienne : anon / authenticated / service_role)
--   et la même politique de lecture (dvf_prix_m2_read_auth : SELECT pour authenticated). RLS activée.
-- =============================================================================


-- ===================================== BLOC 0 : création de la table neuve (< 1 s) =====================================
begin;
set local lock_timeout = '10s';
do $$
begin
  if to_regprocedure('public.dvf_date_max()') is null then
    raise exception 'DVF-SUITE-1 M6 : appliquer d''abord M1';
  end if;
  if to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 : dvf_prix_m2_ancienne existe déjà (bascule déjà faite ?)';
  end if;
  if to_regclass('public.dvf_prix_m2_neuve') is not null then
    raise exception 'DVF-SUITE-1 M6 : dvf_prix_m2_neuve existe déjà : passer directement aux blocs 1–5 (rejouables)';
  end if;
  if (select max(dm) from public.dvf_prix_m2) <> date '2025-06-30'
     or (select count(*) from public.dvf_prix_m2) <> 381399 then
    raise exception 'DVF-SUITE-1 M6 : dvf_prix_m2 n''est plus dans l''état du 12/12/2026 (381 399 lignes, max 30/06/2025)';
  end if;
end $$;
create table public.dvf_prix_m2_neuve (
  dm date not null,
  code_postal text not null,
  prix_m2 numeric not null,
  constraint dvf_prix_m2_neuve_pkey primary key (dm, code_postal, prix_m2)
);
alter table public.dvf_prix_m2_neuve enable row level security;
create policy dvf_prix_m2_neuve_read_auth on public.dvf_prix_m2_neuve for select to authenticated using (true);
commit;


-- ============================ BLOCS 1 à 5 : remplissage par départements (rejouables) ============================
-- Tranches sur code_departement (texte) : [01, 20) ; [20, 50) — 2A et 2B inclus ; [50, 70) ; [70, 96) ; outre-mer ≥ 96.
-- BLOC 1
begin;
set local statement_timeout = '15min';
do $$ begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 1 : lancer d''abord le bloc 0 (ou bascule déjà faite)';
  end if;
end $$;
insert into public.dvf_prix_m2_neuve (dm, code_postal, prix_m2)
select distinct d.date_mutation, lpad(btrim(d.code_postal), 5, '0'), d.valeur_fonciere / d.surface_reelle_bati
from public.dvf d
where d.code_departement >= '01' and d.code_departement < '20'
  and d.date_mutation is not null and d.valeur_fonciere > 0 and d.surface_reelle_bati > 0
  and nullif(btrim(d.code_postal), '') is not null
  and d.valeur_fonciere / d.surface_reelle_bati < 200000
on conflict do nothing;
commit;

-- BLOC 2
begin;
set local statement_timeout = '15min';
do $$ begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 2 : lancer d''abord le bloc 0 (ou bascule déjà faite)';
  end if;
end $$;
insert into public.dvf_prix_m2_neuve (dm, code_postal, prix_m2)
select distinct d.date_mutation, lpad(btrim(d.code_postal), 5, '0'), d.valeur_fonciere / d.surface_reelle_bati
from public.dvf d
where d.code_departement >= '20' and d.code_departement < '50'
  and d.date_mutation is not null and d.valeur_fonciere > 0 and d.surface_reelle_bati > 0
  and nullif(btrim(d.code_postal), '') is not null
  and d.valeur_fonciere / d.surface_reelle_bati < 200000
on conflict do nothing;
commit;

-- BLOC 3
begin;
set local statement_timeout = '15min';
do $$ begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 3 : lancer d''abord le bloc 0 (ou bascule déjà faite)';
  end if;
end $$;
insert into public.dvf_prix_m2_neuve (dm, code_postal, prix_m2)
select distinct d.date_mutation, lpad(btrim(d.code_postal), 5, '0'), d.valeur_fonciere / d.surface_reelle_bati
from public.dvf d
where d.code_departement >= '50' and d.code_departement < '70'
  and d.date_mutation is not null and d.valeur_fonciere > 0 and d.surface_reelle_bati > 0
  and nullif(btrim(d.code_postal), '') is not null
  and d.valeur_fonciere / d.surface_reelle_bati < 200000
on conflict do nothing;
commit;

-- BLOC 4
begin;
set local statement_timeout = '15min';
do $$ begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 4 : lancer d''abord le bloc 0 (ou bascule déjà faite)';
  end if;
end $$;
insert into public.dvf_prix_m2_neuve (dm, code_postal, prix_m2)
select distinct d.date_mutation, lpad(btrim(d.code_postal), 5, '0'), d.valeur_fonciere / d.surface_reelle_bati
from public.dvf d
where d.code_departement >= '70' and d.code_departement < '96'
  and d.date_mutation is not null and d.valeur_fonciere > 0 and d.surface_reelle_bati > 0
  and nullif(btrim(d.code_postal), '') is not null
  and d.valeur_fonciere / d.surface_reelle_bati < 200000
on conflict do nothing;
commit;

-- BLOC 5 (outre-mer 971–976)
begin;
set local statement_timeout = '15min';
do $$ begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 5 : lancer d''abord le bloc 0 (ou bascule déjà faite)';
  end if;
end $$;
insert into public.dvf_prix_m2_neuve (dm, code_postal, prix_m2)
select distinct d.date_mutation, lpad(btrim(d.code_postal), 5, '0'), d.valeur_fonciere / d.surface_reelle_bati
from public.dvf d
where d.code_departement >= '96'
  and d.date_mutation is not null and d.valeur_fonciere > 0 and d.surface_reelle_bati > 0
  and nullif(btrim(d.code_postal), '') is not null
  and d.valeur_fonciere / d.surface_reelle_bati < 200000
on conflict do nothing;
commit;


-- ============================ BLOC 6 : contrôles, index, ANALYZE, BASCULE (≈ 30 s à 1 min) ============================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '15min';
do $$
declare
  n bigint; v_min date; v_max date; n_dep int; n_dep_dvf int; manquants text;
begin
  if to_regclass('public.dvf_prix_m2_neuve') is null or to_regclass('public.dvf_prix_m2_ancienne') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 6 : table neuve absente ou bascule déjà faite';
  end if;
  select count(*), min(dm), max(dm) into n, v_min, v_max from public.dvf_prix_m2_neuve;
  if n < 1000000 or n > 3000000 then
    raise exception 'DVF-SUITE-1 M6 bloc 6 : % lignes dans la table neuve (attendu ≈ 1,6 M) : un bloc manque ou a échoué', n;
  end if;
  if v_max <> public.dvf_date_max() or v_min > date '2025-01-31' then
    raise exception 'DVF-SUITE-1 M6 bloc 6 : bornes % → % inattendues (attendu ≈ 01/2025 → %)', v_min, v_max, public.dvf_date_max();
  end if;
  -- chaque préfixe de code postal présent dans DVF (2 premiers chiffres, 3 pour l'outre-mer) doit être présent
  select string_agg(p, ',' order by p) into manquants from (
    select distinct case when d.code_departement >= '96' then left(lpad(d.code_postal, 5, '0'), 3) else left(lpad(d.code_postal, 5, '0'), 2) end as p
    from public.dvf_2026_s1_typed d
    where d.valeur_fonciere > 0 and d.surface_reelle_bati > 0 and nullif(btrim(d.code_postal), '') is not null
    except
    select distinct case when code_postal >= '96' then left(code_postal, 3) else left(code_postal, 2) end
    from public.dvf_prix_m2_neuve
  ) z;
  if manquants is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 6 : préfixes de code postal absents de la table neuve : % (bloc non lancé ?)', manquants;
  end if;
  if (select max(dm) from public.dvf_prix_m2) <> date '2025-06-30' or (select count(*) from public.dvf_prix_m2) <> 381399 then
    raise exception 'DVF-SUITE-1 M6 bloc 6 : dvf_prix_m2 n''est plus dans l''état du 12/12/2026';
  end if;
end $$;

create index idx_dvf_prix_m2_neuve_dm_cp on public.dvf_prix_m2_neuve using btree (dm, code_postal);
create index idx_dvf_prix_m2_neuve_cp_dm on public.dvf_prix_m2_neuve using btree (code_postal, dm);
analyze public.dvf_prix_m2_neuve;

-- bascule (verrous exclusifs ≈ instantanés jusqu'au commit)
alter table public.dvf_prix_m2 rename to dvf_prix_m2_ancienne;
alter table public.dvf_prix_m2_ancienne rename constraint dvf_prix_m2_pkey to dvf_prix_m2_ancienne_pkey;
alter index public.idx_dvf_prix_m2_dm_cp rename to idx_dvf_prix_m2_ancienne_dm_cp;
alter index public.idx_dvf_prix_m2_cp_dm rename to idx_dvf_prix_m2_ancienne_cp_dm;
alter policy dvf_prix_m2_read_auth on public.dvf_prix_m2_ancienne rename to dvf_prix_m2_ancienne_read_auth;

alter table public.dvf_prix_m2_neuve rename to dvf_prix_m2;
alter table public.dvf_prix_m2 rename constraint dvf_prix_m2_neuve_pkey to dvf_prix_m2_pkey;
alter index public.idx_dvf_prix_m2_neuve_dm_cp rename to idx_dvf_prix_m2_dm_cp;
alter index public.idx_dvf_prix_m2_neuve_cp_dm rename to idx_dvf_prix_m2_cp_dm;
alter policy dvf_prix_m2_neuve_read_auth on public.dvf_prix_m2 rename to dvf_prix_m2_read_auth;
comment on table public.dvf_prix_m2 is
  'DVF-SUITE-1 M6 : (date, CP 5 chiffres, prix €/m²) distincts, reconstruits depuis la vue dvf (2025 S1 + 2025 S2 + 2026 S1). Ancienne version : dvf_prix_m2_ancienne.';
commit;


-- ======================== BLOC 7 : market_cp_features_monthly recalculée (≈ 1 à 3 min) ========================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
do $$
begin
  if to_regclass('public.dvf_prix_m2_ancienne') is null then
    raise exception 'DVF-SUITE-1 M6 bloc 7 : lancer d''abord le bloc 6 (bascule)';
  end if;
  if to_regclass('public.market_cp_features_monthly_avant_dvf_suite_1') is not null then
    raise exception 'DVF-SUITE-1 M6 bloc 7 : sauvegarde déjà présente (bloc 7 déjà lancé ?)';
  end if;
  if md5(pg_get_functiondef('public.refresh_market_cp_features_monthly_fast(date)'::regprocedure)) <> '8643ea8b025d5a0924150425b2a91ffa' then
    raise exception 'DVF-SUITE-1 M6 bloc 7 : refresh_market_cp_features_monthly_fast a changé depuis le 12/12/2026';
  end if;
end $$;
create table public.market_cp_features_monthly_avant_dvf_suite_1 as table public.market_cp_features_monthly;
alter table public.market_cp_features_monthly_avant_dvf_suite_1 enable row level security;
revoke all on public.market_cp_features_monthly_avant_dvf_suite_1 from anon, authenticated;
do $$
declare m date;
begin
  for m in select generate_series(date '2025-01-01', date_trunc('month', public.dvf_date_max())::date, interval '1 month')::date loop
    perform public.refresh_market_cp_features_monthly_fast(m);
  end loop;
end $$;
commit;
