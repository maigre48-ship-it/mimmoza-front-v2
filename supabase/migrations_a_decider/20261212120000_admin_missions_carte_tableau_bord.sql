-- supabase/migrations_a_decider/20261212120000_admin_missions_carte_tableau_bord.sql
-- =============================================================================
-- MISSION-CHAT-1 (manque 3) — À DÉCIDER PAR ALBÉ : RPC en LECTURE SEULE du tableau de bord des missions à la carte
-- (lot M-6 d'AUDIT-MODULES-1). Rien n'est écrit, aucune table n'est créée ni modifiée.
--
-- Rend les missions de type 'mission_carte' créées depuis p_depuis (2 000 au plus, les plus récentes) et leurs lignes
-- de modules, pour la page /admin/missions-carte (src/spaces/admin/pages/MissionsCarte.tsx, interrupteur
-- VITE_ADMIN_MISSIONS_CARTE=actif). Le calcul (taux, durées, remboursements) est fait dans le navigateur par
-- src/spaces/admin/lib/tableauBordMissions.ts (testé).
-- Accès : administrateur seulement (public.is_current_user_admin(), table admin_users), sinon erreur 42501.
-- Retour arrière : 20261212120000_admin_missions_carte_tableau_bord_rollback.sql.
--
-- Vérification immédiate SANS appliquer cette migration (éditeur SQL, lecture seule) :
--   select m.statut, count(*) as missions, min(m.cree_le) as premiere, max(m.cree_le) as derniere
--     from public.agent_missions m where m.type = 'mission_carte' group by m.statut order by 2 desc;
--   select mm.module_code, mm.statut, count(*), sum(mm.jetons_debites) as debites, sum(mm.jetons_rembourses) as rembourses
--     from public.agent_mission_modules mm group by 1, 2 order by 1, 2;
-- =============================================================================

create or replace function public.admin_missions_carte_tableau_bord(p_depuis timestamptz default now() - interval '90 days')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_ids uuid[];
begin
  if not coalesce(public.is_current_user_admin(), false) then
    raise exception 'admin_missions_carte_tableau_bord : réservé aux administrateurs' using errcode = '42501';
  end if;

  select coalesce(array_agg(x.id), '{}') into v_ids
    from (select m.id from public.agent_missions m
           where m.type = 'mission_carte' and m.cree_le >= coalesce(p_depuis, '-infinity'::timestamptz)
           order by m.cree_le desc limit 2000) x;

  return jsonb_build_object(
    'depuis', p_depuis,
    'missions', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'statut', m.statut, 'cree_le', m.cree_le,
                                          'termine_le', m.termine_le, 'user_id', m.user_id) order by m.cree_le desc)
        from public.agent_missions m where m.id = any (v_ids)), '[]'::jsonb),
    'modules', coalesce((
      select jsonb_agg(jsonb_build_object('mission_id', mm.mission_id, 'module_code', mm.module_code, 'statut', mm.statut,
                                          'prix_jetons', mm.prix_jetons, 'jetons_debites', mm.jetons_debites,
                                          'jetons_rembourses', mm.jetons_rembourses, 'raison', left(mm.raison, 400)))
        from public.agent_mission_modules mm where mm.mission_id = any (v_ids)), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_missions_carte_tableau_bord(timestamptz) from public, anon;
grant execute on function public.admin_missions_carte_tableau_bord(timestamptz) to authenticated;

comment on function public.admin_missions_carte_tableau_bord(timestamptz) is
  'MISSION-CHAT-1 : lecture seule, administrateurs seulement ; missions à la carte et leurs modules pour le tableau de bord.';
