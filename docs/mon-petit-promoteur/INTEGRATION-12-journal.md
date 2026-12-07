# INTEGRATION-12 — journal (07/12/2026)

Intègre dans une branche **`mpp-integration-12`** de chaque dépôt ce qui attendait depuis la mise en production n° 11 :
- **Site** `mpp-integration-12` = `main` (**ca222b45**, MEP-11) + `faisabilite-variantes-1` (**b9d6cb70**, outil
  `comparer_trois_programmes` derrière `COPILOT_VARIANTES_PROGRAMME`, ÉTEINT), puis copies Studio → site
  resynchronisées sur le Studio `mpp-integration-12` (nouveau paquet `importPlans.mjs`).
- **Studio** `mpp-integration-12` = `lecture-plans-6` (**9844cac**), branche créée par `git update-ref` (aucun checkout
  sur le montage) ; avance rapide possible depuis `main` (0c07d7f, ancêtre de 9844cac : contrôlé par
  `git merge-base --is-ancestor`).

Rien n'a été poussé, déployé, migré ; aucun secret posé ; aucun appel réel ; aucune dépense. `main` et toutes les branches
existantes des deux dépôts sont inchangés. Aucun test existant modifié ; goldens **non régénérés**. Journaux lus en
entier : `FAISABILITE-VARIANTES-1-journal.md` (site, branche `faisabilite-variantes-1`) et `LECTURE-PLANS-6-journal.md`
(Studio, branche `lecture-plans-6`) ; repris : `INTEGRATION-11-journal.md` et `PLAN-MISE-EN-PRODUCTION-11.md`.

## 1. Site — commits de `mpp-integration-12` (au-dessus de ca222b45)

