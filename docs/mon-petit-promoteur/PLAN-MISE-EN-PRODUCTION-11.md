# PLAN DE MISE EN PRODUCTION n° 11 — site `mpp-integration-11`, Studio `mpp-integration-11` (0c07d7f)

**Remplace le plan n° 10 et les consignes de mise en production de 9b** (journaux CHAT-QUALITE-1 et COUVERTURE-1) : ne
pas les jouer en plus. Contenu (détail : `INTEGRATION-11-journal.md`) :
- 9b : CHAT-QUALITE-1 (document = réponse finale seule, dossier banque, relais des champs de risques dans le chat) et
  COUVERTURE-1 (page de couverture du dossier de financement) ;
- c2 (ex-plan 10) : DPGF complète, écran DPGF, film automatique simulé, version des plans, plan de visite validé
  (options ÉTEINTES, migration c2 NON appliquée) ; Studio c2-chaine-4 ;
- risques-4 : code des fonctions de risques DÉJÀ en production (déployées le 07/12 depuis 43d1a0f3) — fusionné pour que
  `main` contienne le code déployé ; **aucun redéploiement** (code identique, contrôlé) ;
- décisions d'Albé du 07/12 : habillage non choisi = « Mimmo choisit » toujours (interrupteur retiré), catalogue à
  176 commandes, quantité estimée de la DPGF modifiable, liste d'illustrations de couverture, vis42 (Studio, l. 106).

Chaque étape : **CONSTAT** en lecture seule d'abord ; l'action seulement si le constat la demande ; vérification ; retour
arrière. S'arrêter après n'importe quelle étape laisse la production cohérente. Rien n'est poussé, déployé, migré ni posé
sans l'accord d'Albé. Supabase : `fwvrqngbafqdaekbdfnm`. **CLI Supabase 3.5** : `functions deploy … --yes`, **sans
redirection de sortie** ; un `TransportError` = relancer la même commande telle quelle. Secrets toujours `"NOM=valeur"`
**entre guillemets**, avec `--yes`. **Jamais `npx supabase db push`.** RunPod reste ÉTEINT.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees (fins de ligne du dépôt conservées) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-11
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ11 mpp-integration-11
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ11\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-11
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ11 mpp-integration-11
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ11\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 11 : journal et plan de mise en production n° 11 » ; Studio **0c07d7f**
« Intégration 11 (Studio, D5) … ». Si `worktree list` montre déjà le dossier, ne pas le recréer.
Retour arrière : `cmd /c rmdir <dossier>\node_modules` (la jonction seulement) puis `git worktree remove <dossier>`.

