-- =============================================================================
-- MC-0 — Catalogue de facturation unique, packs de jetons alignés, mission à la carte (devis, réservation,
-- débit au livrable vérifié, remboursement d'Albé, plafond)
-- -----------------------------------------------------------------------------
-- ÉCRITE, NON APPLIQUÉE (01/12/2026). Retour arrière : supabase/migrations_rollback/
-- 20261201120000_mc0_catalogue_facturation_rollback.sql. Vérification : supabase/scripts/mc0_verification.sql.
--
-- Schéma réel lu le 01/12/2026 (SELECT de structure et d'agrégats) :
--   · credit_packs(id, name, credits, price_eur, is_active, created_at) : 6 packs actifs de 20 à 1 000 crédits,
--     0,119 à 0,245 € par jeton, qui ne concordent pas avec grille.ts (100 / 500 / 2 000 jetons) ; aucun achat
--     (aucune ligne credit_transactions de type 'credit') ; privilèges INSERT/UPDATE/DELETE accordés à anon et
--     authenticated (bloqués par la RLS, seule politique : SELECT is_active) ;
--   · credit_accounts : 13 comptes, 4 921 jetons au total — CETTE MIGRATION NE LES TOUCHE PAS ;
--   · agent_missions : contrainte de type sans 'mission_carte' ; devis jsonb lu par agent_mission_valider_devis
--     (jetons_max, expire_le) et agent_mission_reserver ; débit plafonné (jetons_consommes <= jetons_reserves) ;
--     règlement par agent_mission_regler (least(consommés, réservés), reste rendu) ;
--   · job_evenements.job_type limité à 'studio' | 'mission' (M6) : les transitions de module y sont écrites avec
--     job_type = 'mission' et job_id = id de la mission, sans modifier M6.
--
-- Ce que fait la migration :
--   1. billing_catalogue_versions + billing_catalogue : la table sœur de _shared/billing/catalogue.ts (bloc
--      généré, empreinte identique) ; lecture publique, écriture par migration seulement ; une version publiée
--      ne se modifie plus.
--   2. credit_packs alignée : colonnes code + version_grille ; les 6 anciens packs sont DÉSACTIVÉS (pas
--      supprimés) ; les 4 packs du catalogue sont insérés ; privilèges d'écriture retirés à anon/authenticated.
--   3. Mission à la carte : type 'mission_carte' ; une seule active par compte (D-MC3) ; table
--      agent_mission_modules (forfait figé par ligne, resultat_visible_le, débit/remboursement) ; règle d'Albé
--      inscrite en CONTRAINTE (un module dont un résultat a été visible ne peut pas être remboursé) ; plafond
--      (somme des forfaits = devis, somme débitée <= réservé) ; messages inclus (D-MC8) : aucun débit à l'étape
--      pour ce type ; RPC SECURITY DEFINER gardées (service_role) seules à écrire ; vue de suivi.
--
-- Idempotente : IF NOT EXISTS, CREATE OR REPLACE, DROP … IF EXISTS, ON CONFLICT DO NOTHING.
-- Aucun solde, aucune transaction de crédit n'est créé ou modifié par la migration elle-même.
-- =============================================================================

begin;

-- ── 1. Catalogue versionné ──────────────────────────────────────────────────

create table if not exists public.billing_catalogue_versions (
  version_grille    text primary key check (version_grille ~ '^[0-9]{4}-[0-9]{2}-[a-z]$'),
  empreinte         text not null check (empreinte ~ '^[0-9a-f]{8}$'),
  jeton_valeur_eur  numeric(6, 4) not null check (jeton_valeur_eur = 0.1),
  active            boolean not null default false,
  cree_le           timestamptz not null default now()
);
create unique index if not exists billing_catalogue_versions_une_active
  on public.billing_catalogue_versions ((true)) where active;

create table if not exists public.billing_catalogue (
  version_grille   text not null references public.billing_catalogue_versions (version_grille) on delete restrict,
  genre            text not null check (genre in ('pack_jetons', 'acte_euros', 'acte_jetons', 'module_mission', 'pack_mission')),
  code             text not null check (char_length(code) between 2 and 64),
  libelle          text not null check (char_length(libelle) between 1 and 200),
  prix_ht_eur      numeric(10, 2) not null check (prix_ht_eur >= 0),
  prix_jetons      integer not null check (prix_jetons >= 0),
  jetons_credites  integer check (jetons_credites is null or jetons_credites > 0),
  statut_offre     text not null check (statut_offre in ('disponible', 'bientot', 'retire')),
  details          jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  cree_le          timestamptz not null default now(),
  primary key (version_grille, genre, code),
  -- 1 jeton = 0,10 € HT : le prix en jetons se déduit du prix en euros (sauf pack de jetons, payé en euros).
  constraint billing_catalogue_jetons_coherents check (genre = 'pack_jetons' or prix_jetons = round(prix_ht_eur * 10)),
  constraint billing_catalogue_pack_jetons check ((genre = 'pack_jetons') = (jetons_credites is not null))
);

comment on table public.billing_catalogue is
  'Catalogue de facturation unique (MC-0). Source : supabase/functions/_shared/billing/catalogue.ts ; '
  'empreinte dans billing_catalogue_versions. Une version publiée ne se modifie pas : nouvelle grille = nouvelle version.';

-- Une version publiée est figée (les devis y renvoient). Le retour arrière (DROP TABLE) n'est pas concerné.
create or replace function public._billing_catalogue_figer()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_table_name = 'billing_catalogue_versions' and tg_op = 'UPDATE'
     and (to_jsonb(new) - 'active') = (to_jsonb(old) - 'active') then
    return new;  -- seule l'activation change
  end if;
  raise exception 'Une grille publiée ne se modifie pas : créez une nouvelle version.'
    using errcode = '22023', hint = 'billing_catalogue_fige';
end;
$$;
drop trigger if exists billing_catalogue_figer on public.billing_catalogue;
create trigger billing_catalogue_figer before update or delete on public.billing_catalogue
  for each row execute function public._billing_catalogue_figer();
drop trigger if exists billing_catalogue_versions_figer on public.billing_catalogue_versions;
create trigger billing_catalogue_versions_figer before update or delete on public.billing_catalogue_versions
  for each row execute function public._billing_catalogue_figer();

alter table public.billing_catalogue enable row level security;
alter table public.billing_catalogue_versions enable row level security;
revoke all on public.billing_catalogue, public.billing_catalogue_versions from anon, authenticated;
grant select on public.billing_catalogue, public.billing_catalogue_versions to anon, authenticated;
grant all on public.billing_catalogue, public.billing_catalogue_versions to service_role;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'billing_catalogue'
                   and policyname = 'billing_catalogue_lecture_publique') then
    create policy billing_catalogue_lecture_publique on public.billing_catalogue
      for select to anon, authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'billing_catalogue_versions'
                   and policyname = 'billing_catalogue_versions_lecture_publique') then
    create policy billing_catalogue_versions_lecture_publique on public.billing_catalogue_versions
      for select to anon, authenticated using (true);
  end if;
