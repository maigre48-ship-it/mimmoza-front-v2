# INSEE-POP-1 — Préparer l'alimentation de `insee_socioeco_communes.evolution_population_5y`

Branche `insee-pop-1`, partie de `correctifs-audit2-1` = 24a12287. Nuit du 08/12/2026, Albé absent.
**Rien n'a été écrit en base** : en production, uniquement des `SELECT` (projet `fwvrqngbafqdaekbdfnm`). Aucune fonction
Edge touchée, `supabase/functions/copilot-chat` non touché, aucun paquet installé, aucun test existant modifié.

## 1. État des lieux (production, lecture seule, 08/12/2026)

### La table
- `public.insee_socioeco_communes` : 18 colonnes, **clé primaire `(code_commune, annee)`**, index sur `code_commune`,
  `annee` et `left(code_commune, 2)`. RLS active, une seule politique : `SELECT` pour `authenticated`. 13 Mo.
- Déclencheur `trg_insee_socioeco_updated_at` (BEFORE UPDATE → `set_updated_at()` : `updated_at = now()`).
- Une vue en dépend : `v_insee_socioeco_communes_latest` (DISTINCT ON code_commune, tri `annee desc, updated_at desc`).
- Contenu :

| annee | source | lignes | codes distincts | evolution_population_5y renseignée | revenu_median_eur renseigné | updated_at |
|---|---|---|---|---|---|---|
| 2021 | FILOSOFI | 34 929 | 34 929 | **0** | 5 346 | 20/02 → 19/03/2026 |
| 2022 | TEST_ONLY | 1 (64065 Ascain) | 1 | 0 | 1 | 19/03/2026 |

- `evolution_revenu_5y` est **également vide** (0/34 930) — hors mission, signalé.
- **Pas de colonne population** dans la table, ni de millésime de population : il faut une source externe.
- Codes : tous au format Insee (`^[0-9][0-9AB][0-9]{3}$`). Présents : les 45 arrondissements municipaux (Paris 20,
  Lyon 9, Marseille 16) **et** les communes 75056, 69123, 13055 ; Corse (2A/2B) ; DOM : seulement Martinique (972, 34)
  et La Réunion (974, 24) — ni Guadeloupe, ni Guyane, ni Mayotte (couverture Filosofi).
- Géographie probable de la table : **COG 2022** (34 929 − 45 arrondissements = 34 884 communes ; + 71 communes de
  971/973/976 absentes = 34 955 = nombre de communes au 01/01/2022). C'est une **hypothèse** : le script la vérifie
  lui-même avec la table de passage (détection automatique, refus en dessous de 98 % de codes reconnus).

### Comment la table a été remplie
- `git grep -i "insee_socioeco\|filosofi\|socioeco"` sur tout 24a12287 (dont `scripts/` et `supabase/`) : **aucun script
  d'import** dans le dépôt. Les seules mentions sont des lectures (fonctions Edge, `MarchePage.tsx`, journaux, goldens).
  Import fait hors dépôt en février–mars 2026 (horodatages `updated_at`), source Filosofi 2021.
- Autres tables vues au passage : `insee_pop_historique (code_commune, annee, population, source)` existe mais est
  **vide** (0 ligne) ; `demography_metrics.population_growth_5y` aussi (0 ligne) ; `insee_demographie_communes`
  (RP « POP2 », un seul millésime, 34 893 lignes) et `insee_communes_stats` (population, sans millésime) : une seule
  année chacune, inutilisables pour une évolution.

### Ce que doit contenir la colonne
- Affichage promoteur (`src/spaces/promoteur/etudes/marche/MarchePage.tsx`, ligne 2402) : « **Évo. pop. 5 ans** »,
  `formatPercent(n, true)` → `+2,3%` : un **pourcentage** (pas une fraction), signé, 1 décimale à l'écran.
- Calcul de référence déjà en production dans `market-study-promoteur-v1` (`fetchPopulationEvolutionApi`) :
  `((pop_récente − pop_5_ans_avant) / pop_5_ans_avant) × 100`, arrondi à 0,1 : **évolution totale sur la période, en %**.
  La valeur de la table n'y sert que de repli (`popEvolApi ?? popEvol.evolution_population_5y`) ; pour
  `market-study-investisseur-v1`, la table est la **seule** source (`fetchPopulationEvolution` → module
  `_shared/insee/evolutionPopulation.ts` de CORRECTIFS-AUDIT2-1, qui arrondit à 2 décimales).
- **Incohérence signalée (hors périmètre, rien modifié)** : `getEconomicMomentumV2` (MarchePage.tsx ~2222) écrit
  `pop. +x%/an` et applique des seuils annuels (> 1 → « dynamique ») à cette même valeur, qui est un total sur 5 ans.

