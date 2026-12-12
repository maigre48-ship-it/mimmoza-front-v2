-- DVF-SUITE-1 / M5 — RETOUR ARRIÈRE de 20261212090400_dvf_s1_m5_depcom_v1.sql (texte EXACT d'origine : les fonctions
-- redeviennent cassées, comme avant). < 1 s.
begin;
set local lock_timeout = '10s';
-- les définitions d'origine sont rejouées telles quelles (certaines visent des objets disparus : *_depcom_v1)
set local check_function_bodies = off;
do $$
declare r record; n int := 0;
begin
  for r in select definition from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M5' loop
    execute r.definition;
    n := n + 1;
  end loop;
  if n <> 2 then
    raise exception 'DVF-SUITE-1 M5 retour : % définition(s) sauvegardée(s) au lieu de 2 — rien n''est restauré', n;
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'public.dvf_market_kpis_depcom_v1(text,text,integer,text,text)'::regprocedure) <> '79146de9c3c218bd1286e66bb5c2d620'
     or (select md5(prosrc) from pg_proc where oid = 'public.dvf_market_trend_depcom_v1(text,text,integer,text,text)'::regprocedure) <> '9c30a17a816cf8ba4667d4e37cb85fc4' then
    raise exception 'DVF-SUITE-1 M5 retour : définitions restaurées différentes de celles du 12/12/2026';
  end if;
end $$;
delete from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M5';
commit;
