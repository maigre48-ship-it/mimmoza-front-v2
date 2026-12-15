-- DVF-SUITE-1 / M4 — RETOUR ARRIÈRE de 20261212090300_dvf_s1_m4_stats_code_postal.sql (texte EXACT d'origine). < 1 s.
begin;
set local lock_timeout = '10s';
-- les définitions d'origine sont rejouées telles quelles (certaines visent des objets disparus : *_depcom_v1)
set local check_function_bodies = off;
do $$
declare r record; n int := 0;
begin
  for r in select definition from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M4' loop
    execute r.definition;
    n := n + 1;
  end loop;
  if n <> 2 then
    raise exception 'DVF-SUITE-1 M4 retour : % définition(s) sauvegardée(s) au lieu de 2 — rien n''est restauré', n;
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'public.get_dvf_stats_for_cp_type(text,text)'::regprocedure) <> 'd90f2609014af3d6efe479ee3e79de87'
     or (select md5(prosrc) from pg_proc where oid = 'public.get_dvf_stats(text,text)'::regprocedure) <> '047923e5ba4f6f40a49486f0f150ad18' then
    raise exception 'DVF-SUITE-1 M4 retour : définitions restaurées différentes de celles du 12/12/2026';
  end if;
end $$;
delete from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M4';
commit;
