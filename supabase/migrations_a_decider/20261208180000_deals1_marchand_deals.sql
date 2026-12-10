-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (mise en production n° 17, étape 6.1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- DEALS-BASE-1 — Table public.marchand_deals : deals de l'espace marchand de biens / investisseur en base (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), après la
-- vérification AVANT de 20261208180000_deals1_marchand_deals.verification.sql, puis la vérification APRÈS.
-- Retour arrière : 20261208180000_deals1_marchand_deals.rollback.sql (sauvegarde les lignes avant de supprimer).
--
-- Aujourd'hui (front, branche mpp-integration-15) : tout vit dans le localStorage, clé « u:<userId>:mimmoza.marchand.
-- snapshot.v1 » (marchandSnapshot.store.ts) : deals[] + 5 dictionnaires par deal (rentabiliteByDeal, executionByDeal,
-- sortieByDeal, dueDiligenceByDeal, marcheRisquesByDeal). Cette migration crée la table qui les recevra ; elle
-- ne change rien au front (bascule décrite dans docs/mon-petit-promoteur/DEALS-BASE-1-etude.md).
--
-- Conception : UNE ligne par deal.
--   - deal            : l'objet MarchandDeal tel quel (jsonb), identifiant d'origine « D-<horodatage>-<alea> » gardé
--                       dans client_deal_id (unique par utilisateur → reprise sans doublon par ON CONFLICT DO NOTHING) ;
--   - 5 colonnes jsonb, une par section du snapshot (rentabilite, execution, sortie, due_diligence, marche_risques) :
--     deux onglets qui écrivent deux sections différentes ne s'écrasent pas ;
--   - colonnes GÉNÉRÉES (titre, statut, code_postal, ville, code_commune) tirées de deal : tri / filtre / index sans
--     double saisie, donc sans divergence possible ;
--   - version_schema (format des jsonb, 1 = snapshot v1), revision (+1 à chaque mise à jour, pour la concurrence
--     optimiste côté front), cree_le / maj_le (serveur), maj_client_le (horloge du navigateur), supprime_le (suppression
--     logique : aucune suppression physique par l'API).
-- Accès :
--   - anon : AUCUN privilège (REVOKE ALL explicite : les privilèges par défaut du schéma public lui en donnent) ;
--   - authenticated : SELECT, INSERT, UPDATE seulement (ni DELETE, ni TRUNCATE, ni REFERENCES, ni TRIGGER) ;
--   - RLS : le propriétaire (user_id) voit et modifie ses deals (y compris supprimés, pour les restaurer) ; si
--     organisation_id est renseigné, les membres de l'organisation (owner/admin/member) lisent les deals non supprimés
--     et les owner/admin les modifient — même modèle que public.projects (is_org_member(org, rôles)) ;
--   - déclencheur : user_id, client_deal_id et cree_le immuables ; seul le propriétaire change organisation_id.
-- Rejouable : un second passage ne change rien. Tout est dans une transaction : un contrôle en échec annule tout.
-- =============================================================================
begin;
set local lock_timeout = '5s';

create table if not exists public.marchand_deals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  organisation_id  uuid null references public.organisations (id) on delete set null,
  client_deal_id   text not null,
  deal             jsonb not null,
  rentabilite      jsonb null,
  execution        jsonb null,
  sortie           jsonb null,
  due_diligence    jsonb null,
  marche_risques   jsonb null,
  titre            text generated always as (nullif(btrim(deal ->> 'title'), '')) stored,
  statut           text generated always as (deal ->> 'status') stored,
  code_postal      text generated always as (deal ->> 'zipCode') stored,
  ville            text generated always as (deal ->> 'city') stored,
  code_commune     text generated always as (deal ->> 'codeCommune') stored,
  version_schema   smallint not null default 1,
  revision         integer not null default 1,
  cree_le          timestamptz not null default now(),
  maj_le           timestamptz not null default now(),
  maj_client_le    timestamptz null,
  supprime_le      timestamptz null,
  supprime_par     uuid null,
  constraint marchand_deals_proprietaire_id_uk unique (user_id, client_deal_id),
  constraint marchand_deals_client_id_ck check (length(btrim(client_deal_id)) between 1 and 200),
  constraint marchand_deals_deal_objet_ck check (jsonb_typeof(deal) = 'object' and deal ->> 'id' = client_deal_id),
  constraint marchand_deals_titre_ck check (titre is not null),
  constraint marchand_deals_sections_objet_ck check (
        (rentabilite    is null or jsonb_typeof(rentabilite)    = 'object')
    and (execution      is null or jsonb_typeof(execution)      = 'object')
    and (sortie         is null or jsonb_typeof(sortie)         = 'object')
    and (due_diligence  is null or jsonb_typeof(due_diligence)  = 'object')
    and (marche_risques is null or jsonb_typeof(marche_risques) = 'object')),
  -- garde-fou de taille (le localStorage plafonne vers 5 Mo pour TOUT le site) : 256 Ko pour le deal, 2 Mo par section
  constraint marchand_deals_taille_ck check (
        octet_length(deal::text) <= 262144
    and coalesce(octet_length(rentabilite::text), 0)    <= 2097152
    and coalesce(octet_length(execution::text), 0)      <= 2097152
    and coalesce(octet_length(sortie::text), 0)         <= 2097152
    and coalesce(octet_length(due_diligence::text), 0)  <= 2097152
    and coalesce(octet_length(marche_risques::text), 0) <= 2097152),
  constraint marchand_deals_version_schema_ck check (version_schema >= 1),
  constraint marchand_deals_suppression_ck check ((supprime_le is null) = (supprime_par is null))
);

comment on table public.marchand_deals is
  'DEALS-BASE-1 : deals de l''espace marchand / investisseur (ex-localStorage mimmoza.marchand.snapshot.v1), une ligne par deal ; suppression logique (supprime_le).';
comment on column public.marchand_deals.client_deal_id is 'Identifiant du deal côté front (« D-<horodatage>-<alea> »), = deal->>''id''.';
comment on column public.marchand_deals.revision is 'Incrémentée par le déclencheur à chaque UPDATE : concurrence optimiste (update … where revision = n).';
comment on column public.marchand_deals.version_schema is 'Format des colonnes jsonb : 1 = MarchandSnapshotV1.';

-- index : liste « mes deals » et « deals de mon organisation », triés par date de mise à jour, hors supprimés
create index if not exists marchand_deals_user_maj_idx
  on public.marchand_deals (user_id, maj_le desc) where supprime_le is null;
create index if not exists marchand_deals_org_maj_idx
  on public.marchand_deals (organisation_id, maj_le desc) where organisation_id is not null and supprime_le is null;

-- déclencheur : horodatage, révision, champs immuables
create or replace function public.marchand_deals_avant_ecriture()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    new.cree_le := now();
    new.maj_le := now();
    new.revision := 1;
    if new.supprime_le is not null and new.supprime_par is null then new.supprime_par := new.user_id; end if;
    return new;
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'marchand_deals : user_id est immuable' using errcode = '42501';
  end if;
  if new.client_deal_id is distinct from old.client_deal_id then
    raise exception 'marchand_deals : client_deal_id est immuable' using errcode = '42501';
  end if;
  new.cree_le := old.cree_le;
  if new.organisation_id is distinct from old.organisation_id
     and auth.uid() is not null and auth.uid() is distinct from old.user_id then
    raise exception 'marchand_deals : seul le propriétaire change l''organisation du deal' using errcode = '42501';
  end if;
  if new.supprime_le is not null and old.supprime_le is null then
    new.supprime_par := coalesce(auth.uid(), new.supprime_par, old.user_id);
  elsif new.supprime_le is null then
    new.supprime_par := null;
  end if;
  new.revision := old.revision + 1;
  new.maj_le := now();
  return new;
end
$fn$;
revoke all on function public.marchand_deals_avant_ecriture() from public, anon, authenticated;

drop trigger if exists marchand_deals_avant_ecriture on public.marchand_deals;
create trigger marchand_deals_avant_ecriture
  before insert or update on public.marchand_deals
  for each row execute function public.marchand_deals_avant_ecriture();

-- privilèges : rien pour anon, le strict nécessaire pour authenticated
revoke all on table public.marchand_deals from public, anon, authenticated;
grant select, insert, update on table public.marchand_deals to authenticated;
grant select, insert, update, delete on table public.marchand_deals to service_role;

-- RLS
alter table public.marchand_deals enable row level security;

drop policy if exists marchand_deals_select on public.marchand_deals;
create policy marchand_deals_select on public.marchand_deals
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (organisation_id is not null and supprime_le is null
        and public.is_org_member(organisation_id, array['owner', 'admin', 'member']))
  );

