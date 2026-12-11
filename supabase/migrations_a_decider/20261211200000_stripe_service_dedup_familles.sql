-- [À DÉCIDER — NON APPLIQUÉE] STRIPE-SERVICE-1 (11/12/2026).
-- =============================================================================
-- STRIPE-SERVICE-1 — mise en service de Stripe : crédit de jetons UNE seule fois, abonnements Studio / API à part
-- -----------------------------------------------------------------------------
-- ⚠️ À APPLIQUER PAR L'ÉDITEUR SQL, PAS PAR « supabase db push » (fichier volontairement hors de supabase/migrations).
-- À appliquer AVANT de déployer stripe-webhook (Stripe n'est pas encore en production : aucune donnée à reprendre).
-- Prérequis : MC-0b (20261201140000_mc0b_solde_unique.sql : apply_token_ledger_entry sur credit_accounts).
--
-- 1. public.billing_stripe_mouvements : une ligne par mouvement de jetons venu de Stripe, clé = référence stable
--    (stripe_invoice:<id facture> pour un crédit, stripe_remboursement:<id facture> pour un retrait).
--    apply_token_ledger_entry ne dédoublonne PAS (p_source_ref ne sert qu'au libellé de credit_transactions) :
--    sans cette table, un événement rejoué créditerait deux fois.
-- 2. public.appliquer_mouvement_stripe_unique(...) : réserve la référence ET applique le mouvement dans la MÊME
--    transaction (insert … on conflict do nothing) ; une référence déjà vue → {"deja_applique": true}, rien ne bouge.
--    Réservée au service_role (le webhook).
-- 3. public.billing_abonnements_famille : abonnements Studio 3D (studio_*) et API (api_*), une ligne par abonnement
--    Stripe. billing_profiles.plan_code / subscription_status restent la formule PLATEFORME (basique / avance / pro),
--    lue par formule_active(), getUserPlan, syncPlanFromServer… et ne sont plus écrasés par un abonnement Studio / API.
--    Lecture : le titulaire et les administrateurs ; écriture : service_role seul.
--
-- Sans cette migration : le webhook dédoublonne quand même par une lecture préalable de credit_transactions (moins
-- sûr en cas d'événements simultanés) ; un abonnement Studio / API est refusé avec un message clair (le webhook
-- répond 500 et Stripe réessaie plus tard) — la formule plateforme n'est jamais écrasée.
-- Aucun solde, aucune formule, aucune grille n'est modifié par cette migration.
-- Retour arrière : supabase/migrations_a_decider/20261211200000_stripe_service_dedup_familles_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regprocedure('public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean)') is null
     or to_regclass('public.billing_profiles') is null
     or to_regprocedure('public.is_current_user_admin()') is null then
    raise exception 'Prérequis absents (MC-0b apply_token_ledger_entry, billing_profiles, is_current_user_admin) : rien n''est fait.';
  end if;
end $$;

-- ── 1. Mouvements de jetons venus de Stripe (déduplication) ─────────────────────
create table if not exists public.billing_stripe_mouvements (
  source_ref      text primary key check (source_ref ~ '^stripe_(invoice|remboursement):.+$'),
  user_id         uuid not null references auth.users (id) on delete cascade,
  direction       text not null check (direction in ('credit', 'debit')),
  montant         integer not null check (montant > 0),
  raison          text not null,
  metadata        jsonb not null default '{}'::jsonb,
  transaction_id  uuid,
  cree_le         timestamptz not null default now()
);
create index if not exists billing_stripe_mouvements_user on public.billing_stripe_mouvements (user_id, cree_le desc);

comment on table public.billing_stripe_mouvements is
  'STRIPE-SERVICE-1 : mouvements de jetons appliqués depuis Stripe, une ligne par référence (stripe_invoice:<id>, '
  'stripe_remboursement:<id>). Garantit qu''une facture ne crédite qu''une fois et qu''un remboursement ne retire qu''une fois.';

alter table public.billing_stripe_mouvements enable row level security;
revoke all on public.billing_stripe_mouvements from anon, authenticated;
grant select on public.billing_stripe_mouvements to authenticated;
grant all on public.billing_stripe_mouvements to service_role;
drop policy if exists billing_stripe_mouvements_lecture on public.billing_stripe_mouvements;
create policy billing_stripe_mouvements_lecture on public.billing_stripe_mouvements
  for select to authenticated using (user_id = auth.uid() or public.is_current_user_admin());

-- ── 2. Mouvement unique (réservation + application, même transaction) ───────────
create or replace function public.appliquer_mouvement_stripe_unique(
  p_source_ref text, p_user_id uuid, p_direction text, p_amount integer, p_reason text,
  p_metadata jsonb default '{}'::jsonb
) returns json
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $$
declare
  v_reserve  text;
  v_resultat json;
begin
  if coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') <> 'service_role' then
    raise exception 'INTERDIT: réservé au webhook Stripe (service_role)';
  end if;

  insert into public.billing_stripe_mouvements (source_ref, user_id, direction, montant, raison, metadata)
  values (p_source_ref, p_user_id, p_direction, p_amount, p_reason, coalesce(p_metadata, '{}'::jsonb))
  on conflict (source_ref) do nothing
  returning source_ref into v_reserve;

  if v_reserve is null then
    return json_build_object('deja_applique', true, 'source_ref', p_source_ref);
  end if;

  -- Une erreur ici (ex. solde insuffisant pour un retrait) annule AUSSI la réservation : rien n'est perdu.
  v_resultat := public.apply_token_ledger_entry(
    p_user_id => p_user_id, p_direction => p_direction, p_amount => p_amount, p_reason => p_reason,
    p_source_ref => p_source_ref, p_metadata => coalesce(p_metadata, '{}'::jsonb), p_is_admin_action => false);

  update public.billing_stripe_mouvements
     set transaction_id = nullif(v_resultat ->> 'id', '')::uuid
   where source_ref = p_source_ref;

  return json_build_object('deja_applique', false, 'source_ref', p_source_ref, 'mouvement', v_resultat);
end;
$$;
comment on function public.appliquer_mouvement_stripe_unique(text,uuid,text,integer,text,jsonb) is
  'STRIPE-SERVICE-1 : applique un mouvement de jetons Stripe une seule fois par référence (service_role).';
revoke execute on function public.appliquer_mouvement_stripe_unique(text,uuid,text,integer,text,jsonb) from public, anon, authenticated;
grant  execute on function public.appliquer_mouvement_stripe_unique(text,uuid,text,integer,text,jsonb) to service_role;

-- ── 3. Abonnements Studio 3D / API, à part de la formule plateforme ─────────────
create table if not exists public.billing_abonnements_famille (
  stripe_subscription_id  text primary key,
  user_id                 uuid not null references auth.users (id) on delete cascade,
  famille                 text not null check (famille in ('studio', 'api')),
  plan_code               text not null,
  periodicite             text check (periodicite in ('mensuel', 'annuel')),
  statut                  text not null,
  stripe_customer_id      text,
  stripe_price_id         text,
  periode_debut           timestamptz,
  periode_fin             timestamptz,
  annule_le               timestamptz,
  cree_le                 timestamptz not null default now(),
  maj_le                  timestamptz not null default now()
);
create index if not exists billing_abonnements_famille_user on public.billing_abonnements_famille (user_id, famille);

comment on table public.billing_abonnements_famille is
  'STRIPE-SERVICE-1 : abonnements Stripe Studio 3D (studio_*) et API (api_*). Ne modifie jamais billing_profiles.plan_code '
  '(formule plateforme). Écrit par stripe-webhook (service_role).';

alter table public.billing_abonnements_famille enable row level security;
revoke all on public.billing_abonnements_famille from anon, authenticated;
grant select on public.billing_abonnements_famille to authenticated;
grant all on public.billing_abonnements_famille to service_role;
drop policy if exists billing_abonnements_famille_lecture on public.billing_abonnements_famille;
create policy billing_abonnements_famille_lecture on public.billing_abonnements_famille
  for select to authenticated using (user_id = auth.uid() or public.is_current_user_admin());

-- Contrôles
do $$
begin
  if to_regclass('public.billing_stripe_mouvements') is null or to_regclass('public.billing_abonnements_famille') is null then
    raise exception 'STRIPE-SERVICE-1 : table manquante';
  end if;
  if has_table_privilege('authenticated', 'public.billing_stripe_mouvements', 'insert')
     or has_table_privilege('authenticated', 'public.billing_abonnements_famille', 'insert')
     or has_table_privilege('anon', 'public.billing_stripe_mouvements', 'select') then
    raise exception 'STRIPE-SERVICE-1 : écriture ou lecture ouverte aux clients';
  end if;
  if has_function_privilege('authenticated', 'public.appliquer_mouvement_stripe_unique(text,uuid,text,integer,text,jsonb)', 'execute') then
    raise exception 'STRIPE-SERVICE-1 : RPC ouverte aux clients';
  end if;
end $$;

commit;
