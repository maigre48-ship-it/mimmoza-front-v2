# INTEGRATION-6 — journal (03/12/2026)

Branche site `mpp-integration-6` partie de `mpp-integration-5` (c1f5803f) ; branche Studio `mpp-integration-6` partie de
`mpp-integration-5` (498db3d). Fusions faites dans la VM (clone `$HOME/work/front-integ6` ; copie Studio par
`git archive` dans `/tmp/i6/studio-integ6`, le disque de travail de la VM étant plein), puis branches renvoyées dans
`C:\Users\maigr\Dev\mimmoza-front-v2` (par `git fetch`) et `C:\Users\maigr\Dev\mimmozia-studio` (par `update-ref`).
Aucun worktree créé sur le disque Windows. Rien n'a été poussé, déployé, migré ; aucun secret ; aucun paquet installé.

## 1. Fusions (site)
| Commit | Branche | Conflits | Résolution |
|---|---|---|---|
| ed107357 | relecture-plans-2 (contient relecture-plans-1 1c75bdb4) | aucun | — |
| d72ee922 | brochure-2 (contient dossier-banque-1 b2e14248) | aucun ; `CopilotMessage.tsx` touché des deux côtés, fusion AUTOMATIQUE | relue : import `sourcesRelecturePlans` + `sources`/`conversationId` de `CartesPlan` (relecture) ET `DocumentsProjet` paresseux + `messagesProjet` / `estDerniereReponse` (dossier banque) sont présents ; tsc 0 erreur (§ 4) |
| b9168c97 | copies Studio → site | `_shared/importPlans/importPlans.mjs` (paquet généré) | recopié depuis le paquet Studio régénéré (§ 2) ; `EMPREINTES.json` : `commitStudio` = 04c7de1dc8593bfc0b85faf9c409f3a3220cf445 |
`copilot-chat/` n'est modifié par aucune branche (goldens non concernés).

## 2. Studio
`mpp-integration-6` = **04c7de1** : commit de fusion à TROIS parents (498db3d mpp-integration-5, 01a8f22 lecture-plans-4,
d398e3c relecture-plans-studio-1), fait par plomberie (index temporaire hors montage, `write-tree`, `commit-tree`,
`update-ref`).
- Fichiers modifiés DISJOINTS hors paquet : lecture-plans-4 = `lecturePlan/lecture.ts`, `lecturePlan/reconnaissance.ts`,
  test `lecturePlans4`, journal ; relecture-plans-studio-1 = `importPlans/{apercu,corrections,index,outilChat,types,versProjectGraph}.ts`,
  test `relecturePlans2`. Arbre = lecture-plans-4 + fichiers de relecture-plans-studio-1 (empreintes git vérifiées) + paquet.
- Seul conflit : `paquets/importPlans/importPlans.mjs`, RÉGÉNÉRÉ depuis les sources fusionnées (esbuild 0.21.5 Linux,
  options de `scripts/paquet-import-plans.mjs`). Contrôle de la méthode : les sources de lecture-plans-4 redonnent
  `9d2e8360…` (2 934 497 o) et celles de relecture-plans-studio-1 redonnent `98afb23d…` (2 942 445 o), À L'OCTET.
  Paquet fusionné : **2 947 746 octets, 455 modules, sha256 `6d01ec9a88fc85c3e5177c70de7d4623048fac36de0337f4522acf0430d58009`**.
  `LICENCES-TIERS.txt` régénéré : identique.
- Attention : le paquet contient des commentaires de chemin `../mimmozia-studio/node_modules/…` ; `--verifier` doit être
  lancé depuis un worktree VOISIN du Studio dont `node_modules` est une jonction vers `..\mimmozia-studio\node_modules`
  (comme les lots précédents), pas depuis `C:\Users\maigr\Dev\mimmozia-studio` lui-même.
- Copies Studio → site : `synchroniser-copies-site.mjs` : 1 écrit, puis `--verifier` : 0 écart (41 fichiers, 20 entrées).

