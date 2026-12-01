-- Fonctions de production recopiées de pg_get_functiondef (01/12/2026), fins de ligne normalisées.
create function public.cout_deblocage_deal(p_prix_vendeur numeric) returns integer language sql immutable
set search_path to 'public', 'extensions', 'pg_temp' as $function$
  select case when p_prix_vendeur is null then 40 when p_prix_vendeur < 200000 then 20 when p_prix_vendeur < 500000 then 40
    when p_prix_vendeur < 1000000 then 75 else 150 end;
$function$;

create function public.copilot_reserve_credits(p_user_id uuid, p_amount integer, p_reason text, p_conversation_id uuid)
 returns table(reservation_id uuid, remaining_balance integer) language plpgsql security definer set search_path to 'public' as $function$
declare
  v_balance int;
  v_res uuid;
begin
  select current_credits into v_balance from credit_accounts where user_id = p_user_id for update;
  if v_balance is null or v_balance < p_amount then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;
  update credit_accounts set current_credits = current_credits - p_amount where user_id = p_user_id;
  insert into copilot_reservations (user_id, amount, status, reason, conversation_id)
  values (p_user_id, p_amount, 'reserved', p_reason, p_conversation_id) returning id into v_res;
  insert into credit_transactions (user_id, type, amount, description)
  values (p_user_id, 'copilot', -p_amount, coalesce(p_reason, 'Copilot'));
  return query select v_res, (v_balance - p_amount);
end $function$;

create function public.copilot_refund_credits(p_user_id uuid, p_reservation_id uuid, p_reason text) returns integer
 language plpgsql security definer set search_path to 'public' as $function$
declare v_amount int;
begin
  select amount into v_amount from copilot_reservations
  where id = p_reservation_id and user_id = p_user_id and status = 'reserved' for update;
  if v_amount is null then return 0; end if;
  update credit_accounts set current_credits = current_credits + v_amount where user_id = p_user_id;
  update copilot_reservations set status = 'refunded', refunded_at = now() where id = p_reservation_id;
  insert into credit_transactions (user_id, type, amount, description)
  values (p_user_id, 'copilot_refund', v_amount, coalesce(p_reason, 'Remboursement Copilot'));
  return v_amount;
end $function$;

create function public.copilot_settle_credits(p_user_id uuid, p_reservation_id uuid, p_message_id uuid, p_metadata jsonb, p_final_amount integer default null::integer)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare
  v_reserved int; v_reel int; v_final int; v_delta int; v_solde int; v_complement int := 0; v_non_facture int := 0;
begin
  select amount into v_reserved from copilot_reservations
  where id = p_reservation_id and user_id = p_user_id and status = 'reserved' for update;
  if v_reserved is null then return; end if;
  v_reel  := greatest(coalesce(p_final_amount, v_reserved), 1);
  v_final := v_reel;
  if v_reel > v_reserved then
    select current_credits into v_solde from credit_accounts where user_id = p_user_id for update;
    v_complement  := least(v_reel - v_reserved, greatest(coalesce(v_solde, 0), 0));
    v_non_facture := (v_reel - v_reserved) - v_complement;
    v_final       := v_reserved + v_complement;
    if v_non_facture > 0 then
      raise log 'copilot_settle_credits: % jeton(s) non facturé(s) faute de solde (user %, reservation %, reel %, reserve %)',
        v_non_facture, p_user_id, p_reservation_id, v_reel, v_reserved;
    end if;
  end if;
  v_delta := v_reserved - v_final;
  update copilot_reservations set status = 'settled', message_id = p_message_id, settled_at = now(), amount = v_final
  where id = p_reservation_id;
  if v_delta <> 0 then
    update credit_accounts set current_credits = current_credits + v_delta where user_id = p_user_id;
    insert into credit_transactions (user_id, type, amount, description)
    values (p_user_id, case when v_delta > 0 then 'copilot_settle_refund' else 'copilot_settle_complement' end, v_delta,
      case when v_delta > 0 then 'Ajustement débit variable Copilot (réservé - réel)'
           when v_non_facture > 0 then 'Complément de débit Copilot borné au solde (' || v_non_facture || ' jeton(s) non facturé(s))'
           else 'Complément de débit Copilot (usage réel supérieur à la réservation)' end);
  end if;
end
$function$;

