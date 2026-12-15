-- MENAGE-2 — ROLLBACK de 20261215180100 : définitions de production du 15/12/2026 (pg_get_functiondef).
begin;

CREATE OR REPLACE FUNCTION public.admin_copilot_stats()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- AJOUT 22/10/2026 : garde administrateur (aucune : exécutable par anon).
  PERFORM public._garde_admin_uniquement();

  RETURN json_build_object(
    'total_credits_available', COALESCE((SELECT SUM(balance) FROM copilot_credits_balance), 0),
    'credits_consumed_30d',    COALESCE((
      SELECT SUM(total_credits) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0),
    'active_users_7d',         COALESCE((
      SELECT COUNT(DISTINCT user_id) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '7 days'
    ), 0),
    'quick_calls_30d',         COALESCE((
      SELECT SUM(quick_calls) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0),
    'advanced_calls_30d',      COALESCE((
      SELECT SUM(advanced_calls) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0),
    'report_calls_30d',        COALESCE((
      SELECT SUM(report_calls) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0),
    'tokens_in_30d',           COALESCE((
      SELECT SUM(total_tokens_in) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0),
    'tokens_out_30d',          COALESCE((
      SELECT SUM(total_tokens_out) FROM copilot_usage_daily
      WHERE date >= CURRENT_DATE - INTERVAL '30 days'
    ), 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_copilot_users()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  result json;
BEGIN
  -- AJOUT 22/10/2026 : garde administrateur (aucune : exécutable par anon).
  PERFORM public._garde_admin_uniquement();

  SELECT json_agg(row_to_json(t)) INTO result
  FROM (
    SELECT
      cb.user_id,
      au.email,
      cb.balance,
      COALESCE(u7.total_credits,   0) AS consumed_7d,
      COALESCE(u30.total_credits,  0) AS consumed_30d,
      COALESCE(u30.quick_calls,    0) AS quick_calls_30d,
      COALESCE(u30.advanced_calls, 0) AS advanced_calls_30d,
      conv.last_activity_at,
      COALESCE(conv.conversations_count, 0) AS conversations_count
    FROM copilot_credits_balance cb
    JOIN auth.users au ON au.id = cb.user_id
    LEFT JOIN LATERAL (
      SELECT SUM(total_credits) AS total_credits
      FROM copilot_usage_daily
      WHERE user_id = cb.user_id
        AND date >= CURRENT_DATE - INTERVAL '7 days'
    ) u7 ON true
    LEFT JOIN LATERAL (
      SELECT
        SUM(total_credits)  AS total_credits,
        SUM(quick_calls)    AS quick_calls,
        SUM(advanced_calls) AS advanced_calls
      FROM copilot_usage_daily
      WHERE user_id = cb.user_id
        AND date >= CURRENT_DATE - INTERVAL '30 days'
    ) u30 ON true
    LEFT JOIN LATERAL (
      SELECT
        MAX(updated_at) AS last_activity_at,
        COUNT(*)        AS conversations_count
      FROM copilot_conversations
      WHERE user_id = cb.user_id
    ) conv ON true
    ORDER BY cb.balance DESC
  ) t;

  RETURN COALESCE(result, '[]'::json);
END;
$function$;

commit;
