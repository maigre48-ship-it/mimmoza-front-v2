-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (DVF-IMPORT-A2 M1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (DVF-IMPORT-A2). Jamais de db push.
-- =============================================================================
-- DVF-IMPORT-A2 / M1 — Droits (lecture authentifiée de dvf_2025_s2 ; plus d'écriture anon / authenticated sur
--                     dvf_2025_s1 et dvf_2025_s2) + table NEUVE public.dvf_2025_s1b (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), puis vérifier avec
-- 20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.verification.sql. Retour arrière : ….rollback.sql.
-- Plan : docs/mon-petit-promoteur/PLAN-DVF-IMPORT-A.md (étape 1). Remplace l'ancienne M1 « 20261211090000_dvf_a1_droits_s2 »
-- du lot DVF-IMPORT-A (jamais appliquée ; même contenu pour les droits, + la table dvf_2025_s1b).
--
-- Pourquoi dvf_2025_s1b : constat du 10/12/2026 — dvf_2025_s1 (2 376 905 lignes) contient des doublons massifs et des
-- ventes manquantes par rapport au fichier officiel DGFiP ValeursFoncieres-2025.txt (1 720 824 lignes du 01/01 au
-- 30/06/2025). Le 1er semestre 2025 est réimporté dans dvf_2025_s1b, puis M3 fait la BASCULE (s1 → dvf_2025_s1_ancienne,
-- s1b → dvf_2025_s1). Cette migration ne touche NI aux données de dvf_2025_s1, NI à aucune vue.
--
-- Constat (lecture seule de la production fwvrqngbafqdaekbdfnm, 10/12/2026) :
--   · dvf_2025_s1 : RLS active, UNE politique « dvf_2025_s1_read_auth » PERMISSIVE FOR SELECT TO authenticated
--     USING (true) ; 4 index btree (dvf_2025_s1_commune_idx, _cp_idx, _dep_idx, _type_local_idx) ; aucune contrainte,
--     aucun déclencheur, aucun commentaire, aucune publication ;
--   · dvf_2025_s2 : même schéma, VIDE, RLS active SANS politique ;
--   · droits sur les deux tables : anon = arwdxtm, authenticated = arwdxtm (INSERT, UPDATE, DELETE accordés, bloqués
--     seulement par la RLS ; TRUNCATE déjà retiré par l'intégration 14) ;
--   · dvf_2025_s1b : absente.
--
-- Ce que fait la migration :
--   1. contrôles de l'état attendu (sinon exception, rien n'est gardé) ;
--   2. politique de lecture sur dvf_2025_s2 IDENTIQUE à celle de dvf_2025_s1 ;
--   3. REVOKE INSERT, UPDATE, DELETE, TRUNCATE sur dvf_2025_s1 et dvf_2025_s2 pour anon et authenticated ;
--   4. CREATE TABLE dvf_2025_s1b (LIKE dvf_2025_s1 INCLUDING ALL) : colonnes, 4 index (noms automatiques
--      dvf_2025_s1b_code_commune_idx, …_code_departement_idx, …_code_postal_idx, …_type_local_idx), RLS, politique
--      « dvf_2025_s1b_read_auth » identique, droits RECOPIÉS de dvf_2025_s1 (après l'étape 3) ;
--   5. contrôles de l'état obtenu.
-- L'import (service_role) n'est pas concerné : service_role garde tous ses droits et contourne la RLS.
-- =============================================================================
begin;
set local lock_timeout = '5s';

-- 1. État attendu AVANT
do $$
declare
  p record;
begin
  if to_regclass('public.dvf_2025_s1') is null or to_regclass('public.dvf_2025_s2') is null then
    raise exception 'M1 : dvf_2025_s1 ou dvf_2025_s2 absente';
  end if;
  if to_regclass('public.dvf_2025_s1b') is not null then
    raise exception 'M1 : dvf_2025_s1b existe déjà (M1 déjà appliquée ?)';
  end if;
  if to_regclass('public.dvf_2025_s1_ancienne') is not null then
    raise exception 'M1 : dvf_2025_s1_ancienne existe (bascule M3 déjà faite ?) : état inattendu';
  end if;
  select * into p from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1';
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s1') <> 1
     or p.policyname <> 'dvf_2025_s1_read_auth' or p.cmd <> 'SELECT' or p.permissive <> 'PERMISSIVE'
     or p.roles <> '{authenticated}'::name[] or p.qual <> 'true' or p.with_check is not null then
    raise exception 'M1 : la politique de dvf_2025_s1 n''est plus celle du 10/12/2026 (dvf_2025_s1_read_auth, SELECT, authenticated, true) : relire avant d''appliquer';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2') then
    raise exception 'M1 : dvf_2025_s2 a déjà une politique (M1 déjà appliquée ?)';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.dvf_2025_s2'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.dvf_2025_s1'::regclass) then
    raise exception 'M1 : RLS inactive sur dvf_2025_s1 ou dvf_2025_s2 : état inattendu';
  end if;
end $$;

-- 2. Politique de lecture de s2 = celle de s1
create policy dvf_2025_s2_read_auth on public.dvf_2025_s2
  as permissive for select to authenticated using (true);

-- 3. Fin des droits d'écriture des rôles de l'API
revoke insert, update, delete, truncate on table public.dvf_2025_s1, public.dvf_2025_s2 from anon, authenticated;

-- 4. Table neuve du 1er semestre 2025 (vide ; remplie par scripts/dvf/importer-dvf-brut.mjs --table dvf_2025_s1b)
create table public.dvf_2025_s1b (like public.dvf_2025_s1 including all);
alter table public.dvf_2025_s1b enable row level security;
create policy dvf_2025_s1b_read_auth on public.dvf_2025_s1b
  as permissive for select to authenticated using (true);
revoke all on table public.dvf_2025_s1b from anon, authenticated, service_role;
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
    execute format('grant %s on table public.dvf_2025_s1b to %I', r.privilege_type, r.rolname);
  end loop;
end $$;

-- 5. État attendu APRÈS
do $$
declare
  t text; r text; d text;
  ecart text;
begin
  foreach t in array array['public.dvf_2025_s1', 'public.dvf_2025_s2', 'public.dvf_2025_s1b'] loop
    foreach r in array array['anon', 'authenticated'] loop
      foreach d in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
        if has_table_privilege(r, t, d) then
          raise exception 'M1 : % garde % sur % (droit hérité d''un autre rôle ?)', r, d, t;
        end if;
      end loop;
    end loop;
    if not has_table_privilege('authenticated', t, 'SELECT') then
      raise exception 'M1 : authenticated n''a pas SELECT sur %', t;
    end if;
    if not has_table_privilege('service_role', t, 'INSERT') then
      raise exception 'M1 : service_role n''a pas INSERT sur % : l''import serait impossible', t;
    end if;
  end loop;
  -- politiques de s2 et s1b identiques à celle de s1
  foreach t in array array['dvf_2025_s2', 'dvf_2025_s1b'] loop
    if not exists (
      select 1 from pg_policies a join pg_policies b
        on b.schemaname = 'public' and b.tablename = t and b.policyname = t || '_read_auth'
      where a.schemaname = 'public' and a.tablename = 'dvf_2025_s1' and a.policyname = 'dvf_2025_s1_read_auth'
        and a.cmd = b.cmd and a.permissive = b.permissive and a.roles = b.roles
        and a.qual is not distinct from b.qual and a.with_check is not distinct from b.with_check
    ) or (select count(*) from pg_policies where schemaname = 'public' and tablename = t) <> 1 then
      raise exception 'M1 : la politique de % n''est pas identique à celle de dvf_2025_s1', t;
    end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'public.dvf_2025_s1b'::regclass) then
    raise exception 'M1 : RLS inactive sur dvf_2025_s1b';
  end if;
  -- colonnes : mêmes noms, types, ordre que dvf_2025_s1
  if (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum)
        from pg_attribute a where a.attrelid = 'public.dvf_2025_s1b'::regclass and a.attnum > 0 and not a.attisdropped)
     is distinct from
     (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod), ',' order by a.attnum)
        from pg_attribute a where a.attrelid = 'public.dvf_2025_s1'::regclass and a.attnum > 0 and not a.attisdropped) then
    raise exception 'M1 : colonnes de dvf_2025_s1b différentes de dvf_2025_s1';
  end if;
  -- index : mêmes définitions au nom près (4 attendus)
  select string_agg(x, ' | ') into ecart from (
    (select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1 ', 'CREATE \1INDEX ON ') as x
       from pg_index i where i.indrelid = 'public.dvf_2025_s1'::regclass
     except
     select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1b ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2025_s1b'::regclass)
    union all
    (select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1b ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2025_s1b'::regclass
     except
     select regexp_replace(pg_get_indexdef(i.indexrelid), '^CREATE (UNIQUE )?INDEX \S+ ON public\.dvf_2025_s1 ', 'CREATE \1INDEX ON ')
       from pg_index i where i.indrelid = 'public.dvf_2025_s1'::regclass)
  ) z;
  if ecart is not null or (select count(*) from pg_index where indrelid = 'public.dvf_2025_s1b'::regclass) <> 4 then
    raise exception 'M1 : index de dvf_2025_s1b différents de dvf_2025_s1 : %', coalesce(ecart, 'nombre ≠ 4');
  end if;
  -- droits identiques à s1 (hors propriétaire)
  select string_agg(x, ', ') into ecart from (
    (select g.rolname || ':' || a.privilege_type as x from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass and g.rolname <> 'postgres'
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1b'::regclass and g.rolname <> 'postgres')
    union all
    (select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1b'::regclass and g.rolname <> 'postgres'
     except
     select g.rolname || ':' || a.privilege_type from pg_class c cross join lateral aclexplode(c.relacl) a join pg_roles g on g.oid = a.grantee
       where c.oid = 'public.dvf_2025_s1'::regclass and g.rolname <> 'postgres')
  ) z;
  if ecart is not null then
    raise exception 'M1 : droits de dvf_2025_s1b différents de dvf_2025_s1 : %', ecart;
  end if;
  if exists (select 1 from public.dvf_2025_s1b) then
    raise exception 'M1 : dvf_2025_s1b n''est pas vide';
  end if;
  raise notice 'M1 OK : lecture authenticated sur dvf_2025_s2 ; anon et authenticated sans écriture sur s1 et s2 ; dvf_2025_s1b créée (vide, 4 index, RLS, politique et droits de s1)';
end $$;

commit;
