-- =============================================================================
-- T1.5 — SERVICE MOTEUR : file `moteur_jobs`, compte exécutant restreint, droits bornés au bail.
-- -----------------------------------------------------------------------------
-- ÉCRITE, NON APPLIQUÉE. À copier dans le site (supabase/migrations/) puis appliquer d'abord sur la préproduction.
-- Retour arrière : 20261201130000_moteur_t15_file_rollback.sql. Rejouable (if not exists / create or replace).
-- Prérequis appliqués (vérifiés en lecture le 01/12/2026) : M1 (projects), M3 (projet_versions, bucket projet-core),
-- M6 (job_evenements, v_jobs), bim10 (bucket bim-livrables).
--
-- Choix de la file : table DÉDIÉE `moteur_jobs`, aux colonnes M6 (projet, version source, idempotence, coûts
-- estimé/réel, durée, bail, tentatives, réservation), et NON :
--   - `copilot_action_runs` : journal des actions du chat (action_kind, outcome, decided_by), sans bail ni statut de
--     travail ni reprise : ce n'est pas une file ;
--   - `studio_jobs` : file du worker de RENDU (PC Unreal, clé service_role, RPC réservées au service_role), plafond de
--     2 rendus actifs par utilisateur (trigger b_plafond), type limité à film|visite360|image, et `v_jobs` y nomme
--     l'exécutant « worker-rendu ». Mélanger les calculs (secondes) aux rendus (heures) bloquerait le chat derrière un
--     film et donnerait au worker de rendu les travaux du moteur. ARCHITECTURE_CIBLE § 7 laisse ce choix à T1.5.
--
-- Sécurité (le service n'a PAS la clé service_role) :
--   - le service se connecte avec un COMPTE EXÉCUTANT dédié (utilisateur Supabase ordinaire, clé publique), inscrit
--     dans `moteur_executants` par l'administrateur ; un compte par machine (PC d'Albé, hôte cloud) ;
--   - un exécutant ne tient qu'UN bail à la fois ; tant qu'il le tient, et seulement pour le projet de ce travail, il
--     peut lire `projects` / `projet_versions` (politiques « moteur »), lire et déposer dans `projet-core` et
--     `bim-livrables` sous <propriétaire>/<projet>/…, et insérer UNE version par `moteur_job_inserer_version`
--     (origine « moteur », parent = version source, cree_par = propriétaire) ;
--   - le bail expire (120 s sans signal de vie) : droits retirés d'eux-mêmes, travail repris (au plus 3 tentatives) ;
--   - l'utilisateur crée et annule ses travaux par RPC (JWT de l'utilisateur), lit les siens (RLS).
-- =============================================================================

-- ── 1. Comptes exécutants ───────────────────────────────────────────────────
create table if not exists public.moteur_executants (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  libelle   text not null check (char_length(libelle) between 1 and 80),
  actif     boolean not null default true,
  cree_le   timestamptz not null default now()
);
alter table public.moteur_executants enable row level security;
revoke all on public.moteur_executants from anon, authenticated;
grant all on public.moteur_executants to service_role;

create or replace function public.moteur_est_executant()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.moteur_executants e where e.user_id = auth.uid() and e.actif);
$$;
revoke all on function public.moteur_est_executant() from public, anon;
grant execute on function public.moteur_est_executant() to authenticated;

