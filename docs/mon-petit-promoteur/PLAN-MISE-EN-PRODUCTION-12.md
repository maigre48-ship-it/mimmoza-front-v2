# PLAN DE MISE EN PRODUCTION n° 12 — site `mpp-integration-12`, Studio `mpp-integration-12` (9844cac)

**Vient après le plan n° 11** (déjà joué : site `main` = ca222b45, Studio `main` = 0c07d7f). Contenu (détail :
`INTEGRATION-12-journal.md`) :
- **FAISABILITE-VARIANTES-1** : outil `comparer_trois_programmes` (trois programmes chiffrés, comparés et recommandés par
  le code) derrière l'interrupteur **`COPILOT_VARIANTES_PROGRAMME`, qui reste ÉTEINT** : comportement visible du chat
  inchangé tant qu'Albé ne l'a pas allumé (étape 9) ;
- **LECTURE-PLANS-6** (Studio) : règles R6 / R7 de la lecture des plans, nouveau paquet `importPlans.mjs`
  (sha256 `10e8e708…`), recopié dans le site : Edge `import-plans-v1` ET lecture des plans dans le navigateur (Vercel).

Chaque étape : **CONSTAT** en lecture seule d'abord ; l'action seulement si le constat la demande ; vérification ; retour
arrière. S'arrêter après n'importe quelle étape laisse la production cohérente. Rien n'est poussé, déployé, migré ni posé
sans l'accord d'Albé. Supabase : `fwvrqngbafqdaekbdfnm`. **CLI Supabase 3.5** : `functions deploy … --yes`, **sans
redirection de sortie** ; un `TransportError` = relancer la même commande telle quelle. Secrets toujours `"NOM=valeur"`
**entre guillemets**, avec `--yes`. **Jamais `npx supabase db push`** (aucune migration dans ce plan). RunPod reste ÉTEINT.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees (fins de ligne du dépôt conservées) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-12
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ12 mpp-integration-12
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ12\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-12
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ12 mpp-integration-12
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ12\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 12 : journal et plan de mise en production n° 12 » ; Studio **9844cac**
« LECTURE-PLANS-6 : journal … ». Si `worktree list` montre déjà le dossier, ne pas le recréer.
Retour arrière : `cmd /c rmdir <dossier>\node_modules` (la jonction seulement) puis `git worktree remove <dossier>`.

