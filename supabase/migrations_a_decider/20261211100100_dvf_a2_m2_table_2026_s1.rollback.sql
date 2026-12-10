-- =============================================================================
-- DVF-IMPORT-A2 / M2 — RETOUR ARRIÈRE de 20261211100100_dvf_a2_m2_table_2026_s1.sql (À DÉCIDER).
-- Supprime la vue dvf_2026_s1_typed et la table dvf_2026_s1.
-- Préalables (sinon exception, rien n'est fait) :
--   · M3 annulée d'abord (20261211100200_dvf_a2_m3_bascule_s1_et_vues.rollback.sql) : la vue dvf ne doit plus lire dvf_2026_s1_typed ;
--   · table VIDE, OU suppression des données confirmée en décommentant la ligne « set_config » ci-dessous
--     (les données se réimportent depuis le fichier DGFiP : voir le plan, étape 5).
-- =============================================================================
begin;
set local lock_timeout = '5s';

-- Décommenter UNIQUEMENT pour supprimer une table dvf_2026_s1 non vide :
-- select set_config('dvf_a.supprimer_donnees_2026_s1', 'oui', true);

do $$
declare
  n bigint;
  dependants text;
begin
  if to_regclass('public.dvf_2026_s1') is null then
    raise exception 'retour M2 : dvf_2026_s1 absente (M2 non appliquée ?)';
  end if;
  select string_agg(distinct v.relname, ', ') into dependants
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid in ('public.dvf_2026_s1'::regclass::oid, coalesce(to_regclass('public.dvf_2026_s1_typed')::oid, 0::oid))
    and v.relname not in ('dvf_2026_s1', 'dvf_2026_s1_typed');
  if dependants is not null then
    raise exception 'retour M2 : objets qui lisent encore dvf_2026_s1 : % — appliquer d''abord le retour de M3', dependants;
  end if;
  execute 'select count(*) from public.dvf_2026_s1' into n;
  if n > 0 and coalesce(current_setting('dvf_a.supprimer_donnees_2026_s1', true), '') <> 'oui' then
    raise exception 'retour M2 : dvf_2026_s1 contient % lignes ; décommenter la ligne set_config pour confirmer leur suppression', n;
  end if;
  raise notice 'retour M2 : suppression de dvf_2026_s1 (% lignes) et de dvf_2026_s1_typed', n;
end $$;

drop view if exists public.dvf_2026_s1_typed;
drop table public.dvf_2026_s1;

do $$
begin
  if to_regclass('public.dvf_2026_s1') is not null or to_regclass('public.dvf_2026_s1_typed') is not null then
    raise exception 'retour M2 : suppression incomplète';
  end if;
  raise notice 'retour M2 OK';
end $$;

commit;
