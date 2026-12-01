-- =============================================================================
-- MC-0b — scénarios réussis et refusés. BASE JETABLE OU PRÉPRODUCTION SEULEMENT.
-- Tout se passe dans UNE transaction annulée par ROLLBACK : rien n'est conservé.
-- Prérequis : migration 20261201140000_mc0b_solde_unique.sql appliquée.
-- Sortie attendue : la dernière ligne affiche MC0B_SCENARIOS_OK.
-- =============================================================================
\set ON_ERROR_STOP 1
begin;

-- Outil de test : exécute une requête qui DOIT échouer avec le message attendu.
create function public._t_refuse(p_sql text, p_attendu text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~* p_attendu then
      raise exception 'ECHEC : « % » a échoué avec « % » au lieu de « % »', p_sql, sqlerrm, p_attendu;
    end if;
    return;
  end;
  raise exception 'ECHEC : « % » aurait dû être refusé (%)', p_sql, p_attendu;
end $$;
grant execute on function public._t_refuse(text, text) to anon, authenticated, service_role;
create function public._t_egal(p_obtenu anyelement, p_attendu anyelement, p_quoi text) returns void language plpgsql as $$
begin
  if p_obtenu is distinct from p_attendu then raise exception 'ECHEC : % = %, attendu %', p_quoi, p_obtenu, p_attendu; end if;
end $$;
grant execute on function public._t_egal(anyelement, anyelement, text) to anon, authenticated, service_role;

-- Comptes de test (le déclencheur d'inscription crée chaque compte avec 20 jetons)
insert into auth.users (id) values
  ('00000000-0000-4000-8000-0000000000a1'), ('00000000-0000-4000-8000-0000000000b2'), ('00000000-0000-4000-8000-0000000000ad');
insert into public.admin_users (user_id, is_active) values ('00000000-0000-4000-8000-0000000000ad', true);
insert into public.billing_profiles (user_id, plan_code, token_balance) values
  ('00000000-0000-4000-8000-0000000000a1', 'pro', 0), ('00000000-0000-4000-8000-0000000000b2', 'pro', 847),
  ('00000000-0000-4000-8000-0000000000ad', 'pro', 0);
insert into public.apporteur_deals (id, user_id, adresse, commune, prix_vendeur)
  values ('00000000-0000-4000-8000-00000000de01', '00000000-0000-4000-8000-0000000000b2', 'rue', 'Lyon', 150000);
insert into public.credit_packs (id, name, credits, price_eur) values ('00000000-0000-4000-8000-00000000fac1', 'Pack 200 jetons', 200, 20);

-- S0 inscription : handle_new_user_credits (fonction 1/13)
select _t_egal((select count(*) from credit_accounts where current_credits = 20 and user_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000ad')), 3::bigint, 'S0 comptes créés à 20');
select _t_egal((select count(*) from credit_transactions where type = 'signup_bonus' and user_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000ad')), 3::bigint, 'S0 bonus journalisés');

-- S1 CLIENT : plus aucune écriture directe, aucune RPC admin
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select _t_refuse($q$update credit_accounts set current_credits = 9999 where user_id = auth.uid()$q$, 'permission denied');
select _t_refuse($q$insert into credit_accounts (user_id, current_credits) values (auth.uid(), 9999)$q$, 'permission denied');
select _t_refuse($q$delete from credit_accounts where user_id = auth.uid()$q$, 'permission denied');
select _t_refuse($q$insert into credit_transactions (user_id, type, amount) values (auth.uid(), 'admin_grant', 9999)$q$, 'permission denied');
select _t_refuse($q$insert into token_ledger (user_id, direction, amount, balance_after, reason) values (auth.uid(), 'credit', 1, 1, 'x')$q$, 'permission denied');
select _t_egal((select count(*) from credit_accounts), 1::bigint, 'S1 le client ne lit que son compte');
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000a1', 10, 'je me crédite')$q$, 'FORBIDDEN_ADMIN_ONLY');
select _t_refuse($q$select admin_retirer_jetons('00000000-0000-4000-8000-0000000000b2', 10, 'je retire')$q$, 'FORBIDDEN_ADMIN_ONLY');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000a1', 20, 999, 'je corrige')$q$, 'FORBIDDEN_ADMIN_ONLY');
select _t_refuse($q$select _admin_mouvement_jetons('00000000-0000-4000-8000-0000000000a1', 'admin_grant', 10, null, null, 'contournement')$q$, 'permission denied');
select _t_refuse($q$select apply_token_ledger_entry('00000000-0000-4000-8000-0000000000a1', 'credit', 10, 'pack_purchase')$q$, 'INTERDIT');
reset role;

-- S2 ANON : rien
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select _t_refuse($q$select count(*) from credit_accounts$q$, 'permission denied');
select _t_refuse($q$update credit_accounts set current_credits = 1$q$, 'permission denied');
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000a1', 10, 'anon')$q$, 'permission denied');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000a1', 20, 0, 'anon')$q$, 'permission denied');
reset role;

-- S3 ADMIN connecté : écriture directe refusée (I-6), RPC journalisées seulement
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ad","role":"authenticated"}', true);
set local role authenticated;
select _t_egal((select count(*) from credit_accounts where user_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000ad')), 3::bigint, 'S3 l''admin lit tous les comptes');
select _t_refuse($q$update credit_accounts set current_credits = 4921 where user_id = '00000000-0000-4000-8000-0000000000b2'$q$, 'permission denied');
select _t_refuse($q$insert into credit_accounts (user_id, current_credits) values (gen_random_uuid(), 5)$q$, 'permission denied');
select _t_refuse($q$delete from credit_accounts$q$, 'permission denied');
-- attribution : motif obligatoire
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000b2', 50, '  ')$q$, 'MOTIF_OBLIGATOIRE');
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000b2', 50)$q$, 'MOTIF_OBLIGATOIRE');
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000b2', 0, 'Geste commercial')$q$, 'INVALID_AMOUNT');
select _t_refuse($q$select admin_attribuer_jetons('00000000-0000-4000-8000-0000000000b2', 100001, 'Geste commercial')$q$, 'INVALID_AMOUNT');
select _t_egal(admin_attribuer_jetons('00000000-0000-4000-8000-0000000000b2', 50, 'Geste commercial'), 70, 'S3 attribution');
-- retrait : jamais sous zéro, motif obligatoire
select _t_refuse($q$select admin_retirer_jetons('00000000-0000-4000-8000-0000000000b2', 71, 'Doublon')$q$, 'SOLDE_INSUFFISANT');
select _t_refuse($q$select admin_retirer_jetons('00000000-0000-4000-8000-0000000000b2', 30, null)$q$, 'MOTIF_OBLIGATOIRE');
select _t_refuse($q$select admin_retirer_jetons(gen_random_uuid(), 30, 'Compte inconnu')$q$, 'NO_ACCOUNT');
select _t_egal(admin_retirer_jetons('00000000-0000-4000-8000-0000000000b2', 30, 'Doublon d''attribution'), 40, 'S3 retrait');
-- correction : ancien solde vérifié, nouveau solde borné
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 999, 100, 'Rapprochement')$q$, 'SOLDE_MODIFIE');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 40, 40, 'Rapprochement')$q$, 'SOLDE_INCHANGE');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 40, -1, 'Rapprochement')$q$, 'INVALID_BALANCE');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', null, 100, 'Rapprochement')$q$, 'ANCIEN_SOLDE_OBLIGATOIRE');
select _t_refuse($q$select admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 40, 100, 'ok')$q$, 'MOTIF_OBLIGATOIRE');
select _t_egal(admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 40, 100, 'Rapprochement manuel'), 100, 'S3 correction à la hausse');
select _t_egal(admin_corriger_solde('00000000-0000-4000-8000-0000000000b2', 100, 25, 'Erreur de saisie'), 25, 'S3 correction à la baisse');
reset role;

