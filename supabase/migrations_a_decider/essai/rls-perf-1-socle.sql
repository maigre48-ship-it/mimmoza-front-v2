-- RLS-PERF-1 — socle du banc (PostgreSQL jetable, jamais la production) : rôles et auth.uid() comme Supabase,
-- les 68 tables concernées (colonnes et types relevés le 17/12/2026, sans contraintes), RLS activée,
-- TOUTES leurs politiques recréées à l'identique depuis pg_policies, et les 3 fonctions appelées par les politiques.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
-- auth.uid() : définition de production (pg_get_functiondef, 17/12/2026)
create function auth.uid() returns uuid language sql stable as $function$
  select 
  coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$function$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
set check_function_bodies = off;
create type public.listing_source as enum ('bienici', 'leboncoin', 'seloger', 'logicimmo', 'pap', 'manual');
create type public.geo_precision as enum ('point', 'iris', 'quartier', 'commune');
create type public.geo_source as enum ('map', 'ban', 'text', 'fallback_commune');
create type public.comparable_scope as enum ('radius_300', 'radius_500', 'radius_800', 'radius_1200', 'iris', 'quartier', 'commune');
create type public.opportunity_status as enum ('new', 'active', 'archived', 'dismissed', 'converted');
create type public.market_segment as enum ('metropole_premium', 'metropole_standard', 'ville_intermediaire_dynamique', 'rural_periurbain');
create type public.mobility_mode as enum ('tgv', 'ter', 'rer', 'transilien', 'metro', 'tram', 'bhns');
create table public."admin_users" ("user_id" uuid, "email" text, "is_active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."admin_users" enable row level security;
grant all on public."admin_users" to anon, authenticated, service_role;
create table public."analyses" ("id" uuid, "user_id" uuid, "listing_id" text, "source_url" text, "source_site" text, "type" text, "property_type" text, "city" text, "zipcode" text, "price" numeric, "surface" numeric, "rooms" integer, "smartscore" integer, "score_breakdown" jsonb, "extracted_data" jsonb, "ia_summary" jsonb, "dvf_data" jsonb, "plu_data" jsonb, "market_data" jsonb, "credits_used" integer, "plan_at_analysis" text, "status" text, "error_message" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."analyses" enable row level security;
grant all on public."analyses" to anon, authenticated, service_role;
create table public."ao_watch_events" ("id" uuid, "watch_id" uuid, "user_id" uuid, "avis_id" text, "objet" text, "acheteur" text, "url" text, "departements" text[], "zone_incertaine" boolean, "date_limite" timestamp with time zone, "jours_restants" integer, "is_read" boolean, "created_at" timestamp with time zone);
alter table public."ao_watch_events" enable row level security;
grant all on public."ao_watch_events" to anon, authenticated, service_role;
create table public."ao_watches" ("id" uuid, "user_id" uuid, "label" text, "departements" text[], "categories" text[], "texte" text, "jours_min" integer, "frequency" text, "notify_inapp" boolean, "notify_email" boolean, "is_active" boolean, "last_run_at" timestamp with time zone, "last_seen_ids" text[], "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."ao_watches" enable row level security;
grant all on public."ao_watches" to anon, authenticated, service_role;
create table public."api_comptes" ("user_id" uuid, "plan" text, "credits_mois" integer, "credits_utilises" integer, "credits_recharge" integer, "recharge_expire_le" timestamp with time zone, "essai_expire_le" timestamp with time zone, "periode_debut" date, "rate_limit_min" integer, "max_cles" integer, "debit_minute" timestamp with time zone, "debit_compte" integer, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."api_comptes" enable row level security;
grant all on public."api_comptes" to anon, authenticated, service_role;
create table public."api_keys" ("id" uuid, "user_id" uuid, "name" text, "prefix" text, "secret_hash" text, "env" text, "plan" text, "requests_count" integer, "requests_limit" integer, "last_used_at" timestamp with time zone, "created_at" timestamp with time zone, "revoked_at" timestamp with time zone);
alter table public."api_keys" enable row level security;
grant all on public."api_keys" to anon, authenticated, service_role;
create table public."api_usage_logs" ("id" uuid, "api_key_id" uuid, "date" date, "endpoint" text, "requests" integer, "errors" integer, "avg_latency_ms" integer, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."api_usage_logs" enable row level security;
grant all on public."api_usage_logs" to anon, authenticated, service_role;
create table public."apporteur_deals" ("id" uuid, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "user_id" uuid, "apporteur_name" text, "apporteur_email" text, "apporteur_phone" text, "adresse" text, "commune" text, "code_postal" text, "type_bien" text, "surface_terrain_m2" numeric, "prix_vendeur" numeric, "commentaire" text, "status" text, "transmis_a" uuid, "transmis_at" timestamp with time zone, "promoteur_study_id" text, "commission_pct" numeric, "commission_status" text, "reserve_par" uuid, "reserve_jusqu_a" timestamp with time zone);
alter table public."apporteur_deals" enable row level security;
grant all on public."apporteur_deals" to anon, authenticated, service_role;
create table public."banque_dossiers" ("id" text, "user_id" uuid, "nom" text, "sponsor" text, "statut" text, "adresse" text, "commune_insee" text, "code_postal" text, "lat" double precision, "lng" double precision, "parcelle_id" text, "market_data" jsonb, "risks_data" jsonb, "smartscore_data" jsonb, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "adresse_normalisee" text, "risks_updated_at" timestamp with time zone, "risks_status" text, "risk_study_data" jsonb, "ville" text);
alter table public."banque_dossiers" enable row level security;
grant all on public."banque_dossiers" to anon, authenticated, service_role;
create table public."billing_invoices" ("id" uuid, "user_id" uuid, "stripe_invoice_id" text, "stripe_payment_intent_id" text, "stripe_customer_id" text, "invoice_type" text, "plan_code" text, "token_pack_code" text, "amount_cents" integer, "tax_cents" integer, "total_cents" integer, "currency" text, "status" text, "invoice_pdf_url" text, "invoice_hosted_url" text, "period_start" timestamp with time zone, "period_end" timestamp with time zone, "paid_at" timestamp with time zone, "failed_at" timestamp with time zone, "refunded_at" timestamp with time zone, "refund_amount_cents" integer, "created_at" timestamp with time zone);
alter table public."billing_invoices" enable row level security;
grant all on public."billing_invoices" to anon, authenticated, service_role;
create table public."billing_profiles" ("user_id" uuid, "email" text, "stripe_customer_id" text, "stripe_subscription_id" text, "stripe_price_id" text, "plan_code" text, "subscription_status" text, "subscription_current_period_start" timestamp with time zone, "subscription_current_period_end" timestamp with time zone, "subscription_canceled_at" timestamp with time zone, "trial_end" timestamp with time zone, "token_balance" integer, "is_admin" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."billing_profiles" enable row level security;
grant all on public."billing_profiles" to anon, authenticated, service_role;
create table public."comparison_sessions" ("id" uuid, "user_id" uuid, "label" character varying(200), "project_nature" character varying(50), "site_ids" jsonb, "result_snapshot" jsonb, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."comparison_sessions" enable row level security;
grant all on public."comparison_sessions" to anon, authenticated, service_role;
create table public."copilot_action_runs" ("id" uuid, "message_id" uuid, "conversation_id" uuid, "user_id" uuid, "action_kind" text, "params" jsonb, "outcome" text, "decided_by" text, "message" text, "study_id" uuid, "navigated_to" text, "created_at" timestamp with time zone);
alter table public."copilot_action_runs" enable row level security;
grant all on public."copilot_action_runs" to anon, authenticated, service_role;
create table public."copilot_analyses" ("id" uuid, "user_id" uuid, "conversation_id" uuid, "message_id" uuid, "type" text, "vertical" text, "title" text, "parcel_id" uuid, "study_id" uuid, "payload" jsonb, "pdf_url" text, "created_at" timestamp with time zone);
alter table public."copilot_analyses" enable row level security;
grant all on public."copilot_analyses" to anon, authenticated, service_role;
create table public."copilot_conversations" ("id" uuid, "user_id" uuid, "title" text, "vertical" text, "context_parcel_id" text, "context_route" text, "context_study_id" uuid, "pinned" boolean, "archived" boolean, "last_message_at" timestamp with time zone, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "projet_id" uuid);
alter table public."copilot_conversations" enable row level security;
grant all on public."copilot_conversations" to anon, authenticated, service_role;
create table public."copilot_credit_ledger" ("id" uuid, "user_id" uuid, "amount" integer, "kind" text, "reason" text, "conversation_id" uuid, "message_id" uuid, "reservation_id" uuid, "metadata" jsonb, "created_at" timestamp with time zone);
alter table public."copilot_credit_ledger" enable row level security;
grant all on public."copilot_credit_ledger" to anon, authenticated, service_role;
create table public."copilot_free_message_usage" ("user_id" uuid, "mois" date, "nb" integer, "updated_at" timestamp with time zone);
alter table public."copilot_free_message_usage" enable row level security;
grant all on public."copilot_free_message_usage" to anon, authenticated, service_role;
create table public."copilot_messages" ("id" uuid, "conversation_id" uuid, "user_id" uuid, "role" text, "content" jsonb, "mode" text, "model" text, "input_tokens" integer, "output_tokens" integer, "credits_cost" integer, "latency_ms" integer, "finish_reason" text, "error" text, "created_at" timestamp with time zone, "context_snapshot" jsonb);
alter table public."copilot_messages" enable row level security;
grant all on public."copilot_messages" to anon, authenticated, service_role;
create table public."copilot_parcel_dossier_events" ("id" uuid, "dossier_id" uuid, "user_id" uuid, "event_hash" text, "changes" jsonb, "is_read" boolean, "created_at" timestamp with time zone);
alter table public."copilot_parcel_dossier_events" enable row level security;
grant all on public."copilot_parcel_dossier_events" to anon, authenticated, service_role;
create table public."copilot_parcel_dossiers" ("id" uuid, "user_id" uuid, "conversation_id" uuid, "source_message_id" uuid, "selected_parcels" jsonb, "built_surface_m2" numeric, "cadastral_rent_per_m2" numeric, "watch_enabled" boolean, "watch_snapshot" jsonb, "checked_at" timestamp with time zone, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."copilot_parcel_dossiers" enable row level security;
grant all on public."copilot_parcel_dossiers" to anon, authenticated, service_role;
create table public."copilot_studio3d_drafts" ("conversation_id" uuid, "user_id" uuid, "payload" jsonb, "status" text, "revision" integer, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "projet_id" uuid);
alter table public."copilot_studio3d_drafts" enable row level security;
grant all on public."copilot_studio3d_drafts" to anon, authenticated, service_role;
create table public."copilot_tool_calls" ("id" uuid, "message_id" uuid, "conversation_id" uuid, "user_id" uuid, "tool_name" text, "tool_input" jsonb, "tool_output" jsonb, "status" text, "error" text, "duration_ms" integer, "created_at" timestamp with time zone);
alter table public."copilot_tool_calls" enable row level security;
grant all on public."copilot_tool_calls" to anon, authenticated, service_role;
create table public."copilot_usage_daily" ("user_id" uuid, "date" date, "quick_calls" integer, "advanced_calls" integer, "report_calls" integer, "total_tokens_in" integer, "total_tokens_out" integer, "total_credits" integer);
alter table public."copilot_usage_daily" enable row level security;
grant all on public."copilot_usage_daily" to anon, authenticated, service_role;
create table public."credit_accounts" ("id" uuid, "user_id" uuid, "current_credits" integer, "next_reset_at" timestamp with time zone, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."credit_accounts" enable row level security;
grant all on public."credit_accounts" to anon, authenticated, service_role;
create table public."credit_transactions" ("id" uuid, "user_id" uuid, "type" text, "amount" integer, "feature_key" text, "description" text, "created_at" timestamp with time zone, "admin_id" uuid, "motif" text, "solde_avant" integer, "solde_apres" integer);
alter table public."credit_transactions" enable row level security;
grant all on public."credit_transactions" to anon, authenticated, service_role;
create table public."deal_unlocks" ("id" uuid, "user_id" uuid, "deal_id" uuid, "source" text, "cost" integer, "unlocked_at" timestamp with time zone);
alter table public."deal_unlocks" enable row level security;
grant all on public."deal_unlocks" to anon, authenticated, service_role;
create table public."email_envois" ("id" uuid, "user_id" uuid, "type" text, "cle_periode" text, "mode" text, "transactionnel" boolean, "destinataire" text, "statut" text, "tentatives" integer, "fournisseur_id" text, "erreur" text, "envoye_le" timestamp with time zone, "maj_le" timestamp with time zone);
alter table public."email_envois" enable row level security;
grant all on public."email_envois" to anon, authenticated, service_role;
create table public."email_preferences" ("user_id" uuid, "conseils" boolean, "alertes_usage" boolean, "maj_le" timestamp with time zone);
alter table public."email_preferences" enable row level security;
grant all on public."email_preferences" to anon, authenticated, service_role;
create table public."free_quick_analysis_usage" ("user_id" uuid, "mois" date, "nb" integer, "updated_at" timestamp with time zone);
alter table public."free_quick_analysis_usage" enable row level security;
grant all on public."free_quick_analysis_usage" to anon, authenticated, service_role;
create table public."implantation_sessions" ("id" uuid, "user_id" uuid, "parcel_id" text, "commune_insee" text, "sdp_m2" numeric, "project_nature" text, "title" text, "payload" jsonb, "version" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "expires_at" timestamp with time zone);
alter table public."implantation_sessions" enable row level security;
grant all on public."implantation_sessions" to anon, authenticated, service_role;
create table public."invoice_lines" ("id" uuid, "invoice_id" uuid, "label" text, "description" text, "quantity" numeric, "unit_price_ht_cents" integer, "total_ht_cents" integer, "sort_order" integer, "created_at" timestamp with time zone);
alter table public."invoice_lines" enable row level security;
grant all on public."invoice_lines" to anon, authenticated, service_role;
create table public."invoices" ("id" uuid, "invoice_number" text, "quote_id" uuid, "organization_id" uuid, "company_name" text, "contact_name" text, "contact_email" text, "status" text, "issue_date" date, "due_date" date, "amount_ht_cents" integer, "vat_rate_bps" integer, "vat_amount_cents" integer, "amount_ttc_cents" integer, "currency" text, "notes" text, "paid_at" timestamp with time zone, "pdf_url" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "recipient_user_id" uuid);
alter table public."invoices" enable row level security;
grant all on public."invoices" to anon, authenticated, service_role;
create table public."listing_photos" ("id" uuid, "listing_id" uuid, "storage_path" text, "sort_order" integer, "created_at" timestamp with time zone);
alter table public."listing_photos" enable row level security;
grant all on public."listing_photos" to anon, authenticated, service_role;
create table public."listings" ("id" uuid, "created_at" timestamp with time zone, "search_id" uuid, "source" text, "source_id" text, "title" text, "url" text, "price" numeric, "surface" numeric, "city" text, "zipcode" text, "raw_data" jsonb, "smartscore" numeric, "user_id" uuid, "description" text, "type_bien" text, "rooms" integer, "bedrooms" integer, "postal_code" text, "address" text, "latitude" double precision, "longitude" double precision, "status" text, "updated_at" timestamp with time zone, "iris_code" text, "iris_name" text, "district_label" text, "geo_precision" text, "geo_source" text, "geo_confidence" integer, "price_m2" numeric, "surface_m2" numeric, "land_surface_m2" numeric);
alter table public."listings" enable row level security;
grant all on public."listings" to anon, authenticated, service_role;
create table public."market_refresh_usage" ("id" uuid, "user_id" uuid, "zip_code" text, "refresh_date" date, "created_at" timestamp with time zone);
alter table public."market_refresh_usage" enable row level security;
grant all on public."market_refresh_usage" to anon, authenticated, service_role;
create table public."market_watch_zones" ("id" uuid, "user_id" uuid, "zone_key" text, "city" text, "zip_code" text, "transaction_mode" text, "is_active" boolean, "refresh_interval_minutes" integer, "last_ingest_at" timestamp with time zone, "last_dedupe_at" timestamp with time zone, "last_metrics_at" timestamp with time zone, "last_score_at" timestamp with time zone, "last_success_at" timestamp with time zone, "last_error_at" timestamp with time zone, "last_error_message" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."market_watch_zones" enable row level security;
grant all on public."market_watch_zones" to anon, authenticated, service_role;
create table public."market_zone_refresh_log" ("id" uuid, "zone_key" text, "user_id" uuid, "fetched_adverts" integer, "retained_count" integer, "upserted" integer, "opportunities_computed" integer, "roi_score" numeric(5,2), "ingest_skipped" boolean, "skip_reason" text, "early_bail" boolean, "cost_efficiency_signal" text, "pages_fetched" integer, "created_at" timestamp with time zone);
alter table public."market_zone_refresh_log" enable row level security;
grant all on public."market_zone_refresh_log" to anon, authenticated, service_role;
create table public."opportunities" ("id" uuid, "listing_id" uuid, "status" public.opportunity_status, "comparable_scope" public.comparable_scope, "dvf_sample_size" integer, "dvf_price_m2_median" numeric(12,2), "dvf_price_m2_p25" numeric(12,2), "dvf_price_m2_p75" numeric(12,2), "discount_pct" numeric(8,4), "discount_score_raw" numeric(8,2), "discount_score_effective" numeric(8,2), "market_score" numeric(8,2), "liquidity_score" numeric(8,2), "renovation_score" numeric(8,2), "rarity_score" numeric(8,2), "confidence_score" numeric(8,2), "geo_reliability_score" numeric(8,2), "opportunity_score" numeric(8,2), "geo_confidence" integer, "geo_weight" numeric(5,2), "scoring_version" text, "scoring_context" jsonb, "signal_label" text, "confidence_label" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "source_id" text, "address" text, "property_type" text, "listing_created_at" timestamp with time zone, "first_seen_at" timestamp with time zone, "last_seen_at" timestamp with time zone, "days_on_market" integer, "price_history" jsonb, "portal_count" integer, "relist_count" integer, "area_bucket" text, "market_price_m2" numeric, "market_price_m2_low" numeric, "market_price_m2_high" numeric, "discount_score" numeric, "seller_pressure_score" numeric, "watchlist_fit_score" numeric, "momentum_score" numeric, "data_confidence_score" numeric, "opportunity_label" text, "reasons" jsonb, "risk_flags" jsonb, "decision_hint" text, "refreshed_at" timestamp with time zone, "user_id" uuid, "watchlist_id" uuid, "zip_code" text, "discount_vs_market_pct" numeric, "trigger_summary" text, "pillar_scores" jsonb, "title" text, "city" text, "price_eur" numeric, "surface_m2" numeric);
alter table public."opportunities" enable row level security;
grant all on public."opportunities" to anon, authenticated, service_role;
create table public."opportunity_events" ("id" uuid, "opportunity_id" uuid, "event_type" text, "event_label" text, "event_payload" jsonb, "created_at" timestamp with time zone);
alter table public."opportunity_events" enable row level security;
grant all on public."opportunity_events" to anon, authenticated, service_role;
create table public."opportunity_watch_events" ("id" uuid, "watch_id" uuid, "user_id" uuid, "event_type" text, "listing_key" text, "url" text, "title" text, "price" numeric, "previous_price" numeric, "price_delta_pct" numeric, "score" integer, "payload" jsonb, "seen" boolean, "created_at" timestamp with time zone);
alter table public."opportunity_watch_events" enable row level security;
grant all on public."opportunity_watch_events" to anon, authenticated, service_role;
create table public."opportunity_watches" ("id" uuid, "user_id" uuid, "label" text, "city" text, "zip_code" text, "strategy" text, "criteria" jsonb, "min_score" integer, "frequency" text, "notify_inapp" boolean, "notify_email" boolean, "active" boolean, "last_run_at" timestamp with time zone, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "max_listings" integer);
alter table public."opportunity_watches" enable row level security;
grant all on public."opportunity_watches" to anon, authenticated, service_role;
create table public."organisation_members" ("id" uuid, "organisation_id" uuid, "user_id" uuid, "role" text, "created_at" timestamp with time zone);
alter table public."organisation_members" enable row level security;
grant all on public."organisation_members" to anon, authenticated, service_role;
create table public."organisations" ("id" uuid, "name" text, "slug" text, "metadata" jsonb, "created_at" timestamp with time zone, "plan_code" text);
alter table public."organisations" enable row level security;
grant all on public."organisations" to anon, authenticated, service_role;
create table public."pipeline_alerts" ("id" uuid, "deal_id" uuid, "deal_label" character varying(200), "user_id" uuid, "category" character varying(30), "severity" character varying(10), "title" character varying(200), "description" text, "previous_value" numeric, "current_value" numeric, "delta" numeric, "delta_pct" numeric, "pillar" character varying(30), "action_label" character varying(100), "action_route" character varying(200), "created_at" timestamp with time zone, "read_at" timestamp with time zone, "dismissed_at" timestamp with time zone);
alter table public."pipeline_alerts" enable row level security;
grant all on public."pipeline_alerts" to anon, authenticated, service_role;
create table public."plan_relectures" ("id" uuid, "user_id" uuid, "piece_jointe" text, "page" integer, "niveau_id" text, "empreinte_plan" text, "conversation_id" uuid, "appel_id" text, "version" text, "relecture" jsonb, "decisions" jsonb, "application" jsonb, "cout_jetons" integer, "cout_jetons_reserves" integer, "cout_eur_ht" numeric(10,4), "jetons_entree" integer, "jetons_sortie" integer, "modele" text, "cree_le" timestamp with time zone, "maj_le" timestamp with time zone);
alter table public."plan_relectures" enable row level security;
grant all on public."plan_relectures" to anon, authenticated, service_role;
create table public."plu_user_overrides_v1" ("id" uuid, "user_id" uuid, "document_id" uuid, "commune_insee" text, "zone_code" text, "overrides" jsonb, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."plu_user_overrides_v1" enable row level security;
grant all on public."plu_user_overrides_v1" to anon, authenticated, service_role;
create table public."project_followups" ("id" uuid, "user_id" uuid, "project_key" text, "title" text, "payload" jsonb, "revision" integer, "updated_at" timestamp with time zone);
alter table public."project_followups" enable row level security;
grant all on public."project_followups" to anon, authenticated, service_role;
create table public."project_unlocks" ("id" uuid, "user_id" uuid, "space" text, "project_id" text, "ledger_id" text, "unlocked_at" timestamp with time zone);
alter table public."project_unlocks" enable row level security;
grant all on public."project_unlocks" to anon, authenticated, service_role;
create table public."promoteur_profiles" ("id" uuid, "owner_type" text, "owner_id" uuid, "code" text, "label" text, "description" text, "params" jsonb, "is_default" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."promoteur_profiles" enable row level security;
grant all on public."promoteur_profiles" to anon, authenticated, service_role;
create table public."promoteur_studies" ("id" uuid, "user_id" uuid, "title" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "foncier_parcel_ids" text[], "foncier_focus_id" text, "foncier_commune_insee" text, "foncier_commune_nom" text, "foncier_surface_m2" numeric, "foncier_parcels_raw" jsonb, "foncier_done" boolean, "plu_zone_code" text, "plu_zone_libelle" text, "plu_ruleset" jsonb, "plu_source" text, "plu_done" boolean, "marche_data" jsonb, "marche_done" boolean, "risques_data" jsonb, "risques_done" boolean, "bilan_data" jsonb, "bilan_done" boolean, "smart_score" numeric, "decision" text, "committee_notes" text, "last_opened_step" text, "tags" text[], "status" text, "foncier" jsonb, "plu" jsonb, "conception" jsonb, "marche" jsonb, "risques" jsonb, "evaluation" jsonb, "bilan" jsonb, "implantation2d" jsonb, "plu_derogation" jsonb, "projet_id" uuid);
alter table public."promoteur_studies" enable row level security;
grant all on public."promoteur_studies" to anon, authenticated, service_role;
create table public."promoteur_study_steps" ("id" uuid, "study_id" uuid, "step" text, "status" text, "inputs_hash" text, "summary" jsonb, "produced_by" text, "produced_at" timestamp with time zone, "error" text, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."promoteur_study_steps" enable row level security;
grant all on public."promoteur_study_steps" to anon, authenticated, service_role;
create table public."quick_analysis_tickets" ("id" uuid, "user_id" uuid, "source" text, "montant" integer, "statut" text, "libelle" text, "created_at" timestamp with time zone, "closed_at" timestamp with time zone);
alter table public."quick_analysis_tickets" enable row level security;
grant all on public."quick_analysis_tickets" to anon, authenticated, service_role;
create table public."quote_lines" ("id" uuid, "quote_id" uuid, "label" text, "description" text, "quantity" numeric, "unit_price_ht_cents" integer, "total_ht_cents" integer, "sort_order" integer, "created_at" timestamp with time zone);
alter table public."quote_lines" enable row level security;
grant all on public."quote_lines" to anon, authenticated, service_role;
create table public."quotes" ("id" uuid, "quote_number" text, "organization_id" uuid, "company_name" text, "contact_name" text, "contact_email" text, "target_space" text, "status" text, "amount_ht_cents" integer, "vat_rate_bps" integer, "vat_amount_cents" integer, "amount_ttc_cents" integer, "notes" text, "accepted_at" timestamp with time zone, "converted_to_invoice_at" timestamp with time zone, "invoice_id" uuid, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "recipient_user_id" uuid);
alter table public."quotes" enable row level security;
grant all on public."quotes" to anon, authenticated, service_role;
create table public."smartscore_history" ("id" uuid, "computed_at" timestamp with time zone, "commune_insee" character varying(5), "departement" character varying(3), "lat" double precision, "lon" double precision, "project_nature" character varying(50), "zone_type" character varying(10), "score_global" smallint, "pillar_scores" jsonb, "weights_used" jsonb, "essential_services_score" smallint, "rural_accessibility_score" smallint, "dvf_median_m2" numeric, "dvf_transactions_count" integer, "population" integer, "study_id" uuid, "deal_id" uuid, "user_id" uuid, "smartscore_version" character varying(10));
alter table public."smartscore_history" enable row level security;
grant all on public."smartscore_history" to anon, authenticated, service_role;
create table public."smartscore_user_weights" ("id" uuid, "user_id" uuid, "space" character varying(20), "project_nature" character varying(50), "label" character varying(100), "weights" jsonb, "is_default" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."smartscore_user_weights" enable row level security;
grant all on public."smartscore_user_weights" to anon, authenticated, service_role;
create table public."sourcing_items" ("id" uuid, "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "user_id" uuid, "profile_target" text, "status" text, "input_json" jsonb, "normalized_json" jsonb, "geocode_json" jsonb, "context_json" jsonb, "score_json" jsonb, "code_postal" text, "commune_insee" text, "error_message" text, "error_at" timestamp with time zone);
alter table public."sourcing_items" enable row level security;
grant all on public."sourcing_items" to anon, authenticated, service_role;
create table public."token_ledger" ("id" uuid, "user_id" uuid, "direction" text, "amount" integer, "balance_after" integer, "reason" text, "feature_code" text, "source_ref" text, "metadata" jsonb, "is_admin_action" boolean, "created_at" timestamp with time zone);
alter table public."token_ledger" enable row level security;
grant all on public."token_ledger" to anon, authenticated, service_role;
create table public."user_ai_preferences" ("user_id" uuid, "learning_enabled" boolean, "updated_at" timestamp with time zone, "proactif_actif" boolean, "budget_proactif_mensuel" integer, "proactif_consomme_mois" integer, "proactif_mois" date);
alter table public."user_ai_preferences" enable row level security;
grant all on public."user_ai_preferences" to anon, authenticated, service_role;
create table public."user_events" ("id" bigint, "user_id" uuid, "event_type" text, "payload" jsonb, "session_id" text, "occurred_at" timestamp with time zone);
alter table public."user_events" enable row level security;
grant all on public."user_events" to anon, authenticated, service_role;
create table public."user_onboarding" ("user_id" uuid, "profil" text, "encart_ferme_le" timestamp with time zone, "checklist_fermee_le" timestamp with time zone, "termine_le" timestamp with time zone, "etapes" jsonb, "cree_le" timestamp with time zone, "maj_le" timestamp with time zone);
alter table public."user_onboarding" enable row level security;
grant all on public."user_onboarding" to anon, authenticated, service_role;
create table public."user_opportunity_views" ("id" uuid, "user_id" uuid, "opportunity_id" uuid, "is_seen" boolean, "is_saved" boolean, "is_dismissed" boolean, "first_seen_at" timestamp with time zone, "last_seen_at" timestamp with time zone, "saved_at" timestamp with time zone, "dismissed_at" timestamp with time zone, "created_at" timestamp with time zone);
alter table public."user_opportunity_views" enable row level security;
grant all on public."user_opportunity_views" to anon, authenticated, service_role;
create table public."user_watchlist_matches" ("id" uuid, "watchlist_id" uuid, "property_cluster_id" uuid, "first_matched_at" timestamp with time zone, "last_matched_at" timestamp with time zone, "is_active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."user_watchlist_matches" enable row level security;
grant all on public."user_watchlist_matches" to anon, authenticated, service_role;
create table public."user_watchlists" ("id" uuid, "user_id" uuid, "name" text, "city" text, "zip_code" text, "property_type" text, "min_price" numeric(14,2), "max_price" numeric(14,2), "min_surface_m2" numeric(10,2), "max_surface_m2" numeric(10,2), "min_opportunity_score" integer, "min_confidence_score" integer, "is_active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."user_watchlists" enable row level security;
grant all on public."user_watchlists" to anon, authenticated, service_role;
create table public."user_zone_notifications" ("id" uuid, "user_id" uuid, "zone_alert_id" uuid, "is_sent" boolean, "is_read" boolean, "created_at" timestamp with time zone);
alter table public."user_zone_notifications" enable row level security;
grant all on public."user_zone_notifications" to anon, authenticated, service_role;
create table public."users_profiles" ("id" uuid, "full_name" text, "plan" text, "credits" integer, "created_at" timestamp with time zone);
alter table public."users_profiles" enable row level security;
grant all on public."users_profiles" to anon, authenticated, service_role;
create table public."watch_zones" ("id" uuid, "user_id" uuid, "label" text, "city" text, "postal_code" text, "insee_code" text, "district_label" text, "iris_code" text, "lat" double precision, "lng" double precision, "radius_m" integer, "is_active" boolean, "created_at" timestamp with time zone, "updated_at" timestamp with time zone);
alter table public."watch_zones" enable row level security;
grant all on public."watch_zones" to anon, authenticated, service_role;
create table public."watchlist_alert_notifications" ("id" uuid, "watchlist_id" uuid, "property_cluster_id" uuid, "alert_type" text, "observed_date" date, "sent_at" timestamp with time zone, "delivery_channel" text, "created_at" timestamp with time zone);
alter table public."watchlist_alert_notifications" enable row level security;
grant all on public."watchlist_alert_notifications" to anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.admin_users a
    where a.user_id = auth.uid()
      and a.is_active = true
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_org_admin(org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.organisation_members
    where organisation_id = org_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_org_member(org_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.organisation_members
    where organisation_id = org_id
      and user_id = auth.uid()
  );
$function$;
CREATE OR REPLACE FUNCTION public.is_org_member(org_id uuid, role_allowed text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.organisation_members m
    WHERE m.organisation_id = org_id
      AND m.user_id = (SELECT auth.uid())
      AND (m.role = ANY(role_allowed) OR (SELECT auth.uid()) IS NULL AND false)
  );
$function$;
create policy "admin_users_delete_admin_only" on public."admin_users" as permissive for delete to "authenticated" using (is_current_user_admin());
create policy "admin_users_delete_service_only" on public."admin_users" as permissive for delete to "authenticated" using (false);
create policy "admin_users_insert_admin_only" on public."admin_users" as permissive for insert to "authenticated" with check (is_current_user_admin());
create policy "admin_users_insert_service_only" on public."admin_users" as permissive for insert to "authenticated" with check (false);
create policy "admin_users_no_delete" on public."admin_users" as permissive for delete to "authenticated" using (false);
create policy "admin_users_no_insert" on public."admin_users" as permissive for insert to "authenticated" with check (false);
create policy "admin_users_no_update" on public."admin_users" as permissive for update to "authenticated" using (false) with check (false);
create policy "admin_users_select_own_row" on public."admin_users" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "admin_users_select_self_or_admin" on public."admin_users" as permissive for select to "authenticated" using (is_current_user_admin());
create policy "admin_users_update_admin_only" on public."admin_users" as permissive for update to "authenticated" using (is_current_user_admin()) with check (is_current_user_admin());
create policy "admin_users_update_service_only" on public."admin_users" as permissive for update to "authenticated" using (false) with check (false);
create policy "user can read own admin row" on public."admin_users" as permissive for select to public using ((auth.uid() = user_id));
create policy "users can read own admin row" on public."admin_users" as permissive for select to public using ((auth.uid() = user_id));
create policy "analyses_insert_own" on public."analyses" as permissive for insert to public with check (((auth.uid() = user_id) OR (user_id IS NULL)));
create policy "analyses_select_own" on public."analyses" as permissive for select to public using (((auth.uid() = user_id) OR (user_id IS NULL)));
create policy "analyses_update_own" on public."analyses" as permissive for update to public using ((auth.uid() = user_id));
create policy "ao_watch_events_select_own" on public."ao_watch_events" as permissive for select to public using ((auth.uid() = user_id));
create policy "ao_watch_events_update_own" on public."ao_watch_events" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "ao_watches_delete_own" on public."ao_watches" as permissive for delete to public using ((auth.uid() = user_id));
create policy "ao_watches_insert_own" on public."ao_watches" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "ao_watches_select_own" on public."ao_watches" as permissive for select to public using ((auth.uid() = user_id));
create policy "ao_watches_update_own" on public."ao_watches" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "api_comptes_select_own" on public."api_comptes" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "api_keys_insert_own" on public."api_keys" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "api_keys_select_own" on public."api_keys" as permissive for select to public using ((auth.uid() = user_id));
create policy "api_keys_update_own" on public."api_keys" as permissive for update to public using ((auth.uid() = user_id));
create policy "api_usage_logs_no_client_insert" on public."api_usage_logs" as permissive for insert to "anon", "authenticated" with check (false);
create policy "api_usage_logs_no_client_update" on public."api_usage_logs" as permissive for update to "anon", "authenticated" using (false) with check (false);
create policy "api_usage_select_own" on public."api_usage_logs" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM api_keys k
  WHERE ((k.id = api_usage_logs.api_key_id) AND (k.user_id = auth.uid())))));
create policy "apporteur_deals_delete" on public."apporteur_deals" as permissive for delete to public using ((auth.uid() = user_id));
create policy "apporteur_deals_insert" on public."apporteur_deals" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "apporteur_deals_select" on public."apporteur_deals" as permissive for select to "authenticated" using (((auth.uid() = user_id) OR (auth.uid() = transmis_a)));
create policy "apporteur_deals_update" on public."apporteur_deals" as permissive for update to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "banque_dossiers_delete_own" on public."banque_dossiers" as permissive for delete to "authenticated" using ((user_id = auth.uid()));
create policy "banque_dossiers_insert_own" on public."banque_dossiers" as permissive for insert to "authenticated" with check ((user_id = auth.uid()));
create policy "banque_dossiers_select_own" on public."banque_dossiers" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "banque_dossiers_update_own" on public."banque_dossiers" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "User: own invoices" on public."billing_invoices" as permissive for select to public using ((auth.uid() = user_id));
create policy "User: own profile" on public."billing_profiles" as permissive for select to public using ((auth.uid() = user_id));
create policy "comparison_sessions_owner_all" on public."comparison_sessions" as permissive for all to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "copilot_action_runs_owner_insert" on public."copilot_action_runs" as permissive for insert to public with check (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM copilot_messages m
  WHERE ((m.id = copilot_action_runs.message_id) AND (m.user_id = auth.uid()))))));
create policy "copilot_action_runs_owner_select" on public."copilot_action_runs" as permissive for select to public using ((auth.uid() = user_id));
create policy "copilot_analysis_owner_select" on public."copilot_analyses" as permissive for select to public using ((auth.uid() = user_id));
create policy "copilot_conv_owner_delete" on public."copilot_conversations" as permissive for delete to public using ((auth.uid() = user_id));
create policy "copilot_conv_owner_insert" on public."copilot_conversations" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "copilot_conv_owner_select" on public."copilot_conversations" as permissive for select to public using ((auth.uid() = user_id));
create policy "copilot_conv_owner_update" on public."copilot_conversations" as permissive for update to public using ((auth.uid() = user_id));
create policy "copilot_credit_owner_select" on public."copilot_credit_ledger" as permissive for select to public using ((auth.uid() = user_id));
create policy "lecture de son quota de messages Mimmo" on public."copilot_free_message_usage" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "copilot_msg_owner_select" on public."copilot_messages" as permissive for select to public using ((auth.uid() = user_id));
create policy "dossier events select owner" on public."copilot_parcel_dossier_events" as permissive for select to public using ((auth.uid() = user_id));
create policy "dossier delete owner" on public."copilot_parcel_dossiers" as permissive for delete to public using ((auth.uid() = user_id));
create policy "dossier insert owner" on public."copilot_parcel_dossiers" as permissive for insert to public with check (((auth.uid() = user_id) AND (EXISTS ( SELECT 1
   FROM copilot_conversations c
  WHERE ((c.id = copilot_parcel_dossiers.conversation_id) AND (c.user_id = auth.uid()))))));
create policy "dossier select owner" on public."copilot_parcel_dossiers" as permissive for select to public using ((auth.uid() = user_id));
create policy "dossier update owner" on public."copilot_parcel_dossiers" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "studio3d_draft_read_owner" on public."copilot_studio3d_drafts" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "copilot_tool_owner_select" on public."copilot_tool_calls" as permissive for select to public using ((auth.uid() = user_id));
create policy "copilot_usage_owner_select" on public."copilot_usage_daily" as permissive for select to public using ((auth.uid() = user_id));
create policy "User can read own credit account" on public."credit_accounts" as permissive for select to public using ((auth.uid() = user_id));
create policy "credit_accounts_select_admin" on public."credit_accounts" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = auth.uid()) AND (admin_users.is_active = true)))));
create policy "credit_accounts_select_own" on public."credit_accounts" as permissive for select to public using ((auth.uid() = user_id));
create policy "User can read own credit transactions" on public."credit_transactions" as permissive for select to public using ((auth.uid() = user_id));
create policy "credit_transactions_select_admin" on public."credit_transactions" as permissive for select to public using ((EXISTS ( SELECT 1
   FROM admin_users
  WHERE ((admin_users.user_id = auth.uid()) AND (admin_users.is_active = true)))));
create policy "credit_transactions_select_own" on public."credit_transactions" as permissive for select to public using ((auth.uid() = user_id));
create policy "deal_unlocks_select" on public."deal_unlocks" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "email_envois lecture des siens" on public."email_envois" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "email_preferences création des siennes" on public."email_preferences" as permissive for insert to "authenticated" with check ((user_id = auth.uid()));
create policy "email_preferences lecture des siennes" on public."email_preferences" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "email_preferences modification des siennes" on public."email_preferences" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "lecture de son quota d'analyses gratuites" on public."free_quick_analysis_usage" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "insert_own_sessions" on public."implantation_sessions" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "select_own_sessions" on public."implantation_sessions" as permissive for select to public using ((auth.uid() = user_id));
create policy "update_own_sessions" on public."implantation_sessions" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "admin full invoice_lines" on public."invoice_lines" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))) with check ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE)))));
create policy "client reads own invoice_lines" on public."invoice_lines" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_lines.invoice_id) AND (i.recipient_user_id = auth.uid())))));
create policy "invoice_lines_admin_all" on public."invoice_lines" as permissive for all to "authenticated" using (is_current_user_admin()) with check (is_current_user_admin());
create policy "admin full invoices" on public."invoices" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))) with check ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE)))));
create policy "client reads own invoices" on public."invoices" as permissive for select to "authenticated" using ((recipient_user_id = auth.uid()));
create policy "invoices_admin_all" on public."invoices" as permissive for all to "authenticated" using (is_current_user_admin()) with check (is_current_user_admin());
create policy "Photos visibles" on public."listing_photos" as permissive for select to public using (true);
create policy "Uploader photo seulement pour ses listings" on public."listing_photos" as permissive for insert to public with check ((EXISTS ( SELECT 1
   FROM listings l
  WHERE ((l.id = listing_photos.listing_id) AND (l.user_id = auth.uid())))));
