-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.2, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — À DÉCIDER. Application par l'éditeur SQL de Supabase (jamais `db push`).
-- Contenu ci-dessous = supabase/migrations/20260926_copilot_parcel_dossiers.sql À L'IDENTIQUE (aucune ligne changée).
--
-- État réel de la production (lecture seule, 07/12 ~15 h 30 UTC) : AUCUN objet de cette migration n'existe
--   (ni copilot_parcel_dossiers, ni copilot_parcel_dossier_events, ni politique, ni la fonction
--   mark_copilot_parcel_dossier_events_read, ni nom proche dans l'historique des migrations).
-- Pré-requis présents : copilot_conversations.id (uuid, clé primaire), copilot_messages.id (uuid, clé primaire),
--   auth.users, gen_random_uuid().
-- → la migration telle quelle s'applique ; pas besoin de migration de rattrapage.
--
-- Lecteurs qui attendent ces tables : src/spaces/copilot/dossier/dossierRepository.ts (site),
--   alertes-accueil-v1 (l. 168, copilot_parcel_dossier_events + jointure), parcel-dossier-watch-v1.
-- Avant : <fichier>.verification.sql (partie AVANT) doit répondre 0 partout.
-- Après : <fichier>.verification.sql (partie APRÈS).
-- Retour arrière : <fichier>.rollback.sql (SUPPRIME les dossiers et événements créés entre-temps).
-- Testé sur PostgreSQL 16 jetable (auth/rôles simulés) : application, RLS par propriétaire, rejeu → erreur
--   « policy already exists » (les CREATE POLICY ne sont pas idempotents : NE PAS rejouer), retour arrière.
-- =============================================================================
-- Dossier parcellaire relié à une conversation. Les géométries restent dans les
-- sources cadastrales ; seules les références validées et les hypothèses sont sauvées.
create table if not exists public.copilot_parcel_dossiers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.copilot_conversations(id) on delete cascade,
  source_message_id uuid not null references public.copilot_messages(id) on delete cascade,
  selected_parcels jsonb not null default '[]'::jsonb,
  built_surface_m2 numeric,
  cadastral_rent_per_m2 numeric,
  watch_enabled boolean not null default false,
  watch_snapshot jsonb,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, conversation_id, source_message_id),
  constraint dossier_parcels_array check (jsonb_typeof(selected_parcels) = 'array'),
  constraint dossier_surface_positive check (built_surface_m2 is null or built_surface_m2 > 0),
  constraint dossier_rent_positive check (cadastral_rent_per_m2 is null or cadastral_rent_per_m2 > 0)
);

create index if not exists copilot_parcel_dossiers_watch_idx
  on public.copilot_parcel_dossiers (checked_at) where watch_enabled = true;

alter table public.copilot_parcel_dossiers enable row level security;
create policy "dossier select owner" on public.copilot_parcel_dossiers for select
  using (auth.uid() = user_id);
create policy "dossier insert owner" on public.copilot_parcel_dossiers for insert
  with check (auth.uid() = user_id and exists (
    select 1 from public.copilot_conversations c where c.id = conversation_id and c.user_id = auth.uid()
  ));
create policy "dossier update owner" on public.copilot_parcel_dossiers for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "dossier delete owner" on public.copilot_parcel_dossiers for delete
  using (auth.uid() = user_id);

create table if not exists public.copilot_parcel_dossier_events (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.copilot_parcel_dossiers(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_hash text not null,
  changes jsonb not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (dossier_id, event_hash)
);
create index if not exists copilot_parcel_dossier_events_recent_idx
  on public.copilot_parcel_dossier_events (dossier_id, created_at desc);
alter table public.copilot_parcel_dossier_events enable row level security;
create policy "dossier events select owner" on public.copilot_parcel_dossier_events for select
  using (auth.uid() = user_id);
-- Lecture seule pour les lignes d'événements : seul le marqueur de lecture
-- peut être modifié par l'utilisateur, via cette fonction bornée à son compte.
create or replace function public.mark_copilot_parcel_dossier_events_read(p_dossier_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.copilot_parcel_dossier_events
  set is_read = true
  where dossier_id = p_dossier_id and user_id = auth.uid() and is_read = false;
$$;
revoke all on function public.mark_copilot_parcel_dossier_events_read(uuid) from public;
grant execute on function public.mark_copilot_parcel_dossier_events_read(uuid) to authenticated;
