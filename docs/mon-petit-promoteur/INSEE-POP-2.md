# INSEE-POP-2 — Évolution de la population sur 5 ans : diagnostic, import Insee, migration

Branche `insee-pop-2`, créée sur `1333ad25` (= origin/main, production). 12/12/2026.
**Rien n'a été appliqué, importé, poussé ni déployé.** En production : uniquement des `SELECT` (projet
`fwvrqngbafqdaekbdfnm`). Aucune fonction Edge modifiée (les changements proposés sont décrits en § 7, AVANT/APRÈS).
Aucun paquet installé, aucune clé utilisée.

## 1. Pourquoi `evolution_population_5y` vaut NULL partout

Relevé en lecture seule le 12/12/2026 :

| Élément | État réel |
|---|---|
| `insee_socioeco_communes` | 34 930 lignes (34 929 FILOSOFI 2021 + 1 TEST_ONLY 2022 Ascain), **0** `evolution_population_5y` renseignée. Codes au bon format (PLM 75101–75120 / 69381–69389 / 13201–13216 présents, ainsi que 75056/69123/13055 ; Corse 2A/2B ; DOM : 972 et 974 seulement). |
| `insee_pop_historique` (code_commune varchar, annee smallint, population int, source ; PK (code, annee) ; RLS active sans politique) | **0 ligne**. Jamais alimentée. |
| `get_population_trend(p_commune, p_annees_recul)` (SECURITY DEFINER, authenticated + service_role) | lit `insee_pop_historique` → renvoie `{"found": false}` pour toute commune (vérifié sur 64065). |
| `demography_metrics.population_growth_5y`, `insee_projections_omphale`, `insee_rp_staging` | 0 ligne. |
| `insee_demographie_communes`, `insee_communes_stats` | une seule année de population chacune : inutilisables pour une évolution. |

**Cause : aucune donnée de population historique n'a jamais été chargée.** Ce n'est ni un problème de format de code
(les codes sont bons), ni un millésime manquant dans une table remplie : la table source est vide, et la colonne
cible n'a jamais été calculée. INSEE-POP-1 (MEP 17) n'a livré qu'un *préparateur* hors ligne (SQL généré à coller,
jamais exécuté) ; ses fichiers `migrations_a_decider/20261208230000_insee_pop1_*` sont un export de codes, une
vérification et un retour arrière — pas une migration d'alimentation.

Chaîne de lecture (production = origin/main) :

| Consommateur | Lit | Effet aujourd'hui |
|---|---|---|
| `market-study-investisseur-v1` → `_shared/insee/evolutionPopulation.ts` | `insee_socioeco_communes.evolution_population_5y` (seule source) | toujours NULL |
| `market-study-promoteur-v1` (`fetchPopulationEvolutionApi`, puis repli table) | API opendatasoft `population-francaise-communes`, puis la table | valeur de l'API si elle répond (non vérifiable d'ici : hôte bloqué), sinon NULL |
| `MarchePage.tsx` (« Évo. pop. 5 ans », dynamique économique en total 5 ans depuis MARCHE-EVOPOP-1) | ce que renvoie l'étude promoteur | idem |
| `smartscore-enriched-v3` `computeDemographicScore` | **rien** : `populationTrend: { trend: "unknown", annual_pct: null }` écrit en dur ; `get_population_trend` n'est appelé que dans un script Python de correctif jamais intégré (`apply_v4_patches.py`) | tendance toujours « unknown » |

Défaut supplémentaire trouvé dans `get_population_trend` : la fenêtre « N−5 » est `annee BETWEEN N−6 AND N−4` triée
par année décroissante → avec des séries annuelles elle prend **N−4** et divise par 5 : un « 5 ans » qui mesure 4 ans,
contraire à la règle Insee (≥ 5 ans, ≥ 6 ans pour les millésimes 2019–2023). Corrigé par la migration (§ 3).

## 2. Source officielle

