# PLAN DVF-IMPORT-A — Ventes DVF du 2e semestre 2025 et du 1er semestre 2026 (format brut DGFiP)

Préparé le 10/12/2026 (lot DVF-IMPORT-A, branche `dvf-import-a`). **Rien n'a été appliqué en base, rien n'a été
importé.** Projet Supabase `fwvrqngbafqdaekbdfnm`. Toutes les commandes sont pour **PowerShell** sous Windows.

## Ce que contient le lot

| Fichier | Rôle |
|---|---|
| `scripts/dvf/importer-dvf-brut.mjs` | importeur du `.txt` DGFiP vers `dvf_2025_s2` / `dvf_2026_s1` (modes `--essai`, import, `--verifier`) |
| `scripts/dvf/importer-dvf-brut.test.mjs` | 26 tests `node --test` (aucune base, aucun réseau) |
| `scripts/dvf/__fixtures__/valeursfoncieres-exemple-fabrique.txt` | 8 lignes **inventées** au format DGFiP |
| `supabase/migrations_a_decider/20261211090000_dvf_a1_droits_s2.sql` (+ `.verification.sql`, `.rollback.sql`) | M1 : lecture `authenticated` sur `dvf_2025_s2` ; plus d'écriture `anon` / `authenticated` sur s1 et s2 |
| `supabase/migrations_a_decider/20261211090100_dvf_a2_table_2026_s1.sql` (+ …) | M2 : table `dvf_2026_s1` + vue `dvf_2026_s1_typed` |
| `supabase/migrations_a_decider/20261211090200_dvf_a3_vues.sql` (+ …) | M3 : `dvf` et `dvf_all` sur 3 semestres + rafraîchissement de `dvf_marche_historique_cp_type` |

Les trois migrations ont été **jouées de bout en bout** (M1 → M2 → M3 → retours M3 → M2 → M1 → de nouveau M1 → M2 → M3)
sur une copie locale PostgreSQL 16 du schéma (tables, index, RLS, droits, vues recopiées : empreintes md5 de `dvf` et
`dvf_all` identiques à la production), avec des données inventées. Les cas d'erreur (M1 rejouée, M2 sans M1, M3 sans M2,
retour M2 avant retour M3, retour M2 sur table non vide) lèvent bien une exception sans rien modifier. Les requêtes de
vérification ont été lancées en lecture seule sur la production le 10/12/2026 : les valeurs « AVANT » notées en tête de
chaque `.verification.sql` sont les valeurs réelles.

## Constat en base (lecture seule, 10/12/2026)

- `dvf_2025_s1` : 2 376 905 lignes (01/01/2025 → 30/06/2025), 43 colonnes `text`, 339 Mo + 64 Mo d'index ;
  **les champs vides sont stockés en NULL** (0 chaîne vide) : l'importeur fait de même (sinon `''::numeric` casserait les
  vues `*_typed`). Tout le reste est copié à l'identique (`183000,00`, `09/01/2025`, `code_postal` `1170`, `code_commune`
  `173`, `code_departement` `01`, `no_disposition` `000001`).
- `dvf_2025_s2` : vide, RLS sans politique. `dvf` lit déjà `dvf_2025_s2_typed` ; `dvf_all` ne lit que s1.
- `anon` et `authenticated` : `INSERT, UPDATE, DELETE` sur s1 et s2 (bloqués par la RLS ; retirés par M1). `TRUNCATE`
  déjà retiré (intégration 14).
- `authenticator` : `statement_timeout = 8s` → lots de 1 000 lignes au plus (défaut 1 000, `--lot 500` si besoin).
- Base : 15 Go au total.

## Fichiers source (data.gouv.fr, jeu « Demandes de valeurs foncières »)

Lu par l'API data.gouv (`/api/1/datasets/demandes-de-valeurs-foncieres/`, copie du 01/12/2026). Somme SHA-1 donnée par data.gouv.

