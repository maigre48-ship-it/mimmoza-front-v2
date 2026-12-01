-- Retour arrière de 20261201130000_moteur_t15_file.sql (T1.5). À n'utiliser qu'après arrêt du service moteur.
-- Les versions déjà créées par le moteur (projet_versions, origine « moteur ») et les fichiers déposés restent :
-- ils sont insert-only et appartiennent aux utilisateurs.

-- 1. v_jobs : retour à la vue M6 (deux branches).
create or replace view public.v_jobs with (security_invoker = true) as
select 'studio'::text as job_type, j.id, j.user_id, j.projet_id, j.version_id, 'worker-rendu'::text as executant, j.type as sous_type,
  j.statut as statut_brut, case when j.statut = 'termine' and j.resultat is null then 'echec' else j.statut end as statut,
  j.progression, j.etape, j.erreur, (j.resultat is not null) as resultat_present, j.cle_idempotence,
  j.cout_estime_jetons, j.cout_reel_jetons, j.cout_estime_eur, j.cout_reel_eur, j.duree_estimee_s,
  case when j.demarre_le is not null and j.termine_le is not null then extract(epoch from (j.termine_le - j.demarre_le))::integer end as duree_reelle_s,
  j.tentatives, j.bail_jusqu_a, j.reservation_id, j.cree_le, j.maj_le, j.demarre_le, j.termine_le
from public.studio_jobs j
union all
select 'mission'::text, m.id, m.user_id, m.projet_id, m.version_id, 'mission-llm'::text, m.type, m.statut,
  case m.statut when 'devis' then 'attente_utilisateur' when 'en_attente' then 'en_attente' when 'en_cours' then 'en_cours'
    when 'attente_utilisateur' then 'attente_utilisateur'
    when 'terminee' then case when m.rapport is null then 'echec' else 'termine' end
    when 'budget_atteint' then case when m.rapport is null then 'echec' else 'termine' end
    when 'echec' then 'echec' when 'annulee' then 'annule' else 'echec' end,
  least(100, greatest(0, (100 * m.etapes_faites / greatest(m.etapes_max, 1))))::integer, m.question_en_attente, m.erreur,
  (m.rapport is not null), m.cle_idempotence, m.cout_estime_jetons, coalesce(m.cout_reel_jetons, nullif(m.jetons_consommes, 0)),
  m.cout_estime_eur, m.cout_reel_eur, m.duree_estimee_s,
  case when m.demarre_le is not null and m.termine_le is not null then extract(epoch from (m.termine_le - m.demarre_le))::integer end,
  m.tentatives, m.bail_jusqu_a, m.reservation_id, m.cree_le, m.maj_le, m.demarre_le, m.termine_le
from public.agent_missions m;
revoke all on public.v_jobs from anon;
grant select on public.v_jobs to authenticated, service_role;

-- 2. Politiques « moteur ».
drop policy if exists projects_select_moteur_bail on public.projects;
drop policy if exists projet_versions_select_moteur_bail on public.projet_versions;
drop policy if exists moteur_lecture_bail on storage.objects;
drop policy if exists moteur_depot_bail on storage.objects;

-- 3. Fonctions.
drop function if exists public.moteur_job_echouer(uuid, text, text, boolean, jsonb);
drop function if exists public.moteur_job_terminer(uuid, text, jsonb, uuid);
drop function if exists public.moteur_job_inserer_version(uuid, text, jsonb);
drop function if exists public.moteur_job_avancer(uuid, text, integer, text);
drop function if exists public.moteur_job_prendre(text);
drop function if exists public.moteur_executant_moi();
drop function if exists public.moteur_job_annuler(uuid);
drop function if exists public.moteur_job_demander(uuid, uuid, text, jsonb, jsonb, text, uuid, integer);
drop function if exists public.moteur_bail_chemin(text);
drop function if exists public.moteur_bail_projet(uuid);

-- 4. Historique : les événements « moteur » sont retirés (seul le service_role peut supprimer), puis contrainte M6.
drop trigger if exists moteur_jobs_d_evenements on public.moteur_jobs;
delete from public.job_evenements where job_type = 'moteur';
alter table public.job_evenements drop constraint if exists job_evenements_job_type_check;
alter table public.job_evenements add constraint job_evenements_job_type_check check (job_type in ('studio', 'mission'));
create or replace function public._job_evenements_noter()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type    text := case tg_table_name when 'studio_jobs' then 'studio' else 'mission' end;
  v_message text;
begin
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
    return null;
  end if;
  v_message := left(coalesce(to_jsonb(new) ->> 'erreur', to_jsonb(new) ->> 'etape', to_jsonb(new) ->> 'question_en_attente'), 2000);
  insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
  values (v_type, new.id, new.user_id, new.projet_id, case when tg_op = 'UPDATE' then old.statut end, new.statut, v_message);
  return null;
end;
$$;
revoke all on function public._job_evenements_noter() from public, anon, authenticated;

-- 5. Tables.
drop table if exists public.moteur_jobs;
drop function if exists public.moteur_est_executant();
drop table if exists public.moteur_executants;