| | Source A — recommandée | Source B — repli |
|---|---|---|
| Titre | Insee, **Populations municipales de 1968 à 2023** (jeu Melodi `DS_POPULATIONS_HISTORIQUES`) | Insee, **Historique des populations communales — Recensements 1876-2023** |
| Page | https://www.data.gouv.fr/datasets/populations-municipales-de-1968-a-2023 | https://www.insee.fr/fr/statistiques/3698339 |
| Fichier | https://www.data.gouv.fr/api/1/datasets/r/27361ae9-dcab-4312-97a1-48dab5f39218 (→ `https://api.insee.fr/melodi/file/DS_POPULATIONS_HISTORIQUES/DS_POPULATIONS_HISTORIQUES_CSV_FR`) | https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx |
| Format, taille | ZIP contenant du CSV, ≈ 5,1–5,3 Mo | xlsx, ≈ 6 Mo |
| Mise à jour | fichier du 30/12/2025 | parution du 18/12/2025 |
| Géographie | communes au 01/01/2025, France hors Mayotte | idem ; Paris par arrondissement, Lyon et Marseille en commune entière |
| Licence | **Licence Ouverte / Open Licence 2.0 (Etalab)** | conditions générales Insee : réutilisation libre y compris commerciale, citer la source et la date |

Avertissement Insee (page de la source B) : les recensements depuis 2006 ne se comparent qu'à **5 ans d'écart au
moins**, et **exceptionnellement à 6 ans au moins pour les millésimes 2019 à 2023** (report de l'enquête 2021).

Limites honnêtes : le réseau de l'agent (VM et conteneur) refuse `api.insee.fr`, `www.insee.fr` en téléchargement,
`www.data.gouv.fr/api` et opendatasoft. **Les colonnes exactes du CSV Melodi n'ont pas pu être vues.** L'importeur
reconnaît donc les deux structures possibles et s'arrête avec un message clair sinon :
- format « long » Melodi : `GEO` (`01001` ou `2025-COM-01001`), `TIME_PERIOD`, `OBS_VALUE`, `GEO_OBJECT` facultatif
  (seuls COM et ARM sont gardés), toute autre dimension à plusieurs valeurs est filtrée automatiquement sur la valeur
  « population municipale » (PMUN / POP_MUN / MUNICIP) ou par `--filtre COLONNE=VALEUR` ;
- format « large » base historique : `CODGEO` + `PMUNaa`/`PMUNaaaa` (CSV ou xlsx).

Mention à afficher dans l'application : « Source : Insee, populations municipales 1968-2023 (mise à jour
30/12/2025), évolution 2017-2023 ramenée à 5 ans, calcul Mimmoza. »

## 3. INSEE-POP-1 face au schéma actuel, et ce que change INSEE-POP-2

- Le schéma n'a pas bougé depuis le 08/12 (18 colonnes, 34 930 lignes, 0 valeur) : les trois fichiers
  `20261208230000_insee_pop1_*` restent **corrects** (lecture seule / remise à NULL).
- Ils **ne suffisent pas** : ils n'écrivent rien par eux-mêmes ; le préparateur demande trois fichiers (dont un export
  CSV de 34 931 lignes depuis l'éditeur, sujet à troncature) et produit un SQL de ≈ 0,56 Mo à coller ; surtout,
  `insee_pop_historique` reste vide, donc `get_population_trend` et tout futur smartscore démographique restent
  aveugles, et sa fenêtre N−4 n'est pas corrigée.
- INSEE-POP-2 remplace ce chemin par : **import des séries par l'API REST dans `insee_pop_historique`** (table déjà
  existante : aucune DDL avant l'import), puis **une migration courte** qui calcule la colonne en SQL depuis cette
  table et corrige `get_population_trend`. Les fonctions pures d'INSEE-POP-1 sont réutilisées (lecture xlsx,
  normalisation des codes, nombres).

### Fichiers de la branche

