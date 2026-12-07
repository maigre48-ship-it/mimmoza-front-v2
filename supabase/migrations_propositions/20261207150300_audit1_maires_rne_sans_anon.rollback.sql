-- AUDIT-PROD-1 — retour arrière de 20261207150300_audit1_maires_rne_sans_anon.sql
grant select on public.maires_rne to anon;
alter policy maires_rne_read_all on public.maires_rne to anon, authenticated;
