-- RETOUR ARRIÈRE de 20261202090000_integration4_securite_anon.sql — NE PAS APPLIQUER sauf incident
-- (ex. : une page publique reçoit « permission denied for function is_current_user_admin »).
-- Rétablit EXECUTE pour PUBLIC et anon sur les 4 fonctions et le rôle PUBLIC des deux politiques de
-- sources_donnees_reference. spatial_ref_sys : l'écriture n'est PAS rendue (aucun usage légitime) ; si c'était
-- nécessaire : grant insert, update, delete, truncate, references, trigger on public.spatial_ref_sys to anon, authenticated;
-- Idempotent.
do $rollback$
declare
  v_fn regprocedure;
  v_sig text;
begin
  foreach v_sig in array array[
    'public.is_current_user_admin()',
    'public.st_estimatedextent(text, text)',
    'public.st_estimatedextent(text, text, text)',
    'public.st_estimatedextent(text, text, text, boolean)'
  ] loop
    v_fn := to_regprocedure(v_sig);
    if v_fn is null then continue; end if;
    begin
      execute format('grant execute on function %s to public, anon', v_fn);
    exception when insufficient_privilege then
      raise warning '% : droits non modifiables par ce rôle.', v_sig;
    end;
  end loop;
  if to_regclass('public.sources_donnees_reference') is not null then
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sources_donnees_reference'
               and policyname = 'sources_donnees_lecture_admin') then
      alter policy sources_donnees_lecture_admin on public.sources_donnees_reference to public;
    end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sources_donnees_reference'
               and policyname = 'sources_donnees_ecriture_admin') then
      alter policy sources_donnees_ecriture_admin on public.sources_donnees_reference to public;
    end if;
  end if;
end
$rollback$;
