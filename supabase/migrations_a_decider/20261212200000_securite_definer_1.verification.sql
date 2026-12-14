-- SECURITE-DEFINER-1 — VÉRIFICATION (lecture seule, à lancer dans l'éditeur SQL APRÈS la migration).
-- Chaque requête renvoie une colonne « ok » : tout doit être true. Aucune écriture.

-- 1. Les 22 fonctions fermées : ni anon ni authenticated, mais service_role oui.
select f.sig,
       not has_function_privilege('anon', f.sig::regprocedure, 'EXECUTE')          as anon_ferme,
       not has_function_privilege('authenticated', f.sig::regprocedure, 'EXECUTE') as authenticated_ferme,
       has_function_privilege('service_role', f.sig::regprocedure, 'EXECUTE')       as service_role_ouvert,
       (not has_function_privilege('anon', f.sig::regprocedure, 'EXECUTE')
        and not has_function_privilege('authenticated', f.sig::regprocedure, 'EXECUTE')
        and has_function_privilege('service_role', f.sig::regprocedure, 'EXECUTE')) as ok
from (values
  ('public.get_dvf_market_stats_commune(text,integer,text)'),
  ('public.get_population_trend(character varying,integer)'),
  ('public.get_smartscore_percentile(character varying,character varying,character varying,smallint,integer)'),
  ('public.get_parcelle_by_id(text)'),
  ('public.plu_get_for_parcelle_any(text)'),
  ('public.plu_get_for_parcelle_manual(text)'),
  ('public.get_plu_rules_for_geom_v1(text,json)'),
  ('public.get_plu_rules_for_geom_v1(text,jsonb)'),
  ('public.get_commune_centroid(text)'),
  ('public.get_loyer_estime(character varying,character varying,character varying)'),
  ('public.get_projections_omphale(character varying,character varying)'),
  ('public.get_reculs_for_parcel_geom_v1(text,jsonb)'),
  ('public.get_reculs_for_parcel_geom_v2(text,jsonb)'),
  ('public.get_reculs_for_parcel_geom_v2(text,jsonb,integer)'),
  ('public.get_sitadel_proches(double precision,double precision,character varying,integer,integer)'),
  ('public.count_unread_alerts(uuid)'),
  ('public.dismiss_alert(uuid,uuid)'),
  ('public.get_unread_alerts(uuid,integer)'),
  ('public.get_user_weights(uuid,character varying,character varying)'),
  ('public.mark_alerts_read(uuid,uuid[])'),
  ('public.save_user_weights(uuid,character varying,character varying,character varying,jsonb,boolean)'),
  ('public.copilot_get_balance()')
) as f(sig)
order by ok, 1;

-- 2. _revue_est_proprietaire : fermée à anon, ouverte à authenticated (politiques RLS de revue_commentaires / revue_liens).
select not has_function_privilege('anon', 'public._revue_est_proprietaire(uuid)', 'EXECUTE')
       and has_function_privilege('authenticated', 'public._revue_est_proprietaire(uuid)', 'EXECUTE') as ok;

-- 3. Fonctions qui DOIVENT rester ouvertes (appelées par le navigateur, le moteur ou une politique RLS).
select f.sig, f.role,
       has_function_privilege(f.role, f.sig::regprocedure, 'EXECUTE') as ok
from (values
  ('public.spend_credits(integer,text,text)', 'authenticated'),
  ('public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)', 'authenticated'),
  ('public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)', 'service_role'),
  ('public.moteur_job_avancer(uuid,text,integer,text)', 'authenticated'),
  ('public.unlock_project(text,text,text,integer)', 'authenticated'),
  ('public.debit_quick_analysis(text)', 'authenticated'),
  ('public.get_dvf_comps_v1(text,integer,text,integer,text,integer)', 'authenticated'),
  ('public.get_dvf_estimate_v3(text,numeric,integer,text,integer,text,integer)', 'authenticated'),
  ('public.is_current_user_admin()', 'authenticated'),
  ('public.is_org_member(uuid,text[])', 'authenticated'),
  ('public.moteur_bail_projet(uuid)', 'authenticated'),
  ('public.revue_lien_courant()', 'anon'),
  ('public._revue_job_courant()', 'anon'),
  ('public.revue_lien_info()', 'anon'),
  ('public.report_client_error(text,text,text,text,text,text,jsonb,text)', 'anon')
) as f(sig, role)
order by ok, 1;

-- 4. Les trois gardes sont en place (texte présent dans la définition).
select 'spend_credits' as fonction,
       position('SECURITE-DEFINER-1' in prosrc) > 0 and prosecdef as ok
  from pg_proc where oid = 'public.spend_credits(integer,text,text)'::regprocedure
union all
select 'apply_token_ledger_entry',
       position('motif reserve au serveur' in prosrc) > 0 and prosecdef
  from pg_proc where oid = 'public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)'::regprocedure
union all
select 'moteur_job_avancer',
       position('or not public.moteur_est_executant()' in prosrc) > 0 and prosecdef
  from pg_proc where oid = 'public.moteur_job_avancer(uuid,text,integer,text)'::regprocedure;

-- 5. Rien d'autre n'a bougé : ni les extensions, ni spatial_ref_sys.
select (select string_agg(extname || '@' || extnamespace::regnamespace::text, ', ' order by extname)
          from pg_extension where extname in ('postgis','pg_net','pg_trgm','unaccent')) as extensions,
       (select relrowsecurity from pg_class where oid = 'public.spatial_ref_sys'::regclass) = false as ok_spatial_ref_sys_inchange;
