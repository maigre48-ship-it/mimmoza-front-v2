-- =============================================================================
-- MISSION-CARTE-3 — Scénarios APRÈS la grille 2026-12-b (M17 / M18 ouverts) — base JETABLE uniquement
-- -----------------------------------------------------------------------------
-- Devis, réservation, débit au livrable, échec remboursé, cascade, clôture, pour le dossier banque (M17) et la
-- brochure (M18) ; ancien devis refusé ; M14 toujours fermé ; grille figée. Tout est annulé (ROLLBACK).
-- Affiche « MC3_SCENARIOS_OK ».
--   D=supabase/scripts/mc3_devis
--   psql -v ON_ERROR_STOP=1 -v devis_db="$(cat $D/devis_b_dossier_banque.json)" -v devis_br="$(cat $D/devis_b_brochure.json)" \
--        -v devis_a="$(cat supabase/scripts/mc0_devis/devis_faisabilite.json)" -f supabase/scripts/mc3_scenarios.sql
-- =============================================================================
select jsonb_set(:'devis_db'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_db,
       jsonb_set(:'devis_br'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_br,
       jsonb_set(:'devis_a'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_a
\gset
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
create function pg_temp.solde() returns integer language sql as $$
  select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-0000000003a0' $$;
create function pg_temp.livrer(p_code text, p_mission uuid) returns integer language plpgsql as $$
begin
  perform public.mission_module_demarrer(pg_temp.module(p_code, p_mission));
  perform public.mission_module_marquer_visible(pg_temp.module(p_code, p_mission));
  return (public.mission_module_terminer(pg_temp.module(p_code, p_mission), 'livre', array[gen_random_uuid()]) ->> 'jetons_debites')::int;
end $$;

insert into auth.users (id) values ('00000000-0000-4000-8000-0000000003a0');
insert into public.credit_accounts (user_id, current_credits) values ('00000000-0000-4000-8000-0000000003a0', 2000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;
insert into public.agent_missions (id, user_id, type, objectif, statut) values
  ('00000000-0000-4000-8000-000000000311', '00000000-0000-4000-8000-0000000003a0', 'mission_carte', 'Dossier banque', 'devis'),
  ('00000000-0000-4000-8000-000000000312', '00000000-0000-4000-8000-0000000003a0', 'mission_carte', 'Brochure', 'devis'),
  ('00000000-0000-4000-8000-000000000313', '00000000-0000-4000-8000-0000000003a0', 'mission_carte', 'Ancien devis', 'devis');

-- B0. Grille 2026-12-b active, M17 / M18 ouverts, M14 toujours fermé ; lecture publique.
set local role anon;
select pg_temp.verifier((select count(*) from public.v_billing_catalogue) = 51, 'B0 51 lignes lisibles');
select pg_temp.verifier((select string_agg(code || ':' || statut_offre, ',' order by code) from public.v_billing_catalogue
                          where genre = 'module_mission' and code in ('M14', 'M17', 'M18')) = 'M14:bientot,M17:disponible,M18:disponible', 'B0 statuts');
reset role;

set local role service_role;
-- B1. Un devis de l'ancienne grille est refusé (configurateur affiché avant l'activation) : rien d'enregistré.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000313', :'devis_a'), 'CATALOGUE_DESYNCHRONISE');
select pg_temp.verifier((select count(*) from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000313') = 0, 'B1 aucune ligne');
-- B2. Dossier banque : 7 lignes (pack Faisabilité + M17), prix revérifiés par la base, dépendances exigées présentes.
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000311', :'devis_db'::jsonb) ->> 'total_jetons')::int = 1190, 'B2 devis enregistré 1190');
select pg_temp.verifier((select tarif = 'inclus' and prix_jetons = 0 and depend_de @> array['M13', 'M05', 'M03', 'M04'] and version_grille = '2026-12-b'
                           from public.agent_mission_modules where id = pg_temp.module('M17', '00000000-0000-4000-8000-000000000311')), 'B2 ligne M17');
-- Falsification : le même devis privé de M13 (dépendance exigée) est refusé.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)', '00000000-0000-4000-8000-000000000313',
         jsonb_set(:'devis_db'::jsonb, '{lignes}', (select jsonb_agg(e) from jsonb_array_elements(:'devis_db'::jsonb -> 'lignes') e where e ->> 'code' <> 'M13'))), 'DEPENDANCE_MANQUANTE M17 demande M13');
