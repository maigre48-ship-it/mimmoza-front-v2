-- [APPLIQUÉE EN PRODUCTION] entre le 16 et le 17/12/2026, date exacte non tracée (MENAGE-2 lot 1 ; constatée par MENAGE-3 le 17/12/2026 : corps identiques en base). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (constats MENAGE-3 du 17/12/2026). Jamais de db push.
-- MENAGE-2 (15/12/2026) — écran Admin › Copilot : lire le VRAI solde (credit_accounts).
--
-- AVANT : admin_copilot_users() part de copilot_credits_balance (0 ligne en
--   production au 15/12) → la liste des comptes de l'écran est VIDE, et
--   admin_copilot_stats().total_credits_available vaut 0. Après la migration
--   20261215180000 (ajustement qui écrit dans credit_accounts), l'écran
--   resterait donc vide : cette migration le rend cohérent.
-- APRÈS : mêmes signatures, même forme json (mêmes clés), source du solde =
--   credit_accounts.current_credits ; tous les comptes credit_accounts listés.
--   Consommations / conversations inchangées (copilot_usage_daily, copilot_conversations).
--   Garde _garde_admin_uniquement() inchangée.
-- Indépendante de 20261215180000 (peut s'appliquer seule), mais prévue avec elle.

begin;

create or replace function public.admin_copilot_users()
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result json;
begin
  perform public._garde_admin_uniquement();

  select json_agg(row_to_json(t)) into result
  from (
    select
      ca.user_id,
      au.email,
      ca.current_credits as balance,
      coalesce(u7.total_credits,   0) as consumed_7d,
      coalesce(u30.total_credits,  0) as consumed_30d,
      coalesce(u30.quick_calls,    0) as quick_calls_30d,
      coalesce(u30.advanced_calls, 0) as advanced_calls_30d,
      conv.last_activity_at,
      coalesce(conv.conversations_count, 0) as conversations_count
    from credit_accounts ca
    join auth.users au on au.id = ca.user_id
    left join lateral (
      select sum(total_credits) as total_credits
      from copilot_usage_daily
      where user_id = ca.user_id and date >= current_date - interval '7 days'
    ) u7 on true
    left join lateral (
      select sum(total_credits) as total_credits, sum(quick_calls) as quick_calls, sum(advanced_calls) as advanced_calls
      from copilot_usage_daily
      where user_id = ca.user_id and date >= current_date - interval '30 days'
    ) u30 on true
    left join lateral (
      select max(updated_at) as last_activity_at, count(*) as conversations_count
      from copilot_conversations
      where user_id = ca.user_id
    ) conv on true
    order by ca.current_credits desc
  ) t;

  return coalesce(result, '[]'::json);
end;
$function$;

create or replace function public.admin_copilot_stats()
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform public._garde_admin_uniquement();

  return json_build_object(
    'total_credits_available', coalesce((select sum(current_credits) from credit_accounts), 0),
    'credits_consumed_30d',    coalesce((select sum(total_credits)   from copilot_usage_daily where date >= current_date - interval '30 days'), 0),
    'active_users_7d',         coalesce((select count(distinct user_id) from copilot_usage_daily where date >= current_date - interval '7 days'), 0),
    'quick_calls_30d',         coalesce((select sum(quick_calls)     from copilot_usage_daily where date >= current_date - interval '30 days'), 0),
    'advanced_calls_30d',      coalesce((select sum(advanced_calls)  from copilot_usage_daily where date >= current_date - interval '30 days'), 0),
    'report_calls_30d',        coalesce((select sum(report_calls)    from copilot_usage_daily where date >= current_date - interval '30 days'), 0),
    'tokens_in_30d',           coalesce((select sum(total_tokens_in) from copilot_usage_daily where date >= current_date - interval '30 days'), 0),
    'tokens_out_30d',          coalesce((select sum(total_tokens_out) from copilot_usage_daily where date >= current_date - interval '30 days'), 0)
  );
end;
$function$;

revoke all on function public.admin_copilot_users() from public, anon;
revoke all on function public.admin_copilot_stats() from public, anon;
grant execute on function public.admin_copilot_users() to authenticated, service_role;
grant execute on function public.admin_copilot_stats() to authenticated, service_role;

commit;