## 3. Tests (VM Linux, Node 22.23.5 ; une commande coupée n'est JAMAIS comptée)
| Suite | Résultat |
|---|---|
| Serveur : 201 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 491 réussis, 16 échecs** = exactement les 16 d'environnement connus (PGlite : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; unpdf : extractionPdf ; imports Deno sans extension : interior-architect-v1/tests ×4, agent-action-envoyer-v1). **Aucun nouvel échec.** |
| dont goldens (SANS régénération) | registre-golden 17/17, urbanisme-golden 11/11, mission-carte-golden 11/11 |
| dont nouvelles branches | relecture 12/12, relire-plan 7/7, relire-plan-memoire 3/3, import-plans 3/3, import-plans-moteur 4/4, import-plans-corrections 3/3, projet-core 13/13 |
| Front : 205 fichiers (esbuild Linux par `ESBUILD_MODULE`) | **1 489 réussis, 0 échec**, 7 tests marqués `skip` dans le code (préexistants, non comptés). Fichiers 0–54 en 2 lots (309 + 134), 55–204 un par un ; 4 fichiers lents (conceptionLogique 12, chiffrageBilanChat 3, rapportExport 10, responseExport 9) relancés seuls avec un délai de 172 s : verts |
| dont nouvelles branches | relecturePlan 6/6, relecturePlan2 7/7, RelecturePlan 2/2, RelecturePlan2 3/3, dossierBanque 8/8, brochure 10/10, copiesStudio 3/3 (nouveau paquet) |
| Studio (vitest 2.1.9, tests empaquetés hors dépôt) | relecturePlans2 8/8, lecturePlans4 7/7, importPlansLecteur + Reconnaissance 15/15, importPlansAllerRetour 8/8 (lot de 38) ; lecturePlans2 + 3 21/21 ; lecturePlanD7a 29/29 ; moteurAnalysePlan 8/8 (paquet fusionné, `MOTEUR_RACINE` = copie) |
| tsc `copilot-chat/index.ts` (`__outils__/tsc/tsconfig.index.json`) | **0 erreur** |
| tsc front (`tsconfig.app.json`, fichiers : CopilotMessage, DocumentsProjet, CartePlanReconnu, RelecturePlan, relecturePlanClient, exporterDossierProjet, brochurePdf, brochureWord + imports) | **0 erreur** |
| tsc Studio (`tsconfig.app.json` : importPlans, lecturePlan, tests LP-2/3/4, relecturePlans2, Lecteur, Reconnaissance) | **0 erreur** |
| ESLint | NON exécuté (coupé dans la VM) : à lancer sous Windows (plan n° 6, 0.3) |

## 4. Tailles de déploiement
| Fonction | Mesure |
|---|---|
| copilot-chat (copie compacte, `preparer-deploiement.mjs` puis `taille-fonction.mjs --max 4000000`, code 0) | 208 fichiers, **3 744 900 o (3,745 Mo)** ; source 5 148 675 o. Avertissement « hors racine (ignoré) » : texte d'un message dans `agent/cloture-tour.ts` lu comme un chemin par l'outil de mesure ; `copilot-chat` inchangé par l'intégration |
| import-plans-v1 | 11 fichiers, **3 159 900 o (3,160 Mo)** |
| relire-plan-v1 | 8 fichiers, **129 025 o (0,129 Mo)** |

## 5. Mesure de lecture de plans (code Studio intégré, outil `reel4` repointé ; chiffres seulement)
F2 (A0-4, R+2 au 1/200) : pièces fermables justes par les murs seuls **45 / 53** (inchangé depuis LECTURE-PLANS-4) ;
appel par défaut aire ± 10 % 74 / 85 ; ouvertures 133 (14 baies, 26 portes, 93 fenêtres) ; textes masqués 0 ; échelle
1/200 mesurée (4 cotes) ; contour extérieur 4 536 m². F1 (plan de masse) et F3 (A0-5) : toutes les mesures identiques
à celles de LECTURE-PLANS-4 (hors temps). La relecture (Studio) ne touche pas la lecture : attendu.

