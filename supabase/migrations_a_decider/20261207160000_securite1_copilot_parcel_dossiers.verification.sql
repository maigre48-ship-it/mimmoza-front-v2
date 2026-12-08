-- SÉCURITÉ-NETTOYAGE-1 — contrôles en LECTURE SEULE pour 20261207160000_securite1_copilot_parcel_dossiers.sql
-- Les deux requêtes peuvent être lancées à tout moment (avant l'application, la 2e renvoie des cases vides).

-- AVANT (attendu : 0 | 0 | 0)
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname in ('copilot_parcel_dossiers', 'copilot_parcel_dossier_events')) as tables,
       (select count(*) from pg_policy where polrelid::regclass::text like '%copilot_parcel_dossier%') as politiques,
       (select count(*) from pg_proc where proname = 'mark_copilot_parcel_dossier_events_read') as fonctions;

-- APRÈS (attendu : 2 | 5 | 1 | true | true | false | true | true)
-- exec_anon = true : privilèges par défaut du schéma public (EXECUTE accordé explicitement à anon sur toute
-- nouvelle fonction). Sans effet : la fonction ne touche que les lignes de auth.uid(), nul pour anon.
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname in ('copilot_parcel_dossiers', 'copilot_parcel_dossier_events')) as tables,
       (select count(*) from pg_policy where polrelid::regclass::text like '%copilot_parcel_dossier%') as politiques,
       (select count(*) from pg_proc where proname = 'mark_copilot_parcel_dossier_events_read') as fonctions,
       (select relrowsecurity from pg_class where oid = to_regclass('public.copilot_parcel_dossiers')) as rls_dossiers,
       (select relrowsecurity from pg_class where oid = to_regclass('public.copilot_parcel_dossier_events')) as rls_evenements,
       has_function_privilege('public', to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'execute') as exec_public,
       has_function_privilege('authenticated', to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'execute') as exec_authenticated,
       has_function_privilege('anon', to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)'), 'execute') as exec_anon;
