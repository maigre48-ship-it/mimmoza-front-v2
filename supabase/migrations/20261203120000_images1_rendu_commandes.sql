-- =============================================================================
-- IMAGES-1 (03/12/2026) — Commandes d'images de commercialisation : réservation de jetons, règlement au coût réel.
-- -----------------------------------------------------------------------------
-- ÉCRITE, NON APPLIQUÉE. À appliquer d'abord sur une base de préproduction. Retour arrière :
-- 20261203120000_images1_rendu_commandes_rollback.sql. Rejouable (if not exists / create or replace).
-- Testée sur PostgreSQL 16 jetable (bouchon MC-0b de la facturation de production) : supabase/tests/rendu_commandes.test.sql.
--
-- 1. Table public.rendu_commandes : une commande = un devis accepté (vues, ambiance, prix en jetons, exécutant),
--    sa réservation (copilot_reservations), sa référence chez l'exécutant (studio_jobs.id pour le PC d'Albé, id de
--    travail RunPod), son règlement. Lecture par le propriétaire (RLS) ; AUCUNE écriture client : tout passe par les
--    fonctions ci-dessous, réservées au service_role (fonction Edge commande-image-v1).
-- 2. rendu_commande_reserver : réserve les jetons (copilot_reserve_credits) ET crée la commande dans la MÊME
--    transaction (aucune réservation orpheline) ; idempotente par (compte, clé du devis) ; plafond de 2 commandes
--    actives par compte ; solde insuffisant → rien n'est créé ni débité.
-- 3. rendu_commande_soumise : réservée → soumise, avec la référence de l'exécutant.
-- 4. rendu_commande_regler : règlement atomique et idempotent : facture least(demandé, devis, réservé) ;
--    0 → copilot_refund_credits (remboursement intégral), sinon copilot_settle_credits (la différence est rendue).
--    Même schéma que agent_mission_regler (20261030_agent_autonome.sql).
-- Rien d'autre ne change : studio_jobs, ses déclencheurs, le worker et les fonctions de facturation sont intacts.
-- =============================================================================

begin;

create table if not exists public.rendu_commandes (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  conversation_id    text check (conversation_id is null or char_length(conversation_id) <= 200),
  source_travail_id  uuid not null,
  executeur          text not null check (executeur in ('pc_albe', 'runpod')),
  ref_executeur      text check (ref_executeur is null or ref_executeur ~ '^[A-Za-z0-9_-]{1,200}$'),
  vues               jsonb not null check (jsonb_typeof(vues) = 'array' and jsonb_array_length(vues) between 1 and 6),
  ambiance           text not null check (ambiance in ('jour', 'fin_de_journee', 'crepuscule')),
  options            jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object' and octet_length(options::text) < 65536),
  devis              jsonb not null check (jsonb_typeof(devis) = 'object' and octet_length(devis::text) < 16384),
  cle_idempotence    text not null check (char_length(cle_idempotence) between 8 and 200),
  jetons_devis       integer not null check (jetons_devis > 0),
  reservation_id     uuid,
  statut             text not null default 'reservee' check (statut in ('reservee', 'soumise', 'livree', 'echec', 'annulee')),
  jetons_factures    integer check (jetons_factures is null or jetons_factures >= 0),
  jetons_rembourses  integer check (jetons_rembourses is null or jetons_rembourses >= 0),
  cout_estime_eur    numeric(12, 4) check (cout_estime_eur is null or cout_estime_eur >= 0),
  cout_reel_eur      numeric(12, 4) check (cout_reel_eur is null or cout_reel_eur >= 0),
  resultat           jsonb check (resultat is null or (jsonb_typeof(resultat) = 'object' and octet_length(resultat::text) < 65536)),
  erreur             text check (erreur is null or char_length(erreur) <= 2000),
  cree_le            timestamptz not null default now(),
  maj_le             timestamptz not null default now(),
  soumise_le         timestamptz,
  regle_le           timestamptz
);

comment on table public.rendu_commandes is
  'Commandes d''images de commercialisation (IMAGES-1) : devis accepté, réservation de jetons, exécutant, règlement au coût réel.';

create unique index if not exists rendu_commandes_idempotence_uidx on public.rendu_commandes (user_id, cle_idempotence);
create index if not exists rendu_commandes_user_cree_idx on public.rendu_commandes (user_id, cree_le desc);
create index if not exists rendu_commandes_actives_idx on public.rendu_commandes (statut, cree_le) where regle_le is null;

alter table public.rendu_commandes enable row level security;
revoke all on public.rendu_commandes from anon, authenticated;
grant select on public.rendu_commandes to authenticated;
grant all on public.rendu_commandes to service_role;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rendu_commandes'
                  and policyname = 'rendu_commandes_select_proprietaire') then
    create policy rendu_commandes_select_proprietaire on public.rendu_commandes
      for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

create or replace function public._rendu_commandes_maj()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.maj_le := now();
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.rendu_commandes'::regclass and tgname = 'rendu_commandes_maj') then
    create trigger rendu_commandes_maj before update on public.rendu_commandes
      for each row execute function public._rendu_commandes_maj();
  end if;
end $$;