| Ressource | URL | Taille | SHA-1 | Mise à jour |
|---|---|---|---|---|
| Valeurs foncières 2025 | `https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres/20261012-171642/valeursfoncieres-2025.txt.zip` | 71 037 343 octets | `6446d9f536f4bfb32abcb6cf2a458b797f174d85` | 12/10/2026 |
| Valeurs foncières 2026 – 1er semestre | `https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres/20261012-171648/valeursfoncieres-2026-s1.txt.zip` | 31 913 761 octets | `019a72a9de6baa79d2f97a4c7de435a332e12485` | 12/10/2026 |

Si un lien répond 404 (nouvelle publication), reprendre l'URL sur
https://www.data.gouv.fr/fr/datasets/demandes-de-valeurs-foncieres/ (bouton « Télécharger » de la ressource).

## Ordre des étapes

| # | Étape | Où | Durée estimée |
|---|---|---|---|
| 0 | Préparer : copie de travail de la branche, téléchargement, variables | PowerShell | 5 min |
| 1 | **M1** (droits) | éditeur SQL | 1 min |
| 2 | `--essai` sur le fichier 2025 (aucune écriture) | PowerShell | < 1 min |
| 3 | Import **2025 S2** → `dvf_2025_s2` | PowerShell | 20 à 60 min |
| 4 | `--verifier` 2025 S2 | PowerShell | 1 à 2 min |
| 5 | **M2** (table `dvf_2026_s1`) | éditeur SQL | 1 min |
| 6 | `--essai`, import **2026 S1** → `dvf_2026_s1`, `--verifier` | PowerShell | 20 à 60 min |
| 7 | **M3** (vues + vue matérialisée) | éditeur SQL | 1 à 3 min |
| 8 | Vérifications finales, ménage des variables | éditeur SQL + PowerShell | 5 min |

Chaque migration : lancer son `.verification.sql` AVANT, comparer aux valeurs AVANT en commentaire, appliquer, relancer la
vérification, comparer aux valeurs APRÈS. **Copier un SQL dans le presse-papiers UNIQUEMENT ainsi** (jamais par
`git show … | Set-Clipboard`, qui abîme les accents) :

```powershell
Get-Content -Raw -Encoding UTF8 "C:\Users\maigr\Dev\mimmoza-dvf-import-a\supabase\migrations_a_decider\<fichier>.sql" | Set-Clipboard
```

puis coller dans Supabase → SQL Editor → Run. Chaque migration est une transaction : si un contrôle échoue, un message
`M1 : …` / `M2 : …` / `M3 : …` s'affiche et **rien n'est modifié**.

### Étape 0 — Préparer (PowerShell)

