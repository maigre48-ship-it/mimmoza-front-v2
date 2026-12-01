-- =============================================================================
-- M3 — Versions, variantes et jalons du Project Core (T1.1, équipe A)
-- -----------------------------------------------------------------------------
-- Voir ARCHITECTURE_CIBLE.md § 3.1 et § 3.4, audit/CANDIDATS-PROJECT-CORE.md (M3).
--
-- `projet_versions` : INSERTION SEULE (modèle : agent_conception_versions). Chaque ligne est un état
-- complet : le document ProjectGraph (`graphe`, jsonb) — ou, au-delà de 1 Mio, sa référence dans le
-- stockage (`graphe_ref`) — et la référence vers la géométrie détaillée (`modele_ref`, même bucket).
--   • Version   = une ligne, numérotée `n` (1, 2, 3… par projet, toutes branches confondues : c'est le
--     numéro que voit l'utilisateur, « version 4 »).
--   • `revision` = profondeur dans la lignée, égale à `revision.number` du document : le ProjectGraph exige
--     previousNumber = number − 1 (règles R6 et R11 du Studio). Une variante partie de la version 1 alors
--     que le projet en compte déjà 2 a donc n = 3 mais revision = 2 (previousNumber = 1).
--   • Variante  = une ligne dont la `branche` n'est pas « principale » ; `parent_id` dit d'où elle part.
--   • Restaurer = insérer une NOUVELLE ligne qui recopie une ancienne (`restaure_depuis_id`) : rien n'est
--     jamais écrasé.
--   • Verrou optimiste : une proposition doit partir de la TÊTE de sa branche. Deux propositions
--     concurrentes sur le même parent : la seconde est refusée (SQLSTATE 40001, indice
--     `projet_version_conflit`).
-- `projet_jalons` : étiquettes posées sur une version (« présentée à la banque le … », validation),
-- insertion seule elles aussi.
--
-- Le contenu complet du ProjectGraph (schéma + invariants) est validé par l'Edge Function
-- projet-core-v1. La base contrôle ici ce qu'elle peut contrôler seule, pour qu'une écriture directe
-- par l'API REST ne puisse pas contourner l'identité : format, schemaVersion (majeure 1, ou 2 préparée),
-- project.id = projet_id, revision.number = revision (= revision du parent + 1),
-- revision.previousNumber = revision du parent.
--
-- La vue de compatibilité « agent_conception_versions » prévue par la feuille de route n'est PAS créée :
-- agent_conception_versions est aujourd'hui une TABLE (0 ligne, triggers, RLS) ; la remplacer par une vue
-- imposerait de la supprimer, ce que ce lot s'interdit. Elle sera branchée par la reprise T1.10.
--
-- Rejouable : CREATE … IF NOT EXISTS, CREATE OR REPLACE, politiques et contraintes testées avant ajout.
-- =============================================================================

-- ── 1. Table des versions ───────────────────────────────────────────────────
create table if not exists public.projet_versions (
  id                  uuid primary key default gen_random_uuid(),
  projet_id           uuid not null references public.projects(id) on delete cascade,
  user_id             uuid not null references auth.users(id) on delete cascade,
  n                   integer not null check (n >= 1),
  revision            integer not null check (revision >= 1),
  parent_id           uuid,
  branche             text not null default 'principale',
  libelle             text,
  origine             text not null default 'utilisateur',
  schema_version      text not null,
  graphe              jsonb,
  graphe_ref          text,
  modele_ref          text,
  empreinte           text not null,
  empreinte_contenu   text,
  taille_octets       integer,
  restaure_depuis_id  uuid,
  note                text,
  cree_par            uuid references auth.users(id) on delete set null,
  cree_le             timestamptz not null default now(),
  constraint projet_versions_n_unique unique (projet_id, n),
  constraint projet_versions_id_projet_unique unique (id, projet_id),
  constraint projet_versions_parent_fk foreign key (parent_id, projet_id)
    references public.projet_versions (id, projet_id),
  constraint projet_versions_restaure_fk foreign key (restaure_depuis_id, projet_id)
    references public.projet_versions (id, projet_id),
  constraint projet_versions_branche_check check (branche ~ '^[a-z0-9][a-z0-9_-]{0,62}$'),
  constraint projet_versions_libelle_check check (libelle is null or char_length(libelle) between 1 and 200),
  constraint projet_versions_note_check check (note is null or char_length(note) <= 2000),
  constraint projet_versions_origine_check check (origine in
    ('chat', 'mission', 'studio', 'moteur', 'utilisateur', 'restauration', 'import')),
  constraint projet_versions_schema_version_check check (schema_version ~ '^[12](\.(0|[1-9][0-9]*))?$'),
  constraint projet_versions_contenu_present check (graphe is not null or graphe_ref is not null),
  constraint projet_versions_graphe_check check (graphe is null
    or (jsonb_typeof(graphe) = 'object' and octet_length(graphe::text) < 1048576)),
  constraint projet_versions_empreinte_check check (empreinte ~ '^[0-9a-f]{64}$'),
  constraint projet_versions_empreinte_contenu_check check (empreinte_contenu is null or empreinte_contenu ~ '^[0-9a-f]{64}$'),
  constraint projet_versions_graphe_ref_check check (graphe_ref is null or (
    char_length(graphe_ref) <= 500
    and starts_with(graphe_ref, user_id::text || '/' || projet_id::text || '/graphes/')
    and position('..' in graphe_ref) = 0)),
  constraint projet_versions_modele_ref_check check (modele_ref is null or (
    char_length(modele_ref) <= 500
    and starts_with(modele_ref, user_id::text || '/' || projet_id::text || '/modeles/')
    and position('..' in modele_ref) = 0))
);

create index if not exists projet_versions_projet_idx on public.projet_versions (projet_id, n desc);
create index if not exists projet_versions_branche_idx on public.projet_versions (projet_id, branche, n desc);
create index if not exists projet_versions_user_idx on public.projet_versions (user_id);
create index if not exists projet_versions_parent_idx on public.projet_versions (parent_id) where parent_id is not null;
create index if not exists projet_versions_restaure_idx on public.projet_versions (restaure_depuis_id) where restaure_depuis_id is not null;

-- ── 2. Version courante du projet : clé étrangère composite (même projet) ────
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'projects_version_courante_fk') then
    alter table public.projects add constraint projects_version_courante_fk
      foreign key (version_courante_id, id) references public.projet_versions (id, projet_id)
      deferrable initially immediate;
  end if;
