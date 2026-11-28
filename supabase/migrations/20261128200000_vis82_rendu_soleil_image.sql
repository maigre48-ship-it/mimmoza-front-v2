-- VIS-82 (28/11/2026) — images PREMIUM en path tracing et SOLEIL RÉEL (Sun & Sky géolocalisé).
-- À VALIDER PAR ALBÉ AVANT APPLICATION. Écrite par l'agent VIS-82, NON appliquée.
--
-- Base : la fonction de 20261128190000_vis77_visite_nuit_option.sql (VIS-77, option `nuit` de la visite 360°), qui
-- n'était PAS encore appliquée sur la base le 28/11 à 19 h UTC : appliquer VIS-77 AVANT celle-ci, ou celle-ci seule
-- (elle contient VIS-77). Si une autre migration (VIS-83, VIS-84…) recrée _studio_job_options_valides entre-temps,
-- REBASER cette fonction sur la dernière version (CREATE OR REPLACE remplace tout le corps).
--
-- Ajouts (rien n'est retiré, aucune valeur existante n'est refusée) :
--   image : `rendu`  = 'lumen' | 'path_tracing'   (absent : inchangé — path tracer de la qualité, 1 024 éch. en finale)
--           `soleil` = 'auto' | 'AAAA-MM-JJTHH:MM' (absent : inchangé — soleil placé par l'ambiance)
--   film  : `soleil` = idem (lu par le worker une fois relancé avec le code VIS-82 ; sans lui, refusé par le worker)
-- Le worker (worker/src/options.ts) doit ACCEPTER ces clés : tant qu'il tourne avec l'ancien code, une option
-- `rendu`/`soleil` serait refusée par lui avec un message lisible (« option inconnue »), jamais ignorée.

CREATE OR REPLACE FUNCTION public._studio_soleil_valide(p_soleil jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p_soleil is null
      or (jsonb_typeof(p_soleil) = 'string'
          and (p_soleil #>> '{}' = 'auto'
               -- forme seulement ; le jour du calendrier (30/02…) est vérifié par le worker, avec un message lisible
               or (p_soleil #>> '{}') ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$'));
$function$;

CREATE OR REPLACE FUNCTION public._studio_job_options_valides(p_type text, p_options jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when jsonb_typeof(p_options) is distinct from 'object' then false
    when p_type = 'film' then
          (select coalesce(bool_and(k in ('duree_s', 'ambiance', 'format', 'interieurs', 'musique', 'qualite', 'soleil', 'scenario')), true)
             from jsonb_object_keys(p_options) as k)
      and coalesce(p_options->>'duree_s', '60') in ('30', '60', '90')
      and coalesce(p_options->>'ambiance', 'jour') in ('jour', 'fin_de_journee', 'nuit')
      and coalesce(p_options->>'format', '16:9') in ('16:9', '9:16')
      and coalesce(jsonb_typeof(p_options->'interieurs'), 'boolean') = 'boolean'
      and coalesce(jsonb_typeof(p_options->'musique'), 'boolean') = 'boolean'
      and coalesce(p_options->>'qualite', 'finale') in ('finale', 'apercu')
      and public._studio_soleil_valide(p_options->'soleil')
      -- VIS-46 conservé : option `scenario` du film (20261125120000), à ne pas perdre en recréant la fonction
      and (p_options->'scenario' is null or public._studio_scenario_film_valide(p_options->'scenario'))
    when p_type = 'visite360' then
          (select coalesce(bool_and(k in ('ambiance', 'interieurs', 'resolution', 'qualite', 'nuit')), true)
             from jsonb_object_keys(p_options) as k)
      and coalesce(p_options->>'ambiance', 'jour') in ('jour', 'fin_de_journee', 'nuit')
      and coalesce(jsonb_typeof(p_options->'interieurs'), 'boolean') = 'boolean'
      and coalesce(p_options->>'resolution', '6k') in ('6k', '8k')
      and coalesce(p_options->>'qualite', 'finale') in ('finale', 'apercu')
      and coalesce(jsonb_typeof(p_options->'nuit'), 'boolean') = 'boolean'
    when p_type = 'image' then
          (select coalesce(bool_and(k in ('vues', 'pack', 'ambiance', 'qualite', 'fond', 'photo_rue', 'photo_client', 'calage_client', 'masque_existant', 'existant', 'livraison', 'rendu', 'soleil')), true)
             from jsonb_object_keys(p_options) as k)
      and coalesce(p_options->>'ambiance', 'jour') in ('jour', 'fin_de_journee', 'crepuscule')
      and coalesce(p_options->>'qualite', 'finale') in ('finale', 'apercu')
      and (
        p_options->'vues' is null
        or case when jsonb_typeof(p_options->'vues') is distinct from 'array' then false else (
          jsonb_array_length(p_options->'vues') between 1 and 6
          and (select bool_and(jsonb_typeof(v) = 'string'
                               and v #>> '{}' in ('trois_quarts_gauche', 'trois_quarts_droite', 'face', 'angle_rue', 'aerienne', 'entree', 'coeur_ilot',
                                                  'terrasse', 'balcon', 'jardin_prive', 'rooftop', 'sejour', 'chambre', 'vue_baie', 'hall'))
                 from jsonb_array_elements(p_options->'vues') as v)
          and (select count(distinct v #>> '{}') from jsonb_array_elements(p_options->'vues') as v)
              = jsonb_array_length(p_options->'vues')
        ) end
      )
      and (p_options->'fond' is null
           or (jsonb_typeof(p_options->'fond') = 'string' and p_options->>'fond' in ('etude', 'photo_rue', 'photo_client')))
      and (p_options->'photo_rue' is null
           or case when coalesce(p_options->>'fond', 'etude') <> 'photo_rue' or jsonb_typeof(p_options->'photo_rue') is distinct from 'object' then false
                   else (select coalesce(bool_and(k = 'id'), true) from jsonb_object_keys(p_options->'photo_rue') as k)
                        and jsonb_typeof(p_options->'photo_rue'->'id') = 'string'
                        and (p_options->'photo_rue'->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' end)
      and case when coalesce(p_options->>'fond', 'etude') = 'photo_client'
               then p_options->'photo_client' is not null and public._studio_photo_client_valide(p_options->'photo_client')
               else p_options->'photo_client' is null end
      and (p_options->'calage_client' is null
           or (coalesce(p_options->>'fond', 'etude') in ('photo_rue', 'photo_client')
               and public._studio_calage_client_valide(p_options->'calage_client')))
      and (p_options->'masque_existant' is null
           or (p_options->'calage_client' is not null
               and public._studio_masque_existant_valide(p_options->'masque_existant')))
      and (p_options->'existant' is null
           or (jsonb_typeof(p_options->'existant') = 'string' and p_options->>'existant' in ('conserver', 'effacer')))
      and not (coalesce(p_options->>'existant', '') = 'conserver' and p_options->'masque_existant' is not null)
      and (p_options->'pack' is null
           or (jsonb_typeof(p_options->'pack') = 'string' and p_options->>'pack' = 'pack_plaquette' and p_options->'vues' is null))
      and (p_options->'livraison' is null or public._studio_livraison_valide(p_options->'livraison'))
      -- VIS-82 : moteur de l'image fixe (absent : comportement actuel = path tracer de la qualité demandée)
      and (p_options->'rendu' is null
           or (jsonb_typeof(p_options->'rendu') = 'string' and p_options->>'rendu' in ('lumen', 'path_tracing')))
      and public._studio_soleil_valide(p_options->'soleil')
    else false
  end;
$function$;
