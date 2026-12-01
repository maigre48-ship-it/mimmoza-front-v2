-- Retour arrière de 20261201100400_projet_m7_usage_couts.sql.
-- Supprime usage_couts et tarifs_fournisseurs : les exporter d'abord si des lignes existent.
begin;
drop view if exists public.v_usage_couts_mois;
drop view if exists public.v_usage_couts_projet;
drop table if exists public.usage_couts;
drop table if exists public.tarifs_fournisseurs;
drop function if exists public._usage_couts_figer();
commit;
