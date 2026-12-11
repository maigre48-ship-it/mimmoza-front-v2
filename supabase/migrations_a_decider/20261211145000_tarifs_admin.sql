-- [APPLIQUÉE EN PRODUCTION] le 11/12/2026 (TARIFS-ADMIN, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (TARIFS-ADMIN). Jamais de db push.
-- =============================================================================
-- TARIFS-ADMIN (11/12/2026) — tout le catalogue modifiable depuis Administration › Tarifs
-- -----------------------------------------------------------------------------
-- ⚠️ À APPLIQUER PAR L'ÉDITEUR SQL, PAS PAR « supabase db push » (fichier volontairement hors de supabase/migrations).
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md.
--
-- À appliquer AVANT 20261211150000_grille_2026_12_c_film_149.sql (qui publie les abonnements et les remises).
--
-- Ajoute :
--   · deux genres au catalogue : « abonnement » (formules plateforme, Studio 3D, API) et « parametre » (remises) ;
--   · public.billing_grille_journal : qui a publié ou réactivé quelle grille, quand, et quels prix ont changé
--     (lecture réservée aux administrateurs) ;
--   · public.billing_publier_grille(...) : insère une NOUVELLE version de grille (calculée par la fonction
--     admin-tarifs-v1 depuis catalogue.ts) et l'active, en une transaction ; refuse si la grille active a changé
--     entre-temps (deux administrateurs en même temps) ; recopie les packs de jetons dans credit_packs ;
--   · public.billing_reactiver_grille(...) : réactive une version déjà publiée (retour arrière d'un prix).
-- Les deux fonctions ne sont appelables qu'avec la clé de service (fonction admin-tarifs-v1, qui vérifie que
-- l'appelant est administrateur). La procédure MC-0 est respectée : une grille publiée ne se modifie jamais ;
-- changer un prix = publier une nouvelle version ; seule la colonne « active » change sur les anciennes.
-- Aucun solde, aucune transaction de crédit, aucune mission n'est modifié.
-- Retour arrière : supabase/migrations_a_decider/20261211145000_tarifs_admin_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.billing_catalogue_versions') is null or to_regprocedure('public.est_appel_service_role()') is null
     or to_regprocedure('public.is_current_user_admin()') is null then
    raise exception 'Prérequis absents (MC-0, est_appel_service_role, is_current_user_admin) : rien n''est fait.';
  end if;
end $$;

-- ── 0. Nouveaux genres du catalogue ───────────────────────────────────────────

alter table public.billing_catalogue drop constraint if exists billing_catalogue_genre_check;
alter table public.billing_catalogue add constraint billing_catalogue_genre_check
  check (genre in ('pack_jetons', 'acte_euros', 'acte_jetons', 'module_mission', 'pack_mission', 'abonnement', 'parametre'));

-- ── 1. Journal ───────────────────────────────────────────────────────────────

create table if not exists public.billing_grille_journal (
  id                  bigint generated always as identity primary key,
  version_grille      text not null references public.billing_catalogue_versions (version_grille) on delete restrict,
  action              text not null check (action in ('publication', 'reactivation')),
  version_precedente  text,
  auteur              uuid,
  changements         jsonb not null default '[]'::jsonb check (jsonb_typeof(changements) = 'array'),
  cree_le             timestamptz not null default now()
);
create index if not exists billing_grille_journal_date on public.billing_grille_journal (cree_le desc);

comment on table public.billing_grille_journal is
  'TARIFS-ADMIN : publications et réactivations de grilles de prix depuis l''administration (fonction admin-tarifs-v1).';

alter table public.billing_grille_journal enable row level security;
revoke all on public.billing_grille_journal from anon, authenticated;
grant select on public.billing_grille_journal to authenticated;
grant all on public.billing_grille_journal to service_role;
drop policy if exists billing_grille_journal_lecture_admin on public.billing_grille_journal;
create policy billing_grille_journal_lecture_admin on public.billing_grille_journal
  for select to authenticated using (public.is_current_user_admin());

-- ── 2. Publier une nouvelle grille ───────────────────────────────────────────

create or replace function public.billing_publier_grille(
  p_version            text,
  p_empreinte          text,
  p_lignes             jsonb,
  p_version_attendue   text,
  p_auteur             uuid,
  p_changements        jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_active   text;
  v_n_prec   integer;
  v_n        integer;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  if p_lignes is null or jsonb_typeof(p_lignes) <> 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'GRILLE_INVALIDE' using errcode = '22023';
  end if;

  -- Verrou : une seule publication à la fois, sur la grille que l'administrateur avait sous les yeux.
  perform 1 from public.billing_catalogue_versions for update;
  select version_grille into v_active from public.billing_catalogue_versions where active;
  if v_active is distinct from p_version_attendue then
    raise exception 'GRILLE_CHANGEE (active : %)', v_active using errcode = '40001';
  end if;

  insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur, active)
  values (p_version, p_empreinte, 0.1, false);

  insert into public.billing_catalogue
    (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
  select p_version, l.genre, l.code, l.libelle, l.prix_ht_eur, l.prix_jetons, l.jetons_credites, l.statut_offre,
         coalesce(l.details, '{}'::jsonb)
    from jsonb_to_recordset(p_lignes) as l(genre text, code text, libelle text, prix_ht_eur numeric, prix_jetons integer,
                                          jetons_credites integer, statut_offre text, details jsonb);

  select count(*) into v_n from public.billing_catalogue where version_grille = p_version;
  select count(*) into v_n_prec from public.billing_catalogue where version_grille = v_active;
  -- Aucune ligne perdue (le code peut en ajouter, jamais en retirer d'une publication à l'autre).
  if v_active is not null and (v_n < v_n_prec or exists (
       select 1 from public.billing_catalogue a where a.version_grille = v_active
          and not exists (select 1 from public.billing_catalogue n
                           where n.version_grille = p_version and n.genre = a.genre and n.code = a.code))) then
    raise exception 'GRILLE_INVALIDE : ligne manquante (% lignes contre %)', v_n, v_n_prec using errcode = '22023';
  end if;

  -- Packs de jetons : credit_packs (table lue par l'achat de jetons) suit la grille active.
  update public.credit_packs cp
     set name = c.libelle, credits = c.jetons_credites, price_eur = c.prix_ht_eur, version_grille = p_version
    from public.billing_catalogue c
   where c.version_grille = p_version and c.genre = 'pack_jetons' and cp.code = c.code;

  update public.billing_catalogue_versions set active = false where active and version_grille <> p_version;
  update public.billing_catalogue_versions set active = true where version_grille = p_version and not active;

  insert into public.billing_grille_journal (version_grille, action, version_precedente, auteur, changements)
  values (p_version, 'publication', v_active, p_auteur, coalesce(p_changements, '[]'::jsonb));

  return jsonb_build_object('ok', true, 'version', p_version, 'version_precedente', v_active, 'lignes', v_n);
end;
$$;

-- ── 3. Réactiver une grille déjà publiée ─────────────────────────────────────

create or replace function public.billing_reactiver_grille(
  p_version            text,
  p_version_attendue   text,
  p_auteur             uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_active text;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  perform 1 from public.billing_catalogue_versions for update;
  select version_grille into v_active from public.billing_catalogue_versions where active;
  if v_active is distinct from p_version_attendue then
    raise exception 'GRILLE_CHANGEE (active : %)', v_active using errcode = '40001';
  end if;
  if not exists (select 1 from public.billing_catalogue_versions where version_grille = p_version) then
    raise exception 'VERSION_INCONNUE %', p_version using errcode = 'P0002';
  end if;
  if p_version = v_active then
    return jsonb_build_object('ok', true, 'version', p_version, 'deja_active', true);
  end if;

  update public.billing_catalogue_versions set active = false where active and version_grille <> p_version;
  update public.billing_catalogue_versions set active = true where version_grille = p_version and not active;

  update public.credit_packs cp
     set name = c.libelle, credits = c.jetons_credites, price_eur = c.prix_ht_eur, version_grille = p_version
    from public.billing_catalogue c
   where c.version_grille = p_version and c.genre = 'pack_jetons' and cp.code = c.code;

  insert into public.billing_grille_journal (version_grille, action, version_precedente, auteur, changements)
  values (p_version, 'reactivation', v_active, p_auteur, '[]'::jsonb);

  return jsonb_build_object('ok', true, 'version', p_version, 'version_precedente', v_active);
end;
$$;

revoke all on function public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.billing_reactiver_grille(text, text, uuid) from public, anon, authenticated;
grant execute on function public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb) to service_role;
grant execute on function public.billing_reactiver_grille(text, text, uuid) to service_role;

-- Contrôles
do $$
begin
  if to_regclass('public.billing_grille_journal') is null
     or to_regprocedure('public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb)') is null
     or to_regprocedure('public.billing_reactiver_grille(text, text, uuid)') is null then
    raise exception 'TARIFS-ADMIN : objets manquants';
  end if;
  if has_function_privilege('anon', 'public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.billing_publier_grille(text, text, jsonb, text, uuid, jsonb)', 'execute') then
    raise exception 'TARIFS-ADMIN : publication ouverte aux clients';
  end if;
end $$;

commit;