-- Falsification : M17 facturé autrement que la grille (prix de la grille 2026-12-a) refusé.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)', '00000000-0000-4000-8000-000000000313',
         (select jsonb_set(:'devis_db'::jsonb, '{lignes}', jsonb_agg(case when e ->> 'code' = 'M17' then e || '{"prix_base_jetons":990,"prix_jetons":990,"tarif":"plein"}'::jsonb else e end))
            from jsonb_array_elements(:'devis_db'::jsonb -> 'lignes') e)), 'PRIX_INCORRECT M17');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a0","role":"authenticated"}', true);
set local role authenticated;
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000311')).statut;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.verifier((public.agent_mission_reserver('00000000-0000-4000-8000-000000000311') ->> 'jetons_reserves')::int = 1190, 'B2 réservation 1190');
select pg_temp.verifier(pg_temp.solde() = 810, 'B2 solde après réservation');
-- M17 ne démarre pas avant ses amonts.
select pg_temp.doit_echouer(format('select public.mission_module_demarrer(%L)', pg_temp.module('M17', '00000000-0000-4000-8000-000000000311')), 'AMONT_NON_LIVRE');
select pg_temp.verifier(pg_temp.livrer('M01', '00000000-0000-4000-8000-000000000311') = 71, 'B2 M01');
select pg_temp.verifier(pg_temp.livrer('M03', '00000000-0000-4000-8000-000000000311') = 151, 'B2 M03');
select pg_temp.verifier(pg_temp.livrer('M04', '00000000-0000-4000-8000-000000000311') = 40, 'B2 M04');
select pg_temp.verifier(pg_temp.livrer('M05', '00000000-0000-4000-8000-000000000311') = 230, 'B2 M05');
select pg_temp.verifier(pg_temp.livrer('M06', '00000000-0000-4000-8000-000000000311') = 389, 'B2 M06');
select pg_temp.verifier(pg_temp.livrer('M13', '00000000-0000-4000-8000-000000000311') = 309, 'B2 M13');
select pg_temp.verifier(pg_temp.livrer('M17', '00000000-0000-4000-8000-000000000311') = 0, 'B2 M17 livré, inclus : 0 débité');
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000311');
select pg_temp.verifier((select jetons_consommes from public.agent_missions where id = '00000000-0000-4000-8000-000000000311') = 1190, 'B2 consommé 1190');
select pg_temp.verifier(pg_temp.solde() = 810, 'B2 solde final 2000 - 1190');
select pg_temp.verifier((select statut from public.agent_missions where id = '00000000-0000-4000-8000-000000000311') = 'terminee', 'B2 mission terminée');

-- B3. Brochure : M06 en panne SANS résultat visible → remboursé ; M18 (non démarré, dépend de M06) retiré.
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000312', :'devis_br'::jsonb) ->> 'total_jetons')::int = 770, 'B3 devis 770');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000003a0","role":"authenticated"}', true);
set local role authenticated;
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000312')).statut;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.verifier((public.agent_mission_reserver('00000000-0000-4000-8000-000000000312') ->> 'jetons_reserves')::int = 770, 'B3 réservation 770');
select pg_temp.verifier(pg_temp.livrer('M01', '00000000-0000-4000-8000-000000000312') = 90, 'B3 M01 (hors pack) 90');
select pg_temp.verifier(pg_temp.livrer('M03', '00000000-0000-4000-8000-000000000312') = 190, 'B3 M03 190');
select public.mission_module_demarrer(pg_temp.module('M06', '00000000-0000-4000-8000-000000000312'));
select pg_temp.verifier((public.mission_module_terminer(pg_temp.module('M06', '00000000-0000-4000-8000-000000000312'), 'echec', '{}', 'enveloppe non calculée') ->> 'statut') = 'rembourse', 'B3 M06 remboursé');
select pg_temp.verifier((select statut = 'retire' and jetons_debites = 0 from public.agent_mission_modules where id = pg_temp.module('M18', '00000000-0000-4000-8000-000000000312')), 'B3 M18 retiré (cascade)');
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000312');
select pg_temp.verifier((select jetons_consommes from public.agent_missions where id = '00000000-0000-4000-8000-000000000312') = 280, 'B3 consommé 90 + 190');
select pg_temp.verifier(pg_temp.solde() = 530, 'B3 solde 810 - 280 (490 du M06 rendus)');

-- B4. Grille 2026-12-b figée.
reset role;
select pg_temp.doit_echouer($$update public.billing_catalogue set prix_ht_eur = 99 where version_grille = '2026-12-b' and code = 'M17'$$, 'grille publiée ne se modifie pas');

select 'MC3_SCENARIOS_OK' as resultat;
rollback;
