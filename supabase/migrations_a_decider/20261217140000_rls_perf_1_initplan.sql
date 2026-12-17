-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 vers 15 h 03 (RLS-PERF-1, MEP 51, par l'éditeur SQL ; incident table temporaire, vérifiée « réécrite | 125 », 325 politiques). NE PAS RÉAPPLIQUER.
-- Incident : l'éditeur a renvoyé « relation rls_perf_1_attendu does not exist » (table temporaire « on commit drop » plus visible d'une instruction à l'autre) ; état final relu en base : réécrite | 125.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MEP 51). Jamais de db push. Retour arrière : _rollback.sql (réécrit en UN bloc DO par SECU-ADMIN-1).
-- =============================================================================
-- RLS-PERF-1 (17/12/2026) — texte de la migration telle que relue et appliquée par Albé.
-- Conseiller Supabase « auth_rls_initplan » (125 alertes WARN) : 125 politiques RLS sur 66 tables appellent
-- auth.uid() pour CHAQUE ligne lue. On les réécrit en ( SELECT auth.uid() AS uid) : Postgres calcule alors
-- l'identifiant UNE fois par requête (« InitPlan »). Le SENS ne change pas : même nom, même commande, mêmes
-- rôles, mêmes conditions ; seule la façon de lire auth.uid() change (ALTER POLICY, pas de suppression).
-- -----------------------------------------------------------------------------
-- Application : éditeur SQL de Supabase uniquement, UNE fois (jamais `supabase db push`).
-- Vérification : 20261217140000_rls_perf_1_initplan.verification.sql (AVANT puis APRÈS).
-- Retour arrière : 20261217140000_rls_perf_1_initplan_rollback.sql (remet le texte d'origine, relu en base le 17/12).
-- Gardes : (0) le texte en base de chacune des 125 politiques doit être EXACTEMENT celui relu le 17/12/2026,
--   sinon exception et rien n'est fait ; (2) après réécriture : même nombre de politiques par table, mêmes
--   commandes / rôles / permissive, expressions identiques une fois ( SELECT auth.uid() AS uid) ramené à
--   auth.uid(), et plus aucune de ces 125 politiques ne répond au critère de l'alerte ; sinon TOUT est annulé.
-- Verrou : ALTER POLICY prend un verrou exclusif bref sur chaque table jusqu'au COMMIT (< 1 s au total).
--   lock_timeout = 5 s : si une table est occupée, la migration échoue proprement (rien n'est fait) ; relancer.
-- =============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- ── Les 125 politiques, texte d'origine relu en base (pg_policies) le 17/12/2026 ───────────────────────
create temp table rls_perf_1_attendu (tbl text, pol text, cmd text, roles text, qual_avant text, check_avant text) on commit drop;
insert into rls_perf_1_attendu (tbl, pol, cmd, roles, qual_avant, check_avant) values
  ($t$admin_users$t$, $t$admin_users_select_own_row$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$admin_users$t$, $t$user can read own admin row$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$admin_users$t$, $t$users can read own admin row$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$analyses$t$, $t$analyses_insert_own$t$, $t$INSERT$t$, $t${public}$t$, null, $t$((auth.uid() = user_id) OR (user_id IS NULL))$t$),
  ($t$analyses$t$, $t$analyses_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$((auth.uid() = user_id) OR (user_id IS NULL))$t$, null),
  ($t$analyses$t$, $t$analyses_update_own$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$ao_watch_events$t$, $t$ao_watch_events_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$ao_watch_events$t$, $t$ao_watch_events_update_own$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$ao_watches$t$, $t$ao_watches_delete_own$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$ao_watches$t$, $t$ao_watches_insert_own$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$ao_watches$t$, $t$ao_watches_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$ao_watches$t$, $t$ao_watches_update_own$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$api_comptes$t$, $t$api_comptes_select_own$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$api_keys$t$, $t$api_keys_insert_own$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$api_keys$t$, $t$api_keys_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$api_keys$t$, $t$api_keys_update_own$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$api_usage_logs$t$, $t$api_usage_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(EXISTS ( SELECT 1
   FROM api_keys k
  WHERE ((k.id = api_usage_logs.api_key_id) AND (k.user_id = auth.uid()))))$t$, null),
  ($t$apporteur_deals$t$, $t$apporteur_deals_delete$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$apporteur_deals$t$, $t$apporteur_deals_insert$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$apporteur_deals$t$, $t$apporteur_deals_select$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$((auth.uid() = user_id) OR (auth.uid() = transmis_a))$t$, null),
  ($t$apporteur_deals$t$, $t$apporteur_deals_update$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$banque_dossiers$t$, $t$banque_dossiers_delete_own$t$, $t$DELETE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$banque_dossiers$t$, $t$banque_dossiers_insert_own$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$(user_id = auth.uid())$t$),
  ($t$banque_dossiers$t$, $t$banque_dossiers_select_own$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$banque_dossiers$t$, $t$banque_dossiers_update_own$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$billing_invoices$t$, $t$User: own invoices$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$billing_profiles$t$, $t$User: own profile$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$comparison_sessions$t$, $t$comparison_sessions_owner_all$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$copilot_action_runs$t$, $t$copilot_action_runs_owner_insert$t$, $t$INSERT$t$, $t${public}$t$, null, $t$((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM copilot_messages m
  WHERE ((m.id = copilot_action_runs.message_id) AND (m.user_id = auth.uid())))))$t$),
  ($t$copilot_action_runs$t$, $t$copilot_action_runs_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_analyses$t$, $t$copilot_analysis_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_conversations$t$, $t$copilot_conv_owner_delete$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_conversations$t$, $t$copilot_conv_owner_insert$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$copilot_conversations$t$, $t$copilot_conv_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_conversations$t$, $t$copilot_conv_owner_update$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_credit_ledger$t$, $t$copilot_credit_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_free_message_usage$t$, $t$lecture de son quota de messages Mimmo$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$copilot_messages$t$, $t$copilot_msg_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_parcel_dossier_events$t$, $t$dossier events select owner$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_parcel_dossiers$t$, $t$dossier delete owner$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_parcel_dossiers$t$, $t$dossier insert owner$t$, $t$INSERT$t$, $t${public}$t$, null, $t$((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM copilot_conversations c
  WHERE ((c.id = copilot_parcel_dossiers.conversation_id) AND (c.user_id = auth.uid())))))$t$),
  ($t$copilot_parcel_dossiers$t$, $t$dossier select owner$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_parcel_dossiers$t$, $t$dossier update owner$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$copilot_studio3d_drafts$t$, $t$studio3d_draft_read_owner$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$copilot_tool_calls$t$, $t$copilot_tool_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$copilot_usage_daily$t$, $t$copilot_usage_owner_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$credit_accounts$t$, $t$User can read own credit account$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$credit_accounts$t$, $t$credit_accounts_select_admin$t$, $t$SELECT$t$, $t${public}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = auth.uid()) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_accounts$t$, $t$credit_accounts_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$credit_transactions$t$, $t$User can read own credit transactions$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_admin$t$, $t$SELECT$t$, $t${public}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = auth.uid()) AND (admin_users.is_active = true))))$t$, null),
  ($t$credit_transactions$t$, $t$credit_transactions_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$deal_unlocks$t$, $t$deal_unlocks_select$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$email_envois$t$, $t$email_envois lecture des siens$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$email_preferences$t$, $t$email_preferences création des siennes$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$(user_id = auth.uid())$t$),
  ($t$email_preferences$t$, $t$email_preferences lecture des siennes$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$email_preferences$t$, $t$email_preferences modification des siennes$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$free_quick_analysis_usage$t$, $t$lecture de son quota d'analyses gratuites$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$implantation_sessions$t$, $t$insert_own_sessions$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$implantation_sessions$t$, $t$select_own_sessions$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$implantation_sessions$t$, $t$update_own_sessions$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$invoice_lines$t$, $t$admin full invoice_lines$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$),
  ($t$invoice_lines$t$, $t$client reads own invoice_lines$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_lines.invoice_id) AND (i.recipient_user_id = auth.uid()))))$t$, null),
  ($t$invoices$t$, $t$admin full invoices$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$),
  ($t$invoices$t$, $t$client reads own invoices$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(recipient_user_id = auth.uid())$t$, null),
  ($t$listing_photos$t$, $t$Uploader photo seulement pour ses listings$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(EXISTS ( SELECT 1
   FROM listings l
  WHERE ((l.id = listing_photos.listing_id) AND (l.user_id = auth.uid()))))$t$),
  ($t$market_refresh_usage$t$, $t$market_refresh_usage_own$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$market_watch_zones$t$, $t$market_watch_zones_own$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$market_zone_refresh_log$t$, $t$users_read_own_logs$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$opportunities$t$, $t$opportunities_own$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$opportunity_events$t$, $t$opportunity_events_own$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM opportunities o
  WHERE ((o.id = opportunity_events.opportunity_id) AND (o.user_id = auth.uid()))))$t$, null),
  ($t$opportunity_watch_events$t$, $t$oevents_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$opportunity_watch_events$t$, $t$oevents_update$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$opportunity_watches$t$, $t$owatches_delete$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$opportunity_watches$t$, $t$owatches_insert$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$opportunity_watches$t$, $t$owatches_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$opportunity_watches$t$, $t$owatches_update$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$organisation_members$t$, $t$memberships: select my orgs$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$((user_id = auth.uid()) OR is_org_member(organisation_id))$t$, null),
  ($t$pipeline_alerts$t$, $t$pipeline_alerts_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$plan_relectures$t$, $t$plan_relectures_select_proprietaire$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$plan_relectures$t$, $t$plan_relectures_update_proprietaire$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$plu_user_overrides_v1$t$, $t$plu_user_overrides_v1_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$project_followups$t$, $t$project_followups_owner$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$project_unlocks$t$, $t$own_unlocks_select$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$promoteur_profiles$t$, $t$promoteur_profiles_owner_delete$t$, $t$DELETE$t$, $t${authenticated}$t$, $t$((owner_id = auth.uid()) OR is_current_user_admin())$t$, null),
  ($t$promoteur_profiles$t$, $t$promoteur_profiles_owner_insert$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$((owner_id = auth.uid()) OR is_current_user_admin())$t$),
  ($t$promoteur_profiles$t$, $t$promoteur_profiles_owner_update$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$((owner_id = auth.uid()) OR is_current_user_admin())$t$, $t$((owner_id = auth.uid()) OR is_current_user_admin())$t$),
  ($t$promoteur_profiles$t$, $t$promoteur_profiles_select$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$((is_default = true) OR (owner_id = auth.uid()) OR is_current_user_admin())$t$, null),
  ($t$promoteur_studies$t$, $t$promoteur_studies_owner$t$, $t$ALL$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$promoteur_studies$t$, $t$users_own_studies$t$, $t$ALL$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$promoteur_study_steps$t$, $t$promoteur_study_steps_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM promoteur_studies s
  WHERE ((s.id = promoteur_study_steps.study_id) AND (s.user_id = auth.uid()))))$t$, $t$(EXISTS ( SELECT 1
   FROM promoteur_studies s
  WHERE ((s.id = promoteur_study_steps.study_id) AND (s.user_id = auth.uid()))))$t$),
  ($t$quick_analysis_tickets$t$, $t$lecture de ses tickets d'analyse rapide$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$quote_lines$t$, $t$admin full quote_lines$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$),
  ($t$quote_lines$t$, $t$client reads own quote_lines$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_lines.quote_id) AND (q.recipient_user_id = auth.uid()) AND (q.status <> 'draft'::text))))$t$, null),
  ($t$quotes$t$, $t$admin full quotes$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$, $t$(EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))$t$),
  ($t$quotes$t$, $t$client reads own quotes$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$((recipient_user_id = auth.uid()) AND (status <> 'draft'::text))$t$, null),
  ($t$smartscore_history$t$, $t$smartscore_history_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$smartscore_user_weights$t$, $t$smartscore_user_weights_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$sourcing_items$t$, $t$Users can delete their own items$t$, $t$DELETE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$sourcing_items$t$, $t$Users can insert their own items$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$((user_id = auth.uid()) OR (user_id IS NULL))$t$),
  ($t$sourcing_items$t$, $t$Users can update their own items$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$sourcing_items$t$, $t$Users can view their own items$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$token_ledger$t$, $t$User: own ledger$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_ai_preferences$t$, $t$uap_delete_own$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_ai_preferences$t$, $t$uap_insert_own$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$user_ai_preferences$t$, $t$uap_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_ai_preferences$t$, $t$uap_update_own$t$, $t$UPDATE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$user_events$t$, $t$ue_delete_own$t$, $t$DELETE$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_events$t$, $t$ue_insert_own$t$, $t$INSERT$t$, $t${public}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$user_events$t$, $t$ue_select_own$t$, $t$SELECT$t$, $t${public}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_onboarding$t$, $t$user_onboarding création de la sienne$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$(user_id = auth.uid())$t$),
  ($t$user_onboarding$t$, $t$user_onboarding lecture de la sienne$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, null),
  ($t$user_onboarding$t$, $t$user_onboarding modification de la sienne$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$user_opportunity_views$t$, $t$user_opportunity_views_insert_own$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$user_opportunity_views$t$, $t$user_opportunity_views_select_own$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$user_opportunity_views$t$, $t$user_opportunity_views_update_own$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$user_watchlist_matches$t$, $t$user_watchlist_matches_owner_ro$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM user_watchlists w
  WHERE ((w.id = user_watchlist_matches.watchlist_id) AND (w.user_id = auth.uid()))))$t$, null),
  ($t$user_watchlists$t$, $t$user_watchlists_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$user_zone_notifications$t$, $t$user_zone_notifications_owner_rw$t$, $t$ALL$t$, $t${authenticated}$t$, $t$(user_id = auth.uid())$t$, $t$(user_id = auth.uid())$t$),
  ($t$users_profiles$t$, $t$user_can_select_own_profile$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = id)$t$, null),
  ($t$watch_zones$t$, $t$watch_zones_delete_own$t$, $t$DELETE$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$watch_zones$t$, $t$watch_zones_insert_own$t$, $t$INSERT$t$, $t${authenticated}$t$, null, $t$(auth.uid() = user_id)$t$),
  ($t$watch_zones$t$, $t$watch_zones_select_own$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, null),
  ($t$watch_zones$t$, $t$watch_zones_update_own$t$, $t$UPDATE$t$, $t${authenticated}$t$, $t$(auth.uid() = user_id)$t$, $t$(auth.uid() = user_id)$t$),
  ($t$watchlist_alert_notifications$t$, $t$watchlist_alert_notifications_owner_ro$t$, $t$SELECT$t$, $t${authenticated}$t$, $t$(EXISTS ( SELECT 1
   FROM user_watchlists w
  WHERE ((w.id = watchlist_alert_notifications.watchlist_id) AND (w.user_id = auth.uid()))))$t$, null);
