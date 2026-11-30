-- RETOUR ARRIÈRE de 20261130230200_securite_p0_avis_supabase.sql — NE PAS APPLIQUER sauf incident.
-- Remet les 8 vues en mode SECURITY DEFINER (comportement par défaut d'avant). Idempotent.
-- spatial_ref_sys : rien à rétablir (le REVOKE est sans effet pour le rôle postgres ;
-- s'il a pris effet, rétablir avec : grant insert, update, delete, truncate, references, trigger
-- on public.spatial_ref_sys to anon, authenticated;).
do $rollback$
declare
  v_nom text;
begin
  foreach v_nom in array array[
    'v_commune_population', 'market_stock_trend', 'dvf_mimmoza_24m_estimation',
    'v_market_price_analysis', 'v_market_dynamic_insights', 'v_quick_investor_insights',
    'v_main_stations', 'dvf_2025_s2_typed'
  ] loop
    if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname = v_nom and relkind = 'v') then
      execute format('alter view public.%I reset (security_invoker)', v_nom);
    end if;
  end loop;
end
$rollback$;
