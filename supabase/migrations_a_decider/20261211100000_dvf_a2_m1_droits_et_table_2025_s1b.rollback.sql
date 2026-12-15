-- =============================================================================
-- DVF-IMPORT-A2 / M1 — RETOUR ARRIÈRE de 20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql (À DÉCIDER).
-- Rétablit l'état du 10/12/2026 : pas de table dvf_2025_s1b ; dvf_2025_s2 sans politique ; anon et authenticated avec
-- INSERT, UPDATE, DELETE sur dvf_2025_s1 et dvf_2025_s2 (TRUNCATE n'est PAS rendu : retiré par l'intégration 14).
-- Préalables (sinon exception, rien n'est fait) :
--   · bascule NON faite, ou annulée (20261211100200_dvf_a2_m3_bascule_s1_et_vues.rollback.sql) : dvf_2025_s1_ancienne
--     absente, dvf_2025_s1b présente ;
--   · dvf_2025_s1b VIDE, OU suppression de ses données confirmée en décommentant la ligne « set_config » ci-dessous
--     (elles se réimportent depuis le fichier DGFiP : plan, étape 2).
-- Attention : sans politique, dvf_2025_s2 redevient illisible pour authenticated (la vue dvf ne montre plus le
-- 2e semestre 2025 aux utilisateurs connectés). Les données de dvf_2025_s1 et dvf_2025_s2 ne sont pas touchées.
-- =============================================================================
begin;
set local lock_timeout = '5s';

-- Décommenter UNIQUEMENT pour supprimer une table dvf_2025_s1b non vide :
-- select set_config('dvf_a2.supprimer_donnees_s1b', 'oui', true);

do $$
declare
  n bigint;
  dependants text;
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2' and policyname = 'dvf_2025_s2_read_auth') then
    raise exception 'retour M1 : politique dvf_2025_s2_read_auth absente (M1 non appliquée ?)';
  end if;
  if to_regclass('public.dvf_2025_s1_ancienne') is not null then
    raise exception 'retour M1 : dvf_2025_s1_ancienne existe : annuler d''abord la bascule (20261211100200_dvf_a2_m3_bascule_s1_et_vues.rollback.sql)';
  end if;
  if to_regclass('public.dvf_2025_s1b') is null then
    raise exception 'retour M1 : dvf_2025_s1b absente (M1 non appliquée, ou bascule faite puis ancienne supprimée ?)';
  end if;
  select string_agg(distinct v.relname, ', ') into dependants
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1b'::regclass and v.oid <> 'public.dvf_2025_s1b'::regclass;
  if dependants is not null then
    raise exception 'retour M1 : objets qui lisent dvf_2025_s1b : % — état inattendu', dependants;
  end if;
  execute 'select count(*) from public.dvf_2025_s1b' into n;
  if n > 0 and coalesce(current_setting('dvf_a2.supprimer_donnees_s1b', true), '') <> 'oui' then
    raise exception 'retour M1 : dvf_2025_s1b contient % lignes ; décommenter la ligne set_config pour confirmer leur suppression', n;
  end if;
  raise notice 'retour M1 : suppression de dvf_2025_s1b (% lignes)', n;
end $$;

drop table public.dvf_2025_s1b;
drop policy dvf_2025_s2_read_auth on public.dvf_2025_s2;
grant insert, update, delete on table public.dvf_2025_s1, public.dvf_2025_s2 to anon, authenticated;

do $$
begin
  if to_regclass('public.dvf_2025_s1b') is not null then
    raise exception 'retour M1 : dvf_2025_s1b encore présente';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'dvf_2025_s2') then
    raise exception 'retour M1 : dvf_2025_s2 a encore une politique';
  end if;
  if not has_table_privilege('anon', 'public.dvf_2025_s1', 'INSERT,UPDATE,DELETE')
     or not has_table_privilege('authenticated', 'public.dvf_2025_s2', 'INSERT') then
    raise exception 'retour M1 : droits non rétablis';
  end if;
  raise notice 'retour M1 OK : état du 10/12/2026 rétabli';
end $$;

commit;
