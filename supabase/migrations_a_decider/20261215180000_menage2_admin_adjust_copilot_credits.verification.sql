-- MENAGE-2 — VÉRIFICATION (lecture seule sauf le bloc 4, qui s'annule lui-même).
-- À lancer dans l'éditeur SQL APRÈS la migration. Colonne « ok » : tout doit être true.

-- 1. La fonction écrit dans credit_accounts / credit_transactions, plus dans l'ancienne table.
select pg_get_functiondef('public.admin_adjust_copilot_credits(uuid,integer,text)'::regprocedure) ilike '%credit_accounts%'
   and pg_get_functiondef('public.admin_adjust_copilot_credits(uuid,integer,text)'::regprocedure) ilike '%admin_adjustment%'
   and pg_get_functiondef('public.admin_adjust_copilot_credits(uuid,integer,text)'::regprocedure) not ilike '%__origine%' as ok;

-- 2. Droits : anon fermé, authenticated (garde admin) et service_role ouverts, SECURITY DEFINER.
select not has_function_privilege('anon', 'public.admin_adjust_copilot_credits(uuid,integer,text)', 'EXECUTE')
   and has_function_privilege('authenticated', 'public.admin_adjust_copilot_credits(uuid,integer,text)', 'EXECUTE')
   and has_function_privilege('service_role', 'public.admin_adjust_copilot_credits(uuid,integer,text)', 'EXECUTE')
   and (select prosecdef from pg_proc where oid = 'public.admin_adjust_copilot_credits(uuid,integer,text)'::regprocedure) as ok;

-- 3. Type de retour inchangé (json) : l'écran Admin › Copilot lit data.new_balance.
select pg_get_function_result('public.admin_adjust_copilot_credits(uuid,integer,text)'::regprocedure) = 'json' as ok;

-- 4. Essai réel annulé : +1 puis −1 sur le premier compte, dans une transaction annulée.
--    (Lancer ce bloc seul ; il lève volontairement ESSAI_OK pour tout annuler.)
do $$
declare v_u uuid; v_av int; r json; v_ap int; v_n int;
begin
  select user_id, current_credits into v_u, v_av from public.credit_accounts order by created_at limit 1;
  r := public.admin_adjust_copilot_credits(v_u, 1, 'verification MENAGE-2');
  select current_credits into v_ap from public.credit_accounts where user_id = v_u;
  select count(*) into v_n from public.credit_transactions
   where user_id = v_u and type = 'admin_adjustment' and motif = 'verification MENAGE-2'
     and solde_avant = v_av and solde_apres = v_av + 1 and amount = 1;
  if v_ap <> v_av + 1 or (r->>'new_balance')::int <> v_av + 1 or v_n <> 1 then
    raise exception 'ESSAI_KO: avant % après % retour % lignes %', v_av, v_ap, r, v_n;
  end if;
  raise exception 'ESSAI_OK (annulé) : % -> %', v_av, v_ap;
end $$;
-- Attendu : ERROR: ESSAI_OK (annulé) : N -> N+1   (aucune écriture conservée)
