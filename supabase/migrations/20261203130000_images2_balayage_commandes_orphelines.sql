-- =============================================================================
-- IMAGES-2 (03/12/2026) — Remboursement AUTOMATIQUE des commandes d'images jamais transmises à la machine de rendu.
-- -----------------------------------------------------------------------------
-- ÉCRITE, NON APPLIQUÉE. Suppose 20261203120000_images1_rendu_commandes.sql appliquée (sinon : refus explicite).
-- Retour arrière : 20261203130000_images2_balayage_commandes_orphelines_rollback.sql. Rejouable.
-- Testée sur PostgreSQL 16 jetable (bouchon MC-0b) : supabase/tests/rendu_commandes_balayage_lancer.sh.
--
-- Cas visé : jetons réservés (rendu_commande_reserver) mais la fonction commande-image-v1 s'est arrêtée avant de
-- transmettre le travail (coupure, délai dépassé) et PERSONNE ne suit la commande. Jusqu'ici, le remboursement
-- n'avait lieu qu'au premier « suivre » après 10 min (commande.ts, DELAI_ORPHELINE_MS).
--
-- 1. public.rendu_commandes_balayer_orphelines(p_delai, p_max) : pour chaque commande « reservee », SANS référence
--    d'exécutant, NON réglée, créée il y a plus de p_delai (10 min par défaut, jamais moins de 5 min) :
--    rendu_commande_regler(id, 'echec', 0, …) → copilot_refund_credits (remboursement intégral, idempotent).
--    Lignes verrouillées « skip locked » : une confirmation en cours (ligne verrouillée) n'est jamais touchée ; une
--    soumission qui arrive APRÈS le balayage trouve la commande réglée (rendu_commande_soumise renvoie false) et la
--    fonction arrête alors le travail (depotSupabase.marquerSoumise, IMAGES-2). Réservée au service_role.
-- 2. Tâche pg_cron « rendu-commandes-orphelines » toutes les 5 minutes (si l'extension pg_cron est installée ;
--    sinon un avis le dit et rien d'autre ne change). Aucune commande « soumise » n'est touchée : son sort dépend
--    de l'exécutant, relu par la fonction Edge.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.rendu_commandes') is null or to_regprocedure('public.rendu_commande_regler(uuid, text, integer, jsonb, text, numeric)') is null then
    raise exception 'Appliquer d''abord 20261203120000_images1_rendu_commandes.sql (table rendu_commandes absente).';
  end if;
end $$;

create or replace function public.rendu_commandes_balayer_orphelines(p_delai interval default interval '10 minutes', p_max integer default 200)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id  uuid;
  v_n   integer := 0;
  v_r   jsonb;
  v_del interval := greatest(coalesce(p_delai, interval '10 minutes'), interval '5 minutes');
begin
  for v_id in
    select id from public.rendu_commandes
     where statut = 'reservee' and ref_executeur is null and regle_le is null
       and cree_le < now() - v_del
     order by cree_le
     limit greatest(1, least(coalesce(p_max, 200), 1000))
     for update skip locked
  loop
    v_r := public.rendu_commande_regler(v_id, 'echec', 0, '{"images": [], "vues_non_produites": []}'::jsonb,
             'Commande jamais transmise à la machine de rendu.', null);
    if (v_r->>'ok')::boolean and not coalesce((v_r->>'deja_regle')::boolean, false) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

comment on function public.rendu_commandes_balayer_orphelines(interval, integer) is
  'IMAGES-2 : rembourse les commandes d''images réservées mais jamais transmises à la machine de rendu (> 10 min). Renvoie le nombre de commandes remboursées.';

revoke execute on function public.rendu_commandes_balayer_orphelines(interval, integer) from public, anon, authenticated;
grant execute on function public.rendu_commandes_balayer_orphelines(interval, integer) to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- cron.schedule remplace une tâche de même nom : rejouable.
    perform cron.schedule('rendu-commandes-orphelines', '*/5 * * * *',
                          $cron$select public.rendu_commandes_balayer_orphelines()$cron$);
  else
    raise notice 'pg_cron absent : balayage non planifié (appeler public.rendu_commandes_balayer_orphelines() à la main).';
  end if;
end $$;

commit;
