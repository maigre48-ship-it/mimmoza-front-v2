-- SITE-CHAINE-2 (04/12/2026) — OPTIONS DE LA CHAÎNE « plans → rendus » ACCEPTÉES PAR LA BASE.
-- PRÉPARÉE, NON APPLIQUÉE. À VALIDER PAR ALBÉ AVANT APPLICATION (journal docs/mon-petit-promoteur/SITE-CHAINE-2-journal.md).
--
-- Base : la fonction de 20261128200000_vis82_rendu_soleil_image.sql (dernière version de _studio_job_options_valides,
-- qui contient VIS-46 `scenario`, VIS-77 `nuit`, VIS-82 `rendu` / `soleil`, livraison…). Recopiée à la lettre ; seuls
-- les ajouts marqués « C2 (SITE-CHAINE-2) » changent. Si une autre migration recrée cette fonction entre-temps, REBASER
-- (CREATE OR REPLACE remplace tout le corps). _studio_soleil_valide et les autres fonctions appelées ne sont pas touchées.
--
-- Ajouts (rien n'est retiré, aucune valeur acceptée aujourd'hui n'est refusée demain) :
--   tous types (film, visite360, image) : `version_plans`, `version_maquette` — texte au format ^pd1-[0-9a-f]{12}$
--   film      : `sequence_film` — objet, format = 'mimmoza.sequence-film', version = 1, au plus 256 Kio
--   visite360 : `plan_visite`   — objet, format = 'mimmozia.plan-visite-valide' (orthographe du Studio), version = 1, au plus 64 Kio
-- Contrôle de FORME seulement : le contenu est relu sans confiance par le site (src/lib/studio/chaineRendus/) et par la
-- machine de rendu du Studio (worker/src/versionRendu.ts, worker/src/planVisiteValide.ts).
-- Retour arrière : supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql (fonction VIS-82).
-- Ordre d'activation : (1) appliquer cette migration ; (2) CHAINE_RENDUS_OPTIONS_ACTIVES = true
-- (src/lib/studio/chaineRendus/optionsChaine.ts) ; (3) brancher copilot-chat (journal SITE-CHAINE-1, § 7).

CREATE OR REPLACE FUNCTION public._studio_job_options_valides(p_type text, p_options jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when jsonb_typeof(p_options) is distinct from 'object' then false
    -- C2 (SITE-CHAINE-2) : version « pd1 » des plans d'architecte et de la maquette, tous types (absentes : inchangé)
    when not ((p_options->'version_plans' is null
               or (jsonb_typeof(p_options->'version_plans') = 'string' and p_options->>'version_plans' ~ '^pd1-[0-9a-f]{12}$'))
          and (p_options->'version_maquette' is null
               or (jsonb_typeof(p_options->'version_maquette') = 'string' and p_options->>'version_maquette' ~ '^pd1-[0-9a-f]{12}$')))
      then false
    when p_type = 'film' then
          (select coalesce(bool_and(k in ('duree_s', 'ambiance', 'format', 'interieurs', 'musique', 'qualite', 'soleil', 'scenario',
                             'version_plans', 'version_maquette', 'sequence_film')), true)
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
      -- C2 (SITE-CHAINE-2) : séquence du film (« mimmoza.sequence-film » v1), forme et taille seulement (≤ 256 Kio)
      and (p_options->'sequence_film' is null
           or (jsonb_typeof(p_options->'sequence_film') = 'object'
               and p_options->'sequence_film'->>'format' = 'mimmoza.sequence-film'
               and jsonb_typeof(p_options->'sequence_film'->'version') = 'number'
               and p_options->'sequence_film'->>'version' = '1'
               and octet_length((p_options->'sequence_film')::text) <= 262144))
    when p_type = 'visite360' then
          (select coalesce(bool_and(k in ('ambiance', 'interieurs', 'resolution', 'qualite', 'nuit',
                             'version_plans', 'version_maquette', 'plan_visite')), true)
             from jsonb_object_keys(p_options) as k)
      and coalesce(p_options->>'ambiance', 'jour') in ('jour', 'fin_de_journee', 'nuit')
      and coalesce(jsonb_typeof(p_options->'interieurs'), 'boolean') = 'boolean'
      and coalesce(p_options->>'resolution', '6k') in ('6k', '8k')
      and coalesce(p_options->>'qualite', 'finale') in ('finale', 'apercu')
      and coalesce(jsonb_typeof(p_options->'nuit'), 'boolean') = 'boolean'
      -- C2 (SITE-CHAINE-2) : plan de visite validé dans le Studio (« mimmozia.plan-visite-valide » v1, au plus 60 points),
      -- forme et taille seulement (≤ 64 Kio) : le contenu est relu sans confiance par le site et par la machine de rendu
      and (p_options->'plan_visite' is null
           or (jsonb_typeof(p_options->'plan_visite') = 'object'
               and p_options->'plan_visite'->>'format' = 'mimmozia.plan-visite-valide'
               and jsonb_typeof(p_options->'plan_visite'->'version') = 'number'
               and p_options->'plan_visite'->>'version' = '1'
               and octet_length((p_options->'plan_visite')::text) <= 65536))
    when p_type = 'image' then
          (select coalesce(bool_and(k in ('vues', 'pack', 'ambiance', 'qualite', 'fond', 'photo_rue', 'photo_client', 'calage_client', 'masque_existant', 'existant', 'livraison', 'rendu', 'soleil',
                             'version_plans', 'version_maquette')), true)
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
