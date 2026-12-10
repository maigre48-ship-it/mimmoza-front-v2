-- MENAGE-1 — Vérification (SELECT seulement) avant / après 20261209090100_menage1_devis_novembre_expires.sql.
-- Aucune donnée personnelle : seulement des comptes.
-- AVANT (09/12/2026) : devis_novembre = 5, marques = 0, avec_resa = 0, jetons = 0, modules = 0, debits = 0,
--   evenements_menage1 = 0.
-- APRÈS : devis_novembre = 0, marques = 5, avec_resa = 0, jetons = 0, modules = 0, debits = 0, evenements_menage1 = 5.
with marque as (
  select 'Ce devis a expiré (plus de 24 h) sans être lancé : clos par le nettoyage MENAGE-1 du 09/12/2026.'::text as t
), visees as (
  select m.* from public.agent_missions m, marque
   where (m.statut = 'devis' and m.cree_le < '2026-12-01 00:00+00')
      or (m.statut = 'annulee' and m.erreur = marque.t)
)
select
  (select count(*) from public.agent_missions where statut = 'devis' and cree_le < '2026-12-01 00:00+00') as devis_novembre,
  (select count(*) from visees, marque where visees.statut = 'annulee' and visees.erreur = marque.t)       as marques,
  (select count(*) from visees where reservation_id is not null)                                           as avec_resa,
  (select coalesce(sum(jetons_reserves + jetons_consommes + jetons_perte_absorbee), 0) from visees)        as jetons,
  (select count(*) from public.agent_mission_modules x join visees v on v.id = x.mission_id)               as modules,
  (select count(*) from public.agent_mission_debits  x join visees v on v.id = x.mission_id)               as debits,
  (select count(*) from public.job_evenements e, marque
    where e.job_type = 'mission' and e.de = 'devis' and e.vers = 'annulee' and e.message = marque.t)       as evenements_menage1;

-- Contrôle financier global, identique AVANT et APRÈS (la migration ne doit rien y changer) :
select (select count(*) from public.credit_transactions) as nb_transactions,
       (select coalesce(sum(current_credits), 0) from public.credit_accounts) as somme_soldes,
       (select count(*) from public.copilot_reservations) as nb_reservations;