end $$;

-- ── 3. Trigger de protection (avant insertion / mise à jour / suppression) ──
create or replace function public._projet_versions_proteger()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_serveur     boolean := current_user in ('service_role', 'postgres', 'supabase_admin');
  v_proprio     uuid;
  v_statut      text;
  v_n           integer;
  v_tete        uuid;
  v_parent_rev  integer;
  v_nb          integer;
  v_prev        text;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Une version enregistrée ne se modifie pas.'
      using errcode = '22023', hint = 'projet_version_figee';
  end if;
  if tg_op = 'DELETE' then
    if v_serveur then return old; end if;
    raise exception 'Une version enregistrée ne se supprime pas.'
      using errcode = '22023', hint = 'projet_version_figee';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('projet:' || new.projet_id::text, 0));

  select p.user_id, p.statut into v_proprio, v_statut from public.projects p where p.id = new.projet_id;
  if v_proprio is null or (not v_serveur and v_proprio is distinct from auth.uid()) then
    raise exception 'Projet introuvable.' using errcode = '42501';
  end if;
  if v_statut = 'archive' then
    raise exception 'Ce projet est archivé : aucune nouvelle version.'
      using errcode = '22023', hint = 'projet_archive';
  end if;

  new.user_id := v_proprio;
  new.cree_le := now();
  if not v_serveur then
    new.cree_par := auth.uid();
  end if;

  -- Numérotation : n = max + 1 (toutes branches). Un n fourni doit être celui attendu.
  select coalesce(max(v.n), 0) + 1, count(*) into v_n, v_nb
    from public.projet_versions v where v.projet_id = new.projet_id;
  if new.n is null then
    new.n := v_n;
  elsif new.n <> v_n then
    raise exception 'Numéro de version attendu : % (reçu : %).', v_n, new.n
      using errcode = '40001', hint = 'projet_version_conflit';
  end if;

  -- Filiation et verrou optimiste.
  if v_nb = 0 then
    if new.parent_id is not null or new.branche <> 'principale' then
      raise exception 'La première version d''un projet est sur la branche principale, sans parent.'
        using errcode = '22023', hint = 'projet_version_premiere';
    end if;
  else
    if new.parent_id is null then
      raise exception 'Une version suivante doit désigner sa version parente.'
        using errcode = '22023', hint = 'projet_version_parent_requis';
    end if;
    select v.id into v_tete from public.projet_versions v
      where v.projet_id = new.projet_id and v.branche = new.branche
      order by v.n desc limit 1;
    if v_tete is not null and v_tete <> new.parent_id then
      raise exception 'La branche « % » a avancé depuis la version lue : relisez-la avant de proposer.', new.branche
        using errcode = '40001', hint = 'projet_version_conflit';
    end if;
    select v.revision into v_parent_rev from public.projet_versions v
      where v.id = new.parent_id and v.projet_id = new.projet_id;
    if v_parent_rev is null then
      raise exception 'Version parente introuvable dans ce projet.' using errcode = '22023';
    end if;
  end if;

  -- Profondeur de lignée : revision du parent + 1 (1 pour la première version).
  if new.revision is null then
    new.revision := coalesce(v_parent_rev, 0) + 1;
  elsif new.revision <> coalesce(v_parent_rev, 0) + 1 then
    raise exception 'Révision attendue : % (reçue : %).', coalesce(v_parent_rev, 0) + 1, new.revision
      using errcode = '22023', hint = 'projet_graphe_revision';
  end if;

  -- Contrôles d'identité du document (quand il est en base).
  if new.graphe is not null then
    if new.graphe ->> 'format' is distinct from 'mimmozia.project-graph' then
      raise exception 'Document ProjectGraph attendu (format).' using errcode = '22023', hint = 'projet_graphe_format';
    end if;
    if new.graphe ->> 'schemaVersion' is distinct from new.schema_version then
      raise exception 'schema_version différente de la schemaVersion du document.' using errcode = '22023', hint = 'projet_graphe_version';
    end if;
    if new.graphe -> 'project' ->> 'id' is distinct from new.projet_id::text then
      raise exception 'Le document appartient à un autre projet.' using errcode = '22023', hint = 'projet_graphe_identite';
    end if;
    if (new.graphe -> 'revision' ->> 'number') is distinct from new.revision::text then
      raise exception 'revision.number (%) différent de la révision attendue (%).',
        new.graphe -> 'revision' ->> 'number', new.revision using errcode = '22023', hint = 'projet_graphe_revision';
    end if;
    v_prev := new.graphe -> 'revision' ->> 'previousNumber';
    if v_prev is distinct from v_parent_rev::text then
      raise exception 'revision.previousNumber (%) différent de la révision du parent (%).', v_prev, v_parent_rev
        using errcode = '22023', hint = 'projet_graphe_revision';
    end if;
    new.taille_octets := octet_length(new.graphe::text);
  end if;
  return new;
