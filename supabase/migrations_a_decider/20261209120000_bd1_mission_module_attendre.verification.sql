-- Vérification (lecture seule) de 20261209120000_bd1_mission_module_attendre.sql.
-- Attendu : 1 ligne « fonction présente » ; service_role peut l'exécuter ; anon et authenticated NON.
select 'fonction présente' as controle, count(*) as n
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'mission_module_attendre';
select r.rolname, has_function_privilege(r.rolname, 'public.mission_module_attendre(uuid, text)', 'execute') as peut_executer
  from pg_roles r where r.rolname in ('service_role', 'anon', 'authenticated') order by 1;
-- Modules actuellement en attente (mission à la carte) :
select m.id as mission, m.statut as statut_mission, mm.module_code, mm.statut, mm.demarre_le, mm.jetons_debites, mm.jetons_rembourses
  from public.agent_mission_modules mm join public.agent_missions m on m.id = mm.mission_id
 where mm.statut = 'attente_utilisateur' order by m.cree_le desc limit 20;
