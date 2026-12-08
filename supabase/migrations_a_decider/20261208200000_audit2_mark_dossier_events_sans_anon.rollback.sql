-- AUDIT-PROD-2 / CORRECTIFS-AUDIT2-1 — Retour arrière de 20261208200000_audit2_mark_dossier_events_sans_anon.sql
-- (éditeur SQL, une fois). Rend EXECUTE à anon, comme avant (08/12/2026). PUBLIC n'avait pas EXECUTE avant : on ne le
-- lui rend pas. Rejouable.
begin;
set local lock_timeout = '5s';
grant execute on function public.mark_copilot_parcel_dossier_events_read(uuid) to anon;
commit;
