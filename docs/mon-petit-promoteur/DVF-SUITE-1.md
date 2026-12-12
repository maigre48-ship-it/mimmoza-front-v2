# DVF-SUITE-1 — « LOT SUIVANT » DVF : lecteurs figés, fenêtres, format département + commune

Date : 12/12/2026. Branche `dvf-suite-1`, créée sur `dvf-import-a` (93e9c0c2). Rien n'a été appliqué, déployé ni poussé :
lecture seule stricte en base (SELECT / EXPLAIN / `pg_get_functiondef`) et lecture du code sur `origin/main` (1333ad25).
Suite de `PLAN-DVF-IMPORT-A.md` § « LOT SUIVANT ». M4 de DVF-IMPORT-A2 (suppression de `dvf_2025_s1_ancienne`) n'est pas
traitée ici.

Copies prêtes à coller (mêmes fichiers que dans la branche) : `C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\`.

---

## 1. En bref

* **`get_dvf_market_stats_commune` plante** pour toute commune qui a des ventes dans les deux demi-périodes :
  `function round(double precision, integer) does not exist`. Son seul appelant, `banque-market-v1`, lui passe en
  plus le **code INSEE** (`64065`) alors que DVF stocke le suffixe (`65`) → 0 vente, toujours.
* Le suffixe seul est ambigu : `code_commune = '65'` mêle **78 communes de 78 départements** (Ascain = 377 lignes sur
  ≈ 24 000 ; Chambéry 4 856, Castres 2 312…).
* Les lecteurs appelés par le site (`get_dvf_estimate_v3`, `get_dvf_comps_v1`) et par les smartscores
  (`get_dvf_stats_for_cp_type`, `get_dvf_stats`) lisent **encore le seul 1er semestre 2025** : Paris 16e 1 283 ventes
  au lieu de 4 005, Ascain 9 au lieu de 50. Outre-mer : 0 (code `97411` découpé en `97`/`411`). Code postal `06000` :
  0 (DVF stocke `6000`).
* Toutes les fenêtres partent de `current_date` : `p_months = 12` rend **NO_DATA partout** aujourd'hui ; les fenêtres
  de 24 mois se videront en juillet 2027 si aucun semestre n'est importé.
* `dvf_market_kpis_depcom_v1` / `dvf_market_trend_depcom_v1` lisent une table qui n'existe pas
  (`dvf_2025_s1_typed_mat`) : elles échouent toujours — et **personne ne les appelle**.
* `dvf_prix_m2` (381 399 lignes, ancien 1er semestre 2025 corrompu) n'alimente que `market_cp_features_monthly` →
  `market_cp_latest`, dont le seul lecteur (`market-veille-v1`) filtre sur une colonne `zip_code` qui n'existe pas :
  **aucun consommateur effectif aujourd'hui**.
* `dvf_geo`, `dvf_aggregates`, `dvf_clean`, `dvf_mimmoza_24m`, `dvf_mimmoza_24m_staging` sont **vides** ;
  `get_dvf_comps_radius` / `get_dvf_market_stats_radius` (repli de `smartscore-enriched-v3`) lisent `dvf_geo` vide → 0.

Six migrations préparées (M1 → M6), chacune avec vérification AVANT/APRÈS et retour arrière, **essayées de bout en bout
sur une base PostgreSQL locale jetable** (schéma reproduit, données factices) : application, vérification, retour
arrière dans l'ordre inverse (définitions d'origine retrouvées à l'octet près : mêmes md5), ré-application, et refus
propre d'une seconde application.

---

## 2. Inventaire

Source : `pg_get_functiondef` / `pg_get_viewdef` / `pg_stat_user_tables` du 12/12/2026 ; appelants : `git grep` sur
`origin/main` (1333ad25, `src/` et `supabase/functions/`, hors `_archive`), `cron.job` (9 tâches, aucune DVF),
dépendances SQL (`pg_depend`, corps des fonctions).

| Objet | Lit | Fenêtre | Format commune | Appelants (origin/main) | Défaut | Traité par |
|---|---|---|---|---|---|---|
| `get_dvf_market_stats_commune(text,int,text)` SECURITY DEFINER | `dvf` (3 sem.) | `current_date` − N | suffixe seul, sans département | `banque-market-v1` l. 57 (passe l'INSEE) ; aucun appel du site vers `banque-market-v1` | plante (`round(double,int)`) ; INSEE → 0 ; suffixe ambigu ; fenêtre | **M2** |
| `dvf_market_trend_commune_v1` | `dvf_2025_s1_typed` | `current_date` − N | suffixe seul | `banque-market-v1` l. 69 | 1 semestre ; INSEE → 0 ; ambigu | **M2** |
| `get_dvf_comps_v1` SECURITY DEFINER | `dvf_2025_s1_typed` | `current_date` − N | INSEE → `left 2`/`right 3` (outre-mer faux) | `src/lib/dvfEstimateApi.ts` l. 239 ; `useValuationEngine.ts` l. 142 (60 mois) ; via `fetchBestDvfEstimate` : `Estimation.tsx`, `opportunityMarket.service.ts` | 1 semestre ; fenêtre ; 974 → 0 ; CP `0xxxx` → 0 | **M3** |
| `get_dvf_estimate_v3` SECURITY DEFINER | `dvf_2025_s1_typed` | `current_date` − N | idem | `src/lib/dvfEstimateApi.ts` l. 115 (24 mois) | idem | **M3** |
| `get_dvf_stats_for_cp_type` | table texte `dvf_2025_s1` | aucune (tout le semestre) | code postal exact (`trim = trim`, pas d'index) | `smartscore-enriched-v4` l. 75 (site : `quartierApi.ts`), `smartscore-enriched-v2` l. 121, `smartscore-report-v1` l. 123 | 1 semestre ; `06000` → 0 ; parcours complet | **M4** (à décider) |
| `get_dvf_stats` | table texte `dvf_2025_s1` | aucune | idem | `smartscore-ultra-v1` l. 57 | idem | **M4** (à décider) |
| `dvf_market_kpis_depcom_v1` | `dvf_2025_s1_typed_mat` (**n'existe pas**) | `current_date` − N | dép. + suffixe, non normalisés | **aucun** | échoue toujours | **M5** (facultative) |
| `dvf_market_trend_depcom_v1` | idem | idem | idem | **aucun** | échoue toujours | **M5** (facultative) |
| `dvf_market_kpis_commune_v1` | `dvf_2025_s1_typed` | `current_date` − N | suffixe seul | **aucun** | 1 semestre ; 12 mois → n = 0 | signalée seulement |
| `get_dvf_estimate_v1` | `dvf_2025_s1_typed` | `current_date` − N | suffixe seul | **aucun** | idem | signalée seulement |
| `get_dvf_stats_for_commune` | table texte `dvf_2025_s1` | aucune | suffixe seul | **aucun** | 1 semestre, ambigu | signalée seulement |
| `get_dvf_comps_radius`, `get_dvf_market_stats_radius` | `dvf_geo` (**vide**) | `current_date` − N | coordonnées | `smartscore-enriched-v3` l. 1081-1089 (repli) | rend toujours 0 | signalées (il faudrait des coordonnées DVF géolocalisées : hors lot) |
| `get_marche_historique_for_cp_type` | vue mat. `dvf_marche_historique_cp_type` (← `dvf_all`, 2025 + 2026, rafraîchie le 12/12) | par année | CP (`trim`) | **aucun** | — | rien à faire |
| `refresh_market_cp_features_monthly(_one_cp)` | `dvf` | mois passé en paramètre | CP rembourré à 5 | **aucun** (ni cron) | — | rien à faire |
| `refresh_market_cp_features_monthly_fast` | `dvf_prix_m2` | mois passé en paramètre | CP à 5 | **aucun** (ni cron) | lit la table figée | M6 (via la table) |
| table `dvf_prix_m2` (381 399 l., 01/01 → 30/06/2025) | — (ancienne table corrompue) | — | CP à 5 | `refresh_market_cp_features_monthly_fast` → `market_cp_features_monthly` (mois 2025-01 → 06, calculés le 25/02/2026) → vue `market_cp_latest` → `market-veille-v1` l. 375 (**requête en échec silencieux**) | périmée ; aucun consommateur effectif | **M6** (facultative) |
| `dvf_aggregates`, `dvf_clean`, `dvf_geo`, `dvf_mimmoza_24m`, `dvf_mimmoza_24m_staging` | — | — | — | vues `v_market_price_analysis`, `v_market_dynamic_insights`, `v_quick_investor_insights`, `dvf_mimmoza_24m_estimation` (aucun appelant) ; `dvf_geo` : fonctions rayon ci-dessus | **vides** | signalées |
| `dvf_cp_list` (5 857 l., figée au 24/02/2026) | — | — | — | **aucun** | — | signalée |
| fonction Edge `promoteur-v1` | `dvf_2025_s1_typed` | aucune | `.like("code_commune", "64%")` (faux : `code_commune` est le suffixe) | aucun appel du site trouvé | 1 semestre + filtre faux | signalée (§ 4) |
| `market-study-*`, `copilot-chat`, `dvf-comparables-v1` | vue `dvf` / `dvf_mutations` | leurs propres règles | département + commune | — | hors lot (autres branches du jour) | — |

---

## 3. Mesures (lecture seule, 12/12/2026, Appartement)

### 3.1 `get_dvf_market_stats_commune(…, 24, 'Appartement')`

« Vérité » = vue `dvf`, mêmes filtres que la fonction (> 10 000 €, > 9 m², 500–30 000 €/m²), fenêtre ancrée au
30/06/2026 : récente 01/07/2025 → 30/06/2026, précédente = le 1er semestre 2025.

| Témoin | Appel actuel avec l'INSEE (comme `banque-market-v1`) | Appel actuel avec le suffixe | Si le plantage était corrigé (suffixe, sans département, fenêtre `current_date`) : n récente / médiane | Vérité ancrée : n récente / médiane ; n préc. / médiane |
|---|---|---|---|---|
| Paris 16e 75/116 | 0 vente | **ERREUR round** | 1 825 / 10 323 (33 départements mêlés) | 2 669 / 10 995 ; 1 253 / 10 941 |
| Ascain 64/65 | 0 | **ERREUR** | 942 / 3 093 (33 départements) | **41 / 4 628** ; 9 / 5 271 |
| Lyon 6e 69/386 | 0 | **ERREUR** | 448 / 5 339 (9 départements) | 734 / 5 541 ; 336 / 5 506 |
| Aix 13/1 | 0 | **ERREUR** | 2 632 / 4 103 (41 départements) | 2 063 / 5 000 ; 970 / 4 870 |
| Saint-Denis 974/11 | 0 | **ERREUR** | 934 / 2 883 (34 départements) | 1 009 / 2 791 ; 484 / 2 689 |

Après M2 : appel INSEE ou (suffixe + département) = colonne « vérité » ; suffixe seul = 78 communes « 65 » mêlées
(1 799 / 3 165), avec un avertissement dans `params`.

### 3.2 `get_dvf_estimate_v3` / `get_dvf_comps_v1` (code INSEE, 24 mois)

| Témoin | estimate_v3 actuel n / médiane | estimate_v3 12 mois actuel | comps_v1 : dernier comparable | Vérité 24 mois ancrés | Vérité 12 mois ancrés |
|---|---|---|---|---|---|
| Paris 16e 75116 | 1 283 / 10 953 | NO_DATA | 30/06/2025 | 4 005 / 11 000 | 2 722 / 11 010 |
| Ascain 64065 | 9 / 5 271 | NO_DATA | 06/05/2025 | 50 / 4 666 | 41 / 4 628 |
| Lyon 6e 69386 | 339 / 5 504 | NO_DATA | 30/06/2025 | 1 076 / 5 540 | 737 / 5 545 |
| Aix 13001 | 981 / 4 906 | NO_DATA | 30/06/2025 | 3 032 / 4 989 | 2 051 / 5 000 |
| Saint-Denis 97411 | **NO_DATA** | NO_DATA | (aucun) | 1 533 / 2 750 | 1 020 / 2 800 |
| Nice, portée CP `06000` | **NO_DATA** | — | — | ≈ 5 000 lignes Appartement en CP 6000 | — |

### 3.3 `get_dvf_stats_for_cp_type(cp, 'Appartement')`

| CP | Actuel (2025 S1) n / médiane | Vue `dvf` (3 semestres) n / médiane |
|---|---|---|
| 75016 | 1 397 / 11 068 | 4 547 / 11 260 |
| 64310 | 30 / 4 147 | 121 / 4 046 |
| 69006 | 364 / 5 576 | 1 141 / 5 587 |
| 13100 | 573 / 5 297 | 1 794 / 5 317 |
| 97400 | 224 / 2 959 | 871 / 3 435 |
| 06000 | **0** | (= 6000) |

### 3.4 Autres

* `dvf_market_kpis_commune_v1('…', 12, 'Appartement')` : n = 0 pour les 5 témoins ; `dvf_market_trend_commune_v1(…, 24)` :
  6 mois (janv.–juin 2025), suffixe mêlé.
* `dvf_market_kpis_depcom_v1('64','65',…)` : `relation "public.dvf_2025_s1_typed_mat" does not exist`.
* `dvf_prix_m2` : CP 64310 = 80 lignes (anciennes données) ; recalcul sur le 1er semestre 2025 propre = 88 ;
  sur 3 semestres ≈ 120. Volume total attendu ≈ 1,6 M lignes (département 64 : 18 104 pour 61 002 lignes DVF).

---

## 4. Appelants : changements à faire plus tard (NON faits ici)

Aucune fonction Edge n'est modifiée par ce lot. Grâce à la conversion INSEE → format DVF faite **en SQL** (M2/M3), aucun
appelant n'est obligé de changer. Les points ci-dessous sont des améliorations ou des défauts signalés.

**4.1 `supabase/functions/banque-market-v1/index.ts` l. 57-60 — facultatif.** Après M2, l'appel actuel marche tel quel
(l'INSEE est compris). Pour rendre le département explicite (et refuser un INSEE incohérent) :

AVANT
```ts
    const { data: stats, error: statsErr } = await supabase.rpc(
      "get_dvf_market_stats_commune",
      { p_code_commune: commune_insee, p_months: months, p_type_local: type_local }
    );
