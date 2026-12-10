-- =============================================================================
-- BILAN-BASE-1 — Table public.promoteur_bilan_etudes : hypothèses des études de la page « Bilan promoteur » en base
-- (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push), après la
-- vérification AVANT de 20261209210000_bilanbase1_promoteur_bilan_etudes.verification.sql, puis la vérification APRÈS.
-- Retour arrière : 20261209210000_bilanbase1_promoteur_bilan_etudes.rollback.sql (sauvegarde les lignes avant de
-- supprimer).
--
-- Aujourd'hui (front, branche bilan-bascule-3) : tout vit dans le localStorage, clés « u:<userId>:mimmoza.bilan.
-- assumptions.<étude> » (JSON de l'objet `ass` de BilanPromoteurPage.tsx, avec base_prix / base_prix_a_confirmer /
-- base_prix_confirmee_le / tva_lots depuis BILAN-BASCULE-3) et « u:<userId>:mimmoza.bilan.fonds_propres_eur.<étude> ».
-- Cette migration crée la table qui les recevra ; le front ne l'utilise que si VITE_BILAN_ETUDES_EN_BASE=1
-- (journal docs/mon-petit-promoteur/BILAN-BASE-1-journal.md).
--
-- Conception : UNE ligne par (utilisateur, étude).
--   - client_etude_id   : identifiant d'étude du front (paramètre ?study=), texte, unique par utilisateur → reprise
--                         sans doublon par ON CONFLICT DO NOTHING ; pas de clé étrangère vers promoteur_studies (une
--                         étude peut n'exister que dans le navigateur) ;
--   - hypotheses        : l'objet tel quel (jsonb) — base_prix et sa confirmation y voyagent sans transformation ;
--   - fonds_propres_eur : champ « Fonds propres (€) », null = non saisi (> 0 sinon, même règle que le front) ;
--   - base_prix         : colonne GÉNÉRÉE (hypotheses ->> 'base_prix'), pour lire / filtrer sans double saisie ;
--   - version_schema (format du jsonb, 1 = objet de BILAN-BASCULE-3), revision (+1 à chaque mise à jour : concurrence
--     optimiste « update … where revision = n »), cree_le / maj_le (serveur), maj_client_le (horloge du navigateur).
-- Accès :
--   - anon : AUCUN privilège (REVOKE ALL explicite : les privilèges par défaut du schéma public lui en donnent) ;
--   - authenticated : SELECT, INSERT, UPDATE seulement (ni DELETE, ni TRUNCATE, ni REFERENCES, ni TRIGGER) ;
--   - RLS : chaque utilisateur ne voit et ne modifie QUE ses lignes (user_id = auth.uid()) ; pas d'organisation ;
--   - déclencheur : user_id, client_etude_id et cree_le immuables ; revision et maj_le posés par le serveur.
-- Rejouable : un second passage ne change rien. Tout est dans une transaction : un contrôle en échec annule tout.
-- =============================================================================
begin;
set local lock_timeout = '5s';

create table if not exists public.promoteur_bilan_etudes (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_etude_id   text not null,
  hypotheses        jsonb not null,
  fonds_propres_eur numeric(16, 2) null,
  base_prix         text generated always as (hypotheses ->> 'base_prix') stored,
  version_schema    smallint not null default 1,
  revision          integer not null default 1,
  cree_le           timestamptz not null default now(),
  maj_le            timestamptz not null default now(),
  maj_client_le     timestamptz null,
  constraint promoteur_bilan_etudes_proprietaire_etude_uk unique (user_id, client_etude_id),
  constraint promoteur_bilan_etudes_client_id_ck check (length(btrim(client_etude_id)) between 1 and 200),
  constraint promoteur_bilan_etudes_hypotheses_objet_ck check (jsonb_typeof(hypotheses) = 'object'),
  -- garde-fou de taille : l'objet de la page pèse quelques Ko ; 256 Ko laisse une large marge
  constraint promoteur_bilan_etudes_taille_ck check (octet_length(hypotheses::text) <= 262144),
  constraint promoteur_bilan_etudes_fonds_propres_ck check (fonds_propres_eur is null or fonds_propres_eur > 0),
  constraint promoteur_bilan_etudes_version_schema_ck check (version_schema >= 1)
);

comment on table public.promoteur_bilan_etudes is
  'BILAN-BASE-1 : hypothèses des études de la page Bilan promoteur (ex-localStorage mimmoza.bilan.assumptions.<étude> et mimmoza.bilan.fonds_propres_eur.<étude>), une ligne par utilisateur et par étude.';
comment on column public.promoteur_bilan_etudes.client_etude_id is 'Identifiant de l''étude côté front (paramètre ?study=).';
comment on column public.promoteur_bilan_etudes.hypotheses is 'Objet des hypothèses tel qu''enregistré par la page (base_prix, base_prix_a_confirmer, base_prix_confirmee_le, tva_lots compris).';
comment on column public.promoteur_bilan_etudes.revision is 'Incrémentée par le déclencheur à chaque UPDATE : concurrence optimiste (update … where revision = n).';
comment on column public.promoteur_bilan_etudes.version_schema is 'Format de hypotheses : 1 = objet de BilanPromoteurPage (BILAN-BASCULE-3).';

-- index : « mes études », triées par date de mise à jour (l'unicité couvre déjà la lecture d'une étude)
create index if not exists promoteur_bilan_etudes_user_maj_idx
  on public.promoteur_bilan_etudes (user_id, maj_le desc);

-- déclencheur : horodatage, révision, champs immuables
create or replace function public.promoteur_bilan_etudes_avant_ecriture()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    new.cree_le := now();
    new.maj_le := now();
    new.revision := 1;
    return new;
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'promoteur_bilan_etudes : user_id est immuable' using errcode = '42501';
  end if;
  if new.client_etude_id is distinct from old.client_etude_id then
    raise exception 'promoteur_bilan_etudes : client_etude_id est immuable' using errcode = '42501';
  end if;
  new.cree_le := old.cree_le;
  new.revision := old.revision + 1;
  new.maj_le := now();
  return new;
end
$fn$;
revoke all on function public.promoteur_bilan_etudes_avant_ecriture() from public, anon, authenticated;

drop trigger if exists promoteur_bilan_etudes_avant_ecriture on public.promoteur_bilan_etudes;
create trigger promoteur_bilan_etudes_avant_ecriture
  before insert or update on public.promoteur_bilan_etudes
  for each row execute function public.promoteur_bilan_etudes_avant_ecriture();

-- privilèges : rien pour anon, le strict nécessaire pour authenticated
revoke all on table public.promoteur_bilan_etudes from public, anon, authenticated;
grant select, insert, update on table public.promoteur_bilan_etudes to authenticated;
grant select, insert, update, delete on table public.promoteur_bilan_etudes to service_role;

-- RLS : propriétaire seulement
alter table public.promoteur_bilan_etudes enable row level security;

drop policy if exists promoteur_bilan_etudes_select on public.promoteur_bilan_etudes;
create policy promoteur_bilan_etudes_select on public.promoteur_bilan_etudes
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists promoteur_bilan_etudes_insert on public.promoteur_bilan_etudes;
create policy promoteur_bilan_etudes_insert on public.promoteur_bilan_etudes
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists promoteur_bilan_etudes_update on public.promoteur_bilan_etudes;
create policy promoteur_bilan_etudes_update on public.promoteur_bilan_etudes
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- pas de politique de suppression : DELETE n'est pas accordé (décision à prendre, voir le journal).

-- contrôles (exception → transaction annulée)
do $chk$
declare
  v_anon int; v_auth text; v_rls boolean; v_pol int;
begin
  select count(*) into v_anon from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'promoteur_bilan_etudes' and grantee in ('anon', 'PUBLIC');
  select string_agg(privilege_type, ',' order by privilege_type) into v_auth from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'promoteur_bilan_etudes' and grantee = 'authenticated';
  select relrowsecurity into v_rls from pg_class where oid = 'public.promoteur_bilan_etudes'::regclass;
  select count(*) into v_pol from pg_policy where polrelid = 'public.promoteur_bilan_etudes'::regclass;
  if v_anon <> 0 then raise exception 'BILAN-BASE-1 : anon / PUBLIC ont encore % privilège(s)', v_anon; end if;
  if v_auth is distinct from 'INSERT,SELECT,UPDATE' then
    raise exception 'BILAN-BASE-1 : privilèges authenticated inattendus : %', v_auth; end if;
  if not v_rls then raise exception 'BILAN-BASE-1 : RLS inactive'; end if;
  if v_pol <> 3 then raise exception 'BILAN-BASE-1 : % politique(s), 3 attendues', v_pol; end if;
end
$chk$;

commit;
