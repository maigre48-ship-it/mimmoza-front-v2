-- =============================================================================
-- SECU-AUDIT-2 — RETOUR ARRIÈRE de la migration 3/4 (fonctions DVF fermées à anon).
-- Remet EXECUTE à anon sur les 4 fonctions, et à PUBLIC sur les 3 fonctions de marché (ACL du 17/12/2026 :
-- dvf_date_max sans PUBLIC ; les 3 autres avec =X/postgres).
-- UN SEUL bloc DO ; garde : anon ne doit avoir EXECUTE sur aucune des 4, sinon rien n'est fait.
-- =============================================================================

do $do$
declare
  v_f   text;
  v_fns text[] := array[
    'public.dvf_date_max()',
    'public.dvf_market_kpis_depcom_v1(text, text, integer, text, text)',
    'public.dvf_market_trend_depcom_v1(text, text, integer, text, text)',
    'public.dvf_market_trend_commune_v1(text, integer, text, text)'];
begin
  perform set_config('lock_timeout', '5s', true);
  foreach v_f in array v_fns loop
    if to_regprocedure(v_f) is null or has_function_privilege('anon', v_f, 'EXECUTE') then
      raise exception 'SECU-AUDIT-2/3 retour : % absente ou déjà exécutable par anon (migration non appliquée ?). Rien n''est fait.', v_f;
    end if;
  end loop;

  grant execute on function public.dvf_date_max() to anon;
  grant execute on function public.dvf_market_kpis_depcom_v1(text, text, integer, text, text) to public, anon;
  grant execute on function public.dvf_market_trend_depcom_v1(text, text, integer, text, text) to public, anon;
  grant execute on function public.dvf_market_trend_commune_v1(text, integer, text, text) to public, anon;

  foreach v_f in array v_fns loop
    if not has_function_privilege('anon', v_f, 'EXECUTE') then
      raise exception 'SECU-AUDIT-2/3 retour : anon n''a pas retrouvé EXECUTE sur %. Tout est annulé.', v_f;
    end if;
  end loop;
  raise notice 'SECU-AUDIT-2/3 retour : EXECUTE rendu à anon (et PUBLIC sur les 3 fonctions de marché).';
end;
$do$;
