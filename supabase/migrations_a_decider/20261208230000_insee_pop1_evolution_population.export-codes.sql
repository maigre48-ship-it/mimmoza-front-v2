-- INSEE-POP-1 — Étape 1 : export des codes de public.insee_socioeco_communes (LECTURE SEULE).
-- Éditeur SQL de Supabase : coller, « Run », puis « Export » → « Download CSV » ; enregistrer le fichier sous
--   %USERPROFILE%\Downloads\insee_socioeco_codes.csv
-- Attendu le 08/12/2026 : 34 930 lignes (34 929 FILOSOFI 2021 + 1 TEST_ONLY 2022).
-- Le script s'en sert pour détecter la géographie (COG) de la table et compter les lignes que la mise à jour doit toucher.
select code_commune, annee, source
  from public.insee_socioeco_communes
 order by code_commune, annee;
