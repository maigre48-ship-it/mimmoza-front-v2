-- Vérifications (LECTURE SEULE) autour de 20261211160000_grille_unique_2026_12_h.sql — TOUT-EN-LIGNE-1 (15/12/2026).
-- À lancer dans l'éditeur SQL : une fois AVANT la migration (colonne « avant_ok » : toutes à true), une fois APRÈS
-- (colonne « apres_ok » : toutes à true). Aucune écriture.
-- Constaté en lecture seule le 15/12/2026 vers 17 h (outil SQL de Supabase) : 2026-12-c active (a52c885a), 2026-12-a et
-- 2026-12-b inactives, 2026-12-h absente, billing_grille_journal vide (aucune publication depuis Administration › Tarifs)
-- → les préalables de la migration sont remplis.
with v as (
  select
    (select version_grille from public.billing_catalogue_versions where active) as active,
    (select empreinte from public.billing_catalogue_versions where active) as empreinte_active,
    (select count(*) from public.billing_catalogue_versions where version_grille = '2026-12-h') as h_present,
    (select count(*) from public.billing_grille_journal) as publications_admin,
    (select count(*) from public.billing_catalogue_versions where version_grille = '2026-12-d') as d_present,
    (select string_agg(code, ',' order by code) from public.billing_catalogue
      where version_grille = '2026-12-h' and genre = 'module_mission' and statut_offre = 'disponible') as modules_h,
    (select prix_ht_eur from public.billing_catalogue where version_grille = '2026-12-h' and genre = 'module_mission' and code = 'M07') as prix_m07_h,
    (select count(*) from public.billing_catalogue where version_grille = '2026-12-h') as lignes_h
)
select 'grille active' as controle, active || ' / ' || empreinte_active as valeur,
       (active = '2026-12-c' and empreinte_active = 'a52c885a') as avant_ok,
       (active = '2026-12-h' and empreinte_active = '50943552') as apres_ok from v
union all
select '2026-12-h en base', h_present::text, h_present = 0, h_present = 1 from v
union all
select 'publications depuis Administration › Tarifs', publications_admin::text, publications_admin = 0, publications_admin = 0 from v
union all
select '2026-12-d (NE JAMAIS APPLIQUER) absente', d_present::text, d_present = 0, d_present = 0 from v
union all
select 'modules disponibles dans h', coalesce(modules_h, '—'), modules_h is null, modules_h = 'M01,M03,M04,M05,M06,M07,M13,M14,M15,M17,M18' from v
union all
select 'M07 dans h : 49 € HT', coalesce(prix_m07_h::text, '—'), prix_m07_h is null, prix_m07_h = 49 from v
union all
select 'lignes de h (67)', lignes_h::text, lignes_h = 0, lignes_h = 67 from v;
