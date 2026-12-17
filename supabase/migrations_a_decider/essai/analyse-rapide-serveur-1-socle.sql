-- ANALYSE-RAPIDE-SERVEUR-1 — socle du banc (PostgreSQL 16 JETABLE, jamais la production).
-- Reproduit, d'après la production relue le 17/12/2026 (pg_get_functiondef, information_schema, pg_policies, ACL) :
--   · rôles anon / authenticated / service_role ; `prod_postgres` NON superutilisateur, propriétaire des objets (comme
--     `postgres` chez Supabase), membre des 3 rôles ; privilèges par défaut « EXECUTE à anon, authenticated, service_role » ;
--   · auth.users, auth.uid() (lit request.jwt.claim.sub) ;
--   · quick_analysis_tickets (colonnes, contraintes, ACL, RLS + politique de lecture), free_quick_analysis_usage,
--     credit_accounts, credit_transactions, admin_users, formule_active (bouchon : « gratuit ») ;
--   · consume_free_quick_analysis, debit_quick_analysis, refund_quick_analysis, confirm_quick_analysis : corps de
--     production ; ACL {postgres=X, authenticated=X, service_role=X}.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
do $$ begin create role prod_postgres login; exception when duplicate_object then null; end $$;
grant anon, authenticated, service_role to prod_postgres;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role, prod_postgres;
grant execute on function auth.uid() to anon, authenticated, service_role, prod_postgres;
grant references on auth.users to prod_postgres;
grant create, usage on schema public to prod_postgres;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role prod_postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role prod_postgres in schema public grant execute on functions to anon, authenticated, service_role;
insert into auth.users values ('aaaaaaaa-0000-0000-0000-00000000000a'), ('bbbbbbbb-0000-0000-0000-00000000000b'),
                              ('cccccccc-0000-0000-0000-00000000000c');

set role prod_postgres;
create table public.credit_accounts (user_id uuid primary key, current_credits integer not null default 0);
create table public.credit_transactions (id bigserial primary key, user_id uuid, type text, amount integer, description text,
  created_at timestamptz default now());
create table public.admin_users (user_id uuid primary key, is_active boolean default true);
create table public.free_quick_analysis_usage (user_id uuid not null, mois date not null, nb integer not null default 0,
  updated_at timestamptz default now(), primary key (user_id, mois));
create table public.quick_analysis_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source = any (array['gratuit','jetons','admin'])),
  montant integer not null default 0 check (montant >= 0),
  statut text not null default 'en_cours' check (statut = any (array['en_cours','termine','rembourse'])),
  libelle text,
  created_at timestamptz not null default now(),
  closed_at timestamptz);
alter table public.quick_analysis_tickets enable row level security;
alter table public.free_quick_analysis_usage enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_transactions enable row level security;
create policy "lecture de ses tickets d'analyse rapide" on public.quick_analysis_tickets for select to authenticated
  using (user_id = (select auth.uid()));
create policy "lecture de son quota d'analyses gratuites" on public.free_quick_analysis_usage for select to authenticated
  using (user_id = (select auth.uid()));
-- ACL de production : anon / authenticated = arwdxtm (sans TRUNCATE)
revoke truncate on public.quick_analysis_tickets from anon, authenticated;

create function public.formule_active(p_user uuid) returns text language sql stable security definer set search_path to 'public'
  as $$ select 'gratuit'::text $$;
