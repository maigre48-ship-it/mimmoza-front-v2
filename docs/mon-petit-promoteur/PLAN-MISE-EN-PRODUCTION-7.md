# PLAN DE MISE EN PRODUCTION n° 7 — site `mpp-integration-7`, Studio `mpp-integration-6` (04c7de1) — remplace le n° 6

Rien n'est poussé, déployé, migré ni posé (secret) sans l'accord d'Albé. Chaque étape est indépendante ; s'arrêter après
n'importe laquelle laisse la production cohérente. Supabase : `fwvrqngbafqdaekbdfnm`. Toutes les commandes : PowerShell.
Contenu : tout le n° 6 (RELECTURE-PLANS-1 + 2, DOSSIER-BANQUE-1 + BROCHURE-2, LECTURE-PLANS-4) + MISSION-CARTE-2
(mission à la carte réelle), IMAGES-1 (commande d'images en jetons), CALCULS-NAVIGATEUR-1 (plans lourds lus dans le
navigateur), branchements du chat d'INTEGRATION-7. Détail et résultats : `INTEGRATION-7-journal.md`.
Déjà fait (constaté) : `main` du site contient `mpp-integration-5` ; migrations MC-0 et MC-0b APPLIQUÉES en production
(les 6 fonctions SQL existent) — ne pas les rejouer ; `COPILOT_SYNTHESE_URBANISME` déjà actif.
Ne JAMAIS lancer `npx supabase db push` : toutes les migrations passent par l'éditeur SQL, une à une.