```
APRÈS (n'utiliser qu'APRÈS application de M2 — sinon PostgREST ne trouve pas la surcharge)
```ts
    const { data: stats, error: statsErr } = await supabase.rpc(
      "get_dvf_market_stats_commune",
      { p_code_commune: commune_insee, p_code_departement: null, p_months: months, p_type_local: type_local }
    );
```
(`p_code_departement: null` + INSEE à 5 caractères : le département est déduit ; passer le département seulement si
l'on transmet un suffixe.) Rappel : la clé `p_code_departement` absente → ancienne signature ; présente → nouvelle.

**4.2 `supabase/functions/market-veille-v1/index.ts` l. 374-377 — défaut signalé.** La vue `market_cp_latest` n'a pas
de colonne `zip_code` (elle a `code_postal`) ni les champs lus ensuite (`unique_listings`, `new_7d`, `tension_signal`…) :
la requête échoue et le `catch` vide masque l'erreur. Correction minimale de la colonne :

AVANT
```ts
        .from("market_cp_latest")
        .select("*")
        .eq("zip_code", zipCode)
```
APRÈS
```ts
        .from("market_cp_latest")
        .select("*")
        .eq("code_postal", zipCode.padStart(5, "0"))
```
… mais les champs attendus n'existent pas dans la vue (elle porte `prix_m2_median_6m`, `volume_tx_6m`,
`momentum_3m_pct`, `dispersion_iqr`) : il faut décider ce que `market-veille-v1` doit en tirer. Tant que ce n'est pas
fait, M6 n'a aucun effet visible.

**4.3 `supabase/functions/promoteur-v1/index.ts` l. 295-311 — défaut signalé (aucun appel du site trouvé).**

AVANT
```ts
    const { data, error } = await supabase
      .from(DVF_TABLE)                                   // "dvf_2025_s1_typed"
      .select(`${DVF_COL_VALEUR_FONCIERE}, ${DVF_COL_SURFACE_TERRAIN}, nature_mutation, type_local, surface_reelle_bati`)
      .like(DVF_COL_CODE_COMMUNE, `${depPrefix}%`)
