# PLAN DE MISE EN PRODUCTION n° 9 — site `mpp-integration-9`, Studio `mpp-integration-8` (8cf2e7e)

**Remplace le plan n° 8** (ne pas jouer le n° 8 : tout son contenu est repris ici). Point de départ supposé : plan n° 7
appliqué (site `main` = a80acb32 ; Studio `main` = 04c7de1). Ce plan est **sûr quel que soit ce qu'Albé a déjà fait
ce soir, à part** : (i) `secrets unset RENDU_DEVIS_SECRET`, (ii) migration `20261203141500_lecture_plan_navigateur_depot`,
(iii) déploiement des 4 fonctions de risques depuis `risques-3`, (iv) déploiement de `copilot-chat` depuis
`chat-risques-1`. Chaque étape commence par un **CONSTAT** en lecture seule ; l'action n'est faite que si le constat la
demande ; puis vérification ; puis retour arrière.

Contenu : images-2/3/4 (« Commander en 4K », remboursement planifié, verrou de vente : vente FERMÉE par défaut, ouverte
au seul compte d'essai), lecture-plans-5, RISQUES-3 (Géorisques lu défensivement), CHAT-RISQUES-1 (le chat dit une donnée
de risques absente), LECTURE-REPONSES-1 (interrupteurs éteints), UX-IMAGES-1 (9 défauts d'interface), INTEGRATION-9
(panneau de droite sans bouton « Lancer » ; habillage par défaut côté chat derrière un interrupteur éteint).
Détail : `INTEGRATION-9-journal.md`.

Règles : rien n'est poussé, déployé, migré ni posé sans l'accord d'Albé ; s'arrêter après n'importe quelle étape laisse
la production cohérente. Supabase : `fwvrqngbafqdaekbdfnm`. **CLI Supabase 3.5** : `functions deploy … --yes`, **sans
redirection de sortie** (confirmation interactive possible) ; un `TransportError` = relancer la même commande telle
quelle. Secrets toujours écrits `"NOM=valeur"` **entre guillemets**, avec `--yes`. **Jamais `npx supabase db push`** : les
migrations passent par l'éditeur SQL. **RunPod reste ÉTEINT** : ne poser ni `RENDU_EXECUTEUR`, ni `RUNPOD_API_KEY`, ni
`RUNPOD_ENDPOINT_ID`. `relire-plan-v1` est inchangée : ne pas la redéployer.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktree (fins de ligne du dépôt conservées) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-9
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ9 mpp-integration-9
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ9\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
Attendu : `mpp-integration-9` en tête « Intégration 9 : plan de mise en production n° 9… ». Si `worktree list` montre
déjà `mimmoza-front-v2-integ9`, ne pas le recréer. Retour arrière : `git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree remove ..\mimmoza-front-v2-integ9`.

0.2 Tests et compilation complets (VM : front 221 fichiers 1 562 réussis 0 échec ; serveur 222 fichiers 1 604 réussis +
les 16 échecs d'environnement connus) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
npm test
npx tsc -b
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/integration9-habillage-defaut.test.ts supabase/functions/copilot-chat/agent/vis57-habillage.test.ts supabase/functions/copilot-chat/chat-risques-1.test.ts supabase/functions/copilot-chat/agent/lecture-reponses.test.ts supabase/functions/commande-image-v1/tests/images4-verrou-vente.test.ts supabase/functions/_shared/georisques/lecture.test.ts supabase/functions/risk-study-v1/argiles-risques3.test.ts
```
Attendu : `npm test` vert ; `tsc -b` sans erreur ; 17, 11, 11, 7, 4 ; 7, 9, 10, 7, 9, 4, 6 — 0 échec. `$env:MAJ_GOLDEN`
doit être vide (sinon `Remove-Item Env:MAJ_GOLDEN`). Après les tests, `git status` ne doit montrer AUCUN fichier
`__golden__` modifié.

0.3 ESLint ciblé et compilation du chat :
```powershell
npx eslint src/spaces/copilot/studio3d/FilmVisitePanel.tsx src/spaces/copilot/studio3d/defilementPanneau.ts supabase/functions/copilot-chat/agent/studio.ts supabase/functions/copilot-chat/agent/studio-films.ts supabase/functions/copilot-chat/index.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
```
Connu (non bloquant) : 7 erreurs PRÉEXISTANTES dans `FilmVisitePanel.tsx` (journal § 6) ; 0 ailleurs ; tsc 0.

0.4 Copies Studio (worktree Studio de `mpp-integration-8`) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-8
git worktree list
# seulement si ..\mimmozia-studio-integ8 n'existe pas déjà :
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ8 mpp-integration-8
cd ..\mimmozia-studio-integ8
node scripts\synchroniser-copies-site.mjs ..\mimmoza-front-v2-integ9 --verifier
```
Attendu : Studio `8cf2e7e` ; « 41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s) ».

## Étape 1 — CONSTAT de la production (lecture seule, rien ne change)

1.1 Git :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git ls-remote origin mpp-integration-9
git -C C:\Users\maigr\Dev\mimmozia-studio fetch origin
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio ls-remote origin mpp-integration-8
```
1.2 Fonctions et secrets :
```powershell
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
1.3 Base (éditeur SQL Supabase, lecture seule) :
```sql
select 'pg_cron installé' as quoi, count(*)::text as valeur from pg_extension where extname = 'pg_cron'
union all select 'fonction de balayage', count(*)::text from pg_proc where proname = 'rendu_commandes_balayer_orphelines'
union all select 'table rendu_commandes', count(*)::text from information_schema.tables where table_schema = 'public' and table_name = 'rendu_commandes'
union all select 'dépôt .lecture-plan.json permis',
  coalesce((select (with_check like '%lecture-plan%')::text from pg_policies
             where schemaname = 'storage' and tablename = 'objects' and policyname = 'copilot_pj_depot_proprietaire'), 'règle absente');
```
Noter le résultat dans ce tableau (il décide des étapes suivantes) :

| Constat | Valeur attendue avant ce plan | Si déjà fait | Étape |
|---|---|---|---|
| `origin/main` du site | a80acb32 | autre valeur : S'ARRÊTER (quelqu'un a changé `main`) | 7 |
| `origin/main` du Studio | 04c7de1 | 8cf2e7e : étape 8 sautée ; autre : S'ARRÊTER | 8 |
| `table rendu_commandes` | 1 | 0 : S'ARRÊTER (plan n° 7 non appliqué) | — |
| `fonction de balayage` | 0 | 1 : 3.1 sautée (vérification seule) | 3.1 |
| `dépôt .lecture-plan.json permis` | false | true : (ii) déjà fait, 3.2 sautée | 3.2 |
| `commande-image-depot-v1` dans `functions list` | absente | présente : redéployer quand même (même code, sans effet) | 4.1 |
| `RENDU_DEVIS_SECRET` dans `secrets list` | présent | ABSENT = (i) fait : le reposer à 4.4, APRÈS 4.2 | 4.4 |
| `RENDU_COMMANDES_ESSAI` | absent | présent : 4.3 sautée (vérifier l'uuid avec Albé) | 4.3 |
| `RENDU_EXECUTEUR`, `RUNPOD_*` | absents | présents : les retirer (étape 9) | 9 |
| `COPILOT_LECTURE_REPONSES`, `COPILOT_HABILLAGE_PAR_DEFAUT` | absents | présents : les retirer avant l'étape 6 (`secrets unset … --yes`), on les allume à l'étape 11 | 11 |
| Fonctions de risques (UPDATED_AT de `risk-study-v1`, `marchand-risques-v1`, `risks-refresh-v1`, `banque-risques-v1`) | avant ce soir | mises à jour ce soir depuis `risques-3` = (iii) : étape 5 sautée (code identique, vérifié : `git diff risques-3 mpp-integration-9` vide sur leurs fichiers) | 5 |
| `copilot-chat` | MEP-7 ou `chat-risques-1` (iv) | dans les deux cas : déployer depuis integ9 (contient tout `chat-risques-1`) ; noter lequel pour le retour arrière | 6 |

## Étape 2 — Pousser les branches (accord d'Albé)
Constat : 1.1 (`ls-remote`). Action seulement pour ce qui manque :
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin mpp-integration-9
git -C C:\Users\maigr\Dev\mimmozia-studio push origin mpp-integration-8
```
Vérification : `git ls-remote origin mpp-integration-9` (site) et `… mpp-integration-8` (Studio) renvoient 1 ligne.
Retour arrière : `git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin --delete mpp-integration-9` (et Studio idem).

## Étape 3 — Migrations (éditeur SQL ; aucune dépense ; JAMAIS `db push`)

3.1 `20261203130000_images2_balayage_commandes_orphelines.sql` — seulement si « fonction de balayage » = 0.
pg_cron : si « pg_cron installé » = 0, activer d'abord Dashboard → Database → Extensions → `pg_cron` (ou appliquer
quand même : avis « pg_cron absent : balayage non planifié » ; la migration est rejouable après activation).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
Get-Content supabase\migrations\20261203130000_images2_balayage_commandes_orphelines.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
Vérification (lecture seule ; attendu `rendu_commandes_balayer_orphelines | f | f | t`, puis 1 ligne `*/5 * * * *`) :
```sql
select p.proname,
       has_function_privilege('anon', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'),
       has_function_privilege('authenticated', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute'),
       has_function_privilege('service_role', 'public.rendu_commandes_balayer_orphelines(interval, integer)', 'execute')
  from pg_proc p where p.proname = 'rendu_commandes_balayer_orphelines';
select jobname, schedule, command from cron.job where jobname = 'rendu-commandes-orphelines';  -- seulement si pg_cron
```
10 minutes plus tard (si pg_cron) : `select status, start_time, return_message from cron.job_run_details where jobid =
(select jobid from cron.job where jobname = 'rendu-commandes-orphelines') order by start_time desc limit 3;` → `succeeded`.
Retour arrière (retire la tâche puis la fonction ; ne touche ni commandes ni jetons) :
```powershell
Get-Content supabase\migrations_rollback\20261203130000_images2_balayage_commandes_orphelines_rollback.sql -Raw | Set-Clipboard
```

3.2 `20261203141500_lecture_plan_navigateur_depot.sql` — seulement si « dépôt .lecture-plan.json permis » = false.
```powershell
Get-Content supabase\migrations\20261203141500_lecture_plan_navigateur_depot.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
Vérification : rejouer la dernière ligne de la requête 1.3 → `true`. Retour arrière :
`Get-Content supabase\migrations_rollback\20261203141500_lecture_plan_navigateur_depot_rollback.sql -Raw | Set-Clipboard`, coller, exécuter.

## Étape 4 — Commande d'images (ordre IMPÉRATIF : la fonction verrouillée AVANT le secret de signature)

Pourquoi l'ordre : la `commande-image-v1` de la MEP-7 n'a pas de verrou de vente ; si (i) a été fait ce soir, c'est
l'absence de `RENDU_DEVIS_SECRET` qui la ferme. On déploie donc d'abord la version verrouillée (vente fermée par
défaut, IMAGES-4), et seulement ensuite on repose le secret.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
node scripts/taille-fonction.mjs commande-image-depot-v1
node scripts/taille-fonction.mjs commande-image-v1
node scripts/taille-fonction.mjs import-plans-v1
```
Attendu (VM) : 0,184 Mo ; 0,195 Mo ; 3,189 Mo.

4.1 `commande-image-depot-v1` (nouvelle, sans JWT ; personne ne l'appelle tant que RunPod est éteint) :
```powershell
npx supabase functions deploy commande-image-depot-v1 --no-verify-jwt --project-ref fwvrqngbafqdaekbdfnm --yes
```
Vérification : Dashboard → Edge Functions → présente, « Verify JWT » désactivé. Retour arrière :
`npx supabase functions delete commande-image-depot-v1 --project-ref fwvrqngbafqdaekbdfnm`.

4.2 `commande-image-v1` (verrou de vente IMAGES-4) — toujours :
```powershell
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Vérification : VERSION de `commande-image-v1` augmentée. Retour arrière : déconseillé (l'ancienne version n'a pas de
verrou). S'il le faut : d'abord `npx supabase secrets unset RENDU_DEVIS_SECRET --project-ref fwvrqngbafqdaekbdfnm --yes`
(ferme la commande pour tous), puis redéployer depuis a80acb32 :
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add ..\mimmoza-front-v2-retour7 a80acb32
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-retour7\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour7
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```

4.3 Compte d'essai `RENDU_COMMANDES_ESSAI` — seulement s'il est absent (constat 1.2). a) uuid du compte d'Albé (éditeur
SQL, lecture seule ; remplacer l'adresse par celle du compte Mimmoza d'essai) :
```sql
select id, email, created_at from auth.users where lower(email) = lower('adresse-du-compte@exemple.fr');
```
Attendu : une ligne ; copier `id`. b) Poser :
```powershell
npx supabase secrets set "RENDU_COMMANDES_ESSAI=<uuid copié>" --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Vérification : `RENDU_COMMANDES_ESSAI` listé. Toute entrée non-uuid est ignorée. Retour arrière (vente refermée pour
tous, sans redéployer) : `npx supabase secrets unset RENDU_COMMANDES_ESSAI --project-ref fwvrqngbafqdaekbdfnm --yes`.
Ouvrir la vente à TOUS : hors de ce plan (M14 → `'disponible'` dans `_shared/billing/catalogue.ts` + miroir SQL MC-0, puis redéployer).

4.4 `RENDU_DEVIS_SECRET` — seulement s'il est ABSENT au constat 1.2 (cas (i)), et seulement APRÈS 4.2 :
```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
npx supabase secrets set "RENDU_DEVIS_SECRET=$([Convert]::ToBase64String($b))" --project-ref fwvrqngbafqdaekbdfnm --yes
Remove-Variable b
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Vérification : listé. Effet : seuls les devis signés avec l'ancien secret deviennent invalides (un nouveau devis suffit).
Retour arrière : `npx supabase secrets unset RENDU_DEVIS_SECRET --project-ref fwvrqngbafqdaekbdfnm --yes`.

4.5 `import-plans-v1` (paquet LP-5) :
```powershell
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Retour arrière : depuis le worktree `mimmoza-front-v2-retour7` (a80acb32), même commande.

## Étape 5 — Fonctions de risques (RISQUES-3) — sautée si (iii) est constaté
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
foreach ($f in "risk-study-v1","marchand-risques-v1","risks-refresh-v1","banque-risques-v1") { npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f"; break } }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Vérification : les 4 VERSION augmentées. Aucun secret, aucune migration. Retour arrière : même boucle depuis
`mimmoza-front-v2-retour7` (a80acb32). Les caches (`marchand` v2, `banque` v9) changent seulement de clé.

## Étape 6 — `copilot-chat` — toujours (contient chat-risques-1, lecture-reponses-1 éteint, habillage par défaut éteint)
Constat : secrets `COPILOT_LECTURE_REPONSES` et `COPILOT_HABILLAGE_PAR_DEFAUT` ABSENTS (sinon les retirer d'abord).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ9
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
```
Attendu : copie compacte ≈ 3,807 Mo (VM : 3 807 129 o), code 0 ; `preparer-deploiement` JUSTE avant le déploiement.
Vérification : VERSION augmentée ; un message simple dans le chat répond normalement.
Retour arrière : si le constat 1.2 / Albé dit que `copilot-chat` venait de `chat-risques-1` (iv), redéployer depuis
`chat-risques-1` ; sinon depuis `mimmoza-front-v2-retour7` (a80acb32) ; dans les deux cas les trois mêmes commandes.

## Étape 7 — Site : fusionner dans `main` (Vercel déploie) — APRÈS les étapes 4 à 6
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git log --oneline -1
git merge --no-ff mpp-integration-9 -m "Mise en production 9 : images 4K (vente fermée sauf compte d'essai), risques lus défensivement, lecture des plans LP-5, défauts d'interface du parcours images"
git push origin main
```
`git log --oneline -1` doit montrer a80acb32 (sinon s'arrêter). Vérification : déploiement Vercel « Ready ».
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 8 — Studio : `main` en avance rapide 04c7de1 → 8cf2e7e (sautée si déjà 8cf2e7e)
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git fetch . mpp-integration-8:main
git log --oneline -1 main
git push origin main
```
`git fetch . x:main` refuse tout ce qui n'est pas une avance rapide (si `main` est la branche extraite : `git checkout
mpp-integration-8` d'abord). Retour arrière (réécrit `main` sur le serveur, accord d'Albé) : `git branch -f main 04c7de1`
puis `git push --force-with-lease origin main`.

## Étape 9 — RunPod : NE PAS allumer
`npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm` : ni `RENDU_EXECUTEUR`, ni `RUNPOD_API_KEY`, ni
`RUNPOD_ENDPOINT_ID`. Si `RENDU_EXECUTEUR` y est : `npx supabase secrets unset RENDU_EXECUTEUR --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Étape 10 — Essais réels (interrupteurs encore éteints)
10.1 Risques, Paris : chat « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? ». Attendu : argiles
« non disponible / à vérifier sur georisques.gouv.fr », jamais « aléa nul », « aucun » ni « faible » ; journaux
`risk-study-v1` : `[ARGILES] non disponible : vide …` (noter « HTTP 200 » ou « HTTP 204 »), plus aucun `[ARGILES] Error`.
10.2 Risques, Ascain : « Et les risques naturels sur la parcelle AI 0001 à Ascain ? ». Attendu : argiles « Exposition
moyenne », aucune mention « non disponible » pour les argiles.
10.3 Dossier banque (dossier d'essai) : relancer l'enrichissement. Attendu : argiles lues (ou « inconnu »), ICPE comptée
autour du point (quelques dizaines, pas 100).
10.4 Commande 4K — avec un AUTRE compte (hors liste d'essai) : aperçu d'image terminé → AUCUN bouton « Commander en 4K ».
10.5 Commande 4K — compte d'ESSAI seulement (PC d'Albé allumé, worker lancé) : aperçu terminé → « Commander en 4K »,
phrase sur le cadrage, vues, trois ambiances, « Voir le devis » (rien réservé), accord, « Confirmer et réserver »
(≥ 1 490 jetons), suivi jusqu'à la livraison légendée ; fermer / rouvrir : commande retrouvée. Contrôle SQL (lecture
seule) : `select id, statut, executeur, jetons_devis, jetons_factures, jetons_rembourses, cree_le from public.rendu_commandes order by cree_le desc limit 3;`
10.6 Plans : redéposer la planche A0-4 de `C:\Users\maigr\Dev\plans-test\` ; la lecture aboutit.
10.7 Les 8 essais d'UX-IMAGES-1 (journal UX-IMAGES-1, « Essais manuels »), avec deux changements d'INTEGRATION-9 :
  1. chat : remonter à mi-hauteur pendant un rendu → le fil ne bouge plus ; en bas, la réponse reste suivie ;
  2. panneau : à mi-hauteur pendant le suivi → plus de remontée ; un clic d'étape fait encore défiler ;
  3. orbe : écran ≥ 1280 px, espace de travail ouvert → la saisie commence à droite de l'orbe ;
  4. mission à la carte → « Mission à la carte · En cours… », jamais « mission_carte » ;
  5. habillage : sans rien choisir, ouvrir la feuille Image → « Mimmo choisit par défaut : … » ; **plus de bouton
     « Lancer » dans le panneau** : la phrase « Pour lancer, cliquez « Lancer » à l’étape de votre parcours, dans la
     conversation… » ; « Valider et lancer le film » (carte de scénario) actif ;
  6. étape 6 : « Étude seule » → « ✓ Fond retenu » ; « Valider l’étape » → étape 6 « Fait » + bandeau étape suivante ;
  7. étape 7 « Lancer l’aperçu » dans le chat → le rendu démarre sans 2ᵉ clic, le panneau montre la progression ;
     **projet sans terrain retenu** : le panneau demande le terrain (« …le lancement demandé dans la conversation partira
     aussitôt ») ; après confirmation, le rendu part seul ;
  8. écrire « Lance l'image finale 3/4 gauche de la 3D » → le message part à Mimmo ; interrupteur 11.2 éteint : Mimmo
     affiche encore la carte « Habiller le projet » ; « Continuer : établir le devis » (jamais grisé) → devis ; « oui » → travail créé.

## Étape 11 — Interrupteurs (après les essais de l'étape 10)
11.1 Lecture des plans avec les réponses — les DEUX ensemble, seulement si 3.2 est vérifiée (`true`) :
essai local d'abord (`$env:VITE_MPP_LECTURE_REPONSES = 'actif'; npm run dev` dans le worktree, planche lourde A0 jointe,
clic « 2,60 m » sur la carte : « Relecture du plan … sur cet appareil… », F12 → DELETE puis POST de
`….pdf.lecture-plan.json`), puis :
```powershell
npx supabase secrets set "COPILOT_LECTURE_REPONSES=actif" --project-ref fwvrqngbafqdaekbdfnm --yes
```
et dans Vercel : variable `VITE_MPP_LECTURE_REPONSES` = `actif` (Production), puis redéployer le site (Vercel →
Deployments → Redeploy). Retour arrière : `npx supabase secrets unset COPILOT_LECTURE_REPONSES --project-ref fwvrqngbafqdaekbdfnm --yes`
ET retirer la variable Vercel puis redéployer (les deux).
11.2 Habillage par défaut côté chat (INTEGRATION-9, décision d'Albé « choix par défaut jamais bloquants ») :
```powershell
npx supabase secrets set "COPILOT_HABILLAGE_PAR_DEFAUT=actif" --project-ref fwvrqngbafqdaekbdfnm --yes
```
Essai : refaire 10.7 n° 8 dans une NOUVELLE conversation sans habillage → Mimmo présente directement un devis qui dit
« Mimmo choisit par défaut : … (modifiable) », sans la carte « Habiller le projet » ; « oui » → travail créé.
Retour arrière : `npx supabase secrets unset COPILOT_HABILLAGE_PAR_DEFAUT --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Retours arrière (résumé, ordre inverse)
Interrupteurs : `secrets unset COPILOT_HABILLAGE_PAR_DEFAUT` ; `secrets unset COPILOT_LECTURE_REPONSES` + variable Vercel.
Studio : `git branch -f main 04c7de1` + `push --force-with-lease`. Site : `git revert -m 1` de la fusion. `copilot-chat` :
depuis `chat-risques-1` ou a80acb32 selon le constat. Risques : depuis a80acb32. Secrets : `unset RENDU_COMMANDES_ESSAI`
(vente refermée) ; `unset RENDU_DEVIS_SECRET` (commande fermée pour tous). `import-plans-v1` : depuis a80acb32.
`commande-image-v1` : déconseillé (voir 4.2). `commande-image-depot-v1` : `functions delete`. Migrations : fichiers de
`supabase\migrations_rollback\` (20261203141500 puis 20261203130000). Branches : `push origin --delete`. Toujours avec
`--yes` et sans redirection de sortie.

## Restes (non bloquants)
- Deux tests « GARDE » de `copilot-chat/agent/vis57-habillage.test.ts` décrivent l'ancienne exigence : à réécrire avec
  l'accord d'Albé, puis retirer l'interrupteur `COPILOT_HABILLAGE_PAR_DEFAUT` (journal § 4).
- Contrôles restés dans le panneau de droite (« Relancer », carte de scénario du film) : à arbitrer (journal § 8).
- Outil `commander_image` du chat éteint (`COPILOT_COMMANDE_IMAGES`) : passerait par le même verrou s'il était allumé.
- Lanceurs SQL IMAGES-1/2 à relancer sur une machine avec PostgreSQL ; RunPod sur décision d'Albé.
