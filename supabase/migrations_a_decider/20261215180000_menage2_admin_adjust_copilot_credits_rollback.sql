-- MENAGE-2 — ROLLBACK de 20261215180000_menage2_admin_adjust_copilot_credits.sql
-- Remet la définition de production du 15/12/2026 (lue par pg_get_functiondef) :
-- garde admin puis admin_adjust_copilot_credits__origine (ancienne table).
-- Les lignes credit_transactions 'admin_adjustment' déjà écrites restent (historique).

begin;

drop function if exists public.admin_adjust_copilot_credits(uuid, integer, text);

create function public.admin_adjust_copilot_credits(p_user_id uuid, p_delta integer, p_reason text default 'admin_adjustment'::text)
 returns json
 language sql
 security definer
 set search_path to 'public'
as $function$
        select public._garde_admin_uniquement();
        select * from public.admin_adjust_copilot_credits__origine($1, $2, $3);
      $function$;

revoke all on function public.admin_adjust_copilot_credits(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_copilot_credits(uuid, integer, text) to postgres, authenticated, service_role;

commit;
