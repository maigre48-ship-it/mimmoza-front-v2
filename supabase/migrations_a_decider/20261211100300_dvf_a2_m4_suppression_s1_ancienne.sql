-- =============================================================================
-- DVF-IMPORT-A2 / M4 — SUPPRESSION de l'ancienne table du 1er semestre 2025 (dvf_2025_s1_ancienne) — À DÉCIDER PLUS TARD,
--                      SÉPARÉMENT, après validation de la bascule M3 en production (quelques jours d'usage normal).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : éditeur SQL de Supabase uniquement. Vérification : ….verification.sql.
-- IRRÉVERSIBLE (voir ….rollback.sql) : l'ancienne table (2 376 905 lignes, doublons compris) n'existe nulle part
-- ailleurs que dans les sauvegardes automatiques de Supabase. Après M4, le retour arrière de M3 devient impossible.
-- Effet disque : libère ≈ 403 Mo DANS la base ; Supabase ne RÉDUIT PAS le disque provisionné pour autant.
--
-- Garde-fou : la migration refuse de s'exécuter tant que la ligne set_config ci-dessous n'est pas décommentée.
-- Contrôles : M3 appliquée (dvf_2025_s1b absente, dvf_2025_s1 = 1 720 824 lignes lue par dvf_2025_s1_typed et dvf_all),
-- AUCUN objet ne dépend de dvf_2025_s1_ancienne (vue, fonction « atomic », contrainte…), 2 376 905 lignes.
-- =============================================================================
begin;
set local lock_timeout = '5s';

-- Décommenter pour confirmer la suppression DÉFINITIVE de dvf_2025_s1_ancienne :
-- select set_config('dvf_a2.supprimer_ancienne_s1', 'oui', true);

do $$
declare
  deps text;
begin
  if coalesce(current_setting('dvf_a2.supprimer_ancienne_s1', true), '') <> 'oui' then
    raise exception 'M4 : suppression non confirmée — décommenter la ligne set_config en tête du fichier (décision prise après validation de M3)';
  end if;
  if to_regclass('public.dvf_2025_s1_ancienne') is null then
    raise exception 'M4 : dvf_2025_s1_ancienne absente (M3 non appliquée, ou M4 déjà faite)';
  end if;
  if to_regclass('public.dvf_2025_s1b') is not null then
    raise exception 'M4 : dvf_2025_s1b existe : la bascule M3 n''est pas (ou plus) en place';
  end if;
  if (select count(*) from public.dvf_2025_s1) <> 1720824 then
    raise exception 'M4 : dvf_2025_s1 ne contient pas 1 720 824 lignes : ce n''est pas la table neuve, NE PAS supprimer l''ancienne';
  end if;
  if (select count(*) from public.dvf_2025_s1_ancienne) <> 2376905 then
    raise exception 'M4 : dvf_2025_s1_ancienne ne contient pas 2 376 905 lignes : état inattendu';
  end if;
  select string_agg(distinct d.classid::regclass::text || ':' || d.objid::text, ', ') into deps
  from pg_depend d
  where ((d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1_ancienne'::regclass)
      or (d.refclassid = 'pg_type'::regclass and d.refobjid in (select reltype from pg_class where oid = 'public.dvf_2025_s1_ancienne'::regclass)))
    and d.deptype = 'n';
  if deps is not null then
    raise exception 'M4 : des objets dépendent encore de dvf_2025_s1_ancienne (%) : relire avant de supprimer', deps;
  end if;
  select string_agg(distinct v.relname, ',' order by v.relname) into deps
  from pg_depend d join pg_rewrite r on r.oid = d.objid join pg_class v on v.oid = r.ev_class
  where d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.dvf_2025_s1'::regclass and v.oid <> d.refobjid;
  if deps is distinct from 'dvf_2025_s1_typed,dvf_all' then
    raise exception 'M4 : lecteurs de dvf_2025_s1 = % (attendu dvf_2025_s1_typed,dvf_all) : bascule non conforme', deps;
  end if;
end $$;

drop table public.dvf_2025_s1_ancienne;   -- sans CASCADE : échoue si un objet en dépend encore

do $$
begin
  if to_regclass('public.dvf_2025_s1_ancienne') is not null then
    raise exception 'M4 : dvf_2025_s1_ancienne encore présente';
  end if;
  if (select count(*) from public.dvf_2025_s1_typed) <> 1720824 then
    raise exception 'M4 : dvf_2025_s1_typed ne lit plus 1 720 824 lignes';
  end if;
  raise notice 'M4 OK : dvf_2025_s1_ancienne supprimée ; dvf_2025_s1 (neuve) intacte';
end $$;

commit;
