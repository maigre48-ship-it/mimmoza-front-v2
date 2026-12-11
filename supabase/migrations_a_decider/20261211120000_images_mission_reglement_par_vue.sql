-- supabase/migrations_a_decider/20261211120000_images_mission_reglement_par_vue.sql
-- =============================================================================
-- IMAGES-MISSION-1 — À DÉCIDER PAR ALBÉ, NON APPLIQUÉE.
-- Règlement À L'UNITÉ d'un module de mission à la carte : M14 « Perspective photoréaliste » est vendu PAR VUE ; seules les
-- vues livrées en définition finale sont débitées. `mission_module_terminer` (MC-0) débite toujours le forfait entier de
-- la ligne : cette fonction livre la ligne en débitant `p_jetons` (≤ forfait figé au devis) et la marque visible dans le
-- même geste. Le reste du forfait n'est PAS débité : il revient au client avec le reste de la réservation à la clôture
-- (`mission_carte_cloturer` → `agent_mission_regler` : débit = least(consommés, réservés), reste rendu). La contrainte
-- `agent_mission_modules_debit_ou_remboursement` est respectée (jetons_rembourses reste 0 sur la ligne) ; la raison de
-- la ligne dit les vues livrées et le remboursement motivé de chaque vue non livrée (texte du code, ≤ 2000 caractères).
-- Sans cette fonction, le code (port-supabase.ts) échoue AVANT tout affichage : une livraison partielle est alors
-- remboursée en entier (rien n'est montré) ; une livraison COMPLÈTE passe par `mission_module_terminer`, inchangée.
-- Retour arrière : drop function if exists public.mission_module_terminer_vues(uuid, integer, uuid[], text);
-- =============================================================================
begin;

create or replace function public.mission_module_terminer_vues(
  p_module_id uuid,
  p_jetons integer,
  p_artefact_ids uuid[],
  p_raison text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       public.agent_mission_modules;
  m       public.agent_missions;
  v_debit integer;
  v_perte integer := 0;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  if r.regle_le is not null then
    return jsonb_build_object('ok', true, 'deja_regle', true, 'module', r.module_code, 'statut', r.statut,
                              'jetons_debites', r.jetons_debites, 'jetons_rembourses', r.jetons_rembourses);
  end if;
  if cardinality(coalesce(p_artefact_ids, '{}')) = 0 then
    raise exception 'LIVRE_SANS_ARTEFACT %', r.module_code using errcode = '22023';
  end if;
  if p_jetons is null or p_jetons < 1 then
    raise exception 'JETONS_INVALIDES %', r.module_code using errcode = '22023';
  end if;
  if r.statut not in ('en_cours', 'attente_utilisateur') then
    raise exception 'MODULE_NON_DEMARRE %', r.module_code using errcode = '22023';
  end if;
  if r.jetons_rembourses > 0 or r.statut in ('rembourse', 'retire') then
    raise exception 'MODULE_DEJA_REMBOURSE %', r.module_code using errcode = '22023';
  end if;
  select * into m from public.agent_missions where id = r.mission_id for update;
  if m.reservation_id is null then
    raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
  end if;

  v_debit := least(p_jetons, r.prix_jetons);
  if m.regle_le is not null then
    v_perte := v_debit;
    v_debit := 0;
  else
    v_perte := greatest(v_debit - greatest(m.jetons_reserves - m.jetons_consommes, 0), 0);
    v_debit := v_debit - v_perte;
    update public.agent_missions
       set jetons_consommes = jetons_consommes + v_debit,
           jetons_perte_absorbee = jetons_perte_absorbee + v_perte
     where id = m.id;
  end if;

  update public.agent_mission_modules
     set statut = 'livre',
         artefact_ids = p_artefact_ids,
         verifie_le = now(),
         resultat_visible_le = coalesce(resultat_visible_le, now()),
         jetons_debites = v_debit,
         jetons_rembourses = 0,
         raison = left(coalesce(p_raison, 'Livré en partie : seules les unités livrées sont débitées.'), 2000),
         termine_le = now(),
         regle_le = now()
   where id = p_module_id
  returning * into r;

  return jsonb_build_object('ok', true, 'deja_regle', false, 'module', r.module_code, 'statut', r.statut,
                            'jetons_debites', r.jetons_debites, 'jetons_rembourses', r.jetons_rembourses,
                            'perte_absorbee', v_perte, 'raison', r.raison);
end;
$$;

revoke all on function public.mission_module_terminer_vues(uuid, integer, uuid[], text) from public, anon, authenticated;
grant execute on function public.mission_module_terminer_vues(uuid, integer, uuid[], text) to service_role;

commit;
