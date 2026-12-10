-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.4, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- AUDIT-PROD-1 (07/12/2026) — PROPOSITION NON APPLIQUÉE. Lint Supabase 0009 duplicate_index.
-- Retour arrière : 20261207150100_audit1_index_doublons.rollback.sql (recréation à l'identique).
-- Règle : on garde l'index qui porte une contrainte, sinon le plus utilisé (pg_stat_user_indexes.idx_scan
-- relevé le 07/12) ; aucun index supprimé ici n'est lié à une contrainte (vérifié : pg_constraint.conindid).
-- Tables petites : DROP INDEX simple (verrou bref). ON CONFLICT continue de fonctionner : un index unique
-- identique reste en place pour chaque cas.
-- =============================================================================
-- SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — relu ligne à ligne contre la production (lecture seule) :
--   · pour les 17 index : définition (pg_get_indexdef) STRICTEMENT identique à celle de l'index gardé ;
--   · aucun n'est porté par une contrainte (pg_constraint.conindid, y compris clés étrangères qui
--     référencent un index unique) ni n'en dépend (pg_depend) ;
--   · deux index supprimés sont plus lus que leur jumeau (insee_socioeco_communes_uk : 104 787 lectures contre
--     35 392 pour la clé primaire ; listings_canonical_canonical_key_idx : 2 350 contre 886 pour la contrainte
--     unique) : sans conséquence, le planificateur utilisera l'index identique restant.
-- Seul ajout au texte de l'audit : lock_timeout, pour ne jamais rester bloqué derrière une longue requête
-- (si le délai est dépassé, l'éditeur affiche une erreur et rien n'est supprimé : relancer plus tard).
set lock_timeout = '5s';
drop index if exists public.admin_users_email_idx;                       -- garde admin_users_email_key (contrainte)
drop index if exists public.agent_missions_projet_idx;                   -- garde agent_missions_projet_id_idx
drop index if exists public.idx_api_cache_expires;                       -- garde api_cache_expires_at_idx
drop index if exists public.idx_dvf_geo_geom_gist;                       -- garde dvf_geo_geom_gist
drop index if exists public.insee_socioeco_communes_dept_idx;            -- garde idx_socioeco_departement
drop index if exists public.idx_insee_socioeco_code_commune;             -- garde idx_insee_socioeco_communes_code
drop index if exists public.idx_socioeco_code_commune;
drop index if exists public.insee_socioeco_communes_code_idx;
drop index if exists public.insee_socioeco_communes_uk;                  -- garde insee_socioeco_communes_pkey
drop index if exists public.listings_canonical_canonical_key_idx;        -- garde listings_canonical_canonical_key_key (contrainte)
drop index if exists public.idx_sne_departement;                         -- garde idx_sne_dept
drop index if exists public.org_member_unique;                           -- garde organisation_members_organisation_id_user_id_key (contrainte)
drop index if exists public.plu_zonages_geom_gix;                        -- garde idx_plu_zonages_geom
drop index if exists public.plu_zone_rules_normalized_commune_zone_idx;  -- garde idx_plu_zone_rules_norm_commune_zone
drop index if exists public.plu_zone_rules_normalized_document_id_idx;   -- garde idx_plu_zone_rules_norm_document
drop index if exists public.ux_plu_zone_rules_norm_document_zone;        -- garde plu_zone_rules_normalized_doc_zone_uniq
drop index if exists public.projects_organisation_id_idx;                -- garde idx_projects_org
