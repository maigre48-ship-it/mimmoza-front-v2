-- =============================================================================
-- D-3 — Rétrogradation OPTIONNELLE des comptes existants en « basic »
-- -----------------------------------------------------------------------------
-- NE PAS LANCER SANS DÉCISION D'ALBÉ. Aucun agent ne l'a exécutée.
-- Prérequis : migration 20261201100500_projet_d3_formules.sql appliquée.
-- État lu le 01/12/2026 : 13 profils en plan_code = 'pro' / 'active', dont 0 avec abonnement Stripe.
--
-- Mode d'emploi (éditeur SQL Supabase, rôle postgres) :
--   1. Remplacer la liste « comptes_gardes » par les user_id (uuid) des comptes qui GARDENT leur formule
--      pendant la phase de test (au moins le compte admin). Ne jamais mettre d'e-mail dans ce fichier.
--   2. Lancer d'abord le bloc APERÇU (lecture seule) : il donne le nombre de comptes concernés.
--   3. Lancer le bloc RÉTROGRADATION : une seule transaction, chaque changement est journalisé.
-- Retour arrière : le journal garde ancienne_formule / ancien_statut ; voir le bloc RETOUR en bas.
-- =============================================================================

-- ── APERÇU (lecture seule) ──────────────────────────────────────────────────
with comptes_gardes(user_id) as (
  values ('00000000-0000-0000-0000-000000000000'::uuid)   -- ← remplacer
)
select count(*) as comptes_a_retrograder
from public.billing_profiles bp
where bp.plan_code <> 'basic'
  and bp.stripe_subscription_id is null
  and bp.user_id not in (select user_id from comptes_gardes);

-- ── RÉTROGRADATION ──────────────────────────────────────────────────────────
begin;
with comptes_gardes(user_id) as (
  values ('00000000-0000-0000-0000-000000000000'::uuid)   -- ← remplacer (même liste)
),
cibles as (
  select bp.user_id, bp.plan_code, bp.subscription_status
  from public.billing_profiles bp
  where bp.plan_code <> 'basic'
    and bp.stripe_subscription_id is null
    and bp.user_id not in (select user_id from comptes_gardes)
  for update
),
journal as (
  insert into public.admin_formules_journal
    (admin_id, acteur, user_id, ancienne_formule, nouvelle_formule, ancien_statut, nouveau_statut, motif)
  select null, 'sql', c.user_id, c.plan_code, 'basic', c.subscription_status, null,
         'D-3 : retour à basic par défaut (décision d''Albé)'
  from cibles c
  returning user_id
)
update public.billing_profiles bp
   set plan_code = 'basic', subscription_status = null
  from journal j
 where bp.user_id = j.user_id;
-- Vérifier le nombre de lignes annoncé, puis :
commit;   -- ou rollback;

-- ── RETOUR (si besoin) : remet la formule d'avant pour les lignes de cette opération ─
-- update public.billing_profiles bp
--    set plan_code = j.ancienne_formule, subscription_status = j.ancien_statut
--   from public.admin_formules_journal j
--  where j.user_id = bp.user_id and j.acteur = 'sql'
--    and j.motif = 'D-3 : retour à basic par défaut (décision d''Albé)';
