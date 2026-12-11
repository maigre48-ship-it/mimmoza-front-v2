-- [À DÉCIDER — NON APPLIQUÉE] STRIPE-TARIFS-1 (11/12/2026).
-- =============================================================================
-- STRIPE-TARIFS-1 — journal des synchronisations des prix Stripe avec la grille tarifaire
-- -----------------------------------------------------------------------------
-- ⚠️ À APPLIQUER PAR L'ÉDITEUR SQL, PAS PAR « supabase db push » (fichier volontairement hors de supabase/migrations).
-- Prérequis : 20261211145000_tarifs_admin.sql (déjà appliquée le 11/12/2026).
--
-- Ajoute public.billing_stripe_synchro : après chaque publication / réactivation de grille (fonction admin-tarifs-v1),
-- et à chaque clic sur « Resynchroniser Stripe », une ligne dit si les prix Stripe (abonnements, packs de jetons) sont
-- à jour : etat = 'ok' | 'a_resynchroniser' (erreur Stripe) | 'non_configure' (STRIPE_SECRET_KEY absente), avec les
-- prix créés, archivés et les erreurs. Lecture réservée aux administrateurs ; écriture par la clé de service seule.
--
-- Sans cette table, tout fonctionne quand même : la synchronisation a lieu, son état est renvoyé à l'écran, mais il
-- n'est pas conservé (la publication n'est jamais bloquée).
-- Aucune grille, aucun solde, aucune transaction de crédit n'est modifié.
-- Retour arrière : supabase/migrations_a_decider/20261211190000_stripe_synchro_prix_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.billing_catalogue_versions') is null or to_regprocedure('public.is_current_user_admin()') is null then
    raise exception 'Prérequis absents (MC-0, is_current_user_admin) : rien n''est fait.';
  end if;
end $$;

create table if not exists public.billing_stripe_synchro (
  id              bigint generated always as identity primary key,
  version_grille  text not null references public.billing_catalogue_versions (version_grille) on delete restrict,
  declencheur     text not null check (declencheur in ('publication', 'reactivation', 'manuel')),
  etat            text not null check (etat in ('ok', 'a_resynchroniser', 'non_configure')),
  verifies        integer not null default 0 check (verifies >= 0),
  crees           jsonb not null default '[]'::jsonb check (jsonb_typeof(crees) = 'array'),
  archives        jsonb not null default '[]'::jsonb check (jsonb_typeof(archives) = 'array'),
  erreurs         jsonb not null default '[]'::jsonb check (jsonb_typeof(erreurs) = 'array'),
  message         text not null default '',
  auteur          uuid,
  cree_le         timestamptz not null default now()
);
create index if not exists billing_stripe_synchro_date on public.billing_stripe_synchro (cree_le desc, id desc);

comment on table public.billing_stripe_synchro is
  'STRIPE-TARIFS-1 : état de la synchronisation des prix Stripe (lookup_key mimmoza_*) après chaque publication de grille.';

alter table public.billing_stripe_synchro enable row level security;
revoke all on public.billing_stripe_synchro from anon, authenticated;
grant select on public.billing_stripe_synchro to authenticated;
grant all on public.billing_stripe_synchro to service_role;
drop policy if exists billing_stripe_synchro_lecture_admin on public.billing_stripe_synchro;
create policy billing_stripe_synchro_lecture_admin on public.billing_stripe_synchro
  for select to authenticated using (public.is_current_user_admin());

-- Contrôles
do $$
begin
  if to_regclass('public.billing_stripe_synchro') is null then
    raise exception 'STRIPE-TARIFS-1 : table manquante';
  end if;
  if has_table_privilege('anon', 'public.billing_stripe_synchro', 'insert')
     or has_table_privilege('authenticated', 'public.billing_stripe_synchro', 'insert') then
    raise exception 'STRIPE-TARIFS-1 : écriture ouverte aux clients';
  end if;
end $$;

commit;