0.2 Site — tests et compilation (VM : front 235 fichiers, 1 660 réussis, 0 échec ; serveur 225 fichiers, 1 624 réussis
+ les 16 échecs d'environnement connus) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ11
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test
npx tsc -b
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/_shared/registre/registre.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts supabase/functions/copilot-chat/agent/vis57-habillage.test.ts supabase/functions/copilot-chat/agent/integration9-habillage-defaut.test.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
git status --short
```
Attendu : `npm test` vert ; `tsc -b` sans erreur (NON fait dans la VM) ; 17, 11, 11, 4, 9, 7, 4, 9, 7 — 0 échec ; tsc du
chat 0 ; `git status` vide (aucun fichier `__golden__` ni `registre.json` modifié).

0.3 Studio — compilation et tests (NON faits complets dans la VM) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ11
npm run build:server
npx tsc -b
npx vitest run tests/worker/vis42PaquetPassages.test.ts tests/worker/geometrie1StudioEgalPublie.test.ts tests/visite3PlanValide.test.ts tests/chaine4Branchements.test.ts
npx vitest run tests/worker
npx vitest run
```
Attendu : geometrie1, visite3, chaine4 verts. **vis42PaquetPassages : 1 échec ATTENDU** (l. 130, « .toMatch() expects to
receive a string », décision D5-bis en attente — journal § 4). `tests/worker` : 6 échecs connus (briefFormes,
interieursImage, privatifs, vis35PoseDessin, vis39TemoinFormeLibre, vis42PaquetPassages). `vitest run` complet : seuls
les échecs connus du plan n° 10 (filmAutoInterface 2, vis63FilmToutesLesPieces 1, vis54AmenagementExterieur 1,
interiorNaturalLanguage 1, etapeInterieur 2, cloudRenderSecrets 2, vueEtageLisible 1 + ceux de `tests/worker`). Tout
autre échec : s'arrêter.

0.4 Copies Studio → site (constat) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ11
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ11 --verifier
```
Attendu : **0 écart** (41 fichiers suivis). Tout écart : s'arrêter.

## Étape 1 — CONSTAT de la production (lecture seule)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -3 origin/main
git merge-base --is-ancestor 6844a576 origin/main; if ($LASTEXITCODE -eq 0) { "9b DÉJÀ dans main" } else { "9b pas dans main" }
git merge-base --is-ancestor 43d1a0f3 origin/main; if ($LASTEXITCODE -eq 0) { "risques-4 DÉJÀ dans main" } else { "risques-4 pas dans main" }
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Lire et noter :
- **site** : `origin/main` = 3011492e (cas attendu) OU une fusion de 9b faite entre-temps (« 9b DÉJÀ dans main ») — les
  deux cas sont prévus aux étapes 4 et 5. Toute autre tête : s'arrêter et la faire examiner.
- **Studio** : `main` = 8cf2e7e. Sinon s'arrêter.
- **`copilot-chat`** : version notée (v363 = mise en production n° 9). Une version plus haute = déjà redéployée (par
  exemple depuis 9b) : noter laquelle ; l'étape 3 la remplace de toute façon par integ11 (qui contient 9b).
- **Fonctions de risques** (risk-study-v1, ppr-detail-v1, risques-v1, marchand-risques-v1, risks-refresh-v1,
  banque-risques-v1) : date du 07/12 (déploiement RISQUES-4). Rien à faire.
- **Secret `COPILOT_HABILLAGE_PAR_DEFAUT`** : présent ou absent (noter). Il devient inutile après l'étape 3.
Dans l'éditeur SQL (lecture seule) :
```sql
select pg_get_functiondef('public._studio_job_options_valides(text, jsonb)'::regprocedure) ilike '%version_plans%' as c2_deja_appliquee;
```
Attendu : `false`. Si la signature diffère, lire d'abord `\df public._studio_job_options_valides` ; ne rien modifier.

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-11
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-11
```
Retour arrière : `git push origin --delete mpp-integration-11` (dans chaque dépôt).

## Étape 3 — `copilot-chat` (seule fonction à déployer)
Contient : relais CHAT-QUALITE-1, bilan programme « travaux par lot » (c2), habillage par défaut sans interrupteur,
phrase « CATALOGUE COMPLET des 176 commandes » (seul changement vu par le modèle, la commande n'est pas proposée au chat).
Aucune autre fonction : risques déjà à jour (code identique à 43d1a0f3), aucune autre fonction ne contient un fichier changé.
Constat : étape 1.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ11
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,815 Mo (VM : 215 fichiers, 3 815 355 o), code 0 ; `TransportError` → relancer la dernière
commande telle quelle. Vérification : `functions list` → VERSION augmentée ; un message simple dans le chat répond.
Puis, **seulement si l'étape 1 a trouvé le secret** (devenu inutile, le code ne le lit plus) :
```powershell
npx supabase secrets unset COPILOT_HABILLAGE_PAR_DEFAUT --project-ref fwvrqngbafqdaekbdfnm --yes
```
Retour arrière : redéployer `copilot-chat` depuis un worktree de la version précédente (3011492e, ou la source notée à
l'étape 1) avec les trois mêmes commandes ; si le secret existait et a été retiré, le reposer AVANT ce redéploiement :
`npx supabase secrets set "COPILOT_HABILLAGE_PAR_DEFAUT=actif" --project-ref fwvrqngbafqdaekbdfnm --yes` (l'ancien code
lit encore l'interrupteur ; sans lui, la garde bloquante de VIS-57 reviendrait).

## Étape 4 — Site : fusionner dans `main` (Vercel déploie) — APRÈS l'étape 3
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-11 -m "Mise en production 11 : documents du projet (dossier banque, couverture et choix d'illustration), DPGF complète (quantité estimée modifiable), film simulé, version des plans (options éteintes), habillage par défaut, code des risques déployé"
git push origin main
```
`git log --oneline -1` doit montrer 3011492e OU la fusion de 9b notée à l'étape 1 (sinon s'arrêter). Dans les deux
cas la fusion ne doit pas avoir de conflit (9b est déjà dans la branche) ; un conflit : `git merge --abort` et s'arrêter.
Vérification : déploiement Vercel « Ready » (essais à l'étape 6). Retour arrière : `git revert -m 1 <commit de fusion>
--no-edit` puis `git push origin main`.

## Étape 5 — Studio : `main` en avance rapide 8cf2e7e → 0c07d7f
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git fetch . mpp-integration-11:main
git log --oneline -1 main
git push origin main
```
`git fetch . x:main` refuse tout ce qui n'est pas une avance rapide (si `main` est la branche extraite :
`git checkout mpp-integration-11` d'abord). Puis `npm run build:server` avant de relancer le Studio et le worker local
(`LANCER-WORKER.bat`). Retour arrière (accord d'Albé) : `git branch -f main 8cf2e7e` puis
`git push --force-with-lease origin main`.

## Étape 6 — Essais réels (options c2 encore éteintes ; aucun réglage ne change pendant l'essai)
- **DPGF** (écran « BIM & coût des travaux » → DPGF) : une ligne à quantité « estimée (règle dite) » a une case
  « Quantité » pré-remplie ; saisir une autre valeur → la ligne dit « quantité saisie par l'utilisateur le <date> »,
  montant recalculé avec le prix ; vider la case → retour à la quantité estimée ; une ligne « mesurée sur la maquette »
  n'a PAS de case. La note sous le tableau le dit.
- **Dossier banque** : la liste « Illustration de couverture » à côté de « Dossier banque » montre « Automatique (selon
  le programme) » + 6 illustrations ; sans visuel du projet, choisir « Maisons mitoyennes » → le PDF et le Word ont cette
  illustration avec « Illustration — ne représente pas le projet » ; projet avec un rendu → la phrase « Sans effet : le
  projet a un visuel… » s'affiche et la couverture garde le visuel.
- **Habillage par défaut** : projet sans aucun thème d'habillage choisi → devis d'image/film/visite établi (jamais
  « Habiller le projet » bloquant), la réponse dit en une ligne que Mimmo choisit par défaut, modifiable dans
  « Habiller le projet ».
- **Plan de visite en lecture** : dans le Studio, « Montrer le plan de la visite » (commande en lecture, sans jeton)
  affiche les panoramas prévus et les passages, sans lancer de rendu.
- **Chat « 176 commandes »** : un message ordinaire et une demande de bilan programme répondent comme avant ; aucun effet
  visible du passage à 176 (la commande n'est pas proposée par le chat).
- Rappel ex-plan 10 : film automatique simulé, « prix à renseigner » (jamais 0), « Consigne pour l'IA » puis ligne de
  version des plans dans la feuille Image.
Noter tout écart.

## Étape 7 — Nettoyage
```powershell
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-integ11\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ11
cmd /c rmdir C:\Users\maigr\Dev\mimmozia-studio-integ11\node_modules
git -C C:\Users\maigr\Dev\mimmozia-studio worktree remove ..\mimmozia-studio-integ11
```

## Étape 8 — Migration c2 et options de la chaîne des rendus — **À DÉCIDER après essai, avec l'accord d'Albé**
Rien ici tant qu'Albé n'a pas dit oui (D1 puis D3). Fichier : `supabase/migrations/20261204120000_c2_options_chaine_rendus.sql`
(recrée `public._studio_job_options_valides` en acceptant en plus `version_plans`, `version_maquette`, `sequence_film`,
`plan_visite` ; aucun travail existant refusé). Constat : requête de l'étape 1 (`false`). Action (si accord) : coller le
fichier dans l'éditeur SQL, exécuter (jamais `db push`). Vérification : la requête rend `true`. Ensuite seulement,
dans une nouvelle branche : `CHAINE_RENDUS_OPTIONS_ACTIVES = true` (`src/lib/studio/chaineRendus/optionsChaine.ts`) en
adaptant les deux assertions `false` (siteChaine1 n° 6, siteChaine2 n° 5) et le branchement de `copilot-chat`
(SITE-CHAINE-1 § 7). Retour arrière : D'ABORD l'interrupteur à `false` en production, PUIS
`supabase/migrations_rollback/20261204120000_c2_options_chaine_rendus_rollback.sql`.

## Retours arrière (résumé, ordre inverse)
Migration c2 (si appliquée) : interrupteur à `false` PUIS rollback (étape 8) ; Studio `main` → 8cf2e7e (étape 5) ; site
`git revert -m 1` (étape 4) ; `copilot-chat` redéployé depuis la version précédente, secret reposé d'abord s'il a été
retiré (étape 3) ; branches poussées supprimées (étape 2).

## Décisions restantes (Albé)
- **D5-bis — vis42PaquetPassages** : après l'adaptation de la l. 106 (faite), 3 assertions jusque-là masquées échouent :
  sonde du linteau prise du mauvais côté du mur (`centre − normale × 0,125` ; le mur est côté `+ normale`), largeur
  attendue 1,84 m alors que les passages du plan intérieur font 1,00 m, fixture `vis42-paquet-passages.json` (lue par
  `unreal/tests/test_vis42_passages.py`) à régénérer (`VIS42_ECRIRE=1`). Autoriser l'adaptation, ou faire vérifier
  d'abord le côté du mur au droit du passage.
- **D7 — portée** : faite pour les lignes saisissables de la DPGF ; une quantité estimée d'une ligne déjà chiffrée par le
  modèle reste modifiable seulement via le modèle (« Vos prix ») : étendre ou non.
- **D2 — `VERSION_REGISTRE`** : non incrémentée (aucune métadonnée des outils du chat ne change) : confirmer.
- **D1 / D3** : étape 8.
- **D4 — Fenêtres ajoutées au rendu** : effet sur les plans et l'IFC (non ajoutées là) à confirmer.
- **D6 — Style de façade** (kit VIS-65) : à préciser par Albé.
- **D8 — Valeurs PMR manquantes** (PLANS-ARCHI-3 § 7) : à fournir avec leur source.
- **D9 — Pièces nues dans les vues intérieures** (CHAINE-3 § 7) : brancher ou attendre.
- **vis35PoseDessin l. 206** (décision demandée par GEOMETRIE-1).
- **Transport du plan de visite Studio → site** (SITE-CHAINE-2 § 2.3).