| Fichier | Rôle |
|---|---|
| `scripts/insee/importer-populations.mjs` | importeur (Node ≥ 22, aucun paquet nouveau ; CSV en flux, xlsx via le paquet `xlsx` déjà au package.json) : `--essai` (aucun réseau), import par lots de 1 000 avec reprise et fichier d'état, `--verifier` |
| `scripts/insee/importer-populations.test.mjs` | 18 tests node:test, fixtures fictives, faux PostgREST |
| `supabase/migrations_a_decider/20261212210000_insee_pop2_evolution_population.sql` | migration (gardes RAISE EXCEPTION, une transaction) |
| `…_insee_pop2_evolution_population.verification.sql` | vérification lecture seule (import, remplissage, témoins, fonction) |
| `…_insee_pop2_evolution_population_rollback.sql` | retour arrière (partie A ; partie B facultative pour vider l'import) |
| `docs/mon-petit-promoteur/INSEE-POP-2.md` | ce document |

### Ce que fait la migration (AVANT → APRÈS)

**`insee_socioeco_communes.evolution_population_5y`**
- AVANT : NULL sur 34 930 lignes.
- APRÈS : `round(((P2023 / P2017) ^ (5/6) − 1) × 100, 2)` pour chaque ligne (hors TEST_ONLY/TEST/FIXTURE/DEMO) dont
  le code a une population 2017 > 0 et 2023 dans l'import. Attendu ≈ 34 800 lignes. Restent NULL : les 25
  arrondissements de Lyon/Marseille (absents de la source), les communes absorbées depuis 2022 (code disparu en
  géographie 2025), la ligne de test.

**`get_population_trend`** (même signature, mêmes droits)
- AVANT : récent vs `annee BETWEEN N−6 AND N−4` (= N−4 en séries annuelles), `delta / 5` ; code non normalisé.
- APRÈS : récent vs la plus récente année ≤ N−5 (≤ N−6 si N ∈ 2019–2023), deltas ramenés à 5 et 10 ans par taux
  géométrique, `trend_annuel_pct` géométrique (2 décimales), code à 4 chiffres complété ; clés ajoutées `annee_n5`,
  `annee_n10`, `methode`, `source` (les anciennes clés sont gardées).

Gardes (sinon `INSEE-POP-2 : …` et rien n'est modifié) : écart ≥ 5 ans et ≥ 6 pour 2019–2023 ; colonnes et types
attendus ; colonne cible vide ; import présent (≥ 34 000 lignes en 2017 et en 2023) et uniquement des sources de
l'importeur ; `get_population_trend` identique au relevé du 12/12 (md5 du corps sans retours chariot
`92456a0d…`) ; nombre de lignes mises à jour = nombre calculé et ≥ 33 500 ; médiane dans [−5 ; +10] % ; évolution
France entière dans [−3 ; +8] % ; aucune ligne de test touchée ; nouvelle fonction en place et droits inchangés
(authenticated, service_role, pas anon).

### Tests réalisés

- `node --test scripts/insee/importer-populations.test.mjs` : **18/18** (VM, Node 22.23) ; `evolution-population.test.mjs`
  (INSEE-POP-1) : 11/11, inchangé.
- Échelle réelle (synthétique) : CSV long de 83 Mo, 802 700 lignes (2 mesures, années 1968–2023) → 628 200 lignes
  retenues, **10,5 s, 400 Mo** de mémoire, 629 lots.
- **SQL exécuté sur un PostgreSQL 16 local jetable** (table, déclencheur, vue et fonction recréés à l'identique,
  md5 de la fonction = production) : migration sans import → refusée ; import synthétique (626 184 lignes) ; migration
  (fichier converti en **CRLF** comme sous Windows) → 34 788 lignes, témoins exacts, fonction corrigée, droits
  inchangés ; rejeu → refusé ; retour arrière (CRLF) → 0 valeur et **fonction restaurée au md5 exact de la production**
  (`f95be2fe…`) ; rejeu du retour → refusé ; migration à nouveau → OK ; retour A+B → import vidé ; gardes « fonction
  modifiée », « source étrangère », « 2018 sans forcer » → refus, rien modifié. Base détruite ensuite.
- Non fait : lecture des **vrais** fichiers Insee (téléchargement bloqué) ; envoi réel vers PostgREST (faux serveur).

## 4. Étapes pour Albé (PowerShell)

Votre copie de travail `mimmoza-front-v2` contient des modifications d'une autre conversation : **ne pas y faire de
`git switch`**. On travaille dans un dossier à part (worktree).

**Étape 0 — récupérer la branche dans un dossier séparé**
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\_wt-insee-pop-2 insee-pop-2
cd C:\Users\maigr\Dev\_wt-insee-pop-2
git log --oneline -1
node --test scripts\insee\importer-populations.test.mjs
```
Attendu : `# pass 17`, `# skipped 1` (le test xlsx est sauté : pas de node_modules dans ce dossier), `# fail 0`.
(Avec `$env:NODE_PATH = "C:\Users\maigr\Dev\mimmoza-front-v2\node_modules"` : `# pass 18`.)

**Étape 1 — télécharger la source A (manuel)**
Navigateur : https://www.data.gouv.fr/datasets/populations-municipales-de-1968-a-2023 → ressource « Populations
municipales de 1968 à 2023 » → Télécharger. Ou en PowerShell :
```powershell
New-Item -ItemType Directory -Force C:\Users\maigr\Dev\_insee-brut | Out-Null
Invoke-WebRequest -Uri "https://www.data.gouv.fr/api/1/datasets/r/27361ae9-dcab-4312-97a1-48dab5f39218" -OutFile "C:\Users\maigr\Dev\_insee-brut\DS_POPULATIONS_HISTORIQUES.zip"
Expand-Archive -Path "C:\Users\maigr\Dev\_insee-brut\DS_POPULATIONS_HISTORIQUES.zip" -DestinationPath "C:\Users\maigr\Dev\_insee-brut\DS_POPULATIONS_HISTORIQUES" -Force
Get-ChildItem C:\Users\maigr\Dev\_insee-brut -Recurse | Select-Object FullName, Length
$fichier = (Get-ChildItem C:\Users\maigr\Dev\_insee-brut\DS_POPULATIONS_HISTORIQUES -Recurse -Filter *.csv | Sort-Object Length -Descending | Select-Object -First 1).FullName
$fichier
```
(Le plus gros CSV du zip est celui des données ; les petits sont des métadonnées.)

**Étape 2 — essai (aucune écriture, aucun réseau, aucune clé)**
```powershell
cd C:\Users\maigr\Dev\_wt-insee-pop-2
node scripts\insee\importer-populations.mjs --essai --fichier "$fichier"
```
À lire : `verdict` = « OK pour import » ; `alertes` vide ; `par_annee` ≈ 34 900 codes par année de 2006 à 2023 et
`total` ≈ 61–68 millions ; `temoins` = chiffres du § 5 (64065 : 2017 = 4194, 2023 = 4658 ; 69266 : 147712 / 163684 ;
97411 : 147931 / 155634 ; 75116 : 166361 / 159386) ; `lignes_a_importer` ≈ 630 000.
Si l'en-tête n'est pas reconnu ou qu'une colonne a plusieurs valeurs, le message dit quoi faire (`--filtre
COLONNE=VALEUR`) : me copier le message.
Repli source B (xlsx) : télécharger le xlsx du § 2 dans `C:\Users\maigr\Dev\_insee-brut\`, puis indiquer à Node le
paquet `xlsx` déjà installé dans le dépôt principal (rien n'est installé) :
```powershell
$env:NODE_PATH = "C:\Users\maigr\Dev\mimmoza-front-v2\node_modules"
$fichier = "C:\Users\maigr\Dev\_insee-brut\base-pop-historiques-1876-2023.xlsx"
node scripts\insee\importer-populations.mjs --essai --fichier "$fichier"
```
(vérifié : avec `NODE_PATH`, le test xlsx passe aussi — 18/18.)

**Étape 3 — variables (la clé n'est ni affichée, ni écrite, ni passée en argument)**
```powershell
$env:SUPABASE_URL = "https://fwvrqngbafqdaekbdfnm.supabase.co"
$cle = Read-Host -AsSecureString "Clé service_role (Supabase > Project Settings > API Keys)"
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $cle).Password
Remove-Variable cle
```

**Étape 4 — import (≈ 630 lots ; quelques minutes) puis contrôle**
```powershell
node scripts\insee\importer-populations.mjs --fichier "$fichier"
node scripts\insee\importer-populations.mjs --verifier --fichier "$fichier"
```
Attendu : `Terminé : {... "en_base": N ...}` puis `Aucun écart.` En cas de coupure : relancer **la même commande** —
le fichier d'état `…csv.insee_pop_historique.etat.json` (à côté du CSV) permet la reprise sans doublon.

**Étape 5 — éditeur SQL de Supabase (jamais `supabase db push`)**
1. Vérification, blocs 1 et 2 (sélectionner le bloc → Run) :
   ```powershell
   Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\_wt-insee-pop-2\supabase\migrations_a_decider\20261212210000_insee_pop2_evolution_population.verification.sql | Set-Clipboard
   ```
   Attendu : ≈ 34 900 codes par année ; bloc 2 : 25 arrondissements Lyon/Marseille + quelques dizaines de communes
   absorbées depuis 2022.
2. Migration (coller, Run, une seule fois) :
   ```powershell
   Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\_wt-insee-pop-2\supabase\migrations_a_decider\20261212210000_insee_pop2_evolution_population.sql | Set-Clipboard
   ```
   Attendu : avis `INSEE-POP-2 : N lignes mises à jour (attendu N), médiane … %, France … %` puis `get_population_trend
   corrigée, droits inchangés`, et le tableau final `renseignees ≈ 34 800`, `test_only_renseignees = 0`.
   Une erreur `INSEE-POP-2 : …` = rien n'a été modifié : me la copier.
3. Recoller la vérification : blocs 3 à 6 (témoins : `en_base` = `recalcule` = valeurs du § 5 ; `version_insee_pop2 = true`,
   `anon_execute = false`).

**Étape 6 — nettoyage**
```powershell
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
cd C:\Users\maigr\Dev
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove C:\Users\maigr\Dev\_wt-insee-pop-2
```

Effet visible sans aucun déploiement : études **investisseur** (lisent la table) ; études **promoteur** quand l'API
opendatasoft ne répond pas. Le smartscore et la priorité « table d'abord » du promoteur demandent les changements Edge
du § 7.

## 5. Effet attendu sur les communes témoins

Évolution « ramenée à 5 ans » = ((P2023 / P2017)^(5/6) − 1) × 100 ; populations municipales Insee.

| Commune | P2017 | P2023 | Source des chiffres | Brut 2017→2023 | Taux annuel | **Valeur attendue** |
|---|---|---|---|---|---|---|
| Paris 16e (75116) | 166 361 | 159 386 | Insee, dossier complet ARM 75116 (POP T2, RP2017/RP2023 ; TCAM −0,7) | −4,19 % | −0,71 %/an | **−3,51** |
| Ascain (64065) | 4 194 | 4 658 | Insee, dossier complet COM-64065 (POP T2 ; TCAM 2017-2023 +1,8) | +11,06 % | +1,76 %/an | **+9,14** |
| Lyon 6e (69386) | 51 777 | 49 385 | 2017 : Insee, populations légales 2017, Rhône (`statistiques/fichier/4265439/dep69.pdf`) ; 2023 : citypopulation.de d'après l'Insee (source secondaire) | −4,62 % | −0,79 %/an | **NULL** (absent de la source ; −3,86 si un jour importé) |
| Villeurbanne (69266) | 147 712 | 163 684 | 2017 : même PDF Insee ; 2023 : Insee, populations de référence 2023 Rhône (`8680740/PopRef2023_dep69_RHONE.pdf`, TCAM 2017-2023 +1,7) | +10,81 % | +1,73 %/an | **+8,93** |
| Saint-Denis, La Réunion (97411) | 147 931 | 155 634 | 2017 : Insee, populations légales 2017, La Réunion (`4265439/dep974.pdf`) ; 2023 : `8680740/PopRef2023_dep974_LA REUNION.pdf` (TCAM +0,8) | +5,21 % | +0,85 %/an | **+4,32** |
| (Lyon, 69123) | 516 092 | 519 127 | mêmes PDF Rhône | +0,59 % | +0,10 %/an | +0,49 |

Les taux annuels recalculés retombent sur les TCAM publiés par l'Insee : les couples de chiffres sont cohérents. Les
valeurs exactes en base viendront du fichier importé (géographie 2025) ; un écart de quelques habitants est possible.
`get_population_trend` rendra par exemple pour Ascain `delta_5ans_pct 9.1`, `trend_annuel_pct 1.76`, `annee_n5 2017`.

## 6. Décisions à prendre (Albé)

- **D1 — Source** : A (Melodi CSV, Licence Ouverte) recommandée ; B (xlsx) en repli.
- **D2 — Méthode** (reprise d'INSEE-POP-1) : 2017 → 2023 ramené à 5 ans (défaut, conforme à la règle Insee des 6 ans).
  Alternative : 2018 → 2023 brut (modifier `c_debut := 2018` et `c_forcer_comparabilite := true` dans la migration),
  déconseillée par l'Insee.
- **D3 — Communes nouvelles depuis 2022** : le chef-lieu reçoit l'évolution du périmètre 2025 (cohérente dans le
  temps, mais d'un territoire plus grand que la ligne Filosofi) ; les communes absorbées restent NULL. INSEE-POP-1
  mettait aussi le chef-lieu à NULL (table de passage) : à trancher ; le bloc 2 de la vérification les compte.
- **D4 — Arrondissements de Lyon/Marseille** : NULL (la source n'a que la commune entière). Les remplir demanderait
  deux fichiers de populations légales/de référence (2017 et 2023, onglet arrondissements) : petit lot séparé.
- **D5 — Smartscore** : brancher `get_population_trend` (§ 7.1) et choisir les poids.
- **D6 — Promoteur** : préférer la table à l'API opendatasoft (§ 7.2) pour une seule méthode partout.
- **D7 — Abandonner le chemin INSEE-POP-1** (préparateur + SQL généré) au profit d'INSEE-POP-2 : recommandé ; ses
  fichiers restent valides, ne pas exécuter les deux (la migration POP-2 refuse si la colonne est déjà remplie).
- Hors périmètre signalé : `evolution_revenu_5y` est aussi vide (0/34 930) ; `insee_pop_historique` accorde
  INSERT/UPDATE/DELETE à `anon` et `authenticated` (sans effet tant que la RLS n'a aucune politique, mais à révoquer
  par hygiène).

## 7. Changements Edge proposés (NON faits — à intégrer plus tard, après la migration)

### 7.1 `supabase/functions/smartscore-enriched-v3/index.ts`, `computeDemographicScore` (l. 362-372)

AVANT :
```ts
type DemographicScoreResult = { score: number; populationTrend: PopulationTrendResult | null; details: { population_score: number | null; age_adequacy_score: number | null; income_score: number | null } };
async function computeDemographicScore(_c: string, insee: any, projNature: string): Promise<DemographicScoreResult | null> {
  if (!insee) return null;
  …(popScore, ageScore, incScore inchangés)…
  return { score: Math.round(popScore * 0.30 + ageScore * 0.35 + incScore * 0.35), populationTrend: { trend: "unknown", annual_pct: null }, details: { population_score: popScore, age_adequacy_score: ageScore, income_score: incScore } };
}
```
APRÈS :
```ts
type DemographicScoreResult = { score: number; populationTrend: PopulationTrendResult | null; details: { population_score: number | null; age_adequacy_score: number | null; income_score: number | null; trend_score: number | null } };
async function computeDemographicScore(c: string, insee: any, projNature: string): Promise<DemographicScoreResult | null> {
  if (!insee) return null;
  …(popScore, ageScore, incScore inchangés)…
  // INSEE-POP-2 : tendance réelle (get_population_trend sur insee_pop_historique), taux annuel géométrique.
  let populationTrend: PopulationTrendResult = { trend: "unknown", annual_pct: null };
  let trendScore: number | null = null;
  if (supabase && c) {
    try {
      const { data, error } = await supabase.rpc("get_population_trend", { p_commune: c, p_annees_recul: 10 });
      if (error) console.warn("[SmartScore V4] population_trend :", error.message);
      else if (data?.found && typeof data.trend_annuel_pct === "number") {
        const a = data.trend_annuel_pct;
        populationTrend = { trend: a >= 0.3 ? "croissance" : a <= -0.3 ? "declin" : "stable", annual_pct: a };
        trendScore = Math.max(0, Math.min(100, Math.round(50 + a * 30)));
      }
    } catch (e) { console.warn("[SmartScore V4] population_trend :", String(e).slice(0, 120)); }
  }
  const score = trendScore == null
    ? Math.round(popScore * 0.30 + ageScore * 0.35 + incScore * 0.35)
    : Math.round(popScore * 0.20 + trendScore * 0.20 + ageScore * 0.30 + incScore * 0.30);
  return { score, populationTrend, details: { population_score: popScore, age_adequacy_score: ageScore, income_score: incScore, trend_score: trendScore } };
}
```
(`supabase` est la constante de module l. 549 ; l'appel l. 1779 passe déjà `communeInsee`. Poids = décision D5.
Ne pas réutiliser `demographic_signal_v4.ts` tel quel : il divise `population_n5` par 5 alors que l'écart est
désormais de 6 ans — utiliser `trend_annuel_pct`.)

### 7.2 `supabase/functions/market-study-promoteur-v1/index.ts` l. 1184 (option D6)

AVANT :
```ts
      evolution_population_5y: popEvolApi ?? popEvol.evolution_population_5y,
