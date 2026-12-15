-- [APPLIQUÉE EN PRODUCTION] le 12/12/2026 à 13 h 19 (DVF-SUITE-1 M1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (DVF-SUITE-1). Jamais de db push.
-- =============================================================================
-- DVF-SUITE-1 / M1 — Fraîcheur DVF (date de la dernière vente) + aides de format + sauvegarde des fonctions remplacées
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), AVANT M2…M6.
-- Vérifier avec 20261212090000_dvf_s1_m1_fraicheur_et_aides.verification.sql. Retour arrière : ….rollback.sql.
-- Plan : docs/mon-petit-promoteur/DVF-SUITE-1.md. RIEN N'EST SUPPRIMÉ NI MODIFIÉ : uniquement des objets NOUVEAUX.
--
-- POURQUOI : les lecteurs DVF calculent leur fenêtre depuis current_date (« 24 derniers mois à partir d'aujourd'hui »),
-- alors que la dernière vente publiée est le 30/06/2026. Le 12/12/2026, une fenêtre de 12 mois part du 12/12/2025 et ne
-- voit que 6,5 mois de ventes ; elle se videra complètement en juillet 2027 tant qu'aucun nouveau semestre n'est importé.
-- On ancre donc les fenêtres sur la DATE DE LA DERNIÈRE VENTE, lue dans une petite table (calculer max(date_mutation)
-- sur la vue dvf à chaque appel coûterait un parcours de ≈ 5,5 M lignes avec conversion texte → date).
--
-- OBJETS CRÉÉS :
--   · public.dvf_fraicheur (source text PK, date_max date, date_min date, maj timestamptz) — 1 ligne « dvf » ;
--     RLS activée SANS politique : lue uniquement via dvf_date_max() (SECURITY DEFINER).
--     ⚠ À METTRE À JOUR à chaque nouvel import de semestre (requête prête dans DVF-SUITE-1.md § « Après un import »).
--   · public.dvf_date_max() → date : date de la dernière vente (repli : current_date si la ligne manque = comportement
--     d'avant). STABLE, SECURITY DEFINER, search_path figé.
--   · public.dvf_code_insee_vers_dvf(p_code text, OUT code_departement, OUT code_commune) : code INSEE à 5 caractères
--     → format DVF (64065 → 64 / 65 ; 75116 → 75 / 116 ; 2A004 → 2A / 4 ; 97411 → 974 / 11). NULL / NULL si le code
--     n'est pas un code INSEE de commune. IMMUTABLE.
--   · public.dvf_suite_1_sauvegarde_fonctions : texte EXACT (pg_get_functiondef) des fonctions remplacées par M2…M5,
--     rempli par chacune d'elles AVANT remplacement ; utilisé par leurs retours arrière (restauration à l'identique).
--     RLS activée sans politique, aucun droit pour anon / authenticated.
-- Durée : 10 à 40 s (un parcours complet de la vue dvf pour la date max). Une seule transaction : tout ou rien.
-- =============================================================================
begin;
set local lock_timeout = '10s';
set local statement_timeout = '10min';

-- 1. État attendu AVANT
do $$
begin
  if to_regclass('public.dvf_fraicheur') is not null
     or to_regprocedure('public.dvf_date_max()') is not null
     or to_regprocedure('public.dvf_code_insee_vers_dvf(text)') is not null then
    raise exception 'DVF-SUITE-1 M1 : objets déjà présents (M1 déjà appliquée ?)';
  end if;
  if to_regclass('public.dvf') is null or to_regclass('public.dvf_2026_s1_typed') is null then
    raise exception 'DVF-SUITE-1 M1 : vue dvf ou dvf_2026_s1_typed absente : appliquer d''abord DVF-IMPORT-A2 M1–M3';
  end if;
  if to_regclass('public.dvf_2025_s1b') is not null then
    raise exception 'DVF-SUITE-1 M1 : dvf_2025_s1b existe encore : la bascule DVF-IMPORT-A2 M3 n''est pas faite';
  end if;
end $$;

-- 2. Table de fraîcheur
create table public.dvf_fraicheur (
  source    text primary key,
  date_min  date not null,
  date_max  date not null,
  maj       timestamptz not null default now(),
  commentaire text
);
alter table public.dvf_fraicheur enable row level security;
revoke all on public.dvf_fraicheur from anon, authenticated;
comment on table public.dvf_fraicheur is
  'DVF-SUITE-1 : bornes des ventes DVF chargées (source = ''dvf'' : vue public.dvf). À mettre à jour après chaque import de semestre. Lue via public.dvf_date_max().';