create policy "market_refresh_usage_own" on public."market_refresh_usage" as permissive for all to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "market_watch_zones_own" on public."market_watch_zones" as permissive for all to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "users_read_own_logs" on public."market_zone_refresh_log" as permissive for select to public using ((auth.uid() = user_id));
create policy "opportunities_own" on public."opportunities" as permissive for all to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "opportunity_events_own" on public."opportunity_events" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM opportunities o
  WHERE ((o.id = opportunity_events.opportunity_id) AND (o.user_id = auth.uid())))));
create policy "oevents_select" on public."opportunity_watch_events" as permissive for select to public using ((auth.uid() = user_id));
create policy "oevents_update" on public."opportunity_watch_events" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "owatches_delete" on public."opportunity_watches" as permissive for delete to public using ((auth.uid() = user_id));
create policy "owatches_insert" on public."opportunity_watches" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "owatches_select" on public."opportunity_watches" as permissive for select to public using ((auth.uid() = user_id));
create policy "owatches_update" on public."opportunity_watches" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "memberships: delete by owner/admin" on public."organisation_members" as permissive for delete to "authenticated" using (is_org_admin(organisation_id));
create policy "memberships: insert by owner/admin" on public."organisation_members" as permissive for insert to "authenticated" with check (is_org_admin(organisation_id));
create policy "memberships: select my orgs" on public."organisation_members" as permissive for select to "authenticated" using (((user_id = auth.uid()) OR is_org_member(organisation_id)));
create policy "memberships: update by owner/admin" on public."organisation_members" as permissive for update to "authenticated" using (is_org_admin(organisation_id)) with check (is_org_admin(organisation_id));
create policy "orgs: delete by owner" on public."organisations" as permissive for delete to "authenticated" using ((EXISTS ( SELECT 1
   FROM organisation_members m
  WHERE ((m.organisation_id = organisations.id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::text)))));
