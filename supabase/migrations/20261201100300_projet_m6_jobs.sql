-- =============================================================================
-- M6 — Job Manager : colonnes communes, historique d'états, vue unifiée (T1.1 → socle de T1.6, équipe A)
-- -----------------------------------------------------------------------------
-- Voir ARCHITECTURE_CIBLE.md § 7 et audit/CANDIDATS-PROJECT-CORE.md (M6). Cahier des charges § 23.
--
-- Schéma réel lu le 01/12/2026 :
--   studio_jobs   (108 lignes) : statut en_attente|en_cours|termine|echec|annule ; trigger
--                  studio_jobs_a_proteger (le client ne crée qu'en attente et ne peut qu'annuler) ;
--                  RLS propriétaire SELECT/INSERT/UPDATE ; projet_id ajouté par M2.
--   agent_missions (30 lignes) : statut devis|en_attente|en_cours|attente_utilisateur|terminee|
--                  budget_atteint|echec|annulee ; projet_id, bail_jusqu_a, reservation_id existent ;
--                  RLS : SELECT propriétaire seulement (toute écriture passe par le serveur).
--
-- Ce que fait cette migration (AJOUTS SEULEMENT, rejouable) :
--   1. colonnes communes : version_id (version source), cle_idempotence, coût estimé / réel (jetons et
--      euros), durée estimée, tentatives ; bail_jusqu_a et reservation_id pour studio_jobs ;
--   2. idempotence : une même clé ne peut avoir qu'UN travail vivant par utilisateur ;
--   3. protection : le client ne renseigne jamais un coût réel, un bail, une réservation ni un nombre de
--      tentatives ; ces champs ne changent plus côté client après la création ;
--   4. job_evenements : historique des changements d'état, alimenté par triggers sur les deux tables ;
--   5. v_jobs : vue unifiée (security_invoker : la RLS des tables s'applique).
--
-- Hors de cette migration (tâche T1.6) : reprise des baux expirés dans studio_job_prendre, refus de
-- `termine` sans artefact vérifié (il faut d'abord le registre d'artefacts M5), débit des rendus.
-- Les RPC studio_job_* du worker sont inchangées.
-- =============================================================================

-- ── 1. Colonnes communes ────────────────────────────────────────────────────
alter table public.studio_jobs add column if not exists version_id         uuid;
alter table public.studio_jobs add column if not exists cle_idempotence    text;
alter table public.studio_jobs add column if not exists cout_estime_jetons integer;
alter table public.studio_jobs add column if not exists cout_reel_jetons   integer;
alter table public.studio_jobs add column if not exists cout_estime_eur    numeric(12, 4);
alter table public.studio_jobs add column if not exists cout_reel_eur      numeric(12, 4);
alter table public.studio_jobs add column if not exists duree_estimee_s    integer;
alter table public.studio_jobs add column if not exists bail_jusqu_a       timestamptz;
alter table public.studio_jobs add column if not exists tentatives         integer not null default 0;
alter table public.studio_jobs add column if not exists reservation_id     uuid;

alter table public.agent_missions add column if not exists version_id         uuid;
alter table public.agent_missions add column if not exists cle_idempotence    text;
alter table public.agent_missions add column if not exists cout_estime_jetons integer;
alter table public.agent_missions add column if not exists cout_reel_jetons   integer;
alter table public.agent_missions add column if not exists cout_estime_eur    numeric(12, 4);
alter table public.agent_missions add column if not exists cout_reel_eur      numeric(12, 4);
alter table public.agent_missions add column if not exists duree_estimee_s    integer;
alter table public.agent_missions add column if not exists tentatives         integer not null default 0;

do $$
declare
  t text;
begin
  foreach t in array array['studio_jobs', 'agent_missions'] loop
    -- Version source : doit appartenir au projet du travail (clé composite ; seule version_id
    -- repasse à NULL si la version disparaît avec son projet).
    if not exists (select 1 from pg_constraint where conname = t || '_version_fk') then
      execute format('alter table public.%I add constraint %I foreign key (version_id, projet_id) '
                     'references public.projet_versions (id, projet_id) on delete set null (version_id)',
                     t, t || '_version_fk');
    end if;
    if not exists (select 1 from pg_constraint where conname = t || '_version_avec_projet') then
      execute format('alter table public.%I add constraint %I check (version_id is null or projet_id is not null)',
                     t, t || '_version_avec_projet');
    end if;
    if not exists (select 1 from pg_constraint where conname = t || '_couts_check') then
      execute format('alter table public.%I add constraint %I check ('
                     '(cout_estime_jetons is null or cout_estime_jetons >= 0) and '
                     '(cout_reel_jetons is null or cout_reel_jetons >= 0) and '
                     '(cout_estime_eur is null or cout_estime_eur >= 0) and '
                     '(cout_reel_eur is null or cout_reel_eur >= 0) and '
                     '(duree_estimee_s is null or duree_estimee_s >= 0) and tentatives >= 0)',
                     t, t || '_couts_check');
    end if;
    if not exists (select 1 from pg_constraint where conname = t || '_cle_idempotence_check') then
      execute format('alter table public.%I add constraint %I check (cle_idempotence is null or '
                     'char_length(cle_idempotence) between 8 and 200)', t, t || '_cle_idempotence_check');
    end if;
    execute format('create index if not exists %I on public.%I (version_id) where version_id is not null',
                   t || '_version_id_idx', t);
  end loop;
end $$;

-- ── 2. Idempotence : une clé = un seul travail vivant par utilisateur ───────
create unique index if not exists studio_jobs_idempotence_uidx
  on public.studio_jobs (user_id, cle_idempotence)
  where cle_idempotence is not null and statut not in ('echec', 'annule');
create unique index if not exists agent_missions_idempotence_uidx
  on public.agent_missions (user_id, cle_idempotence)
  where cle_idempotence is not null and statut not in ('echec', 'annulee');

-- ── 3. Protection des nouvelles colonnes de studio_jobs (le client y écrit) ─
-- S'exécute APRÈS studio_jobs_a_proteger et studio_jobs_b_plafond (ordre alphabétique).
create or replace function public._studio_jobs_core_proteger()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.cout_reel_jetons := null;
    new.cout_reel_eur    := null;
    new.bail_jusqu_a     := null;
    new.tentatives       := 0;
    new.reservation_id   := null;
    return new;
  end if;
  new.projet_id          := old.projet_id;
  new.version_id         := old.version_id;
  new.cle_idempotence    := old.cle_idempotence;
  new.cout_estime_jetons := old.cout_estime_jetons;
  new.cout_reel_jetons   := old.cout_reel_jetons;
  new.cout_estime_eur    := old.cout_estime_eur;
  new.cout_reel_eur      := old.cout_reel_eur;
  new.duree_estimee_s    := old.duree_estimee_s;
  new.bail_jusqu_a       := old.bail_jusqu_a;
  new.tentatives         := old.tentatives;
  new.reservation_id     := old.reservation_id;
  return new;
end;
$$;

drop trigger if exists studio_jobs_c_core_proteger on public.studio_jobs;
create trigger studio_jobs_c_core_proteger
  before insert or update on public.studio_jobs
  for each row execute function public._studio_jobs_core_proteger();

-- ── 4. Historique des états ─────────────────────────────────────────────────
create table if not exists public.job_evenements (
  id          bigint generated always as identity primary key,
  job_type    text not null check (job_type in ('studio', 'mission')),
  job_id      uuid not null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  projet_id   uuid references public.projects(id) on delete set null,
  de          text,
  vers        text not null,
  message     text check (message is null or char_length(message) <= 2000),
  cree_le     timestamptz not null default now()
);
create index if not exists job_evenements_job_idx on public.job_evenements (job_type, job_id, id);
create index if not exists job_evenements_user_idx on public.job_evenements (user_id, cree_le desc);
create index if not exists job_evenements_projet_idx on public.job_evenements (projet_id) where projet_id is not null;

create or replace function public._job_evenements_noter()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_type    text := case tg_table_name when 'studio_jobs' then 'studio' else 'mission' end;
  v_message text;
begin
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
    return null;
  end if;
  v_message := left(coalesce(to_jsonb(new) ->> 'erreur', to_jsonb(new) ->> 'etape',
                             to_jsonb(new) ->> 'question_en_attente'), 2000);
  insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
  values (v_type, new.id, new.user_id, new.projet_id,
          case when tg_op = 'UPDATE' then old.statut end, new.statut, v_message);
  return null;
end;
$$;
revoke all on function public._job_evenements_noter() from public, anon, authenticated;

drop trigger if exists studio_jobs_d_evenements on public.studio_jobs;
create trigger studio_jobs_d_evenements
  after insert or update of statut on public.studio_jobs
  for each row execute function public._job_evenements_noter();

drop trigger if exists agent_missions_d_evenements on public.agent_missions;
create trigger agent_missions_d_evenements
  after insert or update of statut on public.agent_missions
  for each row execute function public._job_evenements_noter();

create or replace function public._job_evenements_figer()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') and tg_op = 'DELETE' then
    return old;
  end if;
  raise exception 'L''historique d''un travail ne se modifie pas.' using errcode = '22023', hint = 'job_evenement_fige';
end;
$$;
drop trigger if exists job_evenements_figer on public.job_evenements;
create trigger job_evenements_figer
  before update or delete on public.job_evenements
  for each row execute function public._job_evenements_figer();

alter table public.job_evenements enable row level security;
revoke all on public.job_evenements from anon, authenticated;
grant select on public.job_evenements to authenticated;
grant all on public.job_evenements to service_role;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'job_evenements'
                   and policyname = 'job_evenements_select_proprietaire') then
    create policy job_evenements_select_proprietaire on public.job_evenements
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- ── 5. Vue unifiée ──────────────────────────────────────────────────────────
-- Statut normalisé : en_attente | en_cours | attente_utilisateur | termine | echec | annule.
-- Règle du § 23 : « termine » seulement si un résultat existe (studio : resultat ; mission : rapport).
-- Sinon le travail est présenté en « echec » (statut_brut garde la valeur réelle).
create or replace view public.v_jobs
with (security_invoker = true) as
select
  'studio'::text                                   as job_type,
  j.id, j.user_id, j.projet_id, j.version_id,
  'worker-rendu'::text                             as executant,
  j.type                                           as sous_type,
  j.statut                                         as statut_brut,
  case
    when j.statut = 'termine' and j.resultat is null then 'echec'
    else j.statut
  end                                              as statut,
  j.progression,
  j.etape,
  j.erreur,
  (j.resultat is not null)                         as resultat_present,
  j.cle_idempotence,
  j.cout_estime_jetons, j.cout_reel_jetons, j.cout_estime_eur, j.cout_reel_eur,
  j.duree_estimee_s,
  case when j.demarre_le is not null and j.termine_le is not null
       then extract(epoch from (j.termine_le - j.demarre_le))::integer end as duree_reelle_s,
  j.tentatives, j.bail_jusqu_a, j.reservation_id,
  j.cree_le, j.maj_le, j.demarre_le, j.termine_le
