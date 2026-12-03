# PLAN DE MISE EN PRODUCTION n° 6 — branches `mpp-integration-6` (site b9168c97+, Studio 04c7de1) — remplace le n° 5

Rien n'est poussé, déployé, migré ni posé (secret) sans l'accord d'Albé. Chaque étape est indépendante ; s'arrêter après
n'importe laquelle laisse la production cohérente. Supabase : `fwvrqngbafqdaekbdfnm`. Toutes les commandes : PowerShell.
Contenu : RELECTURE-PLANS-1 + 2 (relecture des plans par Sonnet, corrections écrites dans une nouvelle version du projet,
mémoire serveur), DOSSIER-BANQUE-1 + BROCHURE-2 (dossier de financement et brochure PDF / Word dans le navigateur),
LECTURE-PLANS-4 (Studio : pièces fermées par les murs, F2 34 → 45 / 53). Détail et résultats : `INTEGRATION-6-journal.md`.
Déjà fait le 03/12 (constaté) : fonctions du plan n° 5, copilot-chat, RISQUES-2 déployés ; `main` du site contient
`mpp-integration-5` (6955a0ec) + VIS-94.

## Étape 0 — Vérifier sous Windows (aucun effet en production)
0.1 Worktree du site et jonction `node_modules` :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -4 mpp-integration-6
git worktree add ..\mimmoza-front-v2-integ6 mpp-integration-6
cd ..\mimmoza-front-v2-integ6
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
0.2 Tests du site (attendu : 0 échec ; VM : front 1 489 / 0, serveur 1 491 et les 16 échecs d'environnement connus) :
```powershell
npm test
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/_shared/plans/relecture.test.ts supabase/functions/relire-plan-v1/tests/relire-plan.test.ts supabase/functions/relire-plan-v1/tests/relire-plan-memoire.test.ts supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/import-plans-v1/tests/import-plans-moteur.test.ts supabase/functions/import-plans-v1/tests/import-plans-corrections.test.ts supabase/functions/projet-core-v1/tests/projet-core.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/relecturePlan2.test.ts src/spaces/copilot/rendu/composants/RelecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/brochure.test.ts src/lib/copiesStudio/copiesStudio.test.ts
```
0.3 ESLint (jamais exécuté dans la VM) et tsc :
```powershell
npx eslint src/spaces/copilot/components/CopilotMessage.tsx src/spaces/copilot/components/DocumentsProjet.tsx src/spaces/copilot/rendu/export src/spaces/copilot/rendu/composants/RelecturePlan.tsx src/spaces/copilot/rendu/composants/CartePlanReconnu.tsx src/spaces/copilot/rendu/relecturePlan.ts src/spaces/copilot/rendu/relecturePlanClient.ts src/spaces/copilot/rendu/cartePlan.ts src/spaces/copilot/rendu/rendrePagePlan.ts
npx tsc -p tsconfig.app.json --noEmit
```
0.4 Studio : worktree, tests, paquet et copies (le `--verifier` du paquet DOIT être lancé depuis ce worktree voisin, dont
`node_modules` est une jonction : le paquet contient les chemins `../mimmozia-studio/node_modules/…`) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-6
git worktree add ..\mimmozia-studio-integ6 mpp-integration-6
cd ..\mimmozia-studio-integ6
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
npx vitest run tests/importPlans/relecturePlans2.test.ts tests/importPlans/lecturePlans4.test.ts tests/importPlans/lecturePlans3.test.ts tests/importPlans/lecturePlans2.test.ts tests/importPlans/importPlansLecteur.test.ts tests/importPlans/importPlansReconnaissance.test.ts tests/importPlans/importPlansAllerRetour.test.ts tests/lecturePlan/lecturePlanD7a.test.ts tests/moteur/moteurAnalysePlan.test.ts
node scripts\paquet-import-plans.mjs --verifier
node scripts\synchroniser-copies-site.mjs ..\mimmoza-front-v2-integ6 --verifier
```
Attendu : vitest 9 fichiers, 96 tests verts (8 + 7 + 7 + 14 + 10 + 5 + 8 + 29 + 8), « paquet à jour … sha256 6d01ec9a… »,
« 0 écart(s) ». Si `--verifier` dit PÉRIMÉ : NE PAS régénérer à l'aveugle ; comparer d'abord le sha256 annoncé.
Retour arrière : aucun (rien n'a changé en production).

## Étape 1 — Pousser les deux branches (accord d'Albé)
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin mpp-integration-6
git -C C:\Users\maigr\Dev\mimmozia-studio push origin mpp-integration-6
```
Retour arrière : `git push origin --delete mpp-integration-6` (dans chacun des deux dépôts).

## Étape 2 — Migration `20261203100000_plan_relectures.sql` (éditeur SQL ; JAMAIS `supabase db push` ici)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ6
Get-Content supabase\migrations\20261203100000_plan_relectures.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL Supabase, exécuter, vérifier « Success », puis Entrée"
```
Vérification (éditeur SQL) — attendu `t | 2 | f` :
```sql
select (select relrowsecurity from pg_class where oid = 'public.plan_relectures'::regclass),
       (select count(*) from pg_policies where tablename = 'plan_relectures'),
       has_table_privilege('anon', 'public.plan_relectures', 'select');
```
Effet : table `plan_relectures` (RLS ; lecture et mise à jour des décisions par le propriétaire ; écriture par
relire-plan-v1 seulement). Sans elle, la relecture marche quand même (mémoire locale au navigateur, `memoire: null`).
Retour arrière (supprime les relectures mémorisées ; versions de projet et jetons débités restent) :
```powershell
Get-Content supabase\migrations_rollback\20261203100000_plan_relectures_rollback.sql -Raw | Set-Clipboard
```
puis coller et exécuter dans l'éditeur SQL.

## Étape 3 — Fonctions (accord d'Albé), depuis le worktree integ6
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ6
node scripts/taille-fonction.mjs relire-plan-v1
node scripts/taille-fonction.mjs import-plans-v1
npx supabase functions deploy relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm
```
Mesuré dans la VM : relire-plan-v1 **0,129 Mo** (NOUVELLE fonction, `verify_jwt = true` dans `config.toml`) ;
import-plans-v1 **3,160 Mo** (nouveau paquet : lecture LP4 + corrections ; en-tête `x-mimmoza-relecture: validee`).
Aucun nouveau secret (`ANTHROPIC_API_KEY` existe ; `COPILOT_MODEL_SONNET` facultatif).
`copilot-chat` : INCHANGÉ par cette intégration (déjà déployé le 03/12) → pas de redéploiement. Pour contrôle seulement :
`node scripts/preparer-deploiement.mjs copilot-chat ; node scripts/taille-fonction.mjs copilot-chat --max 4000000` → 3,745 Mo.
Aucune autre fonction touchée.
Retour arrière : `relire-plan-v1` → `npx supabase functions delete relire-plan-v1 --project-ref fwvrqngbafqdaekbdfnm`
(le site affiche alors l'erreur de relecture, rien d'autre ne casse) ; `import-plans-v1` → redéployer depuis
`C:\Users\maigr\Dev\mimmoza-front-v2-integ5` (même commande).

## Étape 4 — Secret `PROJET_CORE_ACCEPTER_V2` (À DISCUTER, pas obligatoire)
Ce qu'il change s'il vaut `1` (secret commun à toutes les fonctions du projet) : `projet-core-v1` et `import-plans-v1`
(qui embarque le code de projet-core) ACCEPTENT les versions ProjectGraph v2. Concrètement :
- un plan importé (`analyser_plan`) est ENREGISTRÉ comme nouvelle version du projet si la conversation est rattachée à un
  projet ; aujourd'hui il est lu et affiché, mais « Non enregistré : … PROJET_CORE_ACCEPTER_V2 non activée » ;
- le bouton « Enregistrer les corrections validées dans le projet » (RELECTURE-PLANS-2) écrit une version
  « utilisateur » ; sans le secret, il répond la même raison et n'écrit rien.
- Contrôle appliqué aux v2 : enveloppe + schéma JSON v2 du Studio seulement (`invariants: 'schema_seul'`), les invariants
  R1-R19 / V1-V12 ne sont PAS encore vérifiés côté serveur. Les versions v1 ne changent pas.
Pose (tableau de bord → Edge Functions → Secrets, ou) :
```powershell
npx supabase secrets set PROJET_CORE_ACCEPTER_V2=1 --project-ref fwvrqngbafqdaekbdfnm
```
Retour arrière : `npx supabase secrets unset PROJET_CORE_ACCEPTER_V2 --project-ref fwvrqngbafqdaekbdfnm` (les versions
déjà écrites restent).

## Étape 5 — Site : fusionner dans `main` (Vercel déploie)
`main` (6955a0ec) contient déjà integ5 + VIS-94 ; essai de fusion dans la VM : aucun conflit.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git merge --no-ff mpp-integration-6 -m "Mise en production 6 : relecture des plans, dossier banque, brochure, lecture LP4"
git push origin main
```
Visible : sous la dernière réponse du chat « Dossier banque PDF · Word — Brochure PDF · Word » (si urbanisme, marché ou
bilan dans la conversation) ; formulaire « Compléter la brochure » ; sur une carte « plan reconnu » : relecture par
Sonnet (payante, 1 à 2 jetons par page), Accepter / Refuser, « Enregistrer les corrections validées dans le projet ».
À faire APRÈS l'étape 3 (sinon le bouton de relecture appelle une fonction absente).
Retour arrière : `git revert -m 1 <commit de fusion> ; git push origin main`.

## Étape 6 — Studio : `main` en avance rapide (le dépôt principal est sur la branche `mpp-projectgraph` : ne pas la changer)
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch . mpp-integration-6:main
git log --oneline -1 main
git push origin main
```
`git fetch . x:main` refuse tout ce qui n'est pas une avance rapide (main f9a0b40 est un ancêtre de 04c7de1).
Retour arrière : `git branch -f main f9a0b40` puis `git push --force-with-lease origin main` (seulement si nécessaire).

## Étape 7 — Service moteur (planches lourdes) — facultatif
Le service moteur (`mimmozia-studio-moteur`, branche `service-moteur`) lit son propre paquet : LP4 ne s'y applique
qu'avec le nouveau paquet. Le service lit `MOTEUR_PAQUET_IMPORT_PLANS` au démarrage :
```powershell
$env:MOTEUR_PAQUET_IMPORT_PLANS = "C:\Users\maigr\Dev\mimmozia-studio-integ6\paquets\importPlans\importPlans.mjs"
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmozia-studio-moteur\services\moteur\DEMARRER-MOTEUR.ps1 -TestFictif
```
puis, si « ISSUE : termine », relancer sans `-TestFictif` dans la même fenêtre. Non vérifié dans la VM avec le code de la
branche `service-moteur` (seul `moteurAnalysePlan` 8/8 l'a été, avec le code de mpp-integration-6).
Retour arrière : fermer la fenêtre, relancer sans la variable.

## Étape 8 — Essai réel de la relecture (après étapes 2 et 3 ; mots de passe dans la SESSION seulement)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ6
$env:SUPABASE_URL = "https://fwvrqngbafqdaekbdfnm.supabase.co"
$env:SUPABASE_ANON_KEY = Read-Host "Clé PUBLIQUE (anon / publishable)"
$env:MIMMOZA_ESSAI_EMAIL = Read-Host "E-mail du compte d'essai"
$s = Read-Host "Mot de passe du compte d'essai" -AsSecureString
$env:MIMMOZA_ESSAI_MOT_DE_PASSE = [Net.NetworkCredential]::new('', $s).Password
node scripts\essai-relecture-plans.mjs
node scripts\essai-relecture-plans.mjs --confirmer-depense
Remove-Item Env:MIMMOZA_ESSAI_MOT_DE_PASSE -ErrorAction SilentlyContinue
```
Attendu : 401 sans compte ; puis (avec `--confirmer-depense`) UN appel réel sur une image FICTIVE, coût 1 à 2 jetons
(0,10 à 0,20 € HT), solde avant − après = débit annoncé ; relance : `deja_relue`, débit 0 (si la table existe).
402 : seulement avec un compte de test à 0 jeton (`MIMMOZA_ESSAI_VIDE_EMAIL` / `..._MOT_DE_PASSE`, voir RELECTURE-PLANS-2 § 6).

## Étape 9 — Essais manuels (site en production ou `npm run dev` dans le worktree integ6)
- Dossier banque : conversation « bilan pour 1 200 m² de SDP, 5 200 €/m², terrain 900 000 € » + synthèse d'urbanisme +
  étude de marché → sous la dernière réponse « Dossier banque PDF » et « Word » : chaque chiffre a sa source, manques
  écrits « non renseigné ».
- Brochure : même conversation + « équipements à proximité » + un rendu → « Brochure PDF / Word », lire le récapitulatif
  des manques, « Compléter la brochure » (typologies « T2 : 6 logements, 42 à 46 m², à partir de 189 000 € », adresse,
  contact), retélécharger : aucune marge / coût / bilan dans la brochure.
- Relecture : joindre un PDF de plan à une conversation rattachée à un projet → carte « plan reconnu » → relecture →
  accepter une correction → « Enregistrer les corrections validées dans le projet » (avec l'étape 4 : nouvelle version
  « Plan corrigé après relecture » ; sans : raison affichée). Rouvrir sur un autre appareil : relecture retrouvée sans débit.

## Étapes encore ouvertes du plan n° 5 (si pas déjà faites)
10. Interrupteur `COPILOT_SYNTHESE_URBANISME=actif` (URBA-1) puis bancs réels ORCH-3 (O3a–O3e, R26a, R26b), un à la fois.
11. Ménage de la base MENAGE-1 (avant DVF) : lot A (15 index, ≈ 1,5 Go) et B1 (purge du journal cron), rapport
    `docs/mon-petit-promoteur/MENAGE-1-rapport.md` ; B2 (VACUUM FULL `cadastre_parcelles`, ≈ 2,6 Go) la nuit.
12. Disque PROVISIONNÉ (tableau de bord → Database → Disk) : besoin ≈ 19 à 20 Go (base 15 Go au 02/12 − ménage ≈ 4 Go
    + DVF 8,3 Go).
13. DVF national : migration `supabase/migrations/20261202120000_dvf_mutations.sql` (retour arrière :
    `supabase/migrations_rollback/20261202120000_dvf_mutations_rollback.sql`), puis import reprenable
    (`scripts/dvf/importer-dvf.mjs`, commande exacte dans `DVF-IMPORT-1-journal.md`), puis copie de
    `scripts/dvf/dvf-mise-a-jour.workflow.yml` dans `.github/workflows/` (commit séparé).
14. Modèle Sonnet 5.5 : secret `COPILOT_MODEL_SONNET=claude-sonnet-5-5` (banc 18/18) — s'applique aussi à relire-plan-v1
    (sinon `ANTHROPIC_MODEL`, puis `claude-sonnet-4-6`) ; le plafond de coût de la relecture a été calculé pour Sonnet 4.6.
    Retour arrière : supprimer le secret.

## À intégrer (en attente d'Albé)
- Couvertures par défaut du dossier banque : choix d'Albé attendu ; non traité dans ce lot.
- Livrables `dossier_banque` / `brochure` dans la grille du chat (DOSSIER-BANQUE-1 § 7 ; touche `copilot-chat`).

## Retours arrière (résumé)
Fonctions : redéployer depuis le worktree integ5 (import-plans-v1) ou supprimer relire-plan-v1. Migration : script de
rollback. Secret : `secrets unset`. Site : `git revert -m 1` du commit de fusion. Studio : `branch -f main f9a0b40`.