-- Chaque RPC a écrit UNE ligne de journal, complète
select _t_egal((select count(*) from credit_transactions where type like 'admin%'), 4::bigint, 'S3 4 lignes admin');
select _t_egal((select count(*) from credit_transactions where type like 'admin%'
                 and admin_id = '00000000-0000-4000-8000-0000000000ad' and motif is not null
                 and solde_apres = solde_avant + amount), 4::bigint, 'S3 lignes admin complètes (auteur, motif, avant + montant = après)');
select _t_egal((select string_agg(type || ':' || amount || ':' || solde_avant || '>' || solde_apres, ' ' order by solde_avant, amount)
                  from credit_transactions where type like 'admin%'),
               'admin_grant:50:20>70 admin_correction:60:40>100 admin_retrait:-30:70>40 admin_correction:-75:100>25', 'S3 détail du journal');
select _t_egal((select count(*) from credit_transactions where type = 'admin_correction' and description like 'Correction admin : 40 → 100. Motif : Rapprochement manuel'), 1::bigint, 'S3 description lisible');
-- contrainte : une ligne admin sans motif est refusée même pour la clé de service
set local role service_role;
select _t_refuse($q$insert into credit_transactions (user_id, type, amount) values ('00000000-0000-4000-8000-0000000000b2', 'admin_retrait', -1)$q$, 'credit_transactions_admin_motif');
reset role;

