-- GRILLE-K-1 — vérification (LECTURE SEULE, une seule requête) autour de 20261217190000_grille_2026_12_k_m12b_m07.sql.
-- À lancer dans l'éditeur SQL : AVANT la migration (colonne « avant_ok » : toutes à true), puis APRÈS (colonne
-- « apres_ok » : toutes à true). Aucune écriture.
-- Constaté en lecture seule le 17/12/2026 vers 19 h : 2026-12-i active (ffabbe20), 2026-12-j et 2026-12-k absentes,
-- M12b = [M09 obligatoire, M11 conseillée] → préalables remplis. Empreinte attendue de 2026-12-k construite sur
-- 2026-12-i : af8ca24c (sur 2026-12-j : celle qu'annonce la migration, « NOTICE … publiée et active (empreinte …) »).
with v as (
  select
    (select version_grille from public.billing_catalogue_versions where active) as active,
    (select empreinte from public.billing_catalogue_versions where active) as empreinte_active,
    (select count(*) from public.billing_catalogue_versions where version_grille = '2026-12-k') as k_present,
    (select version_precedente from public.billing_grille_journal
      where version_grille = '2026-12-k' and action = 'publication' order by id desc limit 1) as precedente,
    (select details -> 'dependances' from public.v_billing_catalogue where genre = 'module_mission' and code = 'M12b') as deps_m12b,
    (select statut_offre || ' / ' || prix_ht_eur::text from public.v_billing_catalogue where genre = 'module_mission' and code = 'M12b') as m12b,
    (select count(*) from public.billing_catalogue where version_grille = '2026-12-k') as lignes_k,
    (select count(*) from public.credit_packs where version_grille = '2026-12-k') as packs_k
), ecarts as (
  -- Lignes de 2026-12-k qui diffèrent de la grille précédente, la dépendance de M12b mise à part (attendu : 0).
  select count(*) as n from (
    (select genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details - 'dependances' as d,
            case when genre = 'module_mission' and code = 'M12b' then null else details -> 'dependances' end as dep
       from public.billing_catalogue where version_grille = '2026-12-k'
     except
     select genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details - 'dependances',
            case when genre = 'module_mission' and code = 'M12b' then null else details -> 'dependances' end
       from public.billing_catalogue where version_grille = (select precedente from v))
  ) x
)
select 'grille active' as controle, v.active || ' / ' || v.empreinte_active as valeur,
       (v.active in ('2026-12-i', '2026-12-j')) as avant_ok,
       (v.active = '2026-12-k' and (v.precedente <> '2026-12-i' or v.empreinte_active = 'af8ca24c')) as apres_ok from v
union all
select '2026-12-k en base', v.k_present::text, v.k_present = 0, v.k_present = 1 from v
union all
select 'publiée à partir de', coalesce(v.precedente, '—'), v.precedente is null, coalesce(v.precedente in ('2026-12-i', '2026-12-j'), false) from v
union all
select 'M12b : dépendances (grille active)', v.deps_m12b::text,
       v.deps_m12b = '[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}]'::jsonb,
       v.deps_m12b = '[{"code":"M07","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}]'::jsonb from v
union all
select 'M12b : statut / prix (inchangés, « bientôt »)', v.m12b, v.m12b like 'bientot / %', v.m12b like 'bientot / %' from v
union all
select 'lignes de 2026-12-k (63)', v.lignes_k::text, v.lignes_k = 0, v.lignes_k = 63 from v
union all
select 'lignes de k différentes de la précédente (hors M12b)', e.n::text, true, v.precedente is not null and e.n = 0 from v, ecarts e
union all
select 'packs de jetons (credit_packs) sur 2026-12-k', v.packs_k::text, v.packs_k = 0, v.packs_k = 4 from v;