```
APRÈS (si la fonction est encore utilisée)
```ts
    const { data, error } = await supabase
      .from("dvf")
      .select(`${DVF_COL_VALEUR_FONCIERE}, ${DVF_COL_SURFACE_TERRAIN}, nature_mutation, type_local, surface_reelle_bati`)
      .eq("code_departement", depPrefix)
```
(`code_commune` est le suffixe sans département : `like '64%'` ne sélectionne pas le département 64.) Le filtre
`.eq("surface_reelle_bati", 0)` ne retient rien non plus (les terrains ont une surface bâtie NULL) : à revoir avec
`.is("surface_reelle_bati", null)`.

**4.4 `supabase/functions/smartscore-enriched-v3/index.ts` l. 1081-1089 — signalé.** Le repli « rayon »
(`get_dvf_market_stats_radius`, `get_dvf_comps_radius`) lit `dvf_geo`, vide : il rend toujours 0 vente. Pas de
correction possible sans coordonnées DVF géolocalisées (dépôt `dvf_mutations` du lot DVF-IMPORT-1 : à brancher ailleurs).

**4.5 `supabase/functions/smartscore-enriched-v4/index.ts` l. 73-74** — le retrait du zéro de tête (DVF-FORMAT-2) peut
rester : après M4 il est sans effet (la fonction SQL normalise elle-même).

---

## 5. Migrations, dans l'ordre d'application

Toutes dans `supabase/migrations_a_decider/` (hors `supabase/migrations` : **jamais** `db push`). Pour chacune :
copier dans le presse-papiers, coller dans l'éditeur SQL de Supabase (projet fwvrqngbafqdaekbdfnm), Run. Lancer la
vérification AVANT puis APRÈS (ses commentaires donnent les valeurs attendues).

| # | Fichier | Rôle | Obligatoire ? | Durée |
|---|---|---|---|---|
| M1 | `20261212090000_dvf_s1_m1_fraicheur_et_aides.sql` | table `dvf_fraicheur` (date de la dernière vente = 30/06/2026), `dvf_date_max()`, `dvf_code_insee_vers_dvf()`, table de sauvegarde des définitions | oui (pré-requis de M2…M6) | 10 à 40 s |
| M2 | `20261212090100_dvf_s1_m2_stats_commune_departement.sql` | surcharge `get_dvf_market_stats_commune(p_code_commune, p_code_departement, p_months, p_type_local)`, ancienne signature déléguée, plantage `round` corrigé, INSEE compris, fenêtre ancrée ; `dvf_market_trend_commune_v1` sur `dvf` | recommandée | < 2 s |
| M3 | `20261212090200_dvf_s1_m3_comparables_estimation.sql` | `get_dvf_comps_v1`, `get_dvf_estimate_v3` : 3 semestres, fenêtre ancrée, outre-mer, CP `06000` | **recommandée (site)** | < 2 s |
| M4 | `20261212090300_dvf_s1_m4_stats_code_postal.sql` | `get_dvf_stats_for_cp_type`, `get_dvf_stats` : 3 semestres (24 mois ancrés), CP normalisé, index utilisé | à décider (les smartscores bougent) | < 1 s |
| M5 | `20261212090400_dvf_s1_m5_depcom_v1.sql` | `*_depcom_v1` réparées | facultative (aucun appelant) | < 1 s |
| M6 | `20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql` | `dvf_prix_m2` reconstruite (≈ 1,6 M lignes) + `market_cp_features_monthly` recalculée 2025-01 → 2026-06 | facultative (aucun consommateur effectif, § 4.2) | 8 blocs : ≈ 3 à 10 min au total |

Commandes PowerShell (une par fichier) :

```powershell
# M1
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090000_dvf_s1_m1_fraicheur_et_aides.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090000_dvf_s1_m1_fraicheur_et_aides.sql" | Set-Clipboard
# M2
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090100_dvf_s1_m2_stats_commune_departement.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090100_dvf_s1_m2_stats_commune_departement.sql" | Set-Clipboard
# M3
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090200_dvf_s1_m3_comparables_estimation.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090200_dvf_s1_m3_comparables_estimation.sql" | Set-Clipboard
# M4 (à décider)
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090300_dvf_s1_m4_stats_code_postal.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090300_dvf_s1_m4_stats_code_postal.sql" | Set-Clipboard
# M5 (facultative)
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090400_dvf_s1_m5_depcom_v1.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090400_dvf_s1_m5_depcom_v1.sql" | Set-Clipboard
# M6 (facultative) — coller le fichier, puis sélectionner et lancer UN BLOC à la fois (BLOC 0 … BLOC 7)
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090500_dvf_s1_m6_prix_m2_reconstruction.verification.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090500_dvf_s1_m6_prix_m2_reconstruction.sql" | Set-Clipboard
```

### Points de conception

* **Ancrage** : `dvf_date_max()` lit `dvf_fraicheur` (une ligne) au lieu de calculer `max(date_mutation)` sur ≈ 5,5 M
  lignes à chaque appel. Repli `current_date` si la ligne manque (= comportement d'avant). **À mettre à jour après chaque
  import** (§ 7).
* **Surcharge sans ambiguïté** : `CREATE OR REPLACE` ne peut pas ajouter de paramètre. Une surcharge où
  `p_code_departement` aurait un `DEFAULT NULL` rendrait l'appel actuel `{p_code_commune, p_months, p_type_local}`
  ambigu pour PostgREST (PGRST203) et casserait `banque-market-v1`. La surcharge est donc
  `(p_code_commune text, p_code_departement text, p_months int DEFAULT 24, p_type_local text DEFAULT NULL)` avec
  `p_code_departement` **obligatoire dans la signature mais facultatif pour l'appelant** : sans la clé, PostgREST prend
  l'ancienne signature (inchangée, qui délègue avec `NULL`) ; avec la clé (même `null`), la nouvelle. Essayé en local :
  appels nommés à 3 clés, à 2 clés (`p_code_commune`, `p_code_departement`) et positionnels à 1 argument résolus sans
  ambiguïté. SECURITY DEFINER, `search_path` et droits (postgres, authenticated, service_role ; ni anon ni PUBLIC)
  identiques, contrôlés dans la migration (RAISE sinon). `notify pgrst, 'reload schema'` en fin de M2.
* **INSEE → DVF** : `dvf_code_insee_vers_dvf('97411')` = (974, 11) ; `('2A004')` = (2A, 4) ; `('75116')` = (75, 116) ;
  `('64065')` = (64, 65) ; autre chose → NULL/NULL.
* **Garde-fous** : chaque migration vérifie le md5 de la définition actuelle (celle du 12/12/2026) avant de la remplacer
  et sauvegarde le texte exact (`pg_get_functiondef`) dans `dvf_suite_1_sauvegarde_fonctions` ; une seconde application
  est refusée (« déjà appliquée ? »).
* **M6** : construction dans `dvf_prix_m2_neuve` par tranches de départements (blocs 1-5, rejouables : `ON CONFLICT DO
  NOTHING`), contrôles (volume, bornes, aucun préfixe de CP manquant), index, `ANALYZE`, bascule par renommage
  (bloc 6) : l'ancienne table reste `dvf_prix_m2_ancienne`. Bloc 7 : sauvegarde `market_cp_features_monthly_avant_dvf_suite_1`
  puis `refresh_market_cp_features_monthly_fast` mois par mois.

### Changements de code SQL (AVANT → APRÈS, extraits)

**`get_dvf_market_stats_commune` (corps de l'ancienne signature)**

AVANT
```sql
  v_date_min := CURRENT_DATE - (p_months || ' months')::INTERVAL;
  v_date_mid := CURRENT_DATE - ((p_months / 2) || ' months')::INTERVAL;
  ...
  FROM public.dvf d
  WHERE
    d.code_commune = p_code_commune
    AND d.date_mutation >= v_date_mid
    AND d.date_mutation <= CURRENT_DATE
  ...
    v_evolution_pct := ROUND(
      ((v_stats_recent.price_median_m2 - v_stats_previous.price_median_m2) / v_stats_previous.price_median_m2) * 100,
      1
    );