end $$;

-- >>> CATALOGUE GÉNÉRÉ par supabase/functions/_shared/billing/catalogue-sql.ts — ne pas modifier à la main
insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur)
values ('2026-12-a', '0a393c07', 0.1)
on conflict (version_grille) do nothing;

insert into public.billing_catalogue
  (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
values
  ('2026-12-a', 'pack_jetons', 'tokens_200', 'Pack 200 jetons', 20, 0, 200, 'disponible', '{"remise_pct":0}'::jsonb),
  ('2026-12-a', 'pack_jetons', 'tokens_1000', 'Pack 1 000 jetons', 95, 0, 1000, 'disponible', '{"remise_pct":5}'::jsonb),
  ('2026-12-a', 'pack_jetons', 'tokens_2500', 'Pack 2 500 jetons', 225, 0, 2500, 'disponible', '{"remise_pct":10}'::jsonb),
  ('2026-12-a', 'pack_jetons', 'tokens_5000', 'Pack 5 000 jetons', 425, 0, 5000, 'disponible', '{"remise_pct":15}'::jsonb),
  ('2026-12-a', 'acte_euros', 'image_4k', 'Image 4K', 149, 1490, null, 'disponible', '{"detail":"1 vue extérieure ou intérieure","famille":"studio"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'pack_5_images', 'Pack 5 images 4K', 590, 5900, null, 'disponible', '{"detail":"Extérieur et intérieur","famille":"studio"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'film_60s', 'Film 60 s 4K', 1490, 14900, null, 'disponible', '{"detail":"Storyboard, musique libre de droits, 1 reprise","famille":"studio"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'visite_6_mois', 'Visite virtuelle 6 mois', 1490, 14900, null, 'disponible', '{"detail":"100 h de visite incluses","famille":"studio"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 3290, 32900, null, 'disponible', '{"detail":"5 images 4K + film 60 s + visite virtuelle 6 mois","famille":"studio"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'image_sup', 'Image 4K supplémentaire (abonnés)', 49, 490, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 990, 9900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'visite_sup', 'Visite supplémentaire 6 mois, 50 h (abonnés)', 690, 6900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'heure_visite_abonne', 'Heure de visite au-delà (abonnés)', 5, 50, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'heure_visite', 'Heure de visite au-delà (à l''acte)', 6, 60, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'rapport_faisabilite_parcelle', 'Rapport de faisabilité d''une parcelle (PDF)', 29, 290, null, 'disponible', '{"detail":"Pack express : parcelle, PLU, risques","famille":"rapport"}'::jsonb),
  ('2026-12-a', 'acte_euros', 'analyse_particulier_unite', 'Analyse express d''un bien (particulier)', 4.90, 49, null, 'disponible', '{"famille":"particulier"}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'copilot_quick', 'copilot_quick', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'copilot_advanced', 'copilot_advanced', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'analyse_rapide', 'analyse_rapide', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'facade_low', 'facade_low', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'facade_medium', 'facade_medium', 2, 20, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'facade_high', 'facade_high', 4, 40, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'scan_opportunites', 'scan_opportunites', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'refresh_veille', 'refresh_veille', 3, 30, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'rendu_ia', 'rendu_ia', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'acte_jetons', 'export_rapport_ia', 'export_rapport_ia', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-a', 'module_mission', 'M01', 'Identification foncière et cadastre', 9, 90, null, 'disponible', '{"dependances":[],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M02', 'Lecture du plan déposé', 0, 0, null, 'bientot', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"moteur","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M03', 'Urbanisme et PLU', 19, 190, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul","prix_reduit_ht_eur":9,"prix_reduit_jetons":90}'::jsonb),
  ('2026-12-a', 'module_mission', 'M04', 'Risques', 5, 50, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M05', 'Étude de marché', 29, 290, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M06', 'Programme et faisabilité', 49, 490, null, 'disponible', '{"dependances":[{"code":"M03","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M02","sorte":"conseillee"}],"executant":"edge","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M07', 'Maquette 3D et volumétrie', 49, 490, null, 'bientot', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M08', 'Plans d''architecte', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M09', 'Maquette BIM (IFC)', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M10', 'Contrôle PMR', 49, 490, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M11', 'Structure (prédimensionnement)', 49, 490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M12a', 'Chiffrage par corps d''état', 79, 790, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M12b', 'DPGF', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M13', 'Bilan promoteur', 39, 390, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M12a","sorte":"substituable","substitut":"ratio"},{"code":"M05","sorte":"substituable","substitut":"saisie"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M13b', 'Trésorerie et TRI', 29, 290, null, 'bientot', '{"dependances":[{"code":"M13","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M14', 'Perspective photoréaliste', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu","paliers":[{"prix_ht_eur":590,"prix_jetons":5900,"quantite":5}],"unite":"vue"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M15', 'Film 60 s', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M16', 'Visite virtuelle 360° (6 mois)', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M17', 'Dossier banque', 99, 990, null, 'bientot', '{"dependances":[{"code":"M13b","sorte":"obligatoire"},{"code":"M05","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M04","sorte":"obligatoire"}],"executant":"edge","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M18', 'Brochure commerciale (hors images)', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M14","sorte":"obligatoire"},{"code":"M08","sorte":"conseillee"}],"executant":"moteur","groupe":"documents","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'module_mission', 'M19', 'Pièces préparatoires au permis', 290, 2900, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M10","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"moteur","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-a', 'pack_mission', 'express', 'Pack express', 29, 290, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1}],"somme_modules_ht_eur":33}'::jsonb),
  ('2026-12-a', 'pack_mission', 'faisabilite', 'Pack Faisabilité', 119, 1190, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1}],"somme_modules_ht_eur":150}'::jsonb),
  ('2026-12-a', 'pack_mission', 'dossier_banque', 'Pack Dossier banque', 479, 4790, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1},{"code":"M07","quantite":1},{"code":"M12a","quantite":1},{"code":"M13b","quantite":1},{"code":"M17","quantite":1},{"code":"M14","quantite":1}],"somme_modules_ht_eur":555}'::jsonb),
  ('2026-12-a', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 3390, 33900, null, 'bientot', '{"modules":[{"code":"M07","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1},{"code":"M16","quantite":1},{"code":"M18","quantite":1}],"somme_modules_ht_eur":3768}'::jsonb)
