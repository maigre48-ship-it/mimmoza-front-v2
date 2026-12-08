-- AUDIT-PROD-2 / CORRECTIFS-AUDIT2-1 — Vérification (SELECT seulement) avant / après
-- 20261208200000_audit2_mark_dossier_events_sans_anon.sql.
-- AVANT (relevé du 08/12/2026) : anon = true, authenticated = true, service_role = true, public = false,
--   acl = {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}.
-- APRÈS : anon = false, authenticated = true, service_role = true, public = false,
--   acl = {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}.
select
  to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)')                                         as fonction,
  has_function_privilege('anon',          to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'EXECUTE') as anon,
  has_function_privilege('authenticated', to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'EXECUTE') as authenticated,
  has_function_privilege('service_role',  to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'EXECUTE') as service_role,
  has_function_privilege('public',        to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'EXECUTE') as public,
  (select proacl::text from pg_proc where oid = to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)')) as acl;
