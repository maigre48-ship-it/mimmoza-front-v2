# INTÉGRATION 15 — journal (08/12/2026)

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
