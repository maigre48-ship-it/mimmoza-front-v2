-- Bouchon MC-0b : structure de facturation de production (lue le 01/12/2026 par SELECT : colonnes, contraintes,
-- politiques, privilèges, pg_get_functiondef). Aucune donnée de production. PostgreSQL 16 jetable uniquement.
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Fonctions de garde (production)
create function public.est_appel_service_role() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role'
      or coalesce(current_setting('role', true), '') = 'service_role'; $$;

create table public.admin_users (user_id uuid, email text, is_active boolean, created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.admin_users enable row level security;
create policy admin_users_lecture_soi on public.admin_users for select using (auth.uid() = user_id); -- production : lecture de sa propre ligne (+ is_current_user_admin)

create function public._garde_admin_uniquement() returns void language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if public.est_appel_service_role() then return; end if;
  if auth.uid() is null or not exists (select 1 from admin_users where user_id = auth.uid() and is_active = true) then
    raise exception 'FORBIDDEN_ADMIN_ONLY';
  end if;
end;
$function$;

-- Tables de facturation (colonnes et contraintes de production)
create table public.credit_accounts (id uuid primary key default gen_random_uuid(), user_id uuid not null unique,
  current_credits integer not null default 0, next_reset_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.credit_transactions (id uuid primary key default gen_random_uuid(), user_id uuid not null, type text not null,
  amount integer not null, feature_key text, description text, created_at timestamptz default now());
create table public.billing_profiles (user_id uuid primary key references auth.users(id) on delete cascade, email text,
  stripe_customer_id text unique, stripe_subscription_id text unique, stripe_price_id text, plan_code text not null default 'basic',
  subscription_status text, subscription_current_period_start timestamptz, subscription_current_period_end timestamptz,
  subscription_canceled_at timestamptz, trial_end timestamptz, token_balance integer not null default 0 check (token_balance >= 0),
  is_admin boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.token_ledger (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.billing_profiles(user_id) on delete cascade,
  direction text not null check (direction = any (array['credit','debit'])), amount integer not null check (amount > 0),
  balance_after integer not null check (balance_after >= 0), reason text not null, feature_code text, source_ref text,
  metadata jsonb not null default '{}'::jsonb, is_admin_action boolean not null default false, created_at timestamptz not null default now());
create table public.billing_invoices (id uuid primary key default gen_random_uuid(), user_id uuid, total_cents integer, status text, created_at timestamptz default now());
create table public.copilot_reservations (id uuid primary key default gen_random_uuid(), user_id uuid, amount integer,
  status text default 'reserved', reason text, conversation_id uuid, message_id uuid, created_at timestamptz default now(),
  settled_at timestamptz, refunded_at timestamptz);
create table public.credit_packs (id uuid primary key default gen_random_uuid(), name text, credits integer, price_eur numeric,
  is_active boolean default true, created_at timestamptz default now());
create table public.quick_analysis_tickets (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source = any (array['gratuit','jetons','admin'])), montant integer not null default 0 check (montant >= 0),
  statut text not null default 'en_cours' check (statut = any (array['en_cours','termine','rembourse'])), libelle text,
  created_at timestamptz not null default now(), closed_at timestamptz);
create table public.free_quick_analysis_usage (user_id uuid, mois date, nb integer, updated_at timestamptz);
create table public.apporteur_deals (id uuid primary key default gen_random_uuid(), user_id uuid not null, adresse text not null,
  commune text, prix_vendeur numeric, status text not null default 'depose', transmis_a uuid, transmis_at timestamptz,
  reserve_par uuid, reserve_jusqu_a timestamptz);
create table public.deal_unlocks (id uuid primary key default gen_random_uuid(), user_id uuid not null, deal_id uuid not null,
  source text not null, cost integer not null, unlocked_at timestamptz not null default now());
create table public.project_unlocks (id uuid primary key default gen_random_uuid(), user_id uuid not null, space text not null,
  project_id text not null, ledger_id text, unlocked_at timestamptz not null default now());

-- RLS et privilèges (état de production le 01/12/2026, après SÉCURITÉ P0)
alter table public.credit_accounts enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.billing_profiles enable row level security;
alter table public.token_ledger enable row level security;
alter table public.billing_invoices enable row level security;
alter table public.credit_packs enable row level security;
create policy "User can read own credit account" on public.credit_accounts for select using (auth.uid() = user_id);
create policy credit_accounts_select_own on public.credit_accounts for select using (auth.uid() = user_id);
create policy credit_accounts_select_admin on public.credit_accounts for select using (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
create policy credit_accounts_insert_admin on public.credit_accounts for insert with check (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
create policy credit_accounts_update_admin on public.credit_accounts for update using (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
create policy "User can read own credit transactions" on public.credit_transactions for select using (auth.uid() = user_id);
create policy credit_transactions_select_own on public.credit_transactions for select using (auth.uid() = user_id);
create policy credit_transactions_select_admin on public.credit_transactions for select using (exists (select 1 from admin_users where admin_users.user_id = auth.uid() and admin_users.is_active = true));
create policy "User: own profile" on public.billing_profiles for select using (auth.uid() = user_id);
create policy "User: own ledger" on public.token_ledger for select using (auth.uid() = user_id);
create policy credit_packs_read_all on public.credit_packs for select to anon, authenticated using (is_active = true);
grant all on public.credit_accounts, public.billing_profiles, public.token_ledger to anon, authenticated, service_role;
grant select on public.credit_transactions to authenticated;
grant all on public.credit_transactions to service_role;
grant all on public.credit_packs, public.copilot_reservations, public.quick_analysis_tickets, public.free_quick_analysis_usage,
  public.apporteur_deals, public.deal_unlocks, public.project_unlocks, public.billing_invoices, public.admin_users to service_role;
grant select on public.admin_users to authenticated;
