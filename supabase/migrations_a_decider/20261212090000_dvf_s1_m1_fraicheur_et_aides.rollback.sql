-- DVF-SUITE-1 / M1 — RETOUR ARRIÈRE de 20261212090000_dvf_s1_m1_fraicheur_et_aides.sql.
-- À n'appliquer qu'APRÈS les retours arrière de M2, M3, M4, M5 (et M6 si appliquée) : leurs fonctions appellent
-- dvf_date_max() et dvf_code_insee_vers_dvf(). Garde-fou ci-dessous. Durée < 1 s.
-- On GARDE public.dvf_suite_1_sauvegarde_fonctions (elle contient les définitions d'origine ; la supprimer à la main
-- plus tard si plus rien n'en dépend).
begin;
set local lock_timeout = '10s';
do $$
declare lecteurs text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into lecteurs
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname not in ('dvf_date_max', 'dvf_code_insee_vers_dvf')
    and (p.prosrc like '%dvf_date_max%' or p.prosrc like '%dvf_code_insee_vers_dvf%');
  if lecteurs is not null then
    raise exception 'DVF-SUITE-1 M1 retour : des fonctions utilisent encore les aides (%). Appliquer d''abord les retours arrière de M2…M6.', lecteurs;
  end if;
end $$;
drop function if exists public.dvf_date_max();
drop function if exists public.dvf_code_insee_vers_dvf(text);
drop table if exists public.dvf_fraicheur;
commit;