-- ── 2. File ─────────────────────────────────────────────────────────────────
create table if not exists public.moteur_jobs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  projet_id           uuid not null references public.projects(id) on delete cascade,
  version_id          uuid not null,
  conversation_id     uuid,
  operation           text not null check (operation ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  params              jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object' and octet_length(params::text) < 65536),
  livrables           jsonb not null default '{}'::jsonb check (jsonb_typeof(livrables) = 'object' and octet_length(livrables::text) < 65536),
  statut              text not null default 'en_attente' check (statut in ('en_attente', 'en_cours', 'termine', 'echec', 'annule')),
  progression         integer not null default 0 check (progression between 0 and 100),
  etape               text check (etape is null or char_length(etape) <= 200),
  erreur              text check (erreur is null or char_length(erreur) <= 2000),
  resultat            jsonb,
  version_produite_id uuid,
  executant           uuid references auth.users(id) on delete set null,
  worker_id           text check (worker_id is null or worker_id ~ '^[A-Za-z0-9_.-]{1,60}$'),
  -- Colonnes communes M6
  cle_idempotence     text not null check (char_length(cle_idempotence) between 8 and 200),
  cout_estime_jetons  integer check (cout_estime_jetons is null or cout_estime_jetons >= 0),
  cout_reel_jetons    integer check (cout_reel_jetons is null or cout_reel_jetons >= 0),
  cout_estime_eur     numeric(12, 4) check (cout_estime_eur is null or cout_estime_eur >= 0),
  cout_reel_eur       numeric(12, 4) check (cout_reel_eur is null or cout_reel_eur >= 0),
  duree_estimee_s     integer check (duree_estimee_s is null or duree_estimee_s >= 0),
  bail_jusqu_a        timestamptz,
  tentatives          integer not null default 0 check (tentatives >= 0),
  reservation_id      uuid,
  cree_le             timestamptz not null default now(),
  maj_le              timestamptz not null default now(),
  demarre_le          timestamptz,
  termine_le          timestamptz,
  constraint moteur_jobs_version_fk foreign key (version_id, projet_id) references public.projet_versions (id, projet_id),
  constraint moteur_jobs_version_produite_fk foreign key (version_produite_id, projet_id) references public.projet_versions (id, projet_id),
  constraint moteur_jobs_termine_resultat check (statut <> 'termine' or resultat is not null)
);
create unique index if not exists moteur_jobs_idempotence_uidx on public.moteur_jobs (user_id, cle_idempotence)
  where statut not in ('echec', 'annule');
create index if not exists moteur_jobs_file_idx on public.moteur_jobs (cree_le) where statut in ('en_attente', 'en_cours');
create index if not exists moteur_jobs_user_idx on public.moteur_jobs (user_id, cree_le desc);
create index if not exists moteur_jobs_projet_idx on public.moteur_jobs (projet_id);
create index if not exists moteur_jobs_bail_idx on public.moteur_jobs (executant) where statut = 'en_cours';

alter table public.moteur_jobs enable row level security;
revoke all on public.moteur_jobs from anon, authenticated;
grant select on public.moteur_jobs to authenticated;
grant all on public.moteur_jobs to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'moteur_jobs' and policyname = 'moteur_jobs_select_proprietaire') then
    create policy moteur_jobs_select_proprietaire on public.moteur_jobs for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- ── 3. Historique commun (M6) : troisième exécutant « moteur » ──────────────
alter table public.job_evenements drop constraint if exists job_evenements_job_type_check;
alter table public.job_evenements add constraint job_evenements_job_type_check check (job_type in ('studio', 'mission', 'moteur'));

create or replace function public._job_evenements_noter()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_type    text := case tg_table_name when 'studio_jobs' then 'studio' when 'moteur_jobs' then 'moteur' else 'mission' end;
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
drop trigger if exists moteur_jobs_d_evenements on public.moteur_jobs;
create trigger moteur_jobs_d_evenements after insert or update of statut on public.moteur_jobs
  for each row execute function public._job_evenements_noter();

