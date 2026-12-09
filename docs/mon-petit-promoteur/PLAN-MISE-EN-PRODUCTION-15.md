# Plan de mise en production n° 15 (08/12/2026 ; mis à jour le 08/12 par INTÉGRATION-15b : LECTURE-PLANS-7, TSC-CHAINE3-1)

Branches : site `mpp-integration-15` (dépôt `mimmoza-front-v2`) = commit « Intégration 15b : … » (parent **19b72649**
LECTURE-PLANS-7), Studio `mpp-integration-15` = **2ba262a** (dépôt `mimmozia-studio` ; parents 5d69430 LECTURE-PLANS-7
et 69a48a8 TSC-CHAINE3-1). Journal : `docs/mon-petit-promoteur/INTEGRATION-15-journal.md` (§ 7 à 11 pour la mise à jour).
Contenu : FACADE-PMR-1 à 4 (style de façade du brief dans la 3D du Studio — D6 ; habillage gardé si le style est inconnu —
D2 ; valeurs PMR sourcées sur Légifrance ; unité de vie au niveau d'accès MI-4 et porte d'entrée L-4 évaluées sur les
maisons ; usage de la maison choisi sur le site, masqué hors maison, envoyé au Studio hors pd1) et ALLÈGEMENT-CHAT-1
(copie compacte de `copilot-chat` : 3 967 831 → 3 177 812 o).
**Ajouts 15b** : LECTURE-PLANS-7 (lecture des plans : les toitures des volumes plus bas, marquées « RDC », « R+1 »…, sont
retirées du contour et de l'emprise d'un plan d'étage ; incertitude mineure « volume inférieur ») et TSC-CHAINE3-1
(`npx tsc -b` du Studio : erreur TS2345 de `tests/chaine3PiecesDessin.test.ts` l. 33 corrigée, typage seulement).
**Paquet `importPlans.mjs` PÉRIMÉ corrigé** : le paquet versionné à 3abe92a (et copié dans le site) était encore celui de
LECTURE-PLANS-6 (sha256 `10e8e708…`), SANS les règles PMR de FACADE-PMR-1 à 4 (UV-7 / UV-7b, L-4, UV-14, MI-4,
`SOURCES_PMR`). Le nouveau paquet (2 970 778 o, sha256 `bfc08c8a…`) contient LES DEUX : les règles PMR partent donc
AUSSI en production par `import-plans-v1` (et par le Worker de lecture du navigateur, avec le site).

**Prérequis** : la mise en production n° 14 est **terminée** (site `main` = fusion de `mpp-integration-14`, Studio `main`
= 060c254). Ne pas commencer avant.
**Règles** : déploiements `--yes`, sortie NON redirigée ; s'arrêter au premier écart avec l'attendu. **Aucune migration**
dans ce plan. Fonctions redéployées : `copilot-chat` (copie compacte) et **`import-plans-v1`** (nouveau paquet) — et
aucune autre (graphe des imports, journal § 9). Aucune dépense nouvelle (ni Fly.io, ni Stripe) ; RunPod reste éteint.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Node et worktrees :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-15
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ15 mpp-integration-15
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ15\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-15
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ15 mpp-integration-15
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ15\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : `node --version` **v22.18 ou plus** (sinon s'arrêter : la nouvelle copie ne peut pas être générée) ; site en tête
« Intégration 15b : LECTURE-PLANS-7 et TSC-CHAINE3-1 … » (parent 19b72649) ; Studio **2ba262a**. Si `worktree list` montre déjà un dossier, ne pas le
recréer. Retour arrière : `cmd /c rmdir <dossier>\node_modules` puis `git worktree remove <dossier>`.

0.2 Site — tests, compilation, banc, copie. **`npm test` est à lancer ICI** (dans la VM, l'esbuild du dépôt est le binaire
Windows ; seuls les fichiers touchés y ont été lancés : 65/65).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ15
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ15.txt
"npm test : code $LASTEXITCODE"
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ15.txt
"tsc -b : code $LASTEXITCODE"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/styleFacadeStudio.test.ts src/spaces/copilot/studio3d/usageMaisonStudio.test.ts src/spaces/copilot/studio3d/usageMaisonDessinMaison.test.ts src/lib/studio/vis57HabillageProjet.test.ts src/spaces/copilot/accueil/accueil.test.ts src/spaces/copilot/studio3d/missionPreparation3D.test.ts
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts supabase/functions/copilot-chat/allegement-deploiement.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
git status --short
```
Attendu : `npm test` code 0 (aucun « not ok » dans `tests-integ15.txt`) ; `tsc -b` code 0, aucun « error TS » (NON fait
dans la VM) ; front ciblé 6 + 6 + 4 + 9 + 4 + 21 = **50/50** ; goldens **17, 11, 11, 4, 10** (aucune régénération) ;
puis **5, 2, 5, 4, 5** ; `fiabilite.test.ts` **5/5** ; banc « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** »,
seul rouge **FIA-A06**, « 0 régression(s) » ; tsc du chat sans sortie ; copie « **212 fichiers, ≈ 3 177 812 octets** »
(quelques octets d'écart possibles selon la version de Node) ; `taille-fonction` sans ÉCHEC ; `--verifier` « **0 écart** » ;
`git status` vide (`supabase/.deploiement/` est ignoré). Sinon s'arrêter.

0.3 Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ15
npm run build:server
npx vitest run tests/worker
npx vitest run tests/facadePmr1Pmr.test.ts tests/facadePmr2Pmr.test.ts tests/facadePmr3Pmr.test.ts tests/facadePmr3Usage.test.ts tests/facadePmr1StyleBrief.test.ts
npx vitest run tests/filmVisite2PassageAuNu.test.ts tests/filmVisite2FenetresAjoutees.test.ts tests/vis42CoquePassages.test.ts
python -m unittest unreal/tests/test_vis42_passages.py unreal/tests/test_film_visite2_pieces_nues.py
npx vitest run tests/importPlans/lecturePlans7.test.ts tests/importPlans/lecturePlans4.test.ts tests/importPlans/lecturePlans5.test.ts tests/importPlans/lecturePlans6.test.ts
npx vitest run tests/chaine3PiecesDessin.test.ts
node scripts\paquet-import-plans.mjs --verifier
"paquet : code $LASTEXITCODE"
node scripts\generer-catalogue-commandes.mjs --verifier
npx tsc -b
"tsc -b : code $LASTEXITCODE"
```
Attendu (VM) : LECTURE-PLANS-7 **10/10** + LECTURE-PLANS-4/5/6 **21/21** (= 31/31) ; `chaine3PiecesDessin` **3/3** ;
paquet « **paquet à jour : paquets/importPlans/importPlans.mjs (2970778 octets, 455 modules, sha256 bfc08c8ace0b…)** »,
code 0 (« PAQUET PÉRIMÉ » = s'arrêter : c'est l'ancien paquet) ; `tsc -b` **code 0**, aucun « error TS » (l'erreur
TS2345 de `tests/chaine3PiecesDessin.test.ts` l. 33 est corrigée par TSC-CHAINE3-1 ; `tsc -b` ENTIER non mesurable dans
la VM — trop lent sur le montage Windows — mais `tsc` ciblé sur ce test, `lecturePlans7` et `analyser.ts` (481 fichiers
hors node_modules) : 0 erreur) ; `tests/worker` **401 / 406**, 5 échecs connus (briefFormes l. 104, interieursImage l. 128, privatifs l. 126,
vis35PoseDessin l. 206, vis39TemoinFormeLibre l. 33 ; facadePmr2StyleInconnu 4/4 compris) ; FACADE-PMR **6 + 3 + 6 + 8 + 8 = 31/31**
(dont les pd1 `pd1-d5ddd50aa27c` maison basque et `pd1-390c47039187` maison hexagonale) ; **18/18** ; Python **19/19** ;
`generer-catalogue-commandes --verifier` code 0 (NON fait dans la VM). Le `--verifier` du paquet n'est juste que dans un
worktree dont `node_modules` est une jonction vers `C:\Users\maigr\Dev\mimmozia-studio\node_modules` (les commentaires
de chemin du paquet sont `../mimmozia-studio/node_modules/…`) : c'est le cas de `mimmozia-studio-integ15` (0.1).

0.4 Copies Studio → site :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ15
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ15 --verifier
```
Attendu : **0 écart** (41 fichiers suivis, 20 entrées ; `importPlans.mjs` du site = sha256 `bfc08c8a…`, EMPREINTES
commitStudio 07da510). Tout écart : s'arrêter.

0.5 Préparer d'avance le RETOUR ARRIÈRE de `copilot-chat` (ancienne copie, ancien script) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour14 mpp-integration-14
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour14\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour14
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
```
Attendu : tête **43563849** ; copie « **228 fichiers, 3 967 831 octets** » ; `taille-fonction` sans ÉCHEC. Ce dossier reste
en place jusqu'à la fin de l'étape 6 (il ne sert que si l'essai du chat échoue). Il sert AUSSI au retour arrière de
`import-plans-v1` : il porte le paquet de LECTURE-PLANS-6 (sha256 `10e8e708…`, celui déployé par la n° 13) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour14
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
```
Attendu : « **14 fichiers téléversés, 3195871 octets** », code 0.

## Étape 1 — CONSTAT de la production (lecture seule)
La production attendue est l'état d'APRÈS la mise en production n° 14.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git rev-parse origin/main^1 origin/main^2
git diff --stat mpp-integration-14 origin/main
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch origin
git log --oneline -1 main
git log --oneline -1 origin/main
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = commit « Mise en production 14 : … » dont les parents sont
**3a1bc1c5d92206a4b9d972745a13027c49173a88** et **43563849734818cfe83c0ca158b01b4672f6c90d** ; `git diff --stat` **vide** ;
Studio `main` et `origin/main` = **060c254** ; `copilot-chat` et `import-plans-v1` présentes (noter leurs deux VERSIONS). Sinon s'arrêter (la n° 14 n'est
pas finie, ou `main` a reçu autre chose : demander avant de continuer).

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-15
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-15
```
Retour arrière : `git push origin --delete mpp-integration-15` (dans chaque dépôt).

## Étape 3 — Site (Vercel)
Ordre libre avec l'étape 4 (aucune fonction ne lit les fichiers du site modifiés) ; le site d'abord par habitude.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-15 -m "Mise en production 15 : style de façade du brief et usage de la maison envoyés au Studio (choix masqué hors maison), copie de déploiement du chat allégée, lecture des plans LECTURE-PLANS-7 (toitures des volumes plus bas hors emprise) et paquet importPlans à jour (règles PMR)"
git push origin main
```
`git log --oneline -1` doit montrer la fusion « Mise en production 14 : … » (étape 1) avant la fusion. Conflit :
`git merge --abort` et s'arrêter. Vérifier Vercel « Ready ».
**Worker de lecture dans le navigateur** : `src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts` importe le MÊME
paquet (`supabase/functions/_shared/importPlans/importPlans.mjs`) ; il reçoit le nouveau paquet (LECTURE-PLANS-7 + règles
PMR) par ce déploiement Vercel du site, sans autre geste. C'est lui qui lit les grosses planches (plus de 10 Mo) sur
l'appareil du client ; `import-plans-v1` revalide ensuite le résultat avec SON paquet : les deux doivent être à jour
ensemble (étape 4 aussitôt après).
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 4 — Fonction `copilot-chat` par la NOUVELLE copie compacte (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, sur `main` à jour)
Fonctions à redéployer (graphe des imports relatifs depuis chaque `index.ts`, calculé dans la VM) : **`copilot-chat`**
(ici) et **`import-plans-v1`** (4 bis, nouveau paquet). `copilot-chat` : son code ne change pas ; seule la copie téléversée
change (types effacés, espaces resserrés : 212 fichiers, ≈ 3 177 812 o au lieu de 228 fichiers, 3 967 831 o) ; taille
INCHANGÉE par LECTURE-PLANS-7 (elle n'importe pas le paquet ; mesurée sur la tête 15b : 3 177 812 o, marge 822 188 o).
Aucune autre fonction n'atteint un fichier modifié.
**Cette copie n'a JAMAIS tourné dans Deno réel** : essai immédiat ci-dessous.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
node --version
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : Node ≥ v22.18 ; « 212 fichiers » ≈ 3 177 812 o ; déploiement terminé ; VERSION de `copilot-chat` augmentée de 1.
`TransportError` → relancer la dernière commande telle quelle.

**Essai du chat, AUSSITÔT** (connecté, deux nouvelles conversations) :
1. « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » → réponse complète avec la carte Risques (et PPR),
   mesurée au point de la parcelle, comme après la n° 14.
2. « Quel est le prix au m² des appartements vendus ces dernières années autour du 10 rue de Paris à Montreuil (DVF) ? »
   → étude DVF avec ventes, tranche de surface et distances mesurées depuis la parcelle, sources citées.
Échec = message d'erreur dans le chat, réponse vide, chargement sans fin, ou dans Supabase (Dashboard → Edge Functions →
copilot-chat → Logs) une ligne « BOOT_ERROR », « worker boot error », « SyntaxError », « is not defined » ou « Cannot find module ».
→ **retour arrière immédiat** :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour14
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
(tête 43563849, copie de l'ancien script « 228 fichiers, 3 967 831 octets ») ; refaire les deux questions ; noter l'erreur
vue dans les journaux pour l'agent suivant. Le site et le Studio n'ont pas à être retirés pour autant.

### 4 bis — `import-plans-v1` (nouveau paquet : LECTURE-PLANS-7 + règles PMR de FACADE-PMR), AUSSITÔT après le site
Graphe des imports relatifs depuis chaque `supabase/functions/*/index.ts` (159 dossiers, calculé dans la VM sur la tête
15b) : **seule `import-plans-v1`** atteint `_shared/importPlans/importPlans.mjs` (`import-plans-v1/index.ts` l. 17).
`relire-plan-v1` ne l'importe pas ; `copilot-chat` ne le cite qu'en commentaire (`agent/outil-analyser-plan.ts`) et
dans un test. Aucune autre fonction n'est à redéployer.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : `main` = la fusion « Mise en production 15 : … » ; « **14 fichiers téléversés, 3209245 octets** » (3,209 Mo ;
avant 3 195 871 o ; marge 790 755 o sous 4 000 000), code 0 ; déploiement terminé ; **VERSION de `import-plans-v1`
augmentée de 1** (comparer avec l'étape 1), celle de `copilot-chat` inchangée depuis l'étape 4.
`TransportError` → relancer la dernière commande telle quelle.
Retour arrière : 
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour14
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
```
(paquet de LECTURE-PLANS-6, 3 195 871 o ; le Worker du navigateur garde alors le nouveau paquet tant que le site n'est pas
retiré : sans gravité, l'emprise lue serait simplement recalculée par l'ancien paquet côté serveur.)

### Le « service moteur » (Studio `services/moteur`) — RIEN à faire dans ce plan
LECTURE-PLANS-7 § 6 le dit « à relancer ». Ce que c'est : un **processus Node du Studio** (`services/moteur`, dépôt
`mimmozia-studio`, lot T1.5), qui prend dans la file Supabase `moteur_jobs` les travaux lourds (lecture d'un PDF de plus
de 10 Mo ou de plus de 512 Ko de dessin quand le navigateur ne l'a pas lu, R+4, chiffrage, IFC) avec un compte EXÉCUTANT
(clé publique, jamais `service_role`). Il est prévu pour tourner **sur le PC d'Albé** (tâche planifiée Windows « Mimmoza
Service Moteur », `DEMARRER-MOTEUR.ps1` / `INSTALLER-TACHE-MOTEUR.ps1`), pas sur Fly.io ni RunPod (un `Dockerfile` et un
`fly.toml.exemple` existent, NON utilisés : Fly.io est une dépense, interdite avant le lancement). Il lit le paquet du
Studio (`paquets/importPlans/importPlans.mjs`) au démarrage.
**État constaté (08/12, depuis la VM)** : aucun `services\moteur\.env` dans aucun dossier `mimmozia-studio*` ; le seul
journal (`mimmozia-studio-moteur\output\moteur\logs\moteur-20261201.log`) est un **essai fictif** du 01/12 ; le
dossier `mimmozia-studio-moteur` est un ancien worktree détaché. → **Le service moteur n'est pas en production** ; il n'y
a rien à redéployer. (La VM ne voit pas les tâches planifiées : Albé peut confirmer par
`Get-ScheduledTask -TaskName 'Mimmoza Service Moteur' -ErrorAction SilentlyContinue | Format-List TaskName,State`
— aucune sortie = pas de tâche.) S'il était un jour installé, il suffirait de le redémarrer sur un Studio à jour
(`DEMARRER-MOTEUR.ps1 -Empaqueter`) pour qu'il lise le nouveau paquet.

## Étape 5 — Studio : `main` en avance rapide 060c254 → 2ba262a
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git merge-base --is-ancestor main mpp-integration-15; "avance rapide possible : code $LASTEXITCODE (0 attendu)"
git fetch . mpp-integration-15:main
git log --oneline -1 main
git push origin main
npm run build:server
```
Attendu : `main` 060c254 avant, **2ba262a** après (2ba262a descend de 060c254 par ses deux parents : avance rapide). Si `main` est la branche extraite, `git fetch . x:main` refuse :
extraire d'abord une autre branche (le montage est sur une branche d'agent : la laisser). **pd1 inchangée** (maison basque
`pd1-d5ddd50aa27c`, maison hexagonale `pd1-390c47039187`) : aucun dossier de plans à refaire pour la version ; mais un
dossier de plans DÉJÀ généré ne montre pas L-4 / MI-4 : le régénérer pour les voir.
Retour arrière : `git branch -f main 060c254` puis `git push --force-with-lease origin main`, puis `npm run build:server`.

## Étape 6 — Essais réels (connecté, une fois chacun)
1. **D6, style de façade du brief dans la 3D** : sur un projet dessiné, « Habiller le projet » → thème Matières →
   « béton brut », puis « Voir en 3D ». Le message de pose du Studio dit « Façade : style « béton brut » du brief, le même
   que pour les images, le film et la visite. » et la façade 3D est en béton brut.
2. **Usage de la maison** : dessiner une maison dans le chat, « Reproduire en 3D », ouvrir « Habiller le projet » → le
   groupe « Usage de la maison » est **visible** (« Vente ou location » par défaut pour un projet de promoteur).
   Dans une conversation dont le dessin est un immeuble (collectif), ou sans dessin → groupe **absent** ; « Voir en 3D »
   sur l'immeuble : le message reçu par le Studio ne contient pas `usageMaison`.
3. **Planche PMR d'une maison** : « Voir en 3D » sur la maison, puis dossier de plans avec repères PMR → planche A-PMR :
   - **L-4** (porte d'entrée, côté intérieur) évaluée : maison basque « place présente » (1,20 × 2,20, côté Séjour) ;
     maison hexagonale « pas de place » (face oblique, 0,77 m libres pour 2,20 m) — comportement voulu ;
   - **MI-4** (unité de vie au niveau d'accès) : « Vente ou location » → manque dit (maison basque : pas de chambre ni de
     salle d'eau au niveau d'accès, « exigence non satisfaite sur le plan ») ; « Usage propre » → « exemptée
     (CCH R.162-5) » ; maison hexagonale : complète ;
   - collectif : planche inchangée, pas de MI-4.
4. **LECTURE-PLANS-7 — relecture d'un plan d'étage (F2, R+2 au 1/200)** : depuis le site, nouvelle conversation, joindre
   le panneau F2 (`C:\Users\maigr\Dev\plans-test\`, plan de tiers : ne JAMAIS le mettre dans un dépôt) et demander la
   lecture du plan. La planche (plus de 10 Mo) est lue dans le navigateur (Worker) puis revalidée par `import-plans-v1`.
   Attendu : emprise / contour extérieur du R+2 ≈ **3 454 m²** (et NON plus 4 685 m²) ; parmi les incertitudes, une
   incertitude MINEURE « volume inférieur » (`inc-volume-inferieur-…`) : « 2 zone(s) marquée(s) d'un autre niveau (« R+1 »,
   « RDC » …) … toiture d'un volume plus bas, exclue de l'emprise du R+2 (contour 4685 → 3454 m²) ; 3 nom(s) de local
   sans surface … écarté(s) » ; la rotonde « RDC (double hauteur) » reste DANS l'emprise (elle porte une terrasse
   étiquetée — décision d'Albé du 08/12). Si le chat répond « En file … PC moteur », le plan est parti vers le service
   moteur, qui n'est pas en service : essai non concluant (relancer depuis un navigateur de bureau récent), pas un échec
   de LECTURE-PLANS-7. Échec (4 685 m² ou pas d'incertitude « volume inférieur ») : vérifier les VERSIONS (étape 4 bis) et
   Vercel « Ready », puis retour arrière d'`import-plans-v1` si besoin.
5. **Règles PMR par `import-plans-v1`** : un plan déjà connu joint au chat est lu comme avant (mêmes pièces, même échelle).
6. Refaire une question au chat le LENDEMAIN (copie allégée en service depuis 24 h) et parcourir les journaux de
   `copilot-chat` : aucune erreur nouvelle. Ensuite seulement, supprimer `..\mimmoza-front-v2-retour14` (Ménage).

## Retours arrière (ordre inverse)
Studio : `main` sur 060c254 ; `import-plans-v1` : depuis `..\mimmoza-front-v2-retour14` (étape 4 bis) ; `copilot-chat` :
ancienne copie depuis `..\mimmoza-front-v2-retour14` (étape 4) ; site : `git revert -m 1` de la fusion. Aucune migration,
aucun secret.

## Ménage
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-integ15\node_modules
git worktree remove ..\mimmoza-front-v2-integ15
cmd /c rmdir ..\mimmoza-front-v2-retour14\node_modules
git worktree remove ..\mimmoza-front-v2-retour14
cd C:\Users\maigr\Dev\mimmozia-studio
cmd /c rmdir ..\mimmozia-studio-integ15\node_modules
git worktree remove ..\mimmozia-studio-integ15
```