```
APRÈS :
```ts
      evolution_population_5y: popEvol.evolution_population_5y ?? popEvolApi,
```
et dans `supabase/functions/_shared/insee/evolutionPopulation.test.ts` l. 113, AVANT :
`/evolution_population_5y: popEvolApi \?\? popEvol\.evolution_population_5y,/` → APRÈS :
`/evolution_population_5y: popEvol\.evolution_population_5y \?\? popEvolApi,/`.

## 8. Retour arrière (séparé)

Éditeur SQL, coller tel quel :
```powershell
Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\_wt-insee-pop-2\supabase\migrations_a_decider\20261212210000_insee_pop2_evolution_population_rollback.sql | Set-Clipboard
```
- **Partie A** (toujours) : `evolution_population_5y` remise à NULL partout (état exact d'avant) et
  `get_population_trend` restaurée au caractère près (md5 contrôlé). Refuse si la migration n'a pas été appliquée.
- **Partie B** (facultative) : vider `insee_pop_historique` — seulement pour refaire l'import ou tout abandonner :
  dans le texte collé, remplacer `c_vider_import constant boolean := false` par `true` avant Run. Refuse s'il reste des
  valeurs dans la colonne (faire A d'abord) ou si la table contient une autre source.
- Import seulement (migration non appliquée) et à refaire : partie B suffit (A échouera proprement, « migration non
  appliquée », sans rien modifier — lancer alors B seule en ne sélectionnant que son bloc), puis supprimer le fichier
  d'état : `Remove-Item "$fichier.insee_pop_historique.etat.json"`.
- Limite : le déclencheur remet `updated_at` des lignes touchées à l'heure du retour (colonne technique).

## 9. Récapitulatif pour Codex (autonome)

```
INSEE-POP-2 — branche insee-pop-2 (sur 1333ad25 = origin/main). Rien appliqué/importé/déployé ; prod lue en SELECT seulement.

