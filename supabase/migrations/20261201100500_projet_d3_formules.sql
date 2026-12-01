-- =============================================================================
-- D-3 — Formule « basic » par défaut + attribution manuelle journalisée (décision d'Albé du 30/11)
-- -----------------------------------------------------------------------------
-- Décision : formule basic par défaut ; Pro attribué à la main par une RPC admin JOURNALISÉE ; Stripe
-- plus tard. Voir DECISIONS-A-PRENDRE.md (D-3, option b) et audit/SECURITE-COUTS.md (R2).
--
-- Schéma réel lu le 01/12/2026 :
--   billing_profiles(user_id pk → auth.users, plan_code text NOT NULL DEFAULT 'free', subscription_status,
--   stripe_*…, is_admin bool) ; RLS : SELECT de son propre profil seulement (aucune écriture client).
--   13 profils, tous plan_code = 'pro' / subscription_status = 'active', aucun abonnement Stripe.
--   formule_active() et getUserPlan (copilot-chat) traduisent tout code inconnu (free, basic, NULL…) en
--   « basique » : 'basic' est donc compris partout sans changer le code.
--   Admin : is_current_user_admin() (table admin_users, 1 ligne active).
--
-- Ce que fait cette migration :
--   1. plan_code a pour défaut 'basic' (au lieu de 'free') : seuls les NOUVEAUX profils sont concernés ;
--   2. table admin_formules_journal (insertion seule, lecture admin) ;
--   3. RPC admin_attribuer_formule(p_user_id, p_formule, p_motif) : admin seulement, journalisée.
--
-- Ce qu'elle NE fait PAS : aucun compte existant n'est rétrogradé. La requête de rétrogradation, à lancer
-- seulement si Albé le décide, est dans supabase/scripts/projet_d3_retrogradation_optionnelle.sql.
-- Rejouable, ajouts seulement (le changement de DÉFAUT ne modifie aucune ligne).
-- =============================================================================

-- ── 1. Défaut des nouveaux profils ──────────────────────────────────────────
alter table public.billing_profiles alter column plan_code set default 'basic';

-- ── 2. Journal des attributions ─────────────────────────────────────────────
create table if not exists public.admin_formules_journal (
  id                bigint generated always as identity primary key,
  admin_id          uuid references auth.users(id) on delete set null,
  acteur            text not null default 'rpc' check (acteur in ('rpc', 'sql', 'stripe')),
  user_id           uuid not null references auth.users(id) on delete cascade,
  ancienne_formule  text,
  nouvelle_formule  text not null,
  ancien_statut     text,
  nouveau_statut    text,
  motif             text not null check (char_length(motif) between 3 and 500),
  cree_le           timestamptz not null default now()
);
create index if not exists admin_formules_journal_user_idx on public.admin_formules_journal (user_id, cree_le desc);
create index if not exists admin_formules_journal_admin_idx on public.admin_formules_journal (admin_id);

create or replace function public._admin_formules_journal_figer()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' and current_user in ('service_role', 'postgres', 'supabase_admin') then
    return old;
  end if;
  if tg_op = 'UPDATE'
     and (to_jsonb(new) - 'admin_id') = (to_jsonb(old) - 'admin_id') and new.admin_id is null then
    return new;  -- ON DELETE SET NULL de l'admin
  end if;
  raise exception 'Le journal des formules ne se modifie pas.' using errcode = '22023', hint = 'journal_fige';
end;
$$;
drop trigger if exists admin_formules_journal_figer on public.admin_formules_journal;
create trigger admin_formules_journal_figer
  before update or delete on public.admin_formules_journal
  for each row execute function public._admin_formules_journal_figer();

alter table public.admin_formules_journal enable row level security;
revoke all on public.admin_formules_journal from anon, authenticated;
grant select on public.admin_formules_journal to authenticated;
grant all on public.admin_formules_journal to service_role;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'admin_formules_journal'
                   and policyname = 'admin_formules_journal_select_admin') then
    create policy admin_formules_journal_select_admin on public.admin_formules_journal
      for select to authenticated using ((select public.is_current_user_admin()));
  end if;
end $$;

-- ── 3. RPC d'attribution ────────────────────────────────────────────────────
-- Formules admises : basic | starter (= Avancé) | pro | proplus — les codes lus par formule_active().
-- Un profil rattaché à un abonnement Stripe n'est pas modifié à la main (le webhook en est la source).
create or replace function public.admin_attribuer_formule(p_user_id uuid, p_formule text, p_motif text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin    uuid := auth.uid();
  v_formule  text := lower(btrim(coalesce(p_formule, '')));
  v_motif    text := btrim(coalesce(p_motif, ''));
  v_ancien   record;
  v_statut   text;
begin
  if v_admin is null or not public.is_current_user_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  if v_formule not in ('basic', 'starter', 'pro', 'proplus') then
    raise exception 'Formule inconnue : % (basic, starter, pro, proplus).', p_formule using errcode = '22023';
  end if;
  if char_length(v_motif) < 3 or char_length(v_motif) > 500 then
    raise exception 'Motif obligatoire (3 à 500 caractères).' using errcode = '22023';
  end if;
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'Compte introuvable.' using errcode = '22023';
  end if;

  v_statut := case when v_formule = 'basic' then null else 'active' end;

  select bp.plan_code, bp.subscription_status, bp.stripe_subscription_id
    into v_ancien
    from public.billing_profiles bp where bp.user_id = p_user_id
    for update;

  if found then
    if v_ancien.stripe_subscription_id is not null then
      raise exception 'Ce compte a un abonnement Stripe : la formule suit l''abonnement.'
        using errcode = '22023', hint = 'formule_stripe';
    end if;
    update public.billing_profiles
       set plan_code = v_formule, subscription_status = v_statut
     where user_id = p_user_id;
  else
    insert into public.billing_profiles (user_id, plan_code, subscription_status)
    values (p_user_id, v_formule, v_statut);
  end if;

  insert into public.admin_formules_journal
    (admin_id, acteur, user_id, ancienne_formule, nouvelle_formule, ancien_statut, nouveau_statut, motif)
  values (v_admin, 'rpc', p_user_id, v_ancien.plan_code, v_formule, v_ancien.subscription_status, v_statut, v_motif);

  return jsonb_build_object(
    'user_id', p_user_id,
    'ancienne_formule', v_ancien.plan_code,
    'nouvelle_formule', v_formule,
    'statut', v_statut,
    'formule_active', public.formule_active(p_user_id));
end;
$$;

revoke all on function public.admin_attribuer_formule(uuid, text, text) from public, anon;
grant execute on function public.admin_attribuer_formule(uuid, text, text) to authenticated;

comment on function public.admin_attribuer_formule(uuid, text, text) is
  'D-3 : attribution manuelle d''une formule par un admin (is_current_user_admin), journalisée dans admin_formules_journal.';