-- S4 CLÉ DE SERVICE (Edge Functions) : fonctions serveur de débit et de crédit
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select _t_egal(admin_attribuer_jetons('00000000-0000-4000-8000-0000000000a1', 100, 'Attribution par script'), 120, 'S4 admin_attribuer_jetons (service_role)');
select _t_egal((select count(*) from credit_transactions where motif = 'Attribution par script' and admin_id is null), 1::bigint, 'S4 auteur NULL pour la clé de service');
select _t_egal(feature_spend_credits('00000000-0000-4000-8000-0000000000a1', 15, 'Rendu IA', 'rendu_ia'), 105, 'S4 feature_spend_credits');
select _t_egal(feature_refund_credits('00000000-0000-4000-8000-0000000000a1', 15, 'Rendu IA échoué'), 120, 'S4 feature_refund_credits');
select _t_refuse($q$select feature_spend_credits('00000000-0000-4000-8000-0000000000a1', 9999, 'trop', 'x')$q$, 'NO_TOKENS');
create temp table _r as select * from copilot_reserve_credits('00000000-0000-4000-8000-0000000000a1', 15, 'Copilot', null);
select _t_egal((select remaining_balance from _r), 105, 'S4 copilot_reserve_credits');
select copilot_settle_credits('00000000-0000-4000-8000-0000000000a1', (select reservation_id from _r), gen_random_uuid(), '{}'::jsonb, 9);
select _t_egal((select current_credits from credit_accounts where user_id = '00000000-0000-4000-8000-0000000000a1'), 111, 'S4 copilot_settle_credits (rend 6)');
create temp table _r2 as select * from copilot_reserve_credits('00000000-0000-4000-8000-0000000000a1', 5, 'Copilot', null);
select copilot_settle_credits('00000000-0000-4000-8000-0000000000a1', (select reservation_id from _r2), gen_random_uuid(), '{}'::jsonb, 12);
select _t_egal((select current_credits from credit_accounts where user_id = '00000000-0000-4000-8000-0000000000a1'), 99, 'S4 copilot_settle_credits (complément 7)');
create temp table _r3 as select * from copilot_reserve_credits('00000000-0000-4000-8000-0000000000a1', 15, 'Copilot', null);
select _t_egal(copilot_refund_credits('00000000-0000-4000-8000-0000000000a1', (select reservation_id from _r3), 'échec'), 15, 'S4 copilot_refund_credits');
select _t_egal((purchase_credit_pack('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000fac1') ->> 'new_balance')::int, 299, 'S4 purchase_credit_pack');
-- webhook Stripe : apply_token_ledger_entry écrit désormais le solde unique
select _t_egal((apply_token_ledger_entry('00000000-0000-4000-8000-0000000000a1', 'credit', 200, 'pack_purchase', null, 'pi_test_1', '{"pack_code":"tokens_200"}') ->> 'balance_after')::int, 499, 'S4 apply_token_ledger_entry crédit');
select _t_egal((select count(*) from credit_transactions where type = 'pack_purchase' and amount = 200 and description = 'pack_purchase · pi_test_1'), 1::bigint, 'S4 crédit Stripe journalisé');
select _t_egal((apply_token_ledger_entry('00000000-0000-4000-8000-0000000000b2', 'credit', 5, 'admin_adjustment', null, null, '{"note":"Ajustement support"}', true) ->> 'balance_after')::int, 30, 'S4 apply_token_ledger_entry action admin');
select _t_egal((select count(*) from credit_transactions where type = 'admin_grant' and motif = 'Ajustement support' and solde_avant = 25 and solde_apres = 30), 1::bigint, 'S4 action admin du webhook journalisée avec motif');
select _t_egal((apply_token_ledger_entry(gen_random_uuid(), 'credit', 10, 'subscription_grant') ->> 'balance_after')::int, 10, 'S4 crédit sur compte absent : compte créé');
reset role;

