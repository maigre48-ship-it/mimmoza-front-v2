# Plan de mise en production n° 16 (08/12/2026)

Branches : site `mpp-integration-16` (dépôt `mimmoza-front-v2`) = commit « Intégration 16 : journal et plan … » (parent
**132fe93f**), Studio `mpp-integration-16` = **a7af9e4** (dépôt `mimmozia-studio`). Journal :
`docs/mon-petit-promoteur/INTEGRATION-16-journal.md`.
Contenu :
- **BRANCHEMENTS-CHAT-1 et 2** (derrière `COPILOT_CHAINE_RENDUS`, **éteint**) : version des plans, plan de visite
  (PONT-VISITE-1, commande `montrer-plan-visite` du Studio), DPGF de la maquette → bilan (`travauxDpgf` envoyé par
  l'écran « BIM & coût des travaux »), film préparé avant la carte. Éteint : chat identique à l'octet.
- **LECTURE-PLANS-8 à 11** : plans de masse reconnus (emprises de tous les bâtiments, espaces extérieurs), carte
  « Plan de masse », nombre de niveaux bâtiment par bâtiment (bloc `mimmoza-plan-niveaux`), paquet `importPlans.mjs`
  (3 012 543 o, sha256 `53c7c5bc…`).
- **BILAN-INDICES-2 à 5** (+ Studio BILAN-INDICES-1 à 3) : barème de rénovation unique recalé (T3 2026), coefficient
  régional (province 1, Île-de-France 1,18, Paris 1,50), cuisine selon la taille, seuil < 50 m², ± 15 %, indexation IPEA ;
  code commune dans les deals ; `code_insee` du deal envoyé au chat depuis la page du deal (jamais pour un autre lieu) ;
  correctif de `mergeContexts` ; Studio : grille BIM en valeur 2026-09 (BT01 139,1).
- **DEALS-BASE-1** : étude, prototype non branché ; **une** migration décidée (privilèges par défaut d'anon).

**Prérequis** : la mise en production n° 15 est **terminée** (site `main` = fusion de `mpp-integration-15` a61e9c5b,
Studio `main` = 2ba262a, `copilot-chat` en copie allégée, `import-plans-v1` au paquet LP-7). Ne pas commencer avant.
**Règles** : déploiements `--yes`, sortie NON redirigée ; s'arrêter au premier écart avec l'attendu. Fonctions
redéployées : **`import-plans-v1`**, **`couts-renovation-v1`**, **`copilot-chat`** (copie compacte) — et aucune autre
(graphe des imports, journal § 4). **Une seule migration**, par l'éditeur SQL : `20261208190000_deals1_defauts_anon_tables`.
`20261208180000_deals1_marchand_deals` n'est **PAS** appliquée (elle attend le branchement DEALS-BASE-2).
`COPILOT_CHAINE_RENDUS` n'est **PAS** posé (étape 8 : décision d'Albé après essai). Aucune dépense nouvelle ; RunPod éteint.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Node et worktrees :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 mpp-integration-16
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ16 mpp-integration-16
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ16\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-16
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ16 mpp-integration-16
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ16\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : `node --version` **v22.18 ou plus** (sinon s'arrêter : la copie compacte ne peut pas être générée) ; site en
tête « Intégration 16 : journal et plan … » puis **132fe93f** ; Studio **a7af9e4**. Si `worktree list` montre déjà un
dossier, ne pas le recréer. Retour arrière : `cmd /c rmdir <dossier>\node_modules` puis `git worktree remove <dossier>`.

0.2 Site — tests, compilation, banc, copie. **`npm test` et `tsc -b` sont à lancer ICI** (non faits dans la VM).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ16
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ16.txt
"npm test : code $LASTEXITCODE"
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ16.txt
"tsc -b : code $LASTEXITCODE"
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/rendu/composants/RelecturePlan.test.ts src/spaces/copilot/rendu/composants/RelecturePlan2.test.ts
node --import ./scripts/crochets-tests.mjs --test src/lib/bim/dpgfContexteChat.test.ts src/lib/bim/bim16Chat.test.ts src/lib/bim/outilBimAgent.test.ts src/lib/copiesStudio/copiesStudio.test.ts src/lib/securite/securiteNettoyage1.test.ts src/lib/studio/chaineRendus/filmVisite2EssaiLocal.test.ts src/lib/studio/chaineRendus/pontVisite1.test.ts src/lib/studio/chaineRendus/siteChaine1.test.ts src/lib/studio/chaineRendus/siteChaine2.test.ts src/lib/studio/vis57HabillageProjet.test.ts src/spaces/copilot/lib/codeInseeDeal.test.ts src/spaces/copilot/plans-navigateur/blocNiveauxPlan.test.ts src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts src/spaces/copilot/plans-navigateur/reponsesPlan.test.ts src/spaces/copilot/rendu/cartePlanMasse.test.ts src/spaces/copilot/rendu/relecturePlan.test.ts src/spaces/copilot/rendu/relecturePlan2.test.ts src/spaces/copilot/rendu/rendu.test.ts src/spaces/copilot/rendu/integration2.test.ts src/spaces/copilot/studio3d/styleFacadeStudio.test.ts src/spaces/copilot/studio3d/usageMaisonDessinMaison.test.ts src/spaces/copilot/studio3d/usageMaisonStudio.test.ts src/spaces/copilot/studio3d/vis45ChatUnique.test.ts src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts src/spaces/investisseur/services/codeCommuneBien.test.ts src/spaces/marchand/services/codeCommuneDeal.test.ts src/spaces/marchand/shared/marchandDealsBase.test.ts
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/branchements-chat-2.test.ts supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts supabase/functions/copilot-chat/agent/plan-niveaux.test.ts supabase/functions/copilot-chat/bilan-indices-5-code-deal.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts supabase/functions/copilot-chat/allegement-deploiement.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts supabase/functions/_shared/finance/marchand/travaux/bilanIndices5.test.ts supabase/functions/couts-renovation-v1/calcul.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts supabase/functions/_shared/copilot-context/snapshot.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
node scripts/taille-fonction.mjs couts-renovation-v1 --max 4000000
git status --short
```
Attendu :
- `npm test` code 0 (aucun « not ok » dans `tests-integ16.txt`) ; `tsc -b` code 0, aucun « error TS » (NON faits dans
  la VM) ; `RelecturePlan` + `RelecturePlan2` verts (NON lancés dans la VM : esbuild Windows) ;
- front ciblé **165/165** (27 fichiers) ;
- goldens **17, 11, 11, 4, 10** (aucune régénération) ; puis **6 + 12 + 5 + 2 + 3 + 6** ; puis **5, 2, 5, 4, 5** ;
  puis **6 + 5 + 4 + 4 + 15 + 5** ; `fiabilite.test.ts` **5/5** ;
- banc « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06**, « 0 régression(s) » ;
- tsc du chat sans sortie ;
- copie « **224 fichiers, ≈ 3 265 696 octets** » (quelques octets d'écart possibles selon la version de Node),
  `taille-fonction` sans ÉCHEC, `--verifier` « **0 écart** » ;
- `import-plans-v1` « **14 fichiers téléversés, 3251608 octets** » ; `couts-renovation-v1` « **5 fichiers téléversés,
  81705 octets** » ;
- `git status` vide (`supabase/.deploiement/` est ignoré). Sinon s'arrêter.

0.3 Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ16
npm run build:server
npx vitest run tests/worker
npx vitest run tests/importPlans/lecturePlans2.test.ts tests/importPlans/lecturePlans3.test.ts tests/importPlans/lecturePlans4.test.ts tests/importPlans/lecturePlans5.test.ts tests/importPlans/lecturePlans6.test.ts tests/importPlans/lecturePlans7.test.ts tests/importPlans/lecturePlans8.test.ts tests/importPlans/lecturePlans9.test.ts tests/importPlans/lecturePlans10.test.ts tests/importPlans/lecturePlans11.test.ts
npx vitest run tests/bim02Grille.test.ts tests/bim02Chiffrage.test.ts tests/bim02Bim01.test.ts tests/bim02Excel.test.ts tests/bim02PrixUtilisateur.test.ts tests/bilanIndices1Bt01.test.ts
npx vitest run tests/pontVisite1.test.ts tests/vis45ChatUnique.test.ts tests/visite3Commande.test.ts tests/bim17Catalogue.test.ts tests/bimCommandesRegistre.test.ts tests/vis54CommandesExterieur.test.ts
node scripts\paquet-import-plans.mjs --verifier
"paquet : code $LASTEXITCODE"
node scripts\generer-catalogue-commandes.mjs --verifier
"catalogue : code $LASTEXITCODE"
npx tsc -b
"tsc -b : code $LASTEXITCODE"
git status --short
```
Attendu (VM) : `tests/worker` **401 / 406**, 5 échecs connus (briefFormes l. 104, interieursImage l. 128, privatifs
l. 126, vis35PoseDessin l. 206, vis39TemoinFormeLibre l. 33) ; LP-2 à 11 **86/86** (le test de vitesse de LP-2 est
bruité sous charge : s'il échoue seul, le relancer seul) ; BIM / BT01 **60/60** ; pont **30** verts + 1 sauté, ou 31
verts (le 6ᵉ test de `pontVisite1` compare le Studio à `C:\Users\maigr\Dev\mimmoza-front-v2`, la copie de travail du
site, qui n'est pas sur `mpp-integration-16` : son échec éventuel ne compte pas, c'est 0.4 qui fait foi) ; paquet
« **paquet à jour : paquets/importPlans/importPlans.mjs (3012543 octets, 457 modules, sha256 53c7c5bcdbcc…)** », code 0
(le `--verifier` n'est juste que dans un worktree dont `node_modules` est une jonction vers
`C:\Users\maigr\Dev\mimmozia-studio\node_modules` : c'est le cas ici) ; « **Catalogue à jour.** », code 0 ; `tsc -b`
**code 0** (jamais mesuré en entier dans la VM) ; `git status` vide. Note : `tests/vis89Finitions.test.ts` échoue
DÉJÀ sur 2ba262a (« COMMANDES_CONFIGURATEUR is not iterable ») : sans rapport avec la n° 16, ne pas s'arrêter pour lui.

0.4 Copies Studio → site :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ16
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ16 --verifier
```
Attendu : « **41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s)** » (EMPREINTES commitStudio a7af9e4).
Tout écart : s'arrêter.

0.5 Préparer d'avance le RETOUR ARRIÈRE des trois fonctions (état de la n° 15) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour15 mpp-integration-15
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour15\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour15
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
node scripts/taille-fonction.mjs couts-renovation-v1 --max 4000000
```
Attendu : tête **a61e9c5b** ; copie « **212 fichiers, 3 177 812 octets** » ; `import-plans-v1` « 14 fichiers téléversés,
**3209245** octets » ; `couts-renovation-v1` « 1 fichiers téléversés, **11839** octets ». Ce dossier reste en place
jusqu'à la fin de l'étape 7.

## Étape 1 — CONSTAT de la production (lecture seule)
La production attendue est l'état d'APRÈS la mise en production n° 15.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git rev-parse origin/main^2
git diff --stat mpp-integration-15 origin/main
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch origin
git log --oneline -1 main
git log --oneline -1 origin/main
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = commit « Mise en production 15 : … » dont le 2ᵉ parent est
**a61e9c5b69eb03464546bdff25a9bd4f2534cf29** ; `git diff --stat` **vide** ; Studio `main` et `origin/main` = **2ba262a** ;
`import-plans-v1`, `couts-renovation-v1` et `copilot-chat` présentes (noter leurs trois VERSIONS). Sinon s'arrêter (la
n° 15 n'est pas finie, ou `main` a reçu autre chose — par exemple le dossier banque : demander avant de continuer).

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-16
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-16
```
Retour arrière : `git push origin --delete mpp-integration-16` (dans chaque dépôt).

## Étape 3 — Site (Vercel)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-16 -m "Mise en production 16 : barème de rénovation unique (coefficient régional, code commune du deal), plans de masse et niveaux par bâtiment (LECTURE-PLANS-8 à 11), chaîne des rendus derrière COPILOT_CHAINE_RENDUS éteint (plan de visite, DPGF vers le bilan), étude DEALS-BASE-1"
git push origin main
```
`git log --oneline -1` doit montrer la fusion « Mise en production 15 : … » (étape 1) avant la fusion. Conflit :
`git merge --abort` et s'arrêter. Vérifier Vercel « Ready ».
Le Worker de lecture du navigateur (`plans-navigateur/lecturePlan.worker.ts`) reçoit ici le paquet LP-11 :
**`import-plans-v1` (4.1) aussitôt après**.
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 4 — Fonctions (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, sur `main` à jour)
Graphe des imports depuis chaque `supabase/functions/*/index.ts` (157 fonctions, calculé dans la VM) : **seules**
`import-plans-v1`, `couts-renovation-v1` et `copilot-chat` atteignent un fichier modifié. Ordre : `import-plans-v1`
(avec le site), puis `couts-renovation-v1` (le chat lui envoie désormais `code_commune`), puis `copilot-chat`.
`TransportError` → relancer la dernière commande telle quelle.

4.1 `import-plans-v1` (paquet LECTURE-PLANS-11) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1
node scripts/taille-fonction.mjs import-plans-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : `main` = la fusion « Mise en production 16 : … » ; « **14 fichiers téléversés, 3251608 octets** » ; VERSION
d'`import-plans-v1` **augmentée de 1**.

4.2 `couts-renovation-v1` (barème unique, coefficient régional, seuil 50 m² ; `verify_jwt = true` lu dans `config.toml`) :
```powershell
node scripts/taille-fonction.mjs couts-renovation-v1 --max 4000000
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy couts-renovation-v1 --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : « **5 fichiers téléversés, 81705 octets** » ; VERSION de `couts-renovation-v1` **augmentée de 1**.

4.3 `copilot-chat` (nouvelle copie compacte) :
```powershell
node --version
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : Node ≥ v22.18 ; « **224 fichiers** », ≈ **3 265 696 octets** (marge ≈ 734 Ko) ; VERSION de `copilot-chat`
**augmentée de 1**, celles des deux autres inchangées depuis 4.1 / 4.2.
**Essai du chat, AUSSITÔT** (connecté, nouvelle conversation) : « Quels sont les risques au 29 avenue Georges Mandel,
75016 Paris ? » → réponse complète avec la carte Risques, comme après la n° 15. Échec = message d'erreur, réponse vide,
chargement sans fin, ou dans Supabase (Dashboard → Edge Functions → copilot-chat → Logs) « BOOT_ERROR », « worker boot
error », « SyntaxError », « is not defined », « Cannot find module » → retour arrière immédiat (ci-dessous).

Retours arrière des fonctions (depuis le worktree de l'étape 0.5) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour15
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions deploy couts-renovation-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
(tête a61e9c5b : copie 212 fichiers 3 177 812 o ; `couts-renovation-v1` 11 839 o ; `import-plans-v1` 3 209 245 o — ne
redéployer QUE la fonction en cause.)

## Étape 5 — Migration par l'ÉDITEUR SQL (une seule ; jamais `db push`)
`20261208190000_deals1_defauts_anon_tables` (décidée par Albé pour la n° 16) : plus aucun privilège PAR DÉFAUT pour
`anon` sur les FUTURES tables de `public` (créées par `postgres`). **Aucune table existante n'est modifiée** ;
`authenticated` et `service_role` inchangés. `20261208180000_deals1_marchand_deals` : **NE PAS appliquer** (DEALS-BASE-2).

5.1 Vérification AVANT — Supabase → SQL Editor, nouvelle requête, coller et exécuter :
```sql
select (select string_agg(a.privilege_type, ',' order by a.privilege_type)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_postgres,
       (select count(*)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole::regrole::text = 'supabase_admin' and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_supabase_adm,
       to_regclass('sauvegardes_securite.deals1_defauts_anon_avant') is not null           as sauvegarde_presente,
       pg_has_role(current_user, 'supabase_admin', 'MEMBER')                               as membre_supabase_admin;
```
Attendu : **`DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false`**. Sinon s'arrêter.
Noter aussi le bloc « AMPLEUR » du fichier `.verification.sql` (dernier `select` : à comparer après).

5.2 Migration — copier le fichier entier dans le presse-papiers, le coller dans une nouvelle requête, exécuter :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208190000_deals1_defauts_anon_tables.sql | Set-Clipboard
```
Attendu : succès, avec l'avis « Privilèges par défaut de supabase_admin non modifiables par postgres : inchangés (objets
d'extension seulement) » (normal). Une erreur « Contrôle : … » = rien n'est gardé (transaction) : s'arrêter.

5.3 Vérification APRÈS :
```sql
select (select string_agg(a.privilege_type, ',' order by a.privilege_type)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_postgres,
       (select count(*)
          from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
         where d.defaclrole::regrole::text = 'supabase_admin' and d.defaclnamespace = 'public'::regnamespace
           and d.defaclobjtype = 'r' and a.grantee = 'anon'::regrole)                       as anon_defauts_supabase_adm,
       to_regclass('sauvegardes_securite.deals1_defauts_anon_avant') is not null           as sauvegarde_presente,
       (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'sauvegardes_securite' and c.relname = 'deals1_defauts_anon_avant') as table_sauvegarde;
```
Attendu : **`null | 8 | true | 1`** ; bloc « AMPLEUR » **identique à l'avant**.
Conséquence à retenir : une NOUVELLE table destinée aux pages publiques devra le dire
(`grant select on table public.x to anon;`).
Retour arrière (rend les 7 privilèges par défaut à anon), nouvelle requête :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208190000_deals1_defauts_anon_tables.rollback.sql | Set-Clipboard
```

## Étape 6 — Studio : `main` en avance rapide 2ba262a → a7af9e4 (aussitôt après le site)
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git merge-base --is-ancestor main mpp-integration-16; "avance rapide possible : code $LASTEXITCODE (0 attendu)"
git fetch . mpp-integration-16:main
git log --oneline -1 main
git push origin main
npm run build:server
```
Attendu : `main` 2ba262a avant, **a7af9e4** après. Si `main` est la branche extraite, `git fetch . x:main` refuse :
extraire d'abord une autre branche (le montage est sur une branche d'agent : la laisser). Le Studio porte la commande
`montrer-plan-visite` (copies identiques côté site) et la grille BIM en valeur 2026-09.
Retour arrière : `git branch -f main 2ba262a` puis `git push --force-with-lease origin main`, puis `npm run build:server`.

## Étape 7 — Essais réels (connecté, une fois chacun)
1. **Barème de rénovation — deal à Paris** : Investisseur / marchand → un deal dont l'adresse est à Paris → Simulation
   travaux, rénovation complète. Attendu : sous les cartes de synthèse, la ligne de zone dit **Paris** « — coefficient
   régional à confirmer (non sourcé, validé par Albé le 08/12/2026) » (coefficient **1,50**), avec la mention IPEA ; le
   détail par lots applique le même coefficient. **Puis en province** (un deal dont l'adresse est hors Île-de-France, ou le même calcul sur une
   commune de province) : coefficient **1** (province) ; total nettement plus bas à surface et niveau égaux. Sans code
   commune : « zone inconnue : tarif province ».
2. **Code commune du deal** : le deal ouvert (Pipeline / Deal Center) porte son code commune (lu de l'adresse) et la
   Simulation travaux l'utilise sans le redemander.
3. **Chat sur la page du deal** (Paris) : « Combien coûterait une rénovation complète de ce bien ? » → coûts calculés
   avec le coefficient de Paris (le code du deal est pris en dernier recours). **Puis**, dans la même conversation :
   « Et pour un appartement de 60 m² à Lyon ? » → **le code du deal n'est PAS utilisé** (Lyon = province). Même essai
   depuis une page qui n'est pas celle du deal : aucun code de deal envoyé.
4. **Plan de masse F1 relu depuis le site** (nouvelle conversation, panneau F1 de `C:\Users\maigr\Dev\plans-test\`, plan
   de tiers : ne JAMAIS le mettre dans un dépôt) : planche reconnue comme **plan de masse** ; carte « Plan de masse »
   avec **6 bâtiments** (≈ 3 199, 2 254, 239, 125, 103 et 51 m², 5 971 m² au total) et l'aire dallée extérieure
   (≈ 1 513 m²) ; chaque emprise dit « niveaux non lus (1 supposé) ». Saisir 3 niveaux pour le bâtiment 1 et 4 pour le
   bâtiment 2, « Envoyer les niveaux » → volumes **3 / 4 / 1 / 1 / 1 / 1** niveaux, questions restantes : bâtiments 3 à 6 ;
   la bulle de l'utilisateur n'affiche pas le bloc technique.
5. **F2 (R+2, 1/200)** relu depuis le site : emprise / contour du R+2 **≈ 3 454 m²** (inchangé depuis la n° 15).
6. **Grille Studio en valeur 2026-09** : dans le Studio, BIM & coût des travaux d'un projet → la DPGF (et son export
   Excel) affiche « **valeur 2026-09** » (BT01 139,1).
7. Interrupteur éteint : une demande de film dans le chat montre la carte de scénarios comme avant (pas de
   « PRÉPARATION DU FILM »).
8. Le LENDEMAIN : une question au chat et un coup d'œil aux journaux de `copilot-chat`, `couts-renovation-v1` et
   `import-plans-v1` : aucune erreur nouvelle. Ensuite seulement, supprimer `..\mimmoza-front-v2-retour15` (Ménage).
Échec d'un essai : vérifier les VERSIONS (étape 4) et Vercel « Ready », puis retour arrière de la seule pièce en cause.

## Étape 8 — Interrupteur `COPILOT_CHAINE_RENDUS` : NON posé (décision d'Albé après essai)
Avant de l'allumer : valider (ou non) le test 1 modifié de `branchements-chat-1-allume.test.ts` (journal
BRANCHEMENTS-CHAT-2 § 4 et § 8). Pour l'allumer :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase secrets set "COPILOT_CHAINE_RENDUS=actif" --project-ref fwvrqngbafqdaekbdfnm
```
Pour l'éteindre (retour arrière) :
```powershell
npx supabase secrets unset COPILOT_CHAINE_RENDUS --project-ref fwvrqngbafqdaekbdfnm
```
Allumé : outil `studio_etat_chaine`, `montrer-plan-visite` admise, DPGF de la page → poste travaux du bilan programme,
scénarios de film préparés avant la carte (BRANCHEMENTS-CHAT-1 / 2). Les options de rendu côté site restent éteintes
(`CHAINE_RENDUS_OPTIONS_ACTIVES = false`).

## Retours arrière (ordre inverse)
Studio : `main` sur 2ba262a ; migration : `….defauts_anon_tables.rollback.sql` ; fonctions : depuis
`..\mimmoza-front-v2-retour15` (étape 4) ; site : `git revert -m 1` de la fusion. Interrupteur : non posé.

## Ménage (à la main, par Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-integ16\node_modules
git worktree remove ..\mimmoza-front-v2-integ16
cmd /c rmdir ..\mimmoza-front-v2-retour15\node_modules
git worktree remove ..\mimmoza-front-v2-retour15
cd C:\Users\maigr\Dev\mimmozia-studio
cmd /c rmdir ..\mimmozia-studio-integ16\node_modules
git worktree remove ..\mimmozia-studio-integ16
Remove-Item -Recurse -Force C:\Users\maigr\Dev\_mimmoza-agents\lecture-plans-10\_transfert
Remove-Item -Recurse -Force C:\Users\maigr\Dev\_mimmoza-agents\lecture-plans-11\_transfert
Get-ChildItem C:\Users\maigr\Dev\mimmozia-studio\.git\shallow_*, C:\Users\maigr\Dev\mimmoza-front-v2\.git\shallow_* -ErrorAction SilentlyContinue | Remove-Item
```
(Le retrait de `..\mimmoza-front-v2-retour15` attend la fin de l'étape 7.)

## Récapitulatif pour Codex
```
MISE EN PRODUCTION 16 (Mimmoza, plan du 08/12/2026), APRÈS la n° 15 (site main = fusion de mpp-integration-15 a61e9c5b,
Studio main = 2ba262a). Branches : site mimmoza-front-v2 mpp-integration-16 (fusions de deals-base-1 a8228019,
lecture-plans-11 ce42724b, bilan-indices-5 9a161bbc, branchements-chat-2 55cc3f92 ; tête « Intégration 16 : journal et
plan », parent 132fe93f) ; Studio mimmozia-studio mpp-integration-16 = a7af9e4 (2ba262a + lecture-plans-11 dfc3856 +
branchements-chat-2 a3ea7b7 + bilan-indices-3 b50158a ; avance rapide).
ÉTAPES : 0 vérifs Windows (worktrees -integ16 avec jonction node_modules ; Node >= 22.18 ; npm test, tsc -b site et
Studio ; RelecturePlan*.test.ts ; goldens 17/11/11/4/10 ; banc 63 verts seul rouge FIA-A06 ; copie copilot-chat 224 fichiers
≈ 3 265 696 o ; import-plans-v1 3 251 608 o ; couts-renovation-v1 81 705 o ; Studio tests/worker 401/406, LP-2..11 86/86,
paquet à jour sha256 53c7c5bc…, catalogue à jour ; copies Studio→site 0 écart ; worktree -retour15 sur mpp-integration-15) ;
1 constat (origin/main^2 = a61e9c5b, diff vide, Studio main 2ba262a, 3 VERSIONS notées) ; 2 push des deux branches ;
3 site (merge --no-ff dans main, Vercel Ready) ; 4 fonctions : import-plans-v1, puis couts-renovation-v1, puis
copilot-chat (copie compacte) + essai du chat aussitôt ; 5 migration SQL Editor 20261208190000_deals1_defauts_anon_tables
(AVANT DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false ; APRÈS null | 8 | true | 1 ;
marchand_deals NON appliquée) ; 6 Studio main avance rapide 2ba262a → a7af9e4 ; 7 essais (barème Paris ×1,50 puis
province ×1, code commune du deal, chat sur la page du deal puis Lyon sans le code du deal, F1 plan de masse 6 bâtiments
et niveaux par bâtiment 3/4/1/1/1/1, F2 3 454 m², DPGF Studio valeur 2026-09) ; 8 COPILOT_CHAINE_RENDUS NON posé
(secrets set "COPILOT_CHAINE_RENDUS=actif" / secrets unset COPILOT_CHAINE_RENDUS, décision d'Albé après essai et après
validation du test 1 de branchements-chat-1-allume).
RETOURS ARRIÈRE : Studio main 2ba262a ; rollback SQL ; fonctions depuis le worktree mpp-integration-15 ; git revert -m 1.
MÉNAGE manuel : worktrees, _mimmoza-agents\lecture-plans-10\_transfert et lecture-plans-11\_transfert, .git\shallow_*.
```
