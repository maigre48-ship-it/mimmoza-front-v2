# PLAN DE MISE EN PRODUCTION n° 10 — site `mpp-integration-10`, Studio `mpp-integration-10` (3df9e9c)

**À jouer APRÈS le plan n° 9** (supposé appliqué : site `main` = 3011492e, Studio `main` = 8cf2e7e). Contenu : le travail
« c2 » — Studio `c2-chaine-4` (version des plans vérifiée dans les rendus, pièces du dessin construites par Unreal,
images périmées refusées, plafonds/planchers, zinc au catalogue, repères PMR par défaut, escalier hélicoïdal en coupe, IFC
avec quantités, plan de visite validé jusqu'au worker, caméras intérieures du film) ; site `c2-site-chaine-2` (film
automatique simulé, DPGF complète « prix à renseigner », écran DPGF, quantitatif reçu du Studio, travaux par lot dans le
bilan programme, plan de visite en option, migration PRÉPARÉE). Détail : `INTEGRATION-10-journal.md`.

Chaque étape : **CONSTAT** en lecture seule d'abord ; l'action seulement si le constat la demande ; vérification ;
retour arrière. S'arrêter après n'importe quelle étape laisse la production cohérente.
Règles : rien n'est poussé, déployé, migré ni posé sans l'accord d'Albé. Supabase : `fwvrqngbafqdaekbdfnm`.
**CLI Supabase 3.5** : `functions deploy … --yes`, **sans redirection de sortie** ; un `TransportError` = relancer la
même commande telle quelle. Secrets toujours `"NOM=valeur"` **entre guillemets**, avec `--yes` (aucun secret nouveau
dans ce plan). **Jamais `npx supabase db push`** : la migration c2 est dans `supabase/migrations/` mais NON appliquée ;
elle passe, si Albé le décide, par l'éditeur SQL (étape 3, « À DÉCIDER »). **RunPod reste ÉTEINT.**

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees (fins de ligne du dépôt conservées) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-10
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ10 mpp-integration-10
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ10\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-10
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ10 mpp-integration-10
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ10\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 10 : plan de mise en production n° 10 » ; Studio 3df9e9c « Intégration 10 (Studio) :
fusion c2-chaine-4… ». Si `worktree list` montre déjà le dossier, ne pas le recréer.
Retour arrière : `cmd /c rmdir <dossier>\node_modules` (la jonction seulement) puis `git worktree remove <dossier>`.

