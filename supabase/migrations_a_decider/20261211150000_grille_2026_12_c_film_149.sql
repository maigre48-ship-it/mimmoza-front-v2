-- [APPLIQUÉE EN PRODUCTION] le 11/12/2026 (GRILLE-2026-12-c, par l'éditeur SQL). NE PAS RÉAPPLIQUER.
-- Absente de supabase_migrations.schema_migrations ; laissée volontairement hors de supabase/migrations.
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md (GRILLE-2026-12-c). Jamais de db push.
-- =============================================================================
-- Grille de prix 2026-12-c — film 60 s à 149 € HT (décision d'Albé du 11/12/2026)
-- -----------------------------------------------------------------------------
-- ⚠️ À APPLIQUER PAR L'ÉDITEUR SQL, PAS PAR « supabase db push » (fichier volontairement hors de supabase/migrations).
-- Registre : docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md.
--
-- Changements par rapport à la grille active 2026-12-b (et RIEN d'autre) :
--   · module M15 « Film 60 s » : 1 490 € → 149 € HT (1 490 jetons) ; statut inchangé (« bientôt ») ;
--   · acte film_60s « Film 60 s 4K » : 1 490 € → 149 € HT ;
--   · acte film_sup « Film 60 s supplémentaire (abonnés) » : 990 € → 99 € HT ;
--   · acte pack_lancement « Pack lancement commercial » : 3 290 € → 2 049 € HT ;
--   · pack de mission « Commercialisation » : 3 390 € → 2 129 € HT (statut inchangé : « bientôt »).
--   · TARIFS-ADMIN : la grille publie AUSSI les abonnements (plateforme, Studio 3D, API) et les remises du Studio
--     (genres « abonnement » et « parametre »), aux valeurs actuelles du site : ils deviennent modifiables depuis
--     Administration › Tarifs. ⚠️ Appliquer d'abord 20261211145000_tarifs_admin.sql (nouveaux genres).
--
-- Procédure MC-0 : une grille publiée ne se modifie pas ; 2026-12-b reste en base, inactive. Le bloc ci-dessous est
-- GÉNÉRÉ depuis supabase/functions/_shared/billing/catalogue.ts (catalogueEnSql()) ; catalogue-table.test.ts vérifie
-- l'égalité à l'octet. Régénération : node --experimental-transform-types --no-warnings supabase/scripts/grille_c_generer.ts
--
-- Effets : aucun solde, aucune transaction, aucune mission existante n'est modifiée. Une mission déjà lancée garde
-- ses lignes et sa version. ⚠️ Tant que le code déployé est celui de la grille 2026-12-b, tout devis de mission est
-- refusé (CATALOGUE_DESYNCHRONISE, rien n'est débité) : déployer copilot-chat (et le site) JUSTE APRÈS.
-- Retour arrière : supabase/migrations_a_decider/20261211150000_grille_2026_12_c_film_149_rollback.sql
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.billing_catalogue_versions') is null or to_regprocedure('public.mission_carte_enregistrer_devis(uuid, jsonb)') is null then
    raise exception 'Migration MC-0 (20261201120000_mc0_catalogue_facturation.sql) non appliquée : rien n''est fait.';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'billing_catalogue_genre_check'
                   and pg_get_constraintdef(oid) like '%abonnement%') then
    raise exception 'Appliquer d''abord 20261211145000_tarifs_admin.sql (genres abonnement et parametre).';
  end if;
  if not exists (select 1 from public.billing_catalogue_versions where version_grille = '2026-12-b') then
    raise exception 'Grille 2026-12-b absente : appliquer d''abord 20261207120000_mc3_grille_2026_12_b.sql.';
  end if;
end $$;

-- >>> CATALOGUE GÉNÉRÉ par supabase/functions/_shared/billing/catalogue-sql.ts — ne pas modifier à la main
insert into public.billing_catalogue_versions (version_grille, empreinte, jeton_valeur_eur)
values ('2026-12-c', 'a52c885a', 0.1)
on conflict (version_grille) do nothing;

insert into public.billing_catalogue
  (version_grille, genre, code, libelle, prix_ht_eur, prix_jetons, jetons_credites, statut_offre, details)
values
  ('2026-12-c', 'pack_jetons', 'tokens_200', 'Pack 200 jetons', 20, 0, 200, 'disponible', '{"remise_pct":0}'::jsonb),
  ('2026-12-c', 'pack_jetons', 'tokens_1000', 'Pack 1 000 jetons', 95, 0, 1000, 'disponible', '{"remise_pct":5}'::jsonb),
  ('2026-12-c', 'pack_jetons', 'tokens_2500', 'Pack 2 500 jetons', 225, 0, 2500, 'disponible', '{"remise_pct":10}'::jsonb),
  ('2026-12-c', 'pack_jetons', 'tokens_5000', 'Pack 5 000 jetons', 425, 0, 5000, 'disponible', '{"remise_pct":15}'::jsonb),
  ('2026-12-c', 'acte_euros', 'image_4k', 'Image 4K', 149, 1490, null, 'disponible', '{"detail":"1 vue extérieure ou intérieure","famille":"studio"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'pack_5_images', 'Pack 5 images 4K', 590, 5900, null, 'disponible', '{"detail":"Extérieur et intérieur","famille":"studio"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'film_60s', 'Film 60 s 4K', 149, 1490, null, 'disponible', '{"detail":"Storyboard, musique libre de droits, 1 reprise","famille":"studio"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'visite_6_mois', 'Visite virtuelle 6 mois', 1490, 14900, null, 'disponible', '{"detail":"100 h de visite incluses","famille":"studio"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'pack_lancement', 'Pack lancement commercial', 2049, 20490, null, 'disponible', '{"detail":"5 images 4K + film 60 s + visite virtuelle 6 mois","famille":"studio"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'image_sup', 'Image 4K supplémentaire (abonnés)', 49, 490, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'film_sup', 'Film 60 s supplémentaire (abonnés)', 99, 990, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'visite_sup', 'Visite supplémentaire 6 mois, 50 h (abonnés)', 690, 6900, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'heure_visite_abonne', 'Heure de visite au-delà (abonnés)', 5, 50, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'heure_visite', 'Heure de visite au-delà (à l''acte)', 6, 60, null, 'disponible', '{"famille":"studio_depassement"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'rapport_faisabilite_parcelle', 'Rapport de faisabilité d''une parcelle (PDF)', 29, 290, null, 'disponible', '{"detail":"Pack express : parcelle, PLU, risques","famille":"rapport"}'::jsonb),
  ('2026-12-c', 'acte_euros', 'analyse_particulier_unite', 'Analyse express d''un bien (particulier)', 4.90, 49, null, 'disponible', '{"famille":"particulier"}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'copilot_quick', 'copilot_quick', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'copilot_advanced', 'copilot_advanced', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'analyse_rapide', 'analyse_rapide', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'facade_low', 'facade_low', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'facade_medium', 'facade_medium', 2, 20, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'facade_high', 'facade_high', 4, 40, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'scan_opportunites', 'scan_opportunites', 0.50, 5, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'refresh_veille', 'refresh_veille', 3, 30, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'rendu_ia', 'rendu_ia', 1.50, 15, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'acte_jetons', 'export_rapport_ia', 'export_rapport_ia', 1, 10, null, 'disponible', '{}'::jsonb),
  ('2026-12-c', 'module_mission', 'M01', 'Identification foncière et cadastre', 9, 90, null, 'disponible', '{"dependances":[],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M02', 'Lecture du plan déposé', 0, 0, null, 'bientot', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"moteur","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M03', 'Urbanisme et PLU', 19, 190, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":true,"nature":"calcul","prix_reduit_ht_eur":9,"prix_reduit_jetons":90}'::jsonb),
  ('2026-12-c', 'module_mission', 'M04', 'Risques', 5, 50, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"terrain","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M05', 'Étude de marché', 29, 290, null, 'disponible', '{"dependances":[{"code":"M01","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M06', 'Programme et faisabilité', 49, 490, null, 'disponible', '{"dependances":[{"code":"M03","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M02","sorte":"conseillee"}],"executant":"edge","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M07', 'Maquette 3D et volumétrie', 49, 490, null, 'bientot', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M08', 'Plans d''architecte', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M09', 'Maquette BIM (IFC)', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M10', 'Contrôle PMR', 49, 490, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M11', 'Structure (prédimensionnement)', 49, 490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"}],"executant":"moteur","groupe":"conception","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M12a', 'Chiffrage par corps d''état', 79, 790, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M12b', 'DPGF', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M09","sorte":"obligatoire"},{"code":"M11","sorte":"conseillee"}],"executant":"moteur","groupe":"economie","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M13', 'Bilan promoteur', 39, 390, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M12a","sorte":"substituable","substitut":"ratio"},{"code":"M05","sorte":"substituable","substitut":"saisie"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M13b', 'Trésorerie et TRI', 29, 290, null, 'bientot', '{"dependances":[{"code":"M13","sorte":"obligatoire"}],"executant":"edge","groupe":"economie","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M14', 'Perspective photoréaliste', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu","paliers":[{"prix_ht_eur":590,"prix_jetons":5900,"quantite":5}],"unite":"vue"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M15', 'Film 60 s', 149, 1490, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M16', 'Visite virtuelle 360° (6 mois)', 1490, 14900, null, 'bientot', '{"dependances":[{"code":"M07","sorte":"obligatoire"}],"executant":"worker","groupe":"visuels","mention_professionnel":false,"nature":"rendu"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M17', 'Dossier banque', 0, 0, null, 'disponible', '{"dependances":[{"code":"M13","sorte":"obligatoire"},{"code":"M05","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M04","sorte":"obligatoire"},{"code":"M13b","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M18', 'Brochure commerciale (hors images)', 0, 0, null, 'disponible', '{"dependances":[{"code":"M06","sorte":"obligatoire"},{"code":"M05","sorte":"conseillee"},{"code":"M14","sorte":"conseillee"},{"code":"M08","sorte":"conseillee"}],"executant":"edge","groupe":"documents","mention_professionnel":false,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'module_mission', 'M19', 'Pièces préparatoires au permis', 290, 2900, null, 'bientot', '{"dependances":[{"code":"M08","sorte":"obligatoire"},{"code":"M03","sorte":"obligatoire"},{"code":"M10","sorte":"obligatoire"},{"code":"M14","sorte":"conseillee"}],"executant":"moteur","groupe":"documents","mention_professionnel":true,"nature":"calcul"}'::jsonb),
  ('2026-12-c', 'pack_mission', 'express', 'Pack express', 29, 290, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1}],"somme_modules_ht_eur":33}'::jsonb),
  ('2026-12-c', 'pack_mission', 'faisabilite', 'Pack Faisabilité', 119, 1190, null, 'disponible', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1}],"somme_modules_ht_eur":150}'::jsonb),
  ('2026-12-c', 'pack_mission', 'dossier_banque', 'Pack Dossier banque', 479, 4790, null, 'bientot', '{"modules":[{"code":"M01","quantite":1},{"code":"M03","quantite":1},{"code":"M04","quantite":1},{"code":"M05","quantite":1},{"code":"M06","quantite":1},{"code":"M13","quantite":1},{"code":"M07","quantite":1},{"code":"M12a","quantite":1},{"code":"M13b","quantite":1},{"code":"M17","quantite":1},{"code":"M14","quantite":1}],"somme_modules_ht_eur":456}'::jsonb),
  ('2026-12-c', 'pack_mission', 'commercialisation', 'Pack Commercialisation', 2129, 21290, null, 'bientot', '{"modules":[{"code":"M07","quantite":1},{"code":"M14","quantite":5},{"code":"M15","quantite":1},{"code":"M16","quantite":1},{"code":"M18","quantite":1}],"somme_modules_ht_eur":2278}'::jsonb),
  ('2026-12-c', 'abonnement', 'basique', 'Découverte', 0, 0, null, 'disponible', '{"famille":"plateforme","jetons_mensuels":0,"prix_annuel_mensuel_ht":null}'::jsonb),
  ('2026-12-c', 'abonnement', 'avance', 'Indépendant', 49, 490, null, 'disponible', '{"famille":"plateforme","jetons_mensuels":200,"prix_annuel_mensuel_ht":39}'::jsonb),
  ('2026-12-c', 'abonnement', 'pro', 'Pro', 149, 1490, null, 'disponible', '{"famille":"plateforme","jetons_mensuels":800,"prix_annuel_mensuel_ht":129}'::jsonb),
  ('2026-12-c', 'abonnement', 'studio_essentiel', 'Essentiel', 390, 3900, null, 'disponible', '{"famille":"studio","prix_annuel_mensuel_ht":null}'::jsonb),
  ('2026-12-c', 'abonnement', 'studio_pro', 'Pro', 1190, 11900, null, 'disponible', '{"famille":"studio","prix_annuel_mensuel_ht":null}'::jsonb),
  ('2026-12-c', 'abonnement', 'studio_entreprise', 'Entreprise', 2990, 29900, null, 'disponible', '{"famille":"studio","prix_annuel_mensuel_ht":null}'::jsonb),
  ('2026-12-c', 'abonnement', 'api_starter', 'Starter', 49, 490, null, 'disponible', '{"credits":10000,"famille":"api","prix_annuel_mensuel_ht":39,"recharge_par_mille_ht":5.9}'::jsonb),
  ('2026-12-c', 'abonnement', 'api_growth', 'Growth', 149, 1490, null, 'disponible', '{"credits":50000,"famille":"api","prix_annuel_mensuel_ht":119,"recharge_par_mille_ht":3.5}'::jsonb),
  ('2026-12-c', 'abonnement', 'api_scale', 'Scale', 499, 4990, null, 'disponible', '{"credits":250000,"famille":"api","prix_annuel_mensuel_ht":400,"recharge_par_mille_ht":2.4}'::jsonb),
  ('2026-12-c', 'parametre', 'studio_remise_abonnes_pct', 'Studio 3D — remise des abonnés Pro', 0, 0, null, 'disponible', '{"unite":"pct","valeur":15}'::jsonb),
  ('2026-12-c', 'parametre', 'studio_remise_annuelle_pct', 'Studio 3D — remise du paiement annuel', 0, 0, null, 'disponible', '{"unite":"pct","valeur":10}'::jsonb),
  ('2026-12-c', 'parametre', 'studio_offre_pilote_pct', 'Studio 3D — remise de l’offre pilote (pack lancement)', 0, 0, null, 'disponible', '{"unite":"pct","valeur":40}'::jsonb)
on conflict (version_grille, genre, code) do nothing;
-- <<< FIN DU CATALOGUE GÉNÉRÉ

-- Activation, en deux temps (l'index « une seule version active » est vérifié ligne à ligne) : seule la colonne
-- « active » change (le déclencheur de gel l'autorise).
update public.billing_catalogue_versions set active = false where active and version_grille <> '2026-12-c';
update public.billing_catalogue_versions set active = true where version_grille = '2026-12-c' and not active;

-- Contrôles : version active 2026-12-c ; prix du film ; statuts inchangés ; les lignes de 2026-12-b toutes présentes,
-- plus les abonnements et paramètres.
do $$
declare
  v_active text;
begin
  select version_grille into v_active from public.billing_catalogue_versions where active;
  if v_active is distinct from '2026-12-c' then
    raise exception 'Activation de 2026-12-c non faite (active : %)', v_active;
  end if;
  if (select prix_ht_eur from public.billing_catalogue where version_grille = '2026-12-c' and genre = 'module_mission' and code = 'M15') <> 149
     or (select prix_jetons from public.billing_catalogue where version_grille = '2026-12-c' and genre = 'module_mission' and code = 'M15') <> 1490
     or (select prix_ht_eur from public.billing_catalogue where version_grille = '2026-12-c' and genre = 'acte_euros' and code = 'film_60s') <> 149 then
    raise exception 'Prix du film incorrect dans 2026-12-c';
  end if;
  if (select statut_offre from public.billing_catalogue where version_grille = '2026-12-c' and genre = 'module_mission' and code = 'M14') <> 'bientot' then
    raise exception 'M14 doit rester « bientôt » (verrou de vente des images)';
  end if;
  if exists (select 1 from public.billing_catalogue b where b.version_grille = '2026-12-b'
              and not exists (select 1 from public.billing_catalogue c where c.version_grille = '2026-12-c'
                                and c.genre = b.genre and c.code = b.code)) then
    raise exception 'Ligne de 2026-12-b absente de 2026-12-c';
  end if;
  if (select count(*) from public.billing_catalogue where version_grille = '2026-12-c' and genre in ('abonnement', 'parametre')) <> 12 then
    raise exception 'Abonnements (9) et paramètres (3) attendus dans 2026-12-c';
  end if;
end $$;

commit;
