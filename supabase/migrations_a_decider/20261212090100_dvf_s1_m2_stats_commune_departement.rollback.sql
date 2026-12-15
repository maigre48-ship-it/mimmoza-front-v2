-- DVF-SUITE-1 / M2 — RETOUR ARRIÈRE de 20261212090100_dvf_s1_m2_stats_commune_departement.sql.
-- Restaure le texte EXACT d'origine (sauvegardé par M2 dans dvf_suite_1_sauvegarde_fonctions) des deux fonctions
-- remplacées et supprime la surcharge AJOUTÉE par M2 (rien d'antérieur n'est supprimé). Droits inchangés
-- (CREATE OR REPLACE les conserve). Durée < 1 s. ⚠ banque-market-v1 retrouve ses défauts (0 vente / plantage round).
-- Si une fonction Edge appelle déjà la surcharge (clé p_code_departement), la modifier AVANT ce retour arrière.
begin;
set local lock_timeout = '10s';
-- les définitions d'origine sont rejouées telles quelles (certaines visent des objets disparus : *_depcom_v1)
set local check_function_bodies = off;
do $$
declare r record; n int := 0;
begin
  for r in select signature, definition from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M2' loop
    execute r.definition;
    n := n + 1;
  end loop;
  if n <> 2 then
    raise exception 'DVF-SUITE-1 M2 retour : % définition(s) sauvegardée(s) au lieu de 2 — rien n''est restauré', n;
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'public.get_dvf_market_stats_commune(text,integer,text)'::regprocedure) <> '4b454c153101c12ee28a85954ae8fbd3'
     or (select md5(prosrc) from pg_proc where oid = 'public.dvf_market_trend_commune_v1(text,integer,text,text)'::regprocedure) <> 'f045999b5b3031a2bb5d1b8887120a35' then
    raise exception 'DVF-SUITE-1 M2 retour : les définitions restaurées ne sont pas identiques à celles du 12/12/2026';
  end if;
end $$;
drop function if exists public.get_dvf_market_stats_commune(text, text, integer, text);
delete from public.dvf_suite_1_sauvegarde_fonctions where migration = 'M2';
notify pgrst, 'reload schema';
commit;