insert into public.dvf_fraicheur (source, date_min, date_max, commentaire)
select 'dvf', min(date_mutation), max(date_mutation), 'DVF-SUITE-1 M1 : calculé sur la vue dvf (3 semestres 2025 S1, 2025 S2, 2026 S1)'
from public.dvf;

do $$
declare v_min date; v_max date;
begin
  select date_min, date_max into v_min, v_max from public.dvf_fraicheur where source = 'dvf';
  -- valeurs lues le 12/12/2026 : 02/01/2025 → 30/06/2026
  if v_max is distinct from date '2026-06-30' or v_min > date '2025-01-31' then
    raise exception 'DVF-SUITE-1 M1 : bornes inattendues de la vue dvf (% → %) au lieu de ≈ 01/2025 → 30/06/2026 : relire avant d''appliquer', v_min, v_max;
  end if;
end $$;

-- 3. Date de la dernière vente (ancre des fenêtres)
create function public.dvf_date_max()
returns date
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce((select f.date_max from public.dvf_fraicheur f where f.source = 'dvf'), current_date)
$function$;
comment on function public.dvf_date_max() is
  'DVF-SUITE-1 : date de la dernière vente DVF chargée (ancre des fenêtres « N derniers mois »). Repli : current_date.';
revoke all on function public.dvf_date_max() from public;
grant execute on function public.dvf_date_max() to anon, authenticated, service_role;

-- 4. Code INSEE → format DVF (département + suffixe sans zéro de tête)
create function public.dvf_code_insee_vers_dvf(p_code text, out code_departement text, out code_commune text)
language sql
immutable
set search_path to 'pg_catalog', 'pg_temp'
as $function$
  select
    case when c ~ '^97[1-8][0-9]{2}$' then left(c, 3)
         when c ~ '^([0-9]{2}|2A|2B)[0-9]{3}$' then left(c, 2) end,
    case when c ~ '^97[1-8][0-9]{2}$' then coalesce(nullif(ltrim(substr(c, 4), '0'), ''), '0')
         when c ~ '^([0-9]{2}|2A|2B)[0-9]{3}$' then coalesce(nullif(ltrim(right(c, 3), '0'), ''), '0') end
  from (select upper(btrim(coalesce(p_code, ''))) as c) s
$function$;
comment on function public.dvf_code_insee_vers_dvf(text) is
  'DVF-SUITE-1 : code INSEE (5 car.) → (code_departement, code_commune) au format DVF : 64065 → 64/65, 75116 → 75/116, 2A004 → 2A/4, 97411 → 974/11. NULL/NULL sinon.';
revoke all on function public.dvf_code_insee_vers_dvf(text) from public;
grant execute on function public.dvf_code_insee_vers_dvf(text) to anon, authenticated, service_role;

-- 5. Sauvegarde des définitions remplacées par M2…M5 (remplie par chacune ; gardée par le retour arrière de M1,
--    d'où IF NOT EXISTS si M1 est rejouée après un retour arrière)
create table if not exists public.dvf_suite_1_sauvegarde_fonctions (
  signature    text primary key,
  migration    text not null,
  definition   text not null,
  md5          text not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.dvf_suite_1_sauvegarde_fonctions enable row level security;
revoke all on public.dvf_suite_1_sauvegarde_fonctions from anon, authenticated;

-- 6. Contrôle APRÈS
do $$
begin
  if public.dvf_date_max() <> date '2026-06-30' then raise exception 'DVF-SUITE-1 M1 : dvf_date_max() ≠ 30/06/2026'; end if;
  if (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf('64065')) <> '(64,65)'
     or (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf('75116')) <> '(75,116)'
     or (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf('2a004')) <> '(2A,4)'
     or (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf('97411')) <> '(974,11)'
     or (select row(code_departement, code_commune)::text from public.dvf_code_insee_vers_dvf('13001')) <> '(13,1)'
     or (select code_departement from public.dvf_code_insee_vers_dvf('65')) is not null then
    raise exception 'DVF-SUITE-1 M1 : dvf_code_insee_vers_dvf ne rend pas les valeurs attendues';
  end if;
end $$;
commit;