Constat prod (fwvrqngbafqdaekbdfnm, 12/12/2026) : insee_socioeco_communes 34 930 lignes (FILOSOFI 2021 + 1 TEST_ONLY),
evolution_population_5y = 0 valeur ; insee_pop_historique (code_commune varchar, annee smallint, population int, source ;
PK (code_commune, annee), RLS sans politique) = 0 ligne ; get_population_trend(varchar,int) SECURITY DEFINER lit cette table
-> {"found":false} partout, et sa fenêtre N-5 prend N-4 (annee between N-6 and N-4 order by desc) puis /5.
Cause du NULL : aucune population historique jamais chargée ; INSEE-POP-1 n'a livré qu'un préparateur hors ligne jamais
exécuté. Lecteurs : market-study-investisseur-v1 (table seule), market-study-promoteur-v1 (API opendatasoft puis table),
smartscore-enriched-v3 computeDemographicScore (tendance "unknown" en dur, n'appelle pas la RPC).

Livré :
- scripts/insee/importer-populations.mjs : Node>=22, aucun paquet nouveau. Lit le CSV Melodi DS_POPULATIONS_HISTORIQUES
  (format long GEO/TIME_PERIOD/OBS_VALUE[/GEO_OBJECT], dimensions filtrées sur PMUN ou --filtre COL=VAL) ou la base
  historique (CODGEO + PMUNaa, CSV ou xlsx via xlsx du dépôt). Codes normalisés (4 chiffres -> 0 devant, 2A/2B,
  "2025-COM-01001"), COM/ARM seulement, années >= 2006 (--depuis-annee). Ajoute 75056/69123/13055 = somme des
  arrondissements si la commune manque (source INSEE_HIST_POP_2025_SOMME_ARM ; sinon INSEE_HIST_POP_2025).
  Modes --essai (aucun réseau), import (POST /rest/v1/insee_pop_historique par lots de 1000, table vide exigée au
  1er lancement, fichier d'état <fichier>.insee_pop_historique.etat.json, reprise par count exact, réessais 429/5xx,
  arrêt 4xx), --verifier (comptes par année). Clé uniquement $env:SUPABASE_SERVICE_ROLE_KEY (+ SUPABASE_URL), refusée
  en argument, masquée dans les erreurs. Refuse l'import si conflits/valeurs non entières ou alertes (codes/année < 34 000,
  total France hors 60-72 M, 2017 absente).
