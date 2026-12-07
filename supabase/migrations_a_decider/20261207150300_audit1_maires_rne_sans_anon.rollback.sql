-- AUDIT-PROD-1 / SÉCURITÉ-NETTOYAGE-1 — retour arrière de 20261207150300_audit1_maires_rne_sans_anon.sql
-- Rend à anon les privilèges relevés le 07/12/2026 et la politique d'origine (anon, authenticated).
grant select, insert, update, delete, truncate, references, trigger on public.maires_rne to anon;
alter policy maires_rne_read_all on public.maires_rne to anon, authenticated;
