-- =============================================================================
-- MC-0b — Rapprochement FACULTATIF de billing_profiles.token_balance (colonne OBSOLÈTE)
-- =============================================================================
-- NE PAS EXÉCUTER sans décision d'Albé. Écrit le 01/12/2026, jamais lancé.
-- Seul effet : recopier credit_accounts.current_credits (source de vérité) dans
-- l'ancienne colonne billing_profiles.token_balance, pour que l'historique ne montre
-- plus deux valeurs différentes. credit_accounts N'EST PAS modifié.
-- Aucun code ne lit plus token_balance après MC-0b : ce script est cosmétique.
-- Par défaut il se termine par ROLLBACK (essai à blanc) : remplacer la dernière
-- ligne par COMMIT pour l'appliquer.
-- =============================================================================
begin;

-- 1. Avant : comptages seulement
select count(*)                                                   as comptes,
       count(*) filter (where bp.token_balance <> ca.current_credits) as a_realigner,
       sum(bp.token_balance)                                      as somme_token_balance_avant,
       sum(ca.current_credits)                                    as somme_credit_accounts
  from public.billing_profiles bp
  join public.credit_accounts ca on ca.user_id = bp.user_id;

-- 2. Réalignement (token_balance ≥ 0 par contrainte : un solde négatif serait ramené à 0)
update public.billing_profiles bp
   set token_balance = greatest(ca.current_credits, 0)
  from public.credit_accounts ca
 where ca.user_id = bp.user_id
   and bp.token_balance is distinct from greatest(ca.current_credits, 0);

-- 3. Après : doit afficher a_realigner = 0 et deux sommes égales
select count(*) filter (where bp.token_balance <> greatest(ca.current_credits, 0)) as a_realigner,
       sum(bp.token_balance)   as somme_token_balance_apres,
       sum(ca.current_credits) as somme_credit_accounts
  from public.billing_profiles bp
  join public.credit_accounts ca on ca.user_id = bp.user_id;

rollback;   -- ← remplacer par COMMIT pour appliquer