```
APRÈS
```sql
begin
  return public.get_dvf_market_stats_commune(p_code_commune, null::text, p_months, p_type_local);
end;
-- et dans la surcharge :
  v_fin date := public.dvf_date_max();
  ...
  select i.code_departement, i.code_commune into v_ins from public.dvf_code_insee_vers_dvf(v_com) i;
  ...
  where d.code_commune = v_com
    and (v_dep is null or d.code_departement = v_dep)
    and d.date_mutation > v_date_mid
    and d.date_mutation <= v_fin
  ...
    v_evolution_pct := round((((v_stats_recent.price_median_m2 - v_stats_previous.price_median_m2)
                                / v_stats_previous.price_median_m2) * 100)::numeric, 1);
```

**`get_dvf_comps_v1` / `get_dvf_estimate_v3`**

AVANT
```sql
  if length(trim(p_commune_insee)) = 5 then
    v_dep := left(trim(p_commune_insee), 2);
    v_com3 := right(trim(p_commune_insee), 3);
  ...
    from public.dvf_2025_s1_typed d
    ...
      and d.date_mutation >= (current_date - make_interval(months => p_months))
      and (
        (v_scope = 'cp' and d.code_postal = p_code_postal)
        or
        (v_scope = 'commune'
          and d.code_departement = v_dep
          and (
            d.code_commune = v_com3
            or (nullif(regexp_replace(d.code_commune, '^0+', ''), '')::int = v_com3_int)
          )
        )
      )
