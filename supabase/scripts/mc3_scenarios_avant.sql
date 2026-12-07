-- =============================================================================
-- MISSION-CARTE-3 — Scénarios AVANT la grille 2026-12-b (grille 2026-12-a active) — base JETABLE uniquement
-- -----------------------------------------------------------------------------
-- Prouve qu'un module « bientôt » ne peut JAMAIS être enregistré ni débité, même si un devis falsifié le présente
-- comme disponible. Tout est annulé à la fin (ROLLBACK). Affiche « MC3_AVANT_OK ».
--   D=supabase/scripts/mc3_devis
--   psql -v ON_ERROR_STOP=1 -v devis_force="$(cat $D/devis_a_m17_force.json)" -v devis_b="$(cat $D/devis_b_dossier_banque.json)" -f supabase/scripts/mc3_scenarios_avant.sql
-- =============================================================================
select jsonb_set(:'devis_force'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_force,
       jsonb_set(:'devis_b'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_b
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

insert into auth.users (id) values ('00000000-0000-4000-8000-0000000003a0');
insert into public.credit_accounts (user_id, current_credits) values ('00000000-0000-4000-8000-0000000003a0', 2000)
  on conflict (user_id) do update set current_credits = excluded.current_credits;
insert into public.agent_missions (id, user_id, type, objectif, statut) values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-0000000003a0', 'mission_carte', 'Dossier banque (grille fermée)', 'devis');

select pg_temp.verifier((select version_grille from public.billing_catalogue_versions where active) = '2026-12-a', 'A0 grille 2026-12-a active');
select pg_temp.verifier((select statut_offre from public.v_billing_catalogue where genre = 'module_mission' and code = 'M17') = 'bientot', 'A0 M17 bientôt');
select pg_temp.verifier((select statut_offre from public.v_billing_catalogue where genre = 'module_mission' and code = 'M18') = 'bientot', 'A0 M18 bientôt');

set local role service_role;
-- A1. Devis falsifié (M17 présenté disponible, version et empreinte de la grille active) : refusé, M17 fermé.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000301', :'devis_force'), 'MODULE_INDISPONIBLE M17');
-- A2. Devis de la grille candidate : refusé tant qu'elle n'est pas active.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000301', :'devis_b'), 'CATALOGUE_DESYNCHRONISE');
reset role;
select pg_temp.verifier((select count(*) from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000301') = 0, 'A3 aucune ligne enregistrée');
select pg_temp.doit_echouer($$update public.agent_missions set statut = 'en_attente' where id = '00000000-0000-4000-8000-000000000301'$$, 'Devis de mission à la carte non enregistré');
select pg_temp.verifier((select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-0000000003a0') = 2000, 'A3 aucun jeton réservé ni débité');

select 'MC3_AVANT_OK' as resultat;
rollback;
