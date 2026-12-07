-- AUDIT-PROD-1 — retour arrière de 20261207150100_audit1_index_doublons.sql
-- Définitions relevées le 07/12/2026 par pg_get_indexdef().
create unique index if not exists admin_users_email_idx on public.admin_users using btree (email);
create index if not exists agent_missions_projet_idx on public.agent_missions using btree (projet_id) where (projet_id is not null);
create index if not exists idx_api_cache_expires on public.api_cache using btree (expires_at);
create index if not exists idx_dvf_geo_geom_gist on public.dvf_geo using gist (geom);
create index if not exists insee_socioeco_communes_dept_idx on public.insee_socioeco_communes using btree ("left"(code_commune, 2));
create index if not exists idx_insee_socioeco_code_commune on public.insee_socioeco_communes using btree (code_commune);
create index if not exists idx_socioeco_code_commune on public.insee_socioeco_communes using btree (code_commune);
create index if not exists insee_socioeco_communes_code_idx on public.insee_socioeco_communes using btree (code_commune);
create unique index if not exists insee_socioeco_communes_uk on public.insee_socioeco_communes using btree (code_commune, annee);
create unique index if not exists listings_canonical_canonical_key_idx on public.listings_canonical using btree (canonical_key);
create index if not exists idx_sne_departement on public.logements_sociaux_sne using btree (departement);
create unique index if not exists org_member_unique on public.organisation_members using btree (organisation_id, user_id);
create index if not exists plu_zonages_geom_gix on public.plu_zonages using gist (geom);
create index if not exists plu_zone_rules_normalized_commune_zone_idx on public.plu_zone_rules_normalized using btree (commune_insee, zone_code);
create index if not exists plu_zone_rules_normalized_document_id_idx on public.plu_zone_rules_normalized using btree (document_id);
create unique index if not exists ux_plu_zone_rules_norm_document_zone on public.plu_zone_rules_normalized using btree (document_id, zone_code);
create index if not exists projects_organisation_id_idx on public.projects using btree (organisation_id);