-- Fichier ouvert sous Windows (fins de ligne CRLF) : on retire les retours chariot, absents du texte en base.
update rls_perf_1_attendu set qual_avant = replace(qual_avant, chr(13), ''), check_avant = replace(check_avant, chr(13), '');

-- ── 0. Gardes : rien n'est fait si la base a changé depuis le relevé ──────────────────────────────────
create temp table rls_perf_1_compte on commit drop as
  select tablename::text as tbl, count(*) as n from pg_policies where schemaname = 'public' group by tablename;

do $$
declare
  r record;
  p record;
begin
  if (select count(*) from rls_perf_1_attendu) <> 125 then
    raise exception 'RLS-PERF-1 : liste interne incomplète : rien n''est fait.';
  end if;
  for r in select * from rls_perf_1_attendu loop
    select * into p from pg_policies where schemaname = 'public' and tablename = r.tbl and policyname = r.pol;
    if not found then
      raise exception 'RLS-PERF-1 : politique « % » sur % absente : rien n''est fait.', r.pol, r.tbl;
    end if;
    if p.cmd <> r.cmd or p.roles::text <> r.roles or p.permissive <> 'PERMISSIVE'
       or p.qual is distinct from r.qual_avant or p.with_check is distinct from r.check_avant then
      raise exception 'RLS-PERF-1 : politique « % » sur % différente du relevé du 17/12 (déjà appliquée ou modifiée ?) : rien n''est fait.', r.pol, r.tbl;
    end if;
  end loop;