-- S5 CLIENT : fonctions de débit appelées depuis le navigateur
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
select _t_egal(spend_credits(9, 'Analyse', 'analysis'), 490, 'S5 spend_credits');
select _t_refuse($q$select spend_credits(99999)$q$, 'NO_TOKENS');
create temp table _q as select debit_quick_analysis('Analyse rapide test') as r;
select _t_egal(((select r from _q) ->> 'nouveau_solde')::int, 480, 'S5 debit_quick_analysis');
select _t_egal((refund_quick_analysis(((select r from _q) ->> 'ticket')::uuid) ->> 'rembourse')::boolean, true, 'S5 refund_quick_analysis');
select _t_egal((select new_balance from unlock_project('promoteur', 'p-1', 'Projet test')), 489, 'S5 unlock_project');
select _t_egal((debloquer_apporteur_deal('00000000-0000-4000-8000-00000000de01') ->> 'solde_restant')::int, 469, 'S5 debloquer_apporteur_deal');
select _t_egal((apply_token_ledger_entry(null, 'debit', 9, 'feature_usage') ->> 'balance_after')::int, 460, 'S5 apply_token_ledger_entry débit de soi-même');
select _t_refuse($q$select apply_token_ledger_entry('00000000-0000-4000-8000-0000000000b2', 'debit', 1, 'feature_usage')$q$, 'INTERDIT');
select _t_refuse($q$select apply_token_ledger_entry(null, 'debit', 99999, 'feature_usage')$q$, 'solde insuffisant');
reset role;

-- S6 INVARIANTS
-- solde = somme du journal, pour chaque compte de test (tout est parti de 0 + bonus journalisé)
select _t_egal((select count(*) from credit_accounts ca
                 where ca.user_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000ad') and ca.current_credits <> (select coalesce(sum(amount), 0) from credit_transactions t where t.user_id = ca.user_id)),
               0::bigint, 'S6 solde = somme du journal pour chaque compte');
-- token_balance et token_ledger ne bougent plus
select _t_egal((select string_agg(token_balance::text, ',' order by user_id) from billing_profiles where user_id in ('00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000b2','00000000-0000-4000-8000-0000000000ad')), '0,0,847', 'S6 token_balance inchangé');
select _t_egal((select count(*) from token_ledger), 0::bigint, 'S6 token_ledger plus écrit');
-- la vue admin lit le solde unique
select _t_egal((select token_balance from admin_user_billing_summary where user_id = '00000000-0000-4000-8000-0000000000b2'), 30, 'S6 vue admin = credit_accounts');

select 'MC0B_SCENARIOS_OK' as resultat;
rollback;
