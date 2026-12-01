-- =============================================================================
-- M7 — Coûts réels en euros : `usage_couts` + grille `tarifs_fournisseurs` (T1.1 → socle de T1.8, équipe A)
-- -----------------------------------------------------------------------------
-- Voir ARCHITECTURE_CIBLE.md § 10.3, audit/CANDIDATS-PROJECT-CORE.md (M7), audit/SECURITE-COUTS.md (R4).
--
-- Une ligne par appel IA (copilot, mission, OpenAI…) et par rendu (GPU, worker), rattachée à
-- l'utilisateur et, quand il est connu, au projet et à la version. Coût en euros calculé par l'appelant
-- serveur à partir d'une grille VERSIONNÉE (tarifs_fournisseurs, référencée par tarif_ids).
--
-- Écriture : serveur uniquement (service_role). Aucune politique INSERT/UPDATE/DELETE pour les clients :
-- un utilisateur ne peut ni créer ni corriger une ligne de coût. Insertion seule : même le serveur ne
-- modifie pas une ligne (une correction = une ligne de régularisation négative, `source` = 'regularisation').
-- Lecture : le propriétaire voit ses lignes ; l'admin (is_current_user_admin) voit tout.
--
-- La grille est livrée VIDE : aucun tarif n'est inventé ici. Les grands livres existants (token_ledger,
-- copilot_credit_ledger, admin_token_ledger, tous vides) ne sont pas touchés.
-- Rejouable, ajouts seulement.
-- =============================================================================

-- ── 1. Grille tarifaire versionnée ──────────────────────────────────────────
create table if not exists public.tarifs_fournisseurs (
  id              uuid primary key default gen_random_uuid(),
  fournisseur     text not null check (char_length(fournisseur) between 1 and 60),
  modele          text not null check (char_length(modele) between 1 and 120),
  unite           text not null check (unite in
                    ('mtok_entree', 'mtok_sortie', 'mtok_cache_lu', 'mtok_cache_ecrit',
                     'gpu_heure', 'image', 'appel', 'seconde_video')),
  prix_eur        numeric(14, 6) not null check (prix_eur >= 0),
  prix_origine    numeric(14, 6),
  devise_origine  text check (devise_origine is null or devise_origine ~ '^[A-Z]{3}$'),
  taux_change     numeric(12, 6),
  valide_du       date not null,
  valide_au       date,
  source          text,
  cree_le         timestamptz not null default now(),
  constraint tarifs_fournisseurs_periode_check check (valide_au is null or valide_au >= valide_du),
  constraint tarifs_fournisseurs_unique unique (fournisseur, modele, unite, valide_du)
);
create index if not exists tarifs_fournisseurs_recherche_idx
  on public.tarifs_fournisseurs (fournisseur, modele, unite, valide_du desc);

-- ── 2. Journal des coûts ────────────────────────────────────────────────────
create table if not exists public.usage_couts (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users(id) on delete cascade,
  projet_id              uuid references public.projects(id) on delete set null,
  version_id             uuid,
  categorie              text not null check (categorie in ('ia', 'rendu', 'autre')),
  source                 text not null check (source in
                           ('copilot', 'mission', 'studio', 'openai', 'gpu', 'moteur', 'regularisation', 'autre')),
  fournisseur            text not null check (char_length(fournisseur) between 1 and 60),
  modele                 text check (modele is null or char_length(modele) <= 120),
  jetons_entree          integer not null default 0 check (jetons_entree >= 0),
  jetons_sortie          integer not null default 0 check (jetons_sortie >= 0),
  jetons_cache_lu        integer not null default 0 check (jetons_cache_lu >= 0),
  jetons_cache_ecrit     integer not null default 0 check (jetons_cache_ecrit >= 0),
  duree_gpu_s            numeric(12, 3) check (duree_gpu_s is null or duree_gpu_s >= 0),
  unites                 numeric(14, 4) check (unites is null or unites >= 0),
  cout_eur               numeric(14, 6) not null,
  tarif_ids              uuid[] not null default '{}',
  jetons_mimmoza_debites integer not null default 0,
  ref_type               text check (ref_type is null or ref_type in
                           ('message', 'conversation', 'mission', 'studio_job', 'job', 'autre')),
  ref_id                 text check (ref_id is null or char_length(ref_id) <= 200),
  cle_idempotence        text check (cle_idempotence is null or char_length(cle_idempotence) between 8 and 200),
  details                jsonb check (details is null or (jsonb_typeof(details) = 'object' and octet_length(details::text) < 16384)),
  cree_le                timestamptz not null default now(),
  constraint usage_couts_version_fk foreign key (version_id, projet_id)
    references public.projet_versions (id, projet_id) on delete set null (version_id),
  constraint usage_couts_version_avec_projet check (version_id is null or projet_id is not null),
  constraint usage_couts_signe_check check (cout_eur >= 0 or source = 'regularisation')
);
create unique index if not exists usage_couts_idempotence_uidx
  on public.usage_couts (user_id, cle_idempotence) where cle_idempotence is not null;