create policy "orgs: insert by authenticated" on public."organisations" as permissive for insert to "authenticated" with check ((( SELECT auth.uid() AS uid) IS NOT NULL));
create policy "orgs: select if member" on public."organisations" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM organisation_members m
  WHERE ((m.organisation_id = organisations.id) AND (m.user_id = ( SELECT auth.uid() AS uid))))));
create policy "orgs: update by owner" on public."organisations" as permissive for update to "authenticated" using ((EXISTS ( SELECT 1
   FROM organisation_members m
  WHERE ((m.organisation_id = organisations.id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::text)))));
create policy "pipeline_alerts_owner_rw" on public."pipeline_alerts" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "plan_relectures_select_proprietaire" on public."plan_relectures" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "plan_relectures_update_proprietaire" on public."plan_relectures" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "plu_user_overrides_v1_owner_rw" on public."plu_user_overrides_v1" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "project_followups_owner" on public."project_followups" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "own_unlocks_select" on public."project_unlocks" as permissive for select to public using ((auth.uid() = user_id));
create policy "promoteur_profiles_owner_delete" on public."promoteur_profiles" as permissive for delete to "authenticated" using (((owner_id = auth.uid()) OR is_current_user_admin()));
create policy "promoteur_profiles_owner_insert" on public."promoteur_profiles" as permissive for insert to "authenticated" with check (((owner_id = auth.uid()) OR is_current_user_admin()));
create policy "promoteur_profiles_owner_update" on public."promoteur_profiles" as permissive for update to "authenticated" using (((owner_id = auth.uid()) OR is_current_user_admin())) with check (((owner_id = auth.uid()) OR is_current_user_admin()));
create policy "promoteur_profiles_select" on public."promoteur_profiles" as permissive for select to "authenticated" using (((is_default = true) OR (owner_id = auth.uid()) OR is_current_user_admin()));
create policy "promoteur_studies_owner" on public."promoteur_studies" as permissive for all to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "users_own_studies" on public."promoteur_studies" as permissive for all to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "promoteur_study_steps_owner_rw" on public."promoteur_study_steps" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM promoteur_studies s
  WHERE ((s.id = promoteur_study_steps.study_id) AND (s.user_id = auth.uid()))))) with check ((EXISTS ( SELECT 1
   FROM promoteur_studies s
  WHERE ((s.id = promoteur_study_steps.study_id) AND (s.user_id = auth.uid())))));