create function public.feature_spend_credits(p_user_id uuid, p_amount integer, p_description text default null::text, p_type text default 'feature'::text)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_balance int;
begin
  if not est_appel_service_role() then raise exception 'FORBIDDEN_CLIENT_CALL'; end if;
  if p_user_id is null then raise exception 'MISSING_USER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select current_credits into v_balance from credit_accounts where user_id = p_user_id for update;
  if v_balance is null then raise exception 'NO_ACCOUNT'; end if;
  if v_balance < p_amount then raise exception 'NO_TOKENS'; end if;
  update credit_accounts set current_credits = current_credits - p_amount, updated_at = now() where user_id = p_user_id;
  insert into credit_transactions (user_id, type, amount, description) values (p_user_id, p_type, -p_amount, p_description);
  return v_balance - p_amount;
end;
$function$;

create function public.feature_refund_credits(p_user_id uuid, p_amount integer, p_description text default null::text, p_type text default 'feature_refund'::text)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_balance int;
begin
  if not est_appel_service_role() then raise exception 'FORBIDDEN_CLIENT_CALL'; end if;
  if p_user_id is null then raise exception 'MISSING_USER'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select current_credits into v_balance from credit_accounts where user_id = p_user_id for update;
  if v_balance is null then raise exception 'NO_ACCOUNT'; end if;
  update credit_accounts set current_credits = current_credits + p_amount, updated_at = now() where user_id = p_user_id;
  insert into credit_transactions (user_id, type, amount, description) values (p_user_id, p_type, p_amount, p_description);
  return v_balance + p_amount;
end;
$function$;

create function public.spend_credits(p_amount integer, p_description text default null::text, p_type text default 'analysis'::text)
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  v_user uuid := auth.uid();
  v_balance int;
begin
  if v_user is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'INVALID_AMOUNT'; end if;
  select current_credits into v_balance from credit_accounts where user_id = v_user for update;
  if v_balance is null then raise exception 'NO_ACCOUNT'; end if;
  if exists (select 1 from admin_users where user_id = v_user and is_active = true) then return v_balance; end if;
  if v_balance < p_amount then raise exception 'NO_TOKENS'; end if;
  update credit_accounts set current_credits = current_credits - p_amount where user_id = v_user;
  insert into credit_transactions (user_id, type, amount, description) values (v_user, p_type, -p_amount, p_description);
  return v_balance - p_amount;
end;
$function$;

create function public.debit_quick_analysis(p_libelle text default null::text) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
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

