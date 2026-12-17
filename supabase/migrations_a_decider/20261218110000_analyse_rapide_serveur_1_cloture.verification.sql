-- ANALYSE-RAPIDE-SERVEUR-1 migration 1/2 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT : « AVANT (non appliquée) | f | f | f | f | f »
-- Attendu APRÈS : « APRÈS (appliquée)     | t | t | f | f | t »
-- (colonnes : fonction présente / SECURITY DEFINER / exécutable par anon / par authenticated / par service_role)
with f as (select to_regprocedure('public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean)') as oid)
select case
         when f.oid is null then 'AVANT (non appliquée)'
         when p.prosecdef
              and not has_function_privilege('anon', f.oid, 'EXECUTE')
              and not has_function_privilege('authenticated', f.oid, 'EXECUTE')
              and has_function_privilege('service_role', f.oid, 'EXECUTE') then 'APRÈS (appliquée)'
         else 'AUTRE'
       end as etat,
       (f.oid is not null) as presente,
       coalesce(p.prosecdef, false) as definer,
       coalesce(f.oid is not null and has_function_privilege('anon', f.oid, 'EXECUTE'), false) as anon,
       coalesce(f.oid is not null and has_function_privilege('authenticated', f.oid, 'EXECUTE'), false) as authenticated,
       coalesce(f.oid is not null and has_function_privilege('service_role', f.oid, 'EXECUTE'), false) as service_role
  from f left join pg_proc p on p.oid = f.oid;
