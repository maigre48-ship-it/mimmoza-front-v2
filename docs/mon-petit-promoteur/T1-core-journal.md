# T1.1 / T1.3 / D-3 — Journal de l'équipe A (Project Core, site)

Programme « Mimmoza — Mon petit promoteur », lot 1 (socle). Worktree `C:\Users\maigr\Dev\mimmoza-front-v2-core`,
branche `mpp-core` créée depuis `main` (1258d499). Base `fwvrqngbafqdaekbdfnm` utilisée en **lecture seule** :
aucune DDL, aucun apply_migration, aucun déploiement. Rien n'est poussé.

Décisions d'Albé appliquées (30/11) : **D-3** (basic par défaut, Pro à la main par RPC admin journalisée, Stripe
plus tard). D-1, D-2 et D-5 ne touchent pas ce lot (pas de rendu, pas de moteur, pas de bilan ici).

## 0. Fil de l'eau (heures UTC)
- 07:11 Worktree créé depuis la VM (`git worktree add --no-checkout`, puis `git read-tree HEAD` + `git checkout-index`
  en 4 paquets : appels limités à ~85 s). 3 170 fichiers, tailles contrôlées contre l'index : 0 écart. `.git` du
  worktree réécrit en chemin relatif ; fichier `locked` laissé par git déplacé dans `_to_delete/t1-core/git-restes/`
  (suppression interdite). Dossier principal `mimmoza-front-v2` (sur `securite-p0`), `-chat`, `-golden`, `-bilan` :
  non touchés.
- 07:13 `node_modules` : lien symbolique de la VM vers `..\mimmoza-front-v2\node_modules` pour les tests. La jonction
  `mklink /J` demandée ne peut pas être créée depuis la VM Linux : commande donnée au § 8 (le lien de la VM est
  déplacé dans `_to_delete/` à la fin).