on conflict (version_grille, genre, code) do nothing;
-- <<< FIN DU CATALOGUE GÉNÉRÉ

-- Activation de la version (une seule active).
update public.billing_catalogue_versions set active = (version_grille = '2026-12-a')
 where active is distinct from (version_grille = '2026-12-a');

-- Vue : la grille active.
create or replace view public.v_billing_catalogue
with (security_invoker = true) as
select c.*
  from public.billing_catalogue c
  join public.billing_catalogue_versions v on v.version_grille = c.version_grille and v.active;
revoke all on public.v_billing_catalogue from anon, authenticated;
grant select on public.v_billing_catalogue to anon, authenticated, service_role;

-- Prix en jetons d'un module pour une quantité (paliers, version réduite) — miroir de prixModuleHT().
create or replace function public._billing_prix_module_jetons(
  p_version text, p_code text, p_quantite integer, p_reduit boolean default false
) returns integer
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  c       public.billing_catalogue;
  v_unit  integer;
  v_reste integer := p_quantite;
  v_total integer := 0;
  p       record;
begin
  if p_quantite is null or p_quantite < 0 then
    return null;
  end if;
  select * into c from public.billing_catalogue
   where version_grille = p_version and genre = 'module_mission' and code = p_code;
  if not found then
    return null;
  end if;
  v_unit := case when p_reduit and c.details ? 'prix_reduit_jetons'
                 then (c.details ->> 'prix_reduit_jetons')::integer else c.prix_jetons end;
  if p_quantite <= 1 or not (c.details ? 'paliers') then
    return v_unit * p_quantite;
  end if;
  for p in
    select (e ->> 'quantite')::integer as q, (e ->> 'prix_jetons')::integer as j
      from jsonb_array_elements(c.details -> 'paliers') e
     order by 1 desc
  loop
    v_total := v_total + (v_reste / p.q) * p.j;
    v_reste := v_reste % p.q;
  end loop;
  return v_total + v_reste * v_unit;
end;
$$;
revoke all on function public._billing_prix_module_jetons(text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public._billing_prix_module_jetons(text, text, integer, boolean) to service_role;

-- ── 2. credit_packs alignée sur le catalogue ────────────────────────────────

alter table public.credit_packs add column if not exists code text;
alter table public.credit_packs add column if not exists version_grille text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'credit_packs_version_grille_fkey') then
    alter table public.credit_packs add constraint credit_packs_version_grille_fkey
      foreign key (version_grille) references public.billing_catalogue_versions (version_grille);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'credit_packs_valeurs_check') then
    alter table public.credit_packs add constraint credit_packs_valeurs_check
      check (credits > 0 and price_eur >= 0);
  end if;
end $$;
create unique index if not exists credit_packs_code_uidx on public.credit_packs (code) where code is not null;
comment on column public.credit_packs.price_eur is 'Prix HT en euros. Packs à code : copie de billing_catalogue (genre pack_jetons).';
comment on column public.credit_packs.code is 'Code du pack dans billing_catalogue (null = ancien pack, désactivé par MC-0).';

-- Les anciens packs (sans code) ne sont plus vendus. Aucune ligne n'est supprimée.
update public.credit_packs set is_active = false where code is null and is_active;

insert into public.credit_packs (name, credits, price_eur, is_active, code, version_grille)
select c.libelle, c.jetons_credites, c.prix_ht_eur, true, c.code, c.version_grille
  from public.billing_catalogue c
 where c.version_grille = '2026-12-a' and c.genre = 'pack_jetons'
on conflict (code) where code is not null do nothing;

-- Défense en profondeur : la RLS bloquait déjà les écritures, les privilèges ne les accordent plus.
revoke insert, update, delete, truncate, references, trigger on public.credit_packs from anon, authenticated;
grant select on public.credit_packs to anon, authenticated;

-- ── 3. Mission à la carte ───────────────────────────────────────────────────

-- 3.1 Type de mission (MC-M3).
alter table public.agent_missions drop constraint if exists agent_missions_type_check;
alter table public.agent_missions add constraint agent_missions_type_check
  check (type = any (array['prospection_fonciere', 'faisabilite', 'etude_marche', 'veille', 'libre', 'conception',
                           'mission_carte']::text[]));

-- 3.2 Une seule mission à la carte active par compte (D-MC3), en plus du plafond général de 3 missions.
create unique index if not exists agent_missions_carte_active_uidx
  on public.agent_missions (user_id)
  where type = 'mission_carte' and statut in ('en_attente', 'en_cours', 'attente_utilisateur');

