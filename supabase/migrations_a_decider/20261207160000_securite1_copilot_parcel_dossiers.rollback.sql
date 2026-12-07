-- SÉCURITÉ-NETTOYAGE-1 — retour arrière de 20261207160000_securite1_copilot_parcel_dossiers.sql
-- ⚠ Supprime les dossiers parcellaires et leurs événements enregistrés depuis l'application (perte de données).
-- Contrôle préalable (lecture seule) : select count(*) from public.copilot_parcel_dossiers;
drop function if exists public.mark_copilot_parcel_dossier_events_read(uuid);
drop table if exists public.copilot_parcel_dossier_events;   -- politiques et index supprimés avec la table
drop table if exists public.copilot_parcel_dossiers;
