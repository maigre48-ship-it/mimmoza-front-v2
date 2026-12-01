-- =============================================================================
-- MC-0 — Vérification des politiques, privilèges et fonctions (LECTURE SEULE)
-- -----------------------------------------------------------------------------
-- À lancer après la migration 20261201120000 (préproduction puis production) : uniquement des SELECT sur le
-- catalogue système. Chaque ligne renvoie OK ou ECHEC ; le résultat attendu est « 0 ECHEC ».
--   psql -f supabase/scripts/mc0_verification.sql      (ou coller dans l'éditeur SQL de Supabase)
-- =============================================================================

with controles(controle, ok) as (
  values
  -- RLS active
  ('RLS billing_catalogue', (select relrowsecurity from pg_class where oid = 'public.billing_catalogue'::regclass)),
  ('RLS billing_catalogue_versions', (select relrowsecurity from pg_class where oid = 'public.billing_catalogue_versions'::regclass)),
  ('RLS agent_mission_modules', (select relrowsecurity from pg_class where oid = 'public.agent_mission_modules'::regclass)),
  ('RLS credit_packs', (select relrowsecurity from pg_class where oid = 'public.credit_packs'::regclass)),
  -- Politiques : lecture seule
  ('agent_mission_modules : une seule politique, SELECT propriétaire',
   (select count(*) = 1 and bool_and(cmd = 'SELECT' and qual like '%auth.uid()%')
      from pg_policies where schemaname = 'public' and tablename = 'agent_mission_modules')),
  ('billing_catalogue : politique SELECT seulement',
   (select count(*) >= 1 and bool_and(cmd = 'SELECT') from pg_policies where schemaname = 'public' and tablename = 'billing_catalogue')),
  ('credit_packs : aucune politique d''écriture',
   (select coalesce(bool_and(cmd = 'SELECT'), true) from pg_policies where schemaname = 'public' and tablename = 'credit_packs')),
  -- Privilèges : aucune écriture pour anon / authenticated
  ('anon/authenticated sans écriture sur les tables MC-0 et credit_packs',
   not exists (select 1 from information_schema.role_table_grants
                where table_schema = 'public'
                  and table_name in ('billing_catalogue', 'billing_catalogue_versions', 'agent_mission_modules', 'credit_packs')
                  and grantee in ('anon', 'authenticated')
                  and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'))),
  ('anon sans accès à agent_mission_modules',
   not exists (select 1 from information_schema.role_table_grants
                where table_schema = 'public' and table_name = 'agent_mission_modules' and grantee = 'anon')),
  -- RPC : SECURITY DEFINER, search_path fixé, exécutables par service_role seulement, garde explicite
  ('RPC MC-0 en SECURITY DEFINER avec search_path',
   (select count(*) = 5 and bool_and(p.prosecdef and array_to_string(p.proconfig, ',') like 'search_path=%')
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('mission_carte_enregistrer_devis', 'mission_module_demarrer', 'mission_module_marquer_visible',
                         'mission_module_terminer', 'mission_carte_cloturer'))),
  ('RPC MC-0 non exécutables par anon/authenticated/public',
   not exists (select 1 from pg_proc p
                where p.pronamespace = 'public'::regnamespace
                  and p.proname in ('mission_carte_enregistrer_devis', 'mission_module_demarrer', 'mission_module_marquer_visible',
                                    'mission_module_terminer', 'mission_carte_cloturer', '_billing_prix_module_jetons')
                  and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')))),
  ('RPC MC-0 gardées par est_appel_service_role()',
   (select bool_and(pg_get_functiondef(p.oid) like '%est_appel_service_role()%')
      from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname in ('mission_carte_enregistrer_devis', 'mission_module_demarrer', 'mission_module_marquer_visible',
                         'mission_module_terminer', 'mission_carte_cloturer'))),
  ('Aucune RPC MC-0 n''écrit directement dans credit_transactions ou credit_accounts',
   not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                  and p.proname in ('mission_carte_enregistrer_devis', 'mission_module_demarrer', 'mission_module_marquer_visible',
                                    'mission_module_terminer', 'mission_carte_cloturer')
                  and (pg_get_functiondef(p.oid) ~* 'insert\s+into\s+public\.credit_transactions'
                       or pg_get_functiondef(p.oid) ~* 'update\s+public\.credit_accounts'))),
  -- Règle d'Albé et plafond inscrits en contraintes et déclencheurs
  ('Contrainte : visible ⇒ jamais remboursé',
   exists (select 1 from pg_constraint where conname = 'agent_mission_modules_regle_visible')),
  ('Contrainte : livré ⇒ artefact vérifié',
   exists (select 1 from pg_constraint where conname = 'agent_mission_modules_livre_verifie')),
  ('Déclencheur de plafond présent',
   exists (select 1 from pg_trigger where tgname = 'agent_mission_modules_b_plafond')),
  ('D-MC8 : pas de débit à l''étape pour mission_carte',
   exists (select 1 from pg_trigger where tgname = 'agent_mission_debits_forfait')),
  ('D-MC3 : une mission à la carte active par compte',
   exists (select 1 from pg_indexes where indexname = 'agent_missions_carte_active_uidx')),
  -- Catalogue
  ('Une seule version de grille active, empreinte 0a393c07',
   (select count(*) = 1 and bool_and(version_grille = '2026-12-a' and empreinte = '0a393c07')
      from public.billing_catalogue_versions where active)),
  ('Catalogue 2026-12-a : 51 lignes',
   (select count(*) = 51 from public.billing_catalogue where version_grille = '2026-12-a')),
  ('credit_packs actifs = packs de jetons du catalogue',
   (select array_agg(p.code order by p.credits) = array['tokens_200', 'tokens_1000', 'tokens_2500', 'tokens_5000']
           and bool_and(c.jetons_credites = p.credits and c.prix_ht_eur = p.price_eur)
      from public.credit_packs p join public.v_billing_catalogue c on c.genre = 'pack_jetons' and c.code = p.code
     where p.is_active)),
  ('Aucun pack actif sans code',
   not exists (select 1 from public.credit_packs where is_active and code is null))
)
select controle, case when ok then 'OK' else 'ECHEC' end as resultat from controles
union all
select '== TOTAL', (select count(*) filter (where not coalesce(ok, false)) from controles) || ' ECHEC'
order by 1;