## 2. Source officielle retenue

| | Fichier 1 — populations | Fichier 2 — table de passage |
|---|---|---|
| Titre Insee | **Historique des populations communales — Recensements de la population 1876-2023** | **Tables de passage des communes** — table de passage annuelle, géographie au 01/01/2025 |
| Page | https://www.insee.fr/fr/statistiques/3698339 | https://www.insee.fr/fr/information/7671867 |
| Fichier | https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx | https://www.insee.fr/fr/statistiques/fichier/7671867/table_passage_annuelle_2025.zip |
| Format, taille | xlsx, 6 Mo (onglets : données, liste des variables, documentation) | zip (xlsx dedans), 938 Ko |
| Parution | 18/12/2025 | page mise à jour le 19/03/2026 (tables 2025 corrigées le 06/05/2025) |
| Contenu | population municipale par commune, **toutes les années dans une seule géographie (COG 2025)**, France hors Mayotte ; Paris par arrondissement ; Lyon et Marseille en commune entière seulement | pour chaque commune 2025, son code dans chaque géographie depuis 2003 (colonnes `CODGEO_aaaa`) |

- **Millésimes retenus : 2017 → 2023, ramené à 5 ans** (voir décision D2). La base contient aussi 2018 si Albé
  préfère « 2018 → 2023 brut » (voir D2).
- **Licence / conditions** : les pages ne citent pas « Licence Ouverte Etalab ». Les *Conditions générales* de l'Insee
  (https://www.insee.fr/fr/information/2381855, art. 2) concèdent la réutilisation **gratuite, y compris commerciale,
  sans licence**, à trois conditions : ne pas altérer les données ni en dénaturer le sens, **mentionner la source et la
  date de dernière mise à jour**, ne pas utiliser le logo Insee. Mention à afficher, par exemple :
  « Source : Insee, Historique des populations communales 1876-2023 (mise à jour 18/12/2025), calcul Mimmoza. »
  (La « valeur ramenée à 5 ans » est un calcul : le dire, pour ne pas « dénaturer ».)
- Pourquoi pas deux fichiers « populations légales » séparés de 5 ans : chacun est dans la géographie de son année ;
  il faudrait réconcilier deux géographies en plus de celle de la table. La base historique est déjà dans une seule
  géographie (2025) : seule la correspondance table → 2025 reste à faire, avec la table de passage du **même** millésime.
- Téléchargement depuis la VM / le conteneur : **refusé par le proxy** (403 sur www.insee.fr), non contourné. Les
  noms de colonnes (`CODGEO`, `PMUNaa`, `CODGEO_aaaa`) n'ont donc **pas pu être vérifiés sur les vrais fichiers** ; le
  script les cherche dans les 60 premières lignes de chaque onglet, accepte `PMUNaa` ou `PMUNaaaa`, et s'arrête avec
  un message clair s'il ne les trouve pas (au pire : ouvrir le fichier, repérer l'en-tête, et me le dire).

## 3. Décisions prises seul (toutes réversibles)

- **D1 — Source** : la base historique en géographie unique (§ 2) plutôt que deux fichiers de populations légales.
- **D2 — Millésimes 2017 → 2023, « ramené à 5 ans »** : `((P2023 / P2017)^(5/6) − 1) × 100`, 2 décimales.
  L'Insee écrit sur la page de la base : les millésimes 2019 à 2023 doivent **exceptionnellement** être comparés à des
  millésimes distants **d'au moins 6 ans** (report de l'enquête 2021). 2018 → 2023 serait donc une comparaison que
  l'Insee déconseille ; 2017 → 2023 brut mettrait un écart de 6 ans dans une colonne « 5 ans ». La conversion
  géométrique garde la comparaison valide et l'unité de la colonne. **À trancher par Albé** ; alternative en une
  option : `--debut 2018 --methode brute --forcer-comparabilite` (5 ans brut, comme `fetchPopulationEvolutionApi`).
  Ordre de grandeur de l'écart entre les deux : quelques dixièmes de point.
- **D3 — Unité** : pourcentage total sur 5 ans (2 décimales), comme `fetchPopulationEvolutionApi`.
- **D4 — Fusions** : une ligne de la table dont la commune a fusionné après le millésime de la table (commune absorbée
  **ou** chef-lieu dont le périmètre a grandi) reste **NULL** (`fusion_posterieure`) : sa population propre n'existe
  plus dans la source. Option `--fusions perimetre-actuel` pour leur donner l'évolution de la commune nouvelle
  (marquées `calcule_perimetre_actuel` dans le CSV). Scission → NULL. Code absent de la table de passage → NULL.
  Code renuméroté sans fusion (un pour un) → valeur de son code 2025.