```
APRÈS
```sql
  select i.code_departement, i.code_commune into v_dep, v_com
  from public.dvf_code_insee_vers_dvf(coalesce(p_commune_insee, '00000')) i;
  v_cp := nullif(ltrim(btrim(coalesce(p_code_postal, '')), '0'), '');
  ...
    from public.dvf d
    ...
      and d.date_mutation > (v_fin - make_interval(months => p_months))
      and d.date_mutation <= v_fin
      and (
        (v_scope = 'cp' and d.code_postal = v_cp)
        or
        (v_scope = 'commune' and d.code_departement = v_dep and d.code_commune = v_com)
      )
```

**`get_dvf_stats_for_cp_type` (M4)**

AVANT
```sql
        from dvf_2025_s1
        where trim(code_postal) = trim(p_code_postal)
          and lower(type_local) = lower(p_type_local)
```
APRÈS
```sql
        from public.dvf d
        where d.code_postal = v_cp                       -- v_cp = '06000' → '6000'
          and lower(d.type_local) = lower(p_type_local)
          and d.date_mutation > v_fin - interval '24 months'
          and d.date_mutation <= v_fin
```

**`dvf_market_*_depcom_v1` (M5)**

AVANT
```sql
  from public.dvf_2025_s1_typed_mat
  where code_departement = p_code_departement
    and code_commune = p_code_commune
    ...
    and date_mutation >= (current_date - make_interval(months => p_horizon_months))
