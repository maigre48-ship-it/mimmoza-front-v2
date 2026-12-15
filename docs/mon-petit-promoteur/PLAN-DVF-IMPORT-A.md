# PLAN DVF-IMPORT-A / A2 — DVF 2025 complète (1er semestre REMPLACÉ, 2e semestre) et 1er semestre 2026 (format brut DGFiP)

Préparé le 10/12/2026 (lots DVF-IMPORT-A puis DVF-IMPORT-A2, branche `dvf-import-a`). **Rien n'a été appliqué en base,
rien n'a été importé.** Projet Supabase `fwvrqngbafqdaekbdfnm`. Toutes les commandes sont pour **PowerShell** sous Windows.

> ### Constat du 10/12/2026 — le 1er semestre 2025 en base est faux
>
> L'essai `--essai` sur le fichier officiel `ValeursFoncieres-2025.txt` (DGFiP, publié le 12/10/2026, 507 Mo, UTF-8,
> en-tête 43 colonnes OK, 0 ligne mal formée) donne **3 793 113 lignes**, dont **2 072 289** du 01/07 au 31/12/2025 et
> **1 720 824** du 01/01 au 30/06/2025. Or `public.dvf_2025_s1` (même période) a **2 376 905 lignes**, avec des
> **doublons massifs** et des **ventes manquantes**. Lignes / lignes distinctes sur (date, no_disposition, valeur,
> code_commune, section, no_plan, lot1, type_local, surface_reelle_bati, surface_terrain, nature_culture) :
>
> | Périmètre | Base `dvf_2025_s1` (lignes / distinctes) | Fichier officiel (lignes / distinctes) |
> |---|---|---|
> | Dép. 92 | 63 048 / 20 591 | 27 567 / 26 149 |
> | Dép. 75 | 47 295 / 27 853 | 40 817 / 36 677 |
> | Dép. 64 | 9 775 / 9 149 | 19 213 / 17 988 |
> | Paris 16e (75, commune 116) | 5 489 / 2 600 | 3 821 / 3 486 |
> | Ascain (64, commune 65) | 95 / 81 | 97 / 83 |
> | **France entière** | **2 376 905 / 1 278 603** (1 098 302 lignes répétées) | **1 720 824 / 1 595 377** (125 447 répétées) |
>
> (Dernière ligne et lignes Paris 16e / Ascain : mesurées le 10/12/2026 par le contrôle
> `…controle-import.sql` lancé en lecture seule sur l'ancienne table ; les chiffres du fichier ont été recomptés par
> l'importeur ET par un second programme indépendant, 0 écart.) Il manque donc ≈ 317 000 ventes distinctes et la base
> en répète plus d'un million. **Décision d'Albé : remplacer le 1er semestre 2025 par celui du fichier officiel.**

## Principe

1. Le 1er semestre 2025 est importé dans une table **neuve** `dvf_2025_s1b` (l'application continue de lire l'ancienne).
2. Le 2e semestre 2025 va dans `dvf_2025_s2` (déjà créée, vide), le 1er semestre 2026 dans `dvf_2026_s1` (créée par M2).
3. **Bascule** (M3), en une transaction de ≈ 1 s : `dvf_2025_s1` → `dvf_2025_s1_ancienne`, `dvf_2025_s1b` → `dvf_2025_s1`,
   puis les vues sont redéfinies pour lire les données neuves. **Rien n'est supprimé.**
4. Plus tard, après validation, et seulement sur décision : suppression de `dvf_2025_s1_ancienne` (M4).

### Pourquoi cette méthode de bascule

Une vue PostgreSQL est liée à l'**OID** de sa table, pas à son nom : renommer `dvf_2025_s1` ne redirige NI
`dvf_2025_s1_typed` NI `dvf_all` (elles suivraient l'ancienne table sous son nouveau nom). M3 renomme donc les deux tables
puis **redéfinit** (`CREATE OR REPLACE VIEW`) `dvf_2025_s1_typed` (même texte : « FROM dvf_2025_s1 » désigne alors la
table neuve), `dvf_all` (3 tables) et `dvf` (3 vues typées). `CREATE OR REPLACE` garde l'OID des vues : `dvf` et la vue
matérialisée `dvf_marche_historique_cp_type`, qui en dépendent, suivent sans être recréées (la vue matérialisée est
ensuite rafraîchie). Les **fonctions** qui nomment `dvf_2025_s1` / `dvf_2025_s1_typed` sont toutes plpgsql ou sql non
« atomic » : elles résolvent le nom à l'exécution et liront la table neuve **sans modification**. Garder le nom
`dvf_2025_s1` évite de toucher aux fonctions, au front et à la fonction Edge `promoteur-v1`. Écartée : ne changer que
la vue `dvf_2025_s1_typed` vers `dvf_2025_s1b` — `get_dvf_stats*`, qui lisent la TABLE par son nom, resteraient fausses.

### Objets qui dépendent de `dvf_2025_s1` (lecture `pg_depend` / `pg_rewrite` / `pg_proc` du 10/12/2026, liste exhaustive)

| Objet | Lien | Après la bascule |
|---|---|---|
| vue `dvf_2025_s1_typed` | OID de la table | redéfinie (même texte) → table neuve |
| vue `dvf_all` | OID de la table | redéfinie (3 tables) → table neuve + s2 + 2026 S1 |
| vue `dvf` | OID de `dvf_2025_s1_typed` | redéfinie (3 vues typées) |
| vue matérialisée `dvf_marche_historique_cp_type` | OID de `dvf_all` | suit `dvf_all`, **rafraîchie** |
| 4 index, politique `dvf_2025_s1_read_auth`, type ligne, table TOAST | appartiennent à la table | index et politique **renommés** : la neuve porte les noms d'origine, l'ancienne des noms `…_ancienne…` |
| `get_dvf_stats`, `get_dvf_stats_for_commune` (sql), `get_dvf_stats_for_cp_type` (plpgsql) | NOM `dvf_2025_s1` | lisent la table neuve |
| `get_dvf_comps_v1`, `get_dvf_estimate_v1`, `get_dvf_estimate_v3` (plpgsql), `dvf_market_kpis_commune_v1`, `dvf_market_trend_commune_v1` (sql) | NOM `dvf_2025_s1_typed` | lisent la table neuve (toujours le seul 1er semestre 2025 : voir « lot suivant ») |
| `get_dvf_market_stats_commune`, `refresh_market_cp_features_monthly`, `…_one_cp` | NOM `dvf` | 3 semestres |
| `get_marche_historique_for_cp_type` | NOM de la vue matérialisée | 2025 complète + 2026 S1 |
| fonction Edge `promoteur-v1` | `"dvf_2025_s1_typed"` (PostgREST) | table neuve |
| `public.dvf_prix_m2` (table figée, 381 399 lignes, 01/01 → 30/06/2025) | aucun (copie faite un jour, aucune fonction ne la remplit) | **reste sur l'ancien semestre** ; lue par `refresh_market_cp_features_monthly_fast` ; à reconstruire dans un lot à part si elle sert encore |

Aucune fonction « atomic » (`BEGIN ATOMIC`), contrainte, clé étrangère, déclencheur, publication, statistique étendue,
commentaire ni droit de colonne. M3 **revérifie cet inventaire** au moment de l'appliquer et refuse si un objet nouveau
dépend de `dvf_2025_s1` (testé : une fonction atomic ou une vue en plus → refus).

## Ce que contient le lot

| Fichier | Rôle |
|---|---|
| `scripts/dvf/importer-dvf-brut.mjs` | importeur du `.txt` DGFiP vers `dvf_2025_s1b` (01/01–30/06/2025), `dvf_2025_s2`, `dvf_2026_s1` ; **refuse toujours `dvf_2025_s1`** ; modes `--essai` (+ `--distinctes`), import, `--verifier` |
| `scripts/dvf/importer-dvf-brut.test.mjs` | 33 tests `node --test` (aucune base, aucun réseau) |
| `supabase/migrations_a_decider/20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql` (+ `.verification.sql`, `.rollback.sql`, **`.controle-import.sql`**) | **M1** : droits (lecture `authenticated` sur s2 ; plus d'écriture `anon`/`authenticated` sur s1, s2) + table neuve `dvf_2025_s1b` ; contrôle qualité de l'import |
| `supabase/migrations_a_decider/20261211100100_dvf_a2_m2_table_2026_s1.sql` (+ …) | **M2** : table `dvf_2026_s1` + vue `dvf_2026_s1_typed` (inchangée depuis DVF-IMPORT-A) |
| `supabase/migrations_a_decider/20261211100200_dvf_a2_m3_bascule_s1_et_vues.sql` (+ …) | **M3** : bascule s1b → s1 (ancienne gardée), `dvf` et `dvf_all` sur 3 semestres, rafraîchissement de la vue matérialisée |
| `supabase/migrations_a_decider/20261211100300_dvf_a2_m4_suppression_s1_ancienne.sql` (+ …) | **M4 (plus tard, sur décision)** : suppression de `dvf_2025_s1_ancienne` — irréversible |

Les anciennes migrations du lot A (`20261211090000_dvf_a1_droits_s2`, `20261211090100_dvf_a2_table_2026_s1`,
`20261211090200_dvf_a3_vues`, jamais appliquées) sont **remplacées** par M1 (renommée : son sens change), M2 (renommée
pour l'ordre, contenu inchangé) et M3 (renommée : son sens change ; les vues ne sont recréées qu'une fois). Leurs
horodatages ne sont pas réutilisés.

**Essai à blanc** : toute la chaîne a été rejouée sur une copie locale PostgreSQL (PGlite, PostgreSQL 19 en WebAssembly)
du schéma : tables, index, RLS, droits, vues `dvf_2025_s1_typed`, `dvf`, `dvf_all` et vue matérialisée recopiées
(**empreintes md5 identiques à la production**), fonctions lisant par nom (sql et plpgsql avec plan en cache), données
inventées (constantes de comptage remplacées par les tailles factices). 43 contrôles, 0 échec : M1 → retour M1 → M1 →
imports → M2 → M3 → retours refusés dans le mauvais ordre → retour M3 (**état d'avant identique sur 20 indicateurs, md5
compris**) → M3 → M4 → retour M3 refusé ; et les refus attendus (M2/M3 avant M1, M3 avant M2, 2026 vide, s1b incomplète,
ligne hors période, fonction atomic ou vue inconnue sur `dvf_2025_s1`, M4 sans confirmation, M1 rejouée, M3 rejouée).
Les requêtes de vérification ont été lancées en lecture seule sur la production le 10/12/2026 (valeurs AVANT réelles).

## Ordre complet

| # | Étape | Où | Durée estimée |
|---|---|---|---|
| 0 | Mettre à jour le dossier de la branche, variables | PowerShell | 5 min |
| 1 | **M1** (droits + table `dvf_2025_s1b`) | éditeur SQL | 1 min |
| 2 | 1er semestre 2025 → `dvf_2025_s1b` : `--essai --distinctes`, import (**1 721 lots**), `--verifier`, `…controle-import.sql` | PowerShell + éditeur SQL | 15 à 50 min |
| 3 | 2e semestre 2025 → `dvf_2025_s2` : `--essai`, import (**2 073 lots**), `--verifier` | PowerShell | 20 à 60 min |
| 4 | **M2** (table `dvf_2026_s1`) | éditeur SQL | 1 min |
| 5 | 1er semestre 2026 : dézippage, `--essai`, import (≈ 2 000 à 2 400 lots), `--verifier` | PowerShell | 20 à 60 min |
| 6 | **M3** (bascule + vues + vue matérialisée) | éditeur SQL | 1 à 4 min |
| 7 | Vérifications finales | éditeur SQL | 5 min |
| 8 | Fin : ménage des variables, registre des migrations | PowerShell | 5 min |
| 9 | **Plus tard, sur décision** : M4 (suppression de l'ancienne table) | éditeur SQL | 1 min |

Total : **1 h 30 à 3 h** (essentiellement les 3 imports, ≈ 5,8 millions de lignes en lots de 1 000, ≈ 0,5 à 1,5 s par
lot). Les imports peuvent s'interrompre et reprendre (même commande). L'application fonctionne normalement pendant tout ce
temps : elle lit toujours l'ancien 1er semestre jusqu'à M3 ; `dvf` montre le 2e semestre 2025 au fil de l'étape 3.

**Règle pour chaque migration** : lancer son `.verification.sql` AVANT, comparer aux valeurs AVANT notées en commentaire,
appliquer, relancer la vérification, comparer aux valeurs APRÈS. Chaque fichier est une transaction (M3 : deux, voir
étape 6) : si un contrôle échoue, un message `M1 : …` / `M2 : …` / `M3 : …` s'affiche et **rien n'est modifié**.
**Copier un SQL dans le presse-papiers UNIQUEMENT ainsi** (jamais par `git show … | Set-Clipboard`, qui abîme les accents),
puis coller dans Supabase → SQL Editor → Run :

```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\mimmoza-dvf-import-a\supabase\migrations_a_decider\<fichier>.sql" | Set-Clipboard
```

### Place disque

| Moment | Effet | Base (15 Go le 10/12/2026) |
|---|---|---|
| après l'étape 2 | `dvf_2025_s1b` ≈ **0,3 Go** (table + index ; l'ancienne fait 403 Mo pour 2,4 M lignes) | ≈ 15,3 Go |
| après l'étape 3 | `dvf_2025_s2` ≈ 0,35 Go | ≈ 15,7 Go |
| après l'étape 5 | `dvf_2026_s1` ≈ 0,3 à 0,4 Go | ≈ 16 Go |
| après M3 | rien (renommages) ; transition : l'ancienne (0,4 Go) et la neuve coexistent | ≈ 16 Go |
| après M4 (plus tard) | − 0,4 Go dans la base | ≈ 15,6 Go |

Plus des journaux d'écriture (WAL) temporaires pendant les imports. Supabase **agrandit le disque automatiquement** quand
il est rempli à 90 % (agrandissement **facturé**, et jamais réduit automatiquement, même après M4). À regarder avant
l'étape 2 : Supabase → Project Settings → Compute and Disk (taille du disque, espace utilisé).

## Étape 0 — Mettre à jour le dossier de la branche (PowerShell)

Le dossier `C:\Users\maigr\Dev\mimmoza-dvf-import-a` (copie de travail de la branche) existe déjà. Commandes de mise à
jour : voir le message de livraison du lot DVF-IMPORT-A2 (elles dépendent du nom sous lequel la branche a été ramenée).
Puis :

```powershell
Set-Location C:\Users\maigr\Dev\mimmoza-dvf-import-a
git log --oneline -3
node --test scripts\dvf\importer-dvf-brut.test.mjs
```

Attendu : `# pass 33`, `# fail 0`.

Fichiers (déjà sur le disque ; ne pas les copier dans le dépôt) :

```powershell
$dvf = "C:\Users\maigr\Dev\_dvf-brut"
$f2025 = "$dvf\2025\ValeursFoncieres-2025.txt"
Get-Item $f2025 | Format-List FullName, Length, LastWriteTime
```

Attendu : `Length : 507223939`. (Le zip d'origine : SHA-1 `6446D9F536F4BFB32ABCB6CF2A458B797F174D85`.)

Variables d'environnement, **pour cette fenêtre PowerShell seulement** (à refaire si la fenêtre est fermée). L'URL vient
du `.env.local` (clé `VITE_SUPABASE_URL` ; ce fichier ne contient PAS la clé service_role et il ne faut pas l'y ajouter).
La clé service_role est tapée (ou collée) dans une **saisie masquée** : ne jamais la coller dans un chat, un fichier, ni en
argument de commande ; elle n'est jamais affichée.

```powershell
$env:SUPABASE_URL = ((Select-String -Path C:\Users\maigr\Dev\mimmoza-front-v2\.env.local -Pattern '^\s*VITE_SUPABASE_URL\s*=').Line -replace '^\s*VITE_SUPABASE_URL\s*=\s*"?([^"\s]+)"?\s*$', '$1')
$env:SUPABASE_URL
$cle = Read-Host -AsSecureString "Clé service_role (Supabase > Project Settings > API Keys)"
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $cle).Password
Remove-Variable cle
```

Attendu à l'écran : `https://fwvrqngbafqdaekbdfnm.supabase.co` (et rien d'autre).

## Étape 1 — M1 : droits + table `dvf_2025_s1b` (éditeur SQL)

```powershell
$m = "C:\Users\maigr\Dev\mimmoza-dvf-import-a\supabase\migrations_a_decider"
Get-Content -Raw -Encoding UTF8 "$m\20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.verification.sql" | Set-Clipboard
```

1. Coller, Run → AVANT : `politiques_s2` vide, `anon_ecrit_*` / `auth_ecrit_*` = true, `table_s1b` = false.
2. `Get-Content -Raw -Encoding UTF8 "$m\20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.sql" | Set-Clipboard` → coller,
   Run → notice `M1 OK : …`.
3. De nouveau la vérification → APRÈS : `politiques_s2 = dvf_2025_s2_read_auth SELECT {authenticated} true`, tous les
   `*_ecrit_*` = false, `table_s1b = true`, `lignes_s1b = 0`, `rls_s1b = true`, `politiques_s1b = dvf_2025_s1b_read_auth …`,
   `index_s1b` = 4 index `dvf_2025_s1b_code_…_idx`, `colonnes_s1b_identiques_s1` = `droits_s1b_identiques_s1` = true.

Effet visible pour l'application : aucun. **Retour arrière** : `…m1….rollback.sql` (refuse si `dvf_2025_s1b` contient des
lignes, sauf ligne `set_config` décommentée ; refuse après la bascule).

## Étape 2 — 1er semestre 2025 → `dvf_2025_s1b`

```powershell
node --max-old-space-size=2500 scripts\dvf\importer-dvf-brut.mjs --essai --distinctes --fichier $f2025 --table dvf_2025_s1b
```

Contrôler (≈ 40 s, aucune écriture, aucune clé utilisée) : `periode` = `01/01/2025 → 30/06/2025`, `retenues` = **1720824**,
`hors_periode` = 2072289, `mal_formees` = 0, `dates_illisibles` = 0, `nb_departements` = 97,
`distinctes.total` = `[1720824, 1595377]`, `distinctes.par_departement."75"` = `[40817, 36677]`, `"92"` = `[27567, 26149]`,
`"64"` = `[19213, 17988]`. Tout autre chiffre : s'arrêter et me l'envoyer.

```powershell
node scripts\dvf\importer-dvf-brut.mjs --fichier $f2025 --table dvf_2025_s1b
```

- 1 721 lots de 1 000 lignes ; avancement toutes les 50 000 lignes ; refuse de démarrer si `dvf_2025_s1b` n'est pas vide
  (et qu'aucun fichier d'état n'existe).
- Coupure (réseau, veille, Ctrl+C) : **relancer la même commande** ; reprise après le dernier lot confirmé (fichier
  `C:\Users\maigr\Dev\_dvf-brut\2025\ValeursFoncieres-2025.txt.dvf_2025_s1b.etat.json`).
- Erreurs réseau, délai, 429, 5xx : nouvel essai automatique (1, 2, 4, 8, 16, 32 s). 4xx : arrêt net avec l'explication
  (401/403 : mauvaise clé ; 404 : M1 pas appliquée ; 413 ou délai répété : relancer avec `--lot 500`).

```powershell
node scripts\dvf\importer-dvf-brut.mjs --verifier --fichier $f2025 --table dvf_2025_s1b
```

Attendu : `Aucun écart.` puis `TOTAL fichier 1720824 (période 01/01/2025 → 30/06/2025) · base 1720824` (code de sortie 1
s'il y a un écart). Puis, dans l'éditeur SQL, le **contrôle qualité** (≈ 10 à 40 s) :

```powershell
Get-Content -Raw -Encoding UTF8 "$m\20261211100000_dvf_a2_m1_droits_et_table_2025_s1b.controle-import.sql" | Set-Clipboard
```

Attendu : `ok = true` sur les 12 contrôles (lignes 1 720 824 ; distinctes 1 595 377 ; lignes répétées 125 447 — les
doublons légitimes du fichier, ni plus ni moins ; 97 départements ; **0 département en écart** sur lignes ET distinctes ;
0 ligne hors période ; 0 chaîne vide ; dép. 75 / 92 / 64 ; Paris 16e 3 821 / 3 486 ; Ascain 97 / 83). Lignes « info » :
taille de `dvf_2025_s1b` (≈ 0,3 Go) et de la base — à noter.

**Retour arrière** : `truncate table public.dvf_2025_s1b;` dans l'éditeur SQL, supprimer
`…\2025\ValeursFoncieres-2025.txt.dvf_2025_s1b.etat.json`, recommencer l'étape 2. L'application n'est pas touchée.

## Étape 3 — 2e semestre 2025 → `dvf_2025_s2`

```powershell
node scripts\dvf\importer-dvf-brut.mjs --essai --fichier $f2025 --table dvf_2025_s2
node scripts\dvf\importer-dvf-brut.mjs --fichier $f2025 --table dvf_2025_s2
node scripts\dvf\importer-dvf-brut.mjs --verifier --fichier $f2025 --table dvf_2025_s2
```

Essai : `retenues` = **2072289**, `hors_periode` = 1720824, `dates_retenues` = `01/07/2025 → 31/12/2025`. 2 073 lots.
Vérifier : `Aucun écart.` Pendant l'import, la vue `dvf` (qui lit déjà s2) montre un 2e semestre partiel : sans gravité.
**Retour arrière** : `truncate table public.dvf_2025_s2;`, supprimer `…\2025\*.dvf_2025_s2.etat.json`, recommencer.

## Étape 4 — M2 : table du 1er semestre 2026 (éditeur SQL)

1. `…\20261211100100_dvf_a2_m2_table_2026_s1.verification.sql` → AVANT : `table_2026 = false`, `vue_2026 = false`.
2. `…\20261211100100_dvf_a2_m2_table_2026_s1.sql` → notice `M2 OK`.
3. Vérification → APRÈS : `lignes = 0`, `rls = true`, `nb_index = 4`, `colonnes_identiques_s1`, `droits_identiques_s1`,
   `vue_identique_s2_typed`, `vue_security_invoker` = true, `auth_ecrit_vue` = false.

**Retour arrière** : `…m2….rollback.sql` (refuse si la table contient des lignes, sauf `set_config` décommentée ; refuse
tant que M3 est en place).

## Étape 5 — 1er semestre 2026 → `dvf_2026_s1`

```powershell
Expand-Archive -Path "$dvf\valeursfoncieres-2026-s1.txt.zip" -DestinationPath "$dvf\2026-s1" -Force
$f2026 = (Get-ChildItem "$dvf\2026-s1" -Filter *.txt | Select-Object -First 1).FullName
$f2026
node scripts\dvf\importer-dvf-brut.mjs --essai --fichier $f2026 --table dvf_2026_s1
node scripts\dvf\importer-dvf-brut.mjs --fichier $f2026 --table dvf_2026_s1
node scripts\dvf\importer-dvf-brut.mjs --verifier --fichier $f2026 --table dvf_2026_s1
```

Essai : `entete` OK, `dates_fichier` dans `01/01/2026 → 30/06/2026`, `hors_periode` = 0, `mal_formees` = 0 ; **noter
`retenues`** (c'est le nombre de lignes attendu en base). Vérifier : `Aucun écart.`
**Retour arrière** : `truncate table public.dvf_2026_s1;`, supprimer `…\2026-s1\*.dvf_2026_s1.etat.json`, recommencer.

## Étape 6 — M3 : bascule et vues (éditeur SQL)

1. `…\20261211100200_dvf_a2_m3_bascule_s1_et_vues.verification.sql` (≈ 20 à 60 s) → AVANT : `s1b_existe = true`,
   `ancienne_existe = false`, `lignes_s1 = 2376905`, `lignes_s1b = 1720824`, `lignes_s2 = 2072289`, `lignes_2026` =
   `retenues` de l'étape 5, `s1_typed_lit_lignes = 2376905`, `dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed`,
   `dvf_all_lit = dvf_2025_s1`, `md5_s1_typed = 5696eb5e…`, `md5_dvf = 9319753f…`, `md5_dvf_all = eb558261…`,
   `mv_annees = 2025:14738`, `paris16_s1_2025_dans_dvf = 5489`, `ascain_s1_2025_dans_dvf = 95`. Noter `taille_base`.
2. `…\20261211100200_dvf_a2_m3_bascule_s1_et_vues.sql` → notices `M3 OK (1/2)` puis `M3 OK (2/2)`.
   - Transaction 1 : contrôles (M1, M2 et les 3 imports complets — 1 720 824 et 2 072 289 lignes exactes, 2026 non vide,
     0 ligne hors période —, définitions des vues du 10/12/2026, inventaire des dépendances), ANALYZE, renommages, vues.
     Verrous exclusifs ≈ 1 s seulement. Si un contrôle échoue : rien n'est modifié.
   - Transaction 2 : rafraîchissement de la vue matérialisée (30 s à 2 min ; seule `get_marche_historique_for_cp_type`
     attend). Séparée pour ne pas bloquer les appels de l'API (délai de 8 s des rôles `anon` / `authenticated`). Si elle
     échoue : la bascule est faite et correcte ; relancer seulement
     `refresh materialized view public.dvf_marche_historique_cp_type;`.
   - Si un AUTRE fichier 2025 que celui du 12/10/2026 a été importé, remplacer les constantes `c_s1b` / `c_s2` en tête de
     M3 par les `retenues` de ses essais (et les 1720824 de la vérification APRÈS).
3. Vérification → APRÈS : `s1b_existe = false`, `ancienne_existe = true`, `lignes_s1 = 1720824`,
   `lignes_ancienne = 2376905`, `s1_typed_lit_lignes = 1720824`, `dvf_lit` = les 3 vues typées, `dvf_all_lit` = les 3
   tables, `lecteurs_ancienne` = vide, `md5_s1_typed` inchangé, `md5_dvf` / `md5_dvf_all` différents d'AVANT,
   `mv_annees = 2025:…,2026:…`, `paris16_s1_2025_dans_dvf = 3821`, `ascain_s1_2025_dans_dvf = 97`, index et politique
   de `dvf_2025_s1` aux noms d'origine, ceux de l'ancienne en `…_ancienne…`, `lignes_dvf = lignes_s1 + lignes_s2 + lignes_2026`.

**Retour arrière (inverse exact)** : `…\20261211100200_dvf_a2_m3_bascule_s1_et_vues.rollback.sql` : renommages inverses
(tables, index, politiques), `dvf_2025_s1_typed`, `dvf`, `dvf_all` aux textes EXACTS du 10/12/2026 (md5 contrôlés),
rafraîchissement. Les données neuves restent dans `dvf_2025_s1b`, `dvf_2025_s2`, `dvf_2026_s1` : M3 peut être rejouée.
Impossible après M4.

## Étape 7 — Vérifications finales (éditeur SQL)

- Le contrôle qualité sur la table basculée : copier `…controle-import.sql`, et dans l'éditeur remplacer
  `public.dvf_2025_s1b` par `public.dvf_2025_s1` à la ligne marquée `←←←` → mêmes résultats qu'à l'étape 2, `ok = true`
  partout (la ligne « info » s1b indique `(absente : bascule faite)`).
- Essais fonctionnels (lecture) : `select public.get_dvf_stats_for_commune('<code INSEE>');` sur une commune connue,
  et une estimation dans l'application (Paris 16e, Hauts-de-Seine, Ascain) : les volumes 2025 S1 doivent avoir baissé là
  où il y avait des doublons (Paris 16e : 5 489 → 3 821 lignes) et augmenté là où des ventes manquaient (dép. 64).
- `--verifier` n'accepte pas `dvf_2025_s1` (table refusée par le script, même en lecture) : c'est voulu ; le contrôle
  qualité SQL ci-dessus le remplace.

## Étape 8 — Fin

```powershell
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
Remove-Item Env:SUPABASE_URL
```

Inscrire M1, M2, M3 dans `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md` (date, étape, empreinte SHA-256 avant
marquage, preuve en base) et ajouter les 3 lignes de marquage `-- [APPLIQUÉE EN PRODUCTION] …` en tête de chaque fichier,
selon les règles du registre. Les fichiers `*.etat.json` peuvent ensuite être supprimés ; garder `_dvf-brut` tant que M4
n'est pas décidée (il permet de refaire les imports).

## Étape 9 — PLUS TARD, sur décision : M4, suppression de l'ancienne table

Après quelques jours d'usage normal et validation des chiffres. **Irréversible** (les 2 376 905 lignes d'origine
n'existent nulle part ailleurs que dans les sauvegardes automatiques Supabase ; ensuite le retour arrière de M3 devient
impossible). Libère ≈ 0,4 Go dans la base (le disque provisionné ne diminue pas).

1. `…\20261211100300_dvf_a2_m4_suppression_s1_ancienne.verification.sql` → AVANT : `ancienne_existe = true`,
   `lignes_ancienne = 2376905`, `dependants_ancienne` vide, `lignes_s1 = 1720824`, `lecteurs_s1 = dvf_2025_s1_typed,dvf_all`.
2. Copier `…m4….sql`, **décommenter dans l'éditeur** la ligne `select set_config('dvf_a2.supprimer_ancienne_s1', 'oui', true);`
   (sans elle, la migration refuse), Run → `M4 OK`.
3. Vérification → APRÈS : `ancienne_existe = false`, `lignes_s1 = 1720824`.

## Retour arrière — récapitulatif

| Situation | Action |
|---|---|
| Import s1b raté ou à refaire | `truncate table public.dvf_2025_s1b;` + supprimer `…\2025\*.dvf_2025_s1b.etat.json`, refaire l'étape 2 |
| Import 2025 S2 raté | `truncate table public.dvf_2025_s2;` + supprimer `…\2025\*.dvf_2025_s2.etat.json`, refaire l'étape 3 |
| Import 2026 S1 raté | `truncate table public.dvf_2026_s1;` + supprimer `…\2026-s1\*.dvf_2026_s1.etat.json`, refaire l'étape 5 |
| Annuler M3 (bascule) | `…m3….rollback.sql` (inverse exact, md5 contrôlés) — impossible après M4 |
| Annuler M2 | APRÈS le retour de M3 : `…m2….rollback.sql` |
| Annuler M1 | APRÈS le retour de M3 : `…m1….rollback.sql` (supprime `dvf_2025_s1b`, confirmation requise si elle est remplie) |
| Annuler M4 | impossible par SQL : restaurer une sauvegarde Supabase |

Ordre de retour arrière : M3 → M2 → M1. Les données de l'ancienne `dvf_2025_s1` ne sont jamais modifiées par ce lot
(le script refuse cette table ; les migrations ne font que la renommer).

## Points d'attention

- **Ce que change la bascule pour les utilisateurs** : tous les chiffres du 1er semestre 2025 (prix médians, nombres de
  ventes, comparables) changent — moins de doublons (les médianes ne sont plus faussées par des ventes répétées 3 ou
  6 fois), plus de ventes réelles. C'est l'objectif, mais des chiffres déjà montrés à des clients peuvent bouger.
- **`dvf_prix_m2`** reste calculée sur l'ancien semestre (voir le tableau des dépendances) : à traiter à part.
- **Doublons DGFiP** : le fichier contient 125 447 lignes répétées légitimes (plusieurs lignes par mutation) ; elles sont
  importées telles quelles. Le script ne crée pas de doublon de son fait (table vide exigée au départ, reprise contrôlée
  par comptage exact, lot « en vol » vérifié avant tout renvoi) ; le contrôle qualité le prouve (lignes ET distinctes égales).
- **Format** : l'en-tête doit être exactement celui de la notice DGFiP (43 colonnes). Une évolution du format arrête le
  script à l'essai, avant toute écriture.
- **Mémoire** : `--essai --distinctes` garde 1,7 M empreintes en mémoire (≈ 300 Mo) : d'où `--max-old-space-size=2500`.

## LOT SUIVANT (à décider) — lecteurs restés figés sur le 1er semestre 2025

Constat en base du 10/12/2026 (corps des fonctions, `pg_proc`) ; **non modifiés par ce lot**. Après M3 ils lisent le
1er semestre 2025 **corrigé**, mais toujours lui seul :

| Lecteur | Lit | Effet après ce lot |
|---|---|---|
| `get_dvf_comps_v1` | `dvf_2025_s1_typed` | 2025 S1 corrigé seulement |
| `get_dvf_estimate_v1`, `get_dvf_estimate_v3` | `dvf_2025_s1_typed` | idem |
| `dvf_market_kpis_commune_v1`, `dvf_market_trend_commune_v1` | `dvf_2025_s1_typed` | idem |
| `dvf_market_kpis_depcom_v1`, `dvf_market_trend_depcom_v1` | `dvf_2025_s1_typed_mat` (n'existe pas) | **cassées** (constat DVF-FRAICHEUR-1) |
| `get_dvf_stats`, `get_dvf_stats_for_commune`, `get_dvf_stats_for_cp_type` | `dvf_2025_s1` (texte) | 2025 S1 corrigé seulement |
| fonction Edge `promoteur-v1` | `dvf_2025_s1_typed` | idem |
| `dvf_prix_m2` (table figée) | — | ANCIEN 2025 S1 |

Bénéficient AUTOMATIQUEMENT de ce lot (lisent `dvf` ou la vue matérialisée) : `get_dvf_market_stats_commune`,
`refresh_market_cp_features_monthly`, `refresh_market_cp_features_monthly_one_cp`, `get_marche_historique_for_cp_type`.

À décider aussi : retirer `INSERT/UPDATE/DELETE` d'`authenticated` sur les vues `dvf`, `dvf_all`, `dvf_2025_s1_typed`,
`dvf_2025_s2_typed` (droits par défaut, sans effet aujourd'hui grâce à `security_invoker` + RLS ; M2 ne les donne pas à
`dvf_2026_s1_typed`) ; et, après M4, retirer les droits de lecture sur `dvf_2025_s1_ancienne` est sans objet (supprimée).