- **D5 — Arrondissements** : Paris : chaque arrondissement a sa valeur ; la commune 75056 = somme des 20 arrondissements
  (même périmètre). Lyon et Marseille : la source n'a que la commune entière → les 25 arrondissements restent **NULL**
  (`arrondissement_non_couvert`). Les communes 69123 et 13055 sont renseignées.
- **D6 — Ligne de test** : `TEST_ONLY` (et `TEST`, `FIXTURE`, `DEMO`, comme le module de lecture) jamais mise à jour.
- **D7 — Où va le SQL de mise à jour** : **hors dépôt**, dans `C:\Users\maigr\Dev\insee-pop-1-sortie\` (option
  `--sortie`). Raisons : ≈ 35 000 valeurs ≈ **0,56 Mo** de données dérivées (mesuré sur un jeu synthétique de même
  taille), régénérable en 10 s depuis les fichiers Insee, et dépendant de deux fichiers qui ne sont pas dans le dépôt.
  Sont versionnés dans `supabase/migrations_a_decider/` les fichiers **fixes** : export des codes, vérification
  avant/après, retour arrière (préfixe `20261208230000_insee_pop1_evolution_population`).
- **D8 — Gardes du SQL généré** (tout ou rien, une seule transaction) : (1) refus si la colonne contient déjà une
  valeur ; (2) nombre de valeurs chargées = attendu ; (3) nombre de lignes mises à jour = celui calculé depuis
  l'export (sinon tout est annulé). Le retour arrière (remise à NULL de toute la colonne) est donc exact.
- **D9 — `updated_at`** : le déclencheur le met à l'heure de la mise à jour (puis du retour arrière). Accepté : colonne
  technique, aucune étude ne la lit ; la vue ne s'en sert qu'en départage d'une clé déjà unique.

## 4. Ce qui a été livré

| Fichier | Rôle |
|---|---|
| `scripts/insee/evolution-population.mjs` | préparateur (Node ≥ 22, paquet `xlsx` déjà au `package.json`) : lit les 3 fichiers, détecte la géographie, calcule, écrit SQL + CSV + rapport. Aucun réseau, aucune clé, aucune écriture en base. |
| `scripts/insee/evolution-population.test.mjs` | 11 tests sur fichiers synthétiques |
| `supabase/migrations_a_decider/20261208230000_insee_pop1_evolution_population.export-codes.sql` | étape 1 : export `code_commune, annee, source` |
| `…verification.sql` | vérification avant / après (lecture seule, rejouable) |
| `…rollback.sql` | retour arrière (remise à NULL) |

Sorties du script (hors dépôt) : `<horodatage>_insee_pop1_evolution_population.sql` (mise à jour gardée, lots de
1 000 valeurs dans une table temporaire), `<horodatage>_insee_pop1_valeurs.csv` (une ligne par code : valeur ou motif
du NULL, code 2025, populations début/fin), `<horodatage>_insee_pop1_rapport.md` (motifs, médiane, centiles,
évolution nationale, 30 plus fortes valeurs, **alertes**). Le script refuse et n'écrit rien si : millésime absent,
règle des 6 ans non respectée sans `--forcer-comparabilite`, base et table de passage pas dans la même géographie,
géographie de la table incertaine (< 98 %).

## 5. Mode d'emploi pas à pas (Windows, PowerShell)

**Étape 1 — Télécharger les deux fichiers Insee** (ou à la main depuis les pages du § 2) :
```powershell
Invoke-WebRequest -Uri "https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx" -OutFile "$HOME\Downloads\base-pop-historiques-1876-2023.xlsx"
Invoke-WebRequest -Uri "https://www.insee.fr/fr/statistiques/fichier/7671867/table_passage_annuelle_2025.zip" -OutFile "$HOME\Downloads\table_passage_annuelle_2025.zip"
Expand-Archive -Path "$HOME\Downloads\table_passage_annuelle_2025.zip" -DestinationPath "$HOME\Downloads\table_passage_annuelle_2025" -Force
Get-ChildItem "$HOME\Downloads\table_passage_annuelle_2025" -Recurse
```

**Étape 2 — Exporter les codes de la table** (lecture seule) : Supabase → SQL Editor → coller
`supabase/migrations_a_decider/20261208230000_insee_pop1_evolution_population.export-codes.sql` → Run →
**Export → Download CSV**. Puis (adapter le nom du fichier téléchargé si besoin) :
```powershell
Get-ChildItem "$HOME\Downloads\*.csv" | Sort-Object LastWriteTime | Select-Object -Last 1 | Move-Item -Destination "$HOME\Downloads\insee_socioeco_codes.csv"
(Get-Content "$HOME\Downloads\insee_socioeco_codes.csv").Count
```
Attendu : **34931** (34 930 lignes + l'en-tête). Moins → l'export a été tronqué (limite d'affichage de l'éditeur) :
recommencer en enlevant la limite. (Si on passe outre, la garde 3 du SQL annulera de toute façon la mise à jour.)

**Étape 3 — Lancer le préparateur** :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git switch insee-pop-1
node --test scripts/insee/evolution-population.test.mjs
$passage = (Get-ChildItem "$HOME\Downloads\table_passage_annuelle_2025" -Recurse -Include *.xlsx,*.xls,*.csv | Select-Object -First 1).FullName
node scripts/insee/evolution-population.mjs --population "$HOME\Downloads\base-pop-historiques-1876-2023.xlsx" --passage "$passage" --codes "$HOME\Downloads\insee_socioeco_codes.csv"
```
Puis lire le rapport :
```powershell
notepad (Get-ChildItem C:\Users\maigr\Dev\insee-pop-1-sortie\*_rapport.md | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
```
À vérifier dans le rapport **avant de continuer** : « Géographie de la table détectée » (attendu 2022, ≥ 98 %) ;
**aucune alerte** ; évolution nationale autour de **+2 %** (ordre de grandeur ; alerte hors de −3 / +8 %) ; médiane
proche de 0 à +3 % ; motifs `fusion_posterieure` de l'ordre de quelques centaines au plus ; `arrondissement_non_couvert`
= 25. Si l'en-tête n'est pas trouvé : le message cite les onglets lus — ouvrir le fichier et regarder la ligne d'en-tête.