-- 3.3 Lignes de modules (MC-M2).
create table if not exists public.agent_mission_modules (
  id                   uuid primary key default gen_random_uuid(),
  mission_id           uuid not null references public.agent_missions (id) on delete cascade,
  user_id              uuid not null references auth.users (id) on delete cascade,
  projet_id            uuid references public.projects (id) on delete set null,
  version_grille       text not null references public.billing_catalogue_versions (version_grille),
  module_code          text not null check (module_code ~ '^M[0-9]{2}[ab]?$'),
  quantite             integer not null default 1 check (quantite between 1 and 20),
  ordre                integer not null check (ordre >= 0),
  niveau               integer not null check (niveau >= 0),
  origine              text not null check (origine in ('coche', 'ajoute_dependance')),
  tarif                text not null check (tarif in ('plein', 'reduit', 'actualisation', 'deja_fait', 'inclus')),
  pack_code            text,
  depend_de            text[] not null default '{}',
  mention_professionnel boolean not null default false,
  statut               text not null default 'devis'
                       check (statut in ('devis', 'en_attente', 'en_cours', 'attente_utilisateur',
                                         'livre', 'echec', 'retire', 'annule', 'rembourse')),
  prix_base_jetons     integer not null check (prix_base_jetons >= 0),
  -- Forfait figé au devis (après répartition du pack) : c'est lui qui est débité ou remboursé.
  prix_jetons          integer not null check (prix_jetons >= 0),
  jetons_debites       integer not null default 0 check (jetons_debites >= 0),
  jetons_rembourses    integer not null default 0 check (jetons_rembourses >= 0),
  -- Premier moment où une partie du résultat a été montrée à l'utilisateur (chiffres, plan partiel, une image…).
  resultat_visible_le  timestamptz,
  verifie_le           timestamptz,
  artefact_ids         uuid[] not null default '{}',
  job_type             text check (job_type is null or job_type in ('studio', 'mission', 'moteur')),
  job_id               uuid,
  version_source_id    uuid,  -- projet_versions.id ; pas de clé étrangère tant que MC-M4 (projet_artefacts) n'est pas posé
  cout_ia_eur          numeric check (cout_ia_eur is null or cout_ia_eur >= 0),
  temps_machine_s      integer check (temps_machine_s is null or temps_machine_s >= 0),
  raison               text check (raison is null or char_length(raison) <= 2000),
  cree_le              timestamptz not null default now(),
  maj_le               timestamptz not null default now(),
  demarre_le           timestamptz,
  termine_le           timestamptz,
  regle_le             timestamptz,
  unique (mission_id, module_code),
  -- Pas de statut « livré » sans artefact vérifié (MC-M2 a).
  constraint agent_mission_modules_livre_verifie
    check (statut <> 'livre' or (cardinality(artefact_ids) > 0 and verifie_le is not null)),
  constraint agent_mission_modules_debit_ou_remboursement check (jetons_debites = 0 or jetons_rembourses = 0),
  constraint agent_mission_modules_sous_forfait check (jetons_debites + jetons_rembourses <= prix_jetons),
  -- RÈGLE D'ALBÉ (01/12/2026) : un module dont une partie du résultat a été visible n'est JAMAIS remboursé.
  constraint agent_mission_modules_regle_visible
    check (resultat_visible_le is null or (jetons_rembourses = 0 and statut <> 'rembourse')),
  constraint agent_mission_modules_regle_complete
    check (regle_le is null or statut in ('livre', 'echec', 'retire', 'annule', 'rembourse'))
);
create index if not exists agent_mission_modules_user_idx on public.agent_mission_modules (user_id, cree_le desc);
create index if not exists agent_mission_modules_mission_idx on public.agent_mission_modules (mission_id, ordre);

-- 3.4 Protection des lignes : forfait, dépendances et identité figés ; resultat_visible_le ne s'efface jamais ;
--     une ligne réglée ne bouge plus.
create or replace function public._agent_mission_modules_proteger()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.statut <> 'devis' then
      raise exception 'Un module de mission se crée au statut devis.' using errcode = '22023';
    end if;
    new.jetons_debites := 0;
    new.jetons_rembourses := 0;
    new.resultat_visible_le := null;
    new.verifie_le := null;
    new.regle_le := null;
    new.demarre_le := null;
    new.termine_le := null;
    new.cree_le := now();
    new.maj_le := now();
    return new;
  end if;
  new.id := old.id;
  new.mission_id := old.mission_id;
  new.user_id := old.user_id;
  new.version_grille := old.version_grille;
  new.module_code := old.module_code;
  new.quantite := old.quantite;
  new.ordre := old.ordre;
  new.niveau := old.niveau;
  new.origine := old.origine;
  new.tarif := old.tarif;
  new.pack_code := old.pack_code;
  new.depend_de := old.depend_de;
  new.prix_base_jetons := old.prix_base_jetons;
  new.prix_jetons := old.prix_jetons;
  new.cree_le := old.cree_le;
  new.maj_le := now();
  if old.resultat_visible_le is not null then
    new.resultat_visible_le := old.resultat_visible_le;
  end if;
  if old.regle_le is not null then
    new.statut := old.statut;
    new.jetons_debites := old.jetons_debites;
    new.jetons_rembourses := old.jetons_rembourses;
    new.regle_le := old.regle_le;
  end if;
  return new;
end;
$$;
drop trigger if exists agent_mission_modules_a_proteger on public.agent_mission_modules;
create trigger agent_mission_modules_a_proteger before insert or update on public.agent_mission_modules
  for each row execute function public._agent_mission_modules_proteger();

-- 3.5 Plafond : la somme débitée d'une mission ne dépasse jamais sa réservation (= le devis).
create or replace function public._agent_mission_modules_plafond()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reserve integer;
  v_max     integer;
  v_debite  integer;
  v_forfait integer;
begin
  select jetons_reserves, case when jsonb_typeof(devis -> 'jetons_max') = 'number'
                               then floor((devis ->> 'jetons_max')::numeric)::integer end
    into v_reserve, v_max
    from public.agent_missions where id = new.mission_id;
  select coalesce(sum(jetons_debites), 0), coalesce(sum(prix_jetons), 0) into v_debite, v_forfait
    from public.agent_mission_modules where mission_id = new.mission_id;
  if v_max is not null and v_forfait > v_max then
    raise exception 'Somme des forfaits (%) supérieure au devis (%).', v_forfait, v_max
      using errcode = '22023', hint = 'mission_carte_plafond';
  end if;
  if v_debite > coalesce(v_reserve, 0) then
    raise exception 'Débit de mission (%) supérieur à la réservation (%).', v_debite, coalesce(v_reserve, 0)
      using errcode = '22023', hint = 'mission_carte_plafond';
  end if;
  return null;
end;
$$;
drop trigger if exists agent_mission_modules_b_plafond on public.agent_mission_modules;
create constraint trigger agent_mission_modules_b_plafond
  after insert or update of jetons_debites, prix_jetons on public.agent_mission_modules
  deferrable initially deferred
  for each row execute function public._agent_mission_modules_plafond();

-- 3.6 Transitions écrites dans job_evenements (M6), sous la mission (job_type 'mission').
create or replace function public._agent_mission_modules_evenement()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.statut is not distinct from old.statut then
    return null;
  end if;
  insert into public.job_evenements (job_type, job_id, user_id, projet_id, de, vers, message)
  values ('mission', new.mission_id, new.user_id, new.projet_id,
          case when tg_op = 'UPDATE' then old.statut end, new.statut,
          left(format('Module %s : %s%s', new.module_code, new.statut,
                      case when new.raison is not null then ' — ' || new.raison else '' end), 2000));
  return null;