revoke execute on function public.formule_active(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_free_quick_analysis()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_user    uuid := auth.uid();
  v_formule text;
  v_quota   integer;
  v_mois    date := date_trunc('month', now() at time zone 'utc')::date;
  v_nb      integer;
  v_ticket  uuid;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED'; end if;
  v_formule := public.formule_active(v_user);
  v_quota := case v_formule when 'avance' then 100 when 'pro' then 300 when 'proplus' then 1000 else 3 end;
  insert into free_quick_analysis_usage (user_id, mois, nb) values (v_user, v_mois, 0)
  on conflict (user_id, mois) do nothing;
  select nb into v_nb from free_quick_analysis_usage where user_id = v_user and mois = v_mois for update;
  if v_nb >= v_quota then
    return jsonb_build_object('accorde', false, 'restantes', 0, 'quota', v_quota, 'formule', v_formule, 'ticket', null);
  end if;
  update free_quick_analysis_usage set nb = nb + 1, updated_at = now() where user_id = v_user and mois = v_mois;
  insert into quick_analysis_tickets (user_id, source, montant, libelle)
  values (v_user, 'gratuit', 0, 'Analyse rapide incluse (' || v_formule || ')') returning id into v_ticket;
  return jsonb_build_object('accorde', true, 'restantes', v_quota - (v_nb + 1), 'quota', v_quota,
                            'formule', v_formule, 'ticket', v_ticket);
end;
$function$;

CREATE OR REPLACE FUNCTION public.debit_quick_analysis(p_libelle text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_user    uuid := auth.uid();
  v_montant constant integer := 10;
  v_balance integer;
  v_ticket  uuid;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select current_credits into v_balance from credit_accounts where user_id = v_user for update;
  if v_balance is null then raise exception 'NO_ACCOUNT'; end if;
  if exists (select 1 from admin_users where user_id = v_user and is_active = true) then
    insert into quick_analysis_tickets (user_id, source, montant, libelle)
    values (v_user, 'admin', 0, left(coalesce(p_libelle, 'Analyse rapide'), 300)) returning id into v_ticket;
    return jsonb_build_object('ticket', v_ticket, 'nouveau_solde', v_balance, 'montant', 0);
  end if;
  if v_balance < v_montant then raise exception 'NO_TOKENS'; end if;
  update credit_accounts set current_credits = current_credits - v_montant where user_id = v_user;
  insert into credit_transactions (user_id, type, amount, description)
  values (v_user, 'quick_analysis', -v_montant, left(coalesce(p_libelle, 'Analyse rapide'), 300));
  insert into quick_analysis_tickets (user_id, source, montant, libelle)
  values (v_user, 'jetons', v_montant, left(coalesce(p_libelle, 'Analyse rapide'), 300)) returning id into v_ticket;
  return jsonb_build_object('ticket', v_ticket, 'nouveau_solde', v_balance - v_montant, 'montant', v_montant);
end;
$function$;

CREATE OR REPLACE FUNCTION public.refund_quick_analysis(p_ticket uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  t      quick_analysis_tickets%rowtype;
  v_nb_24h integer;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into t from quick_analysis_tickets where id = p_ticket and user_id = v_user for update;
  if not found then return jsonb_build_object('rembourse', false, 'raison', 'TICKET_INCONNU'); end if;
  if t.statut <> 'en_cours' then return jsonb_build_object('rembourse', false, 'raison', 'DEJA_CLOS'); end if;
  if t.created_at < now() - interval '15 minutes' then return jsonb_build_object('rembourse', false, 'raison', 'DELAI_DEPASSE'); end if;
  select count(*) into v_nb_24h from quick_analysis_tickets
  where user_id = v_user and statut = 'rembourse' and closed_at > now() - interval '24 hours';
  if v_nb_24h >= 10 then return jsonb_build_object('rembourse', false, 'raison', 'TROP_DE_REMBOURSEMENTS'); end if;
  if t.source = 'gratuit' then
    update free_quick_analysis_usage set nb = greatest(nb - 1, 0), updated_at = now()
    where user_id = v_user and mois = date_trunc('month', t.created_at at time zone 'utc')::date;
  elsif t.source = 'jetons' and t.montant > 0 then
    update credit_accounts set current_credits = current_credits + t.montant where user_id = v_user;
    insert into credit_transactions (user_id, type, amount, description)
    values (v_user, 'quick_analysis_refund', t.montant, 'Remboursement : analyse rapide échouée');
  end if;
  update quick_analysis_tickets set statut = 'rembourse', closed_at = now() where id = t.id;
  return jsonb_build_object('rembourse', true, 'raison', null);
end;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_quick_analysis(p_ticket uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  update quick_analysis_tickets set statut = 'termine', closed_at = now()
  where id = p_ticket and user_id = auth.uid() and statut = 'en_cours';
$function$;

-- ACL de production : {postgres=X, authenticated=X, service_role=X} (ni anon ni PUBLIC)
revoke all on function public.consume_free_quick_analysis(), public.debit_quick_analysis(text),
  public.refund_quick_analysis(uuid), public.confirm_quick_analysis(uuid) from public, anon;
grant execute on function public.consume_free_quick_analysis(), public.debit_quick_analysis(text),
  public.refund_quick_analysis(uuid), public.confirm_quick_analysis(uuid) to authenticated, service_role;
reset role;

insert into public.credit_accounts values ('aaaaaaaa-0000-0000-0000-00000000000a', 100), ('bbbbbbbb-0000-0000-0000-00000000000b', 100);
