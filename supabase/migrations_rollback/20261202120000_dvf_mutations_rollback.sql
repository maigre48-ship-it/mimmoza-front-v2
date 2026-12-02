-- =============================================================================
-- Retour arrière de 20261202120000_dvf_mutations (DVF-IMPORT-1).
-- Supprime UNIQUEMENT ce que la migration a créé : les 5 fonctions, public.dvf_mutations (et ses partitions,
-- donc TOUTES les mutations importées) et public.dvf_imports. Aucune autre table dvf_* n'est touchée
-- (dvf_2025_s1, dvf_prix_m2, dvf_geo… restent intactes).
-- Après exécution, l'espace disque est rendu à PostgreSQL mais le disque PROVISIONNÉ de Supabase ne rétrécit pas
-- tout seul (voir le journal DVF-IMPORT-1, § 3).
-- =============================================================================
drop function if exists public.dvf_mutations_rayon(double precision, double precision, integer, date, date, text[], text[], integer);
drop function if exists public.dvf_couverture(text[], integer, integer);
drop function if exists public.dvf_cles_lot(text, integer, uuid, integer);
drop function if exists public.dvf_supprimer_cles(text, integer, uuid[]);
drop function if exists public.dvf_comptages(text);
drop table if exists public.dvf_mutations;   -- emporte les partitions dvf_mutations_2019 … _2030 et _autres
drop table if exists public.dvf_imports;
