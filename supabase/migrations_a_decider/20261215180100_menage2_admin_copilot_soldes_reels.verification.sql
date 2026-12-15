-- MENAGE-2 — VÉRIFICATION de 20261215180100 (lecture seule). Tout « ok » doit être true.
select pg_get_functiondef('public.admin_copilot_users()'::regprocedure) ilike '%from credit_accounts ca%'
   and pg_get_functiondef('public.admin_copilot_stats()'::regprocedure) ilike '%sum(current_credits) from credit_accounts%'
   and pg_get_functiondef('public.admin_copilot_users()'::regprocedure) ilike '%_garde_admin_uniquement%'
   and pg_get_functiondef('public.admin_copilot_stats()'::regprocedure) ilike '%_garde_admin_uniquement%' as ok;
-- Depuis l'éditeur SQL la garde refuse (auth.uid() nul) : contrôle des chiffres sans passer par la fonction :
select (select count(*) from public.credit_accounts ca join auth.users au on au.id = ca.user_id) as comptes_attendus_dans_l_ecran,
       (select sum(current_credits) from public.credit_accounts) as total_attendu;
select not has_function_privilege('anon', 'public.admin_copilot_users()', 'EXECUTE')
   and not has_function_privilege('anon', 'public.admin_copilot_stats()', 'EXECUTE') as ok;