**Étape 4 — Éditeur SQL de Supabase, dans cet ordre, une seule fois** :
1. coller `…_insee_pop1_evolution_population.verification.sql` → **AVANT** attendu : `lignes = 34930`, `renseignees = 0` ;
2. copier le SQL généré dans le presse-papiers, coller, Run :
   ```powershell
   Get-Content -Raw (Get-ChildItem C:\Users\maigr\Dev\insee-pop-1-sortie\*_evolution_population.sql | Sort-Object LastWriteTime | Select-Object -Last 1).FullName | Set-Clipboard
   ```
   Attendu : avis `INSEE-POP-1 : N lignes mises à jour`, puis `renseignees = N` (N = « Lignes de la table que le SQL
   doit mettre à jour » du rapport). Une erreur `INSEE-POP-1 : …` = rien n'a été modifié ;
3. recoller la vérification → **APRÈS** : `renseignees = N`, `hors_bornes = 0`, `test_only_renseignees = 0`,
   `lyon_marseille_arrondissements_renseignes = 0`, communes témoins = valeurs du fichier `_valeurs.csv` ;
4. en cas de souci uniquement : `…_insee_pop1_evolution_population.rollback.sql` (attendu ensuite : `renseignees = 0`).

Puis contrôle fonctionnel : une étude de marché **investisseur** sur une commune connue doit afficher l'évolution de la
population (après déploiement de `correctifs-audit2-1`, sans quoi la requête reste en erreur 400).

## 6. Tests