end;
$$;
drop trigger if exists agent_mission_modules_c_evenements on public.agent_mission_modules;
create trigger agent_mission_modules_c_evenements after update of statut on public.agent_mission_modules
  for each row execute function public._agent_mission_modules_evenement();

-- 3.7 D-MC8 : les messages et étapes de l'orchestrateur sont inclus dans les forfaits. Aucun débit à l'étape
--     (agent_mission_debiter) pour une mission à la carte : seul mission_module_terminer débite.
create or replace function public._agent_mission_debits_forfait()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if exists (select 1 from public.agent_missions where id = new.mission_id and type = 'mission_carte') then
    raise exception 'Mission à la carte : débit au forfait des modules, pas à l''étape (D-MC8).'
      using errcode = '22023', hint = 'mission_carte_forfait';
  end if;
  return new;
end;
$$;
drop trigger if exists agent_mission_debits_forfait on public.agent_mission_debits;
create trigger agent_mission_debits_forfait before insert on public.agent_mission_debits
  for each row execute function public._agent_mission_debits_forfait();

-- 3.8 Une mission à la carte ne quitte le statut « devis » que si ses lignes existent et totalisent le devis.
create or replace function public._agent_missions_carte_devis()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total integer;
  v_max   integer;
begin
  if new.type <> 'mission_carte' or old.statut <> 'devis' or new.statut not in ('en_attente', 'en_cours') then
    return new;
  end if;
  v_max := case when jsonb_typeof(new.devis -> 'jetons_max') = 'number'
                then floor((new.devis ->> 'jetons_max')::numeric)::integer end;
  select sum(prix_jetons) into v_total from public.agent_mission_modules where mission_id = new.id;
  if v_total is null or v_max is null or v_total <> v_max then
    raise exception 'Devis de mission à la carte non enregistré ou incohérent.'
      using errcode = '22023', hint = 'mission_carte_devis';
  end if;
  return new;
end;
$$;
drop trigger if exists agent_missions_c_carte_devis on public.agent_missions;
create trigger agent_missions_c_carte_devis before update of statut on public.agent_missions
  for each row execute function public._agent_missions_carte_devis();

-- 3.9 RLS : lecture par le propriétaire ; aucune écriture côté client.
alter table public.agent_mission_modules enable row level security;
revoke all on public.agent_mission_modules from anon, authenticated;
grant select on public.agent_mission_modules to authenticated;
grant all on public.agent_mission_modules to service_role;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'agent_mission_modules'
                   and policyname = 'agent_mission_modules_select_proprietaire') then
    create policy agent_mission_modules_select_proprietaire on public.agent_mission_modules
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

-- 3.10 Vue de suivi (bloc progression_taches), vocabulaire de v_jobs. security_invoker : la RLS s'applique.
create or replace view public.v_mission_carte_modules
with (security_invoker = true) as
select mm.id, mm.mission_id, mm.user_id, mm.projet_id, mm.module_code, mm.quantite, mm.ordre, mm.niveau,
       mm.statut as statut_brut,
       case mm.statut
         when 'devis' then 'attente_utilisateur'
         when 'en_attente' then 'en_attente'
         when 'en_cours' then 'en_cours'
         when 'attente_utilisateur' then 'attente_utilisateur'
         when 'livre' then 'termine'
         when 'echec' then 'echec'
         else 'annule'
       end as statut,
       mm.prix_jetons, mm.jetons_debites, mm.jetons_rembourses, mm.resultat_visible_le,
       mm.mention_professionnel, mm.pack_code, mm.raison, mm.job_type, mm.job_id,
       mm.demarre_le, mm.termine_le, mm.regle_le
  from public.agent_mission_modules mm;
revoke all on public.v_mission_carte_modules from anon, authenticated;
grant select on public.v_mission_carte_modules to authenticated, service_role;

-- ── 4. RPC (SECURITY DEFINER, appelables par service_role seulement) — MC-M8 ─

