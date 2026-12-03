-- =============================================================================
-- IMAGES-1 — RETOUR ARRIÈRE de 20261203120000_images1_rendu_commandes.sql (non appliquée).
-- Refuse de s'exécuter s'il reste une commande dont la réservation n'est pas réglée : la régler (ou la rembourser)
-- d'abord, sinon des jetons resteraient immobilisés sans trace. Rejouable.
-- =============================================================================
begin;
do $$
begin
  if to_regclass('public.rendu_commandes') is not null then
    if exists (select 1 from public.rendu_commandes where regle_le is null and reservation_id is not null) then
      raise exception 'Commandes d''images non réglées : retour arrière refusé (régler ou rembourser d''abord).';
    end if;
  end if;
end $$;
drop function if exists public.rendu_commande_regler(uuid, text, integer, jsonb, text, numeric);
drop function if exists public.rendu_commande_soumise(uuid, text);
drop function if exists public.rendu_commande_reserver(uuid, text, uuid, text, jsonb, text, jsonb, jsonb, text, integer, numeric);
drop table if exists public.rendu_commandes;
drop function if exists public._rendu_commandes_maj();
commit;