## 6. État constaté (lecture seule)
- `main` du site (6955a0ec, 03/12 11:48) contient DÉJÀ `mpp-integration-5` + VIS-94 (e6a65879, 3 fichiers
  `studio3d/FilmVisitePanel*`, `parcours.store.ts`). Essai de fusion de `main` dans `mpp-integration-6` (branche
  temporaire de la VM, supprimée) : **aucun conflit**.
- `main` du Studio (f9a0b40) est un ancêtre de `mpp-integration-6` : fusion en avance rapide possible.
- Le service moteur (worktree `mimmozia-studio-moteur`, branche `service-moteur`) charge son propre paquet : les règles
  LP4 ne s'appliquent aux planches lourdes qu'après mise à jour de ce paquet (plan n° 6, étape 7).

## 7. Reste
- Couvertures par défaut du dossier banque : choix d'Albé en attente — **à intégrer** (hors périmètre de ce lot).
- Branchement des livrables `dossier_banque` / `brochure` dans la grille du chat (DOSSIER-BANQUE-1 § 7, `copilot-chat`).
- Essais réels : relecture (`scripts/essai-relecture-plans.mjs`), rendu pdf.js dans un vrai navigateur, dossier banque
  et brochure avec de vrais rendus.
- Corrections sur planche lourde : refusées (422) ; course de deux appareils sur la même page (double débit rare).
- Étapes encore ouvertes du plan n° 5 : voir plan n° 6, étapes 8 à 11.
- VM : `$HOME/work/front-integ6` (clone) et `/tmp/i6` (copie Studio, outils, journaux de tests) hors dépôt.

## Récapitulatif pour Codex
```text
CONTEXTE — Mimmoza (site React/Vite + Edge Supabase Deno, dépôt mimmoza-front-v2) et MimmozIA Studio (dépôt
mimmozia-studio ; module src/core/importPlans empaqueté en paquets/importPlans/importPlans.mjs, copié dans le site
supabase/functions/_shared/importPlans/ par scripts/synchroniser-copies-site.mjs, empreintes docs/copies-studio/EMPREINTES.json).
INTÉGRATION 6 (03/12/2026), rien de poussé ni déployé.
SITE mpp-integration-6 = mpp-integration-5 (c1f5803f) + relecture-plans-2 (834b7212, contient relecture-plans-1) [ed107357]
+ brochure-2 (718a37b9, contient dossier-banque-1) [d72ee922] + copies Studio resynchronisées [b9168c97].
Aucun conflit ; CopilotMessage.tsx fusionné automatiquement (relecture + DocumentsProjet), tsc 0.
STUDIO mpp-integration-6 = 04c7de1, fusion à 3 parents (498db3d, lecture-plans-4 01a8f22, relecture-plans-studio-1 d398e3c) ;
sources disjointes ; paquet importPlans régénéré (esbuild 0.21.5) : 2 947 746 o, sha256 6d01ec9a… ; méthode vérifiée à l'octet.
TESTS — serveur 201 fichiers : 1 491 OK, 16 échecs d'environnement connus (aucun nouveau) ; goldens 17/17, 11/11, 11/11 sans
régénération ; front 205 fichiers : 1 489 OK, 0 échec ; Studio : relecturePlans2 8, lecturePlans4 7, LP2+3 21, D7a 29,
Lecteur+Reconnaissance 15, AllerRetour 8, moteurAnalysePlan 8 ; tsc copilot-chat 0, front ciblé 0, Studio ciblé 0.
TAILLES — copilot-chat 3,745 Mo (< 4 Mo) ; import-plans-v1 3,160 Mo ; relire-plan-v1 0,129 Mo. MESURE F2 : 45/53 (inchangé).
À FAIRE (plan PLAN-MISE-EN-PRODUCTION-6.md) — tests Windows + ESLint ; push ; migration 20261203100000_plan_relectures.sql
(éditeur SQL) ; déployer relire-plan-v1 puis import-plans-v1 ; décider PROJET_CORE_ACCEPTER_V2=1 ; fusionner dans main
(site puis Studio) ; essai réel relecture ; essais manuels ; couvertures par défaut du dossier banque (choix d'Albé) à intégrer.
```
