-- Bouchon complémentaire MISSION-CARTE-3 (objets d'avant agent_autonome / MC-0, réduits aux colonnes utiles).
-- S'ajoute au bouchon MC-0b (supabase/scripts/mc0b_bouchon/stub*.sql). PostgreSQL 16 jetable uniquement.
create table if not exists public.user_ai_preferences (user_id uuid primary key references auth.users(id) on delete cascade, learning_enabled boolean default true);
create table if not exists public.projects (id uuid primary key default gen_random_uuid(), user_id uuid);
create table if not exists public.job_evenements (
  id bigint generated always as identity primary key, job_type text not null check (job_type in ('studio', 'mission')),
  job_id uuid not null, user_id uuid not null references auth.users(id) on delete cascade,
  projet_id uuid references public.projects(id) on delete set null, de text, vers text not null,
  message text check (message is null or char_length(message) <= 2000), cree_le timestamptz not null default now());