| Commit | Contenu |
|---|---|
| 59313676 | fusion `faisabilite-variantes-1` (b9d6cb70) — **aucun conflit** (6 fichiers, + 1 127 lignes) |
| e52079c2 | copies Studio → site sur le Studio 9844cac : `supabase/functions/_shared/importPlans/importPlans.mjs` et `docs/copies-studio/EMPREINTES.json` |
| (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-12.md` |

Constat avant fusion : l'arbre de `main` (ca222b45) est **identique** à celui de b521f83f (`git diff --stat b521f83f
ca222b45` vide), base de `faisabilite-variantes-1` : la fusion n'apporte que les 6 fichiers de FAISABILITE-VARIANTES-1
(`agent/variantes-programme.ts`, câblage `index.ts` + 17 lignes, `_shared/registre/meta-copilot.ts` + 5 lignes
(`META_INTERRUPTEURS`, hors registre éteint), deux tests, journal). Aucune résolution de conflit, donc aucun test de
résolution à écrire.

## 2. Studio — `mpp-integration-12`

`git update-ref refs/heads/mpp-integration-12 9844cac 0000…` dans `C:\Users\maigr\Dev\mimmozia-studio` : branche créée
sur `lecture-plans-6` sans rien extraire. Au-dessus de `main` (0c07d7f) : 82b0db1 (règles R6 / R7 dans
`src/core/importPlans/analyser.ts`, test `tests/importPlans/lecturePlans6.test.ts`, paquet `paquets/importPlans/importPlans.mjs`
régénéré) et 9844cac (journal). Rien d'autre (`git diff --stat 0c07d7f 9844cac` : 4 fichiers).

## 3. Copies Studio → site

Extraction de travail `/tmp/integ12-studio` (`git archive 9844cac` des sources listées par le script + le script
lui-même ; `git init` avec les objets du dépôt Studio en `alternates`, HEAD = 9844cac pour `commitStudio`).
- Constat `--verifier` AVANT : **2 écarts**, tous deux sur `supabase/functions/_shared/importPlans/importPlans.mjs`
  (« ÉCART » + « MANIFESTE PÉRIMÉ ») ; les 40 autres fichiers suivis sont identiques.
- `node scripts/synchroniser-copies-site.mjs <clone du site>` : **1 fichier écrit** (le paquet) + `EMPREINTES.json`
  (`commitStudio` 0c07d7f… → 9844cac… ; paquet sha256 `ea079d42…` / 2 950 995 o → **`10e8e708b14b4ef5cd8c9de738491ccf362ca952dc6f9202be7c52b33f3eeccd`
  / 2 957 404 o**). `LICENCES-TIERS.txt` inchangé.
- `--verifier` APRÈS : **0 écart** (41 fichiers suivis, 20 entrées). `src/lib/copiesStudio/copiesStudio.test.ts` 3/3.

Rappel (LECTURE-PLANS-6 § 5) : le paquet versionné de `main` / `mpp-integration-11` était déjà PÉRIMÉ (CHAINE-2 avait
modifié `src/plugins/archviz/RoomPlugin.ts`, inclus dans le paquet, sans le régénérer). Le nouveau paquet contient à la
fois cette modification (`JEU_PLAFOND_M`) et les règles R6 / R7. La régénération elle-même n'a PAS été refaite ici
(`paquet-import-plans.mjs --verifier` du Studio non lancé dans la VM : plan n° 12, étape 0.3).

Le paquet est lu par : l'Edge **`import-plans-v1`** (`index.ts`, `handler.ts`, `suitePlanReconnu.ts`), le **site**
(`src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts` : lecture des plans dans le navigateur, déployée par Vercel)
et, en test seulement, `copilot-chat/agent/outil-analyser-plan.test.ts` (`copilot-chat` ne l'embarque pas : contrôlé par
le parcours d'imports). Le contrat `mimmoza.plan-reconnu/1` n'a pas changé (aucune ligne du diff du paquet ne touche
`PLAN_RECONNU_VERSION`) : l'ordre « fonction puis site » est sans risque de version.

## 4. Fonctions Edge touchées et tailles

Graphe d'imports de chaque fonction (`scripts/taille-fonction.mjs <f> --source --json`) croisé avec
`git diff --name-only ca222b45 HEAD` : **deux fonctions** seulement.

| Fonction | Fichiers changés dans son graphe | Taille téléversée |
|---|---|---|
| `copilot-chat` | `index.ts`, `agent/variantes-programme.ts`, `_shared/registre/meta-copilot.ts` | copie compacte **3 851 944 o (216 fichiers)** < 4 000 000 (`preparer-deploiement.mjs` puis `taille-fonction --max 4000000`, code 0) ; sources 5 295 299 o. Plan n° 11 : 3 815 355 o (215) |
| `import-plans-v1` | `_shared/importPlans/importPlans.mjs` | **3 195 871 o (14 fichiers)** < 4 000 000 ; avant : 3 189 462 o (calcul : seul le paquet change, + 6 409 o) |

Aucune migration nouvelle. Aucune autre fonction ne contient un fichier changé.

## 5. Tests (VM Linux, Node 22 ; une commande coupée n'est jamais comptée)

| Suite | Résultat |
|---|---|
| Serveur : **227 fichiers** `supabase/functions/**/*.test.ts`, un processus par fichier (2 en parallèle), `MAJ_GOLDEN` retiré | **1 646 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; agent-action-envoyer-v1 ; interior-architect-v1/tests ×4 : banc-non-regression, copilot-resume, handler, logique). Aucun fichier coupé (aucun code 124) |
| Goldens SANS régénération | registre-golden **17/17**, registre-integration **4/4**, urbanisme-golden **11/11**, mission-carte-golden **11/11**, `_shared/registre/registre` **9/9** ; `git status` propre (aucun `__golden__` ni `registre.json` modifié) |
| Ciblés | `securite-p0-bilan` **7/7** ; `_shared/urbanisme/rejeu` **4/4** ; faisabilite-variantes-1 **12/12** ; faisabilite-variantes-allume **10/10** ; taille-deploiement 5/5 ; outil-analyser-plan 6/6 (paquet nouveau) |
| `import-plans-v1` avec le NOUVEAU paquet | import-plans **3/3**, import-plans-corrections **3/3**, import-plans-moteur **4/4**, lecture-navigateur **7/7**, integration7-corrections-navigateur **2/2** |
| Front : **235 fichiers** (`src/**/*.test.ts` hors vitest + middleware), lots de 6, les 4 lourds seuls | **1 660 réussis, 0 échec**, 7 `skip` préexistants. `rapportExport` : 1re passe coupée à 165 s (montage Windows très lent à ce moment : `require('jszip')` > 30 s), NON comptée ; relancé seul : **10/10** (135 s). conceptionLogique, chiffrageBilanChat, responseExport verts seuls ; copiesStudio 3/3 |
| tsc `copilot-chat` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front ciblé (config temporaire étendant `tsconfig.app.json`, types `vite/client` + `node`, non commitée) : `plans-navigateur/lecturePlan.worker.ts`, `lecturePlanCoeur.ts`, `lecturePlanPiece.ts` et leurs imports | **0 erreur** |
| Copies Studio → site (`--verifier`, Studio 9844cac) | **0 écart** (41 fichiers) |
| Non exécutés | ESLint ; `tsc -b` complet du site ; `npm test` sous Windows ; Studio : `paquet-import-plans.mjs --verifier`, vitest (le lot LECTURE-PLANS-6 a lancé ses suites, journal § 5), `build:server` ; essais navigateur ; banc `evals/copilot` (consomme des jetons) → plan n° 12, étape 0 |

## 6. Restes et décisions (reprises dans le plan n° 12)

- **`COPILOT_VARIANTES_PROGRAMME`** : reste ÉTEINT ; l'allumer est une décision d'Albé après essai (plan n° 12, étape 9).
- FAISABILITE-VARIANTES-1 § 8 : facturation (gratuit dans le chat ou M06 + M13 via la mission à la carte) ; conventions
  60 / 80 / 100 %, mix de typologies, 25 m² par place ; cas du banc `evals/copilot` ; garde `variantesRedigees` ;
  paramètre « programme imposé » de `generer-variantes` (Studio).
- LECTURE-PLANS-6 § 7 : 2 pièces restantes sur F2 (12,8 m², 1,7 m²) ; vide de 944 m² à confirmer par Albé ; R1 / R3 non
  mesurées sur DXF de tiers ; `--verifier` du paquet sous Windows (étape 0.3).
- Restes du plan n° 11 non changés : D5-bis (vis42), D1 / D3 (migration c2), D2, D4, D6, D7, D8, D9, vis35 l. 206,
  transport du plan de visite.

Ménage : clone `$HOME/work/front-integ12`, extraction `/tmp/integ12-studio` et notes `/tmp/integ12` supprimés à la fin,
après contrôle des deux branches dans les dépôts Windows.

## Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza. INTÉGRATION 12 (07/12/2026) : rien de poussé, déployé, migré ni posé.
Production : site main = ca222b45 (MEP-11), Studio main = 0c07d7f.
SITE mpp-integration-12 = main ca222b45 + faisabilite-variantes-1 b9d6cb70 [fusion 59313676, aucun conflit]
  + copies Studio→site [e52079c2] : _shared/importPlans/importPlans.mjs (paquet LECTURE-PLANS-6, sha256 10e8e708…,
  2 957 404 o, inclut RoomPlugin.ts de CHAINE-2 dont le paquet de main était périmé) + EMPREINTES.json
  (commitStudio 9844cac) ; --verifier 0 écart (41 fichiers).
  Outil comparer_trois_programmes derrière COPILOT_VARIANTES_PROGRAMME=actif — ÉTEINT (TOOLS, goldens, registre inchangés).
STUDIO mpp-integration-12 = lecture-plans-6 9844cac (update-ref ; avance rapide depuis main 0c07d7f).
FONCTIONS — copilot-chat (index.ts, variantes-programme.ts, meta-copilot.ts) : copie compacte 3 851 944 o (216) ;
  import-plans-v1 (paquet) : 3 195 871 o (14). Le site (lecturePlan.worker.ts) lit aussi le paquet → Vercel.
TESTS — serveur 227 fichiers 1 646 OK + 16 échecs d'environnement connus ; goldens verts SANS régénération
  (17/4/11/11/9) ; securite-p0-bilan 7/7 ; rejeu 4/4 ; import-plans-v1 19/19 (nouveau paquet) ; front 235 fichiers
  1 660 OK 0 échec ; tsc copilot-chat 0 ; tsc front ciblé 0.
À FAIRE — docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-12.md (après le n° 11) ; jamais db push ;
  COPILOT_VARIANTES_PROGRAMME : À DÉCIDER par Albé après essai.
```
