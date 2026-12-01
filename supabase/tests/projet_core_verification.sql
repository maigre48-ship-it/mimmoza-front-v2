-- Vérification EN LECTURE SEULE après application des migrations du Project Core (M1, M2, M3, M6, M7, D-3).
-- Utilisable en préproduction ET en production (aucune écriture, aucune donnée personnelle lue : catalogue
-- et comptages seulement). Chaque ligne doit afficher ok = true.
with attendu as (
  select * from (values
    -- RLS active
    ('rls projects',               (select relrowsecurity from pg_class where oid = 'public.projects'::regclass)),
    ('rls projet_versions',        (select relrowsecurity from pg_class where oid = 'public.projet_versions'::regclass)),
    ('rls projet_jalons',          (select relrowsecurity from pg_class where oid = 'public.projet_jalons'::regclass)),
    ('rls job_evenements',         (select relrowsecurity from pg_class where oid = 'public.job_evenements'::regclass)),
    ('rls usage_couts',            (select relrowsecurity from pg_class where oid = 'public.usage_couts'::regclass)),
    ('rls tarifs_fournisseurs',    (select relrowsecurity from pg_class where oid = 'public.tarifs_fournisseurs'::regclass)),
    ('rls admin_formules_journal', (select relrowsecurity from pg_class where oid = 'public.admin_formules_journal'::regclass)),
    -- Politiques propriétaire
    ('politiques projects (3 propriétaire)',
      (select count(*) = 3 from pg_policies where schemaname = 'public' and tablename = 'projects' and policyname like 'projects_%_proprietaire')),
    ('politiques projet_versions (select+insert)',
      (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'projet_versions')),
    ('politiques projet_jalons (select+insert)',
      (select count(*) = 2 from pg_policies where schemaname = 'public' and tablename = 'projet_jalons')),
    ('aucune politique d''écriture client sur usage_couts',
      (select count(*) = 0 from pg_policies where schemaname = 'public' and tablename = 'usage_couts' and cmd <> 'SELECT')),
    ('stockage projet-core privé',
      (select public = false from storage.buckets where id = 'projet-core')),
    ('politiques stockage projet-core (2)',
      (select count(*) = 2 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'projet_core_%')),
    -- Insertion seule
    ('authenticated sans UPDATE sur projet_versions',
      not has_table_privilege('authenticated', 'public.projet_versions', 'UPDATE')),
    ('authenticated sans DELETE sur projet_versions',
      not has_table_privilege('authenticated', 'public.projet_versions', 'DELETE')),
    ('authenticated sans INSERT sur usage_couts',
      not has_table_privilege('authenticated', 'public.usage_couts', 'INSERT')),
    ('authenticated sans INSERT sur job_evenements',
      not has_table_privilege('authenticated', 'public.job_evenements', 'INSERT')),
    ('anon sans SELECT sur projet_versions',
      not has_table_privilege('anon', 'public.projet_versions', 'SELECT')),
    ('anon sans SELECT sur v_jobs',
      not has_table_privilege('anon', 'public.v_jobs', 'SELECT')),
    -- Triggers
    ('trigger projects_a_proteger',
      exists (select 1 from pg_trigger where tgname = 'projects_a_proteger' and tgrelid = 'public.projects'::regclass)),
    ('trigger projet_versions_a_proteger',
      exists (select 1 from pg_trigger where tgname = 'projet_versions_a_proteger')),
    ('trigger studio_jobs_c_core_proteger',
      exists (select 1 from pg_trigger where tgname = 'studio_jobs_c_core_proteger')),
    ('triggers d''historique (2)',
      (select count(*) = 2 from pg_trigger where tgname in ('studio_jobs_d_evenements', 'agent_missions_d_evenements'))),
    ('triggers de rattachement M2 (11) + usage_couts',
      (select count(*) = 12 from pg_trigger where tgname like '%_projet_controle')),
    -- Vues en security_invoker
    ('v_jobs security_invoker',
      (select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = 'public.v_jobs'::regclass)),
    ('v_usage_couts_projet security_invoker',
      (select coalesce('security_invoker=true' = any(reloptions), false) from pg_class where oid = 'public.v_usage_couts_projet'::regclass)),
    -- D-3
    ('billing_profiles.plan_code par défaut basic',
      (select column_default like '''basic''%' from information_schema.columns
        where table_schema = 'public' and table_name = 'billing_profiles' and column_name = 'plan_code')),
    ('RPC admin_attribuer_formule SECURITY DEFINER',
      (select prosecdef from pg_proc where oid = 'public.admin_attribuer_formule(uuid,text,text)'::regprocedure)),
    ('anon sans EXECUTE sur admin_attribuer_formule',
      not has_function_privilege('anon', 'public.admin_attribuer_formule(uuid,text,text)', 'EXECUTE')),
    -- Compatibilité : aucune ligne existante modifiée par les migrations
    ('studio_temoins.projet_id toujours en texte',
      (select data_type = 'text' from information_schema.columns
        where table_schema = 'public' and table_name = 'studio_temoins' and column_name = 'projet_id')),
    ('studio_jobs.conversation_id toujours en texte',
      (select data_type = 'text' from information_schema.columns
        where table_schema = 'public' and table_name = 'studio_jobs' and column_name = 'conversation_id'))
  ) as t(controle, ok)
)
select controle, coalesce(ok, false) as ok from attendu order by ok, controle;