create policy "lecture de ses tickets d'analyse rapide" on public."quick_analysis_tickets" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "admin full quote_lines" on public."quote_lines" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))) with check ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE)))));
create policy "client reads own quote_lines" on public."quote_lines" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM quotes q
  WHERE ((q.id = quote_lines.quote_id) AND (q.recipient_user_id = auth.uid()) AND (q.status <> 'draft'::text)))));
create policy "quote_lines_admin_all" on public."quote_lines" as permissive for all to "authenticated" using (is_current_user_admin()) with check (is_current_user_admin());
create policy "admin full quotes" on public."quotes" as permissive for all to "authenticated" using ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE))))) with check ((EXISTS ( SELECT 1
   FROM admin_users a
  WHERE ((a.user_id = auth.uid()) AND (a.is_active IS NOT FALSE)))));
create policy "client reads own quotes" on public."quotes" as permissive for select to "authenticated" using (((recipient_user_id = auth.uid()) AND (status <> 'draft'::text)));
create policy "quotes_admin_all" on public."quotes" as permissive for all to "authenticated" using (is_current_user_admin()) with check (is_current_user_admin());
create policy "smartscore_history_owner_rw" on public."smartscore_history" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "smartscore_user_weights_owner_rw" on public."smartscore_user_weights" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Anonymous can insert items" on public."sourcing_items" as permissive for insert to "anon" with check ((user_id IS NULL));
create policy "Service role has full access" on public."sourcing_items" as permissive for all to "service_role" using (true) with check (true);
create policy "Users can delete their own items" on public."sourcing_items" as permissive for delete to "authenticated" using ((user_id = auth.uid()));
create policy "Users can insert their own items" on public."sourcing_items" as permissive for insert to "authenticated" with check (((user_id = auth.uid()) OR (user_id IS NULL)));
create policy "Users can update their own items" on public."sourcing_items" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Users can view their own items" on public."sourcing_items" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "User: own ledger" on public."token_ledger" as permissive for select to public using ((auth.uid() = user_id));
create policy "uap_delete_own" on public."user_ai_preferences" as permissive for delete to public using ((auth.uid() = user_id));
create policy "uap_insert_own" on public."user_ai_preferences" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "uap_select_own" on public."user_ai_preferences" as permissive for select to public using ((auth.uid() = user_id));
create policy "uap_update_own" on public."user_ai_preferences" as permissive for update to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "ue_delete_own" on public."user_events" as permissive for delete to public using ((auth.uid() = user_id));
create policy "ue_insert_own" on public."user_events" as permissive for insert to public with check ((auth.uid() = user_id));
create policy "ue_select_own" on public."user_events" as permissive for select to public using ((auth.uid() = user_id));
create policy "user_onboarding création de la sienne" on public."user_onboarding" as permissive for insert to "authenticated" with check ((user_id = auth.uid()));
create policy "user_onboarding lecture de la sienne" on public."user_onboarding" as permissive for select to "authenticated" using ((user_id = auth.uid()));
create policy "user_onboarding modification de la sienne" on public."user_onboarding" as permissive for update to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "user_opportunity_views_insert_own" on public."user_opportunity_views" as permissive for insert to "authenticated" with check ((auth.uid() = user_id));
create policy "user_opportunity_views_select_own" on public."user_opportunity_views" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "user_opportunity_views_update_own" on public."user_opportunity_views" as permissive for update to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "user_watchlist_matches_owner_ro" on public."user_watchlist_matches" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM user_watchlists w
  WHERE ((w.id = user_watchlist_matches.watchlist_id) AND (w.user_id = auth.uid())))));
create policy "user_watchlists_owner_rw" on public."user_watchlists" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "user_zone_notifications_owner_rw" on public."user_zone_notifications" as permissive for all to "authenticated" using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "user_can_select_own_profile" on public."users_profiles" as permissive for select to "authenticated" using ((auth.uid() = id));
create policy "watch_zones_delete_own" on public."watch_zones" as permissive for delete to "authenticated" using ((auth.uid() = user_id));
create policy "watch_zones_insert_own" on public."watch_zones" as permissive for insert to "authenticated" with check ((auth.uid() = user_id));
create policy "watch_zones_select_own" on public."watch_zones" as permissive for select to "authenticated" using ((auth.uid() = user_id));
create policy "watch_zones_update_own" on public."watch_zones" as permissive for update to "authenticated" using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "watchlist_alert_notifications_owner_ro" on public."watchlist_alert_notifications" as permissive for select to "authenticated" using ((EXISTS ( SELECT 1
   FROM user_watchlists w
  WHERE ((w.id = watchlist_alert_notifications.watchlist_id) AND (w.user_id = auth.uid())))));
