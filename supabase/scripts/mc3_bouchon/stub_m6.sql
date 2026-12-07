-- Colonnes M6 (20261201100300_projet_m6_jobs.sql) utilisées par MC-0, appliquées après 20261030_agent_autonome.sql.
alter table public.agent_missions add column if not exists version_id uuid;
alter table public.agent_missions add column if not exists cle_idempotence text;
alter table public.agent_missions add column if not exists cout_estime_jetons integer;
alter table public.agent_missions add column if not exists cout_reel_jetons integer;
alter table public.agent_missions add column if not exists cout_estime_eur numeric(12, 4);
alter table public.agent_missions add column if not exists cout_reel_eur numeric(12, 4);
alter table public.agent_missions add column if not exists duree_estimee_s integer;
alter table public.agent_missions add column if not exists tentatives integer not null default 0;