0.2 Site — tests et compilation complets (VM : front 231 fichiers, 1 635 réussis, 0 échec ; serveur 222 fichiers,
1 604 réussis + les 16 échecs d'environnement connus) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ10
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test
npx tsc -b
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts supabase/functions/_shared/finance/bilan/programme.test.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
git status --short
```
Attendu : `npm test` vert ; `tsc -b` sans erreur (NON fait dans la VM) ; 17, 11, 11, 7, 4, 14 — 0 échec ; tsc du chat 0 ;
`git status` sans fichier `__golden__` modifié.

0.3 Studio — compilation et tests complets (NON faits dans la VM) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ10
npm run build:server
npx tsc -b
npx vitest run tests/chaine4Branchements.test.ts tests/ifc1IfcComplet.test.ts tests/plansArchi3Complements.test.ts tests/visite3PlanValide.test.ts tests/importPlans tests/cloudRenderCompilateur.test.ts tests/cloudRenderWorker.test.ts
npx vitest run
```
Attendu : ciblés verts (ifc1 : 1 ignoré si ifcopenshell absent). `vitest run` complet : seuls les échecs connus
(journal § 5 : filmAutoInterface 2, vis63FilmToutesLesPieces 1, vis54AmenagementExterieur 1, interiorNaturalLanguage 1,
etapeInterieur 2, cloudRenderSecrets 2, vueEtageLisible 1, et dans `tests/worker` briefFormes, interieursImage,
privatifs, vis35PoseDessin, vis39TemoinFormeLibre, vis42PaquetPassages). Tout autre échec : s'arrêter.

0.4 Copies Studio → site (constat) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ10
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ10 --verifier
```
Attendu (VM) : **1 écart**, `catalogueCommandesStudio.json` (+ son empreinte) = commande `montrer-plan-visite` ajoutée par
c2, NON recopiée tant qu'Albé n'a pas tranché (D2). Tout autre écart : s'arrêter.

## Étape 1 — CONSTAT de la production (lecture seule)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = 3011492e ; Studio `main` = 8cf2e7e ; `copilot-chat` à la version du plan n° 9. Si l'un
diffère : s'arrêter et le dire (le plan suppose le n° 9 appliqué). Dans l'éditeur SQL (lecture seule) :
```sql
select pg_get_functiondef('public._studio_job_options_valides(text, jsonb)'::regprocedure) ilike '%version_plans%' as c2_deja_appliquee;
```
Attendu : `false` (migration c2 non appliquée). Si la signature diffère, lire d'abord
`\df public._studio_job_options_valides` dans l'éditeur ; ne rien modifier.

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-10
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-10
```
Retour arrière : `git push origin --delete mpp-integration-10` (dans chaque dépôt).

## Étape 3 — Migration c2 — **À DÉCIDER** (rien sans l'accord explicite d'Albé ; sinon sauter l'étape)
Fichier : `supabase/migrations/20261204120000_c2_options_chaine_rendus.sql`. Effet : recrée
`public._studio_job_options_valides` (version VIS-82) en ACCEPTANT en plus `version_plans`, `version_maquette`
(`^pd1-[0-9a-f]{12}$`), `sequence_film` (film) et `plan_visite` (visite 360°). Aucun travail existant n'est refusé.
Sans elle, rien ne casse : le site n'envoie pas ces clés tant que `CHAINE_RENDUS_OPTIONS_ACTIVES = false`.
Constat : étape 1 (`c2_deja_appliquee = false`). Action (si accord) : coller le fichier dans l'éditeur SQL, exécuter.
Vérification : la requête de l'étape 1 rend `true`. Retour arrière : D'ABORD s'assurer que l'interrupteur est à `false`
dans le site en production, PUIS exécuter `supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql`
(remet la fonction VIS-82 à l'identique).

## Étape 4 — `copilot-chat` (contient `_shared/finance/bilan/programme.ts` modifié par c2 : travaux par lot)
Constat : étape 1. Aucune autre fonction Edge n'est concernée par c2 (contrôlé dans la VM).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ10
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,808 Mo (VM : 3 807 892 o), code 0. Vérification : VERSION augmentée ; un message simple
dans le chat répond ; une demande de bilan programme répond comme avant. Retour arrière : les trois mêmes commandes depuis
le worktree du plan n° 9 (ou un worktree de 3011492e).

## Étape 5 — Site : fusionner dans `main` (Vercel déploie) — APRÈS l'étape 4
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git log --oneline -1
git merge --no-ff mpp-integration-10 -m "Mise en production 10 : DPGF complète, film automatique simulé, version des plans dans la chaîne des rendus (options éteintes)"
git push origin main
```
`git log --oneline -1` doit montrer 3011492e (sinon s'arrêter). Vérification : déploiement Vercel « Ready » ; dans
l'Espace 3D, la feuille Image montre « Consigne pour l'IA » puis la ligne de version des plans ; l'écran DPGF affiche
« prix à renseigner », jamais 0. Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 6 — Studio : `main` en avance rapide 8cf2e7e → 3df9e9c
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git fetch . mpp-integration-10:main
git log --oneline -1 main
git push origin main
```
`git fetch . x:main` refuse tout ce qui n'est pas une avance rapide (si `main` est la branche extraite :
`git checkout mpp-integration-10` d'abord). Puis `npm run build:server` dans le dossier du Studio avant de relancer le
Studio et le worker local (`LANCER-WORKER.bat`). Retour arrière (accord d'Albé) : `git branch -f main 8cf2e7e` puis
`git push --force-with-lease origin main`.

## Étape 7 — Essais réels (options c2 encore éteintes)
Studio : dessiner la maison hexagonale, produire le dossier de plans, lancer des images → pas de « Version non
vérifiée » ; modifier le dessin sans refaire les plans → images refusées (périmées) avec la raison. IFC : export avec
quantités. Site : écran DPGF (« prix à renseigner »), bilan programme avec travaux par lot, film automatique (simulé).
Noter tout écart ; aucun réglage ne change pendant l'essai.

## Étape 8 — Nettoyage
```powershell
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-integ10\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ10
cmd /c rmdir C:\Users\maigr\Dev\mimmozia-studio-integ10\node_modules
git -C C:\Users\maigr\Dev\mimmozia-studio worktree remove ..\mimmozia-studio-integ10
```

## Retours arrière (résumé, ordre inverse)
Studio `main` → 8cf2e7e (étape 6) ; site `git revert -m 1` (étape 5) ; `copilot-chat` redéployé depuis 3011492e
(étape 4) ; migration : interrupteur à `false` PUIS fichier de `migrations_rollback/` (étape 3) ; branches poussées
supprimées (étape 2).

## Décisions c2 en attente (Albé)
- **D1 — Migration c2** (étape 3) : appliquer ou non `20261204120000_c2_options_chaine_rendus.sql`.
- **D2 — Commande « montrer-plan-visite »** : la 176ᵉ commande du catalogue du Studio (lecture seule, `chat: false`). La
  recopier au site change une phrase vue par le modèle (« 175 » → « 176 commandes ») : il faut alors l'accord pour mettre
  à jour l'assertion 175 de `_shared/registre/registre.test.ts` et régénérer les goldens registre / urbanisme /
  mission-carte (`MAJ_GOLDEN=1`). Et décider si elle entre au catalogue du pont du chat (VISITE-3 § 6).
- **D3 — `CHAINE_RENDUS_OPTIONS_ACTIVES`** (`src/lib/studio/chaineRendus/optionsChaine.ts`, constante du code, pas un
  secret) : passer à `true` seulement après D1, en adaptant les deux assertions `false` des tests de ces lots
  (siteChaine1 n° 6, siteChaine2 n° 5) ; puis brancher `copilot-chat` (SITE-CHAINE-1 § 7). Retour : `false` d'abord.
- **D4 — Fenêtres ajoutées au rendu** (GEOMETRIE-1) : les façades nues reçoivent des fenêtres pour le rendu, montrées
  aussi dans la 3D (décision du 03/12) ; reste à confirmer l'effet sur les plans et l'IFC (non ajoutées là).
- **D5 — vis42PaquetPassages** (l. 106) : le test compare au dessin BRUT alors que la racine publiée porte fenêtres
  ajoutées et kit ; aucune correction de code ne le fait passer sans changer le test (GEOMETRIE-1) : autoriser ou non.
- **D6 — Style de façade** (kit de façade VIS-65, `src/core/kitFacade`, appliqué à la racine publiée) : décision listée
  par la synthèse c2 ; son détail n'est pas repris dans les journaux lus pour cette intégration — à préciser par Albé.
- **D7 — Quantités estimées dans la DPGF** (BIM-CHIFFRAGE-3) : une quantité « estimée » par le métré n'est pas
  modifiable dans le site (comme la mesurée) : garder ou permettre la saisie.
- **D8 — Valeurs PMR manquantes** (PLANS-ARCHI-3 § 7) : valeurs de règles absentes, à fournir avec leur source.
- **D9 — Pièces nues dans les vues intérieures** (CHAINE-3 § 7) : brancher les pièces sans meubles ou attendre.
- Hors c2, rappel : vis35PoseDessin l. 206 (décision déjà demandée par GEOMETRIE-1) ; transport du plan de visite
  Studio → site (SITE-CHAINE-2 § 2.3).
