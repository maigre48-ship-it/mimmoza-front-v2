-- admin_attribuer_jetons : version SÉCURITÉ P0 (migration 20261130230000, en production)
create or replace function public.admin_attribuer_jetons(p_user_id uuid, p_amount integer, p_description text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_solde integer;
begin
  perform public._garde_admin_uniquement();
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then raise exception 'INVALID_AMOUNT'; end if;
  insert into public.credit_accounts (user_id, current_credits) values (p_user_id, p_amount)
  on conflict (user_id) do update set current_credits = public.credit_accounts.current_credits + excluded.current_credits, updated_at = now()
  returning current_credits into v_solde;
  insert into public.credit_transactions (user_id, type, amount, description)
  values (p_user_id, 'admin_grant', p_amount, coalesce(nullif(btrim(p_description), ''), 'Attribution manuelle admin'));
  return v_solde;
end;
$$;
-- Privilèges EXECUTE de production (has_function_privilege, 01/12/2026)
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.spend_credits(integer,text,text), public.debit_quick_analysis(text), public.refund_quick_analysis(uuid),
  public.debloquer_apporteur_deal(uuid), public.unlock_project(text,text,text,integer), public.admin_attribuer_jetons(uuid,integer,text),
  public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean), public.est_appel_service_role(), public._garde_admin_uniquement()
  to authenticated;
comment on function public.apply_token_ledger_entry(uuid,text,integer,text,text,text,jsonb,boolean) is 'Depuis une session utilisateur : debit de soi-meme uniquement, p_user_id ignore au profit de auth.uid(). Credit et action sur un tiers reserves au service_role.';
comment on function public.admin_attribuer_jetons(uuid, integer, text) is 'SÉCURITÉ P0 : attribution manuelle de jetons (admin uniquement) — solde + journal dans la même transaction.';
