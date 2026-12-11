-- =============================================================================
-- GRILLE-UNIQUE-1 — Grille de mission UNIQUE 2026-12-h : packs de 2026-12-d (option A), Commercialisation sans M18,
-- ouverture de M07 « Maquette 3D et volumétrie », de M14 « Perspective photoréaliste » et de M15 « Film 60 s »
-- -----------------------------------------------------------------------------
-- ⚠️ VALIDÉE PAR ALBÉ le 11/12/2026 (D-PI4-1, D-OG-1 à 6, D-IM-3) — NON APPLIQUÉE : à appliquer avec l'ouverture
-- de M07 (D-OG-5). Ce fichier est volontairement HORS de supabase/migrations/ : un
-- « supabase db push » ne l'applique pas. Il REMPLACE 20261210120000_offre_grille_2026_12_d.sql (à ne plus appliquer :
-- il reste dans le dépôt, marqué « remplacé » dans docs/mon-petit-promoteur/GRILLE-UNIQUE-1-journal.md).
-- Pour l'appliquer (décision prise) : passer GRILLE_2026_12_H_ACTIVE à true dans
-- supabase/functions/_shared/billing/catalogue.ts, appliquer ce fichier par l'éditeur SQL, puis déployer copilot-chat et
-- le site JUSTE APRÈS (procédure : GRILLE-UNIQUE-1-journal.md).
--
-- Procédure MC-0 : une grille publiée ne se modifie pas ; nouvelle grille = NOUVELLE version. Le bloc ci-dessous est
-- GÉNÉRÉ depuis supabase/functions/_shared/billing/grille-2026-12-h.ts (catalogueEnSql(grilleH())) ; un test vérifie
-- l'égalité à l'octet. Empreinte : a9921d1e.
--
-- Changements par rapport à 2026-12-b :
--   · M07 « bientot » → « disponible », libellé « Maquette 3D et volumétrie » (inchangé), 49 € (inchangé) ;
--   · M14 « bientot » → « disponible », 149 € HT la vue, palier 5 vues 590 € (inchangés) — D-IM-3 ;
--   · M15 « bientot » → « disponible » et 1 490 € → 149 € HT = 1 490 jetons (DÉCISION ALBÉ 11/12, 18 h 30, GRILLE-FILM-149 :
--     « Film à 149 €. Je pourrai ajuster plus tard. » — même prix que la grille de production 2026-12-c) ;
--   · mention « à valider par un professionnel » sur TOUS les modules (D-GU-3, décision d'Albé du 11/12 à 9 h 55 :
--     « partout ») : M01, M02, M04, M05, M07, M13, M13b, M14, M15, M16, M18 passent de false à true ;
--   · pack Commercialisation : M18 (inclus, 0 €) retiré de sa composition (D-OG-6), 3 390 € → 2 129 € (prix de production,
--     film à 149 €, À VALIDER PAR ALBÉ — D-F149-3) ;
--   · pack Dossier banque 479 € → 359 € (M17, inclus, retiré de sa composition) ;
--   · nouveaux packs dossier_etude 790 €, dossier_complet 1 249 € (avant 2 290 €), dossier_complet_lancement 2 399 €
--     (avant 3 690 €) — film à 149 €, prix À VALIDER PAR ALBÉ (D-F149-1, D-F149-2, GRILLE-FILM-149-journal.md) —,
--     dossier_projet 390 € (M07 + M08 + M09 + M12b), tous « bientot » (P1 à P3 jusqu'à Stripe, D-OG-4).
-- Aucun pack de jetons, aucun acte, aucun autre prix ne change.
-- Les grilles 2026-12-c, 2026-12-f et 2026-12-g (« images », IMAGES-MISSION-1) n'ont AUCUNE ligne en base (devis
-- calculés côté serveur) et n'en reçoivent pas. Lettre « h » : « g » est prise par la grille candidate d'IMAGES-MISSION-1.
--
-- Effets : aucun solde, aucune transaction, aucune mission existante n'est modifiée. Une mission déjà lancée garde
-- ses lignes et sa version. Tant que le code déployé est celui de 2026-12-b, tout devis est refusé
-- (CATALOGUE_DESYNCHRONISE, rien n'est débité) : déployer copilot-chat et le site juste après.
-- Retour arrière : supabase/migrations_a_decider/20261211120000_grille_unique_2026_12_h_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.billing_catalogue_versions') is null or to_regprocedure('public.mission_carte_enregistrer_devis(uuid, jsonb)') is null then
    raise exception 'Migration MC-0 (20261201120000_mc0_catalogue_facturation.sql) non appliquée : rien n''est fait.';
  end if;
  if not exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-b') then
    raise exception 'Grille 2026-12-b absente (migration 20261207120000_mc3_grille_2026_12_b.sql non appliquée) : rien n''est fait.';
  end if;
  if exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-d' and active) then
    raise exception 'Grille 2026-12-d active : elle est remplacée par 2026-12-h. Appliquer d''abord son retour arrière (20261210120000_offre_grille_2026_12_d_rollback.sql) : rien n''est fait.';
  end if;
end $$;

-- >>> CATALOGUE GÉNÉRÉ par supabase/functions/_shared/billing/catalogue-sql.ts — ne pas modifier à la main
insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur)
values ('2026-12-h', 'a9921d1e', 0.1)
on conflict (version_grille) do nothing;