end;
$$;

-- ── 1. Réécriture : auth.uid() → ( SELECT auth.uid() AS uid), rien d'autre ─────────────────────────────
do $$
declare
  r record;
  sql text;
begin
  for r in select * from rls_perf_1_attendu order by tbl, pol loop
    sql := format('alter policy %I on public.%I', r.pol, r.tbl);
    if r.qual_avant is not null then
      sql := sql || format(' using (%s)', replace(r.qual_avant, 'auth.uid()', '( SELECT auth.uid() AS uid)'));
    end if;
    if r.check_avant is not null then
      sql := sql || format(' with check (%s)', replace(r.check_avant, 'auth.uid()', '( SELECT auth.uid() AS uid)'));
    end if;
    execute sql;
  end loop;
end;
$$;

-- ── 2. Contrôle final : sinon tout est annulé ───────────────────────────────────────────────────────
do $$
declare
  r record;
  p record;
  nb_ecarts int;
begin
  for r in select * from rls_perf_1_attendu loop
    select * into p from pg_policies where schemaname = 'public' and tablename = r.tbl and policyname = r.pol;
    if not found or p.cmd <> r.cmd or p.roles::text <> r.roles or p.permissive <> 'PERMISSIVE' then
      raise exception 'RLS-PERF-1 : politique « % » sur % : nom / commande / rôles changés : tout est annulé.', r.pol, r.tbl;
    end if;
    if replace(p.qual, '( SELECT auth.uid() AS uid)', 'auth.uid()') is distinct from r.qual_avant
       or replace(p.with_check, '( SELECT auth.uid() AS uid)', 'auth.uid()') is distinct from r.check_avant then
      raise exception 'RLS-PERF-1 : politique « % » sur % : le sens a changé : tout est annulé.', r.pol, r.tbl;
    end if;
    -- critère du conseiller auth_rls_initplan (auth.<fonction>() ou current_setting() hors « select »)
    if  (coalesce(lower(p.qual), '')       ~ 'auth\.(uid|jwt|role|email)\(\)|current_setting\('
         and replace(replace(lower(p.qual), '( select auth.uid() as uid)', ''), 'select auth.uid()', '') ~ 'auth\.(uid|jwt|role|email)\(\)|current_setting\(')
     or (coalesce(lower(p.with_check), '') ~ 'auth\.(uid|jwt|role|email)\(\)|current_setting\('
         and replace(replace(lower(p.with_check), '( select auth.uid() as uid)', ''), 'select auth.uid()', '') ~ 'auth\.(uid|jwt|role|email)\(\)|current_setting\(') then
      raise exception 'RLS-PERF-1 : politique « % » sur % : auth.uid() encore appelé ligne par ligne : tout est annulé.', r.pol, r.tbl;
    end if;
  end loop;
  select count(*) into nb_ecarts from (
    select c.tbl, c.n, (select count(*) from pg_policies where schemaname = 'public' and tablename = c.tbl) as n2
      from rls_perf_1_compte c) x where x.n <> x.n2;
  if nb_ecarts <> 0 or (select count(*) from pg_policies where schemaname = 'public') <> (select sum(c.n) from rls_perf_1_compte c) then
    raise exception 'RLS-PERF-1 : le nombre de politiques a changé : tout est annulé.';
  end if;
  raise notice 'RLS-PERF-1 : 125 politiques réécrites sur 66 tables, sens inchangé.';
end;
$$;

commit;
