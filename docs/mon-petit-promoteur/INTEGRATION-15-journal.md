# INTÉGRATION 15 — journal (08/12/2026)

> **Mise à jour 15b (08/12)** : LECTURE-PLANS-7 et TSC-CHAINE3-1 ajoutées. Têtes : site `mpp-integration-15` = commit
> « Intégration 15b : … » (parent 19b72649), Studio `mpp-integration-15` = **2ba262a**. Voir § 7 à 12 ; § 1 à 6 = état
> de la première intégration (b3ccb777 / 3abe92a), toujours valable.

Site `mpp-integration-15` = `mpp-integration-14` **43563849** (mise en production 14 en cours chez Albé, rien poussé) +
`facade-pmr-4` **f27dd9bc** (contient facade-pmr-2 6a57e29d et facade-pmr-3 763b5475) + `allegement-chat-1` **1adf5504**.
Studio `mpp-integration-15` = `mpp-integration-14` **060c254** + `facade-pmr-4` **f93e15d** (chaîne d19bbc9 → facade-pmr-1
0080b6d → -2 66db9c7 → -3 bafebb3 → -4 f93e15d).
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré ; aucun test existant modifié par cette
intégration. Travail dans des clones de la VM (`/tmp/i15-site`, `/tmp/i15-studio` en sparse-checkout sans `docs/vis`,
`textures`, `output` ni les images / journaux / scripts Python de `docs/coordination`), supprimés à la fin ; branches
renvoyées par `git fetch`. Les copies de travail Windows (site, et Studio sur 89f96db `mpp-projectgraph`) n'ont pas été touchées.

