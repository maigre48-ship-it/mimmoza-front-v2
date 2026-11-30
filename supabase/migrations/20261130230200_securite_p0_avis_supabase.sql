-- =============================================================================
-- SÉCURITÉ P0 (6/7) — avis Supabase « sécurité » corrigeables sans risque
-- =============================================================================
-- 1. security_definer_view (ERROR, 8 vues) → security_invoker = on.
--    Vérifié le 30/11/2026 :
--      · aucune lecture de ces vues par le site (src/) ; une seule Edge Function
--        (market-study-investisseur-v1) les lit, avec la clé de service (BYPASSRLS) :
--        son résultat ne change pas ;
--      · aucune fonction SQL ne les référence (pg_proc) ;
--      · `anon` n'a pas le privilège SELECT sur ces vues ; `authenticated` l'a, mais
--        les tables sous-jacentes (dvf_*, market_*, insee_pop2_raw) ont la RLS sans
--        politique de lecture : en mode invoker, un compte connecté qui interrogerait
--        la vue directement n'obtiendrait plus rien — c'est l'effet recherché (ces
--        vues contournaient la RLS).
--      · v_main_stations : mobility_stops a une politique de lecture pour
--        `authenticated` (true) : la vue reste lisible par un compte connecté.
--    Même correctif que la migration 20261021 (vues security_invoker).
--
-- 2. rls_disabled_in_public (ERROR) — public.spatial_ref_sys (table PostGIS).
--    Propriétaire `supabase_admin`, privilèges accordés par `supabase_admin` :
--    le rôle `postgres` ne peut ni activer la RLS ni retirer ces privilèges
--    (un REVOKE est sans effet et ne lève qu'un avertissement). On le TENTE quand
--    même (sans échec possible) ; si la vérification montre que les privilèges
--    sont toujours là, il faut passer par le support Supabase (voir le journal).
--
-- Idempotente : ALTER VIEW … SET est rejouable ; le bloc DO ignore les vues absentes.
-- =============================================================================

do $migration$
declare
  v_nom text;
begin
  foreach v_nom in array array[
    'v_commune_population', 'market_stock_trend', 'dvf_mimmoza_24m_estimation',
    'v_market_price_analysis', 'v_market_dynamic_insights', 'v_quick_investor_insights',
    'v_main_stations', 'dvf_2025_s2_typed'
  ] loop
    if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname = v_nom and relkind = 'v') then
      execute format('alter view public.%I set (security_invoker = on)', v_nom);
    else
      raise notice 'Vue public.% absente : ignorée.', v_nom;
    end if;
  end loop;

  begin
    revoke insert, update, delete, truncate, references, trigger on public.spatial_ref_sys from anon, authenticated;
  exception when insufficient_privilege then
    raise notice 'spatial_ref_sys : privilèges non modifiables par ce rôle (propriétaire supabase_admin).';
  end;
end
$migration$;
