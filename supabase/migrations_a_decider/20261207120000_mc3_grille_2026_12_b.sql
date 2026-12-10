-- [APPLIQUÉE EN PRODUCTION] le 08/12/2026 (mise en production n° 14, étape 5.1, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (MENAGE-1). Jamais de db push.
-- =============================================================================
-- MISSION-CARTE-3 — Grille de mission 2026-12-b : ouverture du dossier banque (M17) et de la brochure (M18)
-- -----------------------------------------------------------------------------
-- ⚠️ À DÉCIDER PAR ALBÉ — NON APPLIQUÉE. Ce fichier est volontairement HORS de supabase/migrations/ : un
-- « supabase db push » ne l'applique donc pas. Pour l'appliquer (décision prise) : le copier dans
-- supabase/migrations/ ET appliquer le correctif de code docs/mon-petit-promoteur/MISSION-CARTE-3-ouverture.patch
-- (catalogue.ts : VERSION_GRILLE = '2026-12-b', lignes M17 et M18), puis déployer copilot-chat et le site
-- (procédure complète : docs/mon-petit-promoteur/MISSION-CARTE-3-journal.md § 6).
--
-- Procédure MC-0 : une grille publiée ne se modifie pas ; une nouvelle grille = une NOUVELLE version, insérée par une
-- nouvelle migration, puis activée (une seule version active). Le bloc ci-dessous est GÉNÉRÉ depuis
-- supabase/functions/_shared/billing/grille-2026-12-b.ts (catalogueEnSql(grilleB())) ; un test vérifie l'égalité à l'octet.
--
-- Changements par rapport à la grille active : M17 et M18 passent « disponible », avec des dépendances sur des modules
-- déjà ouverts (M17 exige M13, M05, M03, M04 ; M18 exige M06) et le prix proposé (voir grille-2026-12-b.ts). Tout le
-- reste est identique (M14 reste « bientôt » : verrou de vente des images inchangé).
--
-- Effets : aucun solde, aucune transaction, aucune mission existante n'est modifiée. Une mission déjà lancée garde
-- ses lignes et sa version ; un configurateur affiché avant l'activation est refusé à la validation (« la grille de
-- prix a changé », rien n'est débité) et un nouveau devis est proposé. Tant que le code déployé est celui de la grille
-- précédente, tout devis est refusé (CATALOGUE_DESYNCHRONISE, rien n'est débité) : déployer copilot-chat juste après.
-- Retour arrière : supabase/migrations_a_decider/20261207120000_mc3_grille_2026_12_b_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.billing_catalogue_versions') is null or to_regprocedure('public.mission_carte_enregistrer_devis(uuid, jsonb)') is null then
    raise exception 'Migration MC-0 (20261201120000_mc0_catalogue_facturation.sql) non appliquée : rien n''est fait.';
  end if;
end $$;

-- >>> CATALOGUE GÉNÉRÉ par supabase/functions/_shared/billing/catalogue-sql.ts — ne pas modifier à la main
insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur)
values ('2026-12-b', '99a1fa79', 0.1)
on conflict (version_grille) do nothing;

insert into public.billing_catalogue
  (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
values
  ('2026-12-b', 'pack_jetons', 'tokens_200', 'Pack 200 jetons', 20, 0, 200, 'disponible', '{"remise_pct":0}'::jsonb),
  ('2026-12-b', 'pack_jetons', 'tokens_1000', 'Pack 1 000 jetons', 95, 0, 1000, 'disponible', '{"remise_pct":5}'::jsonb),
  ('2026-12-b', 'pack_jetons', 'tokens_2500', 'Pack 2 500 jetons', 225, 0, 2500, 'disponible', '{"remise_pct":10}'::jsonb),
  ('2026-12-b', 'pack_jetons', 'tokens_5000', 'Pack 5 000 jetons', 425, 0, 5000, 'disponible', '{"remise_pct":15}'::jsonb),
  ('2026-12-b', 'acte_euros', 'image_4k', 'Image 4K', 149, 1490, null, 'disponible', '{"detail":"1 vue extérieure ou intérieure","famille":"studio"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'pack_5_images', 'Pack 5 images 4K', 590, 5900, null, 'disponible', '{"detail":"Extérieur et intérieur","famille":"studio"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'film_60s', 'Film 60 s 4K', 1490, 14900, null, 'disponible', '{"detail":"Storyboard, musique libre de droits, 1 reprise","famille":"studio"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'visite_6_mois', 'Visite virtuelle 6 mois', 1490, 14900, null, 'disponible', '{"detail":"100 h de visite incluses","famille":"studio"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 3290, 32900, null, 'disponible', '{"detail":"5 images 4K + film 60 s + visite virtuelle 6 mois","famille":"studio"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'image_sup', 'Image 4K supplémentaire (abonnés)', 49, 490, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 990, 9900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'visite_sup', 'Visite supplémentaire 6 mois, 50 h (abonnés)', 690, 6900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'heure_visite_abonne', 'Heure de visite au-delà (abonnés)', 5, 50, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'heure_visite', 'Heure de visite au-delà (à l''acte)', 6, 60, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'rapport_faisabilite_parcelle', 'Rapport de faisabilité d''une parcelle (PDF)', 29, 290, null, 'disponible', '{"detail":"Pack express : parcelle, PLU, risques","famille":"rapport"}'::jsonb),
  ('2026-12-b', 'acte_euros', 'analyse_particulier_unite', 'Analyse express d''un bien (particulier)', 4.90, 49, null, 'disponible', '{"famille":"particulier"}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'copilot_quick', 'copilot_quick', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'copilot_advanced', 'copilot_advanced', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'analyse_rapide', 'analyse_rapide', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'facade_low', 'facade_low', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'facade_medium', 'facade_medium', 2, 20, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'facade_high', 'facade_high', 4, 40, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'scan_opportunites', 'scan_opportunites', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'refresh_veille', 'refresh_veille', 3, 30, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'rendu_ia', 'rendu_ia', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'acte_jetons', 'export_rapport_ia', 'export_rapport_ia', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-b', 'module_mission', 'M01', 'Identification foncière et cadastre', 9, 90, null, 'disponible', '{"dependances":[],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M02', 'Lecture du plan déposé', 0, 0, null, 'bientot', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"moteur","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M03', 'Urbanisme et PLU', 19, 190, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul","prix_reduit_ht_eur":9,"prix_reduit_jetons":90}'::jsonb),
  ('2026-12-b', 'module_mission', 'M04', 'Risques', 5, 50, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M05', 'Étude de marché', 29, 290, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M06', 'Programme et faisabilité', 49, 490, null, 'disponible', '{"dependances":[{"code":"M03","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M02","sorte":"conseillee"}],"executant":"edge","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M07', 'Maquette 3D et volumétrie', 49, 490, null, 'bientot', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M08', 'Plans d''architecte', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M09', 'Maquette BIM (IFC)', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M10', 'Contrôle PMR', 49, 490, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M11', 'Structure (prédimensionnement)', 49, 490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M12a', 'Chiffrage par corps d''état', 79, 790, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M12b', 'DPGF', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M13', 'Bilan promoteur', 39, 390, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M12a","sorte":"substituable","substitut":"ratio"},{"code":"M05","sorte":"substituable","substitut":"saisie"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M13b', 'Trésorerie et TRI', 29, 290, null, 'bientot', '{"dependances":[{"code":"M13","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M14', 'Perspective photoréaliste', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu","paliers":[{"prix_ht_eur":590,"prix_jetons":5900,"quantite":5}],"unite":"vue"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M15', 'Film 60 s', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M16', 'Visite virtuelle 360° (6 mois)', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M17', 'Dossier banque', 0, 0, null, 'disponible', '{"dependances":[{"code":"M13","sorte":"obligatoire"},{"code":"M05","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M04","sorte":"obligatoire"},{"code":"M13b","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M18', 'Brochure commerciale (hors images)', 0, 0, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M14","sorte":"conseillee"},{"code":"M08","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'module_mission', 'M19', 'Pièces préparatoires au permis', 290, 2900, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M10","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"moteur","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-b', 'pack_mission', 'express', 'Pack express', 29, 290, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1}],"somme_modules_ht_eur":33}'::jsonb),
  ('2026-12-b', 'pack_mission', 'faisabilite', 'Pack Faisabilité', 119, 1190, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1}],"somme_modules_ht_eur":150}'::jsonb),
  ('2026-12-b', 'pack_mission', 'dossier_banque', 'Pack Dossier banque', 479, 4790, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1},{"code":"M07","quantite":1},{"code":"M12a","quantite":1},{"code":"M13b","quantite":1},{"code":"M17","quantite":1},{"code":"M14","quantite":1}],"somme_modules_ht_eur":456}'::jsonb),
  ('2026-12-b', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 3390, 33900, null, 'bientot', '{"modules":[{"code":"M07","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1},{"code":"M16","quantite":1},{"code":"M18","quantite":1}],"somme_modules_ht_eur":3619}'::jsonb)