## 1. Commits
| Dépôt | Commit | Contenu |
|---|---|---|
| site | 62288383 | fusion `facade-pmr-4` (f27dd9bc) — **sans conflit** (10 fichiers : 3 journaux, `MimmozIAPage.tsx`, `CarteHabillageProjet.tsx`, `styleFacadeStudio.ts` + test, `usageMaisonStudio.ts` + test, `usageMaisonDessinMaison.test.ts`) |
| site | 13dfab58 | fusion `allegement-chat-1` (1adf5504) — **sans conflit** (`scripts/preparer-deploiement.mjs`, `copilot-chat/allegement-deploiement.test.ts`, journal) |
| site | (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-15.md` |
| Studio | **3abe92a** | fusion `facade-pmr-4` (f93e15d) dans 060c254 — **sans conflit** (23 fichiers ; les deux côtés depuis d19bbc9 ne se recouvrent pas : main e0f81a3 n'apporte rien que la chaîne touche) |

Les deux branches de départ du site partent toutes deux de 43563849 et touchent des fichiers disjoints. Le Studio
`mpp-integration-15` descend de 060c254 : la mise en production du Studio reste une **avance rapide** 060c254 → 3abe92a.

## 2. Conflits et résolutions
**Aucun** conflit git (site ni Studio) ; aucune résolution à la main ; aucun conflit fonctionnel trouvé par les tests.
Rappel des tests existants modifiés DANS les branches intégrées (avant cette intégration, avec l'accord d'Albé, consignés
dans leurs journaux) : Studio `tests/worker/vis72BranchementsWorker.test.ts` l. 81 (FACADE-PMR-2) et titre l. 80
(FACADE-PMR-3) ; commentaire d'en-tête de `tests/facadePmr2Pmr.test.ts` (FACADE-PMR-4). Rien d'autre.

## 3. Tests (VM Linux, Node 22.23.5 ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)
esbuild : le `node_modules` du site ne porte que le binaire Windows → `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js`
(esbuild Linux 0.28.2 hors dépôt, même version que le dépôt) ; le Studio a son propre esbuild Linux. `node_modules` reliés
par un lien symbolique non suivi (exclu par `.git/info/exclude`).

| Suite | Résultat (site 13dfab58, Studio 3abe92a) |
|---|---|
| Serveur : 246 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 761 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; extractionPdf/unpdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). 1 761 = 1 757 (n° 14) + 4 (`allegement-deploiement`) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Tests de la n° 14 | integration14-marchand **5/5**, integration14-marchand-eteint **2/2**, integration14-budget-travaux **5/5** ; securite-p0-bilan, rejeu, chat-fiabilite-2, marche1-chat, packs : verts (dans la suite) |
| `allegement-deploiement.test.ts` · `taille-deploiement.test.ts` | **4/4** · **5/5** |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06** ; « 0 régression(s), 0 amélioration(s) » ; `fiabilite.test.ts` **5/5** |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (aucune sortie, code 0) |
| Copie compacte `copilot-chat` (`preparer-deploiement.mjs`, Node 22.23.5, TypeScript 5.9.3) | **212 fichiers, 3 177 812 o** (sources 228 fichiers) ; types effacés 223, gardés 3 (`index.ts`, `agent/mission.ts`, `agent/budget-trace.ts`), resserrés 225, **0 repli**, 16 sources non envoyées ; `taille-fonction --max 4000000` code 0 ; `--verifier` « **0 écart** » ; **marge 822 188 o** |
| Ancienne copie (script de 43563849, pour le retour arrière) | 228 fichiers, **3 967 831 o** (identique au plan n° 14) |
| Front, fichiers touchés et ceux qui les importent (9 fichiers, `node --import ./scripts/crochets-tests.mjs --test`) | **65/65** : styleFacadeStudio **6**, usageMaisonStudio **6**, usageMaisonDessinMaison **4**, vis57HabillageProjet 9, accueil 4, missionPreparation3D 21, vis45ChatUnique 6, integration10FusionPanneau 4, vis30InterieurParcours 5 |
| Studio `npm run build:server` puis `tests/worker` (48 fichiers, par lots) | **401 / 406** ; les 5 échecs connus : briefFormes l. 104, interieursImage l. 128, privatifs l. 126, vis35PoseDessin l. 206, vis39TemoinFormeLibre l. 33 ; facadePmr2StyleInconnu **4/4**, vis72BranchementsWorker 6/6 |
| Studio vitest FACADE-PMR | facadePmr1Pmr **6/6**, facadePmr2Pmr **3/3**, facadePmr3Pmr **6/6**, facadePmr3Usage **8/8**, facadePmr1StyleBrief **8/8** |
| Studio vitest FILM-VISITE-2 (n° 14) | filmVisite2PassageAuNu 3, filmVisite2FenetresAjoutees 5, vis42CoquePassages 10 : **18/18** |
| Studio Python `test_vis42_passages`, `test_film_visite2_pieces_nues` | **19/19** |
| pd1 maison basque / maison hexagonale | **inchangées** : `pd1-d5ddd50aa27c` / `pd1-390c47039187` (assertions de facadePmr3Pmr n° 6 et facadePmr3Usage, avec et sans usage, vertes) |
| Copies Studio → site (`synchroniser-copies-site.mjs /tmp/i15-site --verifier`, depuis le Studio 3abe92a) | **41 fichiers suivis (20 entrées), 0 écart** |
| Non exécutés | `npm test` et `tsc -b` du site sous Windows, `tsc -b` et `--verifier` du paquet Studio, ESLint, Deno réel, déploiement, navigateur |

À savoir : une passe de 5 fichiers vitest du Studio lancée d'un bloc a rendu « The service was stopped » (service esbuild
arrêté, VM chargée, charge ≈ 6) sans exécuter un seul cas ; relancés par 2, tous verts. Non compté comme résultat.
`taille-fonction.mjs` affiche un avertissement « hors racine (ignoré) » sur une chaîne de `agent/cloture-tour.ts` : présent
aussi avec l'ancienne copie (43563849), sans effet (code 0).

## 4. Fonctions à redéployer (graphe des imports relatifs depuis chaque `supabase/functions/*/index.ts`)
Fichiers de code changés entre 43563849 et 13dfab58 : `scripts/preparer-deploiement.mjs` (outil de préparation),
`src/spaces/copilot/MimmozIAPage.tsx`, `src/spaces/copilot/studio3d/CarteHabillageProjet.tsx`, `styleFacadeStudio.ts`,
`usageMaisonStudio.ts` (+ tests). **Aucune fonction n'atteint l'un de ces fichiers** (graphe calculé dans la VM ; contrôle :
le même calcul retrouve bien `copilot-chat` → `studio3d/volumeParcelle.ts`) ; aucune source sous `supabase/functions/`
ne change (seul un test nouveau).
→ **Seule `copilot-chat` est à redéployer**, et uniquement pour remplacer la copie compacte (même code, copie produite par
le nouveau script). Aucune autre fonction.
**Migrations : aucune.** `git diff 43563849 13dfab58 -- supabase/migrations supabase/migrations_a_decider supabase/config.toml` est vide ;
le Studio n'a pas de base.

## 5. Points d'attention
1. **La copie allégée n'a JAMAIS tourné dans Deno réel** (ni localement, ni en production). Garanties : contrôle jeton à
   jeton + arbres JS identiques (0 repli), suites et banc verts sur les sources ; ALLÈGEMENT-CHAT-1 § 4 a aussi relancé
   goldens et banc sur la copie posée à la place des sources (identiques). Essai du chat aussitôt après le déploiement et
   retour arrière prêt d'avance (plan n° 15, étapes 0.5 et 4).
2. **Node ≥ 22.18 requis** sur le poste qui génère la copie (`module.stripTypeScriptTypes`), sinon le script s'arrête
   (code 2) et rien n'est déployé. Taille exacte possible à quelques octets près selon la version de Node.
3. La mise en production n° 15 suppose la n° 14 **entièrement faite** (site main = fusion de mpp-integration-14, Studio
   main = 060c254). Ses migrations « à décider » sont indépendantes de la n° 15.
4. Studio : pd1 inchangée → aucun dossier de plans à refaire pour la version ; mais les dossiers de plans DÉJÀ générés ne
   portent pas les nouvelles règles (L-4 maison, MI-4) : régénérer le dossier pour les voir sur la planche A-PMR.
5. Maison hexagonale : L-4 dit « pas de place » (porte sur face oblique, 0,77 m libres pour 2,20 m) — c'est le
   comportement voulu (FACADE-PMR-3 § 10.4), pas une régression.

## 6. Récapitulatif pour Codex
```
INTÉGRATION 15 (Mimmoza, 08/12/2026). Rien poussé, déployé ni migré ; aucun paquet ; aucun golden régénéré ; aucun test
existant modifié par l'intégration.
SITE mimmoza-front-v2, branche mpp-integration-15 = mpp-integration-14 43563849 + facade-pmr-4 f27dd9bc (contient
facade-pmr-2 6a57e29d et -3 763b5475 : styleFacadeBrief et usageMaison envoyés au Studio ; choix « Usage de la maison »
masqué si le dessin n'est pas une maison) + allegement-chat-1 1adf5504 (scripts/preparer-deploiement.mjs : types effacés
par module.stripTypeScriptTypes de Node, espaces resserrés, contrôle par arbres JS ; Node 22.18+ requis).
Commits : 62288383 (fusion facade-pmr-4), 13dfab58 (fusion allegement-chat-1), puis journal + plan. Aucun conflit.
STUDIO mimmozia-studio, branche mpp-integration-15 = 3abe92a = fusion de facade-pmr-4 f93e15d dans 060c254 (aucun
conflit ; avance rapide possible depuis main 060c254) : D6 style de façade du brief dans la 3D, D2 habillage gardé si
style inconnu, valeurs PMR sourcées Légifrance, MI-4 sur les maisons, L-4 porte d'entrée de la maison, usageMaison hors pd1.
TESTS (VM, Node 22.23.5) : serveur 246 fichiers 1761 OK + 16 échecs d'environnement connus ; goldens 17/11/11/4/10 sans
régénération ; integration14 5/2/5 ; allegement-deploiement 4/4 ; taille-deploiement 5/5 ; banc 67 cas 63 verts, seul
rouge FIA-A06, 0 régression ; fiabilite.test 5/5 ; tsc copilot-chat 0 ; copie compacte 212 fichiers 3 177 812 o
(--verifier 0 écart, marge 822 188 o ; ancienne copie 3 967 831 o) ; front 9 fichiers 65/65 (styleFacadeStudio 6,
usageMaisonStudio 6, usageMaisonDessinMaison 4) ; Studio tests/worker 401/406 (5 connus : briefFormes, interieursImage,
privatifs, vis35PoseDessin l.206, vis39TemoinFormeLibre), facadePmr1Pmr 6, 2Pmr 3, 3Pmr 6, 3Usage 8, 1StyleBrief 8,
2StyleInconnu 4, film-visite-2 18/18, Python 19/19 ; pd1 basque pd1-d5ddd50aa27c et hexagonale pd1-390c47039187
inchangées ; copies Studio→site 41 suivis, 0 écart.
FONCTIONS : seule copilot-chat (nouvelle copie compacte, code inchangé) ; aucune fonction n'importe les fichiers du site
modifiés. MIGRATIONS : aucune.
ATTENTION : la copie allégée n'a jamais tourné dans Deno réel → essai du chat juste après le déploiement ; retour arrière =
redéployer la copie de l'ancien script depuis un worktree sur mpp-integration-14 (3 967 831 o).
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-15.md ; journal : INTEGRATION-15-journal.md.
```

## 7. Mise à jour 15b — LECTURE-PLANS-7 et TSC-CHAINE3-1 (08/12/2026)

Travail dans des clones de la VM (`/tmp/i15b-site` en sparse-checkout sans `public/textures` ni images / zip / xlsx ;
`/tmp/i15b-studio` sans `docs/vis`, `textures`, `output` ni images), supprimés à la fin ; branches renvoyées par
`git fetch`. Copies de travail Windows (site, Studio 89f96db) NON touchées. Rien poussé, déployé ni migré ; aucun paquet
installé ; aucun golden régénéré ; aucun test existant modifié par l'intégration.

| Dépôt | Avant | Après | Comment |
|---|---|---|---|
| site | b3ccb777 | 19b72649 puis **ce commit** (journal + plan) | **avance rapide** : 19b72649 (`lecture-plans-7`) est enfant direct de b3ccb777 (vérifié `merge-base --is-ancestor`) ; il ne change que `supabase/functions/_shared/importPlans/importPlans.mjs` et `docs/copies-studio/EMPREINTES.json` |
| Studio | 3abe92a | 5d69430 | **avance rapide** : `lecture-plans-7` (07da510 code + paquet + test, 5d69430 journal) est enfant direct de 3abe92a (vérifié) |
| Studio | 5d69430 | **2ba262a** | **fusion** `--no-ff` de `tsc-chaine3-1` (**69a48a8**, enfant de 060c254, ne descend PAS de 3abe92a) — **sans conflit** (2 fichiers : `tests/chaine3PiecesDessin.test.ts` l. 33 `as string`, `docs/mon-petit-promoteur/TSC-CHAINE3-1-journal.md`) |

Le Studio `mpp-integration-15` (2ba262a) descend toujours de 060c254 : la mise en production du Studio reste une avance
rapide 060c254 → 2ba262a.

**Paquet périmé corrigé.** Le paquet `importPlans.mjs` versionné à 3abe92a (et sa copie du site à b3ccb777) était encore
celui de LECTURE-PLANS-6 (sha256 `10e8e708…`, 2 957 404 o) : FACADE-PMR-1 à 4 avaient modifié des tables PMR incluses dans
le paquet (UV-7 / UV-7b, L-4, UV-14, MI-4, `SOURCES_PMR`) sans le régénérer. Le paquet de LECTURE-PLANS-7 (2 970 778 o,
455 modules, sha256 `bfc08c8ace0bd1421805d208370d80580672b6ff9a1c74e433486a2e24b7ead0`) contient les deux. Les règles
PMR partent donc AUSSI en production par `import-plans-v1` et par le Worker de lecture du navigateur.

## 8. Tests 15b (VM Linux, Node 22.23.5 ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)

| Suite | Résultat (site tête 15b, Studio 2ba262a) |
|---|---|
| Studio `lecturePlans7` | **10/10** |
| Studio `lecturePlans4` + `5` + `6` | **7 + 9 + 5 = 21/21** |
| Studio `chaine3PiecesDessin` (TSC-CHAINE3-1) | **3/3** |
| Studio `npm run build:server` puis `tests/worker` (48 fichiers, 8 lots de 6) | **401 / 406** ; les 5 échecs connus : briefFormes l. 104, interieursImage l. 128, privatifs l. 126, vis35PoseDessin l. 206, vis39TemoinFormeLibre l. 33 |
| Studio `paquet-import-plans.mjs --verifier` | paquet versionné = paquet reconstruit (2 970 778 o, 455 modules, sha256 `bfc08c8a…`) et `LICENCES-TIERS.txt` identique. **Dans la VM**, le script brut répond « PAQUET PÉRIMÉ » (attendu `d63154cc…`) UNIQUEMENT parce que les commentaires de chemin d'esbuild y valent `../../sessions/…/mnt/Dev/mimmozia-studio/node_modules/…` au lieu de `../mimmozia-studio/node_modules/…` (clone hors de `C:\Users\maigr\Dev`) ; après ramenée de ces seuls commentaires au chemin d'un worktree voisin : **identique octet pour octet** (même sha256 `bfc08c8a…`). Sous Windows, dans `mimmozia-studio-integ15` (jonction `node_modules`), le `--verifier` doit répondre « paquet à jour », code 0 (plan, étape 0.3) |
| Studio `tsc` | `tsc -b` ENTIER : **non mesurable dans la VM** (plus de 25 min sur le montage Windows, processus interrompu ; déjà constaté par TSC-CHAINE3-1) ; `tsc` ciblé (`tsconfig.app.json` restreint à `tests/chaine3PiecesDessin.test.ts`, `tests/importPlans/lecturePlans7.test.ts`, `src/core/importPlans/analyser.ts` et tous leurs imports : 481 fichiers hors node_modules) : **0 erreur**, code 0. `npx tsc -b` sous Windows : étape 0.3 du plan |
| Copies Studio → site (`synchroniser-copies-site.mjs /tmp/i15b-site --verifier`, depuis 2ba262a) | **41 fichiers suivis (20 entrées), 0 écart** |
| Goldens site SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06** ; « 0 régression(s), 0 amélioration(s) » |
| Copie compacte `copilot-chat` | **212 fichiers, 3 177 812 o — INCHANGÉE** (`copilot-chat` n'importe pas le paquet) ; `taille-fonction --max 4000000` code 0 ; `--verifier` « 0 écart » ; marge **822 188 o** |
| `taille-fonction import-plans-v1 --max 4000000` | **14 fichiers, 3 209 245 o** (avant, n° 13 : 3 195 871 o ; + 13 374 o = écart des deux paquets) ; marge 790 755 o ; code 0 |
| Non exécutés | `npm test` et `tsc -b` du site, `tsc -b` entier et `generer-catalogue-commandes --verifier` du Studio, Deno réel, navigateur, plans réels (F2 : mesures de LECTURE-PLANS-7 § 3, non refaites) |

À savoir : le premier passage vitest (LP-7 + LP-4) a été lancé avec `node_modules` du clone en lien symbolique vers celui
du Studio ; vitest y a réécrit son cache `node_modules/.vite/vitest/results.json` (ordre des tests, sans effet sur le
code). Ensuite, `node_modules` du clone = dossier local de liens, `.tmp` et `.vite` locaux (le `tsc -b` aurait sinon écrit
dans `node_modules/.tmp/*.tsbuildinfo` du Studio : arrêté avant toute écriture, fichiers vérifiés inchangés).

## 9. Fonctions à redéployer (graphe des imports relatifs depuis chaque `supabase/functions/*/index.ts`, tête 15b)

159 dossiers de fonctions parcourus (imports statiques, `export … from`, `import()` ; commentaires retirés). Contrôle :
le même calcul retrouve `copilot-chat` → `studio3d/volumeParcelle.ts` (212 fichiers atteints).
- **`import-plans-v1`** : `import-plans-v1/index.ts` → `_shared/importPlans/importPlans.mjs` (l. 17). **SEULE** fonction
  qui importe le paquet → **à redéployer** (`--yes`, contrôle de la VERSION : plan, étape 4 bis).
- `relire-plan-v1` : n'importe PAS le paquet → rien. `copilot-chat` : ne le cite qu'en commentaire
  (`agent/outil-analyser-plan.ts` l. 6) et dans `outil-analyser-plan.test.ts` → rien de plus que sa copie compacte (§ 4).
- **Front** : `src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts` (Worker de lecture dans le navigateur) importe le
  même paquet → il reçoit le nouveau paquet par le déploiement Vercel du site (étape 3), sans autre geste.
- **Migrations : aucune** (`git diff b3ccb777 <tête 15b> -- supabase/migrations supabase/config.toml` vide).

## 10. Le « service moteur » (LECTURE-PLANS-7 § 6 : « à relancer ») — pas en production

- **Ce que c'est** : `services/moteur` du dépôt **`mimmozia-studio`** (lot T1.5, `docs/mon-petit-promoteur/T1.5-service-moteur-journal.md`) :
  un processus Node, séparé du worker de rendu, qui prend dans la file Supabase `moteur_jobs` (RPC `moteur_job_demander`,
  migrations `20261201130000_moteur_t15_file.sql` et `20261201150000_moteur_analyse_plans.sql`) les travaux lourds :
  lecture d'un PDF > 10 Mo / dessin > 512 Ko quand le navigateur ne l'a pas lu (`import-plans-v1` « EN FILE … PC
  moteur »), R+4, chiffrage, IFC. Compte EXÉCUTANT dédié, clé publique, jamais `service_role`. Il charge le paquet
  `paquets/importPlans/importPlans.mjs` du Studio (`services/moteur/src/analysePlan.ts`).
- **Comment il est déployé** : sur le **PC d'Albé**, tâche planifiée Windows « Mimmoza Service Moteur »
  (`services/moteur/INSTALLER-TACHE-MOTEUR.ps1`, `DEMARRER-MOTEUR.ps1`, fichier `services/moteur/.env`). Un `Dockerfile` et
  un `fly.toml.exemple` existent pour un hébergement Fly.io plus tard : **non utilisés** (dépense interdite avant le
  lancement). Rien sur RunPod (éteint).
- **État constaté le 08/12 (VM)** : aucun `services/moteur/.env` dans les 12 dossiers `C:\Users\maigr\Dev\mimmozia-studio*` ;
  un seul journal, `mimmozia-studio-moteur\output\moteur\logs\moteur-20261201.log`, qui est l'**essai fictif** du 01/12
  (« ISSUE : termine », sans réseau) ; `mimmozia-studio-moteur` est un ancien worktree détaché (administration git
  absente). → **Le service moteur n'est pas en production : rien à redéployer.** La VM ne voit pas les tâches
  planifiées ; vérification par Albé : `Get-ScheduledTask -TaskName 'Mimmoza Service Moteur' -ErrorAction SilentlyContinue | Format-List TaskName,State` (aucune sortie = pas de tâche ; plan, étape 4 bis). S'il est installé un
  jour, `DEMARRER-MOTEUR.ps1 -Empaqueter` sur un Studio à jour lui fait lire le nouveau paquet.

## 11. Décisions d'Albé (08/12, AskUserQuestion) reprises pour LECTURE-PLANS-7

1. La rotonde « **RDC (double hauteur)** » qui contient une **terrasse étiquetée** (avec surface écrite) **reste dans
   l'emprise**. La règle ne change pas (pas de retrait « sauf la terrasse »). Emprise du R+2 de F2 : **≈ 3 454 m²**
   (contre 4 685 m² avant), et non ≈ 3 000–3 100 m².
2. La règle « **noms de locaux sans surface écartés sous une toiture seulement si le niveau compte au moins 5 surfaces
   écrites** » est **acceptée** (garde-fou : sur un plan où aucun local ne porte sa surface, la zone est gardée).

Points d'attention 15b : (a) `import-plans-v1` et le site doivent partir ENSEMBLE (le Worker lit avec le nouveau paquet,
le serveur revalide avec le sien) ; (b) les règles PMR (UV-7 / UV-7b, L-4, UV-14, MI-4) partent aussi par
`import-plans-v1` : un plan déjà lu n'est pas relu de lui-même ; (c) Studio : `npx tsc -b` n'a jamais été mesuré en
entier dans la VM — étape 0.3 sous Windows ; (d) plans de tiers (`C:\Users\maigr\Dev\plans-test\`) : jamais dans un dépôt.

## 12. Commandes PowerShell (Albé) et récapitulatif pour Codex (15b)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 mpp-integration-15
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -3 mpp-integration-15
git merge-base --is-ancestor main mpp-integration-15; "Studio : avance rapide depuis main possible : code $LASTEXITCODE (0 attendu)"
```
Puis le plan `docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-15.md`, étapes 0 à 6.

```
INTÉGRATION 15b (Mimmoza, 08/12/2026) — ajout de LECTURE-PLANS-7 et TSC-CHAINE3-1 aux branches mpp-integration-15.
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré ; aucun test existant modifié.
SITE mimmoza-front-v2, mpp-integration-15 : b3ccb777 → 19b72649 (avance rapide, lecture-plans-7 : copie du paquet
importPlans + EMPREINTES.json) → commit « Intégration 15b » (journal + plan n° 15).
STUDIO mimmozia-studio, mpp-integration-15 : 3abe92a → 5d69430 (avance rapide, lecture-plans-7 : analyser.ts
exclureVolumesInferieurs, test lecturePlans7, paquet régénéré, journal) → 2ba262a = fusion sans conflit de tsc-chaine3-1
69a48a8 (enfant de 060c254 ; tests/chaine3PiecesDessin.test.ts l.33 « as string », TS2345). Avance rapide 060c254 → 2ba262a.
PAQUET importPlans.mjs : celui de 3abe92a était PÉRIMÉ (LP-6 10e8e708…, sans les règles PMR de FACADE-PMR) ; le nouveau
(2 970 778 o, 455 modules, sha256 bfc08c8a…) contient LP-7 ET les règles PMR.
TESTS (VM, Node 22.23.5) : lecturePlans7 10/10 ; LP-4/5/6 21/21 ; chaine3PiecesDessin 3/3 ; tests/worker 401/406 (5 connus :
briefFormes l.104, interieursImage l.128, privatifs l.126, vis35PoseDessin l.206, vis39TemoinFormeLibre l.33) ; paquet
identique au paquet reconstruit (--verifier brut « PÉRIMÉ » dans la VM à cause des seuls commentaires de chemin
node_modules ; à refaire sous Windows : « paquet à jour ») ; tsc ciblé 481 fichiers 0 erreur (tsc -b entier non mesurable
dans la VM) ; copies Studio→site 41 suivis 0 écart ; goldens 17/11/11/4/10 sans régénération ; banc 67 cas 63 verts, seul
rouge FIA-A06, 0 régression ; copie compacte copilot-chat 212 fichiers 3 177 812 o INCHANGÉE (marge 822 188 o) ;
taille import-plans-v1 14 fichiers 3 209 245 o (avant 3 195 871 o).
FONCTIONS : import-plans-v1 (SEULE à importer _shared/importPlans/importPlans.mjs) + copilot-chat (copie compacte, déjà
prévue). relire-plan-v1 : rien. Front : le Worker lecturePlan.worker.ts reçoit le nouveau paquet par Vercel. Migrations : aucune.
SERVICE MOTEUR (Studio services/moteur, processus Node prévu sur le PC d'Albé en tâche Windows, file moteur_jobs) :
PAS en production (aucun .env, seul un essai fictif du 01/12) → rien à redéployer ; ni Fly.io ni RunPod.
DÉCISIONS ALBÉ 08/12 : rotonde « RDC (double hauteur) » avec terrasse étiquetée GARDÉE dans l'emprise (règle inchangée) ;
noms de locaux sans surface écartés sous une toiture seulement si le niveau a ≥ 5 surfaces écrites : acceptée.
ESSAI APRÈS DÉPLOIEMENT : relire F2 depuis le site → emprise R+2 ≈ 3 454 m² (et non 4 685), incertitude mineure
« volume inférieur » visible.
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-15.md ; journal : INTEGRATION-15-journal.md (§ 7 à 12).
```