```
APRÈS
```sql
  from cle
  join public.dvf d on d.code_departement = cle.dep and d.code_commune = cle.com
  where ...
    and d.date_mutation > cle.fin - make_interval(months => p_horizon_months)
    and d.date_mutation <= cle.fin
```

---

## 6. Retour arrière (séparé)

À appliquer dans l'ordre **inverse** (M6 → M1), seulement pour les migrations appliquées. Chaque retour rejoue le texte
d'origine sauvegardé (identique à l'octet : contrôlé par md5 du corps) ; rien d'antérieur n'est supprimé.

```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090500_dvf_s1_m6_prix_m2_reconstruction.rollback.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090400_dvf_s1_m5_depcom_v1.rollback.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090300_dvf_s1_m4_stats_code_postal.rollback.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090200_dvf_s1_m3_comparables_estimation.rollback.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090100_dvf_s1_m2_stats_commune_departement.rollback.sql" | Set-Clipboard
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\20261212090000_dvf_s1_m1_fraicheur_et_aides.rollback.sql" | Set-Clipboard
```

* M2 retour : supprime la surcharge **ajoutée** par M2 ; si une fonction Edge l'appelle déjà (clé `p_code_departement`),
  la remettre d'abord comme avant.
* M6 retour : l'ancienne `dvf_prix_m2` reprend son nom ; la reconstruite est gardée sous `dvf_prix_m2_reconstruite` ;
  `market_cp_features_monthly` est remise à l'identique depuis sa sauvegarde (gardée sous
  `market_cp_features_monthly_dvf_suite_1_restauree`).
* M1 retour : refusé tant qu'une fonction utilise `dvf_date_max` / `dvf_code_insee_vers_dvf` ; garde
  `dvf_suite_1_sauvegarde_fonctions`.

---

## 7. Après un import de semestre

```sql
update public.dvf_fraicheur
set (date_min, date_max, maj, commentaire) = (select min(date_mutation), max(date_mutation), now(), 'import <semestre>' from public.dvf)
where source = 'dvf';
```
(et, si M6 est appliquée et utile : relancer ses blocs 1-5 sur une table neuve, ou insérer les seules nouvelles dates.)

---

## 8. Décisions pour Albé

1. **M1 + M3** : à appliquer (le site — estimation, comparables, opportunités — ne voit aujourd'hui qu'un semestre et
   rien en outre-mer ni pour les CP `0xxxx`).
2. **M2** : à appliquer si `banque-market-v1` sert encore (aujourd'hui il plante ou rend 0 ; aucun appel trouvé depuis
   le site sur `origin/main`).
3. **M4** : les scores smartscore v2/v4/report/ultra passeront d'un semestre à 3 : OK ?
4. **M5** : garder vivantes les `*_depcom_v1` (aucun appelant) ou les laisser cassées / supprimer plus tard ?
5. **M6** : ne sert qu'avec une réparation de `market-veille-v1` (§ 4.2). Appliquer maintenant, ou attendre ?
6. Tables vides `dvf_geo`, `dvf_aggregates`, `dvf_clean`, `dvf_mimmoza_24m(_staging)`, `dvf_cp_list` et fonctions sans
   appelant (`dvf_market_kpis_commune_v1`, `get_dvf_estimate_v1`, `get_dvf_stats_for_commune`) : lot de ménage à part ?
7. Ajouter la mise à jour de `dvf_fraicheur` (§ 7) à la procédure d'import DVF.

---

## 9. Essai local

PostgreSQL 16 jetable (la production est en 17.6) : rôles anon / authenticated / service_role, 3 tables texte + vues
typées + vue `dvf` identiques, données factices (7 communes dont Ascain 64/65 et Chambéry 73/65 pour la collision,
Saint-Denis 974/11, Nice CP 6000, Ajaccio 2A/4), fonctions d'origine remplacées par des bouchons de même signature,
`refresh_market_cp_features_monthly_fast` d'origine, `dvf_prix_m2` de 381 399 lignes, `market_cp_latest`. Constantes md5
remplacées par celles des bouchons dans la copie d'essai uniquement. Résultats : M1→M6 appliquées sans erreur ;
vérifications cohérentes (INSEE, surcharge, incohérence de département, outre-mer, CP `06000`, collision « 65 » signalée,
12 mois ancrés, `dvf_prix_m2` reconstruite et basculée, `market_cp_features_monthly` 18 mois) ; retours M6→M1 : md5 des
9 fonctions identiques à l'origine, `dvf_prix_m2` = 381 399 lignes ; ré-application OK ; seconde application refusée par
les garde-fous. Non mesuré : les durées réelles en production (estimations au § 5).

---

## 10. Récapitulatif pour Codex (autonome)

```
CONTEXTE : Mimmoza (SaaS PropTech), base Supabase fwvrqngbafqdaekbdfnm (PostgreSQL 17). Ventes DVF dans 3 tables texte
dvf_2025_s1, dvf_2025_s2, dvf_2026_s1 (vues typées *_typed ; vue public.dvf = union des 3 ; dernière vente 30/06/2026).
Format DVF : code_departement ('64', '2A', '974') + code_commune = suffixe INSEE SANS zéro de tête (64065 → '64'/'65',
75116 → '75'/'116', 97411 → '974'/'11') ; code_postal sans zéro de tête ('6000').

