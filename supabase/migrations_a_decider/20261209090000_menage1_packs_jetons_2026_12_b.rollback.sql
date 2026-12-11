-- MENAGE-1 — Retour arrière de 20261209090000_menage1_packs_jetons_2026_12_b.sql (éditeur SQL, une fois).
-- Remet l'étiquette 2026-12-a sur les 4 packs de jetons actifs. Ni prix ni crédits ne changent.
-- À appliquer AVANT 20261207120000_mc3_grille_2026_12_b_rollback.sql si l'on veut un retour arrière MC3 complet.
-- Rejouable : un second passage ne change rien.
begin;
set local lock_timeout = '5s';
update public.credit_packs
   set version_grille = '2026-12-a'
 where is_active
   and code in ('tokens_200', 'tokens_1000', 'tokens_2500', 'tokens_5000')
   and version_grille = '2026-12-b';
commit;
