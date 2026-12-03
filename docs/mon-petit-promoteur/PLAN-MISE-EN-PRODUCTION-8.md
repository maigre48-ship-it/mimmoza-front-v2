# PLAN DE MISE EN PRODUCTION n° 8 — site `mpp-integration-8`, Studio `mpp-integration-8` (8cf2e7e)

À jouer **APRÈS le plan n° 7, supposé entièrement appliqué** (site `main` = a80acb32 ; Studio `main` = 04c7de1 ;
migrations `plan_relectures` et `images1_rendu_commandes` appliquées ; `RENDU_DEVIS_SECRET` posé ; `relire-plan-v1`,
`import-plans-v1`, `commande-image-v1`, `copilot-chat` déployées). Aucune étape du n° 7 n'est rejouée ici.

Contenu : IMAGES-2 (carte « Commander en 4K » dans l'Espace 3D, remboursement planifié des commandes jamais
transmises), IMAGES-3 (fonction `commande-image-depot-v1` ; compilateur de la maquette côté Studio), LECTURE-PLANS-5
(paquet importPlans), correctifs INTEGRATION-8 (la carte ne propose que ce que l'exécutant actif sait produire ; phrase
sur le cadrage ; directives TypeScript). Détail et résultats : `INTEGRATION-8-journal.md`.

Règles : rien n'est poussé, déployé, migré ni posé sans l'accord d'Albé ; chaque étape a son retour arrière ; s'arrêter
après n'importe quelle étape laisse la production cohérente. Supabase : `fwvrqngbafqdaekbdfnm`. CLI Supabase 3.5 :
`functions deploy … --yes`, sans redirection de sortie ; secrets toujours écrits `"NOM=valeur"` entre guillemets.
**Jamais `npx supabase db push`** : la migration passe par l'éditeur SQL. **RunPod reste ÉTEINT** (décision d'Albé en
attente : les 4K sont faites sur son PC au lancement) : ne poser ni `RENDU_EXECUTEUR`, ni `RUNPOD_API_KEY`, ni
`RUNPOD_ENDPOINT_ID`. `copilot-chat` et `relire-plan-v1` sont inchangées : ne pas les redéployer.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -7 mpp-integration-8
git worktree add ..\mimmoza-front-v2-integ8 mpp-integration-8
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ8\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-8
git worktree add ..\mimmozia-studio-integ8 mpp-integration-8
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ8\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 8 : journal et plan… » ; Studio `8cf2e7e Intégration 8 (Studio) : fusion…`.
Retour arrière : `git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ8` et
`git -C C:\Users\maigr\Dev\mimmozia-studio worktree remove ..\mimmozia-studio-integ8`.

