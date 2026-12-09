# INTÉGRATION 16 — journal (08/12/2026)

Site `mpp-integration-16` = `mpp-integration-15` **a61e9c5b** + `deals-base-1` **a8228019** + `lecture-plans-11` **ce42724b**
+ `bilan-indices-5` **9a161bbc** + `branchements-chat-2` **55cc3f92** (fusions `--no-ff`), puis ce journal et
`PLAN-MISE-EN-PRODUCTION-16.md`.
Studio `mpp-integration-16` = **a7af9e4** = `mpp-integration-15` **2ba262a** + `lecture-plans-11` **dfc3856** +
`branchements-chat-2` **a3ea7b7** + `bilan-indices-3` **b50158a** (fusions `--no-ff`).
La mise en production n° 16 passe APRÈS la n° 15 (pas encore toute en ligne ; c'est Albé qui l'exécute).

Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré (`MAJ_GOLDEN` non défini) ; **aucun test
existant modifié par cette intégration**. Travail dans des clones `--shared` de la VM (`/tmp/i16-site` en sparse-checkout
sans `public/textures` ni images / zip / xlsx ; `/tmp/i16-studio` sans `docs/vis`, `textures`, `output`, images, archives,
PDF ni journaux / scripts Python de `docs/coordination`), supprimés à la fin ; branches renvoyées par `git fetch`. Copies
de travail Windows (site, et Studio sur 89f96db) NON touchées. Branches `banque-*` NON intégrées (autre conversation).

## 1. Commits