-- 4.1 Enregistre le devis calculé par _shared/billing/mission.ts (calculerDevisMission) en le REVÉRIFIANT
--     contre le catalogue : version et empreinte, modules disponibles, prix de base, forfaits hors pack, packs,
--     dépendances obligatoires présentes, total = jetons_max. Le prix envoyé par un client n'est jamais cru.
create or replace function public.mission_carte_enregistrer_devis(p_mission_id uuid, p_devis jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m         public.agent_missions;
  v         public.billing_catalogue_versions;
  c         public.billing_catalogue;
  l         jsonb;
  d         jsonb;
  pk        record;
  v_codes   text[];
  v_q       integer;
  v_attendu integer;
  v_total   integer := 0;
  v_base    integer := 0;
  v_pack    integer;
  v_reste   integer;
  v_existe  integer;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  if p_devis is null or jsonb_typeof(p_devis) <> 'object' or jsonb_typeof(p_devis -> 'lignes') <> 'array'
     or jsonb_array_length(p_devis -> 'lignes') = 0 then
    raise exception 'DEVIS_INVALIDE' using errcode = '22023';
  end if;

  select * into m from public.agent_missions where id = p_mission_id for update;
  if not found then
    raise exception 'MISSION_INTROUVABLE' using errcode = 'P0002';
  end if;
  if m.type <> 'mission_carte' then
    raise exception 'MISSION_PAS_A_LA_CARTE' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(prix_jetons), 0) into v_existe, v_total
    from public.agent_mission_modules where mission_id = p_mission_id;
  if v_existe > 0 then
    if v_total = (p_devis ->> 'total_jetons')::integer and v_existe = jsonb_array_length(p_devis -> 'lignes') then
      return jsonb_build_object('ok', true, 'deja_enregistre', true, 'total_jetons', v_total);
    end if;
    raise exception 'DEVIS_DEJA_ENREGISTRE' using errcode = '22023';
  end if;
  v_total := 0;
  if m.statut <> 'devis' then
    raise exception 'MISSION_DEJA_LANCEE' using errcode = '22023';
  end if;

  select * into v from public.billing_catalogue_versions where active;
  if not found or v.version_grille is distinct from p_devis ->> 'version_grille'
     or v.empreinte is distinct from p_devis ->> 'empreinte_catalogue' then
    raise exception 'CATALOGUE_DESYNCHRONISE' using errcode = '22023',
      hint = 'Le catalogue du serveur (_shared/billing/catalogue.ts) et la table billing_catalogue diffèrent.';
  end if;
  if (p_devis ->> 'expire_le') is null or (p_devis ->> 'expire_le')::timestamptz <= now()
     or (p_devis ->> 'expire_le')::timestamptz > now() + interval '25 hours' then
    raise exception 'DEVIS_EXPIRE_OU_INVALIDE' using errcode = '22023';
  end if;

  select array_agg(e ->> 'code') into v_codes from jsonb_array_elements(p_devis -> 'lignes') e;
  if (select count(distinct x) from unnest(v_codes) x) <> cardinality(v_codes) then
    raise exception 'DEVIS_INVALIDE : module en double' using errcode = '22023';
  end if;

  for l in select e from jsonb_array_elements(p_devis -> 'lignes') e loop
    select * into c from public.billing_catalogue
     where version_grille = v.version_grille and genre = 'module_mission' and code = l ->> 'code';
    if not found then
      raise exception 'MODULE_INCONNU %', l ->> 'code' using errcode = '22023';
    end if;
    v_q := coalesce((l ->> 'quantite')::integer, 1);
    if v_q < 1 or v_q > 20 or (v_q > 1 and not (c.details ? 'unite')) then
      raise exception 'QUANTITE_INVALIDE %', c.code using errcode = '22023';
    end if;
    if (l ->> 'tarif') is distinct from 'deja_fait' and c.statut_offre <> 'disponible' then
      raise exception 'MODULE_INDISPONIBLE %', c.code using errcode = '22023';
    end if;
    v_attendu := case l ->> 'tarif'
      when 'plein'         then public._billing_prix_module_jetons(v.version_grille, c.code, v_q, false)
      when 'reduit'        then case when c.details ? 'prix_reduit_jetons'
                                     then public._billing_prix_module_jetons(v.version_grille, c.code, v_q, true) end
      when 'actualisation' then ceil(public._billing_prix_module_jetons(v.version_grille, c.code, v_q, false)
                                     * case c.details ->> 'nature' when 'rendu' then 1 else 0.5 end)::integer
      when 'deja_fait'     then 0
      when 'inclus'        then case when c.prix_jetons = 0 then 0 end
    end;
    if v_attendu is null or (l ->> 'prix_base_jetons')::integer is distinct from v_attendu then
      raise exception 'PRIX_INCORRECT % (attendu %)', c.code, v_attendu using errcode = '22023';
    end if;
    if coalesce(l ->> 'pack', '') = '' and (l ->> 'prix_jetons')::integer is distinct from v_attendu then
      raise exception 'PRIX_INCORRECT % (forfait hors pack)', c.code using errcode = '22023';
    end if;
    if coalesce(l ->> 'pack', '') <> '' and (l ->> 'tarif') is distinct from 'plein' then
      raise exception 'PACK_SUR_LIGNE_NON_PLEINE %', c.code using errcode = '22023';
    end if;
    if (l ->> 'tarif') is distinct from 'deja_fait' then
      for d in select x from jsonb_array_elements(c.details -> 'dependances') x loop
        if d ->> 'sorte' = 'obligatoire' and not ((d ->> 'code') = any (v_codes)) then
          raise exception 'DEPENDANCE_MANQUANTE % demande %', c.code, d ->> 'code' using errcode = '22023';
        end if;
      end loop;
    end if;
    if exists (select 1 from jsonb_array_elements_text(coalesce(l -> 'depend_de', '[]'::jsonb)) x
                where not (x = any (v_codes))) then
      raise exception 'DEPENDANCE_HORS_DEVIS %', c.code using errcode = '22023';
    end if;
    v_total := v_total + (l ->> 'prix_jetons')::integer;
    v_base := v_base + v_attendu;
  end loop;

  -- Packs : lignes du pack = modules du pack, quantités suffisantes, somme = prix du pack + unités en plus.
  for pk in select distinct e ->> 'pack' as code from jsonb_array_elements(p_devis -> 'lignes') e
             where coalesce(e ->> 'pack', '') <> '' loop
    select * into c from public.billing_catalogue
     where version_grille = v.version_grille and genre = 'pack_mission' and code = pk.code;
    if not found or c.statut_offre <> 'disponible' then
      raise exception 'PACK_INDISPONIBLE %', pk.code using errcode = '22023';
    end if;
    if (select array_agg(e ->> 'code' order by e ->> 'code') from jsonb_array_elements(p_devis -> 'lignes') e
         where e ->> 'pack' = pk.code)
       is distinct from
       (select array_agg(x ->> 'code' order by x ->> 'code') from jsonb_array_elements(c.details -> 'modules') x) then
      raise exception 'PACK_INCOHERENT %', pk.code using errcode = '22023';
    end if;
    select coalesce(sum((e ->> 'prix_jetons')::integer), 0),
           coalesce(sum(case when coalesce((e ->> 'quantite')::integer, 1) > (x ->> 'quantite')::integer
                             then public._billing_prix_module_jetons(v.version_grille, x ->> 'code',
                                    coalesce((e ->> 'quantite')::integer, 1) - (x ->> 'quantite')::integer, false)
                             else 0 end), 0),
           min(coalesce((e ->> 'quantite')::integer, 1) - (x ->> 'quantite')::integer)
      into v_pack, v_reste, v_q
      from jsonb_array_elements(p_devis -> 'lignes') e
      join jsonb_array_elements(c.details -> 'modules') x on x ->> 'code' = e ->> 'code'
     where e ->> 'pack' = pk.code;
    if v_q < 0 or v_pack <> c.prix_jetons + v_reste then
      raise exception 'PRIX_INCORRECT pack % (attendu %)', pk.code, c.prix_jetons + v_reste using errcode = '22023';
    end if;
  end loop;

  if v_total <= 0 or v_total > v_base
     or v_total is distinct from (p_devis ->> 'total_jetons')::integer
     or v_total is distinct from (p_devis ->> 'jetons_max')::integer then
    raise exception 'TOTAL_INCORRECT (lignes %, devis %)', v_total, p_devis ->> 'total_jetons' using errcode = '22023';
  end if;

  insert into public.agent_mission_modules
    (mission_id, user_id, projet_id, version_grille, module_code, quantite, ordre, niveau, origine, tarif, pack_code,
     depend_de, mention_professionnel, prix_base_jetons, prix_jetons)
  select p_mission_id, m.user_id, m.projet_id, v.version_grille, e ->> 'code',
         coalesce((e ->> 'quantite')::integer, 1), (e ->> 'ordre')::integer, (e ->> 'niveau')::integer,
         e ->> 'origine', e ->> 'tarif', nullif(e ->> 'pack', ''),
         array(select jsonb_array_elements_text(coalesce(e -> 'depend_de', '[]'::jsonb))),
         coalesce((e ->> 'mention_professionnel')::boolean, false),
         (e ->> 'prix_base_jetons')::integer, (e ->> 'prix_jetons')::integer
    from jsonb_array_elements(p_devis -> 'lignes') e;

  update public.agent_missions
     set devis = p_devis || jsonb_build_object('jetons_max', v_total),
         cout_estime_jetons = v_total
   where id = p_mission_id;

  return jsonb_build_object('ok', true, 'deja_enregistre', false, 'total_jetons', v_total,
                            'lignes', jsonb_array_length(p_devis -> 'lignes'));