end;
$$;

drop trigger if exists projet_versions_a_proteger on public.projet_versions;
create trigger projet_versions_a_proteger
  before insert or update or delete on public.projet_versions
  for each row execute function public._projet_versions_proteger();

-- Après insertion : la tête de la branche principale devient la version courante du projet.
create or replace function public._projet_versions_apres()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.branche = 'principale' then
    update public.projects set version_courante_id = new.id where id = new.projet_id;
  else
    update public.projects set maj_le = now() where id = new.projet_id;
  end if;
  return null;
end;
$$;
revoke all on function public._projet_versions_apres() from public, anon, authenticated;

drop trigger if exists projet_versions_b_apres on public.projet_versions;
create trigger projet_versions_b_apres
  after insert on public.projet_versions
  for each row execute function public._projet_versions_apres();

-- ── 4. Jalons ───────────────────────────────────────────────────────────────
create table if not exists public.projet_jalons (
  id          uuid primary key default gen_random_uuid(),
  projet_id   uuid not null references public.projects(id) on delete cascade,
  version_id  uuid not null,
  user_id     uuid not null references auth.users(id) on delete cascade,
  type        text not null default 'jalon',
  libelle     text not null,
  note        text,
  cree_par    uuid references auth.users(id) on delete set null,
  cree_le     timestamptz not null default now(),
  constraint projet_jalons_version_fk foreign key (version_id, projet_id)
    references public.projet_versions (id, projet_id) on delete cascade,
  constraint projet_jalons_type_check check (type in ('jalon', 'validation', 'presentation', 'depot')),
  constraint projet_jalons_libelle_check check (char_length(libelle) between 1 and 200),
  constraint projet_jalons_note_check check (note is null or char_length(note) <= 2000)
);
create index if not exists projet_jalons_projet_idx on public.projet_jalons (projet_id, cree_le desc);
create index if not exists projet_jalons_version_idx on public.projet_jalons (version_id, projet_id);
create index if not exists projet_jalons_user_idx on public.projet_jalons (user_id);

create or replace function public._projet_jalons_proteger()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_serveur boolean := current_user in ('service_role', 'postgres', 'supabase_admin');
  v_proprio uuid;
