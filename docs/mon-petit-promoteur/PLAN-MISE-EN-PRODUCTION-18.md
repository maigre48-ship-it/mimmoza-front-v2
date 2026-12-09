# Plan de mise en production n° 18 (09/12/2026)

Branches : site `mpp-integration-18` (dépôt `mimmoza-front-v2`) = commit « Intégration 18 : journal et plan … » (parent
**51404953**). **Studio : non concerné** — il reste sur **a7af9e4** (`mpp-integration-16` du Studio), inchangé ; aucune
étape Studio dans ce plan. Journal : `docs/mon-petit-promoteur/INTEGRATION-18-journal.md`.
Contenu :
- **BANQUE-DECLENCHEMENT-1** (phases 1 à 3) : « dossier banque » / « brochure » ouvrent la mission à la carte avec **M17**
  / **M18** cochés ; la Conclusion du document n'est plus l'annonce du travail ; M13 élargit sa recherche du prix du neuf
  puis attend une saisie ; sur un terrain bâti, M13 et M17 attendent la précision du projet ; **champ de saisie sur la
  carte** (action `repondre_mission`, `ReponseMission.tsx`) ; migration FACULTATIVE `mission_module_attendre`.
- **DEALS-BASE-3** : import D5 de l'ancienne clé nue (sur demande), suppression de compte (`delete-account-v1` :
  `marchand_deals` par cascade + anonymisation de `supprime_par`), lecture paginée (`lireParPages`) — `VITE_DEALS_EN_BASE`
  reste **ÉTEINT** en Production.
- **MACRO-RATES-2** : `macro-rates-refresh-v1` réessaie à délai croissant (2 s, 8 s, 30 s), répond **207** en cas de
  succès partiel, accepte une reprise `startPeriod`.

