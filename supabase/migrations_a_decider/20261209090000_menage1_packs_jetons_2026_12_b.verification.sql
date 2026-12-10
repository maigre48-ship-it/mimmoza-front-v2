-- MENAGE-1 — Vérification (SELECT seulement) avant / après 20261209090000_menage1_packs_jetons_2026_12_b.sql.
-- AVANT (09/12/2026) : 4 lignes, version_grille = 2026-12-a, identique_grille_b = true, grille_active = 2026-12-b.
-- APRÈS : 4 lignes, version_grille = 2026-12-b, identique_grille_b = true ; credits et price_eur INCHANGÉS
--   (200/20.00, 1000/95.00, 2500/225.00, 5000/425.00).
select p.code, p.credits, p.price_eur, p.is_active, p.version_grille,
       (c.jetons_credites = p.credits and c.prix_ht_eur = p.price_eur) as identique_grille_b,
       (select version_grille from public.billing_catalogue_versions where active) as grille_active
  from public.credit_packs p
  left join public.billing_catalogue c on c.version_grille = '2026-12-b' and c.genre = 'pack_jetons' and c.code = p.code
 where p.is_active
 order by p.credits;
-- Les 6 anciens packs (code null, inactifs) ne doivent pas bouger : 6 lignes, version_grille null.
select count(*) as anciens_packs, count(version_grille) as avec_version from public.credit_packs where code is null;