begin
  if tg_op = 'UPDATE' then
    raise exception 'Un jalon enregistré ne se modifie pas.' using errcode = '22023', hint = 'projet_jalon_fige';
  end if;
  if tg_op = 'DELETE' then
    if v_serveur then return old; end if;
    raise exception 'Un jalon enregistré ne se supprime pas.' using errcode = '22023', hint = 'projet_jalon_fige';
  end if;
  select p.user_id into v_proprio from public.projects p where p.id = new.projet_id;
  if v_proprio is null or (not v_serveur and v_proprio is distinct from auth.uid()) then
    raise exception 'Projet introuvable.' using errcode = '42501';
  end if;
  new.user_id := v_proprio;
  new.cree_le := now();
  if not v_serveur then new.cree_par := auth.uid(); end if;
  return new;
end;
$$;

drop trigger if exists projet_jalons_a_proteger on public.projet_jalons;
create trigger projet_jalons_a_proteger
  before insert or update or delete on public.projet_jalons
  for each row execute function public._projet_jalons_proteger();

-- ── 5. RLS stricte par propriétaire ─────────────────────────────────────────
alter table public.projet_versions enable row level security;
alter table public.projet_jalons enable row level security;

revoke all on public.projet_versions from anon;
revoke all on public.projet_jalons from anon;
revoke update, delete, truncate on public.projet_versions from authenticated;
revoke update, delete, truncate on public.projet_jalons from authenticated;
grant select, insert on public.projet_versions to authenticated;
grant select, insert on public.projet_jalons to authenticated;
grant all on public.projet_versions to service_role;
grant all on public.projet_jalons to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projet_versions'
                   and policyname = 'projet_versions_select_proprietaire') then
    create policy projet_versions_select_proprietaire on public.projet_versions
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projet_versions'
                   and policyname = 'projet_versions_insert_proprietaire') then
    create policy projet_versions_insert_proprietaire on public.projet_versions
      for insert to authenticated
      with check (user_id = (select auth.uid())
                  and exists (select 1 from public.projects p
                               where p.id = projet_id and p.user_id = (select auth.uid())));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projet_jalons'
                   and policyname = 'projet_jalons_select_proprietaire') then
    create policy projet_jalons_select_proprietaire on public.projet_jalons
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'projet_jalons'
                   and policyname = 'projet_jalons_insert_proprietaire') then
    create policy projet_jalons_insert_proprietaire on public.projet_jalons
      for insert to authenticated
      with check (user_id = (select auth.uid())
                  and exists (select 1 from public.projects p
                               where p.id = projet_id and p.user_id = (select auth.uid())));
  end if;
end $$;

-- ── 6. Stockage : bucket privé projet-core ──────────────────────────────────
-- Chemins : <user_id>/<projet_id>/graphes/v<n>-<8 hex>.json  (document au-delà de 1 Mio)
--           <user_id>/<projet_id>/modeles/<nom>.(json|glb|ifc)  (géométrie détaillée)
-- Propriétaire : lecture et dépôt. Ni remplacement ni suppression (les versions sont figées).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('projet-core', 'projet-core', false, 209715200,
        array['application/json', 'model/gltf-binary', 'application/octet-stream'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and policyname = 'projet_core_lecture_proprietaire') then
    create policy projet_core_lecture_proprietaire on storage.objects
      for select to authenticated
      using (bucket_id = 'projet-core'
             and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                   and policyname = 'projet_core_depot_proprietaire') then
    create policy projet_core_depot_proprietaire on storage.objects
      for insert to authenticated
      with check (bucket_id = 'projet-core'
                  and array_length(storage.foldername(name), 1) = 3
                  and (storage.foldername(name))[1] = (select auth.uid())::text
                  -- « objects.name » qualifié : dans la sous-requête, « name » seul désignerait projects.name.
                  and exists (select 1 from public.projects p
                               where p.id::text = (storage.foldername(objects.name))[2]
                                 and p.user_id = (select auth.uid()))
                  and (((storage.foldername(name))[3] = 'graphes'
                        and storage.filename(name) ~ '^v[1-9][0-9]{0,5}-[a-f0-9]{8}\.json$')
                    or ((storage.foldername(name))[3] = 'modeles'
                        and storage.filename(name) ~* '^[a-z0-9][a-z0-9._-]{0,120}\.(json|glb|ifc)$'))
                  and position('..' in name) = 0);
  end if;
end $$;

comment on table public.projet_versions is
  'Project Core (M3) : versions insert-only du ProjectGraph. Variantes = branche ≠ principale ; restauration = nouvelle version.';
comment on table public.projet_jalons is 'Project Core (M3) : jalons et validations posés sur une version (insert-only).';
