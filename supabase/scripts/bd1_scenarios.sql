-- =============================================================================
-- BANQUE-DECLENCHEMENT-1, phase 3 — scénarios de mission_module_attendre (migration à décider), base JETABLE.
-- Dossier banque (pack Faisabilité + M17, grille 2026-12-b) : M01..M06 livrés ; M13 et M17 mis EN ATTENTE ; aucun
-- débit ni remboursement ; garde-fous ; puis (A) reprise → M13 et M17 livrés et débités au forfait, ou (B) clôture
-- sans réponse → M13 et M17 remboursés. Tout est annulé (ROLLBACK). Affiche « BD1_SCENARIOS_OK ».
-- =============================================================================
select jsonb_set(:'devis_db'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_db \gset
begin;
create function pg_temp.verifier(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ECHEC %', msg; end if; end $$;
create function pg_temp.doit_echouer(sql text, motif text) returns void language plpgsql as $$
begin
  begin execute sql;
  exception when others then
    if sqlerrm not like '%' || motif || '%' then raise exception 'ECHEC motif inattendu pour « % » : % (attendu %)', sql, sqlerrm, motif; end if;
    return;
  end;
  raise exception 'ECHEC attendu (%), mais réussi : %', motif, sql;
end $$;
create function pg_temp.module(p_code text, p_mission uuid) returns uuid language sql as $$
  select id from public.agent_mission_modules where mission_id = p_mission and module_code = p_code $$;
create function pg_temp.etat(p_code text, p_mission uuid) returns text language sql as $$
  select statut || '|' || jetons_debites || '|' || jetons_rembourses from public.agent_mission_modules where mission_id = p_mission and module_code = p_code $$;
create function pg_temp.solde() returns integer language sql as $$
  select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-0000000004a0' $$;
create function pg_temp.livrer(p_code text, p_mission uuid) returns integer language plpgsql as $$
begin
  perform public.mission_module_demarrer(pg_temp.module(p_code, p_mission));
  perform public.mission_module_marquer_visible(pg_temp.module(p_code, p_mission));
  return (public.mission_module_terminer(pg_temp.module(p_code, p_mission), 'livre', array[gen_random_uuid()]) ->> 'jetons_debites')::int;
end $$;
create function pg_temp.preparer(p_mission uuid) returns void language plpgsql as $$
begin
  perform public.mission_carte_enregistrer_devis(p_mission, current_setting('bd1.devis')::jsonb);
end $$;

insert into auth.users (id) values ('00000000-0000-4000-8000-0000000004a0');
insert into public.credit_accounts (user_id, current_credits) values ('00000000-0000-4000-8000-0000000004a0', 5000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;
insert into public.agent_missions (id, user_id, type, objectif, statut) values
  ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-0000000004a0', 'mission_carte', 'Reprise', 'devis'),
  ('00000000-0000-4000-8000-000000000412', '00000000-0000-4000-8000-0000000004a0', 'mission_carte', 'Abandon', 'devis');
select set_config('bd1.devis', :'devis_db', true);

-- Mission A : devis, validation (utilisateur), réservation, amonts livrés.
set local role service_role;
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000411', :'devis_db'::jsonb) ->> 'total_jetons')::int = 1190, 'A devis 1190');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000004a0","role":"authenticated"}', true);
set local role authenticated;
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000411')).statut;
-- Un client authentifié ne peut PAS appeler la fonction.
select pg_temp.doit_echouer(format('select public.mission_module_attendre(%L, %L)', pg_temp.module('M13', '00000000-0000-4000-8000-000000000411'), 'x'), 'permission denied');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
-- Avant réservation : refusée.
select pg_temp.doit_echouer(format('select public.mission_module_attendre(%L, %L)', pg_temp.module('M13', '00000000-0000-4000-8000-000000000411'), 'x'), 'MISSION_NON_RESERVEE');
select pg_temp.verifier((public.agent_mission_reserver('00000000-0000-4000-8000-000000000411') ->> 'jetons_reserves')::int = 1190, 'A réservation');
select pg_temp.verifier(pg_temp.solde() = 3810, 'A solde après réservation');
select pg_temp.livrer(c, '00000000-0000-4000-8000-000000000411') from unnest(array['M01', 'M03', 'M04', 'M05', 'M06']) c;
-- Mise en attente : M13 et M17 (non démarrés) → attente_utilisateur ; aucun débit, aucun remboursement ; idempotente.
select public.mission_module_attendre(pg_temp.module('M13', '00000000-0000-4000-8000-000000000411'), 'Précisez le projet');
select public.mission_module_attendre(pg_temp.module('M17', '00000000-0000-4000-8000-000000000411'), 'Précisez le projet');
select public.mission_module_attendre(pg_temp.module('M13', '00000000-0000-4000-8000-000000000411'), 'Précisez le projet');
select pg_temp.verifier(pg_temp.etat('M13', '00000000-0000-4000-8000-000000000411') = 'attente_utilisateur|0|0', 'A M13 en attente');
select pg_temp.verifier(pg_temp.etat('M17', '00000000-0000-4000-8000-000000000411') = 'attente_utilisateur|0|0', 'A M17 en attente');
select pg_temp.verifier((select raison from public.agent_mission_modules where id = pg_temp.module('M13', '00000000-0000-4000-8000-000000000411')) = 'Précisez le projet', 'A raison = question');
select pg_temp.verifier((select demarre_le is null from public.agent_mission_modules where id = pg_temp.module('M13', '00000000-0000-4000-8000-000000000411')), 'A M13 non démarré');
-- Un module livré ne peut pas être mis en attente.
select pg_temp.doit_echouer(format('select public.mission_module_attendre(%L, %L)', pg_temp.module('M06', '00000000-0000-4000-8000-000000000411'), 'x'), 'MODULE_DEJA_DEMARRE');
-- Mission en attente (mécanisme agent autonome) ; la fonction reste utilisable ; le solde n'a pas bougé depuis les livraisons.
update public.agent_missions set statut = 'attente_utilisateur', question_en_attente = 'Précisez le projet', bail_jusqu_a = null where id = '00000000-0000-4000-8000-000000000411';
select pg_temp.verifier(pg_temp.solde() = 3810, 'A solde inchangé pendant l''attente');
-- Reprise : mission en_cours, M13 démarre depuis attente_utilisateur, puis M17 ; débits au forfait.
update public.agent_missions set statut = 'en_cours', question_en_attente = null where id = '00000000-0000-4000-8000-000000000411';
select pg_temp.verifier(pg_temp.livrer('M13', '00000000-0000-4000-8000-000000000411') = 309, 'A M13 livré 309');
select pg_temp.verifier(pg_temp.livrer('M17', '00000000-0000-4000-8000-000000000411') = 0, 'A M17 livré (inclus)');
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000411', null);
select pg_temp.verifier((select statut || '|' || jetons_consommes from public.agent_missions where id = '00000000-0000-4000-8000-000000000411') = 'terminee|1190', 'A close, 1190 consommés');
select pg_temp.verifier(pg_temp.solde() = 3810, 'A solde final (rien rendu : tout livré)');

-- Mission B : même parcours, mise en attente, puis clôture SANS réponse (tick après 72 h) → M13 et M17 remboursés.
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000412', :'devis_db'::jsonb) ->> 'total_jetons')::int = 1190, 'B devis');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000004a0","role":"authenticated"}', true);
set local role authenticated;
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000412')).statut;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.verifier((public.agent_mission_reserver('00000000-0000-4000-8000-000000000412') ->> 'jetons_reserves')::int = 1190, 'B réservation');
select pg_temp.livrer(c, '00000000-0000-4000-8000-000000000412') from unnest(array['M01', 'M03', 'M04', 'M05', 'M06']) c;
select public.mission_module_attendre(pg_temp.module(c, '00000000-0000-4000-8000-000000000412'), 'Prix HT ?') from unnest(array['M13', 'M17']) c;
update public.agent_missions set statut = 'attente_utilisateur', question_en_attente = 'Prix HT ?', bail_jusqu_a = null where id = '00000000-0000-4000-8000-000000000412';
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000412', null);
select pg_temp.verifier(pg_temp.etat('M13', '00000000-0000-4000-8000-000000000412') = 'rembourse|0|309', 'B M13 remboursé');
select pg_temp.verifier(split_part(pg_temp.etat('M17', '00000000-0000-4000-8000-000000000412'), '|', 2) = '0', 'B M17 non débité');
select pg_temp.verifier((select jetons_consommes from public.agent_missions where id = '00000000-0000-4000-8000-000000000412') = 881, 'B 881 consommés (M01..M06)');
select pg_temp.verifier(pg_temp.solde() = 3810 - 881 + 0, 'B solde : 309 rendus');
select 'BD1_SCENARIOS_OK';
rollback;
