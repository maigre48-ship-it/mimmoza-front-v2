-- [APPLIQUÉE EN PRODUCTION] le 17/12/2026 (MISSION-SUITE-1 lot 1, MEP 50, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MEP 50). Jamais de db push.
-- MISSION-SUITE-1 (lot 1, « M13 sans M06 ») — À DÉCIDER, NON APPLIQUÉE.
-- Démarre un module dont UN amont (p_amont) n'est pas livré — en panne, pas encore réglé, ou déjà réglé sans être
-- livré — tous ses autres amonts étant livrés (ou « déjà faits »). Appelée par copilot-chat (interrupteur
-- COPILOT_MISSION_M13_SANS_M06) juste AVANT que la panne de M06 soit enregistrée : M13, alors « en_cours », échappe à
-- la cascade de retrait de mission_module_terminer (qui ne retire que les modules « devis » / « en_attente ») ; il est
-- ensuite livré (débité) ou remboursé par mission_module_terminer, sans autre changement.
-- Rien d'autre ne change : ni solde, ni réservation, ni mission_module_demarrer, ni mission_module_terminer.
-- Sans cette fonction, l'appel échoue et la mission fait comme avant (M13 retiré et remboursé).
-- Idempotente (create or replace ; droits rejoués).
create or replace function public.mission_module_demarrer_sans_amont(
  p_module_id uuid, p_amont text, p_job_type text default null, p_job_id uuid default null
) returns public.agent_mission_modules
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.agent_mission_modules;
  m public.agent_missions;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  select * into m from public.agent_missions where id = r.mission_id for update;
  if m.statut not in ('en_cours', 'attente_utilisateur') or m.reservation_id is null then
    raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
  end if;
  if r.statut = 'en_cours' then
    return r;  -- idempotent
  end if;
  if r.regle_le is not null or r.statut not in ('devis', 'en_attente', 'attente_utilisateur') then
    raise exception 'MODULE_DEJA_TERMINE %', r.module_code using errcode = '22023';
  end if;
  if p_amont is null or not (p_amont = any (r.depend_de)) or exists (
       select 1 from public.agent_mission_modules a
        where a.mission_id = r.mission_id and a.module_code = p_amont and (a.statut = 'livre' or a.tarif = 'deja_fait')) then
    raise exception 'AMONT_INVALIDE %', r.module_code using errcode = '22023';
  end if;
  if exists (select 1 from public.agent_mission_modules a
              where a.mission_id = r.mission_id and a.module_code = any (r.depend_de) and a.module_code <> p_amont
                and a.statut <> 'livre' and a.tarif <> 'deja_fait') then
    raise exception 'AMONT_NON_LIVRE %', r.module_code using errcode = '22023';
  end if;
  update public.agent_mission_modules
     set statut = 'en_cours', demarre_le = coalesce(demarre_le, now()),
         job_type = coalesce(p_job_type, job_type), job_id = coalesce(p_job_id, job_id)
   where id = p_module_id
  returning * into r;
  return r;
end;
$$;

revoke all on function public.mission_module_demarrer_sans_amont(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.mission_module_demarrer_sans_amont(uuid, text, text, uuid) to service_role;