create function public.refund_quick_analysis(p_ticket uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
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

create function public.debloquer_apporteur_deal(p_deal_id uuid) returns jsonb
 language plpgsql security definer set search_path to 'public' as $function$
declare
  v_user_id uuid := auth.uid(); v_deal public.apporteur_deals%rowtype; v_cout integer; v_solde integer; v_account_id uuid; v_deja boolean;
begin
  if v_user_id is null then raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001'; end if;
  select * into v_deal from public.apporteur_deals where id = p_deal_id for update;
  if not found then raise exception 'DEAL_NOT_FOUND' using errcode = 'P0002'; end if;
  select exists (select 1 from public.deal_unlocks where user_id = v_user_id and deal_id = p_deal_id and source = 'apporteur') into v_deja;
  if v_deja then return jsonb_build_object('ok', true, 'deja_debloque', true, 'cout', 0); end if;
  if v_deal.user_id = v_user_id then raise exception 'PROPRE_DEAL' using errcode = 'P0004'; end if;
  if (v_deal.reserve_par is not null and v_deal.reserve_jusqu_a > now() and v_deal.reserve_par <> v_user_id)
     or (v_deal.transmis_a is not null and v_deal.transmis_a <> v_user_id) then
    raise exception 'DEAL_RESERVE' using errcode = 'P0003';
  end if;
  v_cout := public.cout_deblocage_deal(v_deal.prix_vendeur);
  select id, current_credits into v_account_id, v_solde from public.credit_accounts where user_id = v_user_id for update;
  if not found then raise exception 'NO_ACCOUNT' using errcode = 'P0005'; end if;
  if v_solde < v_cout then raise exception 'INSUFFICIENT_CREDITS: % < %', v_solde, v_cout using errcode = 'P0006'; end if;
  update public.credit_accounts set current_credits = current_credits - v_cout, updated_at = now() where id = v_account_id;
  insert into public.credit_transactions (user_id, type, amount, feature_key, description)
  values (v_user_id, 'deal_unlock', -v_cout, 'apporteur_deal', format('Deblocage deal apporteur : %s', coalesce(v_deal.commune, v_deal.adresse)));
  insert into public.deal_unlocks (user_id, deal_id, source, cost) values (v_user_id, p_deal_id, 'apporteur', v_cout);
  update public.apporteur_deals set reserve_par = v_user_id, reserve_jusqu_a = now() + interval '30 days',
    status = case when status = 'depose' then 'en_etude' else status end,
    transmis_a = coalesce(transmis_a, v_user_id), transmis_at = coalesce(transmis_at, now())
  where id = p_deal_id;
  return jsonb_build_object('ok', true, 'deja_debloque', false, 'cout', v_cout, 'solde_restant', v_solde - v_cout,
    'reserve_jusqu_a', now() + interval '30 days');
end;
$function$;

create function public.unlock_project(p_space text, p_project_id text, p_label text default null::text, p_validity_days integer default 30)
 returns table(already_unlocked boolean, new_balance integer, ledger_id text)
 language plpgsql security definer set search_path to 'public' as $function$
declare
  v_user_id uuid := auth.uid(); v_credits integer; v_account_id uuid; v_ledger text; v_recent_unlock timestamptz; v_est_admin boolean;
  v_validity_days integer := least(greatest(coalesce(p_validity_days, 30), 1), 30);
begin
  if v_user_id is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_space is null or p_project_id is null then raise exception 'INVALID_ARGUMENT'; end if;
  select unlocked_at into v_recent_unlock from public.project_unlocks
  where user_id = v_user_id and space = p_space and project_id = p_project_id
    and unlocked_at > now() - make_interval(days => v_validity_days)
  order by unlocked_at desc limit 1;
  if v_recent_unlock is not null then
    select current_credits into v_credits from public.credit_accounts where user_id = v_user_id;
    return query select true, coalesce(v_credits, 0), null::text;
    return;
  end if;
  select id, current_credits into v_account_id, v_credits from public.credit_accounts where user_id = v_user_id for update;
  select exists (select 1 from public.admin_users where user_id = v_user_id and is_active = true) into v_est_admin;
  if not v_est_admin and (v_account_id is null or coalesce(v_credits, 0) < 1) then raise exception 'NO_TOKENS'; end if;
  v_ledger := 'tok_unlock_' || extract(epoch from now())::bigint;
  if not v_est_admin then
    update public.credit_accounts set current_credits = current_credits - 1, updated_at = now() where id = v_account_id;
    insert into public.credit_transactions (user_id, amount, type, description, created_at)
    values (v_user_id, -1, 'project_unlock', 'Deverrouillage ' || p_space || ' : ' || coalesce(p_label, p_project_id), now());
  end if;
  insert into public.project_unlocks (user_id, space, project_id, ledger_id, unlocked_at) values (v_user_id, p_space, p_project_id, v_ledger, now());
  return query select false, coalesce(v_credits, 0) - (case when v_est_admin then 0 else 1 end), v_ledger;
end;
$function$;

create function public.purchase_credit_pack(p_user_id uuid, p_pack_id uuid) returns json
 language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp' as $function$
declare v_credits integer; v_name text; v_new_balance integer;
begin
  select credits, name into v_credits, v_name from public.credit_packs where id = p_pack_id and is_active = true;
  if v_credits is null then raise exception 'PACK_NOT_FOUND_OR_INACTIVE'; end if;
  update public.credit_accounts set current_credits = current_credits + v_credits, updated_at = now()
  where user_id = p_user_id returning current_credits into v_new_balance;
  if not found then raise exception 'CREDIT_ACCOUNT_NOT_FOUND'; end if;
  insert into public.credit_transactions(user_id, type, amount, feature_key, description) values (p_user_id, 'credit', v_credits, 'credit_pack', v_name);
  return json_build_object('success', true, 'new_balance', v_new_balance, 'pack_name', v_name, 'added_credits', v_credits);
end;
$function$;

create function public.handle_new_user_credits() returns trigger
 language plpgsql security definer set search_path to 'public' as $function$
declare v_bonus integer := 20;
begin
  insert into public.credit_accounts (user_id, current_credits) values (new.id, v_bonus) on conflict (user_id) do nothing;
  if found then
    insert into public.credit_transactions (user_id, amount, type, description, created_at)
    values (new.id, v_bonus, 'signup_bonus', 'Bonus de bienvenue (inscription)', now());
  end if;
  return new;
end;
$function$;
create trigger on_auth_user_created_credits after insert on auth.users for each row execute function public.handle_new_user_credits();

create function public.apply_token_ledger_entry(p_user_id uuid, p_direction text, p_amount integer, p_reason text, p_feature_code text default null::text, p_source_ref text default null::text, p_metadata jsonb default '{}'::jsonb, p_is_admin_action boolean default false)
 returns json language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp' as $function$
declare
  v_current_balance integer; v_new_balance integer; v_entry_id uuid; v_caller uuid := auth.uid();
  v_privilegie boolean := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '') = 'service_role';
  v_cible uuid; v_admin boolean;