## Étape 0 — Vérifier sous Windows (aucun effet en production)
0.1 Worktree du site :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -8 mpp-integration-7
git worktree add ..\mimmoza-front-v2-integ7 mpp-integration-7
cd ..\mimmoza-front-v2-integ7
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
0.2 Tests (attendu : 0 échec ; VM : front 1 504 / 0, serveur 1 545 et les 16 échecs d'environnement connus) :
```powershell
npm test
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/agent/commande-image.test.ts supabase/functions/copilot-chat/agent/commande-image-allume.test.ts supabase/functions/copilot-chat/agent/integration7-documents.test.ts supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts supabase/functions/_shared/mission-carte/port-supabase.test.ts supabase/functions/_shared/rendu/tests/commande.test.ts supabase/functions/commande-image-v1/tests/handler.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts supabase/functions/import-plans-v1/tests/lecture-navigateur.test.ts supabase/functions/import-plans-v1/tests/integration7-corrections-navigateur.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts
node --import ./scripts/crochets-tests.mjs --test src/lib/securite/securiteP0.test.ts src/lib/studio/commandeImageLogique.test.ts src/spaces/copilot/plans-navigateur/capaciteAppareil.test.ts src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/brochure.test.ts
```
0.3 ESLint et tsc (jamais exécutés en entier dans la VM) :
```powershell
npx eslint supabase/functions/copilot-chat/agent/commande-image.ts supabase/functions/copilot-chat/agent/reponse-blocs.ts supabase/functions/import-plans-v1/handler.ts src/spaces/copilot/plans-navigateur src/spaces/copilot/pieces-jointes/televersement.ts src/spaces/copilot/MimmozIAPage.tsx src/lib/studio src/spaces/copilot/rendu/composants/ConfigurateurMission.tsx
npx tsc -p tsconfig.app.json --noEmit
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
```
0.4 Studio : inchangé depuis le n° 6 (`mpp-integration-6` = 04c7de1) — reprendre l'étape 0.4 du plan n° 6 si elle n'a
pas été faite (worktree `..\mimmozia-studio-integ6`, vitest 96 tests, `paquet-import-plans.mjs --verifier` → sha256
6d01ec9a…, `synchroniser-copies-site.mjs ..\mimmoza-front-v2-integ7 --verifier` → 0 écart).
Retour arrière : aucun.

## Étape 1 — Pousser (accord d'Albé)
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin mpp-integration-7
git -C C:\Users\maigr\Dev\mimmozia-studio push origin mpp-integration-6
```
Retour arrière : `git push origin --delete mpp-integration-7` (site).

## Étape 2 — Migration `20261203100000_plan_relectures.sql` (inchangée depuis le n° 6)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ7
Get-Content supabase\migrations\20261203100000_plan_relectures.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
Vérification (attendu `t | 2 | f`) :
```sql
select (select relrowsecurity from pg_class where oid = 'public.plan_relectures'::regclass),
       (select count(*) from pg_policies where tablename = 'plan_relectures'),
       has_table_privilege('anon', 'public.plan_relectures', 'select');
```
Retour arrière : `Get-Content supabase\migrations_rollback\20261203100000_plan_relectures_rollback.sql -Raw | Set-Clipboard`, coller, exécuter.

## Étape 3 — Migration `20261203120000_images1_rendu_commandes.sql` (IMAGES-1 ; aucune dépense)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ7
Get-Content supabase\migrations\20261203120000_images1_rendu_commandes.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
Vérification (attendu : `t | t | f | f` puis 3 lignes `rendu_commande_regler`, `rendu_commande_reserver`, `rendu_commande_soumise`) :
```sql
select (select relrowsecurity from pg_class where oid = 'public.rendu_commandes'::regclass),
       has_table_privilege('authenticated', 'public.rendu_commandes', 'select'),
       has_table_privilege('authenticated', 'public.rendu_commandes', 'insert'),
       has_function_privilege('authenticated', 'public.rendu_commande_reserver(uuid, text, uuid, text, jsonb, text, jsonb, jsonb, text, integer, numeric)', 'execute');
select proname from pg_proc where proname like 'rendu_commande_%' order by 1;
```
Le retour arrière est désormais dans `supabase\migrations_rollback\` (INTEGRATION-7 l'a sorti de `migrations\`, où
`db push` l'aurait appliqué) ; il est REFUSÉ tant qu'une commande n'est pas réglée :
```powershell
Get-Content supabase\migrations_rollback\20261203120000_images1_rendu_commandes_rollback.sql -Raw | Set-Clipboard
```

## Étape 4 — Secret `RENDU_DEVIS_SECRET` (signature des devis d'images ; obligatoire pour commande-image-v1)
```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
npx supabase secrets set RENDU_DEVIS_SECRET=([Convert]::ToBase64String($b)) --project-ref fwvrqngbafqdaekbdfnm
Remove-Variable b
```
Ne pas poser `RENDU_EXECUTEUR`, `RUNPOD_*` ni `BFL_API_KEY` : sans eux les commandes partent sur le PC d'Albé (aucune
dépense externe). RunPod / BFL : plus tard (IMAGES-1 § 7d-e).
Retour arrière : `npx supabase secrets unset RENDU_DEVIS_SECRET --project-ref fwvrqngbafqdaekbdfnm` (la fonction répond
alors « pas encore ouverte »).

## Étape 5 — Fonctions (accord d'Albé), depuis le worktree integ7
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ7
node scripts/taille-fonction.mjs relire-plan-v1
node scripts/taille-fonction.mjs import-plans-v1
node scripts/taille-fonction.mjs commande-image-v1
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm }
```
(copie compacte, même procédure que TAILLE-1 § 5.1 et plan n° 5 § 1.2 : la liste « Uploading asset (copilot-chat):
supabase/.deploiement/copilot-chat/… » doit apparaître, sans « failed to read file ».)
Mesuré dans la VM : relire-plan-v1 **0,129 Mo** ; import-plans-v1 **3,186 Mo** (relecture + lecture navigateur) ;
commande-image-v1 **0,174 Mo** (NOUVELLE, `verify_jwt = true`) ; copilot-chat **3,794 Mo** (< 4 Mo).
Tous les interrupteurs restant éteints, copilot-chat se comporte comme avant (goldens identiques).
Retour arrière : relire-plan-v1 / commande-image-v1 → `npx supabase functions delete <nom> --project-ref fwvrqngbafqdaekbdfnm` ;
import-plans-v1 et copilot-chat → redéployer depuis `C:\Users\maigr\Dev\mimmoza-front-v2-integ5` (mêmes commandes).

## Étape 6 — Secret `PROJET_CORE_ACCEPTER_V2` (À DISCUTER) — identique à l'étape 4 du plan n° 6.
```powershell
npx supabase secrets set PROJET_CORE_ACCEPTER_V2=1 --project-ref fwvrqngbafqdaekbdfnm
```
Retour arrière : `npx supabase secrets unset PROJET_CORE_ACCEPTER_V2 --project-ref fwvrqngbafqdaekbdfnm`.

## Étape 7 — Site : fusionner dans `main` (Vercel déploie) — APRÈS l'étape 5
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git merge --no-ff mpp-integration-7 -m "Mise en production 7 : relecture, dossier banque, brochure, mission à la carte, commande d'images, plans lus dans le navigateur"
git push origin main
```
Visible : tout le n° 6 ; plan lourd lu dans le navigateur (« Annuler la lecture ») ; l'adresse du configurateur de
mission voyage avec la validation. Retour arrière : `git revert -m 1 <commit de fusion> ; git push origin main`.

## Étape 8 — Studio : `main` en avance rapide — identique à l'étape 6 du plan n° 6
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch . mpp-integration-6:main
git push origin main
```

## Étape 9 — Service moteur (facultatif) — identique à l'étape 7 du plan n° 6.

## Étape 10 — Interrupteurs, UN à la fois, dans cet ordre (chacun avec son retour arrière)
```powershell
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
10.1 `COPILOT_SYNTHESE_URBANISME` : déjà `actif` → vérifier sa présence dans la liste, rien à poser.
10.2 `COPILOT_FN_RISKS` et `COPILOT_FN_DVF` : vérifier qu'ils sont posés (valeurs attendues : nom de la fonction de
risques et `dvf-comparables-v1`) ; sinon M04 / M05 sont « impossibles ici ». Si absents :
```powershell
npx supabase secrets set COPILOT_FN_DVF=dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm
```
(et `COPILOT_FN_RISKS` avec la valeur indiquée dans `RISQUES-2-journal.md`).
10.3 Mission à la carte (MC-0 / MC-0b déjà en base) :
```powershell
npx supabase secrets set COPILOT_MISSION_CARTE=actif --project-ref fwvrqngbafqdaekbdfnm
```
Essai réel (étape 11.1). Retour arrière : `npx supabase secrets unset COPILOT_MISSION_CARTE --project-ref fwvrqngbafqdaekbdfnm`.
10.4 Commande d'images (APRÈS les étapes 3, 4, 5) — ATTENTION : la fonction ne lit pas le statut « bientôt » de M14 :
allumé, l'outil est offert à TOUS les comptes (1 490 jetons la vue). L'allumer pour l'essai 11.3, puis l'éteindre tant
que l'ouverture de M14 n'est pas décidée :
```powershell
npx supabase secrets set COPILOT_COMMANDE_IMAGES=actif --project-ref fwvrqngbafqdaekbdfnm
# … essai 11.3 …
npx supabase secrets unset COPILOT_COMMANDE_IMAGES --project-ref fwvrqngbafqdaekbdfnm
```
Effet allumé : outil `commander_image` ; le devis d'un aperçu d'image dit « Les images de commercialisation … se
commandent ensuite en jetons » au lieu de « les rendus ne sont pas facturés aujourd’hui ».
(Facultatif, à part : `COPILOT_REPONSE_BLOCS=actif` affiche la grille « Documents du projet » ; retour arrière `unset`.)

## Étape 11 — Essais réels (compte de TEST ; mots de passe dans la session seulement)
11.1 Pack express (290 jetons) : solde du compte de test ≥ 290 (attribution par l'écran admin, avec motif). Dans le
chat : « Je voudrais le pack express pour <numéro + voie + commune> » → configurateur au VRAI solde → « Pack express »,
Valider, Confirmer → parcelle, contraintes réglementaires, risques, « Débité : 290 jetons ». Contrôles SQL et rejeu :
`MISSION-CARTE-2-journal.md` § 5 (requêtes en lecture seule). Puis pack Faisabilité (1 190 jetons) en zone dense.
11.2 Relecture : étape 8 du plan n° 6 (`node scripts\essai-relecture-plans.mjs`, puis `--confirmer-depense`).
11.3 Commande d'image (PC d'Albé allumé, worker de rendu lancé ; compte de test ≥ 1 490 jetons) :
1. dans le chat, faire un APERÇU d'image (devis, « oui ») et attendre « terminé » (`studio_etat_rendu`) ;
2. « Je voudrais la version de commercialisation de cette image, vue rue » → devis en jetons, RIEN de réservé ;
3. répondre « oui, je commande » → « Commande enregistrée : 1490 jetons réservés » ;
4. « où en est ma commande ? » jusqu'à la livraison (image légendée « Rendu du projet — non contractuel ») ;
5. contrôle (éditeur SQL, lecture seule) :
```sql
select id, statut, executeur, jetons_devis, jetons_factures, jetons_rembourses, cree_le
  from public.rendu_commandes order by cree_le desc limit 3;
```
Attendu : `livree`, facturé = prix des vues livrées, le reste rendu ; un échec ou une annulation = tout rendu.
11.4 Lecture navigateur : `CALCULS-NAVIGATEUR-1-journal.md` § 8 (Chrome / Edge puis Firefox, planche A0-4).

## Étape 12 — Essais manuels du n° 6 (dossier banque, brochure, relecture) — étape 9 du plan n° 6.

## Étapes encore ouvertes (reprises du n° 6, si pas déjà faites)
13. Bancs réels ORCH-3 (O3a–O3e, R26a, R26b), un à la fois.
14. Ménage MENAGE-1 (lots A et B1 ; B2 la nuit), disque provisionné (≈ 19 à 20 Go), DVF national (migration
    `20261202120000_dvf_mutations.sql` par l'éditeur SQL, import reprenable, workflow), modèle Sonnet 5.5
    (`COPILOT_MODEL_SONNET=claude-sonnet-5-5`) — détails : plan n° 6, étapes 11 à 14.

## À intégrer (en attente d'Albé)
- Grille de prix M17 / M18 et ouverture de M14 (nouvelle version de grille, procédure MC-0).
- Couvertures par défaut du dossier banque.
- Lecture navigateur avec réponses (INTEGRATION-7 § 3.3) ; carte de devis / suivi des images dans le site.

## Retours arrière (résumé)
Interrupteurs : `secrets unset` (ordre inverse : COMMANDE_IMAGES, MISSION_CARTE). Fonctions : supprimer relire-plan-v1 /
commande-image-v1, redéployer import-plans-v1 et copilot-chat depuis le worktree integ5. Migrations : scripts de
`supabase\migrations_rollback\`. Secrets : `unset`. Site : `git revert -m 1` du commit de fusion. Studio : `branch -f main f9a0b40`.