insert into public.billing_catalogue
  (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
values
  ('2026-12-h', 'pack_jetons', 'tokens_200', 'Pack 200 jetons', 20, 0, 200, 'disponible', '{"remise_pct":0}'::jsonb),
  ('2026-12-h', 'pack_jetons', 'tokens_1000', 'Pack 1 000 jetons', 95, 0, 1000, 'disponible', '{"remise_pct":5}'::jsonb),
  ('2026-12-h', 'pack_jetons', 'tokens_2500', 'Pack 2 500 jetons', 225, 0, 2500, 'disponible', '{"remise_pct":10}'::jsonb),
  ('2026-12-h', 'pack_jetons', 'tokens_5000', 'Pack 5 000 jetons', 425, 0, 5000, 'disponible', '{"remise_pct":15}'::jsonb),
  ('2026-12-h', 'acte_euros', 'image_4k', 'Image 4K', 149, 1490, null, 'disponible', '{"detail":"1 vue extérieure ou intérieure","famille":"studio"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'pack_5_images', 'Pack 5 images 4K', 590, 5900, null, 'disponible', '{"detail":"Extérieur et intérieur","famille":"studio"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'film_60s', 'Film 60 s 4K', 1490, 14900, null, 'disponible', '{"detail":"Storyboard, musique libre de droits, 1 reprise","famille":"studio"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'visite_6_mois', 'Visite virtuelle 6 mois', 1490, 14900, null, 'disponible', '{"detail":"100 h de visite incluses","famille":"studio"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 3290, 32900, null, 'disponible', '{"detail":"5 images 4K + film 60 s + visite virtuelle 6 mois","famille":"studio"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'image_sup', 'Image 4K supplémentaire (abonnés)', 49, 490, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 990, 9900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'visite_sup', 'Visite supplémentaire 6 mois, 50 h (abonnés)', 690, 6900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'heure_visite_abonne', 'Heure de visite au-delà (abonnés)', 5, 50, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'heure_visite', 'Heure de visite au-delà (à l''acte)', 6, 60, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'rapport_faisabilite_parcelle', 'Rapport de faisabilité d''une parcelle (PDF)', 29, 290, null, 'disponible', '{"detail":"Pack express : parcelle, PLU, risques","famille":"rapport"}'::jsonb),
  ('2026-12-h', 'acte_euros', 'analyse_particulier_unite', 'Analyse express d''un bien (particulier)', 4.90, 49, null, 'disponible', '{"famille":"particulier"}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'copilot_quick', 'copilot_quick', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'copilot_advanced', 'copilot_advanced', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'analyse_rapide', 'analyse_rapide', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'facade_low', 'facade_low', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'facade_medium', 'facade_medium', 2, 20, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'facade_high', 'facade_high', 4, 40, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'scan_opportunites', 'scan_opportunites', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'refresh_veille', 'refresh_veille', 3, 30, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'rendu_ia', 'rendu_ia', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'acte_jetons', 'export_rapport_ia', 'export_rapport_ia', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-h', 'module_mission', 'M01', 'Identification foncière et cadastre', 9, 90, null, 'disponible', '{"dependances":[],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M02', 'Lecture du plan déposé', 0, 0, null, 'bientot', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"moteur","groupe":"terrain","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M03', 'Urbanisme et PLU', 19, 190, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul","prix_reduit_ht_eur":9,"prix_reduit_jetons":90}'::jsonb),
  ('2026-12-h', 'module_mission', 'M04', 'Risques', 5, 50, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M05', 'Étude de marché', 29, 290, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M06', 'Programme et faisabilité', 49, 490, null, 'disponible', '{"dependances":[{"code":"M03","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M02","sorte":"conseillee"}],"executant":"edge","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M07', 'Maquette 3D et volumétrie', 49, 490, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M08', 'Plans d''architecte', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M09', 'Maquette BIM (IFC)', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M10', 'Contrôle PMR', 49, 490, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M11', 'Structure (prédimensionnement)', 49, 490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M12a', 'Chiffrage par corps d''état', 79, 790, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M12b', 'DPGF', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M13', 'Bilan promoteur', 39, 390, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M12a","sorte":"substituable","substitut":"ratio"},{"code":"M05","sorte":"substituable","substitut":"saisie"}],"executant":"edge","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M13b', 'Trésorerie et TRI', 29, 290, null, 'bientot', '{"dependances":[{"code":"M13","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M14', 'Perspective photoréaliste', 149, 1490, null, 'disponible', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":true,"nature":"rendu","paliers":[{"prix_ht_eur":590,"prix_jetons":5900,"quantite":5}],"unite":"vue"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M15', 'Film 60 s', 149, 1490, null, 'disponible', '{"dependances":[{"code":"M07","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"worker","groupe":"visuels","mention_professionnel":true,"nature":"rendu"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M16', 'Visite virtuelle 360° (6 mois)', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":true,"nature":"rendu"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M17', 'Dossier banque', 0, 0, null, 'disponible', '{"dependances":[{"code":"M13","sorte":"obligatoire"},{"code":"M05","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M04","sorte":"obligatoire"},{"code":"M13b","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M18', 'Brochure commerciale (hors images)', 0, 0, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M14","sorte":"conseillee"},{"code":"M08","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'module_mission', 'M19', 'Pièces préparatoires au permis', 290, 2900, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M10","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"moteur","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-h', 'pack_mission', 'express', 'Pack express', 29, 290, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1}],"somme_modules_ht_eur":33}'::jsonb),
  ('2026-12-h', 'pack_mission', 'faisabilite', 'Pack Faisabilité', 119, 1190, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1}],"somme_modules_ht_eur":150}'::jsonb),
  ('2026-12-h', 'pack_mission', 'dossier_banque', 'Pack Dossier banque', 359, 3590, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1},{"code":"M07","quantite":1},{"code":"M12a","quantite":1},{"code":"M13b","quantite":1},{"code":"M14","quantite":1}],"somme_modules_ht_eur":456}'::jsonb),
  ('2026-12-h', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 2129, 21290, null, 'bientot', '{"modules":[{"code":"M07","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1},{"code":"M16","quantite":1}],"somme_modules_ht_eur":2278}'::jsonb),
  ('2026-12-h', 'pack_mission', 'dossier_etude', 'Pack Dossier complet — Étude', 790, 7900, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M07","quantite":1},{"code":"M08","quantite":1},{"code":"M09","quantite":1},{"code":"M10","quantite":1},{"code":"M11","quantite":1},{"code":"M12a","quantite":1},{"code":"M12b","quantite":1},{"code":"M13","quantite":1},{"code":"M13b","quantite":1},{"code":"M14","quantite":1}],"somme_modules_ht_eur":1001}'::jsonb),
  ('2026-12-h', 'pack_mission', 'dossier_complet', 'Pack Dossier complet', 1249, 12490, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M07","quantite":1},{"code":"M08","quantite":1},{"code":"M09","quantite":1},{"code":"M10","quantite":1},{"code":"M11","quantite":1},{"code":"M12a","quantite":1},{"code":"M12b","quantite":1},{"code":"M13","quantite":1},{"code":"M13b","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1}],"somme_modules_ht_eur":1591}'::jsonb),
  ('2026-12-h', 'pack_mission', 'dossier_complet_lancement', 'Pack Dossier complet + lancement', 2399, 23990, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M07","quantite":1},{"code":"M08","quantite":1},{"code":"M09","quantite":1},{"code":"M10","quantite":1},{"code":"M11","quantite":1},{"code":"M12a","quantite":1},{"code":"M12b","quantite":1},{"code":"M13","quantite":1},{"code":"M13b","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1},{"code":"M16","quantite":1}],"somme_modules_ht_eur":3081}'::jsonb),
  ('2026-12-h', 'pack_mission', 'dossier_projet', 'Pack Dossier projet (maquette, plans, IFC, DPGF)', 390, 3900, null, 'bientot', '{"modules":[{"code":"M07","quantite":1},{"code":"M08","quantite":1},{"code":"M09","quantite":1},{"code":"M12b","quantite":1}],"somme_modules_ht_eur":496}'::jsonb)
on conflict (version_grille, genre, code) do nothing;
-- <<< FIN DU CATALOGUE GÉNÉRÉ

-- Activation, en deux temps (l'index « une seule version active » est vérifié ligne à ligne).
update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-h';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-h' and not active;

do $$
begin
  if (select version_grille from public.billing_catalogue_versions where active) is distinct from '2026-12-h' then
    raise exception 'Activation de 2026-12-h non faite';
  end if;
  if (select empreinte from public.billing_catalogue_versions where version_grille = '2026-12-h') is distinct from 'a9921d1e' then
    raise exception '2026-12-h : empreinte a9921d1e attendue (une autre grille porte déjà ce numéro ?)';
  end if;
  if (select count(*) from public.billing_catalogue where version_grille = '2026-12-h' and genre = 'pack_mission') <> 8 then
    raise exception '2026-12-h : 8 packs de mission attendus';
  end if;
  if (select string_agg(code, ',' order by code) from public.billing_catalogue
      where version_grille = '2026-12-h' and genre = 'module_mission' and statut_offre = 'disponible')
     is distinct from 'M01,M03,M04,M05,M06,M07,M13,M14,M15,M17,M18' then
    raise exception '2026-12-h : modules disponibles inattendus';
  end if;
end $$;

commit;