BRANCHE dvf-suite-1 (créée sur dvf-import-a 93e9c0c2) — rien n'est appliqué ni déployé. Fichiers ajoutés :
  docs/mon-petit-promoteur/DVF-SUITE-1.md (inventaire, mesures, plan)
  supabase/migrations_a_decider/20261212090000_dvf_s1_m1_fraicheur_et_aides(.sql|.verification.sql|.rollback.sql)
  supabase/migrations_a_decider/20261212090100_dvf_s1_m2_stats_commune_departement(...)
  supabase/migrations_a_decider/20261212090200_dvf_s1_m3_comparables_estimation(...)
  supabase/migrations_a_decider/20261212090300_dvf_s1_m4_stats_code_postal(...)
  supabase/migrations_a_decider/20261212090400_dvf_s1_m5_depcom_v1(...)
  supabase/migrations_a_decider/20261212090500_dvf_s1_m6_prix_m2_reconstruction(...)
Copies identiques : C:\Users\maigr\Dev\_mimmoza-agents\dvf-suite-1\migrations\ (pour Get-Content | Set-Clipboard).
Application : éditeur SQL Supabase, une par une, dans l'ordre M1 → M6 (M4, M5, M6 à décider) ; jamais db push.

CE QUE FONT LES MIGRATIONS
  M1 : table dvf_fraicheur (date_max = 30/06/2026), fonctions dvf_date_max() (SECURITY DEFINER, repli current_date) et
       dvf_code_insee_vers_dvf(text) (INSEE 5 car. → département + suffixe DVF), table dvf_suite_1_sauvegarde_fonctions.
  M2 : NOUVELLE surcharge get_dvf_market_stats_commune(p_code_commune text, p_code_departement text,
       p_months int default 24, p_type_local text default null) — p_code_departement SANS default exprès (sinon
       PGRST203 ambigu pour l'appel existant à 3 clés) ; ancienne signature (text,int,text) conservée, délègue avec
       département NULL ; corrige le plantage round(double precision, integer) ; comprend l'INSEE ; fenêtre ancrée sur
       dvf_date_max() ; droits/SECURITY DEFINER/search_path identiques. dvf_market_trend_commune_v1 : source dvf, INSEE.
  M3 : get_dvf_comps_v1 et get_dvf_estimate_v3 (appelés par src/lib/dvfEstimateApi.ts et useValuationEngine.ts) :
       vue dvf (3 semestres au lieu de 2025 S1), fenêtre ancrée, outre-mer (974/11), CP '06000' = '6000'.
  M4 : get_dvf_stats_for_cp_type / get_dvf_stats (smartscore v2/v4/report/ultra) : vue dvf, 24 mois ancrés, CP normalisé.
  M5 : dvf_market_kpis_depcom_v1 / dvf_market_trend_depcom_v1 (cassées : table dvf_2025_s1_typed_mat absente ; aucun
       appelant) réparées.
  M6 : dvf_prix_m2 reconstruite depuis dvf (≈ 1,6 M lignes, 8 blocs, bascule par renommage, ancienne gardée) +
       market_cp_features_monthly recalculée ; utile seulement si market-veille-v1 est réparé.
  Chaque migration : garde-fou md5 de la définition du 12/12/2026, sauvegarde du texte exact, retour arrière qui le
  rejoue à l'identique. Essai complet (aller, vérif, retour, ré-application) sur PostgreSQL 16 local jetable : OK.

À FAIRE PLUS TARD DANS LE CODE (NON FAIT) :
  - market-veille-v1/index.ts l. 375-377 : .eq("zip_code", …) sur market_cp_latest → colonne inexistante (code_postal) ;
    champs lus (unique_listings, tension_signal…) absents de la vue : décider quoi lire.
  - promoteur-v1/index.ts l. 300-305 : .from("dvf_2025_s1_typed").like("code_commune", dep%) → .from("dvf").eq("code_departement", dep).
  - smartscore-enriched-v3 l. 1081-1089 : repli rayon sur dvf_geo (vide) → toujours 0.
  - banque-market-v1 l. 57-60 : facultatif, passer p_code_departement (null si INSEE) APRÈS M2.
  - Après chaque import DVF : update public.dvf_fraicheur (requête au § 7 de DVF-SUITE-1.md).
RÈGLES : ne pas supprimer dvf_2025_s1_ancienne (M4 de DVF-IMPORT-A2, à part) ; aucune clé dans le code.
```