drop policy if exists marchand_deals_insert on public.marchand_deals;
create policy marchand_deals_insert on public.marchand_deals
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (organisation_id is null
         or public.is_org_member(organisation_id, array['owner', 'admin', 'member']))
  );

drop policy if exists marchand_deals_update on public.marchand_deals;
create policy marchand_deals_update on public.marchand_deals
  for update to authenticated
  using (
    user_id = (select auth.uid())
    or (organisation_id is not null and supprime_le is null
        and public.is_org_member(organisation_id, array['owner', 'admin']))
  )
  with check (
    (user_id = (select auth.uid())
     and (organisation_id is null
          or public.is_org_member(organisation_id, array['owner', 'admin', 'member'])))
    or (organisation_id is not null
        and public.is_org_member(organisation_id, array['owner', 'admin']))
  );
-- pas de politique DELETE : la suppression est logique (UPDATE supprime_le), DELETE n'est d'ailleurs pas accordé.

-- contrôles (exception → transaction annulée)
do $chk$
declare
  v_anon int; v_auth text; v_rls boolean; v_pol int;
begin
  select count(*) into v_anon from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'marchand_deals' and grantee in ('anon', 'PUBLIC');
  select string_agg(privilege_type, ',' order by privilege_type) into v_auth from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'marchand_deals' and grantee = 'authenticated';
  select relrowsecurity into v_rls from pg_class where oid = 'public.marchand_deals'::regclass;
  select count(*) into v_pol from pg_policy where polrelid = 'public.marchand_deals'::regclass;
  if v_anon <> 0 then raise exception 'DEALS-BASE-1 : anon / PUBLIC ont encore % privilège(s)', v_anon; end if;
  if v_auth is distinct from 'INSERT,SELECT,UPDATE' then
    raise exception 'DEALS-BASE-1 : privilèges authenticated inattendus : %', v_auth; end if;
  if not v_rls then raise exception 'DEALS-BASE-1 : RLS inactive'; end if;
  if v_pol <> 3 then raise exception 'DEALS-BASE-1 : % politique(s), 3 attendues', v_pol; end if;
end
$chk$;

commit;