begin
  if v_privilegie then
    v_cible := p_user_id; v_admin := coalesce(p_is_admin_action, false);
  else
    if v_caller is null then raise exception 'NON_AUTHENTIFIE'; end if;
    if p_user_id is not null and p_user_id <> v_caller then raise exception 'INTERDIT: mouvement sur le compte d''un tiers'; end if;
    if p_direction <> 'debit' then raise exception 'INTERDIT: un credit ne part pas du client'; end if;
    v_cible := v_caller; v_admin := false;
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'montant invalide: %', p_amount; end if;
  select token_balance into v_current_balance from billing_profiles where user_id = v_cible for update;
  if not found then raise exception 'billing_profile introuvable pour user_id=%', v_cible; end if;
  if p_direction = 'credit' then v_new_balance := v_current_balance + p_amount;
  elsif p_direction = 'debit' then
    if v_current_balance < p_amount then raise exception 'solde insuffisant: % < %', v_current_balance, p_amount; end if;
    v_new_balance := v_current_balance - p_amount;
  else raise exception 'direction invalide: %', p_direction; end if;
  update billing_profiles set token_balance = v_new_balance, updated_at = now() where user_id = v_cible;
  insert into token_ledger (user_id, direction, amount, balance_after, reason, feature_code, source_ref, metadata, is_admin_action)
  values (v_cible, p_direction, p_amount, v_new_balance, p_reason, p_feature_code, p_source_ref, p_metadata, v_admin) returning id into v_entry_id;
  return json_build_object('id', v_entry_id, 'user_id', v_cible, 'direction', p_direction, 'amount', p_amount, 'balance_after', v_new_balance, 'reason', p_reason);
end;
$function$;

-- Vue de production
create view public.admin_user_billing_summary with (security_invoker = true) as
 SELECT bp.user_id, bp.email, bp.plan_code, bp.subscription_status, bp.subscription_current_period_end, bp.subscription_canceled_at,
    bp.token_balance, bp.is_admin, bp.created_at,
    COALESCE(tl_credit.total_credited, (0)::bigint) AS tokens_total_purchased,
    COALESCE(tl_debit.total_debited, (0)::bigint) AS tokens_total_consumed,
    COALESCE(inv.total_billed, (0)::bigint) AS total_billed_cents,
    COALESCE(inv.total_paid, (0)::bigint) AS total_paid_cents,
    CASE WHEN (bp.subscription_status = ANY (ARRAY['active'::text, 'trialing'::text])) THEN COALESCE(pc.monthly_price_cents, 0) ELSE 0 END AS mrr_cents
   FROM ((((billing_profiles bp
     LEFT JOIN LATERAL ( SELECT sum(token_ledger.amount) AS total_credited FROM token_ledger WHERE ((token_ledger.user_id = bp.user_id) AND (token_ledger.direction = 'credit'::text))) tl_credit ON (true))
     LEFT JOIN LATERAL ( SELECT sum(token_ledger.amount) AS total_debited FROM token_ledger WHERE ((token_ledger.user_id = bp.user_id) AND (token_ledger.direction = 'debit'::text))) tl_debit ON (true))
     LEFT JOIN LATERAL ( SELECT sum(billing_invoices.total_cents) AS total_billed, sum(CASE WHEN (billing_invoices.status = 'succeeded'::text) THEN billing_invoices.total_cents ELSE 0 END) AS total_paid FROM billing_invoices WHERE (billing_invoices.user_id = bp.user_id)) inv ON (true))
     LEFT JOIN LATERAL ( SELECT CASE bp.plan_code WHEN 'starter'::text THEN 4900 WHEN 'pro'::text THEN 9900 WHEN 'promoteur_starter'::text THEN 7900 WHEN 'promoteur_pro'::text THEN 14900 WHEN 'financeur_pro'::text THEN 19900 ELSE 0 END AS monthly_price_cents) pc ON (true));
grant all on public.admin_user_billing_summary to service_role;
grant insert, update, delete, truncate, references, trigger on public.admin_user_billing_summary to authenticated;