0.2 Tests du site (VM : front 1 518 / 0 ; serveur 1 561 et les 16 échecs d'environnement connus) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ8
npm test
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/commande-image-v1/tests/integration8-capacites.test.ts supabase/functions/commande-image-v1/tests/handler.test.ts supabase/functions/commande-image-depot-v1/tests/handler.test.ts supabase/functions/_shared/rendu/tests/commande.test.ts supabase/functions/_shared/rendu/tests/runpodCommande.test.ts supabase/functions/_shared/rendu/tests/depotSupabase.test.ts supabase/functions/_shared/rendu/tests/renouvellementDepot.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts supabase/functions/copilot-chat/agent/outil-analyser-plan.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts
```
Attendu : 3, 2, 2, 12, 3, 1, 7 ; 3, 4, 3, 7, 2, 6 ; 17, 11, 11, 7 — 0 échec.

0.3 ESLint et tsc (jamais complets dans la VM) :
```powershell
npx eslint src/lib/studio src/spaces/copilot/studio3d/CarteCommandeImage.tsx src/spaces/copilot/plans-navigateur/lecturePlan.worker.ts src/spaces/copilot/pieces-jointes/televersement.ts supabase/functions/_shared/rendu supabase/functions/commande-image-v1 supabase/functions/commande-image-depot-v1
npx tsc -p tsconfig.app.json --noEmit
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
```
Connu (non bloquant) : `CarteCommandeImage.tsx:98 react-hooks/set-state-in-effect` (code d'IMAGES-2) et `_ok`
inutilisé dans `copilot-chat/agent/commande-image.ts:152` (non corrigé ici : dossier du chat).

0.4 Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ8
npx vitest run tests/importPlans/lecturePlans5.test.ts tests/importPlans/lecturePlans4.test.ts tests/importPlans/lecturePlans3.test.ts tests/importPlans/lecturePlans2.test.ts tests/importPlans/relecturePlans2.test.ts tests/importPlans/importPlansLecteur.test.ts tests/importPlans/importPlansReconnaissance.test.ts tests/importPlans/importPlansAllerRetour.test.ts tests/lecturePlan/lecturePlanD7a.test.ts tests/cloudRenderCompilateur.test.ts tests/cloudRenderWorker.test.ts
node scripts\paquet-import-plans.mjs --verifier
node scripts\synchroniser-copies-site.mjs ..\mimmoza-front-v2-integ8 --verifier
```
Attendu : vitest vert (VM : 68 + 29 + 90) ; paquet à jour, sha256 `ea079d42a156270b049a19b43dda7e002fc39c243ef10b9e905468216d34fe95` ;
copies « 0 écart(s) ». Retour arrière : aucun.

## Étape 1 — Pousser les branches (accord d'Albé)
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin mpp-integration-8
git -C C:\Users\maigr\Dev\mimmozia-studio push origin mpp-integration-8
```
Retour arrière :
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin --delete mpp-integration-8
git -C C:\Users\maigr\Dev\mimmozia-studio push origin --delete mpp-integration-8
```

## Étape 2 — Migration `20261203130000_images2_balayage_commandes_orphelines.sql` (éditeur SQL ; aucune dépense)
2.1 pg_cron installé ? (éditeur SQL)
```sql
select * from pg_extension where extname = 'pg_cron';
```
1 ligne : la migration pose la tâche `rendu-commandes-orphelines` (toutes les 5 min). 0 ligne : activer d'abord
Dashboard → Database → Extensions → `pg_cron`, OU appliquer quand même (avis « pg_cron absent : balayage non
planifié » ; le remboursement reste fait au premier suivi > 10 min, comme aujourd'hui) et rejouer la migration après
activation (elle est rejouable).

2.2 Appliquer :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ8
Get-Content supabase\migrations\20261203130000_images2_balayage_commandes_orphelines.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
2.3 Vérifier (lecture seule ; attendu `rendu_commandes_balayer_orphelines | f | f | t`) :
```sql
select p.proname,
       has_function_privilege('anon', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'),
       has_function_privilege('authenticated', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'),
       has_function_privilege('service_role', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute')
  from pg_proc p where p.proname = 'rendu_commandes_balayer_orphelines';
select jobname, schedule, command from cron.job where jobname = 'rendu-commandes-orphelines';
```
(la seconde requête seulement si pg_cron est installé ; attendu 1 ligne `*/5 * * * *`). 10 minutes plus tard :
```sql
select status, start_time, return_message from cron.job_run_details
 where jobid = (select jobid from cron.job where jobname = 'rendu-commandes-orphelines')
 order by start_time desc limit 3;
```
Attendu : `succeeded`.
2.4 Retour arrière (retire la tâche puis la fonction ; ne touche ni aux commandes ni aux jetons ; rejouable) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ8
Get-Content supabase\migrations_rollback\20261203130000_images2_balayage_commandes_orphelines_rollback.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, puis Entrée"
```

## Étape 3 — Fonctions Edge (accord d'Albé), depuis le worktree integ8
Aucun nouveau secret (`commande-image-depot-v1` lit `RENDU_DEVIS_SECRET`, posé au n° 7).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ8
node scripts/taille-fonction.mjs commande-image-depot-v1
node scripts/taille-fonction.mjs commande-image-v1
node scripts/taille-fonction.mjs import-plans-v1
npx supabase functions deploy commande-image-depot-v1 --no-verify-jwt --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Mesuré dans la VM : `commande-image-depot-v1` 0,184 Mo (NOUVELLE, sans JWT : appelée seulement par la machine louée,
avec une capacité signée — personne ne l'appelle tant que RunPod est éteint) ; `commande-image-v1` 0,189 Mo (dépôts
signés, capacité de renouvellement, action « capacites ») ; `import-plans-v1` 3,189 Mo (paquet LP-5).
Avec le PC d'Albé, `commande-image-v1` répond comme avant (action `capacites` → `null` ; pas de clé `capacites` au devis).
Contrôle : Dashboard → Edge Functions → `commande-image-depot-v1` présente, « Verify JWT » désactivé.
Retour arrière :
```powershell
npx supabase functions delete commande-image-depot-v1 --project-ref fwvrqngbafqdaekbdfnm
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add ..\mimmoza-front-v2-retour7 a80acb32
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-retour7\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour7
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```

## Étape 4 — Site : fusionner dans `main` (Vercel déploie) — APRÈS l'étape 3
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git log --oneline -1
git merge --no-ff mpp-integration-8 -m "Mise en production 8 : commande d'images 4K dans l'Espace 3D, remboursement planifié, lecture des plans LP-5"
git push origin main
```
`git log --oneline -1` doit montrer a80acb32 (sinon s'arrêter). Visible : « Commander en 4K » sur un aperçu d'image
terminé (écran des rendus de l'Espace 3D et visionneuse) avec la phrase « L’image 4K est un rendu de commercialisation
du projet, calculé à nouveau : son cadrage et sa lumière peuvent différer de ceux de l’aperçu. », vues de l'aperçu,
trois ambiances (PC d'Albé), devis en jetons, accord explicite, suivi, livraison légendée ; plans lus avec les règles LP-5.
Retour arrière :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 main
git revert -m 1 <commit de fusion> --no-edit
git push origin main
```

## Étape 5 — Studio : `main` en avance rapide
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git fetch . mpp-integration-8:main
git log --oneline -1 main
git push origin main
```
Avant : 04c7de1 ; après : 8cf2e7e. `git fetch . x:main` refuse tout ce qui n'est pas une avance rapide.
Retour arrière (accord d'Albé : réécrit `main` sur le serveur) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git branch -f main 04c7de1
git push --force-with-lease origin main
```

## Étape 6 — Machine louée (RunPod) : NE PAS allumer
```powershell
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : ni `RENDU_EXECUTEUR`, ni `RUNPOD_API_KEY`, ni `RUNPOD_ENDPOINT_ID`. Si `RENDU_EXECUTEUR` y est par erreur :
`npx supabase secrets unset RENDU_EXECUTEUR --project-ref fwvrqngbafqdaekbdfnm`. Le jour où RunPod est décidé :
IMAGES-3 § 5 puis § 6, secret `npx supabase secrets set "RENDU_EXECUTEUR=runpod" --project-ref fwvrqngbafqdaekbdfnm`
(la carte ne proposera alors que face / 3/4 gauche / 3/4 droite et jour / crépuscule).

## Étape 7 — Essais réels (compte de TEST ; PC d'Albé allumé, worker de rendu lancé)
7.1 Espace 3D : aperçu d'image → « terminé » → « Commander en 4K » : phrase sur le cadrage, vues cochées, trois
ambiances ; « Voir le devis » (rien réservé) ; accord ; « Confirmer et réserver » (≥ 1 490 jetons) ; suivi jusqu'à la
livraison légendée ; fermer / rouvrir : commande retrouvée.
7.2 Contrôle (éditeur SQL, lecture seule) :
```sql
select id, statut, executeur, jetons_devis, jetons_factures, jetons_rembourses, cree_le
  from public.rendu_commandes order by cree_le desc limit 3;
select count(*) as orphelines_de_plus_de_15_min from public.rendu_commandes
 where statut = 'reservee' and ref_executeur is null and regle_le is null and cree_le < now() - interval '15 minutes';
```
Attendu : commande `livree` (facturé = vues livrées) ; 0 orpheline si pg_cron est installé.
7.3 Plans : redéposer la planche A0-4 de `C:\Users\maigr\Dev\plans-test\` ; la lecture aboutit (LP-5 : 49/53 pièces
fermables justes sur F2).

## Retours arrière (résumé, ordre inverse)
Studio : `git branch -f main 04c7de1` + `push --force-with-lease`. Site : `git revert -m 1` de la fusion. Fonctions :
supprimer `commande-image-depot-v1`, redéployer `commande-image-v1` et `import-plans-v1` depuis a80acb32. Migration :
`supabase\migrations_rollback\20261203130000_…_rollback.sql`. Branches : `push origin --delete`.

## Restes (non bloquants)
- `_ok` inutilisé (`copilot-chat/agent/commande-image.ts:152`) et lecture des capacités par l'outil `commander_image` :
  agent du chat.
- `CarteCommandeImage.tsx:98` (ESLint set-state-in-effect, IMAGES-2).
- Lanceurs SQL IMAGES-1/2 à relancer sur une machine avec PostgreSQL ; RunPod sur décision d'Albé.
