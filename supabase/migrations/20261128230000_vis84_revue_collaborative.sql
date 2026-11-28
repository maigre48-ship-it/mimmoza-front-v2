-- VIS-84 (28/11/2026) — REVUE CLIENT / COLLABORATIVE des livrables du Studio (visite 360°, images, film).
-- À VALIDER PUIS APPLIQUER (non appliquée par l'agent).
--
-- Deux tables :
--   * revue_liens        : liens de relecture partagés par le propriétaire du livrable (client, architecte…) ;
--                          seule l'EMPREINTE SHA-256 du jeton est stockée, le jeton en clair n'est rendu qu'une fois.
--   * revue_commentaires : commentaires ÉPINGLÉS (direction d'un panorama, point d'une image, instant du film),
--                          fils de discussion (une réponse = parent_id), statut ouvert / traité.
--
-- Accès (RLS stricte) :
--   * PROPRIÉTAIRE (studio_jobs.user_id = auth.uid()) : lit, écrit, traite, supprime tout sur ses livrables ; gère ses liens.
--   * RELECTEUR : requête portant l'en-tête HTTP `x-revue-jeton` d'un lien valide (non révoqué, non expiré) :
--                 lit les commentaires DU livrable de ce lien ; publie des commentaires signés par ce lien ;
--                 ne modifie QUE le texte de SES commentaires ; ne change aucun statut ; ne supprime rien.
--   * Sans jeton valide : AUCUN accès anonyme (aucune ligne lue, aucune écriture).
-- Le rôle service (Edge) ignore la RLS : l'outil `revue_commentaires` filtre lui-même par propriétaire.

-- ───────── Tables ─────────

create table if not exists public.revue_liens (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null references public.studio_jobs(id) on delete cascade,
  proprietaire_id uuid not null references auth.users(id) on delete cascade,
  jeton_empreinte text not null unique check (jeton_empreinte ~ '^[0-9a-f]{64}$'),
  libelle         text not null check (char_length(btrim(libelle)) between 1 and 80),
  role            text not null default 'client' check (role in ('client', 'architecte', 'autre')),
  peut_commenter  boolean not null default true,
  expire_le       timestamptz not null default (now() + interval '30 days'),
  revoque_le      timestamptz,
  cree_le         timestamptz not null default now(),
  check (expire_le > cree_le and expire_le <= cree_le + interval '366 days')
);
create index if not exists revue_liens_job_idx on public.revue_liens (job_id);
create index if not exists revue_liens_proprietaire_idx on public.revue_liens (proprietaire_id);

create table if not exists public.revue_commentaires (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.studio_jobs(id) on delete cascade,
  parent_id   uuid references public.revue_commentaires(id) on delete cascade,
  -- Auteur : SOIT le propriétaire (auteur_id), SOIT un relecteur (lien_id), jamais les deux.
  auteur_id   uuid references auth.users(id) on delete set null,
  lien_id     uuid references public.revue_liens(id) on delete set null,
  auteur_nom  text not null check (char_length(btrim(auteur_nom)) between 1 and 80),
  support     text not null check (support in ('visite360', 'image', 'film')),
  ancrage     jsonb not null default '{}'::jsonb,
  texte       text not null check (char_length(btrim(texte)) between 1 and 2000),
  statut      text not null default 'ouvert' check (statut in ('ouvert', 'traite')),
  traite_le   timestamptz,
  traite_par  uuid references auth.users(id) on delete set null,
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now()
);
create index if not exists revue_commentaires_job_idx on public.revue_commentaires (job_id, cree_le);
create index if not exists revue_commentaires_parent_idx on public.revue_commentaires (parent_id);
create index if not exists revue_commentaires_lien_idx on public.revue_commentaires (lien_id);

-- ───────── Validation des ancrages (même règle que src/lib/revue/modele.ts › validerAncrage) ─────────

create or replace function public._revue_ancrage_valide(p_support text, p_ancrage jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p_ancrage) is distinct from 'object' then false
    when p_support = 'visite360' then
          (select coalesce(bool_and(k in ('type', 'panorama', 'cap_deg', 'inclinaison_deg', 'ambiance')), true) from jsonb_object_keys(p_ancrage) k)
      and p_ancrage->>'type' = 'panorama'
      and jsonb_typeof(p_ancrage->'panorama') = 'string' and char_length(p_ancrage->>'panorama') between 1 and 120
      and jsonb_typeof(p_ancrage->'cap_deg') = 'number' and (p_ancrage->>'cap_deg')::numeric >= 0 and (p_ancrage->>'cap_deg')::numeric < 360
      and jsonb_typeof(p_ancrage->'inclinaison_deg') = 'number' and (p_ancrage->>'inclinaison_deg')::numeric between -90 and 90
      and coalesce(p_ancrage->>'ambiance', 'jour') in ('jour', 'nuit')
    when p_support = 'image' then
          (select coalesce(bool_and(k in ('type', 'vue', 'x', 'y')), true) from jsonb_object_keys(p_ancrage) k)
      and p_ancrage->>'type' = 'image'
      and jsonb_typeof(p_ancrage->'vue') = 'string' and char_length(p_ancrage->>'vue') between 1 and 80
      and jsonb_typeof(p_ancrage->'x') = 'number' and (p_ancrage->>'x')::numeric between 0 and 1
      and jsonb_typeof(p_ancrage->'y') = 'number' and (p_ancrage->>'y')::numeric between 0 and 1
    when p_support = 'film' then
          (select coalesce(bool_and(k in ('type', 'temps_s', 'x', 'y')), true) from jsonb_object_keys(p_ancrage) k)
      and p_ancrage->>'type' = 'film'
      and jsonb_typeof(p_ancrage->'temps_s') = 'number' and (p_ancrage->>'temps_s')::numeric between 0 and 3600
      and ((p_ancrage ? 'x') = (p_ancrage ? 'y'))
      and (not (p_ancrage ? 'x') or (jsonb_typeof(p_ancrage->'x') = 'number' and (p_ancrage->>'x')::numeric between 0 and 1
                                    and jsonb_typeof(p_ancrage->'y') = 'number' and (p_ancrage->>'y')::numeric between 0 and 1))
    else false
  end
$$;

alter table public.revue_commentaires
  drop constraint if exists revue_commentaires_auteur_unique,
  add constraint revue_commentaires_auteur_unique check (num_nonnulls(auteur_id, lien_id) <= 1),
  drop constraint if exists revue_commentaires_ancrage_valide,
  -- Racine : ancrage valide pour le support. Réponse : ancrage vide (hérite du fil).
  add constraint revue_commentaires_ancrage_valide check (
    case when parent_id is null then public._revue_ancrage_valide(support, ancrage) else ancrage = '{}'::jsonb end
  );

-- ───────── Jeton du relecteur (en-tête HTTP x-revue-jeton) ─────────

-- Lien valide désigné par l'en-tête de la requête PostgREST ; NULL sans en-tête, jeton inconnu, révoqué ou expiré.
create or replace function public.revue_lien_courant()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.id
    from public.revue_liens l
   where l.jeton_empreinte = encode(extensions.digest(
           nullif(coalesce(nullif(current_setting('request.headers', true), '')::json->>'x-revue-jeton', ''), ''), 'sha256'), 'hex')
     and l.revoque_le is null
     and l.expire_le > now()
   limit 1
$$;

-- Le livrable du lien courant.
create or replace function public._revue_job_courant()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.job_id from public.revue_liens l where l.id = public.revue_lien_courant()
$$;

create or replace function public._revue_est_proprietaire(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.studio_jobs j where j.id = p_job and j.user_id = (select auth.uid()))
$$;

-- Informations du lien courant pour la page du relecteur (rien sur le jeton, rien d'autre du projet).
create or replace function public.revue_lien_info()
returns table (lien_id uuid, job_id uuid, support text, visite_id text, libelle text, role text, peut_commenter boolean, expire_le timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.job_id, j.type, j.resultat->>'visite_id', l.libelle, l.role, l.peut_commenter, l.expire_le
    from public.revue_liens l
    join public.studio_jobs j on j.id = l.job_id
   where l.id = public.revue_lien_courant()
     and j.type in ('visite360', 'image', 'film')
     and j.statut = 'termine'
$$;

-- Création d'un lien par le PROPRIÉTAIRE du livrable : le jeton en clair est rendu UNE fois.
create or replace function public.revue_creer_lien(p_job uuid, p_libelle text, p_role text default 'client', p_jours integer default 30)
returns table (lien_id uuid, jeton text, expire_le timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_jeton text := encode(extensions.gen_random_bytes(24), 'hex');
  v_id uuid;
  v_exp timestamptz;
begin
  if (select auth.uid()) is null then raise exception 'connexion requise' using errcode = '42501'; end if;
  if not exists (select 1 from public.studio_jobs j where j.id = p_job and j.user_id = (select auth.uid())
                  and j.type in ('visite360', 'image', 'film') and j.statut = 'termine') then
    raise exception 'livrable introuvable' using errcode = '42501';
  end if;
  if (select count(*) from public.revue_liens l where l.job_id = p_job and l.revoque_le is null and l.expire_le > now()) >= 20 then
    raise exception 'trop de liens actifs sur ce livrable (20 au plus)' using errcode = '54000';
  end if;
  insert into public.revue_liens (job_id, proprietaire_id, jeton_empreinte, libelle, role, expire_le)
  values (p_job, (select auth.uid()), encode(extensions.digest(v_jeton, 'sha256'), 'hex'), btrim(p_libelle),
          coalesce(p_role, 'client'), now() + make_interval(days => greatest(1, least(coalesce(p_jours, 30), 365))))
  returning id, revue_liens.expire_le into v_id, v_exp;
  return query select v_id, v_jeton, v_exp;
end
$$;

-- ───────── Garde-fous d'écriture (triggers) ─────────

create or replace function public._revue_commentaire_avant_insertion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_parent public.revue_commentaires%rowtype;
begin
  select j.type into v_type from public.studio_jobs j where j.id = new.job_id;
  if v_type is distinct from new.support then raise exception 'support incohérent avec le livrable' using errcode = '23514'; end if;
  if new.parent_id is not null then
    select * into v_parent from public.revue_commentaires c where c.id = new.parent_id;
    if v_parent.id is null or v_parent.job_id <> new.job_id or v_parent.parent_id is not null then
      raise exception 'fil de discussion invalide (une réponse se rattache à un commentaire racine du même livrable)' using errcode = '23514';
    end if;
  end if;
  if new.lien_id is not null then
    -- Relecteur : un commentaire neuf, ouvert, sans traitement ; 300 commentaires au plus par lien.
    new.statut := 'ouvert'; new.traite_le := null; new.traite_par := null; new.auteur_id := null;
    if not exists (select 1 from public.revue_liens l where l.id = new.lien_id and l.peut_commenter) then
      raise exception 'ce lien est en lecture seule' using errcode = '42501';
    end if;
    if (select count(*) from public.revue_commentaires c where c.lien_id = new.lien_id) >= 300 then
      raise exception 'limite de commentaires atteinte pour ce lien' using errcode = '54000';
    end if;
  end if;
  new.cree_le := now(); new.maj_le := now();
  if new.statut = 'traite' then new.traite_le := now(); new.traite_par := (select auth.uid()); end if;
  return new;
end
$$;

create or replace function public._revue_commentaire_avant_maj()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Ce qui ne change jamais : livrable, fil, auteur, support, endroit épinglé, date de création.
  if new.job_id <> old.job_id or new.parent_id is distinct from old.parent_id or new.auteur_id is distinct from old.auteur_id
     or new.lien_id is distinct from old.lien_id or new.support <> old.support or new.ancrage <> old.ancrage
     or new.cree_le <> old.cree_le or new.auteur_nom <> old.auteur_nom then
    raise exception 'seuls le texte et le statut d''un commentaire se modifient' using errcode = '42501';
  end if;
  if not public._revue_est_proprietaire(old.job_id) then
    -- Relecteur : le texte de SES commentaires seulement (la politique RLS a déjà vérifié le lien).
    if new.statut <> old.statut or new.traite_le is distinct from old.traite_le or new.traite_par is distinct from old.traite_par then
      raise exception 'seul le propriétaire du projet change le statut' using errcode = '42501';
    end if;
  else
    -- Propriétaire : le texte des commentaires des autres ne se réécrit pas.
    if new.texte <> old.texte and old.auteur_id is distinct from (select auth.uid()) then
      raise exception 'le texte d''un relecteur ne se modifie pas' using errcode = '42501';
    end if;
    if new.statut <> old.statut then
      new.traite_le := case when new.statut = 'traite' then now() else null end;
      new.traite_par := case when new.statut = 'traite' then (select auth.uid()) else null end;
    end if;
  end if;
  new.maj_le := now();
  return new;
end
$$;

drop trigger if exists revue_commentaires_avant_insertion on public.revue_commentaires;
create trigger revue_commentaires_avant_insertion before insert on public.revue_commentaires
  for each row execute function public._revue_commentaire_avant_insertion();
drop trigger if exists revue_commentaires_avant_maj on public.revue_commentaires;
create trigger revue_commentaires_avant_maj before update on public.revue_commentaires
  for each row execute function public._revue_commentaire_avant_maj();

-- ───────── RLS ─────────

alter table public.revue_liens enable row level security;
alter table public.revue_liens force row level security;
alter table public.revue_commentaires enable row level security;
alter table public.revue_commentaires force row level security;

-- revue_liens : propriétaire seulement (création par revue_creer_lien ; aucun accès anonyme).
drop policy if exists revue_liens_select_proprietaire on public.revue_liens;
create policy revue_liens_select_proprietaire on public.revue_liens for select to authenticated
  using (proprietaire_id = (select auth.uid()));
drop policy if exists revue_liens_update_proprietaire on public.revue_liens;
create policy revue_liens_update_proprietaire on public.revue_liens for update to authenticated
  using (proprietaire_id = (select auth.uid()))
  with check (proprietaire_id = (select auth.uid()) and public._revue_est_proprietaire(job_id));
drop policy if exists revue_liens_delete_proprietaire on public.revue_liens;
create policy revue_liens_delete_proprietaire on public.revue_liens for delete to authenticated
  using (proprietaire_id = (select auth.uid()));

-- revue_commentaires : propriétaire du livrable.
drop policy if exists revue_commentaires_select_proprietaire on public.revue_commentaires;
create policy revue_commentaires_select_proprietaire on public.revue_commentaires for select to authenticated
  using (public._revue_est_proprietaire(job_id));
drop policy if exists revue_commentaires_insert_proprietaire on public.revue_commentaires;
create policy revue_commentaires_insert_proprietaire on public.revue_commentaires for insert to authenticated
  with check (public._revue_est_proprietaire(job_id) and auteur_id = (select auth.uid()) and lien_id is null);
drop policy if exists revue_commentaires_update_proprietaire on public.revue_commentaires;
create policy revue_commentaires_update_proprietaire on public.revue_commentaires for update to authenticated
  using (public._revue_est_proprietaire(job_id))
  with check (public._revue_est_proprietaire(job_id));
drop policy if exists revue_commentaires_delete_proprietaire on public.revue_commentaires;
create policy revue_commentaires_delete_proprietaire on public.revue_commentaires for delete to authenticated
  using (public._revue_est_proprietaire(job_id));

-- revue_commentaires : relecteur porteur d'un jeton valide (anonyme ou connecté à un autre compte).
drop policy if exists revue_commentaires_select_relecteur on public.revue_commentaires;
create policy revue_commentaires_select_relecteur on public.revue_commentaires for select to anon, authenticated
  using (public.revue_lien_courant() is not null and job_id = public._revue_job_courant());
drop policy if exists revue_commentaires_insert_relecteur on public.revue_commentaires;
create policy revue_commentaires_insert_relecteur on public.revue_commentaires for insert to anon, authenticated
  with check (lien_id is not null and lien_id = public.revue_lien_courant() and job_id = public._revue_job_courant()
              and auteur_id is null and statut = 'ouvert');
drop policy if exists revue_commentaires_update_relecteur on public.revue_commentaires;
create policy revue_commentaires_update_relecteur on public.revue_commentaires for update to anon, authenticated
  using (lien_id is not null and lien_id = public.revue_lien_courant())
  with check (lien_id = public.revue_lien_courant());
-- Aucune politique DELETE pour le relecteur.

-- ───────── Droits ─────────

revoke all on public.revue_liens from anon, authenticated;
-- L'empreinte du jeton n'est lue par personne côté site (colonnes accordées une à une).
grant select (id, job_id, proprietaire_id, libelle, role, peut_commenter, expire_le, revoque_le, cree_le) on public.revue_liens to authenticated;
grant delete on public.revue_liens to authenticated;
grant update (libelle, peut_commenter, expire_le, revoque_le) on public.revue_liens to authenticated;

revoke all on public.revue_commentaires from anon, authenticated;
grant select on public.revue_commentaires to anon, authenticated;
grant insert (job_id, parent_id, auteur_id, lien_id, auteur_nom, support, ancrage, texte, statut) on public.revue_commentaires to anon, authenticated;
grant update (texte, statut) on public.revue_commentaires to anon, authenticated;
grant delete on public.revue_commentaires to authenticated;

revoke all on function public.revue_lien_courant() from public;
grant execute on function public.revue_lien_courant() to anon, authenticated;
revoke all on function public._revue_job_courant() from public;
grant execute on function public._revue_job_courant() to anon, authenticated;
revoke all on function public._revue_est_proprietaire(uuid) from public;
grant execute on function public._revue_est_proprietaire(uuid) to anon, authenticated;
revoke all on function public.revue_lien_info() from public;
grant execute on function public.revue_lien_info() to anon, authenticated;
revoke all on function public.revue_creer_lien(uuid, text, text, integer) from public, anon;
grant execute on function public.revue_creer_lien(uuid, text, text, integer) to authenticated;
revoke all on function public._revue_commentaire_avant_insertion() from public, anon, authenticated;
revoke all on function public._revue_commentaire_avant_maj() from public, anon, authenticated;

comment on table public.revue_liens is 'VIS-84 — liens de relecture (empreinte SHA-256 du jeton) partagés par le propriétaire d''un livrable du Studio.';
comment on table public.revue_commentaires is 'VIS-84 — commentaires épinglés (panorama, image, film), fils et statut ouvert / traité.';