from public.studio_jobs j
union all
select
  'mission'::text,
  m.id, m.user_id, m.projet_id, m.version_id,
  'mission-llm'::text,
  m.type,
  m.statut,
  case m.statut
    when 'devis'               then 'attente_utilisateur'
    when 'en_attente'          then 'en_attente'
    when 'en_cours'            then 'en_cours'
    when 'attente_utilisateur' then 'attente_utilisateur'
    when 'terminee'            then case when m.rapport is null then 'echec' else 'termine' end
    when 'budget_atteint'      then case when m.rapport is null then 'echec' else 'termine' end
    when 'echec'               then 'echec'
    when 'annulee'             then 'annule'
    else 'echec'
  end,
  least(100, greatest(0, (100 * m.etapes_faites / greatest(m.etapes_max, 1))))::integer,
  m.question_en_attente,
  m.erreur,
  (m.rapport is not null),
  m.cle_idempotence,
  m.cout_estime_jetons, coalesce(m.cout_reel_jetons, nullif(m.jetons_consommes, 0)),
  m.cout_estime_eur, m.cout_reel_eur,
  m.duree_estimee_s,
  case when m.demarre_le is not null and m.termine_le is not null
       then extract(epoch from (m.termine_le - m.demarre_le))::integer end,
  m.tentatives, m.bail_jusqu_a, m.reservation_id,
  m.cree_le, m.maj_le, m.demarre_le, m.termine_le
from public.agent_missions m;

revoke all on public.v_jobs from anon;
grant select on public.v_jobs to authenticated, service_role;

comment on view public.v_jobs is
  'Job Manager (M6) : studio_jobs + agent_missions, statut normalisé ; « termine » exige un résultat. RLS des tables (security_invoker).';