Copie de travail séparée de la branche (ton dossier `mimmoza-front-v2` n'est pas touché) :

```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-dvf-import-a dvf-import-a
Set-Location C:\Users\maigr\Dev\mimmoza-dvf-import-a
node --test scripts\dvf\importer-dvf-brut.test.mjs
```

Attendu : `# pass 26`, `# fail 0`.

Téléchargement (≈ 100 Mo, dossier hors dépôt) et contrôle des empreintes :

```powershell
$ProgressPreference = 'SilentlyContinue'
$dvf = "C:\Users\maigr\Dev\_dvf-brut"
New-Item -ItemType Directory -Force $dvf | Out-Null
Invoke-WebRequest -Uri "https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres/20261012-171642/valeursfoncieres-2025.txt.zip" -OutFile "$dvf\valeursfoncieres-2025.txt.zip"
Invoke-WebRequest -Uri "https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres/20261012-171648/valeursfoncieres-2026-s1.txt.zip" -OutFile "$dvf\valeursfoncieres-2026-s1.txt.zip"
Get-FileHash -Algorithm SHA1 "$dvf\*.zip" | Format-Table Hash, Path -AutoSize
```

Attendu : `6446D9F536F4BFB32ABCB6CF2A458B797F174D85` (2025) et `019A72A9DE6BAA79D2F97A4C7DE435A332E12485` (2026 S1).
Une empreinte différente = nouvelle publication : ce n'est pas bloquant, mais le noter.

```powershell
Expand-Archive -Path "$dvf\valeursfoncieres-2025.txt.zip" -DestinationPath "$dvf\2025" -Force
Expand-Archive -Path "$dvf\valeursfoncieres-2026-s1.txt.zip" -DestinationPath "$dvf\2026-s1" -Force
$f2025 = (Get-ChildItem "$dvf\2025" -Filter *.txt | Select-Object -First 1).FullName
$f2026 = (Get-ChildItem "$dvf\2026-s1" -Filter *.txt | Select-Object -First 1).FullName
$f2025; $f2026
```

Variables d'environnement, **pour cette fenêtre PowerShell seulement**. L'URL vient du `.env.local` déjà présent (clé
`VITE_SUPABASE_URL` ; ce fichier ne contient PAS la clé service_role et il ne faut pas l'y ajouter). La clé est tapée
(ou collée) dans une saisie masquée : **ne jamais la coller dans un chat, un fichier, ni en argument**.

```powershell
$env:SUPABASE_URL = ((Select-String -Path C:\Users\maigr\Dev\mimmoza-front-v2\.env.local -Pattern '^\s*VITE_SUPABASE_URL\s*=').Line -replace '^\s*VITE_SUPABASE_URL\s*=\s*"?([^"\s]+)"?\s*$', '$1')
$env:SUPABASE_URL
$cle = Read-Host -AsSecureString "Clé service_role (Supabase > Project Settings > API Keys)"
$env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $cle).Password
Remove-Variable cle
```

Attendu à l'écran : `https://fwvrqngbafqdaekbdfnm.supabase.co` (et rien d'autre ; la clé n'est jamais affichée).

### Étape 1 — M1 : droits (éditeur SQL)

1. `20261211090000_dvf_a1_droits_s2.verification.sql` → AVANT : `politiques_s2` vide, `anon_ecrit_*` / `auth_ecrit_*` = true.
2. `20261211090000_dvf_a1_droits_s2.sql` → notice `M1 OK`.
3. Vérification → APRÈS : `politiques_s2 = dvf_2025_s2_read_auth SELECT {authenticated} true`, tous les `*_ecrit_*` = false,
   `auth_lit_*` = true, `service_ecrit_s2` = true.

Effet visible : aucun (s2 est vide). L'import passe par service_role, qui garde tous ses droits.

### Étape 2 — Essai sur le fichier 2025 (aucune écriture, aucune clé utilisée)

```powershell
node scripts\dvf\importer-dvf-brut.mjs --essai --fichier $f2025 --table dvf_2025_s2
```

Contrôler dans le JSON affiché :
- `entete` = `OK (43 colonnes)` (sinon : arrêt immédiat avec la colonne fautive — ne pas aller plus loin, me l'envoyer) ;
- `encodage` (`utf-8` ou `latin1`, détecté) et `formats.type_local` : `Dépendance`, `Local industriel. commercial ou assimilé` lisibles ;
- `dates_fichier` = `01/01/2025 → 31/12/2025` ; `dates_retenues` = `01/07/2025 → 31/12/2025` ;
- `hors_periode` ≈ **2 376 905** (le 1er semestre déjà en base ; un petit écart = corrections DGFiP depuis le premier
  import, à noter) ; `retenues` = nombre de lignes qui seront envoyées (de l'ordre de 2,2 à 2,6 millions) ;
- `mal_formees` = 0, `dates_illisibles` = 0 ; `formats.valeur_fonciere.autre` = 0 ;
- `nb_departements` ≈ 97 (comme s1) ; `formats.longueur_code_postal` : 4 et 5 (sans zéro de tête, comme s1).

### Étape 3 — Import 2025 S2

```powershell
node scripts\dvf\importer-dvf-brut.mjs --fichier $f2025 --table dvf_2025_s2
```

- Le script refuse de démarrer si `dvf_2025_s2` n'est pas vide (et qu'aucun fichier d'état n'existe).
- Il affiche l'avancement toutes les 50 000 lignes. En cas de coupure (réseau, veille, Ctrl+C) : **relancer la même
  commande** ; il reprend après le dernier lot confirmé (fichier `…\2025\<fichier>.txt.dvf_2025_s2.etat.json`).
- Erreurs réseau, délai, 429, 5xx : nouvel essai automatique (1, 2, 4, 8, 16, 32 s). Erreur 4xx : arrêt net avec
  l'explication (401/403 : mauvaise clé ; 404 : table absente ; 413 ou délai répété : relancer avec `--lot 500`).
- Pendant l'import, la vue `dvf` (qui lit déjà s2) montre un 2e semestre 2025 partiel : sans gravité, quelques dizaines de minutes.

### Étape 4 — Vérification fichier ↔ base

```powershell
node scripts\dvf\importer-dvf-brut.mjs --verifier --fichier $f2025 --table dvf_2025_s2
```

Attendu : `Aucun écart.` (un département par ligne, puis `TOTAL fichier N … · base N`). Code de sortie 1 s'il y a un écart.

### Étape 5 — M2 : table du 1er semestre 2026 (éditeur SQL)

1. `20261211090100_dvf_a2_table_2026_s1.verification.sql` → AVANT : `table_2026 = false`, `vue_2026 = false`.
2. `20261211090100_dvf_a2_table_2026_s1.sql` → notice `M2 OK`.
3. Vérification → APRÈS : `lignes = 0`, `rls = true`, `nb_index = 4`, `colonnes_identiques_s1`, `droits_identiques_s1`,
   `vue_identique_s2_typed`, `vue_security_invoker` = true, `auth_ecrit_vue` = false.

### Étape 6 — Import 2026 S1

```powershell
node scripts\dvf\importer-dvf-brut.mjs --essai --fichier $f2026 --table dvf_2026_s1
node scripts\dvf\importer-dvf-brut.mjs --fichier $f2026 --table dvf_2026_s1
node scripts\dvf\importer-dvf-brut.mjs --verifier --fichier $f2026 --table dvf_2026_s1
```

Essai : `dates_fichier` dans `01/01/2026 → 30/06/2026`, `hors_periode` = 0, `entete` OK. Vérifier : `Aucun écart.`

### Étape 7 — M3 : vues (éditeur SQL)

1. `20261211090200_dvf_a3_vues.verification.sql` → AVANT : `dvf_lit = dvf_2025_s1_typed,dvf_2025_s2_typed`,
   `dvf_all_lit = dvf_2025_s1`, `md5_dvf = 9319753f…`, `md5_dvf_all = eb558261…`, `mv_annees = 2025:14738`.
2. `20261211090200_dvf_a3_vues.sql` → notice `M3 OK … = N lignes` (30 s à 3 min : rafraîchissement de la vue matérialisée ;
   pendant ce temps, `get_marche_historique_for_cp_type` attend).
3. Vérification → APRÈS : `dvf_lit` = les 3 vues typées, `dvf_all_lit` = les 3 tables, `mv_annees` = `2025:…,2026:…`,
   `lignes_dvf = lignes_s1 + lignes_s2 + lignes_2026`.

### Étape 8 — Fin

```powershell
Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
Remove-Item Env:SUPABASE_URL
```

Puis inscrire M1, M2, M3 dans `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md` (date, étape, empreinte SHA-256 avant
marquage, preuve en base) et ajouter les 3 lignes de marquage `-- [APPLIQUÉE EN PRODUCTION] …` en tête de chaque fichier,
selon les règles du registre. Les fichiers `*.etat.json` et le dossier `_dvf-brut` peuvent ensuite être supprimés.
Quand tout est fini, la copie de travail se retire par :

```powershell
Set-Location C:\Users\maigr\Dev\mimmoza-front-v2
git worktree remove C:\Users\maigr\Dev\mimmoza-dvf-import-a
```

## Retour arrière

| Situation | Action |
|---|---|
| Import 2025 S2 raté ou à refaire | éditeur SQL : `truncate table public.dvf_2025_s2;` puis supprimer `…\2025\*.dvf_2025_s2.etat.json`, relancer l'étape 3 |
| Import 2026 S1 raté ou à refaire | `truncate table public.dvf_2026_s1;` puis supprimer `…\2026-s1\*.dvf_2026_s1.etat.json`, relancer l'étape 6 |
| Annuler M3 | `20261211090200_dvf_a3_vues.rollback.sql` : définitions EXACTES du 10/12/2026 (md5 contrôlés) + rafraîchissement |
| Annuler M2 | APRÈS le retour de M3 : `20261211090100_dvf_a2_table_2026_s1.rollback.sql` (refuse si la table contient des lignes, sauf ligne `set_config` décommentée) |
| Annuler M1 | `20261211090000_dvf_a1_droits_s2.rollback.sql` (rend INSERT/UPDATE/DELETE à anon/authenticated, retire la politique de s2) |

Ordre de retour arrière : M3 → M2 → M1. Les données de `dvf_2025_s1` ne sont jamais touchées (le script refuse cette table).

## Points d'attention

- **Disque** : chaque semestre ≈ 400 Mo (table 339 Mo + index 64 Mo pour s1) → **≈ +0,8 à 0,9 Go** pour les deux, plus des
  journaux d'écriture (WAL) temporaires pendant l'import. La base fait 15 Go : Supabase peut **agrandir le disque
  automatiquement** (facturé, sans réduction automatique ensuite). À regarder avant l'étape 3 : Supabase → Project
  Settings → Compute and Disk (taille du disque, espace libre).
- **Republication DGFiP** : le fichier 2025 du 12/10/2026 peut corriger des lignes du 1er semestre déjà en base ; ce lot
  ne réimporte PAS `dvf_2025_s1` (comparer `hors_periode` de l'essai à 2 376 905 pour mesurer l'écart).
- **Doublons DGFiP** : des lignes strictement identiques existent dans les fichiers (plusieurs lots d'une même vente) ;
  elles sont importées telles quelles, comme pour s1. Le script ne crée pas de doublon de son fait (table vide exigée au
  départ, reprise contrôlée par comptage exact, lot « en vol » vérifié avant tout renvoi).
- **Format** : l'en-tête doit être exactement celui de la notice DGFiP (43 colonnes). Une évolution du format arrête le
  script à l'essai, avant toute écriture.

## LOT SUIVANT (à décider) — lecteurs restés figés sur le 1er semestre 2025

Constat en base du 10/12/2026 (corps des fonctions, `pg_proc`) ; **non modifiés par ce lot** :

| Lecteur | Lit | Effet après ce lot |
|---|---|---|
| `get_dvf_comps_v1` | `dvf_2025_s1_typed` | ne voit toujours que 2025 S1 |
| `get_dvf_estimate_v1`, `get_dvf_estimate_v3` | `dvf_2025_s1_typed` | idem |
| `dvf_market_kpis_commune_v1`, `dvf_market_trend_commune_v1` | `dvf_2025_s1_typed` | idem |
| `dvf_market_kpis_depcom_v1`, `dvf_market_trend_depcom_v1` | `dvf_2025_s1_typed` | idem, et **cassées** (constat DVF-FRAICHEUR-1) |
| `get_dvf_stats`, `get_dvf_stats_for_commune`, `get_dvf_stats_for_cp_type` | `dvf_2025_s1` (texte) | idem |
| fonction Edge `promoteur-v1` | `dvf_2025_s1_typed` (`const DVF_TABLE = "dvf_2025_s1_typed"`, `supabase/functions/promoteur-v1/index.ts`) | idem |

Bénéficient AUTOMATIQUEMENT de ce lot (lisent `dvf` ou la vue matérialisée) : `get_dvf_market_stats_commune`,
`refresh_market_cp_features_monthly`, `refresh_market_cp_features_monthly_one_cp`, `get_marche_historique_for_cp_type`.

À décider aussi : retirer `INSERT/UPDATE/DELETE` d'`authenticated` sur les vues `dvf`, `dvf_all`, `dvf_2025_s1_typed`,
`dvf_2025_s2_typed` (droits par défaut, sans effet aujourd'hui grâce à `security_invoker` + RLS ; M2 ne les donne pas à
`dvf_2026_s1_typed`).
