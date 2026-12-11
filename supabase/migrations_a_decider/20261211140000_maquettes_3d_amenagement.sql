-- [APPLIQUÉE EN PRODUCTION] le 11/12/2026 (MAQUETTE-SAUVEGARDE, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MAQUETTE-SAUVEGARDE). Jamais de db push.
-- =============================================================================
-- MAQUETTE-SAUVEGARDE (11/12/2026) — PROPOSITION NON APPLIQUÉE.
-- Table « maquettes_3d » : sauvegarde SERVEUR de la maquette 3D d'un utilisateur (aménagement, finitions, extérieur),
-- pour la retrouver sur un autre appareil. Aujourd'hui ces réglages ne vivent que dans le navigateur (localStorage).
--   · une ligne par (user_id, cle) : cle = identifiant de la visite (« demo », id de visite publiée) ou « plan:<id> »
--     pour une maquette tirée d'un plan déposé (la maquette elle-même est alors gardée dans `maquette`) ;
--   · RLS : chacun ne voit, n'écrit et ne supprime que ses lignes ; le service_role (worker) lit tout sans politique ;
--   · tailles bornées (garde-fou contre un abus de stockage) : 2 Mo par colonne JSON.
-- REJOUABLE (if not exists / drop policy if exists). Retour arrière : ….rollback.sql. Vérifications : ….verification.sql.
-- À appliquer SEULE, par l'éditeur SQL (jamais de db push) ; l'inscrire ensuite au registre MIGRATIONS-APPLIQUEES.md.
-- =============================================================================

begin;

create table if not exists public.maquettes_3d (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cle         text not null check (char_length(cle) between 1 and 120),
  titre       text check (titre is null or char_length(titre) <= 200),
  maquette    jsonb check (maquette is null or pg_column_size(maquette) <= 2097152),
  meubles     jsonb not null default '[]'::jsonb check (pg_column_size(meubles) <= 2097152),
  finitions   jsonb not null default '{}'::jsonb check (pg_column_size(finitions) <= 2097152),
  exterieur   jsonb check (exterieur is null or pg_column_size(exterieur) <= 2097152),
  cree_le     timestamptz not null default now(),
  mis_a_jour  timestamptz not null default now(),
  unique (user_id, cle)
);

alter table public.maquettes_3d enable row level security;

drop policy if exists "maquettes_3d_select_proprietaire" on public.maquettes_3d;
create policy "maquettes_3d_select_proprietaire" on public.maquettes_3d for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "maquettes_3d_insert_proprietaire" on public.maquettes_3d;
create policy "maquettes_3d_insert_proprietaire" on public.maquettes_3d for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "maquettes_3d_update_proprietaire" on public.maquettes_3d;
create policy "maquettes_3d_update_proprietaire" on public.maquettes_3d for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "maquettes_3d_delete_proprietaire" on public.maquettes_3d;
create policy "maquettes_3d_delete_proprietaire" on public.maquettes_3d for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.maquettes_3d from anon;
grant select, insert, update, delete on public.maquettes_3d to authenticated;

create index if not exists maquettes_3d_user_maj on public.maquettes_3d (user_id, mis_a_jour desc);

commit;
