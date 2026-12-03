-- =============================================================================
-- RELECTURE-PLANS-2 — mémoire SERVEUR de la relecture visuelle des plans importés (décision d'Albé du 03/12/2026).
-- NE PAS APPLIQUER sans avoir lu docs/mon-petit-promoteur/RELECTURE-PLANS-2-journal.md.
--
-- Crée public.plan_relectures : une ligne par relecture PAYÉE (propositions de Sonnet validées par le serveur, coût,
-- modèle, date), puis les décisions de l'utilisateur (accepter / refuser, pièce par pièce) et le résultat de l'écriture
-- des corrections dans le projet. Sert à :
--   · retrouver la relecture sur un autre appareil (le site lit la ligne de son appel de lecture et de son niveau) ;
--   · ne JAMAIS refacturer la même page : relire-plan-v1 cherche (utilisateur, pièce jointe, page, empreinte du
--     résumé) AVANT toute réservation de jetons et rend la relecture mémorisée sans débit.
-- Sécurité :
--   · RLS activée ; lecture par le PROPRIÉTAIRE seulement (auth.uid() = user_id) ;
--   · INSERT : service_role seulement (Edge relire-plan-v1, user_id = utilisateur du JWT vérifié) — un client ne peut
--     pas fabriquer une relecture ni un coût ;
--   · UPDATE par le propriétaire, limité aux colonnes `decisions` et `application` (droits par colonne + politique) ;
--   · aucun droit pour anon ; aucune suppression côté client (l'historique reste) ;
--   · fonction du déclencheur : SECURITY INVOKER, search_path fixé, EXECUTE retiré à PUBLIC et à anon.
-- Idempotente (IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS). Rien d'existant n'est modifié.
-- Retour arrière : supabase/migrations_rollback/20261203100000_plan_relectures_rollback.sql
-- =============================================================================

create table if not exists public.plan_relectures (
  id                    uuid        primary key default gen_random_uuid(),
  user_id               uuid        not null references auth.users (id) on delete cascade,
  piece_jointe          text        not null,
  page                  integer     not null,
  niveau_id             text        not null,
  empreinte_plan        text        not null,
  conversation_id       uuid        null,
  appel_id              text        null,
  version               text        not null,
  relecture             jsonb       not null,
  decisions             jsonb       not null default '{}'::jsonb,
  application           jsonb       null,
  cout_jetons           integer     not null,
  cout_jetons_reserves  integer     not null,
  cout_eur_ht           numeric(10,4) not null,
  jetons_entree         integer     null,
  jetons_sortie         integer     null,
  modele                text        not null,
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz not null default now(),
  constraint plan_relectures_piece_jointe_ck check (char_length(piece_jointe) between 3 and 400 and piece_jointe like (user_id::text || '/%')),
  constraint plan_relectures_page_ck         check (page between 1 and 500),
  constraint plan_relectures_niveau_ck       check (char_length(niveau_id) between 1 and 80),
  constraint plan_relectures_empreinte_ck    check (empreinte_plan ~ '^[0-9a-f]{64}$'),
  constraint plan_relectures_appel_ck        check (appel_id is null or appel_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  constraint plan_relectures_version_ck      check (char_length(version) between 1 and 40),
  constraint plan_relectures_relecture_ck    check (jsonb_typeof(relecture) = 'object' and pg_column_size(relecture) <= 200000),
  constraint plan_relectures_decisions_ck    check (jsonb_typeof(decisions) = 'object' and pg_column_size(decisions) <= 50000),
  constraint plan_relectures_application_ck  check (application is null or (jsonb_typeof(application) = 'object' and pg_column_size(application) <= 50000)),
  constraint plan_relectures_cout_ck         check (cout_jetons >= 0 and cout_jetons_reserves >= cout_jetons and cout_eur_ht >= 0),
  constraint plan_relectures_jetons_ck       check ((jetons_entree is null or jetons_entree >= 0) and (jetons_sortie is null or jetons_sortie >= 0)),
  constraint plan_relectures_modele_ck       check (char_length(modele) between 1 and 80),
  -- Une relecture par (utilisateur, fichier, page, lecture) : la même page n'est jamais payée deux fois.
  constraint plan_relectures_unique          unique (user_id, piece_jointe, page, empreinte_plan)
);

comment on table public.plan_relectures is
  'RELECTURE-PLANS-2 (03/12/2026) : relectures visuelles payées des plans importés (Sonnet), décisions de l''utilisateur '
  'et écriture des corrections dans le projet. Insertion : Edge relire-plan-v1 (service_role). Lecture et décisions : '
  'propriétaire seulement (RLS).';
comment on column public.plan_relectures.empreinte_plan is
  'SHA-256 de { version, page, résumé validé du niveau } (empreinteRelecture, _shared/plans/relecture.ts).';
comment on column public.plan_relectures.decisions is
  'Décisions de l''utilisateur par ligne de proposition : { "<id>": "accepte" | "refuse" }.';
comment on column public.plan_relectures.application is
  'Résultat de l''écriture des corrections acceptées dans le projet (version créée ou raison), écrit par le site.';

create index if not exists plan_relectures_appel_idx on public.plan_relectures (user_id, appel_id, niveau_id, cree_le desc);

-- Date de mise à jour (SECURITY INVOKER : aucun droit supplémentaire).
create or replace function public._plan_relectures_maj()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  new.maj_le := now();
  return new;
end;
$$;
revoke all on function public._plan_relectures_maj() from public, anon, authenticated;

drop trigger if exists plan_relectures_maj on public.plan_relectures;
create trigger plan_relectures_maj before update on public.plan_relectures
  for each row execute function public._plan_relectures_maj();

-- Droits et RLS.
alter table public.plan_relectures enable row level security;
revoke all on public.plan_relectures from public, anon, authenticated;
grant select on public.plan_relectures to authenticated;
grant update (decisions, application) on public.plan_relectures to authenticated;
grant all on public.plan_relectures to service_role;

drop policy if exists plan_relectures_select_proprietaire on public.plan_relectures;
create policy plan_relectures_select_proprietaire on public.plan_relectures
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists plan_relectures_update_proprietaire on public.plan_relectures;
create policy plan_relectures_update_proprietaire on public.plan_relectures
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
