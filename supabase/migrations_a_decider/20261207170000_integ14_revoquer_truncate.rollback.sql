-- INTÉGRATION 14 — Retour arrière de 20261207170000_integ14_revoquer_truncate.sql (éditeur SQL, une fois).
-- Rend TRUNCATE à anon / authenticated sur exactement les objets de l'instantané (s'ils existent encore) et rétablit
-- les privilèges par défaut tels qu'ils étaient ; puis supprime le schéma sauvegardes_securite. Les tables créées
-- entre la migration et ce retour gardent les privilèges par défaut de l'époque (sans TRUNCATE).
-- Sans instantané (migration jamais appliquée ou retour déjà fait) : ne fait rien, le dit.
begin;
set local lock_timeout = '5s';
do $$
declare
  o record;
  n_rendus integer := 0;
begin
  if to_regclass('sauvegardes_securite.integ14_truncate_avant') is null then
    raise notice 'Aucun instantané : rien à restaurer.';
    return;
  end if;
  for o in select objet, role from sauvegardes_securite.integ14_truncate_avant order by objet, role loop
    if to_regclass(o.objet) is not null then
      execute format('grant truncate on table %s to %I', o.objet, o.role);
      n_rendus := n_rendus + 1;
    end if;
  end loop;
  raise notice 'TRUNCATE rendu : % droit(s)', n_rendus;
  -- Privilèges par défaut : rendus seulement s'ils existaient (lus dans l'instantané).
  if exists (select 1 from sauvegardes_securite.integ14_defauts_avant where proprietaire = 'postgres'
             and acl ~ '(^| )anon=[a-zA-Z]*D') then
    execute 'alter default privileges for role postgres in schema public grant truncate on tables to anon';
  end if;
  if exists (select 1 from sauvegardes_securite.integ14_defauts_avant where proprietaire = 'postgres'
             and acl ~ '(^| )authenticated=[a-zA-Z]*D') then
    execute 'alter default privileges for role postgres in schema public grant truncate on tables to authenticated';
  end if;
  begin
    if exists (select 1 from sauvegardes_securite.integ14_defauts_avant where proprietaire = 'supabase_admin'
               and acl ~ '(^| )anon=[a-zA-Z]*D') then
      execute 'alter default privileges for role supabase_admin in schema public grant truncate on tables to anon';
    end if;
    if exists (select 1 from sauvegardes_securite.integ14_defauts_avant where proprietaire = 'supabase_admin'
               and acl ~ '(^| )authenticated=[a-zA-Z]*D') then
      execute 'alter default privileges for role supabase_admin in schema public grant truncate on tables to authenticated';
    end if;
  exception when insufficient_privilege then
    raise notice 'Privilèges par défaut de supabase_admin non modifiables par % : inchangés.', current_user;
  end;
  drop schema sauvegardes_securite cascade;
end $$;
commit;