0.2 Site — tests et compilation (VM : front 235 fichiers, 1 660 réussis, 0 échec ; serveur 227 fichiers, 1 646 réussis
+ les 16 échecs d'environnement connus). Les deux longues sorties vont dans un fichier, à relire ensuite :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ12
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ12.txt
"npm test : code $LASTEXITCODE"
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ12.txt
"tsc -b : code $LASTEXITCODE"
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/_shared/registre/registre.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts supabase/functions/copilot-chat/agent/faisabilite-variantes-1.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
git status --short
```
Attendu : `npm test` code 0 (relire `tests-integ12.txt` : aucun « not ok ») ; `tsc -b` code 0 et fichier
`tsc-b-integ12.txt` sans « error TS » (NON fait dans la VM) ; goldens et ciblés 17, 11, 11, 4, 9, 7, 4, 12, 10 — 0 échec ;
import-plans-v1 3, 3, 4, 7, 2 — 0 échec ; tsc du chat 0 ; `git status` vide (aucun `__golden__` ni `registre.json`
modifié). Tout autre résultat : s'arrêter.

0.3 Studio — paquet et lecture des plans (NON fait dans la VM : `--verifier` du paquet) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ12
node scripts\paquet-import-plans.mjs --verifier
npx vitest run tests/importPlans/lecturePlans6.test.ts tests/importPlans/lecturePlans5.test.ts tests/importPlans/lecturePlans4.test.ts tests/importPlans/lecturePlans3.test.ts tests/importPlans/lecturePlans2.test.ts tests/importPlans/relecturePlans2.test.ts tests/importPlans/importPlansLecteur.test.ts tests/importPlans/importPlansReconnaissance.test.ts tests/importPlans/importPlansAllerRetour.test.ts tests/lecturePlan/lecturePlanD7a.test.ts tests/moteur/moteurAnalysePlan.test.ts
```
Attendu : `--verifier` code 0 (paquet identique à sha256 `10e8e708…` ; les commentaires de chemin des `node_modules`
doivent être en `../mimmozia-studio/…`, ce qui est le cas d'un worktree voisin du dépôt) ; vitest vert (le test de
PERFORMANCE de LP-2 peut échouer sous charge, avant comme après : le relancer une fois seul). Si `--verifier` échoue :
s'arrêter et faire examiner (NE PAS régénérer à la main).

0.4 Copies Studio → site (constat) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ12
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ12 --verifier
```
Attendu : **0 écart** (41 fichiers suivis). Tout écart : s'arrêter.

## Étape 1 — CONSTAT de la production (lecture seule)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -3 origin/main
git merge-base --is-ancestor b9d6cb70 origin/main; if ($LASTEXITCODE -eq 0) { "faisabilite-variantes-1 DÉJÀ dans main" } else { "faisabilite-variantes-1 pas dans main" }
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Lire et noter :
- **site** : `origin/main` = **ca222b45** (« Mise en production 11 … »). Toute autre tête : s'arrêter et la faire examiner.
- **Studio** : `main` = **0c07d7f**. Sinon s'arrêter.
- **`copilot-chat`** et **`import-plans-v1`** : VERSION et date notées (servent au retour arrière et à la vérification).
- **Secret `COPILOT_VARIANTES_PROGRAMME`** : attendu ABSENT. S'il est présent avec la valeur `actif` (posé hors plan),
  s'arrêter : le déploiement de l'étape 3 rendrait l'outil visible tout de suite.

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-12
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-12
```
Retour arrière : `git push origin --delete mpp-integration-12` (dans chaque dépôt).

## Étape 3 — `copilot-chat` (copie compacte)
Contient : outil `comparer_trois_programmes` et son câblage, inactifs tant que l'interrupteur est éteint (ni dans
`TOOLS`, ni proposé, ni exécuté, aucune consigne ajoutée : goldens inchangés). Constat : étape 1 (secret absent).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ12
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,852 Mo (VM : 216 fichiers, 3 851 944 o), code 0 ; `TransportError` → relancer la dernière
commande telle quelle. Vérification : `functions list` → VERSION augmentée ; un message simple dans le chat répond ;
une demande « propose trois programmes » répond comme avant (l'outil n'apparaît pas).
Retour arrière : redéployer `copilot-chat` depuis un worktree de `main` d'avant la fusion (ca222b45) avec les trois
mêmes commandes :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour12 ca222b45
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour12\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour12
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```

## Étape 4 — `import-plans-v1` (nouveau paquet de lecture des plans)
Contient : paquet `importPlans.mjs` LECTURE-PLANS-6 (règles R6 / R7 ; `RoomPlugin.ts` de CHAINE-2). Contrat
`mimmoza.plan-reconnu/1` inchangé. Pas de copie compacte pour cette fonction (déploiement direct, comme aux plans 8 et 9).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ12
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : 14 fichiers, ≈ 3,196 Mo (VM : 3 195 871 o), code 0. Vérification : `functions list` → VERSION augmentée ;
joindre un plan connu dans le chat → il est lu comme avant (pièces, surfaces).
Retour arrière : depuis le worktree `..\mimmoza-front-v2-retour12` (ca222b45, étape 3) :
`npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Étape 5 — Site : fusionner dans `main` (Vercel déploie) — APRÈS les étapes 3 et 4
Le site embarque lui aussi le paquet (lecture des plans dans le navigateur, `plans-navigateur/lecturePlan.worker.ts`).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-12 -m "Mise en production 12 : trois programmes comparés (outil éteint), lecture des plans LECTURE-PLANS-6"
git push origin main
```
`git log --oneline -1` doit montrer ca222b45 (sinon s'arrêter). La fusion ne doit pas avoir de conflit (`main` est
l'ancêtre de la branche) ; un conflit : `git merge --abort` et s'arrêter. Vérification : déploiement Vercel « Ready ».
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 6 — Studio : `main` en avance rapide 0c07d7f → 9844cac
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git fetch . mpp-integration-12:main
git log --oneline -1 main
git push origin main
```
`git fetch . x:main` refuse tout ce qui n'est pas une avance rapide (si `main` est la branche extraite :
`git checkout mpp-integration-12` d'abord). Puis `npm run build:server` avant de relancer le Studio et le worker local
(`LANCER-WORKER.bat`). Retour arrière (accord d'Albé) : `git branch -f main 0c07d7f` puis
`git push --force-with-lease origin main`.

## Étape 7 — Essais réels (interrupteur ENCORE éteint ; aucun réglage ne change pendant l'essai)
- **Lecture des plans** : joindre au chat un plan déjà essayé (plan de niveau) → pièces, surfaces et ouvertures comme
  avant ou mieux ; aucune erreur. Le même plan lu dans le navigateur donne le même résultat.
- **Chat** : un message ordinaire, une demande de bilan programme et la phrase « propose trois programmes et sélectionne
  le meilleur compromis » répondent comme avant MEP-12 (l'outil `comparer_trois_programmes` n'apparaît pas).
- **Studio** : ouvrir un projet, importer un plan → lecture normale.
Noter tout écart.

## Étape 8 — Nettoyage
```powershell
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-integ12\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ12
cmd /c rmdir C:\Users\maigr\Dev\mimmozia-studio-integ12\node_modules
git -C C:\Users\maigr\Dev\mimmozia-studio worktree remove ..\mimmozia-studio-integ12
```
(Et, s'il a été créé : `cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-retour12\node_modules` puis
`git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-retour12`.)

## Étape 9 — Allumer `COPILOT_VARIANTES_PROGRAMME` — **À DÉCIDER par Albé après essai**
Rien ici tant qu'Albé n'a pas dit oui. Avant : trancher la facturation (gratuit dans le chat, ou M06 + M13 via la
mission à la carte) et les conventions [H] (60 / 80 / 100 %, mix de typologies, 25 m² par place) —
FAISABILITE-VARIANTES-1 § 8. Constat : étape 1 (secret absent). Action (si accord) :
```powershell
npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=actif" --project-ref fwvrqngbafqdaekbdfnm --yes
```
Aucun redéploiement (lu au démarrage de la fonction). Vérification : vertical promoteur, parcelle d'Ascain, message
« Je souhaite construire une résidence de logements sur cette parcelle. Analyse le marché, étudie les contraintes
d'urbanisme, propose trois programmes et sélectionne celui présentant le meilleur compromis entre rentabilité et
qualité architecturale. » → tableau des trois programmes et recommandation recopiés tels quels, question finale
« Validez-vous la variante … » ; aucun jeton débité pour cet outil. Retour arrière :
`npx supabase secrets set "COPILOT_VARIANTES_PROGRAMME=inactif" --project-ref fwvrqngbafqdaekbdfnm --yes` (toute
valeur autre que « actif » éteint l'outil), sans redéploiement.

## Retours arrière (résumé, ordre inverse)
Interrupteur (si allumé) : `"COPILOT_VARIANTES_PROGRAMME=inactif"` (étape 9) ; Studio `main` → 0c07d7f (étape 6) ;
site `git revert -m 1` (étape 5) ; `import-plans-v1` puis `copilot-chat` redéployés depuis ca222b45 (étapes 4 et 3) ;
branches poussées supprimées (étape 2). Rien en base, aucune migration.

## Décisions restantes (Albé)
- **Interrupteur `COPILOT_VARIANTES_PROGRAMME`** : étape 9, après essai.
- **Facturation de `comparer_trois_programmes`** et conventions [H] (FAISABILITE-VARIANTES-1 § 8).
- **Lecture des plans** : vide de 944 m² du contour extérieur de F2 (« espace extérieur » ?) ; 2 pièces restantes
  (12,8 m², 1,7 m²) sans règle sûre (LECTURE-PLANS-6 § 7).
- Reportées du plan n° 11 : D5-bis (vis42), D1 / D3 (migration c2, plan n° 11 étape 8), D2, D4, D6, D7, D8, D9,
  vis35PoseDessin l. 206, transport du plan de visite Studio → site.
