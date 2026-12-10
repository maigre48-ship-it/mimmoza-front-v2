-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (mise en production n° 17, étape 5, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- AUDIT-PROD-2 / CORRECTIFS-AUDIT2-1 — Retirer EXECUTE à anon sur mark_copilot_parcel_dossier_events_read (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), puis vérifier avec
-- 20261208200000_audit2_mark_dossier_events_sans_anon.verification.sql. Retour arrière : ….rollback.sql.
--
-- Constat (lecture seule de la production, 08/12/2026) :
--   · signature exacte : public.mark_copilot_parcel_dossier_events_read(p_dossier_id uuid) returns void,
--     LANGUAGE sql, SECURITY DEFINER, search_path=public, propriétaire postgres ;
--   · ACL : {postgres=X, anon=X, authenticated=X, service_role=X} ; PUBLIC n'a déjà plus EXECUTE.
--     Le « revoke all … from public » de la migration d'origine n'enlève pas le droit accordé NOMMÉMENT à anon
--     par les privilèges par défaut de Supabase : d'où l'avertissement anon_security_definer_function_executable ;
--   · effet en anonyme : aucun (update … where user_id = auth.uid() ; auth.uid() est null) ;
--   · appelants : un seul, le site (src/spaces/copilot/dossier/dossierRepository.ts, loadDossierEvents, via
--     supabase.rpc). Il ne l'appelle que s'il a lu des alertes non lues ; or la lecture de
--     copilot_parcel_dossier_events est filtrée par auth.uid() = user_id : un visiteur anonyme n'en lit aucune et
--     n'appelle donc jamais la fonction. Aucune fonction Edge, aucune fonction SQL, aucun déclencheur ne l'appelle.
--   → aucun appel anonyme légitime ; retirer le droit n'enlève rien à l'application.
--
-- Ce que fait la migration : REVOKE EXECUTE … FROM anon (et PUBLIC, par précaution, sans effet aujourd'hui), puis
-- contrôle : anon sans droit, authenticated et service_role avec droit ; sinon exception (rien n'est gardé).
-- Rejouable : un second passage ne change rien.
-- =============================================================================
begin;
set local lock_timeout = '5s';

revoke execute on function public.mark_copilot_parcel_dossier_events_read(uuid) from public;
revoke execute on function public.mark_copilot_parcel_dossier_events_read(uuid) from anon;

do $$
declare
  f regprocedure := to_regprocedure('public.mark_copilot_parcel_dossier_events_read(uuid)');
begin
  if f is null then
    raise exception 'Fonction public.mark_copilot_parcel_dossier_events_read(uuid) introuvable : rien n''est appliqué.';
  end if;
  if has_function_privilege('anon', f, 'EXECUTE') then
    raise exception 'anon garde EXECUTE (droit hérité d''un autre rôle ?) : rien n''est appliqué.';
  end if;
  if not has_function_privilege('authenticated', f, 'EXECUTE') then
    raise exception 'authenticated a perdu EXECUTE : rien n''est appliqué.';
  end if;
  if not has_function_privilege('service_role', f, 'EXECUTE') then
    raise exception 'service_role a perdu EXECUTE : rien n''est appliqué.';
  end if;
  raise notice 'OK : anon sans EXECUTE ; authenticated et service_role gardent EXECUTE.';
end $$;

commit;
