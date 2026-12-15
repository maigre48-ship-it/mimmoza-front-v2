-- DVF-SUITE-1 / M3 — RETOUR ARRIÈRE de 20261212090200_dvf_s1_m3_comparables_estimation.sql.
-- Restaure le texte EXACT d'origine de get_dvf_comps_v1 et get_dvf_estimate_v3 (sauvegardé par M3). Droits inchangés.
-- Durée < 1 s.
begin;
set local lock_timeout = '10s';
-- les définitions d'origine sont rejouées telles quelles (certaines visent des objets disparus : *_depcom_v1)
set local check_function_bodies = off;
do $$
declare r record; n int := 0;
begin
  for r in select definition from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M3' loop
    execute r.definition;
    n := n + 1;
  end loop;
  if n <> 2 then
    raise exception 'DVF-SUITE-1 M3 retour : % définition(s) sauvegardée(s) au lieu de 2 — rien n''est restauré', n;
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'public.get_dvf_comps_v1(text,integer,text,integer,text,integer)'::regprocedure) <> 'cbaa27a3a7852df46d072ab4e2bb19a0'
     or (select md5(prosrc) from pg_proc where oid = 'public.get_dvf_estimate_v3(text,numeric,integer,text,integer,text,integer)'::regprocedure) <> 'c800925ad885529153b7fb7ebb8c3b33' then
    raise exception 'DVF-SUITE-1 M3 retour : définitions restaurées différentes de celles du 12/12/2026';
  end if;
end $$;
delete from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M3';
commit;