- 07:20 Lecture du schéma réel (catalogue, politiques, triggers, comptages). Aucune donnée personnelle lue.
- 07:45 Migrations M1, M2, M3, M6, M7, D-3 et retours arrière écrits. Testés sur un PostgreSQL 16 local vierge avec un
  bouchon Supabase (dans le conteneur de l'agent, **pas** sur la base) : voir § 6.
  Défaut trouvé par le test et corrigé : dans la politique de dépôt du bucket, `name` dans la sous-requête désignait
  `projects.name` ; qualifié en `objects.name`.
- 07:50 Correction de conception : le ProjectGraph exige `previousNumber = number − 1` (R6, R11 du Studio). Le numéro
  global `n` (« version 4 ») et la profondeur de lignée `revision` (= `revision.number` du document) sont donc deux
  colonnes distinctes ; une variante partie de la v1 dans un projet à 2 versions a `n = 3`, `revision = 2`.
- 08:00 Edge `projet-core-v1` + module partagé `_shared/projet` + faux client ; 19/19 tests (Node + adaptateur Deno),
  tsc ciblé 0 erreur, ESLint 0 erreur (sur le PC, appels allongés à 180 s).
- 08:20 Commits sur `mpp-core` (non poussés) : db2bb907 (M1-M3), 958d2af4 (M6-M7), b1e30c2a (D-3), da75b5e9 (tests SQL),
  90d10d0d (Edge T1.3), puis le présent journal. `git commit` refait l'index complet (trop lent sur ce montage, coupé) :
  commits faits par plomberie (`git add`, `write-tree`, `commit-tree`, `update-ref`), contenu identique. Les verrous
  laissés par git (suppression interdite) sont déplacés dans `_to_delete/t1-core/git-restes/`. Pointeurs du worktree
  réécrits pour Windows (`…/worktrees/mimmoza-front-v2-core/gitdir` = `C:/Users/maigr/Dev/mimmoza-front-v2-core/.git`).

## 1. Schéma réel lu (01/12/2026, catalogue)
| Élément | Constat | Conséquence |
|---|---|---|
| `projects` | 0 ligne ; `organisation_id NOT NULL` ; 4 politiques « organisation » ; pas de propriétaire | M1 : `organisation_id` rendue nullable, `user_id` + politiques propriétaire **ajoutées** (les politiques organisation restent) |
| `agent_missions.projet_id` | existe (FK SET NULL), NULL partout ; `bail_jusqu_a`, `reservation_id` existent | M2/M6 : réutilisées, pas recréées |
| `agent_memoire_projet.projet_id` | existe (FK CASCADE) | M2 : index + contrôle seulement |
| `studio_temoins.projet_id` | **texte** (id local du Studio, 3 lignes) | clé Project Core nommée `projet_core_id` |
| `conversation_id` | texte dans `studio_jobs`, `studio_preparations`, `studio_temoins` | colonne générée `conversation_uuid` (pas de conversion) |
| `agent_conception_versions` | table, 0 ligne, insert-only | la remplacer par une vue = la supprimer : **non fait** (T1.10) |
| `billing_profiles` | 13 profils `pro/active`, 0 abonnement Stripe, défaut `plan_code = 'free'` | D-3 : défaut `basic` ; aucun compte rétrogradé |
| `formule_active()` / `getUserPlan` | tout code inconnu (free, basic, NULL) = basique | `basic` compris partout sans changer le code |
| PostgreSQL | 17.6, PostGIS 3.3 | `ON DELETE SET NULL (col)` utilisable ; localisation en lat/lon (testable sans PostGIS) |

## 2. Fichiers (tous nouveaux, sauf mention)
- `supabase/migrations/20261201100000_projet_m1_racine.sql`
- `supabase/migrations/20261201100100_projet_m2_rattachement.sql`
- `supabase/migrations/20261201100200_projet_m3_versions.sql`
- `supabase/migrations/20261201100300_projet_m6_jobs.sql`
- `supabase/migrations/20261201100400_projet_m7_usage_couts.sql`
- `supabase/migrations/20261201100500_projet_d3_formules.sql`
- `supabase/migrations_rollback/2026120110xx00_*_rollback.sql` (6, hors du dossier `migrations` pour que `db push` ne les applique pas)
- `supabase/scripts/projet_d3_retrogradation_optionnelle.sql` (à lancer **seulement** sur décision d'Albé)
- `supabase/tests/projet_core_stub_supabase.sql`, `projet_core.test.sql`, `projet_core_verification.sql`
- `supabase/functions/_shared/projet/graphe.ts`, `depot.ts`, `graphe.test.ts`
- `supabase/functions/projet-core-v1/index.ts`, `handler.ts`, `tests/faux-client.ts`, `tests/projet-core.test.ts`
- `docs/securite/outils/deno-test-shim.mjs` : **copie octet pour octet** de celui de `securite-p0` (vérifié par `cmp`),
  même chemin, pour que la fusion des deux branches ne crée pas de conflit.

Aucun fichier existant n'est modifié. Aucun fichier du Studio n'est recopié dans le site.

## 3. Migrations : AVANT → APRÈS

### M1 — `projects` enrichie
AVANT
```sql
projects(id uuid pk, organisation_id uuid NOT NULL → organisations, name text NOT NULL, data jsonb,
         created_by uuid, created_at timestamptz)
-- RLS : org_members_select / org_members_insert / org_admin_update / org_admin_delete (is_org_member)
```
APRÈS
```sql
projects(… mêmes colonnes …, organisation_id uuid NULL,
         user_id uuid → auth.users, statut text ('brouillon'|'actif'|'archive'), commune_insee, commune_nom,
         parcelles_idu text[], latitude, longitude, maitre_ouvrage jsonb, version_courante_id uuid, maj_le)
-- CHECK user_id IS NOT NULL OR organisation_id IS NOT NULL
-- trigger projects_a_proteger : user_id = created_by = auth.uid() à la création ; propriétaire, organisation,
--   created_* figés ensuite
-- + politiques projects_select/insert/update_proprietaire ; pas de DELETE (on archive)
```

### M2 — rattachement
AVANT : pas de `projet_id` sauf `agent_missions` et `agent_memoire_projet` (NULL partout).
APRÈS : `projet_id uuid → projects ON DELETE SET NULL` (nullable, indexée) sur `copilot_conversations`,
`agent_conceptions`, `studio_preparations`, `studio_jobs`, `copilot_studio3d_drafts`, `vente_grilles`, `vente_lots`,
`promoteur_studies` ; `projet_core_id` sur `studio_temoins` ; trigger `<table>_projet_controle` sur ces 11 tables
(refus 42501 si le projet n'appartient pas au propriétaire de la ligne) ; `conversation_uuid` générée sur les 3 tables
à `conversation_id` texte. **Aucune ligne modifiée** (la reprise est T1.10, sur accord D-6).

### M3 — versions, variantes, jalons
AVANT : aucune table de versions de projet (`agent_conception_versions` : 0 ligne, par conception).
APRÈS
```sql
projet_versions(id, projet_id, user_id, n, revision, parent_id, branche, libelle, origine, schema_version,
                graphe jsonb (< 1 Mio) | graphe_ref (stockage), modele_ref (géométrie détaillée, stockage),
                empreinte, empreinte_contenu, taille_octets, restaure_depuis_id, note, cree_par, cree_le)
-- insert-only (trigger, même pour le serveur) ; n = max + 1 ; revision = revision du parent + 1 ;
-- verrou optimiste : le parent doit être la tête de sa branche, sinon 40001 « projet_version_conflit » ;
-- identité du document contrôlée en base (format, schemaVersion, project.id, revision.number/previousNumber)
-- après insertion sur « principale » : projects.version_courante_id (FK composite = même projet)
projet_jalons(id, projet_id, version_id, user_id, type ('jalon'|'validation'|'presentation'|'depot'), libelle, note, …)
bucket privé projet-core : <user>/<projet>/graphes/v<rev>-<8 hex>.json et <user>/<projet>/modeles/*.json|glb|ifc
```

### M6 — Job Manager (socle)
AVANT : `studio_jobs` sans projet, version, coût ni historique ; `agent_missions` sans version ni coût en euros.
APRÈS : colonnes communes `version_id` (FK composite avec `projet_id`), `cle_idempotence` (unique par utilisateur
parmi les travaux vivants), `cout_estime_jetons`, `cout_reel_jetons`, `cout_estime_eur`, `cout_reel_eur`,
`duree_estimee_s`, `tentatives` ; `bail_jusqu_a`, `reservation_id` ajoutées à `studio_jobs`.
Trigger `studio_jobs_c_core_proteger` : le client ne fixe ni coût réel, ni bail, ni réservation, ni tentatives, et ne
change plus ces champs (ni projet, ni version) après création. Table `job_evenements` (de → vers, insert-only,
alimentée par triggers sur les deux tables). Vue `v_jobs` (security_invoker) : statut normalisé ; **« termine » exige
un résultat** (sinon présenté « echec », statut brut conservé). Reprise par bail, refus de `termine` sans artefact et
débit des rendus : T1.6.

### M7 — coûts réels
APRÈS : `tarifs_fournisseurs` (grille versionnée, **livrée vide**) et `usage_couts` (une ligne par appel IA ou rendu :
utilisateur, projet, version, catégorie ia/rendu, fournisseur, modèle, jetons, durée GPU, `cout_eur`, `tarif_ids`,
jetons Mimmoza débités, référence, clé d'idempotence). Écriture serveur seulement, insert-only (correction = ligne
`regularisation`), lecture propriétaire + admin. Vues `v_usage_couts_projet`, `v_usage_couts_mois`.

### D-3 — formules
AVANT : `billing_profiles.plan_code DEFAULT 'free'` ; attribution à la main sans trace.
APRÈS : `DEFAULT 'basic'` ; `admin_formules_journal` (insert-only, lecture admin) ; RPC
`admin_attribuer_formule(p_user_id, p_formule, p_motif)` (SECURITY DEFINER, `is_current_user_admin()`, formules
`basic|starter|pro|proplus`, motif obligatoire, refus si abonnement Stripe, journalisation). **Aucun compte existant
n'est rétrogradé.** Comptes concernés par une éventuelle rétrogradation : **13 profils `pro/active`, 0 avec abonnement
Stripe** (aucune adresse lue). Requête prête : `supabase/scripts/projet_d3_retrogradation_optionnelle.sql` (aperçu en
lecture seule, puis transaction journalisée, puis retour possible).

## 4. Ordre d'application et retours arrière
Prérequis de la feuille de route : T0.1 (`securite-p0`), **T0.5 préproduction**, T0.8 sauvegarde. Appliquer d'abord
en préproduction, puis en production après accord d'Albé.

| Ordre | Migration | Retour arrière (ordre inverse) |
|---|---|---|
| 1 | `20261201100000_projet_m1_racine.sql` | 6. `…100000_projet_m1_racine_rollback.sql` (refuse s'il existe des projets sans organisation) |
| 2 | `20261201100100_projet_m2_rattachement.sql` | 5. `…100100_…_rollback.sql` (garde `agent_missions.projet_id`, `agent_memoire_projet.projet_id`, `studio_temoins.projet_id`) |
| 3 | `20261201100200_projet_m3_versions.sql` | 4. `…100200_…_rollback.sql` (supprime versions et jalons : exporter avant ; bucket supprimé seulement s'il est vide) |
| 4 | `20261201100300_projet_m6_jobs.sql` | 3. `…100300_…_rollback.sql` |
| 5 | `20261201100400_projet_m7_usage_couts.sql` | 2. `…100400_…_rollback.sql` |
| 6 | `20261201100500_projet_d3_formules.sql` (indépendante, peut passer avec T0.1) | 1. `…100500_…_rollback.sql` (défaut remis à `free` ; les formules changées ne sont pas rétablies) |

Toutes les migrations sont rejouables (testé : deux applications successives).

## 5. Requêtes de vérification
- Après application (préproduction **et** production, lecture seule) : `supabase/tests/projet_core_verification.sql`
  → 31 contrôles, tous `ok = true` attendus (RLS, politiques, privilèges insert-only, triggers, vues security_invoker,
  défaut `basic`, RPC protégée, colonnes texte existantes inchangées).
- Comportement (préproduction seulement, transaction terminée par ROLLBACK) : `supabase/tests/projet_core.test.sql`.
- Advisors Supabase à relancer après application (critère d'acceptation T1.1).

## 6. Tests exécutés (résultats réels)
| Test | Où | Résultat |
|---|---|---|
| Migrations ×2 sur PostgreSQL 16 vierge + `projet_core_stub_supabase.sql` | conteneur de l'agent | OK, rejouables |
| `projet_core.test.sql` (RLS, insert-only, verrou, variantes, restauration, jalons, M2, M6, M7, D-3, stockage) | idem | **47/47** |
| Course réelle : deux sessions psql proposent sur le même parent | idem | la seconde refusée (40001, `projet_version_conflit`) |
| Retours arrière dans l'ordre inverse, puis réapplication + tests | idem | M1 refuse tant qu'un projet sans organisation existe (voulu) ; après suppression des projets synthétiques : schéma d'origine retrouvé (colonnes préexistantes conservées), réapplication 47/47 |
| `projet_core_verification.sql` | idem | 31/31 `ok` |
| Tests Deno (Node 22 + `deno-test-shim.mjs`) : `graphe.test.ts` (6) + `projet-core.test.ts` (13) | PC d'Albé (worktree) | **19/19** |
| tsc ciblé (strict, noUnused*, types Node, supabase-js du site pour `index.ts`) | PC d'Albé | 0 erreur |
| ESLint (config du site) sur les 7 fichiers TypeScript | PC d'Albé | 0 erreur, 0 avertissement |

Non exécuté : `deno test` (Deno absent du PC et du conteneur) ; tests SQL sur la vraie base (lecture seule imposée) ;
advisors (rien d'appliqué).

## 7. Edge `projet-core-v1`
- JWT obligatoire : `Authorization: Bearer …` puis `auth.getUser()` ; client créé avec la clé publique + le jeton de
  l'appelant ; **la clé service_role n'est jamais lue** (test statique). Un projet d'autrui répond 404.
- Routes : `POST /projets` · `GET /projets/:id` · `GET /projets/:id/versions` · `GET /projets/:id/versions/:n` ·
  `POST /projets/:id/versions` `{parentN, graphe, libelle?, origine?, modeleRef?, note?}` · `POST /projets/:id/variantes`
  `{depuisN, branche, graphe?, libelle?}` · `POST /projets/:id/restaurer` `{n, branche?, libelle?}` ·
  `POST /versions/:versionId/jalon` `{libelle, type?, note?}`.
- Validation : enveloppe ProjectGraph (format, `schemaVersion`, clés de premier niveau, `project`, `revision`, R6,
  R13) + identité (projet, numéro de lignée). **v1 acceptée ; v2 préparée** (clés additives `levels`, `units`, `rooms`,
  `planning`, `authorizations`, `decisions`), refusée tant que `PROJET_CORE_ACCEPTER_V2=1` n'est pas posé.
  La validation complète (schéma JSON + invariants du Studio) se branche par `validation.validateurComplet` quand le
  paquet esbuild de T1.2 sera importable ; d'ici là chaque version renvoie `invariants: "non_verifies"`.
- Empreinte = SHA-256 du JSON canonique, identique à `graphSha256` du Studio (vecteur de contrôle calculé avec
  `src/core/projectGraph/hash.ts`). `empreinte_contenu` (sans `revision`) prouve qu'une restauration est identique.
- Restauration : recopie le contenu, réécrit `revision` (lignée de la tête) et liste dans `removedIds` les entités
  disparues. Limite : les `rev` des entités ne sont pas renumérotées ; R11 complet sera vérifié par le validateur du
  Studio.
- Document > 1 Mo : déposé dans `projet-core/<user>/<projet>/graphes/` par le client de l'utilisateur, relu à la lecture.

## 8. Points ouverts
1. `agent_conception_versions` en vue de compatibilité : reporté (remplacer une table = la supprimer). À faire dans T1.10.
2. Reprise des données (20 conceptions, 8 études, jobs, conversations) : T1.10, sur accord D-6. Les colonnes sont prêtes.
3. Le fichier D-3 est nommé `*_projet_d3_*` (motif réservé à A) ; il touche un sujet de l'équipe I (`securite-p0`),
   sans fichier commun. À signaler à l'intégrateur.
4. `tarifs_fournisseurs` est vide : Albé doit fournir la grille (aucun prix inventé).
5. La v2 du ProjectGraph (`mpp-projectgraph`) : vérifier que `schemaVersion` vaudra « 2.0 » (ou 2) et que les clés
   ajoutées sont bien celles de la liste ci-dessus ; sinon ajuster `CLES_PAR_MAJEURE` dans `_shared/projet/graphe.ts`.
6. `supabase/config.toml` non modifié : `verify_jwt` reste au défaut (vrai) pour `projet-core-v1`.

## 9. Commandes PowerShell pour Albé
```powershell
# 1) Jonction node_modules (remplace le lien de la VM, déjà déplacé dans _to_delete)
cmd /c mklink /J C:\Users\maigr\Dev\mimmoza-front-v2-core\node_modules C:\Users\maigr\Dev\mimmoza-front-v2\node_modules

# 2) Tests de la fonction (Node + adaptateur Deno ; ou deno test si Deno est installé)
cd C:\Users\maigr\Dev\mimmoza-front-v2-core
git log --oneline main..mpp-core
node --import ./docs/securite/outils/deno-test-shim.mjs --test supabase/functions/_shared/projet/graphe.test.ts supabase/functions/projet-core-v1/tests/projet-core.test.ts
# deno test --no-lock --no-check -A supabase/functions/_shared/projet/graphe.test.ts supabase/functions/projet-core-v1/tests/projet-core.test.ts
npx eslint supabase/functions/_shared/projet supabase/functions/projet-core-v1

# 3) PRÉPRODUCTION seulement (branche Supabase créée par T0.5) : appliquer dans l'ordre, puis vérifier
#    (remplacer <URL_PREPROD> par la chaîne de connexion de la branche de préproduction ;
#     sans psql : coller chaque fichier dans l'éditeur SQL de la branche, dans le même ordre)
$m = "supabase\migrations"
foreach ($f in "20261201100000_projet_m1_racine","20261201100100_projet_m2_rattachement","20261201100200_projet_m3_versions","20261201100300_projet_m6_jobs","20261201100400_projet_m7_usage_couts","20261201100500_projet_d3_formules") { psql "<URL_PREPROD>" -v ON_ERROR_STOP=1 -f "$m\$f.sql" }
psql "<URL_PREPROD>" -v ON_ERROR_STOP=1 -f supabase\tests\projet_core.test.sql
psql "<URL_PREPROD>" -f supabase\tests\projet_core_verification.sql

# 4) PRODUCTION, après accord : mêmes migrations (ou supabase db push depuis ce worktree), puis
psql "<URL_PROD>" -f supabase\tests\projet_core_verification.sql
npx supabase functions deploy projet-core-v1 --project-ref fwvrqngbafqdaekbdfnm

# 5) D-3 : rétrograder les comptes de test ? (SEULEMENT si tu le décides) : ouvrir et compléter la liste des comptes gardés
code supabase\scripts\projet_d3_retrogradation_optionnelle.sql

# 6) Retirer le worktree une fois fusionné (la jonction d'abord)
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-core\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove --force C:\Users\maigr\Dev\mimmoza-front-v2-core
```
À nettoyer par Albé (suppression interdite aux agents) : `mimmoza-front-v2-core\_to_delete\t1-core\` (restes git,
listes de fichiers, sorties tsc/ESLint, config tsc temporaire, lien `node_modules` de la VM) ; éventuels fichiers
`tmp_obj_*` sous `mimmoza-front-v2\.git\objects\` (sans effet, `git gc` les retire).

## 10. Récapitulatif pour Codex (autonome)
Contexte : Mimmoza (site React/Vite + Supabase, projet `fwvrqngbafqdaekbdfnm`), programme « Mon petit promoteur »,
lot 1. Branche `mpp-core` (worktree `C:\Users\maigr\Dev\mimmoza-front-v2-core`, depuis `main`), non poussée, rien
d'appliqué en base ni déployé.
1. **Migrations écrites, non appliquées** (`supabase/migrations/20261201100000…100500`), rejouables, ajouts seulement,
   chacune avec son retour arrière dans `supabase/migrations_rollback/` :
   M1 `projects` + propriétaire (`user_id`, statut, commune, parcelles, lat/lon, maître d'ouvrage,
   `version_courante_id`) et RLS propriétaire ; M2 `projet_id` nullable + contrôle d'appartenance sur 11 tables
   (`projet_core_id` pour `studio_temoins`, `conversation_uuid` générée) ; M3 `projet_versions` insert-only (n global,
   `revision` de lignée = `revision.number` du ProjectGraph, branches = variantes, verrou optimiste 40001, document en
   jsonb ou dans le bucket privé `projet-core`, `modele_ref` pour la géométrie détaillée) et `projet_jalons` ;
   M6 colonnes communes `studio_jobs`/`agent_missions` (version, idempotence, coûts estimé/réel jetons et euros,
   durée, tentatives, bail, réservation), `job_evenements`, vue `v_jobs` (« termine » exige un résultat) ;
   M7 `usage_couts` (euros par appel IA et par rendu, serveur seulement, insert-only) et `tarifs_fournisseurs` (vide) ;
   D-3 défaut `basic`, RPC `admin_attribuer_formule` journalisée dans `admin_formules_journal`, script optionnel de
   rétrogradation (13 profils pro, 0 Stripe) non exécuté.
2. **Edge `supabase/functions/projet-core-v1`** (+ `_shared/projet/graphe.ts`, `depot.ts`) : JWT obligatoire, client
   utilisateur seulement (jamais service_role), routes créer/lire projet, lister/lire/créer version, variante,
   restaurer (nouvelle version), jalon ; validation de l'enveloppe ProjectGraph v1, v2 préparée derrière
   `PROJET_CORE_ACCEPTER_V2=1`, validation complète du Studio à brancher (`validateurComplet`) après T1.2.
3. **Tests** : SQL sur PostgreSQL local + bouchon (`supabase/tests/projet_core*.sql`) 47/47 et vérification 31/31 ;
   Deno via Node (`docs/securite/outils/deno-test-shim.mjs`) 19/19 ; tsc ciblé et ESLint 0 erreur.
4. **À faire ensuite** : appliquer en préproduction (T0.5) puis production sur accord ; advisors ; T1.6 (bail, refus
   de `termine` sans artefact, débit des rendus), T1.10 (reprise des données, vue de compatibilité
   `agent_conception_versions`), brancher le validateur v2 du Studio, remplir `tarifs_fournisseurs`.