end;
$$;

-- 4.2 Démarre un module (mission réservée, amonts obligatoires livrés).
create or replace function public.mission_module_demarrer(p_module_id uuid, p_job_type text default null, p_job_id uuid default null)
returns public.agent_mission_modules
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.agent_mission_modules;
  m public.agent_missions;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  select * into m from public.agent_missions where id = r.mission_id for update;
  if m.statut not in ('en_cours', 'attente_utilisateur') or m.reservation_id is null then
    raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
  end if;
  if r.statut = 'en_cours' then
    return r;  -- idempotent
  end if;
  if r.statut not in ('devis', 'en_attente', 'attente_utilisateur') then
    raise exception 'MODULE_DEJA_TERMINE %', r.module_code using errcode = '22023';
  end if;
  if exists (select 1 from public.agent_mission_modules a
              where a.mission_id = r.mission_id and a.module_code = any (r.depend_de)
                and a.statut <> 'livre' and a.tarif <> 'deja_fait') then
    raise exception 'AMONT_NON_LIVRE %', r.module_code using errcode = '22023';
  end if;
  update public.agent_mission_modules
     set statut = 'en_cours', demarre_le = coalesce(demarre_le, now()),
         job_type = coalesce(p_job_type, job_type), job_id = coalesce(p_job_id, job_id)
   where id = p_module_id
  returning * into r;
  return r;
end;
$$;

