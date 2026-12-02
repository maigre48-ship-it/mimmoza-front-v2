# DVF-IMPORT-1 — dépôt national DVF dans Supabase (5 millésimes) et mise à jour automatique — journal

Albé a validé le lot le 02/12/2026 à 10 h 23 (heure de Paris), pour un coût visé de 1 à 2 $ par mois de disque. Branche `dvf-import-1`, partie de
`mpp-integration-4` (054be145). Worktree : `C:\Users\maigr\Dev\mimmoza-front-v2-dvf`.

Pendant ce lot, je n'ai rien poussé, rien déployé, appliqué aucune migration, fait aucune écriture en base, installé aucun paquet et fait aucun appel au modèle.
La base `fwvrqngbafqdaekbdfnm` a été lue en SELECT seulement. Aucune table existante n'a été modifiée. `dvf-comparables-v1` n'a pas été touchée : elle appartient au lot MARCHE-2.

| Dépôt | Worktree | Branche | Base |
|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-dvf` | `dvf-import-1` | `mpp-integration-4` 054be145 |

## 0. Fil de l'eau (UTC, 02/12/2026)

- 09:24 PC joint. VM : `/sessions` à 99 % (157 Mo libres), `/` à 657 Mo libres. Le travail se fait dans le worktree Windows et dans `/tmp`.
- 09:30 `git worktree add --no-checkout -b dvf-import-1 ../mimmoza-front-v2-dvf 054be145`. Un avertissement `unable to unlink …/locked`
  est apparu : rm est interdit, donc le worktree reste marqué `locked`, sans effet. Le `.git` du worktree a été réécrit en chemin relatif. Le `gitdir` du
  dépôt principal vaut `C:/Users/maigr/Dev/mimmoza-front-v2-dvf/.git`.
- 09:31-09:45 Index construit hors du montage (`/tmp/dvfw/index`, `read-tree HEAD`, 3 446 entrées). `checkout-index` a été lancé sans `-f`, par lots de 400. Un appel
  a été coupé à 80 s. Le contenu de chaque fichier a ensuite été contrôlé : SHA-1 git recalculé en Python contre l'index, 3 446 / 3 446 après réécriture du seul
  fichier incomplet (un `.xlsx` de `supabase/scripts/sne_regions`). Résultat : 0 écart.
- 09:46 `node_modules` : un lien VM pointe vers `../mimmoza-front-v2/node_modules`. Il est illisible sous Windows : la jonction se fait au § 9, étape 0. `.env.local` a été copié
  depuis `-integ4` ; il est ignoré par git et ne contient pas de clé service_role (vérifié).
- 09:47-10:05 Audit en lecture (§ 1) : grep du site et SELECT en base.
- ~10:05 Le serveur a redémarré et le travail a été interrompu. Contrôle à la reprise : worktree intact, aucun commit, aucun fichier du lot écrit, `/tmp/dvfw` présent.
- 10:10-10:50 Code (§ 2 à § 6). Les tests SQL tournent sur un PostgreSQL 16 jetable du conteneur de l'agent (sans PostGIS, avec un bouchon, voir § 7). Les tests Node
  et Deno tournent dans le conteneur, puis sur la VM du PC.
- 10:26 Le fichier du workflow GitHub n'a pas pu être écrit : `.github/workflows` est un emplacement **protégé** pour les outils distants. Il est livré dans
  `scripts/dvf/dvf-mise-a-jour.workflow.yml`, à copier (§ 9, étape 6). En testant le dossier, un fichier vide
  `.github/workflows/x.test` a été créé. rm étant interdit, Albé le supprime à l'étape 0.
- 10:40 ESLint est trop lent sur le montage : 2 appels coupés à 70-80 s, **non comptés**. Les 144 paquets de la configuration ESLint ont été recopiés dans
  `/tmp/eslnm`, puis ESLint a été lancé sur des copies des fichiers du lot : rc 0.

## 1. Audit de l'existant (lecture seule)

### 1.1 Tables `dvf_*` en base (02/12, `pg_class` / `count(*)`)

| Objet | Type | Lignes | Taille | Contenu réel | Qui le lit (site et SQL) |
|---|---|---|---|---|---|
| `dvf_2025_s1` | table | 2 376 905 | 403 Mo | Fichier **brut DGFiP** « valeurs foncières » (43 colonnes **toutes `text`**, dates `JJ/MM/AAAA`, **aucune coordonnée**), du **02/01/2025 au 30/06/2025** (la consigne disait « de janvier à mai ») ; 4 index btree (département, commune, CP, type) ; RLS lecture `authenticated` | vue `dvf_2025_s1_typed` → RPC `get_dvf_comps_v1` (site : `src/lib/dvfEstimateApi.ts`, `useValuationEngine.ts`), `get_dvf_estimate_v3` (`dvfEstimateApi.ts`), `get_dvf_estimate_v1`, `dvf_market_kpis_commune_v1`, `dvf_market_trend_commune_v1` (fonction `banque-market-v1`) ; vue `dvf` (= s1_typed ∪ s2_typed) → `market-study-promoteur-v1`, `market-study-investisseur-v1` (`.from("dvf")`) ; `promoteur-v1` (`dvf_2025_s1_typed`) ; vue `dvf_all` → vue matérialisée `dvf_marche_historique_cp_type` → `get_marche_historique_for_cp_type` ; en direct : `get_dvf_stats` (`smartscore-ultra-v1`), `get_dvf_stats_for_cp_type` (`smartscore-enriched-v4`), `get_dvf_stats_for_commune` |
| `dvf_prix_m2` | table | 381 399 | 59 Mo | `(dm date, code_postal, prix_m2)`, du 01/01/2025 au 30/06/2025 | SQL : `refresh_market_cp_features_monthly_fast`. Côté site, `dvf_prix_m2` n'est qu'un **identifiant d'indicateur** (`etude-parcelle-v1`, `parcel-study.ts`) et pas une lecture de la table |
| `dvf_geo` | table | **0** | 80 Ko | Schéma géolocalisé (`geom`, `id_mutation`…), vide | RPC `get_dvf_comps_radius` et `get_dvf_market_stats_radius`, appelées par `smartscore-enriched-v3`, qui reçoit donc **toujours une réponse vide**. C'était la v1 de `dvf-comparables-v1` (en-tête de la fonction) |
| `dvf_2025_s2` | table | 0 | 40 Ko | vide | vue `dvf_2025_s2_typed`, puis vue `dvf` |
| `dvf_clean`, `dvf_import_geo`, `dvf_mimmoza_24m`, `dvf_mimmoza_24m_staging`, `dvf_aggregates` | tables | 0 | ≤ 72 Ko | vides | vues `dvf_mimmoza_24m_estimation`, `v_market_dynamic_insights`, `v_market_price_analysis`, `v_quick_investor_insights` |
| `dvf_addresses_geocoded` | table | ~900 | 904 Ko | adresses géocodées | `admin-geocode-stats` |
| `dvf_cp_list` | table | 5 857 | 416 Ko | liste de CP | aucune lecture trouvée par grep |
| `dvf_marche_historique_cp_type` | vue mat. | 14 738 | 2,2 Mo | agrégats CP × type | `get_marche_historique_for_cp_type` |

Constat annexe : `dvf_market_kpis_depcom_v1` et `dvf_market_trend_depcom_v1` lisent `dvf_2025_s1_typed_mat`, **qui n'existe pas**. Ces deux fonctions échouent
à l'appel. Je n'y ai pas touché.

### 1.2 Comment `dvf_2025_s1` a été chargée

Le dépôt ne contient **aucun script d'import**. Un grep de `valeursfoncieres`, `dvf_2025_s1`, `geo-dvf` et `files.data.gouv.fr` dans `scripts/`, `supabase/scripts`,
`supabase/migrations` et `supabase/*.ts` ne trouve que les vues de `20260831_baseline_vues.sql` et les fichiers `supabase/security/*`. Le schéma, toutes colonnes en `text`
dans l'ordre du fichier DGFiP, montre un import direct du `.txt` officiel, probablement par l'import CSV du tableau de bord. Ce chargement n'est donc **pas
reproductible** depuis le dépôt. La recherche dans l'historique git (`git log -S`) a été **coupée à 85 s** et n'a pas abouti.

### 1.3 Autres constats utiles

- Pour la recherche par rayon, PostGIS 3.3.7 est **déjà installé**, dans `public`. Les fonctions `geography(geometry)`, `st_makepoint`, `st_setsrid`, `st_dwithin` et `st_distance` sont
  toutes IMMUTABLE (vérifié), donc utilisables dans une colonne générée.
- Délais : `authenticator` est réglé à `statement_timeout = 8s`. `service_role` n'a pas de réglage propre, donc chaque requête REST de l'importeur doit
  tenir en 8 s, d'où des lots de 1 000 lignes et des RPC paginées.
- Instance : `shared_buffers` 256 Mo, 60 connexions, soit une instance **Micro** (1 Go de RAM). La durée d'import en dépend (§ 4).
- `node_modules` du site : **ni `pg` ni `postgres`**, seulement `@supabase/supabase-js` 2.107. L'importeur passe donc par **PostgREST**, avec
  `fetch` natif et sans supabase-js, pour rester sans dépendance.
- Réseau : `files.data.gouv.fr` est refusé depuis la VM. L'essai en téléchargement a échoué faute de réseau, ce qui est attendu. Les essais ont été faits sur les 15 CSV réels de
  `_dvf-reel` (Licence Ouverte 2.0) : 41 092 lignes, 2021-2025, **aucun guillemet**, 2025 complet (jusqu'au 31/12/2025). La publication « latest »
  couvre donc **2021-2025**.
- Le format geo-dvf compte **plusieurs lignes par mutation** : Lyon 3e 2025 a 4 597 lignes pour 1 897 mutations. Il existe aussi des **lignes strictement identiques** : 127 doublons exacts
  au 1er semestre 2025 à Lyon 3e. C'est pourquoi la clé est « empreinte de la ligne + rang d'occurrence ».

## 2. Schéma (migration `supabase/migrations/20261202120000_dvf_mutations.sql`, écrite, NON appliquée)

- **`public.dvf_mutations`**, partitionnée `RANGE (millesime)` : une partition par an de 2019 à 2030, plus `dvf_mutations_autres` par défaut. Colonnes :
  `cle uuid` (SHA-256 de la ligne brute, puis rang), `millesime smallint`, `code_departement`, `id_mutation`, `date_mutation date`, `nature_mutation`,
  `valeur_fonciere numeric(15,2)`, `nombre_lots`, `code_commune`, `nom_commune`, `code_postal`, `adresse` (numéro, suffixe et voie),
  `id_parcelle`, `type_local`, `surface_reelle_bati`, `nombre_pieces_principales`, `lot1..5_surface_carrez numeric(9,2)`, `surface_terrain`,
  `longitude`, `latitude`. Il s'y ajoute **`geog geography(Point,4326)` GÉNÉRÉE** par la base : l'importeur n'envoie que longitude et latitude.
  `nom_commune` a été ajouté à la liste demandée parce que `dvf-comparables-v1` le renvoie dans `comps` ; il coûte environ 12 octets par ligne.
- **Clé primaire** `(code_departement, millesime, cle)`. Elle sert à l'upsert et au parcours exact d'un lot (département, millésime) pour la reprise et la purge.
  **Index** : `(code_commune, date_mutation)`, `(id_mutation)`, **GiST `(geog)`**, tous créés sur la mère et donc propagés à chaque partition.
- **`public.dvf_imports`** (suivi) : `millesime`, `code_departement`, `statut` (`en_cours | termine | absent | echec`), `publication`
  (Last-Modified), `http_etag`, `http_last_modified`, `octets`, `empreinte_sha256`, nombres de lignes (fichier, retenues, rejets, sans position,
  insérées, supprimées, en base), `debut`, `fin`, `erreur`, `machine`.
- **RLS** : activée sur la mère, sur **chaque partition** (sans politique, donc tout est refusé) et sur le suivi. Lecture `authenticated` et `service_role` ; écriture
  `service_role` seulement. Les droits ALL qu'**accorde par défaut Supabase** à `anon` et `authenticated` sur toute nouvelle table sont **retirés explicitement**.
- **RPC**, toutes en `SECURITY INVOKER` avec `search_path = pg_catalog, public`, et `EXECUTE` retiré à `PUBLIC` et `anon` :
  - `dvf_mutations_rayon(lat, lon, rayon_m = 1000, date_min, date_max, types_local[], natures[] = {Vente}, limite = 500)` : rayon et période,
    **sans tenir compte des limites de commune ni de département**, tri par distance. Garde-fous : rayon entre 10 m et 10 km, période ≤ 12 ans (24 mois par défaut),
    ≤ 5 000 lignes ; coordonnées invalides → 0 ligne. Accessible à `authenticated` et `service_role`.
  - `dvf_couverture(departements[], millesime_min, millesime_max)` : dernier import terminé ou absent. Accessible à `authenticated` et `service_role`.
  - `dvf_cles_lot`, `dvf_supprimer_cles` (≤ 10 000 clés par appel), `dvf_comptages` : réservées à **`service_role`**, pour l'importeur.
- **Retour arrière** : `supabase/migrations_rollback/20261202120000_dvf_mutations_rollback.sql`. Il ne supprime que ce que la migration crée.

## 3. Taille et coût estimés

### 3.1 Taille par ligne, mesurée sur un échantillon réel

Les 41 092 lignes réelles (`_dvf-reel`, 3 communes × 5 ans) ont été chargées dans la table créée par la migration, sur un PostgreSQL 16 local, puis `VACUUM ANALYZE` :

| Élément | Mesure | Octets / ligne |
|---|---|---|
| Tas (données) | 10 051 584 o | 245, ramené à **240** car le `geography` réel fait 32 o (lu en base) contre 37 pour le bouchon |
| Clé primaire `(dep, millésime, cle)` | 2 301 952 o | **56** |
| `(code_commune, date_mutation)` | 557 056 o | **14** (déduplication btree) |
| `(id_mutation)` | 1 212 416 o | **30** |
| GiST `geog` | non mesurable sans PostGIS | **≈ 76** (référence en base : `idx_gtfs_stops_geog`, GiST geography de points, 76 o/ligne) |
| **Total** | | **≈ 415 o / ligne** |

### 3.2 Nombre de lignes nationales (5 millésimes 2021-2025)

Base de calcul : `dvf_2025_s1`, qui compte 2 376 905 lignes brutes pour le 1er semestre 2025.
- Rapport geo-dvf / brut, mesuré sur la même période : Lyon 3e 2 274 / 1 893 = 1,20 ; Bayonne 1 337 / 1 171 = 1,14.
- Part du 1er semestre dans l'année 2025 : 0,495 à Lyon, 0,466 à Bayonne.
- Volume 2025 : environ **5,8 millions** de lignes.
- Facteur cinq ans (somme 2021-2025 / 2025) : Lyon 5,25 ; Bayonne 5,48 ; Ascain 4,42.
- **Total : environ 31 millions de lignes, fourchette de 24 à 34 millions.** Le chiffre exact sera lu après l'import par `--verifier`.

### 3.3 Volume et coût

| Option | Lignes | Taille (données + index) | Coût marginal à 0,125 $/Go |
|---|---|---|---|
| Toutes les lignes (consigne) | ≈ 31 M (24-34) | **≈ 12,7 Go (10-14)** | ≈ 1,6 $/mois (1,25-1,75) |
| `--sans-dependances` (option, non activée par défaut) | ≈ 20 M | ≈ 8,3 Go | ≈ 1,0 $/mois |

Les lignes « Dépendance » représentent 31 % des lignes à Ascain, 40 % à Bayonne et 53 % à Lyon 3e. Elles n'ont pas de surface et répètent la valeur foncière de la mutation.

**Le coût annoncé de 1 à 2 $ par mois n'est juste que si l'on paie au Go réellement utilisé, ce qui n'est pas le cas.** Supabase facture le disque **provisionné**
(docs « Manage Disk size usage » : 8 Go inclus en Pro, puis 0,125 $ par Go et par mois). Ce disque **s'agrandit de 50 % quand il est plein à 90 %** et
**ne rétrécit jamais seul** (docs « Database size »). La base fait 15 Go, donc le disque provisionné fait au moins 16,7 Go, probablement 18 Go. Je n'ai pas pu le lire en SQL.

| Disque actuel (à lire dans le tableau de bord) | Après import complet (base ≈ 28 Go + WAL) | Surcoût mensuel |
|---|---|---|
| 18 Go (1,25 $) | 18 → 27 → **40,5 Go** (deux agrandissements automatiques) | **+2,8 $** |
| 18 Go, agrandi **à la main** à 32 Go avant l'import | 32 Go | **+1,75 $** |
| 18 Go, import `--sans-dependances` (base ≈ 23,3 Go) | 18 → **27 Go** | **+1,1 $** |

À cela s'ajoute pendant l'import un pic de WAL pouvant atteindre `max_wal_size` (4 Go), qui peut à lui seul déclencher un agrandissement. **Recommandation : lire la
taille du disque avant l'import (§ 9, étape 1). Ensuite, soit fixer la taille du disque à la main, soit importer `--sans-dependances`.** Libérer `dvf_2025_s1` (403 Mo,
§ 10) compense peu.

## 4. Import (`scripts/dvf/importer-dvf.mjs`)

- Node ≥ 22.18, **aucun paquet**. Le script importe `_shared/dvf/geoDvf.ts` tel quel : Node retire lui-même les types.
- Il découvre les millésimes publiés (index `geo-dvf/latest/csv/`), puis les départements de chaque année. En repli, il prend une liste fixe de 98 départements : sans
  Alsace-Moselle, avec Mayotte.
- Pour chaque fichier `…/<année>/departements/<dep>.csv.gz` :
  1. **HEAD**. Si l'ETag, ou le couple Last-Modified + taille, est identique au dernier import **terminé**, le fichier est **sauté sans téléchargement**. Un 404 donne le statut `absent`,
     noté une seule fois. Si le serveur refuse HEAD (405 ou 501), le fichier est téléchargé.
  2. Une ligne `en_cours` est ouverte dans `dvf_imports`, puis les clés déjà en base pour ce lot sont lues (`dvf_cles_lot`, pages de 100 000).
  3. Le fichier est **téléchargé en flux** et décompressé par `zlib` natif. L'empreinte SHA-256 des octets est calculée au passage. Chaque ligne reçoit sa clé ; **seules les
     clés absentes de la base sont envoyées**, en lots de 1 000 (`POST … ?on_conflict=… Prefer: resolution=ignore-duplicates`, soit un upsert
     ON CONFLICT DO NOTHING), avec 4 envois en parallèle.
  4. Les clés en base **absentes du fichier** sont supprimées (`dvf_supprimer_cles`) : ce sont les lignes retirées ou corrigées par la DGFiP dans la nouvelle publication.
  5. Comptage en base (`dvf_comptages`). Si le compte est égal au nombre de lignes retenues, le statut passe à `termine` ; sinon à `echec`, avec l'écart.
- Le script est **idempotent** : relancé, il n'écrit rien. Une **reprise** après coupure ne renvoie que les lignes manquantes. Il fait 5 essais avec attente exponentielle en cas de
  réseau, 429 ou 5xx.
- La clé `service_role` est lue **dans l'environnement seulement** (`SUPABASE_SERVICE_ROLE_KEY`) et n'est jamais affichée. L'URL vient de `SUPABASE_URL` ou de
  `VITE_SUPABASE_URL` dans `.env.local`.
- **Durée estimée de l'import complet**, depuis le PC ou un exécuteur GitHub : 31 M lignes et 31 000 requêtes d'environ 640 Ko, avec 4 en parallèle. Le débit attendu est de 3 000
  à 6 000 lignes par seconde sur une instance Micro, que limitent les insertions GiST et les E/S disque, **soit environ 2 à 3 h, jusqu'à 5 h**. Le téléchargement des 5 millésimes
  pèse environ 0,5 Go. Il est conseillé de procéder **millésime par millésime** (`--annees 2025`, puis 2024…), chaque passe durant 25 à 60 min. Une coupure ne coûte que le
  fichier en cours.
- Une mise à jour semestrielle traite environ 3 M lignes nouvelles et les corrections, soit environ 30 à 60 min. Les semaines sans publication, l'exécution prend 2 à 5 min (HEAD seulement).

## 5. Mise à jour automatique : recommandation

**Je recommande GitHub Actions.** Le workflow `dvf-mise-a-jour.yml` tourne chaque lundi à 03:17 UTC et peut aussi se lancer à la main. Arguments :
- il ne coûte rien : environ 15 min par mois en semaine creuse et 1 à 2 h deux fois par an, sur les 2 000 min gratuites d'un dépôt privé ;
- il ne dépend pas du PC d'Albé (allumé, connecté, en veille) ;
- la clé est stockée en **secret GitHub chiffré**, jamais sur disque ;
- les journaux restent consultables ;
- le délai maximal de 350 min suffit, et une exécution coupée est reprise la semaine suivante sans doublon.

Les deux limites :
- un workflow planifié ne tourne **que depuis `main`**, il s'active donc après la fusion ;
- le fichier doit être copié par Albé, parce que `.github/workflows` est protégé pour les outils de l'agent.

Repli possible, que je ne recommande pas : une tâche Windows planifiée. Elle oblige à stocker la clé service_role dans une variable d'environnement utilisateur persistante (registre) et à laisser le PC
allumé.

**Rétention** : à chaque publication, le plus ancien millésime (2021) disparaît de « latest ». Le script ne le supprime pas : il reste en base, soit environ 2,5 Go par
année conservée. Pour s'en défaire, il faut une commande DDL, à décider par Albé : `drop table public.dvf_mutations_2021;`. Elle est instantanée et rend la place à PostgreSQL, mais pas
au disque provisionné.

## 6. Module de lecture `supabase/functions/_shared/dvf/depotDvf.ts` (non branché)

`lireMutationsProches({ lat, lon, rayonM?, dateMin?, dateMax?, typesLocal?, natures?, limite?, codeCommune? }, { client?, fetchFn? })` renvoie
`{ source: 'base' | 'csv_en_ligne' | 'aucune', couverture, mutations, parametres, avertissements }`. La fonction ne lève jamais d'exception. Elle choisit sa source ainsi :
1. Si la RPC renvoie des lignes, la source est `base`.
2. Si la base est vide mais que le département est déclaré chargé (`dvf_couverture`), c'est une vraie absence de vente : la source reste `base`, avec une liste vide.
3. Sinon, la fonction se rabat sur les **CSV communaux en ligne** (`…/<année>/communes/<dep>/<commune>.csv`), avec les mêmes filtres et garde-fous que la RPC. Ce repli
   est **limité à la commune** et le signale dans les avertissements.
4. Sans base ni code commune, la source est `aucune`.

Le module exporte aussi `regrouperParMutation` : une vente multi-lignes donne une entrée, et sa surface bâtie est la somme des locaux hors dépendances. Le client est
injecté (un client supabase-js convient tel quel) et le module n'a aucune dépendance. **Aucune fonction ne l'importe** : grep vérifié. Pour Paris, Lyon et Marseille, l'appelant
doit passer le **code d'arrondissement** au repli, comme `resolveDvfCode` de `dvf-comparables-v1`. La RPC, elle, n'en a pas besoin.

## 7. Tests exacts

Contextes : conteneur de l'agent (Linux, Node 22.23.5, PostgreSQL 16.15 local jetable, **sans PostGIS**) et VM du PC (Node 22.23.5, worktree `-dvf`).
**Aucune commande coupée n'est comptée comme réussie.**

| Test | Commande | Où | Résultat |
|---|---|---|---|
| Importeur : parseur sur les 15 CSV réels (41 092 lignes, 0 rejet, clés uniques), gzip en flux, idempotence, reprise après coupure, nouvelle publication (+2 −10), 404, millésimes indépendants, arguments, clé absente | `node --test scripts/dvf/importer-dvf.test.mjs` | VM et conteneur | **16 / 16** (0 ignoré : `_dvf-reel` trouvé) |
| `geoDvf.ts` (en-tête officiel, guillemets, saut de ligne dans un champ, rejets motivés, Corse, DOM, clés) | `node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/dvf/geoDvf.test.ts` | VM et conteneur | **5 / 5** |
| `depotDvf.ts` (garde-fous, couverture, base, vraie absence, repli sur le CSV réel d'Ascain, RPC en erreur, coordonnées invalides, 404, regroupement) | idem, avec `depotDvf.test.ts` | VM et conteneur | **9 / 9** |
| SQL : migration appliquée **deux fois** (idempotente), puis 5 blocs : structure, droits et RLS (anon, authenticated, service_role, partitions), données, rejeu, partition par défaut, RPC d'import, RPC de rayon (rayon, plafonds, période, types, natures, limite, autre commune, **autre département**), couverture, refus d'écriture ; puis retour arrière, plus aucun objet, réapplication, tests de nouveau OK | § 9, encadré « tests SQL » (sed et psql) | conteneur, PG 16 **avec bouchon PostGIS** | **DVF SQL : OK** (5 blocs). Contrôle d'efficacité : une attente faussée fait bien échouer le 4.1 |
| Essai sur un vrai fichier (Bayonne 2025) | `node scripts/dvf/importer-dvf.mjs --essai --fichier ../_dvf-reel/64102-2025.csv --sortie …` | VM | 2 872 / 2 872 lignes, 0 rejet |
| tsc strict avec `noUnusedLocals` et `noUnusedParameters` sur les 4 fichiers TS du lot (et `deno-globals.d.ts`) | `node node_modules/typescript/bin/tsc -p <tsconfig hors dépôt>` | VM | **rc 0** |
| ESLint (configuration du dépôt) sur `supabase/functions/_shared/dvf` et `scripts/dvf` | `node node_modules/eslint/bin/eslint.js …` sur des copies dans `/tmp/eslnm` | VM | **rc 0**. La première passe avait trouvé 1 erreur de MON code (BOM littéral dans une regex), corrigée. 2 passes coupées sur le montage, non comptées |

**Non lancés** :
- les tests SQL avec le **vrai PostGIS** : aucune base locale avec PostGIS n'était disponible. Le bouchon remplace `geography` par un type composite et le GiST par un btree, et calcule les
  distances sur la sphère. La vraie colonne générée et le GiST seront validés à l'étape 2 du § 9 par une requête témoin ;
- `deno test` réel (Deno absent) ;
- `npm test` et `tsc -b` complets sous Windows ;
- le téléchargement réel depuis `files.data.gouv.fr` (réseau refusé) ;
- l'écriture réelle par PostgREST (interdite) ;
- l'exécution du workflow GitHub.

## 8. Blocs AVANT → APRÈS

Tous les fichiers du lot sont **nouveaux** : aucun fichier existant n'a été modifié.

**`supabase/migrations/20261202120000_dvf_mutations.sql`** — AVANT : *(fichier inexistant)*. APRÈS (extrait) :
```sql
create table if not exists public.dvf_mutations (
  cle uuid not null, millesime smallint not null, code_departement text not null, id_mutation text not null,
  date_mutation date not null, … , longitude double precision, latitude double precision,
  geog public.geography(Point, 4326) generated always as (case when longitude is not null and latitude is not null
       then public.geography(public.st_setsrid(public.st_makepoint(longitude, latitude), 4326)) end) stored,
  constraint dvf_mutations_pk primary key (code_departement, millesime, cle), …
) partition by range (millesime);
create or replace function public.dvf_mutations_rayon(p_lat double precision, p_lon double precision, p_rayon_m integer default 1000,
  p_date_min date default null, p_date_max date default null, p_types_local text[] default null,
  p_natures text[] default array['Vente'], p_limite integer default 500) returns table (…, distance_m double precision)
language sql stable security invoker set search_path = pg_catalog, public as $$ … $$;
```
**`supabase/migrations_rollback/20261202120000_dvf_mutations_rollback.sql`** — AVANT : *(inexistant)*. APRÈS : `drop function if exists …` ×5,
`drop table if exists public.dvf_mutations;` (avec ses partitions), `drop table if exists public.dvf_imports;`.

**`scripts/dvf/importer-dvf.mjs`** — AVANT : *(inexistant)*. APRÈS (point clé, l'idempotence) :
```js
const enBase = await lireClesEnBase(client, dep, millesime);
… await parcourirFichier(lignes, millesime, async (l) => {
  if (enBase.delete(l.cle)) return;              // déjà en base : rien à écrire
  tampon.push(l); if (tampon.length >= lot) { … await envoyer(b); }   // ON CONFLICT DO NOTHING
});
const perimees = [...enBase];                    // en base mais plus dans le fichier publié → dvf_supprimer_cles
```
**`supabase/functions/_shared/dvf/geoDvf.ts`** (parseur et mise en forme purs), **`depotDvf.ts`** (lecture et repli), leurs tests,
**`__fixtures__/geo-dvf-64065-2024.csv`** (extrait réel d'Ascain 2024, 177 lignes, Etalab geo-dvf, Licence Ouverte 2.0),
**`supabase/tests/dvf_postgis_stub.sql`**, **`supabase/tests/dvf_mutations.test.sql`**, **`scripts/dvf/importer-dvf.test.mjs`**,
**`scripts/dvf/dvf-mise-a-jour.workflow.yml`** — AVANT : *(inexistants)*. APRÈS : voir les fichiers.

## 9. Commandes PowerShell, dans l'ordre (pour Albé)

```powershell
# ── 0. Worktree : jonction node_modules (le lien de la VM est illisible sous Windows), réparation, nettoyage ──
cd C:\Users\maigr\Dev\mimmoza-front-v2-dvf
Rename-Item C:\Users\maigr\Dev\mimmoza-front-v2-dvf\node_modules node_modules.lien-vm
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-dvf\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree repair C:\Users\maigr\Dev\mimmoza-front-v2-dvf
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-dvf
Remove-Item C:\Users\maigr\Dev\mimmoza-front-v2-dvf\.github\workflows\x.test      # fichier vide laissé par l'agent (rm interdit)
node --version                                                                    # attendu : v22.18 ou plus
# Index posé par plomberie (sans dates) : la première commande relit tout ; attendu : « ?? node_modules.lien-vm » seulement
git -C C:\Users\maigr\Dev\mimmoza-front-v2-dvf status --short
git -C C:\Users\maigr\Dev\mimmoza-front-v2-dvf log --oneline -2

# ── 0 bis. Tests (aucune base, aucun réseau) ──
node --test scripts/dvf/importer-dvf.test.mjs
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/dvf/geoDvf.test.ts supabase/functions/_shared/dvf/depotDvf.test.ts
npx eslint supabase/functions/_shared/dvf scripts/dvf

# ── 1. AVANT TOUT : lire la taille du disque provisionné (§ 3.3) ──
# Tableau de bord Supabase > Project Settings > Compute and Disk : noter « Disk size ».
# Si 18 Go ou moins : décider (a) l'agrandir à la main à 32 Go (+1,75 $/mois au total), ou (b) importer avec --sans-dependances.

# ── 2. Appliquer la migration (éditeur SQL, comme les plans de mise en production ; JAMAIS supabase db push) ──
Get-Content supabase\migrations\20261202120000_dvf_mutations.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL, exécuter, vérifier « Success », puis Entrée"
# Vérification (éditeur SQL) — attendu : 13 | t | 5
#   select (select count(*) from pg_inherits where inhparent = 'public.dvf_mutations'::regclass),
#          (select relrowsecurity from pg_class where oid = 'public.dvf_mutations'::regclass),
#          (select count(*) from pg_proc where proname in ('dvf_mutations_rayon','dvf_couverture','dvf_cles_lot','dvf_supprimer_cles','dvf_comptages'));
# Témoin PostGIS réel (lecture, ne crée rien) — attendu : une distance d'environ 807 :
#   select round(st_distance(geography(st_setsrid(st_makepoint(-1.4748, 43.4929), 4326)), geography(st_setsrid(st_makepoint(-1.4848, 43.4929), 4326))));
# Retour arrière si besoin : même méthode avec supabase\migrations_rollback\20261202120000_dvf_mutations_rollback.sql

# ── 3. Clé service_role dans la SESSION PowerShell seulement (jamais dans un fichier) ──
$cle = Read-Host "Clé service_role (Supabase > Project Settings > API keys)" -AsSecureString
$env:SUPABASE_SERVICE_ROLE_KEY = [Net.NetworkCredential]::new('', $cle).Password
$env:SUPABASE_URL = "https://fwvrqngbafqdaekbdfnm.supabase.co"

# ── 4. Essai sur un département (télécharge, N'ÉCRIT RIEN en base) ──
node scripts/dvf/importer-dvf.mjs --essai --departement 64 --annee 2024 --sortie $env:TEMP\dvf-essai-64-2024.ndjson
# attendu : JSON avec lignes_fichier, retenues, rejets {}, natures, types_local, json_moyen_octets ≈ 630

# ── 5. Import : d'abord un seul département pour mesurer le débit réel, puis millésime par millésime (≈ 25-60 min chacun) ──
node scripts/dvf/importer-dvf.mjs --annees 2025 --departements 64 --paralleles 3
node scripts/dvf/importer-dvf.mjs --verifier --departements 64
node scripts/dvf/importer-dvf.mjs --annees 2025 --paralleles 3      # ajouter --sans-dependances si décidé à l'étape 1
node scripts/dvf/importer-dvf.mjs --annees 2024 --paralleles 3
node scripts/dvf/importer-dvf.mjs --annees 2023 --paralleles 3
node scripts/dvf/importer-dvf.mjs --annees 2022 --paralleles 3
node scripts/dvf/importer-dvf.mjs --annees 2021 --paralleles 3
# Coupure, mise en veille, erreur : relancer LA MÊME commande (aucun doublon ; les fichiers terminés sont sautés).
# Vérifier tout (attendu : « écarts : 0 ») :
node scripts/dvf/importer-dvf.mjs --verifier
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY

# ── 6. Mise à jour automatique (GitHub Actions) ──
# 6.1 Le workflow (le dossier .github est protégé pour l'agent) :
New-Item -ItemType Directory -Force C:\Users\maigr\Dev\mimmoza-front-v2-dvf\.github\workflows | Out-Null
Copy-Item C:\Users\maigr\Dev\mimmoza-front-v2-dvf\scripts\dvf\dvf-mise-a-jour.workflow.yml C:\Users\maigr\Dev\mimmoza-front-v2-dvf\.github\workflows\dvf-mise-a-jour.yml
git -C C:\Users\maigr\Dev\mimmoza-front-v2-dvf add .github/workflows/dvf-mise-a-jour.yml
git -C C:\Users\maigr\Dev\mimmoza-front-v2-dvf commit -m "DVF-IMPORT-1 : workflow de mise à jour hebdomadaire"
# 6.2 Les secrets (GitHub CLI ; la seconde commande DEMANDE la valeur, rien n'est écrit sur disque) :
gh secret set SUPABASE_URL --repo maigre48-ship-it/mimmoza-front-v2 --body "https://fwvrqngbafqdaekbdfnm.supabase.co"
gh secret set SUPABASE_SERVICE_ROLE_KEY --repo maigre48-ship-it/mimmoza-front-v2
# (sans gh : GitHub > dépôt > Settings > Secrets and variables > Actions > New repository secret, mêmes noms)
# 6.3 Le workflow planifié ne s'active qu'une fois sur main (fusion à décider). Lancement manuel ensuite :
gh workflow run dvf-mise-a-jour.yml --repo maigre48-ship-it/mimmoza-front-v2
gh run list --workflow dvf-mise-a-jour.yml --repo maigre48-ship-it/mimmoza-front-v2 --limit 3
```

Tests SQL, à relancer sur une base JETABLE seulement (Linux ou WSL avec PostgreSQL ; sur une base Supabase locale avec PostGIS, sauter le bouchon et le `sed`) :
```bash
createdb dvftest && psql -d dvftest -f supabase/tests/dvf_postgis_stub.sql
sed -e 's/public.geography(Point, 4326) generated/public.geography generated/' -e 's/using gist (geog)/(geog)/' \
  supabase/migrations/20261202120000_dvf_mutations.sql | psql -d dvftest -v ON_ERROR_STOP=1 -f -
psql -d dvftest -v ON_ERROR_STOP=1 -f supabase/tests/dvf_mutations.test.sql      # attendu : « DVF SQL : OK »
```

## 10. Tables existantes : propositions (décision d'Albé, rien n'a été fait)

1. **`dvf_2025_s1`** (403 Mo) : une fois `dvf_mutations` chargée, la table est entièrement couverte (geo-dvf 2025 inclut le 1er semestre 2025, avec les coordonnées en plus).
   Elle reste lue par 10 RPC et vues (§ 1.1). **Proposition** : la garder tant que ces lecteurs ne sont pas rebranchés. Plus tard, recréer la vue `dvf_2025_s1_typed` sur
   `dvf_mutations` (lot séparé), puis supprimer la table pour récupérer 0,4 Go.
2. **`dvf_geo`** (vide) : `get_dvf_comps_radius` et `get_dvf_market_stats_radius` (`smartscore-enriched-v3`) pourraient lire `dvf_mutations`
   (même idée, colonnes `geog` / `geom`). Ce serait un petit lot qui réveillerait les comparables par rayon du SmartScore. La table elle-même peut ensuite être supprimée.
3. **`dvf_prix_m2`** (59 Mo, 1er semestre 2025) : elle pourrait être recalculée depuis `dvf_mutations` sur 5 ans. À garder en attendant.
4. **Tables vides** (`dvf_clean`, `dvf_import_geo`, `dvf_mimmoza_24m`, `_staging`, `dvf_aggregates`, `dvf_2025_s2`) : sans enjeu de place. Avant de les supprimer, il faudrait
   retirer leurs vues (`v_market_*`, `dvf_mimmoza_24m_estimation`, `dvf`).
5. **`dvf_market_kpis_depcom_v1` / `dvf_market_trend_depcom_v1`** : elles lisent une table inexistante. À corriger ou à supprimer.

## 11. Récapitulatif pour Codex (ChatGPT)

```text
LOT DVF-IMPORT-1 — dépôt national DVF (geo-dvf Etalab, Licence Ouverte 2.0) dans Supabase, 5 millésimes, mise à jour auto.
Dépôt mimmoza-front-v2, branche dvf-import-1 (partie de mpp-integration-4 054be145), worktree C:\Users\maigr\Dev\mimmoza-front-v2-dvf.
RIEN n'est appliqué en base, rien n'est déployé ni poussé. Aucune table existante modifiée. dvf-comparables-v1 NON modifiée (lot MARCHE-2).

FICHIERS (tous nouveaux)
- supabase/migrations/20261202120000_dvf_mutations.sql (+ migrations_rollback/…_rollback.sql) :
  table public.dvf_mutations partitionnée RANGE(millesime) 2019-2030 + défaut ; PK (code_departement, millesime, cle uuid
  déterministe = SHA-256 de la ligne brute + rang d'occurrence) ; colonne générée geog geography(Point,4326) ; index
  (code_commune, date_mutation), (id_mutation), GiST(geog). Table de suivi public.dvf_imports. RLS partout (partitions sans
  politique), lecture authenticated + service_role, écriture service_role ; droits par défaut de Supabase retirés à anon/authenticated.
  RPC SECURITY INVOKER, search_path fixé : dvf_mutations_rayon(lat, lon, rayon_m, date_min, date_max, types_local[], natures[],
  limite) [rayon 10 m-10 km, ≤ 12 ans, ≤ 5 000 lignes, ignore les limites de commune] et dvf_couverture (authenticated) ;
  dvf_cles_lot, dvf_supprimer_cles, dvf_comptages (service_role seulement).
- scripts/dvf/importer-dvf.mjs : Node ≥ 22.18, aucun paquet (pas de client Postgres dans node_modules → PostgREST + fetch).
  Par (millésime, département) : HEAD (saute si ETag inchangé), flux gzip natif, n'envoie que les clés absentes (lots de 1 000,
  ON CONFLICT DO NOTHING), supprime les clés disparues, compte et note « termine » dans dvf_imports. Idempotent, reprenable.
  Modes --essai (fichier local ou téléchargement, n'écrit rien), --verifier, --annees, --departements, --forcer,
  --sans-dependances. Clé : variable d'environnement SUPABASE_SERVICE_ROLE_KEY seulement.
- scripts/dvf/dvf-mise-a-jour.workflow.yml : workflow GitHub Actions (lundi 03:17 UTC + manuel), à copier dans .github/workflows/
  (dossier protégé pour l'agent). Secrets : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
- supabase/functions/_shared/dvf/geoDvf.ts : parseur et mise en forme purs (partagés Node/Deno).
- supabase/functions/_shared/dvf/depotDvf.ts : lireMutationsProches() → RPC, sinon repli CSV communaux en ligne si la zone n'est pas
  chargée (couverture via dvf_couverture) ; regrouperParMutation(). NON importé par aucune fonction (à brancher par MARCHE-2).
- Tests : scripts/dvf/importer-dvf.test.mjs (16), _shared/dvf/geoDvf.test.ts (5), depotDvf.test.ts (9), supabase/tests/
  dvf_mutations.test.sql (+ dvf_postgis_stub.sql) ; fixture réelle __fixtures__/geo-dvf-64065-2024.csv.

RÉSULTATS : 16/16, 5/5, 9/9 (VM et conteneur) ; SQL « DVF SQL : OK » sur PG16 avec bouchon PostGIS (migration rejouée 2 fois,
retour arrière testé) ; tsc strict rc 0 ; ESLint rc 0. Non lancés : PostGIS réel, deno test, téléchargement réel, écriture réelle.

TAILLE / COÛT : ≈ 415 o/ligne (mesuré sur 41 092 lignes réelles + GiST de référence), ≈ 31 M lignes (24-34) → ≈ 12,7 Go
(≈ 8,3 Go avec --sans-dependances). Supabase facture le disque PROVISIONNÉ (+50 % à 90 %, jamais de réduction) : base 15 → ≈ 28 Go,
le disque passerait de 18 à 40,5 Go (+2,8 $/mois) sauf agrandissement manuel à 32 Go (+1,75 $) ou --sans-dependances (+1,1 $).
Durée de l'import complet : environ 2 à 3 h (jusqu'à 5 h, instance Micro) ; conseillé millésime par millésime.

À FAIRE PAR ALBÉ (journal DVF-IMPORT-1 § 9) : jonction node_modules ; lire la taille du disque ; appliquer la migration
(éditeur SQL) ; essai --essai ; import ; --verifier ; workflow + secrets ; fusion vers main pour activer la planification.
DÉCISIONS EN ATTENTE (§ 10) : avenir de dvf_2025_s1, dvf_geo, dvf_prix_m2, tables vides ; rétention du millésime 2021.
```