on conflict (version_grille, genre, code) do nothing;
-- <<< FIN DU CATALOGUE GÉNÉRÉ

-- Activation, en deux temps (l'index « une seule version active » est vérifié ligne à ligne) : seule la colonne
-- « active » change (le déclencheur de gel l'autorise).
update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-b';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-b' and not active;

-- Contrôles : la version active est 2026-12-b ; M17 et M18 disponibles ; M14 toujours fermé ; même nombre de lignes.
do $$
declare
  v_active text;
  v_n_b integer;
  v_n_prec integer;
begin
  select version_grille into v_active from public.billing_catalogue_versions where active;
  if v_active is distinct from '2026-12-b' then
    raise exception 'Activation de 2026-12-b non faite (active : %)', v_active;
  end if;
  if (select count(*) from public.billing_catalogue where version_grille = '2026-12-b' and genre = 'module_mission'
        and code in ('M17', 'M18') and statut_offre = 'disponible') <> 2 then
    raise exception 'M17 et M18 doivent être disponibles dans 2026-12-b';
  end if;
  if (select statut_offre from public.billing_catalogue where version_grille = '2026-12-b' and genre = 'module_mission' and code = 'M14') <> 'bientot' then
    raise exception 'M14 doit rester « bientôt » (verrou de vente des images)';
  end if;
  select count(*) into v_n_b from public.billing_catalogue where version_grille = '2026-12-b';
  select count(*) into v_n_prec from public.billing_catalogue c
   where c.version_grille = (select max(version_grille) from public.billing_catalogue_versions where version_grille < '2026-12-b');
  if v_n_b <> v_n_prec then
    raise exception 'Nombre de lignes différent de la grille précédente (% contre %)', v_n_b, v_n_prec;
  end if;
end $$;

commit;
