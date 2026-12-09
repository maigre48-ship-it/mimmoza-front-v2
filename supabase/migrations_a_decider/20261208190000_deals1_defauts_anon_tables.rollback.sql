-- =============================================================================
-- DEALS-BASE-1 (bis) — RETOUR ARRIÈRE de 20261208190000_deals1_defauts_anon_tables.sql (À DÉCIDER, éditeur SQL).
-- -----------------------------------------------------------------------------
-- Rend à anon, privilège par privilège, les privilèges PAR DÉFAUT sauvegardés dans
-- sauvegardes_securite.deals1_defauts_anon_avant (pour supabase_admin seulement si le rôle courant en a le droit),
-- vérifie qu'ils sont revenus, puis supprime les deux tables de sauvegarde (le schéma sauvegardes_securite reste :
-- il porte aussi l'instantané de la MEP 14).
-- Les tables créées PENDANT que la migration était active gardent leurs droits (aucun pour anon) : les rouvrir à anon,
-- si besoin, se fait table par table (« grant … on table public.x to anon »).
-- Rejouable : sans sauvegarde, ne fait rien.
-- =============================================================================
begin;
set local lock_timeout = '5s';

do $rb$
declare
  s record;
  manquants int;
begin
  if to_regclass('sauvegardes_securite.deals1_defauts_anon_avant') is null then
    raise notice 'Retour arrière : aucune sauvegarde, rien à faire';
    return;
  end if;
  for s in select proprietaire, privilege from sauvegardes_securite.deals1_defauts_anon_avant order by 1, 2 loop
    begin
      execute format('alter default privileges for role %I in schema public grant %s on tables to anon',
                     s.proprietaire, s.privilege);
    exception when insufficient_privilege then
      raise notice 'Défauts de % non modifiables par % : % non rendu (il n''avait pas été retiré).', s.proprietaire, current_user, s.privilege;
    end;
  end loop;
  -- contrôle : chaque privilège sauvegardé pour postgres est revenu
  select count(*) into manquants
  from sauvegardes_securite.deals1_defauts_anon_avant sv
  where sv.proprietaire = 'postgres'
    and not exists (select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
                    where d.defaclrole = (select oid from pg_roles where rolname = 'postgres')
                      and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r'
                      and a.grantee = (select oid from pg_roles where rolname = 'anon')
                      and a.privilege_type = sv.privilege);
  if manquants <> 0 then
    raise exception 'Retour arrière : % privilège(s) par défaut non rendus à anon', manquants;
  end if;
  drop table sauvegardes_securite.deals1_defauts_anon_avant;
  drop table if exists sauvegardes_securite.deals1_defauts_autres_avant;
end
$rb$;

commit;
