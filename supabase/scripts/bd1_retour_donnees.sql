-- BANQUE-DECLENCHEMENT-1, phase 3 — retour arrière AVEC un module en attente (base jetable) : il repasse « en_attente ».
-- Préparation COMMITÉE (pas de ROLLBACK) : à lancer sur la base jetable seulement, après la migration.
select jsonb_set(:'devis_db'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_db \gset
insert into auth.users (id) values ('00000000-0000-4000-8000-0000000005a0') on conflict do nothing;
insert into public.credit_accounts (user_id, current_credits) values ('00000000-0000-4000-8000-0000000005a0', 5000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;
insert into public.agent_missions (id, user_id, type, objectif, statut) values
  ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-0000000005a0', 'mission_carte', 'Retour', 'devis');
set role service_role;
select public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000511', :'devis_db'::jsonb) ->> 'total_jetons';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000005a0","role":"authenticated"}', false);
set role authenticated;
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000511')).statut;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
set role service_role;
select public.agent_mission_reserver('00000000-0000-4000-8000-000000000511') ->> 'jetons_reserves';
select (public.mission_module_attendre(id, 'Q')).statut from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000511' and module_code = 'M13';
