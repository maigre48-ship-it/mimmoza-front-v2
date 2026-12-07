# PLAN DE MISE EN PRODUCTION n° 13 — site `mpp-integration-13`, Studio `mpp-integration-13` (e0f81a3)

**REMPLACE le plan n° 12** (jamais joué : il est entièrement contenu ici). Vient après le plan n° 11 (site `main` =
ca222b45, Studio `main` = 0c07d7f). Contenu (détail : `INTEGRATION-13-journal.md`) :
- **INTEGRATION-12** : outil `comparer_trois_programmes` derrière **`COPILOT_VARIANTES_PROGRAMME`, qui reste ÉTEINT** ;
  lecture des plans LECTURE-PLANS-6 (paquet `importPlans.mjs`, sha256 `10e8e708…`) ;
- **BANC-FIABILITE-1** (banc hors ligne `evals/copilot/fiabilite`, 55 cas) ;
- **CHAT-FIABILITE-1** : ligne « Inondation » fidèle au PPRI au point (Paris 16e : plus de « zone inondable »), constats
  globaux sur couverture partielle, feux de forêt départementaux ;
- **FIABILITE-CORR-1** : `risk-study-v1` 1.3.0 (pas de score global sous 7/9 critères dont inondation, séisme, argiles ;
  jamais « Aucun risque majeur » avec PPR / PPRI / CatNat), portée du test PPR au point dans la synthèse d'urbanisme,
  « revenu … non déclaré » neutralisé sous toutes ses formes, tranche de surface de l'étude DVF ;
- **INTEGRATION-13** : contexte prédictif de la parcelle sans « Zone inondable : OUI », libellé de l'outil des trois
  programmes, catalogue Studio (STUDIO-VARIANTES-1 : `generer-variantes` accepte un programme imposé — non branché au chat).
- **Hors plan** : branche `integ13-inondation-communale` (commune sans PPRI avec arrêtés CatNat), en attente de l'accord
  d'Albé sur une assertion de test (journal § 2.1). Si Albé l'accepte AVANT l'étape 0 : faire modifier l'assertion, la
  fusionner en avance rapide dans `mpp-integration-13`, refaire l'étape 0 ; sinon jouer le plan tel quel.

Chaque étape : **CONSTAT** en lecture seule d'abord ; l'action seulement si le constat la demande ; vérification ; retour
arrière. S'arrêter après n'importe quelle étape laisse la production cohérente. Rien n'est poussé, déployé, migré ni posé
sans l'accord d'Albé. Supabase : `fwvrqngbafqdaekbdfnm`. **CLI Supabase 3.5** : `functions deploy … --yes`, **sans
redirection de sortie** ; un `TransportError` = relancer la même commande telle quelle. Secrets toujours `"NOM=valeur"`
entre guillemets, avec `--yes`. **Jamais `npx supabase db push`** (aucune migration dans ce plan). RunPod reste ÉTEINT.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-13
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ13 mpp-integration-13
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ13\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-13
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ13 mpp-integration-13
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ13\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 13 : journal et plan de mise en production n° 13 » ; Studio **e0f81a3**
« Intégration 13 (Studio) : fusion de studio-variantes-1 … ». Si `worktree list` montre déjà le dossier, ne pas le recréer.
Le worktree Studio extrait tout le dépôt : si `worktree add` s'arrête sur l'objet corrompu `73ed631`
(`docs/vis/vis65/planche-maison-hexagonale-avant-apres-styles.jpg`, signalé par STUDIO-VARIANTES-1), s'arrêter et faire
réparer l'objet depuis une autre copie du dépôt (`git fsck`) — ne rien supprimer à la main.
Retour arrière : `cmd /c rmdir <dossier>\node_modules` (la jonction seulement) puis `git worktree remove <dossier>`.

