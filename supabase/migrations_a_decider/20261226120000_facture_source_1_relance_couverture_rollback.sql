-- =============================================================================
-- FACTURE-SOURCE-1 — RETOUR ARRIÈRE (supprime les relances gratuites : table et 2 fonctions).
-- À NE JOUER qu'après avoir éteint COPILOT_RELANCE_COUVERTURE (sinon le code appelle des fonctions absentes : il livre
-- alors normalement, au plein tarif, et écrit « relance gratuite non lue » au journal). Les relances ouvertes sont perdues.
-- UN SEUL bloc DO ; garde : la migration est appliquée — sinon rien n'est fait.
-- =============================================================================

do $do$
begin
  perform set_config('lock_timeout', '5s', true);
  if to_regclass('public.mission_relances_couverture') is null then
    raise exception 'FACTURE-SOURCE-1 retour : table absente (migration non appliquée ?). Rien n''est fait.';
  end if;

  drop function if exists public.mission_module_terminer_relance(uuid, text, uuid[], text);
  drop function if exists public.mission_relance_couverture_ouvrir(uuid, text, text);
  drop table public.mission_relances_couverture;

  if to_regclass('public.mission_relances_couverture') is not null
     or to_regprocedure('public.mission_module_terminer_relance(uuid, text, uuid[], text)') is not null
     or to_regprocedure('public.mission_relance_couverture_ouvrir(uuid, text, text)') is not null then
    raise exception 'FACTURE-SOURCE-1 retour : un objet existe encore. Tout est annulé.';
  end if;
  raise notice 'FACTURE-SOURCE-1 retour : relances gratuites supprimées.';
end;
$do$;