create index if not exists usage_couts_user_idx on public.usage_couts (user_id, cree_le desc);
create index if not exists usage_couts_projet_idx on public.usage_couts (projet_id, cree_le desc) where projet_id is not null;
create index if not exists usage_couts_version_idx on public.usage_couts (version_id) where version_id is not null;
create index if not exists usage_couts_ref_idx on public.usage_couts (ref_type, ref_id) where ref_id is not null;

-- Rattachement au projet : le projet doit appartenir à l'utilisateur de la ligne (fonction de M2).
drop trigger if exists usage_couts_projet_controle on public.usage_couts;
create trigger usage_couts_projet_controle
  before insert on public.usage_couts
  for each row execute function public._projet_rattachement_controle('projet_id');

-- Insertion seule (la suppression en cascade d'un compte reste possible côté serveur).
create or replace function public._usage_couts_figer()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' and current_user in ('service_role', 'postgres', 'supabase_admin') then
    return old;
  end if;
  -- Seule mise à jour admise : la remise à NULL de projet_id / version_id par les clés étrangères
  -- (ON DELETE SET NULL) ; toute autre colonne doit rester identique.
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'projet_id' - 'version_id') = (to_jsonb(old) - 'projet_id' - 'version_id')
     and (new.projet_id is null or new.projet_id = old.projet_id)
     and (new.version_id is null or new.version_id = old.version_id) then
    return new;
  end if;
  raise exception 'Une ligne de coût ne se modifie pas : ajoutez une régularisation.'
    using errcode = '22023', hint = 'usage_cout_fige';
end;
$$;
drop trigger if exists usage_couts_figer on public.usage_couts;
create trigger usage_couts_figer
  before update or delete on public.usage_couts
  for each row execute function public._usage_couts_figer();

-- ── 3. RLS ──────────────────────────────────────────────────────────────────
alter table public.usage_couts enable row level security;
alter table public.tarifs_fournisseurs enable row level security;

revoke all on public.usage_couts from anon, authenticated;
revoke all on public.tarifs_fournisseurs from anon, authenticated;
grant select on public.usage_couts to authenticated;
grant select on public.tarifs_fournisseurs to authenticated;
grant all on public.usage_couts to service_role;
grant all on public.tarifs_fournisseurs to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'usage_couts'
                   and policyname = 'usage_couts_select_proprietaire') then
    create policy usage_couts_select_proprietaire on public.usage_couts
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'usage_couts'
                   and policyname = 'usage_couts_select_admin') then
    create policy usage_couts_select_admin on public.usage_couts
      for select to authenticated using ((select public.is_current_user_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tarifs_fournisseurs'
                   and policyname = 'tarifs_fournisseurs_select_admin') then
    create policy tarifs_fournisseurs_select_admin on public.tarifs_fournisseurs
      for select to authenticated using ((select public.is_current_user_admin()));
  end if;
end $$;

-- ── 4. Vues d'agrégat (RLS des tables appliquée : security_invoker) ─────────
create or replace view public.v_usage_couts_projet
with (security_invoker = true) as
select user_id, projet_id, categorie,
       count(*)                     as nb_appels,
       sum(cout_eur)                as cout_eur,
       sum(jetons_entree)           as jetons_entree,
       sum(jetons_sortie)           as jetons_sortie,
       sum(jetons_cache_lu)         as jetons_cache_lu,
       sum(coalesce(duree_gpu_s,0)) as duree_gpu_s,
       sum(jetons_mimmoza_debites)  as jetons_mimmoza_debites,
       min(cree_le) as premier, max(cree_le) as dernier
from public.usage_couts
group by user_id, projet_id, categorie;

create or replace view public.v_usage_couts_mois
with (security_invoker = true) as
select user_id, date_trunc('month', cree_le)::date as mois, categorie, source,
       count(*)                     as nb_appels,
       sum(cout_eur)                as cout_eur,
       sum(jetons_mimmoza_debites)  as jetons_mimmoza_debites
from public.usage_couts
group by user_id, date_trunc('month', cree_le)::date, categorie, source;

revoke all on public.v_usage_couts_projet, public.v_usage_couts_mois from anon;
grant select on public.v_usage_couts_projet, public.v_usage_couts_mois to authenticated, service_role;

comment on table public.usage_couts is
  'Coût réel en euros par appel IA et par rendu (M7). Écriture serveur, insertion seule ; correction = régularisation.';
comment on table public.tarifs_fournisseurs is 'Grille tarifaire versionnée (M7), livrée vide : à remplir par Albé.';
