-- =============================================================================
-- ANALYSE-RAPIDE-SERVEUR-1 — RETOUR ARRIÈRE de la migration 2/2 : rend EXECUTE à authenticated sur
-- public.refund_quick_analysis(uuid) (ACL du 17/12/2026 : postgres, authenticated, service_role ; ni anon ni PUBLIC).
-- À jouer si l'on remet le site sur l'ancien chemin (VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR éteint).
-- UN SEUL bloc DO ; garde : authenticated ne doit pas déjà avoir EXECUTE, sinon rien n'est fait.
-- =============================================================================

do $do$
declare
  v_ref text := 'public.refund_quick_analysis(uuid)';
begin
  perform set_config('lock_timeout', '5s', true);
  if to_regprocedure(v_ref) is null or has_function_privilege('authenticated', v_ref, 'EXECUTE') then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 retour : refund_quick_analysis absente ou déjà exécutable par authenticated (migration non appliquée ?). Rien n''est fait.';
  end if;

  grant execute on function public.refund_quick_analysis(uuid) to authenticated;

  if not has_function_privilege('authenticated', v_ref, 'EXECUTE') then
    raise exception 'ANALYSE-RAPIDE-SERVEUR-1/2 retour : authenticated n''a pas retrouvé EXECUTE. Tout est annulé.';
  end if;
  raise notice 'ANALYSE-RAPIDE-SERVEUR-1/2 retour : EXECUTE rendu à authenticated sur refund_quick_analysis.';
end;
$do$;