- scripts/insee/importer-populations.test.mjs : 18 tests (node --test), fixtures fictives, faux PostgREST.
- supabase/migrations_a_decider/20261212210000_insee_pop2_evolution_population.sql : 1 transaction ; gardes RAISE
  (écart >= 6 ans pour 2019-2023, schéma, colonne vide, import >= 34 000 lignes en 2017 et 2023 et sources de
  l'importeur seulement, md5 sans \r de get_population_trend = 92456a0dc9e9218b87214f8a9d0babb4, lignes MAJ = attendu et
  >= 33 500, médiane [-5;10], France [-3;8], aucune ligne de test) ; UPDATE evolution_population_5y =
  round(((P2023/P2017)^(5/6)-1)*100, 2) par jointure sur code (hors TEST_ONLY/TEST/FIXTURE/DEMO) ; CREATE OR REPLACE
  get_population_trend : base = plus récente année <= N-5 (<= N-6 si N in 2019..2023), deltas ramenés à 5/10 ans,
  trend_annuel_pct géométrique, + annee_n5/annee_n10/methode/source ; contrôle droits (authenticated, service_role, pas anon).
- …verification.sql (lecture seule, 6 blocs) ; …_rollback.sql (A : colonne à NULL + ancienne fonction restaurée,
  md5 contrôlé ; B facultative c_vider_import := true : vide insee_pop_historique).