- `node --test scripts/insee/evolution-population.test.mjs` : **11/11** (VM, Node 22.23). Jeu synthétique : notes
  avant l'en-tête, `PMUNaa`, nombres « 1 900 », commune nouvelle (2 codes → 1), renumérotation, scission, code inconnu,
  population nulle ou manquante, Paris (somme des arrondissements), arrondissements Lyon/Marseille, ligne `TEST_ONLY`,
  détection de géographie, règle des 6 ans, refus en bout de chaîne (rien n'est écrit), classeur Excel synthétique
  (onglet de documentation d'abord, code numérique `1001` → `01001`).
- **Échelle réelle (synthétique)** : 34 900 communes × 42 colonnes en xlsx (44 Mo) + table de passage 35 000 lignes :
  **10,6 s, 394 Mo de mémoire**, SQL de **563 Ko**.
- **Le SQL a été exécuté sur un PostgreSQL 16 local jetable** (conteneur de l'agent, table recréée à l'identique de la
  production : colonnes, clé, déclencheur `set_updated_at`), avec le SQL généré du jeu synthétique (empreinte vérifiée
  identique à celle de la VM) : AVANT 0 → mise à jour 26 lignes (avis + contrôle) → vérification APRÈS conforme
  (TEST_ONLY et arrondissements de Lyon/Marseille à NULL) → **rejeu refusé** par la garde 1 (ROLLBACK, toujours 26) →
  **garde 3** : avec une ligne de plus pour un code, « 27 lignes au lieu de 26 », tout annulé (0) → **garde 2** :
  doublon dans un lot, tout annulé (0) → retour arrière : 0, rejouable. Base détruite ensuite.
- Vérification `…verification.sql` exécutée **en production** (lecture seule) : état AVANT confirmé (34 930 / 0).
- Non fait : lecture des **vrais** fichiers Insee (téléchargement bloqué) ; les tests ne sont pas branchés sur
  `npm test` (`scripts/lancer-tests.mjs` ne prend que `src/**/*.test.ts`, comme `scripts/dvf/importer-dvf.test.mjs`).

## 7. Récapitulatif pour Codex (autonome)

```
INSEE-POP-1 — branche insee-pop-1 (depuis correctifs-audit2-1 = 24a12287). Rien écrit en base.

Problème : public.insee_socioeco_communes (prod fwvrqngbafqdaekbdfnm ; clé (code_commune, annee) ; 34 929 lignes
FILOSOFI 2021 + 1 TEST_ONLY 2022 ; déclencheur set_updated_at) a evolution_population_5y (numeric) NULL partout.
La table n'a pas de population ; aucun script d'import dans le dépôt. Lue par market-study-investisseur-v1 (seule
source) et market-study-promoteur-v1 (repli), via supabase/functions/_shared/insee/evolutionPopulation.ts.
Sens attendu : % d'évolution totale sur 5 ans (comme fetchPopulationEvolutionApi du promoteur), affiché « Évo. pop. 5 ans ».

Source : Insee « Historique des populations communales 1876-2023 » (18/12/2025, géographie COG 2025, PMUNaa =
population municipale) https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx
+ table de passage annuelle 2025 https://www.insee.fr/fr/statistiques/fichier/7671867/table_passage_annuelle_2025.zip
(colonnes CODGEO_aaaa). Conditions Insee : réutilisation libre y compris commerciale, citer source + date de mise à jour.

Calcul par défaut : 2017 -> 2023 ramené à 5 ans : ((P2023/P2017)^(5/6) - 1) * 100, 2 décimales (l'Insee impose >= 6 ans
d'écart pour les millésimes 2019-2023). Alternative : --debut 2018 --methode brute --forcer-comparabilite.
Fusions postérieures à la géographie de la table (détectée via la table de passage, attendu 2022), scissions, codes
inconnus, arrondissements de Lyon/Marseille -> NULL (jamais de valeur inventée). Paris 75056 = somme des 20 arrondissements.
Option --fusions perimetre-actuel pour donner aux communes fusionnées l'évolution de la commune nouvelle.

Fichiers :
- scripts/insee/evolution-population.mjs (CLI + fonctions exportées ; paquet xlsx du dépôt ; aucun réseau)
- scripts/insee/evolution-population.test.mjs (11 tests synthétiques ; node --test scripts/insee/evolution-population.test.mjs)
- supabase/migrations_a_decider/20261208230000_insee_pop1_evolution_population.{export-codes,verification,rollback}.sql
Sortie (hors dépôt, défaut ..\insee-pop-1-sortie) : <h>_insee_pop1_evolution_population.sql (BEGIN ; garde « colonne
vide » ; table temporaire ip1_evolution remplie par lots de 1000 ; UPDATE ... FROM hors sources TEST_ONLY/TEST/FIXTURE/DEMO ;
garde « nombre de lignes = attendu » sinon exception ; COMMIT), <h>_insee_pop1_valeurs.csv, <h>_insee_pop1_rapport.md.
Rollback = UPDATE ... SET evolution_population_5y = NULL (exact, car la mise à jour exige une colonne vide).

Commande : node scripts/insee/evolution-population.mjs --population <base-pop-historiques-1876-2023.xlsx>
  --passage <table_passage_annuelle_2025.xlsx dézippé> --codes <export CSV code_commune,annee,source>
Ordre en prod (éditeur SQL, par Albé) : verification -> SQL généré -> verification -> (rollback si besoin).
Testé : 11/11 ; SQL exécuté sur PostgreSQL 16 local (mise à jour, rejeu refusé, gardes 2 et 3, rollback) ; 35 000 communes
synthétiques en 10,6 s. Non testé sur les vrais fichiers Insee (téléchargement bloqué par le proxy).
Hors périmètre signalé : evolution_revenu_5y aussi vide ; MarchePage.tsx getEconomicMomentumV2 traite la valeur
comme un « %/an ».
```