| Dépôt | Commit | Contenu |
|---|---|---|
| site | e7aa8cf0 | fusion `deals-base-1` (a8228019 ; chaîne 6dc64eee → a8228019) — **sans conflit** (étude, 2 migrations À DÉCIDER dans `supabase/migrations_a_decider/`, bancs SQL jetables, prototype `marchandDealsBase.ts` non branché + test) |
| site | f65212b5 | fusion `lecture-plans-11` (ce42724b ; chaîne ad228200 LP-8 → e78b1497 LP-9 → 3fea55dc LP-10 → ce42724b) — **sans conflit** (paquet `importPlans.mjs` sha256 `53c7c5bc…`, carte « Plan de masse », `blocNiveauxPlan.ts`, `agent/plan-niveaux.ts`, `import-plans-v1/suitePlanReconnu.ts`, `index.ts`, EMPREINTES) |
| site | 2e79eee0 | fusion `bilan-indices-5` (9a161bbc ; chaîne e2826fd6 BI-2 → c51de205 BI-3 → de4cab93 BI-4 → 9a161bbc) — **sans conflit git** ; `copilot-chat/index.ts` fusionné automatiquement avec LP-11 (vérifié § 2) |
| site | 132fe93f | fusion `branchements-chat-2` (55cc3f92 ; chaîne 1a2999d9 BC-1 → 55cc3f92) — **1 conflit** : `docs/copies-studio/EMPREINTES.json` (régénéré, § 2) ; `index.ts`, `copilotClient.ts`, `activeCopilotContext.store.ts`, `copilot.types.ts` fusionnés automatiquement (vérifiés § 2) |
| site | (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-16.md` |
| Studio | 957d327 | fusion `lecture-plans-11` (dfc3856 ; chaîne c99ef3c LP-8 → 8f74a17 LP-9 → cbed14a LP-10 → 8a7936c → dfc3856) — sans conflit |
| Studio | 46b220f | fusion `branchements-chat-2` (a3ea7b7 = PONT-VISITE-1 sur 2ba262a) — sans conflit |
| Studio | **a7af9e4** | fusion `bilan-indices-3` (b50158a ; chaîne 933f87e BI-1 → 84e32e7 BI-2 → b50158a) — sans conflit |

Toutes les branches partent de a61e9c5b (site) ou 2ba262a (Studio) — vérifié `merge-base --is-ancestor`. Le Studio
`mpp-integration-16` descend de 2ba262a : la mise en production du Studio est une **avance rapide** 2ba262a → a7af9e4.
Côté Studio, les trois branches touchent des fichiers disjoints (LP : `src/core/importPlans/*`, paquet, tests LP-8 à 11 ;
pont : `src/core/echange/pontCommandesStudio.ts`, `catalogueCommandesStudio.json`, `pontCommandesEcoute.ts`,
`fichierPlanVisite.ts`, `tests/pontVisite1.test.ts` ; BI : `src/core/bim/prix/*`, `tests/bim02Chiffrage`, `bim02Grille`,
`bilanIndices1Bt01`).

## 2. Conflits et résolutions

### 2.1 `docs/copies-studio/EMPREINTES.json` (site) — seul conflit git
Conflit sur `commitStudio` (LP-11 : `8a7936cb…` ; BC-2 : `a3ea7b7e…`), et chaque côté portait ses propres empreintes
(LP-11 : paquet `importPlans.mjs` ; BC-2 : pont et catalogue). **Non fusionné à la main** : côté BC-2 pris
provisoirement, puis tout régénéré depuis le Studio intégré :
1. Studio a7af9e4 : `node scripts/paquet-import-plans.mjs --verifier` → « PAQUET PÉRIMÉ » **uniquement** à cause des
   commentaires de chemin d'esbuild (`../../sessions/…/mnt/Dev/mimmozia-studio/node_modules/…` dans la VM au lieu de
   `../mimmozia-studio/node_modules/…`) : régénéré dans le clone, `git diff` = 118 lignes `// chemin` remplacées, **0
   ligne de code différente** → paquet versionné = paquet de LP-11 (3 012 543 o, sha256 `53c7c5bc…`), fichier remis
   tel quel (`git checkout`). Les fusions BC-2 et BI-3 ne touchent aucun module du paquet.
2. `node scripts/generer-catalogue-commandes.mjs --verifier` → « Catalogue à jour. » (code 0).
3. `node scripts/synchroniser-copies-site.mjs /tmp/i16-site` → « 41 fichiers suivis (20 entrées) ; 0 écrit(s) ;
   0 écart(s) » : les copies du site étaient déjà identiques (pont et catalogue de BC-2, paquet de LP-11) ; seul
   EMPREINTES.json réécrit. Résultat = union : `commitStudio` **a7af9e47aa0078f0237a9d2887892f05ce742980**, empreintes
   pont (`d3513e08…`, 53 552 o) et catalogue (`6b6a232b…`, 231 815 o) de BC-2, paquet (`53c7c5bc…`, 3 012 543 o) de LP-11.
4. `--verifier` : « 41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s) », code 0.

### 2.2 Fusions automatiques vérifiées (aucune résolution à la main)
Contrôle : nombre de lignes changées depuis a61e9c5b, par branche et après fusion (somme exacte = aucune ligne perdue ni
dupliquée), puis relecture du diff fusionné.

| Fichier | BC-2 | LP-11 | BI-5 | Fusionné |
|---|---|---|---|---|
| `supabase/functions/copilot-chat/index.ts` | 34 | 5 | 35 | **74** |
| `src/spaces/copilot/lib/copilotClient.ts` | 7 | — | 4 | **11** |
| `src/spaces/copilot/store/activeCopilotContext.store.ts` | 6 | — | 3 | **9** |
| `src/spaces/copilot/types/copilot.types.ts` | 8 | — | 3 | **11** |

`index.ts` — les blocs sont distincts : imports (chaîne des rendus, `outilStudioCommander`, `plan-niveaux`,
`code-commune-deal`), `pageContext.code_insee` (BI-5), `TOOLS` (`outilStudioCommander(…)`, `outilsChaineRendus`),
`executeToolLieu` (LP-11 en tête : `entreeAvecNiveauxDuBloc` pour `analyser_plan` ; BI-3 : `avecCodeCommuneTravaux` pour le
bilan marchand ; BC-1 : bloc `chaineRendusActif` — sans recouvrement d'outil), `case OUTIL_STUDIO_COMMANDER` et
`case OUTIL_PROPOSER_FILM` (BC-2), `envStudio`, `codeCommuneTravaux` / `avecCodeCommuneTravaux` (BI-3/5), filtres et
outils du tour (BC-1), contexte du tour (`plan_niveaux_carte`, LP-11), `retenirMessagesUtilisateur` (BI-5), exports de
test (BI-5). Le `case OUTIL_ANALYSER_PLAN` n'est pas touché (tests à fenêtre de texte verts : `outil-analyser-plan` 6/6,
`lecture-reponses` 7/7) ; `marche1-chat` 6/6, `securite-p0-bilan` 7/7.
`copilotClient.ts` : `pageContextPourEnvoi(pageContext, …)` (BI-5) et `travauxDpgf` (BC-2) côte à côte.

**Aucun test existant à changer** : tous les tests de toutes les branches passent sur la fusion sans modification.

### 2.3 Tests modifiés DANS les branches intégrées (avant cette intégration, consignés dans leurs journaux)
- Site `supabase/functions/_shared/finance/marchand/bilan.test.ts` (BILAN-INDICES-3, montants issus du forfait cuisine
  9 500 € : **accord explicite d'Albé**).
- Site `supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts` test 1 (BRANCHEMENTS-CHAT-2 § 4) : fichier
  apporté par BRANCHEMENTS-CHAT-1 (jamais en production), adapté à D1 ; le journal BC-2 le marque **« À VALIDER PAR
  ALBÉ »** — voir § 6.
- Site `src/lib/studio/chaineRendus/pontVisite1.test.ts` test 5 : fichier NOUVEAU de PONT-VISITE-1, adapté par BC-2.
- Studio `tests/bim02Grille.test.ts` (assertion 139,4 → 139,1, BILAN-INDICES-2) et `tests/bim02Chiffrage.test.ts`
  l. 118-124 (date cible 2026-09, BILAN-INDICES-3, option A) : **accord explicite d'Albé du 08/12** ;
  `tests/bilanIndices1Bt01.test.ts` (validé par Albé, BI-3 § décision 2).
- Studio `tests/importPlans/lecturePlans9.test.ts` garde-fou n° 1 (LECTURE-PLANS-11, décision 3) : **accord explicite
  d'Albé** (fichier apporté par LP-9, jamais en production).

## 3. Tests (VM Linux, Node 22.23.5 ; `TMPDIR=/tmp/i16-tmp` ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)
esbuild : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` pour le site (son `node_modules` ne porte
que le binaire Windows) ; le Studio a son esbuild Linux. `node_modules` des clones = dossiers locaux de liens symboliques
vers ceux des dépôts (`.tmp`, `.vite` locaux), exclus par `.git/info/exclude`.

| Suite | Résultat (site 132fe93f, Studio a7af9e4) |
|---|---|
| Serveur : **256** fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 814 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; extractionPdf/unpdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). 1 814 = 1 761 (n° 15) + 25 (BC-1/2) + 25 (BI-2 à 5) + 3 (LP-11) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** ; `git status` vide après coup |
| BRANCHEMENTS-CHAT | `agent/branchements-chat-2` **6/6** ; `agent/branchements-chat-1-chaine` (chaîne des rendus, `agent/chaine-rendus.ts`) **12/12** ; `branchements-chat-1-allume` **5/5** ; `branchements-chat-1-eteint` **2/2** ; `agent/vis45-studio-commandes` 8/8 |
| LECTURE-PLANS-11 | `agent/plan-niveaux` **3/3** ; `agent/outil-analyser-plan` 6/6 ; `agent/lecture-reponses` 7/7 ; `import-plans-v1/tests/*` 3 + 4 + 3 + 2 + 7 = 19/19 |
| BILAN-INDICES | `bilan-indices-5-code-deal` **6/6** ; travaux `bareme` 6, `bilanIndices3` 5, `bilanIndices5` 4, `couts-renovation-v1/calcul` 4 ; `marchand/bilan` 15 ; `snapshot` 5, `integration4-snapshot` 4 ; `chat-fiabilite-1` 11, `-2` 13 |
| n° 14 / 15 | `integration14-marchand` **5/5**, `-marchand-eteint` **2/2**, `-budget-travaux` **5/5**, `integration14-packs` 3/3 ; `allegement-deploiement` **4/4** ; `taille-deploiement` 5/5 ; `marche1-chat` 6/6 ; `securite-p0-bilan` 7/7 |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** hors ligne », seul rouge **FIA-A06** ; « 0 régression(s), 0 amélioration(s) » ; `fiabilite.test.ts` **5/5** |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (aucune sortie, code 0) |
| Copie compacte `copilot-chat` (`preparer-deploiement.mjs`, Node 22.23.5, TypeScript 5.9.3) | sources 243 fichiers, 5 688 155 o → **224 fichiers, 3 265 696 o** ; types effacés 238, gardés 3 (`index.ts`, `agent/mission.ts`, `agent/budget-trace.ts`), resserrés 240, **0 repli**, 19 sources non envoyées ; `--verifier` « **0 écart** » ; `taille-fonction --max 4000000` code 0 ; **marge 734 304 o** (n° 15 : 212 fichiers, 3 177 812 o) |
| `taille-fonction import-plans-v1 --max 4000000` | **14 fichiers, 3 251 608 o** (n° 15 : 3 209 245 o) ; marge 748 392 o ; code 0 |
| `taille-fonction couts-renovation-v1 --max 4000000` | **5 fichiers, 81 705 o** (n° 15 : 1 fichier, 11 839 o — il importe désormais le barème partagé) ; code 0 |
| Front, 27 fichiers (`node --import ./scripts/crochets-tests.mjs --test`) | **165/165** : dpgfContexteChat 2, bim16Chat 4, outilBimAgent 8, copiesStudio 3, securiteNettoyage1 6, filmVisite2EssaiLocal 5, pontVisite1 6, siteChaine1 8, siteChaine2 7, vis57HabillageProjet 9, codeInseeDeal 4, blocNiveauxPlan 2, lecturePlanNavigateur 6, reponsesPlan 7, cartePlanMasse 3, relecturePlan 6, relecturePlan2 7, rendu 19, integration2 6, styleFacadeStudio 6, usageMaisonDessinMaison 4, usageMaisonStudio 6, vis45ChatUnique 6, bilanMarchandAdaptateurs 12, codeCommuneBien 3, codeCommuneDeal 3, marchandDealsBase 7 |
| tsc front ciblé (`tsconfig.app.json` restreint aux 24 fichiers `src/**` modifiés et leurs imports : 271 fichiers hors node_modules) | **0 erreur**, code 0 |
| Studio `npm run build:server` puis `tests/worker` (48 fichiers, par lots, `--poolOptions.forks.singleFork`) | **401 / 406** ; les 5 échecs connus : briefFormes l. 104, interieursImage l. 128, privatifs l. 126, vis35PoseDessin l. 206, vis39TemoinFormeLibre l. 33 |
| Studio LECTURE-PLANS-2 à 11 | LP-2 **14/14** (test de vitesse vert cette fois ; bruité sous charge), LP-3 7, LP-4 7, LP-5 9, LP-6 5, LP-7 10, LP-8 8, LP-9 10, LP-10 8, LP-11 8 → **86/86** |
| Studio BIM / BT01 | bim02Grille 18, bim02Chiffrage 18, bim02Bim01 7, bim02Excel 5, bim02PrixUtilisateur 8, bilanIndices1Bt01 4 → **60/60** |
| Studio pont | pontVisite1 **5/5 + 1 sauté** (le 6ᵉ compare au site posé à côté sous le nom `mimmoza-front-v2` : remplacé par le `--verifier` des copies), vis45ChatUnique 13, visite3Commande 4, bim17Catalogue 4, bimCommandesRegistre 1, vis54CommandesExterieur 3 → **30/30** |
| Studio `vis89Finitions` | échoue : « COMMANDES_CONFIGURATEUR is not iterable » (0 test) — **échoue déjà sur 2ba262a** (constaté par BRANCHEMENTS-CHAT-2), sans rapport avec cette intégration |
| Studio `paquet-import-plans --verifier` | voir § 2.1 : identique hors commentaires de chemin (VM) ; à refaire sous Windows (plan, étape 0.3) |
| Studio `generer-catalogue-commandes --verifier` | « **Catalogue à jour.** », code 0 |
| Copies Studio → site (`synchroniser-copies-site.mjs /tmp/i16-site --verifier`, depuis a7af9e4) | **41 fichiers suivis (20 entrées), 0 écart** |
| Non exécutés | `npm test` et `tsc -b` du site et du Studio, `RelecturePlan.test.ts` / `RelecturePlan2.test.ts` (composants, esbuild Windows), bancs SQL de DEALS-BASE-1 (PostgreSQL jetable absent ; DEALS-BASE-1 : 27 OK), ESLint, Deno réel, navigateur, plans réels F1/F2 (mesures des journaux LP-10 / LP-11 non refaites) |

À savoir : lancés à plusieurs par lot (pool par défaut), certains fichiers `tests/worker` finissent en « Worker exited
unexpectedly » (VM 4 Go, charge) sans exécuter leurs cas ; relancés en `singleFork`, tous comptés ci-dessus. Non compté
comme résultat. `taille-fonction.mjs` affiche l'avertissement « hors racine (ignoré) » connu sur `agent/cloture-tour.ts`.

## 4. Fonctions à redéployer (graphe des imports depuis chaque `supabase/functions/*/index.ts`)
Calcul : `node scripts/taille-fonction.mjs <f> --source --json` pour les **157** fonctions (même parcours que la CLI,
imports en commentaire compris : sur-ensemble prudent), croisé avec les 56 fichiers non-doc / non-test modifiés entre
a61e9c5b et 132fe93f.
- **`copilot-chat`** : `index.ts`, `agent/studio.ts`, `studio-commandes.ts`, `studio-films.ts`, `chaine-rendus.ts`,
  `reponse-blocs.ts`, `parcelle-reference.ts`, `code-commune-deal.ts`, `plan-niveaux.ts`, `_shared/finance/chatBilan.ts`,
  `_shared/finance/marchand/{bilan,chat}.ts`, `travaux/{bareme,simulateur,types}.ts`, `_shared/copilot-context/snapshot.ts`,
  `_shared/registre/meta-copilot.ts`, copies `catalogueCommandesStudio.json` et `pontCommandesStudio.ts` → **copie compacte**.
- **`import-plans-v1`** : `_shared/importPlans/importPlans.mjs` (paquet LP-8 à 11), `import-plans-v1/suitePlanReconnu.ts`.
- **`couts-renovation-v1`** : `index.ts`, `calcul.ts` (nouveau), barème partagé `travaux/{bareme,simulateur,types}.ts`.
- **Aucune autre** (`relire-plan-v1`, `risk-study-v1`… n'atteignent aucun fichier modifié).
- Front (Vercel) : écran Simulation travaux, Deal Center, Pipeline, synchronisation du deal, client du chat, EcranBimCout,
  FilmVisitePanel, carte du plan (Plan de masse, niveaux), Worker `lecturePlan.worker.ts` (reçoit le paquet LP-11).
- Service moteur du Studio : pas en production (journal n° 15 § 10) → rien.

## 5. Migrations
`git diff a61e9c5b 132fe93f -- supabase/migrations supabase/config.toml` : **vide**. Deux migrations À DÉCIDER dans
`supabase/migrations_a_decider/` (DEALS-BASE-1) :
- `20261208190000_deals1_defauts_anon_tables` (+ `.verification.sql`, `.rollback.sql`) : **décidée par Albé pour la
  n° 16** — éditeur SQL, vérification AVANT `DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false`,
  APRÈS `null | 8 | true | 1` (plan, étape 5). Ne touche AUCUNE table existante (futures tables seulement).
- `20261208180000_deals1_marchand_deals` : **NON appliquée** (décision D1 : avec le branchement DEALS-BASE-2).
Le prototype `src/spaces/marchand/shared/marchandDealsBase.ts` n'est importé par aucun écran (interrupteur éteint).

## 6. Points d'attention
1. **Prérequis** : la n° 15 doit être ENTIÈREMENT en ligne (site `main` = fusion de `mpp-integration-15` a61e9c5b, Studio
   `main` = 2ba262a, `copilot-chat` en copie allégée 212 fichiers, `import-plans-v1` paquet LP-7).
2. **`COPILOT_CHAINE_RENDUS` reste éteint** : BRANCHEMENTS-CHAT-1/2 sont inertes côté chat (outils, prompt, registre, cartes
   de film et refus de `studio_commander` identiques à l'octet). Côté site, la DPGF part dans le contexte du chat dès le
   déploiement (le serveur l'ignore tant que l'interrupteur est éteint) ; `CHAINE_RENDUS_OPTIONS_ACTIVES` reste `false`.
3. **Ordre** : site et `import-plans-v1` ensemble (Worker du navigateur et serveur avec le même paquet LP-11) ;
   `couts-renovation-v1` AVANT `copilot-chat` (le chat lui envoie désormais `code_commune`) ; Studio aussitôt après le
   site (copies identiques du pont et du catalogue, `montrer-plan-visite`).
4. **Test à valider par Albé** (BRANCHEMENTS-CHAT-2 § 4) : `branchements-chat-1-allume.test.ts` test 1 adapté à D1 —
   décision encore ouverte dans le journal de BC-2 ; à trancher avant d'allumer `COPILOT_CHAINE_RENDUS`.
5. **Barème rénovation** : coefficients régionaux province 1 / Île-de-France 1,18 / Paris 1,50 « à confirmer (non
   sourcé) » (BI-2) ; fourchette ± 15 % [H] ; seuil petit logement < 50 m² (validé). Les totaux affichés changent en
   production (écran Simulation travaux, Deal Center, bilan marchand du chat, `get_couts_renovation`).
6. **Code commune du deal** : envoyé au chat SEULEMENT depuis la page du deal (`code_insee_origine = 'deal'`), utilisé
   en DERNIER recours par le seul barème rénovation, jamais pour un autre lieu ; `mergeContexts` le retire quand la page
   du tour ne le redonne pas.
7. **Plans** : un plan déjà lu n'est pas relu de lui-même ; F1 au 1/500 = 6 bâtiments (LP-10), 1 niveau [H] supposé
   faute de R+n / H / NGF ; F2 identique à l'octet (3 454 m²).
8. Studio : `npx tsc -b` entier jamais mesuré dans la VM (trop lent sur le montage) → étape 0.3 sous Windows ;
   `vis89Finitions` en échec avant cette intégration.
9. Secret Supabase au nom `maigre48@gmail.com` : non lu par le code (BC-2 § 6) ; son retrait reste une décision d'Albé
   (hors plan).

## 7. Recoupements prévisibles avec les branches `banque-*` (non intégrées)
Têtes lues : `banque-integration-1` 2557c214 (fusion de banque-tresorerie-1 43549be2 et banque-pieces-1 a9e550a3),
`banque-integration-2` 7e0e9727 (en plus banque-forme-1 54125d51, banque-marche-neuf-1 457d292f, BANQUE-RACCORD-1),
`banque-tresorerie-1` 43549be2, `banque-forme-1` 54125d51, `banque-marche-neuf-1` 457d292f — **toutes parties de
a61e9c5b**.
- **Aucun fichier en commun** avec `mpp-integration-16` (31 fichiers pour `banque-integration-2` : `rendu/export/*`
  dossier banque, `rendu/adaptateurs/marche.ts`, `components/PiecesBanque.tsx`, `DocumentsProjet.tsx`,
  `_shared/marche/prixNeuf.ts` + tests, journaux). **Aucune des branches `banque-*` ne modifie `_shared/finance/chatBilan.ts`**
  à ce jour.
- **Recoupement par dépendance** : 6 tests banque (`banqueForme1`, `banqueIntegration1`, `banqueIntegration2`,
  `banquePieces1`, `banqueTresorerie1`, `dossierBanque`) importent `calculateChatBilan` de `_shared/finance/chatBilan.ts`,
  que BRANCHEMENTS-CHAT-1 modifie (`calculerBilanProgramme(input, complement = null)`, complément DPGF facultatif : sans
  lui, bilan identique) ; `dossierBanqueFinancement.ts` lit `_shared/finance/bilan/{programme,moteur,types}.ts` (non
  modifiés ici). Même dossier `src/spaces/copilot/rendu/` que LP-11 (`cartePlan.ts`, `extraction.ts`,
  `composants/CartePlanReconnu.tsx`) mais fichiers différents.
- **Essai de fusion** (worktree jetable, rien gardé) : `banque-integration-2` sur `mpp-integration-16` → « Automatic merge
  went well », **0 conflit** ; tests banque verts sur le résultat : banqueForme1 8, banqueIntegration1 5,
  banqueIntegration2 12, banquePieces1 12, banqueTresorerie1 8, dossierBanque 8, etudeMarcheNeuf 6, `prixNeuf` 11.
- Si le dossier banque part après la n° 16 : partir de `mpp-integration-16` ; `copilot-chat` n'est pas concerné par les
  branches banque (aucun fichier de son graphe).

## 8. Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -6 mpp-integration-16
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -4 mpp-integration-16
git merge-base --is-ancestor mpp-integration-15 mpp-integration-16; "Studio : avance rapide depuis mpp-integration-15 possible : code $LASTEXITCODE (0 attendu)"
```
Puis le plan `docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-16.md`, étapes 0 à 9.

## 9. Récapitulatif pour Codex
```
INTÉGRATION 16 (Mimmoza, 08/12/2026). Passe APRÈS la mise en production 15. Rien poussé, déployé ni migré ; aucun paquet
installé ; aucun golden régénéré ; aucun test existant modifié par l'intégration.
SITE mimmoza-front-v2, branche mpp-integration-16 = mpp-integration-15 a61e9c5b + fusions --no-ff :
  e7aa8cf0 deals-base-1 a8228019 (étude, migrations À DÉCIDER 20261208180000_deals1_marchand_deals et
    20261208190000_deals1_defauts_anon_tables, prototype marchandDealsBase.ts non branché) ;
  f65212b5 lecture-plans-11 ce42724b (LP-8 à 11 : paquet importPlans.mjs sha256 53c7c5bc…, plans de masse, carte
    « Plan de masse », niveaux par bâtiment : bloc mimmoza-plan-niveaux, agent/plan-niveaux.ts, suitePlanReconnu.ts) ;
  2e79eee0 bilan-indices-5 9a161bbc (barème rénovation unique _shared/finance/marchand/travaux/, couts-renovation-v1/calcul.ts,
    coefficient régional 1/1,18/1,50, cuisine selon la taille, seuil < 50 m², ±15 %, IPEA ; code commune dans les deals ;
    code_insee du deal envoyé au chat seulement depuis la page du deal, agent/code-commune-deal.ts ; mergeContexts) ;
  132fe93f branchements-chat-2 55cc3f92 (BC-1 + BC-2 derrière COPILOT_CHAINE_RENDUS éteint : version des plans, plan de
    visite PONT-VISITE-1, DPGF → bilan via travauxDpgf, film préparé avant la carte) ;
  puis journal + plan.
  Conflit unique : docs/copies-studio/EMPREINTES.json → régénéré par synchroniser-copies-site.mjs depuis le Studio a7af9e4
  (commitStudio a7af9e4, 41 suivis, 0 écart). index.ts, copilotClient.ts, store, types : fusions automatiques vérifiées
  (lignes changées 34+5+35 = 74 ; 7+4 ; 6+3 ; 8+3).
STUDIO mimmozia-studio, branche mpp-integration-16 = a7af9e4 = 2ba262a + lecture-plans-11 dfc3856 (957d327) +
  branchements-chat-2 a3ea7b7 (46b220f) + bilan-indices-3 b50158a (a7af9e4, grille BIM valeur 2026-09 BT01 139,1). Sans
  conflit. Avance rapide 2ba262a → a7af9e4.
TESTS (VM, Node 22.23.5) : serveur 256 fichiers 1814 OK + 16 échecs d'environnement connus ; goldens 17/11/11/4/10 sans
  régénération ; BC-2 6, BC-1 chaîne 12, allumé 5, éteint 2 ; plan-niveaux 3 ; bilan-indices-5-code-deal 6 ;
  allegement-deploiement 4/4 ; integration14 5/2/5 ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ;
  fiabilite.test 5/5 ; tsc copilot-chat 0 ; copie compacte 224 fichiers 3 265 696 o (--verifier 0 écart, marge 734 304 o) ;
  import-plans-v1 3 251 608 o ; couts-renovation-v1 81 705 o ; front 27 fichiers 165/165, tsc front ciblé 0 ;
  Studio tests/worker 401/406 (5 connus), LP-2..11 86/86, bim02*+bilanIndices1Bt01 60/60, pont 30/30 (+1 sauté),
  vis89Finitions en échec déjà sur 2ba262a ; paquet identique (hors commentaires de chemin VM) ; catalogue à jour ;
  copies Studio→site 0 écart.
FONCTIONS : copilot-chat (copie compacte), import-plans-v1 (paquet LP-11), couts-renovation-v1 (barème). Aucune autre.
MIGRATION : seulement 20261208190000_deals1_defauts_anon_tables (éditeur SQL ; AVANT
  DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false ; APRÈS null | 8 | true | 1).
  20261208180000_deals1_marchand_deals NON appliquée (attend DEALS-BASE-2).
INTERRUPTEUR COPILOT_CHAINE_RENDUS : non posé (décision d'Albé après essai) ; test 1 de branchements-chat-1-allume à valider.
BANQUE : aucune branche banque-* intégrée ; aucun fichier commun ; 6 tests banque importent calculateChatBilan
  (chatBilan.ts modifié par BC-1, compatible) ; essai de fusion banque-integration-2 sur mpp-integration-16 : 0 conflit,
  tests banque verts.
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-16.md ; journal : INTEGRATION-16-journal.md.
```