**Prérequis** : la mise en production n° 17 est **terminée** (site `main` = fusion de `mpp-integration-17` ab40fb50,
`copilot-chat` en copie compacte 224 fichiers ≈ 3 267 816 o, `market-study-*` redéployées, migration audit2 appliquée ;
la migration `marchand_deals` seulement si Albé a lancé l'étape 6 de la n° 17).
**Règles** : déploiements `--yes`, sortie NON redirigée ; contrôler la VERSION après chaque déploiement ; s'arrêter au
premier écart avec l'attendu. Fonctions redéployées : **`delete-account-v1`**, **`macro-rates-refresh-v1`**
(`--no-verify-jwt`), **`copilot-chat`** (copie compacte) — et aucune autre (graphe des imports, journal § 4).
**Le site passe AVANT `copilot-chat`** (ou en même temps) : la carte d'attente exige le nouveau site. Migration **par
l'éditeur SQL**, jamais `db push`. `VITE_DEALS_EN_BASE` n'est posée NULLE PART en Production. Aucune dépense nouvelle.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Node et worktree :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 mpp-integration-18
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ18 mpp-integration-18
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ18\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
Attendu : `node --version` **v22.18 ou plus** (sinon s'arrêter : la copie compacte ne peut pas être générée) ; en tête
« Intégration 18 : journal et plan … » puis **51404953**. Si le dossier existe déjà, ne pas le recréer. Retour arrière :
`cmd /c rmdir ..\mimmoza-front-v2-integ18\node_modules` puis `git worktree remove ..\mimmoza-front-v2-integ18`.

0.2 Site — `npm test`, `tsc -b`, ESLint (**NON faits dans la VM**), puis tests ciblés, banc, copie :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ18
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ18.txt
"npm test : code $LASTEXITCODE"
Select-String -Path C:\Users\maigr\Dev\_mimmoza-agents\tests-integ18.txt -Pattern "^not ok" | Select-Object -First 20
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ18.txt
"tsc -b : code $LASTEXITCODE"
npx eslint src/spaces/copilot/agent/PanneauMissions.tsx src/spaces/copilot/agent/agentLogique.ts src/spaces/copilot/document/documentModele.ts src/spaces/copilot/rendu/composants/BlocActions.tsx src/spaces/copilot/rendu/composants/GrilleLivrables.tsx src/spaces/copilot/rendu/composants/ReponseMission.tsx src/spaces/copilot/rendu/livrablesMission.ts src/spaces/copilot/rendu/reponseMission.ts src/spaces/marchand/shared/marchandDealsSync.ts src/spaces/marchand/shared/marchandDealsSync.branchement.ts src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx
"eslint : code $LASTEXITCODE"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/document/chatFiabilite2.test.ts src/spaces/copilot/document/chatQualite1.test.ts src/spaces/copilot/document/conclusionSansAnnonce.test.ts src/spaces/copilot/document/documentModele.test.ts src/spaces/copilot/rendu/cartePlanMasse.test.ts src/spaces/copilot/rendu/composants/RelecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts src/spaces/copilot/rendu/configurateur.test.ts src/spaces/copilot/rendu/export/brochure.test.ts src/spaces/copilot/rendu/export/couverture.test.ts src/spaces/copilot/rendu/export/dossierBanque.test.ts src/spaces/copilot/rendu/export/etudeMarche.test.ts src/spaces/copilot/rendu/export/integration11Couverture.test.ts src/spaces/copilot/rendu/export/missionCarte3.test.ts src/spaces/copilot/rendu/integration2.test.ts src/spaces/copilot/rendu/livrablesMission.test.ts src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/relecturePlan2.test.ts src/spaces/copilot/rendu/rendu.test.ts src/spaces/copilot/rendu/reponseMission.test.ts src/spaces/copilot/studio3d/vis21UneSeuleAction.test.ts src/spaces/copilot/agent/agentLogique.test.ts src/spaces/marchand/shared/marchandDealsBase3.test.ts src/spaces/marchand/shared/marchandDealsBase3Branchement.test.ts src/spaces/marchand/shared/marchandDealsSync.test.ts src/spaces/marchand/shared/marchandDealsBranchement.test.ts src/spaces/marchand/shared/marchandDealsBase.test.ts
node --test supabase/functions/delete-account-v1/marchandDeals.test.ts
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/banque-declenchement-1.test.ts supabase/functions/copilot-chat/agent/banque-declenchement-1-phase2.test.ts supabase/functions/copilot-chat/agent/banque-declenchement-1-phase3.test.ts supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts supabase/functions/_shared/mission-carte/execution.test.ts supabase/functions/_shared/mission-carte/port-supabase.test.ts supabase/functions/macro-rates-refresh-v1/logique.test.ts supabase/functions/macro-rates-refresh-v1/macro-rates-2.test.ts supabase/functions/copilot-chat/allegement-deploiement.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs delete-account-v1 --max 4000000
node scripts/taille-fonction.mjs macro-rates-refresh-v1 --max 4000000
git status --short
```
Attendu :
- `npm test` code 0 (aucun « not ok ») ; `tsc -b` code 0, aucun « error TS » ; ESLint code 0 (ou seulement des
  avertissements déjà présents sur `mpp-integration-17`) — ces trois-là **ne sont pas faits dans la VM** ;
- front ciblé **191/191** (27 fichiers) ; `delete-account-v1/marchandDeals` **4/4** ;
- goldens **17, 11, 11, 4, 10** (aucune régénération) ; puis **14 + 13 + 10 + 8 + 3 + 8 + 10 + 4 + 14 + 4 + 5 = 93** ;
- banc « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06**, « 0 régression(s) » ;
- tsc du chat sans sortie ;
- copie « **226 fichiers, 3 302 762 octets** » (quelques octets d'écart possibles selon Node ; marge ≈ 697 Ko),
  `taille-fonction` sans ÉCHEC, `--verifier` « **0 écart** » ;
- `delete-account-v1` « **2 fichiers téléversés, 8549 octets** » ; `macro-rates-refresh-v1` « **3 fichiers téléversés,
  25508 octets** » ;
- `git status` vide (`supabase/.deploiement/` et `evals/copilot/fiabilite/resultats/` sont ignorés). Sinon s'arrêter.

0.3 Copies Studio → site (Studio inchangé, a7af9e4) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch origin
git log --oneline -1 origin/main
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ18 a7af9e4
cd ..\mimmozia-studio-integ18
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ18 --verifier
cd C:\Users\maigr\Dev\mimmozia-studio
git worktree remove ..\mimmozia-studio-integ18
```
Attendu : Studio `origin/main` = **a7af9e4** ; « **41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s)** ».
Tout écart : s'arrêter.

0.4 Préparer d'avance le RETOUR ARRIÈRE des trois fonctions (état de la n° 17) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour17 mpp-integration-17
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour17\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour17
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/taille-fonction.mjs delete-account-v1 --max 4000000
node scripts/taille-fonction.mjs macro-rates-refresh-v1 --max 4000000
```
Attendu : tête **ab40fb50** ; copie « **224 fichiers, 3 267 816 octets** » ; `delete-account-v1` « 1 fichiers téléversés,
**4947** octets » ; `macro-rates-refresh-v1` « 3 fichiers téléversés, **13640** octets ». Ce dossier reste en place jusqu'à
la fin de l'étape 6.

## Étape 1 — CONSTAT de la production (lecture seule)
La production attendue est l'état d'APRÈS la mise en production n° 17.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git rev-parse origin/main^2
git diff --stat mpp-integration-17 origin/main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = commit « Mise en production 17 : … » dont le 2ᵉ parent est
**ab40fb5074eec7e45d16dfabe97d70eb6577a730** ; `git diff --stat` **vide** ; `copilot-chat`, `delete-account-v1` et
`macro-rates-refresh-v1` présentes — **noter leurs trois VERSIONS**. Sinon s'arrêter (la n° 17 n'est pas finie, ou `main`
a reçu autre chose — par exemple les branches `banque-*` de l'autre conversation : demander avant de continuer ;
l'essai de fusion du journal § 7 ne montre aucun conflit, mais l'ordre des deux mises en production est à décider).
Puis, Supabase → SQL Editor (lecture seule) :
```sql
select count(*) as fonction_bd1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'mission_module_attendre';
select to_regclass('public.marchand_deals') as table_deals;
select series_key, count(*), max(rate_date) from public.macro_rates group by 1 order by 1;
```
Attendu : `fonction_bd1 = 0` ; `table_deals` = `marchand_deals` si l'étape 6 de la n° 17 a été faite, sinon vide (alors
l'essai 5 de l'étape 6 ci-dessous est sauté) ; **noter** le `max(rate_date)` de chaque série (comparaison à l'étape 4.2).

## Étape 2 — Pousser la branche (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-18
```
Studio : rien à pousser. Retour arrière : `git push origin --delete mpp-integration-18`.

## Étape 3 — Site (Vercel) AVANT copilot-chat, interrupteur des deals ÉTEINT
3.1 Vérifier AVANT que `VITE_DEALS_EN_BASE` n'existe pas en **Production** : Vercel → projet → Settings → Environment
Variables → rechercher `VITE_DEALS_EN_BASE` → aucune ligne Production (une ligne **Preview** seule, posée par la n° 17
étape 6.4, est admise). Si elle existe en Production : la supprimer AVANT la fusion.
3.2 Fusion :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-18 -m "Mise en production 18 : dossier banque et brochure ouvrent la mission à la carte, carte d'attente avec champ de saisie (prix du neuf, terrain bâti), Conclusion sans annonce, import D5 des deals et suppression de compte, taux BCE robustes"
git push origin main
```
`git log --oneline -1` doit montrer la fusion « Mise en production 17 : … » (étape 1) avant la fusion. Conflit :
`git merge --abort` et s'arrêter. Vérifier Vercel « **Ready** » AVANT l'étape 4.3.
3.3 Contrôle (navigateur connecté, site de production, Ctrl+F5) : une conversation existante du chat s'affiche comme
avant ; F12 → Network, filtre `marchand_deals` → ouvrir le Pipeline marchand → **aucune requête** ; pas de bandeau
« Importer … deals ».
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main` (APRÈS avoir remis
`copilot-chat` de la n° 17 s'il a déjà été déployé : un ancien site refuse la carte `repondre_mission`).

## Étape 4 — Fonctions (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, sur `main` à jour)
Graphe des imports (157 fonctions, calculé dans la VM) : **seules** `copilot-chat`, `delete-account-v1` et
`macro-rates-refresh-v1` atteignent un fichier modifié qui change leur comportement (`plu-reglement-v1` lit
`_shared/conversation/blocs.ts`, dont seul un nom d'action inutilisé par elle change : non redéployée). Ordre : les deux
fonctions indépendantes du chat, puis `copilot-chat` (site déjà « Ready »). `TransportError` → relancer la dernière
commande telle quelle.

4.1 `delete-account-v1` (`verify_jwt = true`) et `macro-rates-refresh-v1` (`verify_jwt = false`, appel par le cron) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1
node scripts/taille-fonction.mjs delete-account-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy delete-account-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
node scripts/taille-fonction.mjs macro-rates-refresh-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : `main` = la fusion « Mise en production 18 : … » ; « **2 fichiers téléversés, 8549 octets** » puis « **3 fichiers
téléversés, 25508 octets** » ; VERSIONS de `delete-account-v1` et `macro-rates-refresh-v1` **augmentées de 1**,
`copilot-chat` inchangée. Dashboard → Edge Functions → `macro-rates-refresh-v1` → Details : « Verify JWT » **désactivé**.

4.2 Relance manuelle des taux (comme le cron : secret lu dans Vault `cron_edge_secret`, jamais copié) — Supabase → SQL
Editor :
```sql
select net.http_post(
  url     := 'https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/macro-rates-refresh-v1',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-mimmoza-cron', s.decrypted_secret),
  body    := '{"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]}'::jsonb,
  timeout_milliseconds := 120000
) from vault.decrypted_secrets s where s.name = 'cron_edge_secret';
```
Environ 1 minute plus tard :
```sql
select id, status_code, created, left(content, 800) from net._http_response order by created desc limit 3;
select series_key, count(*), max(rate_date) from public.macro_rates group by 1;
```
Attendu : réponse **200** avec `"ok":true` et `"startPeriod":"2026-11-01"` (un **207** = succès partiel : lire `results`,
la série en échec est indiquée ; relancer plus tard) ; `YC_10Y_AAA_EA` a des lignes jusqu'au dernier jour ouvré publié
(la BCE publie vers 12:00 CET pour la veille), `max(rate_date)` ≥ celui noté à l'étape 1. Puis la même requête avec
`body := '{}'::jsonb` (comportement du cron, toutes séries) → **200**. Un **400** = corps mal formé ; un **401** =
secret refusé (vérifier le nom `cron_edge_secret`) ; 503 persistant de la BCE : Logs de la fonction (« essai n/4 »).
Le cron `refresh_macro_rates_daily` (`10 6 * * *`) n'est pas modifié.

4.3 `copilot-chat` (copie compacte ; **seulement si Vercel est « Ready » à l'étape 3**) :
```powershell
node --version
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/preparer-deploiement.mjs copilot-chat --verifier }
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : Node ≥ v22.18 ; « **226 fichiers** », ≈ **3 302 762 octets** (marge ≈ 697 Ko) ; « 0 écart » ; VERSION de
`copilot-chat` **augmentée de 1**, celles de 4.1 inchangées.
**Essai du chat, AUSSITÔT** (connecté, nouvelle conversation) : « Quels sont les risques au 29 avenue Georges Mandel,
75016 Paris ? » → réponse complète avec la carte Risques, comme après la n° 17. Échec = message d'erreur, réponse vide,
chargement sans fin, ou dans Supabase (Edge Functions → copilot-chat → Logs) « BOOT_ERROR », « worker boot error »,
« SyntaxError », « is not defined », « Cannot find module » → retour arrière immédiat (ci-dessous).

Retours arrière des fonctions (depuis le worktree de l'étape 0.4 ; ne redéployer QUE la fonction en cause) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour17
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions deploy delete-account-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
(tête ab40fb50 : copie 224 fichiers 3 267 816 o ; `delete-account-v1` 4 947 o ; `macro-rates-refresh-v1` 13 640 o.)
Si la migration de l'étape 5 est déjà appliquée, l'ancien `copilot-chat` ne l'appelle pas : aucun effet ; la retirer
quand même (5.4) pour revenir à l'identique.

## Étape 5 — Migration FACULTATIVE par l'ÉDITEUR SQL : `20261209120000_bd1_mission_module_attendre`
APRÈS l'étape 4.3. Ajoute `public.mission_module_attendre(uuid, text)` (SECURITY DEFINER, service_role seulement) : un
module en attente passe `attente_utilisateur` (au lieu de rester `en_attente`), sans débit ni remboursement. Sans elle,
le code garde le comportement de la phase 2 (essais 2 et 3 identiques pour l'utilisateur). À faire seulement si Albé le
décide ; sinon passer à l'étape 6.

5.1 Vérification AVANT (nouvelle requête) :
```sql
select count(*) as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'mission_module_attendre';
select count(*) as modules_attente_utilisateur from public.agent_mission_modules where statut = 'attente_utilisateur';
```
Attendu : `n = 0` ; noter `modules_attente_utilisateur`. (Ne pas lancer le fichier `.verification.sql` AVANT : sa
2ᵉ requête échoue tant que la fonction n'existe pas.) Sinon s'arrêter.

5.2 Migration — copier, coller dans une nouvelle requête, exécuter :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.sql | Set-Clipboard
```
Attendu : « Success. No rows returned ». Une erreur : s'arrêter (`create or replace` : rejouable).

5.3 Vérification APRÈS :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.verification.sql | Set-Clipboard
```
Attendu : « fonction présente » **1** ; `service_role` **true**, `anon` **false**, `authenticated` **false** ; liste des
modules en attente (vide ou inchangée). Advisors → Security : aucune alerte nouvelle sur `mission_module_attendre`
(pas d'EXECUTE pour anon).

5.4 Retour arrière (nouvelle requête ; remet les modules en attente à `en_attente`, puis supprime la fonction) :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261209120000_bd1_mission_module_attendre.rollback.sql | Set-Clipboard
```
Attendu ensuite : la requête 5.1 donne `n = 0`.

## Étape 6 — Essais réels (connecté, compte de test, une fois chacun)
Contrôle commun (SQL Editor, lecture seule), après chaque essai de mission :
```sql
select id, statut, question_en_attente, jetons_reserves, jetons_consommes, cree_le
  from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 2;
select mm.module_code, mm.statut, mm.demarre_le, mm.jetons_debites, mm.jetons_rembourses
  from public.agent_mission_modules mm
 where mm.mission_id = (select id from public.agent_missions where type = 'mission_carte' order by cree_le desc limit 1)
 order by mm.module_code;
```
1. **Dossier banque, terrain NU** : nouvelle conversation « Prépare-moi un dossier banque pour <adresse d'un TERRAIN NU> »
   → configurateur de mission à la carte (pas une étude), pack Faisabilité + **M17 « Dossier banque » coché**, total
   **1 190 jetons**. « Quel taux ma banque peut-elle me proposer ? » → pas de configurateur.
2. **Terrain BÂTI** : même demande pour « Saint-Cloud, 6 parc de la Bérengère » → valider la mission → carte « Mission en
   attente de votre réponse » avec **un champ de saisie** (question : démolition-reconstruction, surélévation, extension
   ou programme) ; **M13 et M17 en attente, rien débité pour eux** (`jetons_debites` 0, `demarre_le` vide ; statut
   `attente_utilisateur` si l'étape 5 est faite, sinon `en_attente`) ; mission `attente_utilisateur`. Répondre dans le
   champ « 40 logements » → reprise : M13 (et, si besoin, question du prix du neuf : essai 3) puis M17 livrés, mission
   close. Une réponse « surélévation » sans chiffre → question reposée, rien repris.
3. **Prix du neuf manquant** : sur une adresse sans programme neuf proche (ou à la suite de l'essai 2) → la carte demande
   le **prix de vente HT du neuf** dans un champ (1 000 à 50 000 € HT/m²) ; saisir « 7500 » → message « Ma réponse :
   7 500 € HT/m² » → M13 et M17 livrés, mission close à **1 190** jetons réservés ; seconde réponse → refusée (rien repris).
4. **Brochure** : « Fais-moi une brochure pour <adresse d'un terrain nu> » → configurateur avec **M18 « Brochure »** et ses
   prérequis M01 M03 M06, total **770 jetons**. « pack plaquette » d'images (VIS-16) → PAS de M18. Le document produit :
   l'encadré Conclusion ne commence plus par « Voici l'analyse… » / « Je vais… ».
5. **Deals, import D5** — seulement si `marchand_deals` existe (étape 1) ; **en local ou en Preview seulement**
   (`VITE_DEALS_EN_BASE` éteint en Production) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ18
Copy-Item ..\mimmoza-front-v2\.env.local .\.env.local
Remove-Item Env:VITE_DEALS_EN_BASE -ErrorAction SilentlyContinue
npm run dev
```
   (éteint, DÉCONNECTÉ, http://localhost:5173 : créer 2 deals, puis Ctrl+C)
```powershell
$env:VITE_DEALS_EN_BASE = "1"
npm run dev
```
   (allumé : se connecter → bandeau « Importer 2 deals trouvés sur ce navigateur ? » → « Plus tard » : disparaît, revient à
   la reconnexion → « Importer » : les 2 deals apparaissent ; F12 → Application → Local Storage : la clé nue
   `mimmoza.marchand.snapshot.v1` a disparu, `u:<id>:mimmoza.marchand.snapshot.v1.nu-importe` existe ; reconnexion : plus
   de bandeau ; puis Ctrl+C)
```powershell
Remove-Item Env:VITE_DEALS_EN_BASE
Remove-Item .\.env.local
```
   Variante Preview : URL de preview Vercel (variable posée pour Preview seulement), mêmes gestes. Suppression de compte
   (compte d'essai jetable, depuis « Mon compte ») → `success: true` ; puis (SELECT) `select count(*) from
   public.marchand_deals where user_id = '<id du compte supprimé>';` → **0**.
6. **Taux BCE** : déjà contrôlés à l'étape 4.2 ; le LENDEMAIN après 06:10 UTC (cron) :
   `select series_key, count(*), max(rate_date) from public.macro_rates group by 1` → `max(rate_date)` avancé ;
   `select status_code, created from net._http_response order by created desc limit 3` → 200 (ou 207, lire le contenu).
7. Le LENDEMAIN : une question au chat et un coup d'œil aux journaux de `copilot-chat`, `delete-account-v1`,
   `macro-rates-refresh-v1` : aucune erreur nouvelle. Ensuite seulement, supprimer `..\mimmoza-front-v2-retour17` (Ménage).
Échec d'un essai : vérifier les VERSIONS (étape 4) et Vercel « Ready », puis retour arrière de la seule pièce en cause.

## Étape 7 — Ce qui n'est PAS fait par ce plan
- `VITE_DEALS_EN_BASE` en Production : décision d'Albé (n° 17, étape 6.5).
- `plu-reglement-v1` : non redéployée (journal § 4).
- Branches `banque-*` : hors de la n° 18 (autre conversation). Essai de fusion jetable de `banque-integration-4` puis
  `banque-chat-prep-1` sur `mpp-integration-18` : 0 conflit, tests banque 137/137 (journal § 7).
- Studio : rien (a7af9e4).

## Retours arrière (ordre inverse)
Migration bd1 : `…bd1_mission_module_attendre.rollback.sql` (5.4) ; fonctions : depuis `..\mimmoza-front-v2-retour17`
(étape 4), `copilot-chat` d'abord ; site : `git revert -m 1` de la fusion (APRÈS le retour de `copilot-chat`) ; deals :
retirer `VITE_DEALS_EN_BASE` de Preview + Redeploy.

## Ménage (à la main, par Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-integ18\node_modules
git worktree remove ..\mimmoza-front-v2-integ18
cmd /c rmdir ..\mimmoza-front-v2-retour17\node_modules
git worktree remove ..\mimmoza-front-v2-retour17
git worktree list
```
(Le retrait de `..\mimmoza-front-v2-retour17` attend la fin de l'étape 6. Si `.env.local` a été copié dans
`..\mimmoza-front-v2-integ18` à l'essai 5 et pas retiré : `Remove-Item ..\mimmoza-front-v2-integ18\.env.local` avant.)

## Récapitulatif pour Codex
```
MISE EN PRODUCTION 18 (Mimmoza, plan du 09/12/2026), APRÈS la n° 17 (site main = fusion de mpp-integration-17 ab40fb50).
Branche : site mimmoza-front-v2 mpp-integration-18 (fusions sans conflit de banque-declenchement-1 feb26095,
deals-base-3 e5b91abf, macro-rates-2 ca1afa92 ; tête « Intégration 18 : journal et plan », parent 51404953).
Studio : non concerné (a7af9e4).
ÉTAPES : 0 vérifs Windows (worktree -integ18 avec jonction node_modules ; Node >= 22.18 ; npm test, tsc -b, ESLint des
11 fichiers src touchés ; front ciblé 27 fichiers 191/191 ; delete-account marchandDeals 4/4 ; goldens 17/11/11/4/10 ;
lots 93 ; banc 63 verts seul rouge FIA-A06 ; tsc chat 0 ; copie copilot-chat 226 fichiers ≈ 3 302 762 o (marge
≈ 697 Ko), --verifier 0 écart ; delete-account-v1 8 549 o ; macro-rates-refresh-v1 25 508 o ; copies Studio a7af9e4 →
site 0 écart ; worktree -retour17 sur mpp-integration-17) ; 1 constat (origin/main^2 = ab40fb50, diff vide, 3 VERSIONS
notées, mission_module_attendre absente, marchand_deals présente ou non, max(rate_date) noté) ; 2 push
mpp-integration-18 ; 3 SITE D'ABORD (VITE_DEALS_EN_BASE absente en Production, merge --no-ff dans main, Vercel Ready) ;
4.1 delete-account-v1 puis macro-rates-refresh-v1 --no-verify-jwt (--yes, VERSIONS +1) ; 4.2 relance net.http_post
(Vault cron_edge_secret) corps {"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]} puis '{}', contrôle
select series_key, count(*), max(rate_date) from public.macro_rates group by 1 ; 4.3 copilot-chat (copie compacte) +
essai du chat aussitôt ; 5 migration FACULTATIVE éditeur SQL 20261209120000_bd1_mission_module_attendre (AVANT n = 0 ;
APRÈS fonction présente 1, service_role true, anon/authenticated false) ; 6 essais : dossier banque terrain nu → M17
coché 1 190 jetons ; Saint-Cloud 6 parc de la Bérengère (bâti) → M13 et M17 en attente, champ sur la carte, rien débité
pour eux ; prix du neuf manquant → champ prix (7 500 € HT/m²) ; brochure → M18 770 jetons ; deals D5 en local/Preview
seulement ; taux BCE le lendemain.
RETOURS ARRIÈRE : rollback bd1 ; fonctions depuis le worktree mpp-integration-17 (copilot-chat d'abord) ; puis
git revert -m 1 du site. MÉNAGE manuel : worktrees -integ18 et -retour17.
```