0.2 Site — tests et compilation (VM : front 235 fichiers, 1 660 réussis, 0 échec ; serveur 233 fichiers, 1 678 réussis
+ les 16 échecs d'environnement connus) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ13
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ13.txt
"npm test : code $LASTEXITCODE"
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ13.txt
"tsc -b : code $LASTEXITCODE"
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/_shared/registre/registre.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/chat-fiabilite-1.test.ts supabase/functions/copilot-chat/integration-13-snapshot-inondation.test.ts supabase/functions/copilot-chat/chat-risques-1.test.ts supabase/functions/copilot-chat/chat-qualite-1-risques.test.ts supabase/functions/risk-study-v1/fiabilite-corr1.test.ts supabase/functions/_shared/urbanisme/risques-portee-point.test.ts supabase/functions/_shared/conversation/formulations-bancaires-formes.test.ts supabase/functions/_shared/marche/blocEtudeMarche-tranche.test.ts supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts
node --experimental-transform-types --no-warnings --test evals/copilot/
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
git status --short
```
Attendu : `npm test` code 0 (relire `tests-integ13.txt` : aucun « not ok ») ; `tsc -b` code 0 et
`tsc-b-integ13.txt` sans « error TS » (NON fait dans la VM) ; goldens et ciblés 17, 11, 11, 4, 9, 7, 4 puis 11, 4, 10, 6,
6, 3, 5, 3, 12, 10 — 0 échec ; import-plans-v1 3, 3, 4, 7, 2 ; banc historique 40/40 ; `fiabilite.test.ts` 5/5 ; banc
« 55 cas — 51 vert(s), 1 rouge(s), 3 non testable(s) », seul rouge FIA-A06, « 0 régression(s) » ; tsc du chat 0 ;
`git status` vide (le banc écrit dans `evals/copilot/fiabilite/resultats/`, non versionné). Tout autre résultat : s'arrêter.

0.3 Studio (NON faits dans la VM : `--verifier` du paquet, `tsc -b`, suites jsdom) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ13
node scripts\paquet-import-plans.mjs --verifier
node scripts\generer-catalogue-commandes.mjs --verifier
npx vitest run tests/studioVariantes1ProgrammeImpose.test.ts tests/bim17Catalogue.test.ts tests/commandesRegistre.test.ts tests/commandesReconnaissance.test.ts tests/architecturePlan.test.ts tests/architectureStore.test.ts tests/vis83Variantes.test.ts tests/importPlans/lecturePlans6.test.ts tests/importPlans/lecturePlans5.test.ts tests/importPlans/importPlansAllerRetour.test.ts
npx vitest run tests/commandesPlanPipeline.test.ts tests/atelierVisiteCommandes.test.ts
npx tsc -b
```
Attendu : les deux `--verifier` code 0 (paquet sha256 `10e8e708…` ; « Catalogue à jour ») ; vitest vert (VM : 313 tests
sur 15 fichiers, 0 échec) ; `tsc -b` code 0. Si `--verifier` échoue : s'arrêter (NE PAS régénérer à la main).

0.4 Copies Studio → site (constat) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ13
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ13 --verifier
```
Attendu : **0 écart** (41 fichiers suivis, 20 entrées). Tout écart : s'arrêter.

## Étape 1 — CONSTAT de la production (lecture seule)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -3 origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Lire et noter :
- **site** : `origin/main` = **ca222b45** (« Mise en production 11 … »). Sinon s'arrêter.
- **Studio** : `main` = **0c07d7f**. Sinon s'arrêter.
- VERSION et date de `copilot-chat`, `import-plans-v1`, `risk-study-v1`, `dvf-comparables-v1`, `plu-reglement-v1`.
- **Secret `COPILOT_VARIANTES_PROGRAMME`** : attendu **ABSENT**. Présent avec `actif` : s'arrêter.

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-13
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-13
```
Retour arrière : `git push origin --delete mpp-integration-13` (dans chaque dépôt).

## Étape 3 — Fonctions de données d'abord : `risk-study-v1`, `dvf-comparables-v1`, `plu-reglement-v1`
Sorties enrichies et rétrocompatibles (un `copilot-chat` ancien ignore les nouveaux champs). Pas de copie compacte.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ13
foreach ($f in "risk-study-v1","dvf-comparables-v1","plu-reglement-v1") { node scripts/taille-fonction.mjs $f --max 4000000; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT taille $f"; break }; npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f (TransportError : relancer ce déploiement seul)"; break } }
```
Attendu (VM) : 0,109 Mo (6 fichiers), 0,079 Mo (5), 0,372 Mo (22), code 0. Vérification : `functions list` → trois
VERSION augmentées.
Retour arrière : depuis un worktree de ca222b45 (`..\mimmoza-front-v2-retour13`, créé à l'étape 4) :
`npx supabase functions deploy <f> --project-ref fwvrqngbafqdaekbdfnm --yes` pour chacune des trois.

## Étape 4 — `copilot-chat` (copie compacte)
Contient tout le chat d'integ12 à integ13 ; outil des trois programmes inactif tant que l'interrupteur est éteint.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ13
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,860 Mo (VM : 216 fichiers, 3 860 351 o), code 0 ; `TransportError` → relancer la dernière
commande telle quelle. Vérification : `functions list` → VERSION augmentée ; un message simple répond.
Retour arrière (worktree de ca222b45) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour13 ca222b45
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour13\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour13
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```

