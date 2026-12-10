-- =============================================================================
-- DVF-IMPORT-A / M1 — Lecture authentifiée de dvf_2025_s2 et fin des droits d'écriture anon / authenticated
--                     sur dvf_2025_s1 et dvf_2025_s2 (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), puis vérifier avec
-- 20261211090000_dvf_a1_droits_s2.verification.sql. Retour arrière : 20261211090000_dvf_a1_droits_s2.rollback.sql.
-- Plan : docs/mon-petit-promoteur/PLAN-DVF-IMPORT-A.md (étape 1).
--
-- Constat (lecture seule de la production fwvrqngbafqdaekbdfnm, 10/12/2026) :
--   · dvf_2025_s1 : RLS active, UNE politique « dvf_2025_s1_read_auth » PERMISSIVE FOR SELECT TO authenticated
--     USING (true) ; 2 376 905 lignes ;
--   · dvf_2025_s2 : même schéma, VIDE, RLS active SANS politique (donc illisible pour authenticated, alors que la vue
--     public.dvf — security_invoker — l'inclut déjà) ;
--   · droits sur les deux tables : anon = arwdxtm, authenticated = arwdxtm (INSERT, UPDATE, DELETE accordés, bloqués
--     seulement par la RLS ; TRUNCATE déjà retiré par l'intégration 14).
--
-- Ce que fait la migration :
--   1. contrôles de l'état attendu (sinon exception, rien n'est gardé) ;
--   2. politique de lecture sur dvf_2025_s2 IDENTIQUE à celle de dvf_2025_s1 ;
--   3. REVOKE INSERT, UPDATE, DELETE, TRUNCATE sur dvf_2025_s1 et dvf_2025_s2 pour anon et authenticated
--      (SELECT, REFERENCES, TRIGGER, MAINTAIN restent : rien ne change pour la lecture) ;
--   4. contrôles de l'état obtenu.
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

-- 4. État attendu APRÈS
do $$
declare
  t text; r text; d text;
begin
  foreach t in array array['public.dvf_2025_s1', 'public.dvf_2025_s2'] loop
    foreach r in array array['anon', 'authenticated'] loop
      foreach d in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] loop
        if has_table_privilege(r, t, d) then
          raise exception 'M1 : % garde % sur % (droit hérité d''un autre rôle ?)', r, d, t;
        end if;
      end loop;
    end loop;
    if not has_table_privilege('authenticated', t, 'SELECT') then
      raise exception 'M1 : authenticated a perdu SELECT sur %', t;
    end if;
    if not has_table_privilege('service_role', t, 'INSERT') then
      raise exception 'M1 : service_role n''a pas INSERT sur % : l''import serait impossible', t;
    end if;
  end loop;
  if not exists (
    select 1 from pg_policies a join pg_policies b
      on b.schemaname = 'public' and b.tablename = 'dvf_2025_s2' and b.policyname = 'dvf_2025_s2_read_auth'
    where a.schemaname = 'public' and a.tablename = 'dvf_2025_s1' and a.policyname = 'dvf_2025_s1_read_auth'
      and a.cmd = b.cmd and a.permissive = b.permissive and a.roles = b.roles
      and a.qual is not distinct from b.qual and a.with_check is not distinct from b.with_check
  ) then
    raise exception 'M1 : la politique de dvf_2025_s2 n''est pas identique à celle de dvf_2025_s1';
  end if;
  raise notice 'M1 OK : lecture authenticated sur dvf_2025_s2 ; anon et authenticated sans écriture sur s1 et s2';
end $$;

commit;
