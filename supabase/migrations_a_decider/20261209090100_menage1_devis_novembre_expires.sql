-- [APPLIQUÉE EN PRODUCTION] le 10/12/2026 (MENAGE-1, après la mise en production n° 18, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- MENAGE-1 — Clôture des 5 devis de mission de novembre restés ouverts (À DÉCIDER).
-- -----------------------------------------------------------------------------
-- Hors de supabase/migrations : à appliquer UNE FOIS par l'éditeur SQL de Supabase (jamais db push).
-- Vérification AVANT / APRÈS : 20261209090100_menage1_devis_novembre_expires.verification.sql.
-- Retour arrière : 20261209090100_menage1_devis_novembre_expires.rollback.sql.
--
-- Constat (lecture seule de la production, 09/12/2026) : public.agent_missions contient 5 missions au statut 'devis'
-- créées les 03/11, 05/11 et 23/11/2026 (2 utilisateurs ; types prospection_fonciere ×3, faisabilite, conception).
-- Un devis n'est valable que 24 h : ils ne peuvent plus être lancés. Pour chacun : reservation_id null,
-- jetons_reserves = jetons_consommes = jetons_perte_absorbee = 0, regle_le null, jamais démarré, aucun module
-- (agent_mission_modules), aucun débit (agent_mission_debits), aucune réservation copilote ni transaction de crédit
-- qui le cite, aucun journal, aucun événement, aucune pièce liée.
--
-- Statut choisi : 'annulee'. Il n'existe pas de statut « expiré » (contrainte agent_missions_statut_check :
-- devis, en_attente, en_cours, attente_utilisateur, terminee, budget_atteint, echec, annulee) ; 'annulee' est déjà
-- le statut final d'un devis clos sans être lancé (mission_carte_cloturer : devis → annulee ; veille proactive
-- désactivée : devis → annulee). L'interface n'affiche pas « erreur » pour une mission annulée.
--
-- AUCUN mouvement de jetons : la migration ne fait qu'un UPDATE de statut, erreur et termine_le ; elle n'appelle ni
-- agent_mission_cloturer, ni agent_mission_regler, ni aucune fonction de crédit. Déclencheurs concernés :
--   · agent_missions_a_proteger : autorise devis → annulee, met maj_le à jour ;
--   · agent_missions_b_plafond / agent_missions_c_carte_devis : sans effet (statut cible non actif) ;
--   · agent_missions_d_evenements : ajoute 1 ligne d'historique par mission dans job_evenements (devis → annulee).
-- Contrôles : exactement 5 lignes visées, toutes sans réservation ni jeton ni module ni débit ; sinon exception,
-- rien n'est gardé. Rejouable : un second passage ne trouve plus de devis de novembre et ne fait rien.
-- =============================================================================
begin;
set local lock_timeout = '5s';

do $$
declare
  c_marque constant text := 'Ce devis a expiré (plus de 24 h) sans être lancé : clos par le nettoyage MENAGE-1 du 09/12/2026.';
  n_vises  integer;
  n_maj    integer;
begin
  select count(*) into n_vises
    from public.agent_missions m
   where m.statut = 'devis' and m.cree_le < '2026-12-01 00:00+00';

  if n_vises = 0 then
    raise notice 'MENAGE-1 : aucun devis de novembre ouvert, rien à faire (déjà appliqué ?).';
    return;
  end if;
  if n_vises <> 5 then
    raise exception 'MENAGE-1 : % devis de novembre ouverts (5 attendus) : relire la vérification avant d''appliquer.', n_vises;
  end if;

  if exists (
    select 1 from public.agent_missions m
     where m.statut = 'devis' and m.cree_le < '2026-12-01 00:00+00'
       and (m.reservation_id is not null or m.jetons_reserves <> 0 or m.jetons_consommes <> 0
            or m.jetons_perte_absorbee <> 0 or m.regle_le is not null or m.demarre_le is not null
            or exists (select 1 from public.agent_mission_modules x where x.mission_id = m.id)
            or exists (select 1 from public.agent_mission_debits  x where x.mission_id = m.id))
  ) then
    raise exception 'MENAGE-1 : un devis visé porte une réservation, des jetons, un module ou un débit : rien n''est changé.';
  end if;

  update public.agent_missions m
     set statut = 'annulee',
         erreur = c_marque,
         termine_le = now()
   where m.statut = 'devis' and m.cree_le < '2026-12-01 00:00+00'
     and m.reservation_id is null;
  get diagnostics n_maj = row_count;
  if n_maj <> 5 then
    raise exception 'MENAGE-1 : % ligne(s) modifiée(s) au lieu de 5, rien n''est gardé.', n_maj;
  end if;
  raise notice 'MENAGE-1 : 5 devis de novembre clos (annulee), sans mouvement de jetons.';
end $$;

commit;
