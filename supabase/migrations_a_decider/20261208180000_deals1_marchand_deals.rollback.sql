-- =============================================================================
-- DEALS-BASE-1 — RETOUR ARRIÈRE de 20261208180000_deals1_marchand_deals.sql (À DÉCIDER, éditeur SQL de Supabase).
-- -----------------------------------------------------------------------------
-- 1. Si la table contient des lignes, elles sont d'abord COPIÉES dans le schéma privé sauvegardes_securite
--    (table deals1_marchand_deals_<AAAAMMJJ_HHMISS>, aucun droit pour anon / authenticated) : aucune perte.
-- 2. Supprime la table (politiques, index et déclencheur avec elle) et la fonction du déclencheur.
-- Le front n'est pas concerné tant que l'interrupteur VITE_DEALS_EN_BASE est éteint (le localStorage reste la source).
-- Rejouable : sans table, ne fait rien.
-- =============================================================================
begin;
set local lock_timeout = '5s';

do $rb$
declare v_n bigint; v_nom text;
begin
  if to_regclass('public.marchand_deals') is null then
    raise notice 'DEALS-BASE-1 retour arrière : table absente, rien à faire';
    return;
  end if;
  execute 'select count(*) from public.marchand_deals' into v_n;
  if v_n > 0 then
    create schema if not exists sauvegardes_securite;
    revoke all on schema sauvegardes_securite from public;
    execute 'revoke all on schema sauvegardes_securite from anon, authenticated';
    v_nom := 'deals1_marchand_deals_' || to_char(clock_timestamp(), 'YYYYMMDD_HH24MISS');
    execute format('create table sauvegardes_securite.%I as table public.marchand_deals', v_nom);
    execute format('revoke all on table sauvegardes_securite.%I from public, anon, authenticated', v_nom);
    raise notice 'DEALS-BASE-1 retour arrière : % ligne(s) copiée(s) dans sauvegardes_securite.%', v_n, v_nom;
  end if;
  drop table public.marchand_deals;
end
$rb$;

drop function if exists public.marchand_deals_avant_ecriture();

commit;
