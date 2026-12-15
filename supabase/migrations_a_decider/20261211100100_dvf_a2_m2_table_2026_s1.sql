-- [APPLIQUÉE EN PRODUCTION] le 11/12/2026 (DVF-IMPORT-A2 M2, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (DVF-IMPORT-A2). Jamais de db push.
-- =============================================================================
-- DVF-IMPORT-A2 / M2 — Table public.dvf_2026_s1 (ventes DVF du 1er semestre 2026, format brut DGFiP, 43 colonnes text)
--                     et vue public.dvf_2026_s1_typed (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), APRÈS M1, puis
-- vérifier avec 20261211100100_dvf_a2_m2_table_2026_s1.verification.sql. Retour arrière : ….rollback.sql.
-- Plan : docs/mon-petit-promoteur/PLAN-DVF-IMPORT-A.md (étape 4).
-- Contenu INCHANGÉ depuis le lot DVF-IMPORT-A (ancien nom 20261211090100_dvf_a2_table_2026_s1, jamais appliqué) :
-- seul le nom du fichier change, pour suivre la nouvelle M1 dans l'ordre d'application. À appliquer après M1 et avant
-- l'import du 1er semestre 2026 ; indépendante de dvf_2025_s1b (LIKE dvf_2025_s1 : même schéma avant ou après la bascule).
--
-- Ce que fait la migration :
--   1. contrôles : M1 appliquée, dvf_2026_s1 absente, dvf_2025_s2_typed présente ;
--   2. CREATE TABLE … (LIKE public.dvf_2025_s1 INCLUDING ALL) : colonnes, index (4 btree : département, commune,
--      code postal, type de local), commentaires, statistiques. LIKE ne copie NI la RLS, NI les politiques, NI les
--      droits : ils sont posés explicitement ;
--   3. RLS active + politique « dvf_2026_s1_read_auth » (SELECT, authenticated, true) identique à celle de s1 ;
--   4. droits : RECOPIE EXACTE des droits de dvf_2025_s1 (après M1) pour anon, authenticated et service_role ;
--   5. vue dvf_2026_s1_typed : copie de la définition réelle de dvf_2025_s2_typed (pg_get_viewdef, 10/12/2026), avec
--      security_invoker ; droits recopiés de dvf_2025_s2_typed SAUF l'écriture pour anon / authenticated ;
--   6. contrôles : colonnes et index identiques à s1, RLS, politique, droits, définition de la vue = celle de
--      dvf_2025_s2_typed au nom de table près. Sinon exception, rien n'est gardé.
-- La table est créée VIDE ; la vue public.dvf ne l'inclut qu'après M3.
-- =============================================================================
begin;
set local lock_timeout = '5s';
set local search_path = "$user", public, extensions;

-- 1. État attendu AVANT
do $$
begin
  if to_regclass('public.dvf_2026_s1') is not null or to_regclass('public.dvf_2026_s1_typed') is not null then
    raise exception 'M2 : dvf_2026_s1 ou dvf_2026_s1_typed existe déjà (M2 déjà appliquée ?)';
  end if;
  if to_regclass('public.dvf_2025_s2_typed') is null then
    raise exception 'M2 : vue dvf_2025_s2_typed absente : état inattendu';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2' and policyname = 'dvf_2025_s2_read_auth')
     or has_table_privilege('authenticated', 'public.dvf_2025_s1', 'INSERT') then
    raise exception 'M2 : appliquer d''abord M1 (20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql)';
  end if;
end $$;

-- 2. Table (colonnes, index, commentaires… de dvf_2025_s1)
create table public.dvf_2026_s1 (like public.dvf_2025_s1 including all);

-- 3. RLS et politique de lecture (identique à dvf_2025_s1_read_auth)
alter table public.dvf_2026_s1 enable row level security;
create policy dvf_2026_s1_read_auth on public.dvf_2026_s1
  as permissive for select to authenticated using (true);

-- 4. Droits : on part de zéro pour les rôles de l'API, puis on recopie exactement ceux de dvf_2025_s1
revoke all on table public.dvf_2026_s1 from anon, authenticated, service_role;
do $$
declare
  r record;
begin
  for r in
    select g.rolname, a.privilege_type
    from pg_class c
    cross join lateral aclexplode(c.relacl) a
    join pg_roles g on g.oid = a.grantee
    where c.oid = 'public.dvf_2025_s1'::regclass and g.rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('grant %s on table public.dvf_2026_s1 to %I', r.privilege_type, r.rolname);
  end loop;
end $$;

-- 5. Vue typée : définition de dvf_2025_s2_typed (pg_get_viewdef du 10/12/2026), table source remplacée
create view public.dvf_2026_s1_typed with (security_invoker = on) as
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
   FROM dvf_2026_s1;

revoke all on table public.dvf_2026_s1_typed from anon, authenticated, service_role;
do $$
declare
  r record;
begin
  for r in
    select g.rolname, a.privilege_type
    from pg_class c
    cross join lateral aclexplode(c.relacl) a
    join pg_roles g on g.oid = a.grantee
    where c.oid = 'public.dvf_2025_s2_typed'::regclass and g.rolname in ('anon', 'authenticated', 'service_role')
      and not (g.rolname in ('anon', 'authenticated') and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'))
  loop
    execute format('grant %s on table public.dvf_2026_s1_typed to %I', r.privilege_type, r.rolname);
  end loop;
end $$;

-- 6. État attendu APRÈS
do $$
declare
  ecart text;
begin
  -- colonnes : mêmes noms, types, ordre que dvf_2025_s1
  if (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum)
        from pg_attribute a where a.attrelid = 'public.dvf_2026_s1'::regclass and a.attnum > 0 and not a.attisdropped)
     is distinct from
     (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum)
        from pg_attribute a where a.attrelid = 'public.dvf_2025_s1'::regclass and a.attnum > 0 and not a.attisdropped) then
    raise exception 'M2 : colonnes de dvf_2026_s1 différentes de dvf_2025_s1';
  end if;
  -- index : mêmes définitions au nom près (4 attendus)
  select string_agg(x, ' | ') into ecart from (
    (select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1 ', 'CREATE \1INDEX ON ') as x
       from pg_index i where i.indrelid = 'public.dvf_2025_s1'::regclass
     except
     select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2026_s1 ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2026_s1'::regclass)
    union all
    (select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2026_s1 ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2026_s1'::regclass
     except
     select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1 ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2025_s1'::regclass)
  ) d;
  if ecart is not null or (select count(*) from pg_index where indrelid = 'public.dvf_2026_s1'::regclass) <> 4 then
    raise exception 'M2 : index de dvf_2026_s1 différents de dvf_2025_s1 : %', coalesce(ecart, 'nombre ≠ 4');
  end if;
  -- RLS et politique
  if not (select relrowsecurity from pg_class where oid = 'public.dvf_2026_s1'::regclass) then
    raise exception 'M2 : RLS inactive sur dvf_2026_s1';
  end if;
  if not exists (
    select 1 from pg_policies a join pg_policies b
      on b.schemaname = 'public' and b.tablename = 'dvf_2026_s1' and b.policyname = 'dvf_2026_s1_read_auth'
    where a.schemaname = 'public' and a.tablename = 'dvf_2025_s1' and a.policyname = 'dvf_2025_s1_read_auth'
      and a.cmd = b.cmd and a.permissive = b.permissive and a.roles = b.roles
      and a.qual is not distinct from b.qual and a.with_check is not distinct from b.with_check
  ) or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'dvf_2026_s1') <> 1 then
    raise exception 'M2 : politique de dvf_2026_s1 différente de celle de dvf_2025_s1';
  end if;
  -- droits identiques à s1 (hors propriétaire)
  select string_agg(x, ', ') into ecart from (
    (select g.rolname || ':' || a.privilege_type as x from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass and g.rolname <> 'postgres'
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2026_s1'::regclass and g.rolname <> 'postgres')
    union all
    (select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2026_s1'::regclass and g.rolname <> 'postgres'
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass and g.rolname <> 'postgres')
  ) d;
  if ecart is not null then
    raise exception 'M2 : droits de dvf_2026_s1 différents de dvf_2025_s1 : %', ecart;
  end if;
  if has_table_privilege('authenticated', 'public.dvf_2026_s1', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_table_privilege('anon', 'public.dvf_2026_s1', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or not has_table_privilege('service_role', 'public.dvf_2026_s1', 'INSERT')
     or not has_table_privilege('authenticated', 'public.dvf_2026_s1_typed', 'SELECT')
     or has_table_privilege('authenticated', 'public.dvf_2026_s1_typed', 'INSERT,UPDATE,DELETE,TRUNCATE') then
    raise exception 'M2 : droits inattendus sur dvf_2026_s1 ou dvf_2026_s1_typed';
  end if;
  -- vue : définition = celle de dvf_2025_s2_typed au nom de table près ; security_invoker
  if replace(pg_get_viewdef('public.dvf_2025_s2_typed'::regclass, true), 'dvf_2025_s2', 'dvf_2026_s1')
     <> pg_get_viewdef('public.dvf_2026_s1_typed'::regclass, true) then
    raise exception 'M2 : la définition de dvf_2026_s1_typed diffère de celle de dvf_2025_s2_typed';
  end if;
  if not coalesce((select 'security_invoker=on' = any (reloptions) or 'security_invoker=true' = any (reloptions)
                     from pg_class where oid = 'public.dvf_2026_s1_typed'::regclass), false) then
    raise exception 'M2 : dvf_2026_s1_typed sans security_invoker';
  end if;
  raise notice 'M2 OK : dvf_2026_s1 (vide, 4 index, RLS, politique, droits de s1) et dvf_2026_s1_typed créées';
end $$;

commit;
