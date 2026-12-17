-- =============================================================================
-- ANALYSE-RAPIDE-SERVEUR-1 — RETOUR ARRIÈRE de la migration 1/2 (supprime cloturer_analyse_rapide_serveur).
-- À NE JOUER qu'après avoir éteint ANALYSE_RAPIDE_CLOTURE_SERVEUR / ANALYSE_RAPIDE_TICKET_OBLIGATOIRE (valuation-engine)
-- et remis le site sur l'ancien chemin (VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR éteint).
-- UN SEUL bloc DO ; gardes : la fonction existe ET la migration 2/2 n'est pas appliquée (authenticated exécute encore
-- refund_quick_analysis) — sinon plus PERSONNE ne pourrait rembourser : rien n'est fait.
-- =============================================================================

do $do$
declare
  v_sig text := 'public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean)';
begin
  perform set_config('lock_timeout', '5s', true);
  if to_regprocedure(v_sig) is null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 retour : cloturer_analyse_rapide_serveur absente (migration non appliquée ?). Rien n''est fait.';
  end if;
  if to_regprocedure('public.refund_quick_analysis(uuid)') is null
     or not has_function_privilege('authenticated', 'public.refund_quick_analysis(uuid)', 'EXECUTE') then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 retour : la migration 2/2 est appliquée (refund_quick_analysis fermée) : faites d''abord son retour arrière. Rien n''est fait.';
  end if;

  drop function public.cloturer_analyse_rapide_serveur(uuid, uuid, boolean);

  if to_regprocedure(v_sig) is not null then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/1 retour : la fonction existe encore. Tout est annulé.';
  end if;
  raise notice 'ANALYSE-RAPIDE-SERVEUR-1/1 retour : cloturer_analyse_rapide_serveur supprimée.';
end;
$do$;
