-- =============================================================================
-- MC-0 — Scénarios de facturation de la mission à la carte (script de TEST, base JETABLE uniquement)
-- -----------------------------------------------------------------------------
-- ⚠️ À lancer sur une base locale ou de préproduction APRÈS la migration 20261201120000, JAMAIS en production :
-- il crée deux utilisateurs fictifs, des comptes de jetons et des missions, puis annule tout (ROLLBACK final).
--
--   D=supabase/scripts/mc0_devis
--   psql -v ON_ERROR_STOP=1 -v devis="$(cat $D/devis_faisabilite.json)" -v devis_faux="$(cat $D/devis_falsifie.json)" \
--        -v devis_m04="$(cat $D/devis_m04.json)" -f supabase/scripts/mc0_scenarios.sql
--
-- Les trois devis JSON sont produits par calculerDevisMission() (_shared/billing/mission.ts), le même calcul que
-- l'orchestrateur ; mission_carte_enregistrer_devis les revérifie contre billing_catalogue.
-- Chaque vérification lève une exception « ECHEC … » ; le script affiche « MC0_SCENARIOS_OK » à la fin.
-- =============================================================================

-- Les devis figés dans supabase/scripts/mc0_devis/ ont expiré : on repousse leur échéance d'une heure.
select jsonb_set(:'devis'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis,
       jsonb_set(:'devis_faux'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_faux,
       jsonb_set(:'devis_m04'::jsonb, '{expire_le}', to_jsonb((now() + interval '1 hour')::text))::text as devis_m04
\gset

begin;

create function pg_temp.verifier(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ECHEC %', msg; end if;
end $$;

create function pg_temp.doit_echouer(sql text, motif text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm not like '%' || motif || '%' then
      raise exception 'ECHEC motif inattendu pour « % » : % (attendu %)', sql, sqlerrm, motif;
    end if;
    return;
  end;
  raise exception 'ECHEC attendu (%), mais réussi : %', motif, sql;
end $$;

create function pg_temp.module(p_code text, p_mission uuid default '00000000-0000-4000-8000-000000000001')
returns uuid language sql as $$
  select id from public.agent_mission_modules where mission_id = p_mission and module_code = p_code $$;

-- Données fictives ----------------------------------------------------------
insert into auth.users (id) values ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b');
insert into public.credit_accounts (user_id, current_credits) values
  ('00000000-0000-4000-8000-00000000000a', 2000), ('00000000-0000-4000-8000-00000000000b', 100)
  on conflict (user_id) do update set current_credits = excluded.current_credits;
insert into public.agent_missions (id, user_id, type, objectif, statut) values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', 'mission_carte', 'Pack Faisabilité', 'devis'),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000a', 'mission_carte', 'Seconde mission', 'devis'),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-00000000000a', 'conception', 'Mission classique', 'devis'),
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-00000000000b', 'mission_carte', 'Plafond', 'devis');

-- S1. Devis : prix falsifié refusé, devis exact enregistré, second appel idempotent -----------------------
set local role service_role;
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000001', :'devis_faux'), 'PRIX_INCORRECT');
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000003', :'devis'), 'MISSION_PAS_A_LA_CARTE');
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000001', :'devis'::jsonb) ->> 'total_jetons')::int = 1190,
                        'S1 total du pack Faisabilité = 1 190 jetons');
select pg_temp.verifier((public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000001', :'devis'::jsonb) ->> 'deja_enregistre')::boolean,
                        'S1 second enregistrement idempotent');
select pg_temp.verifier((select sum(prix_jetons) from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000001') = 1190,
                        'S1 somme des forfaits = devis');
select pg_temp.verifier((select count(*) from public.agent_mission_modules where pack_code = 'faisabilite') = 6, 'S1 six lignes au pack');
-- Catalogue désynchronisé : empreinte modifiée → refus.
select pg_temp.doit_echouer(format('select public.mission_carte_enregistrer_devis(%L, %L::jsonb)',
         '00000000-0000-4000-8000-000000000002', jsonb_set(:'devis'::jsonb, '{empreinte_catalogue}', '"ffffffff"')), 'CATALOGUE_DESYNCHRONISE');
-- D-MC8 : aucun débit à l'étape sur une mission à la carte.
select pg_temp.doit_echouer($$select public.agent_mission_debiter('00000000-0000-4000-8000-000000000001', 1, 5, 0)$$, 'D-MC8');
reset role;

-- S2. Confirmation par l'utilisateur, réservation --------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.doit_echouer($$select public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000001', '{}'::jsonb)$$, 'permission denied');
select pg_temp.doit_echouer($$insert into public.agent_mission_modules (mission_id, user_id, version_grille, module_code, ordre, niveau, origine, tarif, prix_base_jetons, prix_jetons)
  values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a', '2026-12-a', 'M19', 9, 0, 'coche', 'plein', 0, 0)$$, 'permission denied');
select pg_temp.doit_echouer($$update public.credit_packs set price_eur = 0$$, 'permission denied');
select (public.agent_mission_valider_devis('00000000-0000-4000-8000-000000000001')).statut;
select pg_temp.verifier((select count(*) from public.agent_mission_modules) = 6, 'S2 le propriétaire lit ses 6 lignes');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.verifier((select count(*) from public.agent_mission_modules) = 0, 'S2 un autre compte ne lit aucune ligne (RLS)');
reset role;
set local role anon;
select pg_temp.verifier((select count(*) from public.v_billing_catalogue) = 51, 'S2 catalogue lisible publiquement (51 lignes)');
select pg_temp.verifier((select count(*) from public.credit_packs) = 4, 'S2 seuls les 4 nouveaux packs sont visibles (actifs)');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select pg_temp.verifier((public.agent_mission_reserver('00000000-0000-4000-8000-000000000001') ->> 'jetons_reserves')::int = 1190, 'S2 réservation = devis');
select pg_temp.verifier((select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-00000000000a') = 810, 'S2 solde après réservation 2000 - 1190');

-- S3. Une seule mission à la carte active par compte (D-MC3) ------------------------------------------------
select public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000002', :'devis_m04'::jsonb);
select public.mission_carte_enregistrer_devis('00000000-0000-4000-8000-000000000004', :'devis_m04'::jsonb);
select pg_temp.doit_echouer($$update public.agent_missions set statut = 'en_attente' where id = '00000000-0000-4000-8000-000000000002'$$, 'agent_missions_carte_active_uidx');

-- S4. Livrable vérifié → débité ; pas de « livré » sans artefact ; pas de démarrage avant l'amont ----------
select pg_temp.doit_echouer(format('select public.mission_module_demarrer(%L)', pg_temp.module('M03')), 'AMONT_NON_LIVRE');
select public.mission_module_demarrer(pg_temp.module('M01'));
select pg_temp.doit_echouer(format('select public.mission_module_terminer(%L, %L)', pg_temp.module('M01'), 'livre'), 'LIVRE_SANS_ARTEFACT');
select pg_temp.verifier((public.mission_module_terminer(pg_temp.module('M01'), 'livre', array[gen_random_uuid()]) ->> 'jetons_debites')::int = 71, 'S4 M01 livré : forfait 71 débité');
select pg_temp.verifier((public.mission_module_terminer(pg_temp.module('M01'), 'livre', array[gen_random_uuid()]) ->> 'deja_regle')::boolean, 'S4 terminer idempotent');

-- S5. Règle d'Albé : résultat partiel VISIBLE puis échec → pas de remboursement ; dépendants non démarrés remboursés
select public.mission_module_demarrer(pg_temp.module('M03'));
select pg_temp.verifier(public.mission_module_marquer_visible(pg_temp.module('M03')) is not null, 'S5 M03 marqué visible');
select pg_temp.verifier((public.mission_module_terminer(pg_temp.module('M03'), 'echec', '{}', 'Règlement illisible') ->> 'jetons_debites')::int = 151,
                        'S5 M03 en échec MAIS visible : 151 débités, aucun remboursement');
select pg_temp.verifier((select statut from public.agent_mission_modules where id = pg_temp.module('M06')) = 'retire'
                        and (select jetons_rembourses from public.agent_mission_modules where id = pg_temp.module('M06')) = 389,
                        'S5 M06 (dépend de M03, non démarré) retiré et remboursé');
select pg_temp.verifier((select statut from public.agent_mission_modules where id = pg_temp.module('M13')) = 'retire', 'S5 M13 (dépend de M06) retiré, en cascade');
-- Un module réglé est figé : une écriture directe qui tenterait de le « rembourser » est sans effet.
update public.agent_mission_modules set jetons_debites = 0, jetons_rembourses = 151, statut = 'rembourse' where id = pg_temp.module('M03');
select pg_temp.verifier((select statut = 'echec' and jetons_debites = 151 and jetons_rembourses = 0 from public.agent_mission_modules where id = pg_temp.module('M03')),
                        'S5 ligne réglée figée');
-- Et la CONTRAINTE interdit de rembourser un module non réglé dont un résultat a été visible.
select public.mission_module_demarrer(pg_temp.module('M05'));
select public.mission_module_marquer_visible(pg_temp.module('M05'));
select pg_temp.doit_echouer(format('update public.agent_mission_modules set jetons_rembourses = 230, statut = %L where id = %L',
         'rembourse', pg_temp.module('M05')), 'agent_mission_modules_regle_visible');
-- resultat_visible_le ne s'efface pas.
update public.agent_mission_modules set resultat_visible_le = null where id = pg_temp.module('M03');
select pg_temp.verifier((select resultat_visible_le from public.agent_mission_modules where id = pg_temp.module('M03')) is not null, 'S5 resultat_visible_le ineffaçable');

-- S6. Rien de visible → remboursé ; un module remboursé ne peut plus être montré ---------------------------
select public.mission_module_demarrer(pg_temp.module('M04'));
select pg_temp.verifier((public.mission_module_terminer(pg_temp.module('M04'), 'echec', '{}', 'Géorisques injoignable') ->> 'statut') = 'rembourse', 'S6 M04 sans résultat visible : remboursé');
select pg_temp.doit_echouer(format('select public.mission_module_marquer_visible(%L)', pg_temp.module('M04')), 'MODULE_DEJA_REMBOURSE');

-- S7. Clôture : M05, encore en cours mais déjà montré en partie → débité ; plafond = devis ----------------
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000001');
select pg_temp.verifier((select statut = 'annule' and jetons_debites = 230 from public.agent_mission_modules where id = pg_temp.module('M05')),
                        'S7 M05 en cours à la clôture, résultat visible : débité (pas de remboursement)');
select pg_temp.verifier((select jetons_consommes from public.agent_missions where id = '00000000-0000-4000-8000-000000000001') = 452, 'S7 consommé = 71 + 151 + 230');
select pg_temp.verifier((select sum(jetons_debites) + sum(jetons_rembourses) from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000001') = 1190,
                        'S7 débité + remboursé = devis');
select pg_temp.verifier((select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-00000000000a') = 1548, 'S7 solde final 2000 - 452 (reste de la réservation rendu)');
select pg_temp.verifier((select statut from public.agent_missions where id = '00000000-0000-4000-8000-000000000001') = 'terminee', 'S7 mission close');
select pg_temp.verifier((public.mission_carte_cloturer('00000000-0000-4000-8000-000000000001') -> 'reglement' ->> 'deja_regle')::boolean, 'S7 clôture idempotente');
select pg_temp.verifier((select count(*) from public.job_evenements where job_id = '00000000-0000-4000-8000-000000000001' and message like 'Module %') >= 6,
                        'S7 transitions de modules écrites dans job_evenements');

-- S7b. Mission jamais lancée (devis) : clôture → annulée, modules non démarrés remboursés, aucun jeton bougé.
select public.mission_carte_cloturer('00000000-0000-4000-8000-000000000002');
select pg_temp.verifier((select bool_and(statut in ('rembourse', 'retire') and jetons_debites = 0) from public.agent_mission_modules where mission_id = '00000000-0000-4000-8000-000000000002'),
                        'S7b modules non démarrés remboursés');
select pg_temp.verifier((select statut from public.agent_missions where id = '00000000-0000-4000-8000-000000000002') = 'annulee', 'S7b mission annulée');
select pg_temp.verifier((select current_credits from public.credit_accounts where user_id = '00000000-0000-4000-8000-00000000000a') = 1548, 'S7b solde inchangé');

-- S8. Plafond : une ligne de plus que le devis est refusée (à la validation de la transaction) -------------
reset role;
select pg_temp.doit_echouer(
  'do $x$ begin
     insert into public.agent_mission_modules (mission_id, user_id, version_grille, module_code, ordre, niveau, origine, tarif, prix_base_jetons, prix_jetons)
     values (''00000000-0000-4000-8000-000000000004'', ''00000000-0000-4000-8000-00000000000b'', ''2026-12-a'', ''M05'', 9, 0, ''coche'', ''plein'', 290, 290);
     set constraints all immediate;
   end $x$', 'supérieure au devis');

-- S9. Grille publiée figée ---------------------------------------------------------------------------------
select pg_temp.doit_echouer($$update public.billing_catalogue set prix_ht_eur = 1 where code = 'M01'$$, 'grille publiée ne se modifie pas');

select 'MC0_SCENARIOS_OK' as resultat;
rollback;