-- 4.3 À appeler DÈS qu'une partie du résultat est montrée à l'utilisateur (chiffres, plan partiel, une image,
--     rapport incomplet) : à partir de là, le module n'est plus remboursable (règle d'Albé).
create or replace function public.mission_module_marquer_visible(p_module_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.agent_mission_modules;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  if r.resultat_visible_le is not null then
    return r.resultat_visible_le;
  end if;
  if r.jetons_rembourses > 0 or r.statut in ('rembourse', 'retire') then
    raise exception 'MODULE_DEJA_REMBOURSE % : son résultat ne doit plus être montré', r.module_code
      using errcode = '22023';
  end if;
  if r.statut in ('devis', 'en_attente') then
    raise exception 'MODULE_NON_DEMARRE %', r.module_code using errcode = '22023';
  end if;
  update public.agent_mission_modules set resultat_visible_le = now() where id = p_module_id
  returning resultat_visible_le into r.resultat_visible_le;
  return r.resultat_visible_le;
end;
$$;

-- 4.4 Termine un module et le règle, selon la règle d'Albé :
--       · 'livre' (artefacts vérifiés fournis) → forfait débité ;
--       · 'echec' ou 'annule' → forfait débité si resultat_visible_le est posé (une partie a été montrée),
--         sinon remboursé (statut 'rembourse') ;
--       · dans les deux derniers cas, les modules qui en dépendent et qui n'ont pas démarré passent en 'retire'
--         et sont remboursés ;
--       · le débit est borné au reste de la réservation (plafond = devis) ; l'excédent éventuel est absorbé.
--     Idempotent : un module déjà réglé est renvoyé tel quel.
create or replace function public.mission_module_terminer(
  p_module_id uuid,
  p_issue text,
  p_artefact_ids uuid[] default '{}',
  p_raison text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r          public.agent_mission_modules;
  m          public.agent_missions;
  v_debit    integer := 0;
  v_perte    integer := 0;
  v_statut   text;
  v_raison   text;
  v_retires  integer := 0;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  if p_issue is null or p_issue not in ('livre', 'echec', 'annule') then
    raise exception 'ISSUE_INVALIDE %', p_issue using errcode = '22023';
  end if;
  select * into r from public.agent_mission_modules where id = p_module_id for update;
  if not found then
    raise exception 'MODULE_INTROUVABLE' using errcode = 'P0002';
  end if;
  if r.regle_le is not null then
    return jsonb_build_object('ok', true, 'deja_regle', true, 'module', r.module_code, 'statut', r.statut,
                              'jetons_debites', r.jetons_debites, 'jetons_rembourses', r.jetons_rembourses);
  end if;
  select * into m from public.agent_missions where id = r.mission_id for update;

  if p_issue = 'livre' then
    if cardinality(coalesce(p_artefact_ids, '{}')) = 0 then
      raise exception 'LIVRE_SANS_ARTEFACT %', r.module_code using errcode = '22023';
    end if;
    if m.reservation_id is null then
      raise exception 'MISSION_NON_RESERVEE' using errcode = '22023';
    end if;
    if r.statut not in ('en_cours', 'attente_utilisateur') and r.tarif <> 'deja_fait' then
      raise exception 'MODULE_NON_DEMARRE %', r.module_code using errcode = '22023';
    end if;
    v_statut := 'livre';
    v_debit := r.prix_jetons;
    v_raison := coalesce(p_raison, 'Livrable livré et vérifié.');
  elsif r.resultat_visible_le is not null then
    v_statut := p_issue;
    v_debit := r.prix_jetons;
    v_raison := coalesce(p_raison || ' — ', '') || 'Une partie du résultat a été montrée : pas de remboursement.';
  else
    v_statut := 'rembourse';
    v_debit := 0;
    v_raison := coalesce(p_raison || ' — ', '') || 'Aucun résultat visible : remboursé.';
  end if;

  if v_debit > 0 then
    if m.reservation_id is null or m.regle_le is not null then
      v_perte := v_debit;  -- rien de réservé (ou déjà réglé) : rien n'est prélevé
      v_debit := 0;
    else
      v_perte := greatest(v_debit - greatest(m.jetons_reserves - m.jetons_consommes, 0), 0);
      v_debit := v_debit - v_perte;
      update public.agent_missions
         set jetons_consommes = jetons_consommes + v_debit,
             jetons_perte_absorbee = jetons_perte_absorbee + v_perte
       where id = m.id;
    end if;
  end if;

  update public.agent_mission_modules
     set statut = v_statut,
         artefact_ids = case when v_statut = 'livre' then p_artefact_ids else artefact_ids end,
         verifie_le = case when v_statut = 'livre' then now() else verifie_le end,
         jetons_debites = v_debit,
         jetons_rembourses = case when v_statut = 'rembourse' and m.reservation_id is not null then prix_jetons else 0 end,
         raison = left(v_raison, 2000),
         termine_le = now(),
         regle_le = now()
   where id = p_module_id
  returning * into r;

  -- Cascade : les modules non démarrés qui dépendent (transitivement) d'un module arrêté sont retirés et remboursés.
  if v_statut <> 'livre' then
    with recursive dep(code) as (
      select mm.module_code from public.agent_mission_modules mm
       where mm.mission_id = r.mission_id and r.module_code = any (mm.depend_de)
      union
      select mm.module_code from public.agent_mission_modules mm
        join dep on dep.code = any (mm.depend_de)
       where mm.mission_id = r.mission_id
    )
    update public.agent_mission_modules mm
       set statut = 'retire',
           jetons_rembourses = case when m.reservation_id is not null then mm.prix_jetons else 0 end,
           raison = format('Dépend de %s, arrêté : non démarré, remboursé.', r.module_code),
           termine_le = now(),
           regle_le = now()
     where mm.mission_id = r.mission_id
       and mm.module_code in (select code from dep)
       and mm.statut in ('devis', 'en_attente')
       and mm.regle_le is null;
    get diagnostics v_retires = row_count;
  end if;

  return jsonb_build_object('ok', true, 'deja_regle', false, 'module', r.module_code, 'statut', r.statut,
                            'jetons_debites', r.jetons_debites, 'jetons_rembourses', r.jetons_rembourses,
                            'perte_absorbee', v_perte, 'dependants_retires', v_retires, 'raison', r.raison);
end;
$$;

-- 4.5 Clôture : règle les modules restants (non démarrés → remboursés ; en cours → débités si un résultat a été
--     visible, remboursés sinon), clôt la mission, puis règle la réservation par agent_mission_regler (débit =
--     least(consommés, réservés), reste rendu). Idempotente.
create or replace function public.mission_carte_cloturer(p_mission_id uuid, p_rapport jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  m        public.agent_missions;
  r        record;
  v_final  text;
  v_regl   jsonb;
  v_recap  jsonb;
begin
  if not public.est_appel_service_role() then
    raise exception 'FORBIDDEN_CLIENT_CALL' using errcode = '42501';
  end if;
  select * into m from public.agent_missions where id = p_mission_id for update;
  if not found then
    raise exception 'MISSION_INTROUVABLE' using errcode = 'P0002';
  end if;
  if m.type <> 'mission_carte' then
    raise exception 'MISSION_PAS_A_LA_CARTE' using errcode = '22023';
  end if;

  for r in select id from public.agent_mission_modules
            where mission_id = p_mission_id and regle_le is null order by ordre loop
    perform public.mission_module_terminer(r.id, 'annule', '{}', 'Mission close avant la fin de ce module');
  end loop;

  select jsonb_build_object(
           'livres', count(*) filter (where statut = 'livre'),
           'debites', coalesce(sum(jetons_debites), 0),
           'rembourses', coalesce(sum(jetons_rembourses), 0),
           'devis', coalesce(sum(prix_jetons), 0),
           'modules', coalesce(jsonb_agg(jsonb_build_object('module', module_code, 'statut', statut,
                                         'jetons_debites', jetons_debites, 'jetons_rembourses', jetons_rembourses,
                                         'raison', raison) order by ordre), '[]'::jsonb))
    into v_recap
    from public.agent_mission_modules where mission_id = p_mission_id;

  if m.statut not in ('terminee', 'budget_atteint', 'echec', 'annulee') then
    v_final := case when m.statut = 'devis' then 'annulee'
                    when (v_recap ->> 'livres')::integer > 0 then 'terminee'
                    else 'echec' end;
    perform public.agent_mission_cloturer(p_mission_id, v_final,
              coalesce(p_rapport, jsonb_build_object('recapitulatif', v_recap)), null);
  end if;
  v_regl := public.agent_mission_regler(p_mission_id);
  return jsonb_build_object('ok', true, 'recapitulatif', v_recap, 'reglement', v_regl);
end;
$$;

-- 4.6 Droits : service_role seulement (les fonctions vérifient aussi est_appel_service_role()).
revoke all on function public.mission_carte_enregistrer_devis(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.mission_module_demarrer(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.mission_module_marquer_visible(uuid) from public, anon, authenticated;
revoke all on function public.mission_module_terminer(uuid, text, uuid[], text) from public, anon, authenticated;
revoke all on function public.mission_carte_cloturer(uuid, jsonb) from public, anon, authenticated;
revoke all on function public._agent_mission_modules_plafond() from public, anon, authenticated;
revoke all on function public._agent_mission_modules_evenement() from public, anon, authenticated;
revoke all on function public._agent_mission_debits_forfait() from public, anon, authenticated;
revoke all on function public._agent_missions_carte_devis() from public, anon, authenticated;
grant execute on function public.mission_carte_enregistrer_devis(uuid, jsonb) to service_role;
grant execute on function public.mission_module_demarrer(uuid, text, uuid) to service_role;
grant execute on function public.mission_module_marquer_visible(uuid) to service_role;
grant execute on function public.mission_module_terminer(uuid, text, uuid[], text) to service_role;
grant execute on function public.mission_carte_cloturer(uuid, jsonb) to service_role;

commit;