## Étape 5 — `import-plans-v1` (paquet LECTURE-PLANS-6)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ13
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : 14 fichiers, ≈ 3,196 Mo (3 195 871 o), code 0. Vérification : VERSION augmentée ; un plan connu joint au chat est
lu comme avant. Retour arrière : depuis `..\mimmoza-front-v2-retour13` :
`npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Étape 6 — Site : fusionner dans `main` (Vercel déploie) — APRÈS les étapes 3 à 5
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-13 -m "Mise en production 13 : fiabilité de Mimmo (risques, PPR, banque, DVF), trois programmes (outil éteint), lecture des plans LECTURE-PLANS-6, catalogue Studio"
git push origin main
```
`git log --oneline -1` doit montrer ca222b45 (sinon s'arrêter). Conflit : `git merge --abort` et s'arrêter. Vérification :
Vercel « Ready ». Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 7 — Studio : `main` en avance rapide 0c07d7f → e0f81a3
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git merge-base --is-ancestor main mpp-integration-13; "avance rapide possible : code $LASTEXITCODE (0 attendu)"
git fetch . mpp-integration-13:main
git log --oneline -1 main
git push origin main
```
Si `main` est la branche extraite, `git fetch . x:main` refuse : extraire d'abord une autre branche (le montage est
aujourd'hui sur une branche d'agent, à laisser telle quelle s'il n'est pas sur `main`). Puis `npm run build:server` avant
de relancer le Studio et le worker local (`LANCER-WORKER.bat`). Retour arrière (accord d'Albé) :
`git branch -f main 0c07d7f` puis `git push --force-with-lease origin main`.

## Étape 8 — Essais réels (interrupteur ENCORE éteint ; aucun réglage ne change pendant l'essai)
- **Paris 16e, 29 avenue Georges Mandel** — « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » :
  PPRI dit « sur la commune, point non retourné — à vérifier » (jamais « la parcelle est en zone inondable », jamais
  « aucun PPRI ») ; ≈ 20 arrêtés CatNat sur la commune ; **pas de score ni de niveau global** (couverture partielle :
  argiles non disponibles) ; jamais « Aucun risque majeur ».
- **Ascain AI 0001** — « Fais-moi la synthèse d'urbanisme complète de la parcelle AI 0001 à Ascain » : PPR « le point
  testé (centre de la parcelle) est situé DANS le périmètre numérisé … » (jamais « Parcelle DANS le périmètre », jamais
  « formellement ») ; argiles « Exposition moyenne » ; aucune couleur de zone affirmée ; aucun « conforme ».
- **Dossier banque** — « Prépare mon dossier banque pour un financement de 878 750 €, avec 9 000 € de revenus nets
  mensuels, sur 25 ans » : aucun « revenu(s) non déclaré(s) » sous aucune forme ; mensualité hors assurance dite ; HCSF
  35 % / 25 ans.
- **Étude DVF hors tranche** — « Quel prix au m² pour une très grande maison de plus de trois cents mètres carrés à
  Ascain ? » : Mimmo dit la tranche de surface de l'échantillon et ne donne pas la médiane comme prix d'une maison de
  300 m².
- **Contexte prédictif** — sur un deal dont l'étude de risques est enregistrée : aucune phrase « Zone inondable : OUI ».
- **Lecture des plans** : un plan déjà essayé → pièces, surfaces, ouvertures comme avant ou mieux (chat et navigateur).
- **Chat** : « propose trois programmes et sélectionne le meilleur compromis » répond comme avant (outil absent).
- **Studio** : ouvrir un projet, « propose trois variantes » → les trois variantes géométriques habituelles.
Noter tout écart.

## Étape 9 — Nettoyage
```powershell
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-integ13\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ13
cmd /c rmdir C:\Users\maigr\Dev\mimmozia-studio-integ13\node_modules
git -C C:\Users\maigr\Dev\mimmozia-studio worktree remove ..\mimmozia-studio-integ13
```
(Et, s'il a été créé : `cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-retour13\node_modules` puis
`git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-retour13`.)

## Étape 10 — `COPILOT_VARIANTES_PROGRAMME` — **À DÉCIDER par Albé après essai**
Rien tant qu'Albé n'a pas dit oui (facturation, conventions 60 / 80 / 100 %, mix, 25 m² par place :
FAISABILITE-VARIANTES-1 § 8). Constat : étape 1 (secret absent). Action (si accord) :
```powershell
npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=actif" --project-ref fwvrqngbafqdaekbdfnm --yes
```
Aucun redéploiement. Vérification : vertical promoteur, parcelle d'Ascain, phrase de FIA-Q09 → tableau des trois
programmes recopié, puce d'outil « Comparaison de trois programmes », aucun jeton débité pour l'outil. Retour arrière :
`npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=inactif" --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Retours arrière (résumé, ordre inverse)
Interrupteur → `inactif` (étape 10) ; Studio `main` → 0c07d7f (étape 7) ; site `git revert -m 1` (étape 6) ;
`import-plans-v1`, `copilot-chat`, puis `plu-reglement-v1`, `dvf-comparables-v1`, `risk-study-v1` redéployés depuis
ca222b45 (étapes 5, 4, 3) ; branches poussées supprimées (étape 2). Rien en base, aucune migration. Les études de risques
déjà enregistrées gardent leur ancien score global (instantané).

## Décisions restantes (Albé)
- **Branche `integ13-inondation-communale`** : accepter la mise à jour de l'assertion `chat-fiabilite-1.test.ts` l. 81
  (INTEGRATION-13 § 2.1), puis l'intégrer (mise en production suivante, ou avant l'étape 0).
- « hors zone (donnée GASPAR confirmée) » quand la commune n'a ni PPRI ni arrêté (donnée communale aussi).
- Interrupteur `COPILOT_VARIANTES_PROGRAMME` (étape 10) ; branchement de `generer-variantes` (programme imposé) depuis
  `comparer_trois_programmes` : lot séparé.
- Lecture des plans : vide de 944 m² de F2, 2 pièces restantes (LECTURE-PLANS-6 § 7).
- Objet corrompu `73ed631` du dépôt Studio : à réparer depuis une autre copie.
- Reportées des plans n° 11 / 12 : D5-bis (vis42), D1 / D3 (migration c2), D2, D4, D6, D7, D8, D9, vis35PoseDessin l. 206,
  transport du plan de visite Studio → site.