-- ── 4. Bail : le seul fondement des droits de l'exécutant ───────────────────
create or replace function public.moteur_bail_projet(p_projet uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.moteur_est_executant() and exists (
    select 1 from public.moteur_jobs j
     where j.projet_id = p_projet and j.statut = 'en_cours' and j.executant = auth.uid() and j.bail_jusqu_a > now());
$$;
revoke all on function public.moteur_bail_projet(uuid) from public, anon;
grant execute on function public.moteur_bail_projet(uuid) to authenticated;

-- Chemin de stockage <propriétaire>/<projet>/… d'un projet dont l'exécutant tient le bail.
create or replace function public.moteur_bail_chemin(p_nom text)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_parts text[] := string_to_array(p_nom, '/');
  v_projet uuid;
begin
  if array_length(v_parts, 1) < 3 or position('..' in p_nom) > 0 then return false; end if;
  begin v_projet := v_parts[2]::uuid; exception when others then return false; end;
  return public.moteur_bail_projet(v_projet)
     and exists (select 1 from public.projects p where p.id = v_projet and p.user_id::text = v_parts[1]);
end;
$$;
revoke all on function public.moteur_bail_chemin(text) from public, anon;
grant execute on function public.moteur_bail_chemin(text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projects' and policyname = 'projects_select_moteur_bail') then
    create policy projects_select_moteur_bail on public.projects for select to authenticated using (public.moteur_bail_projet(id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projet_versions' and policyname = 'projet_versions_select_moteur_bail') then
    create policy projet_versions_select_moteur_bail on public.projet_versions for select to authenticated using (public.moteur_bail_projet(projet_id));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'moteur_lecture_bail') then
    create policy moteur_lecture_bail on storage.objects for select to authenticated
      using (bucket_id in ('projet-core', 'bim-livrables') and public.moteur_bail_chemin(name));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'moteur_depot_bail') then
    create policy moteur_depot_bail on storage.objects for insert to authenticated
      with check (public.moteur_bail_chemin(name) and (
        (bucket_id = 'projet-core' and array_length(storage.foldername(name), 1) = 3
          and (((storage.foldername(name))[3] = 'graphes' and storage.filename(name) ~ '^v[1-9][0-9]{0,5}-[a-f0-9]{8}\.json$')
            or ((storage.foldername(name))[3] = 'modeles' and storage.filename(name) ~ '^moteur-r[1-9][0-9]{0,5}-[a-f0-9]{12}\.json$')))
        or (bucket_id = 'bim-livrables' and array_length(storage.foldername(name), 1) = 4 and (storage.foldername(name))[3] = 'moteur'
          and storage.filename(name) ~* '^[a-z0-9][a-z0-9._-]{0,120}\.(ifc|xlsx|pdf|dxf|svg)$')));
  end if;
end $$;

-- ── 5. RPC de l'UTILISATEUR (JWT de l'utilisateur, appelées par le chat) ────
create or replace function public.moteur_job_demander(p_projet uuid, p_version uuid, p_operation text, p_params jsonb,
  p_livrables jsonb, p_cle text, p_conversation uuid default null, p_cout_estime_jetons integer default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_job public.moteur_jobs;
begin
  if v_uid is null then raise exception 'Authentification requise.' using errcode = '42501'; end if;
  if not exists (select 1 from public.projects p where p.id = p_projet and p.user_id = v_uid)
     or not exists (select 1 from public.projet_versions v where v.id = p_version and v.projet_id = p_projet) then
    raise exception 'Projet ou version introuvable.' using errcode = '42501';
  end if;
  select * into v_job from public.moteur_jobs where user_id = v_uid and cle_idempotence = p_cle and statut not in ('echec', 'annule');
  if found then return jsonb_build_object('deja', true, 'job', to_jsonb(v_job)); end if;
  if (select count(*) from public.moteur_jobs where user_id = v_uid and statut in ('en_attente', 'en_cours')) >= 5 then
    raise exception 'Trop de calculs en attente : patientez.' using errcode = '22023', hint = 'moteur_plafond';
  end if;
  insert into public.moteur_jobs (user_id, projet_id, version_id, conversation_id, operation, params, livrables, cle_idempotence, cout_estime_jetons)
  values (v_uid, p_projet, p_version, p_conversation, p_operation, coalesce(p_params, '{}'::jsonb), coalesce(p_livrables, '{}'::jsonb), p_cle, p_cout_estime_jetons)
  returning * into v_job;
  return jsonb_build_object('deja', false, 'job', to_jsonb(v_job));
exception when unique_violation then
  select * into v_job from public.moteur_jobs where user_id = v_uid and cle_idempotence = p_cle and statut not in ('echec', 'annule');
  return jsonb_build_object('deja', true, 'job', to_jsonb(v_job));
end;
$$;

create or replace function public.moteur_job_annuler(p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.moteur_jobs set statut = 'annule', bail_jusqu_a = null, maj_le = now(), termine_le = now(), erreur = 'Annulé par l''utilisateur.'
   where id = p_id and user_id = auth.uid() and statut in ('en_attente', 'en_cours');
  return found;
end;
$$;
revoke all on function public.moteur_job_demander(uuid, uuid, text, jsonb, jsonb, text, uuid, integer) from public, anon;
revoke all on function public.moteur_job_annuler(uuid) from public, anon;
grant execute on function public.moteur_job_demander(uuid, uuid, text, jsonb, jsonb, text, uuid, integer) to authenticated;
grant execute on function public.moteur_job_annuler(uuid) to authenticated;

-- ── 6. RPC de l'EXÉCUTANT (compte dédié ; chaque fonction exige moteur_est_executant() et le bail) ──
create or replace function public.moteur_executant_moi()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('executant', public.moteur_est_executant(), 'uid', auth.uid());
$$;

create or replace function public.moteur_job_prendre(p_worker text)
returns setof public.moteur_jobs language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v public.moteur_jobs;
begin
  if not public.moteur_est_executant() then raise exception 'Compte non exécutant.' using errcode = '42501'; end if;
  -- Un bail à la fois par compte exécutant : ses droits ne couvrent jamais deux projets en même temps.
  if exists (select 1 from public.moteur_jobs where executant = v_uid and statut = 'en_cours' and bail_jusqu_a > now()) then return; end if;
  loop
    select * into v from public.moteur_jobs
     where statut = 'en_attente' or (statut = 'en_cours' and bail_jusqu_a < now())
     order by cree_le limit 1 for update skip locked;
    if not found then return; end if;
    if v.tentatives >= 3 then
      update public.moteur_jobs set statut = 'echec', bail_jusqu_a = null, maj_le = now(), termine_le = now(),
             erreur = 'Abandonné après 3 tentatives (le moteur s''est arrêté pendant le travail).' where id = v.id;
      continue;
    end if;
    if v.statut = 'en_cours' then
      insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
      values ('moteur', v.id, v.user_id, v.projet_id, 'en_cours', 'en_cours', left('repris par ' || p_worker || ' (bail expiré, tentative ' || (v.tentatives + 1) || ')', 2000));
    end if;
    update public.moteur_jobs set statut = 'en_cours', executant = v_uid, worker_id = p_worker, bail_jusqu_a = now() + interval '120 seconds',
           tentatives = tentatives + 1, demarre_le = coalesce(demarre_le, now()), maj_le = now(), etape = 'pris par ' || p_worker
     where id = v.id returning * into v;
    return next v;
    return;
  end loop;
end;
$$;

create or replace function public.moteur_job_avancer(p_id uuid, p_worker text, p_progression integer, p_etape text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.moteur_jobs;
begin
  select * into v from public.moteur_jobs where id = p_id for update;
  if not found then return 'perdu'; end if;
  if v.statut = 'annule' then return 'annule'; end if;
  if v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker or v.bail_jusqu_a < now() then return 'perdu'; end if;
  if p_etape is distinct from v.etape then
    insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
    values ('moteur', v.id, v.user_id, v.projet_id, 'en_cours', 'en_cours', left(p_etape || ' (' || greatest(0, least(99, p_progression)) || ' %)', 2000));
  end if;
  update public.moteur_jobs set progression = greatest(0, least(99, p_progression)), etape = left(p_etape, 200),
         bail_jusqu_a = now() + interval '120 seconds', maj_le = now() where id = p_id;
  return 'continuer';
end;
$$;

create or replace function public.moteur_job_inserer_version(p_id uuid, p_worker text, p_ligne jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.moteur_jobs;
  r public.projet_versions;
  v_prefixe text;
begin
  select * into v from public.moteur_jobs where id = p_id;
  if not found or v.statut <> 'en_cours' or v.executant is distinct from auth.uid() or v.worker_id is distinct from p_worker
     or v.bail_jusqu_a < now() or not public.moteur_est_executant() then
    raise exception 'Projet introuvable.' using errcode = '42501';
  end if;
  if (p_ligne ->> 'projet_id')::uuid is distinct from v.projet_id or (p_ligne ->> 'parent_id')::uuid is distinct from v.version_id then
    raise exception 'Version refusée : projet ou parent différent du travail.' using errcode = '42501';
  end if;
  v_prefixe := v.user_id::text || '/' || v.projet_id::text || '/';
  if (p_ligne ->> 'modele_ref') is not null and left(p_ligne ->> 'modele_ref', length(v_prefixe) + 8) <> v_prefixe || 'modeles/' then
    raise exception 'modele_ref hors du projet.' using errcode = '22023';
  end if;
  if (p_ligne ->> 'graphe_ref') is not null and left(p_ligne ->> 'graphe_ref', length(v_prefixe) + 8) <> v_prefixe || 'graphes/' then
    raise exception 'graphe_ref hors du projet.' using errcode = '22023';
  end if;
  -- Le trigger M3 (_projet_versions_proteger) s'applique : numérotation, verrou de branche (40001), révision, identité.
  insert into public.projet_versions (projet_id, parent_id, revision, branche, libelle, origine, schema_version, graphe, graphe_ref,
                                      modele_ref, empreinte, empreinte_contenu, note, cree_par)
  values (v.projet_id, v.version_id, (p_ligne ->> 'revision')::integer, coalesce(p_ligne ->> 'branche', 'principale'), p_ligne ->> 'libelle',
          'moteur', p_ligne ->> 'schema_version', case when jsonb_typeof(p_ligne -> 'graphe') = 'object' then p_ligne -> 'graphe' end,
          p_ligne ->> 'graphe_ref', p_ligne ->> 'modele_ref', p_ligne ->> 'empreinte', p_ligne ->> 'empreinte_contenu', p_ligne ->> 'note', v.user_id)
  returning * into r;
  return to_jsonb(r) - 'graphe';
end;
$$;

create or replace function public.moteur_job_terminer(p_id uuid, p_worker text, p_resultat jsonb, p_version_produite uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_resultat is null then raise exception '« termine » exige un résultat.' using errcode = '22023'; end if;
  update public.moteur_jobs set statut = 'termine', resultat = p_resultat, version_produite_id = p_version_produite, progression = 100,
         etape = null, bail_jusqu_a = null, maj_le = now(), termine_le = now()
   where id = p_id and statut = 'en_cours' and executant = auth.uid() and worker_id = p_worker and public.moteur_est_executant();
  return found;
end;
$$;

create or replace function public.moteur_job_echouer(p_id uuid, p_worker text, p_erreur text, p_definitif boolean, p_resultat jsonb default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.moteur_jobs set
         statut = case when p_definitif or tentatives >= 3 then 'echec' else 'en_attente' end,
         erreur = left(p_erreur, 2000), resultat = coalesce(p_resultat, resultat), executant = null, worker_id = null,
         bail_jusqu_a = null, maj_le = now(), termine_le = case when p_definitif or tentatives >= 3 then now() end
   where id = p_id and statut = 'en_cours' and executant = auth.uid() and worker_id = p_worker and public.moteur_est_executant();
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['moteur_executant_moi()', 'moteur_job_prendre(text)', 'moteur_job_avancer(uuid, text, integer, text)',
    'moteur_job_inserer_version(uuid, text, jsonb)', 'moteur_job_terminer(uuid, text, jsonb, uuid)', 'moteur_job_echouer(uuid, text, text, boolean, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ── 7. Vue unifiée (M6) + troisième branche « moteur-calcul » ──────────────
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
from public.agent_missions m
union all
select 'moteur'::text, k.id, k.user_id, k.projet_id, k.version_id, 'moteur-calcul'::text, k.operation, k.statut,
  case when k.statut = 'termine' and k.resultat is null then 'echec' else k.statut end,
  k.progression, k.etape, k.erreur, (k.resultat is not null), k.cle_idempotence,
  k.cout_estime_jetons, k.cout_reel_jetons, k.cout_estime_eur, k.cout_reel_eur, k.duree_estimee_s,
  case when k.demarre_le is not null and k.termine_le is not null then extract(epoch from (k.termine_le - k.demarre_le))::integer end,
  k.tentatives, k.bail_jusqu_a, k.reservation_id, k.cree_le, k.maj_le, k.demarre_le, k.termine_le
from public.moteur_jobs k;
revoke all on public.v_jobs from anon;
grant select on public.v_jobs to authenticated, service_role;
comment on view public.v_jobs is 'Job Manager (M6 + T1.5) : studio_jobs + agent_missions + moteur_jobs, statut normalisé ; « termine » exige un résultat.';
comment on table public.moteur_jobs is 'T1.5 : file du service moteur (calculs du Studio hors navigateur). Écriture par RPC seulement.';
