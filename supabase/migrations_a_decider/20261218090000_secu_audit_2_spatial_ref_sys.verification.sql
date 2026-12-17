-- SECU-AUDIT-2 migration 1/4 — VÉRIFICATION (lecture seule). UNE SEULE requête.
-- Attendu AVANT       : « AVANT (non appliquée)            | 0 | f | t | t | 8500 »
-- Attendu APRÈS       : « APRÈS (appliquée)                | 2 | t | t | t | 8500 »
-- Après retour arrière : « RETOUR (déclencheurs neutralisés) | 2 | f | t | t | 8500 »
-- « AUTRE » : ne rien appliquer, me le signaler.
-- (anon_delete reste « t » : le DROIT de table existe toujours, ce sont les déclencheurs qui refusent.)
select case
         when n_decl = 0 and corps is null then 'AVANT (non appliquée)'
         when n_decl = 2 and corps like '%SECU-AUDIT-2 : ACTIF%' then 'APRÈS (appliquée)'
         when n_decl = 2 and corps like '%SECU-AUDIT-2 : NEUTRE%' then 'RETOUR (déclencheurs neutralisés)'
         else 'AUTRE'
       end as etat,
       n_decl as declencheurs_actifs,
       coalesce(corps like '%SECU-AUDIT-2 : ACTIF%', false) as fonction_active,
       anon_delete,
       anon_select,
       lignes
  from (select (select count(*) from pg_trigger
                 where tgrelid = 'public.spatial_ref_sys'::regclass and not tgisinternal and tgenabled = 'O'
                   and tgname in ('spatial_ref_sys_lecture_seule_ligne', 'spatial_ref_sys_lecture_seule_truncate')) as n_decl,
               (select prosrc from pg_proc where oid = to_regprocedure('public._spatial_ref_sys_lecture_seule()')) as corps,
               has_table_privilege('anon', 'public.spatial_ref_sys', 'DELETE') as anon_delete,
               has_table_privilege('anon', 'public.spatial_ref_sys', 'SELECT') as anon_select,
               (select count(*) from public.spatial_ref_sys) as lignes) x;