- docs/mon-petit-promoteur/INSEE-POP-2.md.
Testé : 18/18 + 11/11 (POP-1) ; CSV synthétique 83 Mo en 10,5 s / 400 Mo ; SQL rejoué sur PostgreSQL 16 local (fichiers
en CRLF) : refus sans import, MAJ 34 788 lignes, rejeu refusé, rollback -> md5 prod exact f95be2fe…, gardes vérifiées.
Non testé : vrais fichiers Insee et vrai PostgREST (réseau bloqué).

Source : Insee « Populations municipales de 1968 à 2023 » (Melodi DS_POPULATIONS_HISTORIQUES, géographie 01/01/2025,
hors Mayotte, Licence Ouverte 2.0, maj 30/12/2025) https://www.data.gouv.fr/api/1/datasets/r/27361ae9-dcab-4312-97a1-48dab5f39218
Repli : https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx (18/12/2025).
Témoins attendus (ramené à 5 ans) : 75116 -3,51 ; 64065 +9,14 ; 69266 +8,93 ; 97411 +4,32 ; 69123 +0,49 ; 69386 NULL.

Ordre (Albé) : worktree -> --essai -> variables (Read-Host -AsSecureString) -> import -> --verifier -> verification.sql
-> migration -> verification.sql. Jamais supabase db push.
À intégrer plus tard (Edge, non fait) : smartscore-enriched-v3 computeDemographicScore appelle rpc get_population_trend
et utilise trend_annuel_pct (score 50 + 30*a, poids à décider) ; option promoteur : popEvol.evolution_population_5y ?? popEvolApi
(+ test evolutionPopulation.test.ts l.113).
Décisions : source A/B, méthode 2017->2023 ramené (vs 2018->2023 brut), chef-lieux de communes nouvelles (périmètre
2025 vs NULL), arrondissements Lyon/Marseille, poids smartscore, priorité table côté promoteur, abandon du chemin POP-1.
```
