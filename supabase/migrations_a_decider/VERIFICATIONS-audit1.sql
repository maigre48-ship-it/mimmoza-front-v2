-- SÉCURITÉ-NETTOYAGE-1 — contrôles en LECTURE SEULE des 4 migrations « audit1 » (avant / après).

-- 1. Balayage des réservations — AVANT : réservations qu'il rembourserait (attendu le 07/12 : 0 | 0 | null)
select count(*) n, coalesce(sum(amount), 0) jetons, min(created_at) plus_ancienne
from public.copilot_reservations where status = 'reserved' and created_at < now() - interval '2 hours';
-- APRÈS : fonction réservée au serveur, tâche planifiée (attendu : false | false | true | 1)
select has_function_privilege('anon', 'public.copilot_reservations_balayer_orphelines(interval,integer)', 'execute') anon,
       has_function_privilege('authenticated', 'public.copilot_reservations_balayer_orphelines(interval,integer)', 'execute') authenticated,
       has_function_privilege('service_role', 'public.copilot_reservations_balayer_orphelines(interval,integer)', 'execute') service_role,
       (select count(*) from cron.job where jobname = 'copilot-reservations-orphelines') taches;
-- Puis, 15 min plus tard : select status, return_message, start_time from cron.job_run_details
--   where jobid = (select jobid from cron.job where jobname = 'copilot-reservations-orphelines') order by start_time desc limit 3;

-- 2. Index en double — AVANT : 17 ; APRÈS : 0
select count(*) from pg_class where relkind = 'i' and relnamespace = 'public'::regnamespace and relname in (
 'admin_users_email_idx','agent_missions_projet_idx','idx_api_cache_expires','idx_dvf_geo_geom_gist','insee_socioeco_communes_dept_idx',
 'idx_insee_socioeco_code_commune','idx_socioeco_code_commune','insee_socioeco_communes_code_idx','insee_socioeco_communes_uk',
 'listings_canonical_canonical_key_idx','idx_sne_departement','org_member_unique','plu_zonages_geom_gix',
 'plu_zone_rules_normalized_commune_zone_idx','plu_zone_rules_normalized_document_id_idx','ux_plu_zone_rules_norm_document_zone',
 'projects_organisation_id_idx');

-- 3. Bucket visites — AVANT : null ; APRÈS : 20971520 ; plus gros objet actuel (07/12 : 8 846 830 octets, 0 au-delà de 20 Mo)
select file_size_limit, (select max((metadata->>'size')::bigint) from storage.objects where bucket_id = 'visites') max_octets
from storage.buckets where id = 'visites';

-- 4. maires_rne — AVANT : anon/true, roles {authenticated,anon} ; APRÈS : anon_select false, anon_truncate false, roles {authenticated}
select has_table_privilege('anon', 'public.maires_rne', 'select') anon_select,
       has_table_privilege('anon', 'public.maires_rne', 'truncate') anon_truncate,
       has_table_privilege('authenticated', 'public.maires_rne', 'select') authenticated_select,
       (select array(select rolname from pg_roles where oid = any(polroles) order by rolname) from pg_policy
         where polrelid = 'public.maires_rne'::regclass and polname = 'maires_rne_read_all') roles;