-- ── Réservation + création, une seule transaction ───────────────────────────
create or replace function public.rendu_commande_reserver(
  p_user_id          uuid,
  p_conversation_id  text,
  p_source_travail   uuid,
  p_executeur        text,
  p_vues             jsonb,
  p_ambiance         text,
  p_options          jsonb,
  p_devis            jsonb,
  p_cle              text,
  p_jetons           integer,
  p_cout_estime_eur  numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c        public.rendu_commandes;
  v_id     uuid := gen_random_uuid();
  v_res    uuid;
  v_solde  integer;
  v_actifs integer;
  v_conv   uuid;
begin
  if p_user_id is null or p_jetons is null or p_jetons <= 0 or p_cle is null then
    return jsonb_build_object('ok', false, 'raison', 'invalide');
  end if;
  -- Verrou par compte : deux confirmations simultanées ne passent ni le plafond ni l'idempotence.
  perform pg_advisory_xact_lock(hashtextextended('rendu_commandes:' || p_user_id::text, 0));

  select * into c from public.rendu_commandes where user_id = p_user_id and cle_idempotence = p_cle;
  if found then
    return jsonb_build_object('ok', true, 'deja', true, 'commande_id', c.id, 'statut', c.statut);
  end if;

  select count(*) into v_actifs from public.rendu_commandes
   where user_id = p_user_id and statut in ('reservee', 'soumise');
  if v_actifs >= 2 then
    return jsonb_build_object('ok', false, 'raison', 'plafond');
  end if;

  v_conv := case when p_conversation_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                 then p_conversation_id::uuid end;
  begin
    select r.reservation_id, r.remaining_balance into v_res, v_solde
      from public.copilot_reserve_credits(p_user_id, p_jetons, 'rendu:' || v_id::text, v_conv) r;
  exception when others then
    if sqlerrm = 'INSUFFICIENT_CREDITS' then
      return jsonb_build_object('ok', false, 'raison', 'solde_insuffisant');
    end if;
    raise;
  end;

  insert into public.rendu_commandes (id, user_id, conversation_id, source_travail_id, executeur, vues, ambiance, options,
                                      devis, cle_idempotence, jetons_devis, reservation_id, cout_estime_eur)
  values (v_id, p_user_id, p_conversation_id, p_source_travail, p_executeur, p_vues, p_ambiance, coalesce(p_options, '{}'::jsonb),
          p_devis, p_cle, p_jetons, v_res, p_cout_estime_eur);

  return jsonb_build_object('ok', true, 'deja', false, 'commande_id', v_id, 'reservation_id', v_res, 'solde_restant', v_solde);
end;
$$;

-- ── Soumise à l'exécutant ───────────────────────────────────────────────────
create or replace function public.rendu_commande_soumise(p_id uuid, p_ref text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.rendu_commandes
     set statut = 'soumise', ref_executeur = p_ref, soumise_le = now()
   where id = p_id and statut = 'reservee' and regle_le is null;
  return found;
end;
$$;

-- ── Règlement atomique, idempotent ──────────────────────────────────────────
create or replace function public.rendu_commande_regler(
  p_id              uuid,
  p_statut          text,
  p_jetons          integer,
  p_resultat        jsonb,
  p_erreur          text,
  p_cout_reel_eur   numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c          public.rendu_commandes;
  v_reserve  integer;
  v_final    integer;
begin
  if p_statut not in ('livree', 'echec', 'annulee') then
    return jsonb_build_object('ok', false, 'raison', 'statut_invalide');
  end if;
  select * into c from public.rendu_commandes where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'raison', 'introuvable');
  end if;
  if c.regle_le is not null then
    return jsonb_build_object('ok', true, 'deja_regle', true, 'statut', c.statut,
                              'jetons_factures', c.jetons_factures, 'jetons_rembourses', c.jetons_rembourses);
  end if;

  select amount into v_reserve from public.copilot_reservations
   where id = c.reservation_id and user_id = c.user_id and status = 'reserved'
   for update;

  -- Jamais plus que le devis ni que la réserve ; rien de livré → rien de facturé.
  v_final := case when p_statut = 'livree'
                  then greatest(0, least(coalesce(p_jetons, 0), c.jetons_devis, coalesce(v_reserve, c.jetons_devis)))
                  else 0 end;

  if v_reserve is not null then
    if v_final <= 0 then
      perform public.copilot_refund_credits(c.user_id, c.reservation_id, 'Remboursement commande d''images (rien de livré)');
    else
      perform public.copilot_settle_credits(c.user_id, c.reservation_id, null,
                jsonb_build_object('rendu_commande_id', p_id, 'vues', c.vues), v_final);
    end if;
  end if;

  update public.rendu_commandes
     set statut = case when v_final > 0 then 'livree' when p_statut = 'livree' then 'echec' else p_statut end,
         jetons_factures = v_final,
         jetons_rembourses = coalesce(v_reserve, 0) - v_final,
         resultat = p_resultat,
         erreur = left(p_erreur, 2000),
         cout_reel_eur = p_cout_reel_eur,
         regle_le = now()
   where id = p_id
  returning * into c;

  return jsonb_build_object('ok', true, 'deja_regle', false, 'statut', c.statut,
                            'jetons_factures', c.jetons_factures, 'jetons_rembourses', c.jetons_rembourses);
end;
$$;

revoke execute on function public.rendu_commande_reserver(uuid, text, uuid, text, jsonb, text, jsonb, jsonb, text, integer, numeric) from public, anon, authenticated;
revoke execute on function public.rendu_commande_soumise(uuid, text) from public, anon, authenticated;
revoke execute on function public.rendu_commande_regler(uuid, text, integer, jsonb, text, numeric) from public, anon, authenticated;
revoke execute on function public._rendu_commandes_maj() from public, anon, authenticated;
grant execute on function public.rendu_commande_reserver(uuid, text, uuid, text, jsonb, text, jsonb, jsonb, text, integer, numeric) to service_role;
grant execute on function public.rendu_commande_soumise(uuid, text) to service_role;
grant execute on function public.rendu_commande_regler(uuid, text, integer, jsonb, text, numeric) to service_role;

commit;
