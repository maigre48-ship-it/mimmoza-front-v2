-- Retour arrière de 20261211140000_maquettes_3d_amenagement.sql (MAQUETTE-SAUVEGARDE). Supprime la table et ses données.
begin;
drop table if exists public.maquettes_3d;
commit;
