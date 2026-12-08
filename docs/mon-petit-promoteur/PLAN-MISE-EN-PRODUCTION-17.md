# Plan de mise en production n° 17 (09/12/2026)

Branches : site `mpp-integration-17` (dépôt `mimmoza-front-v2`) = commit « Intégration 17 : journal et plan … » (parent
**0ec73a58**). **Studio : non concerné** — il reste sur **a7af9e4** (`mpp-integration-16` du Studio), inchangé ; aucune
étape Studio dans ce plan. Journal : `docs/mon-petit-promoteur/INTEGRATION-17-journal.md`.
Contenu :
- **FILM-TITRE-1 + FILM-EDITEUR-1** : titre des cartes de film accordé à la durée et au format réels, côté serveur
  (`copilot-chat/agent/studio-films.ts`) et en direct dans l'éditeur de la carte (`src/lib/studio/titreFilm.ts`).
- **DEALS-BASE-2** : deals marchand en base derrière `VITE_DEALS_EN_BASE` — **ÉTEINT** au déploiement (comportement identique).
- **CORRECTIFS-AUDIT2-1** : évolution de la population lue sur la vraie colonne (plus d'erreur 400) ; migration à décider
  (anon sans EXECUTE sur `mark_copilot_parcel_dossier_events_read`).
- **INSEE-POP-1** : préparateur hors ligne de l'alimentation de `evolution_population_5y` (rien en base sans Albé).
- **MARCHE-EVOPOP-1** : la « dynamique économique » de l'étude de marché promoteur lit cette valeur comme un total sur 5 ans.

**Prérequis** : la mise en production n° 16 est **terminée** (site `main` = fusion de `mpp-integration-16` a56cb6fc, Studio
`main` = a7af9e4, `copilot-chat` en copie compacte 224 fichiers ≈ 3 265 696 o, migration `defauts_anon_tables` appliquée).
**Règles** : déploiements `--yes`, sortie NON redirigée ; s'arrêter au premier écart avec l'attendu. Fonctions
redéployées : **`market-study-investisseur-v1`**, **`market-study-promoteur-v1`**, **`copilot-chat`** (copie compacte) — et
aucune autre (graphe des imports, journal § 4). Migrations **par l'éditeur SQL**, une à une, jamais `db push`.
`VITE_DEALS_EN_BASE` n'est posée NULLE PART au déploiement. Aucune dépense nouvelle.

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Node et worktree :
```powershell
node --version
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 mpp-integration-17
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ17 mpp-integration-17
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ17\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
Attendu : `node --version` **v22.18 ou plus** (sinon s'arrêter : la copie compacte ne peut pas être générée) ; en tête
« Intégration 17 : journal et plan … » puis **0ec73a58**. Si le dossier existe déjà, ne pas le recréer. Retour arrière :
`cmd /c rmdir ..\mimmoza-front-v2-integ17\node_modules` puis `git worktree remove ..\mimmoza-front-v2-integ17`.

0.2 Site — `npm test`, `tsc -b`, ESLint (**NON faits dans la VM**), puis tests ciblés, banc, copie :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ17
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ17.txt
"npm test : code $LASTEXITCODE"
Select-String -Path C:\Users\maigr\Dev\_mimmoza-agents\tests-integ17.txt -Pattern "^not ok" | Select-Object -First 20
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ17.txt
"tsc -b : code $LASTEXITCODE"
npx eslint src/spaces/promoteur/etudes/marche/MarchePage.tsx src/spaces/promoteur/etudes/marche/utils/evolutionPopulation5ans.ts src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts src/lib/studio/titreFilm.ts src/spaces/copilot/studio3d/CarteScenarioFilm.tsx src/spaces/marchand/shared/marchandDealsSync.ts src/spaces/marchand/shared/marchandDealsSync.branchement.ts src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx src/spaces/marchand/shared/marchandSnapshot.store.ts src/spaces/marchand/services/dealUnlock.ts src/lib/storage/userScopedStorage.ts src/components/AppShell.tsx src/spaces/admin/components/AdminSidebar.tsx src/spaces/particulier/pages/ComptePage.tsx src/spaces/copilot/hooks/useCopilotContext.ts
"eslint : code $LASTEXITCODE"
node --import ./scripts/crochets-tests.mjs --test src/lib/studio/titreFilm.test.ts src/lib/studio/vis57HabillageProjet.test.ts src/spaces/copilot/studio3d/vis46CarteScenarioFilm.test.ts src/lib/studio/vis46ScenarioFilm.test.ts src/lib/studio/film/film1.test.ts src/spaces/marchand/shared/marchandDealsBase.test.ts src/spaces/marchand/shared/marchandDealsBranchement.test.ts src/spaces/marchand/shared/marchandDealsSync.test.ts src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts src/spaces/marchand/services/codeCommuneDeal.test.ts src/spaces/copilot/lib/codeInseeDeal.test.ts
node --test scripts/insee/evolution-population.test.mjs
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/agent/film-titre-1.test.ts supabase/functions/_shared/insee/evolutionPopulation.test.ts supabase/functions/_shared/marche/marche2-gardes.test.ts supabase/functions/copilot-chat/branchements-chat-1-allume.test.ts supabase/functions/copilot-chat/allegement-deploiement.test.ts supabase/functions/copilot-chat/taille-deploiement.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs market-study-investisseur-v1 --max 4000000
node scripts/taille-fonction.mjs market-study-promoteur-v1 --max 4000000
git status --short
```
Attendu :
- `npm test` code 0 (aucun « not ok ») ; `tsc -b` code 0, aucun « error TS » ; ESLint code 0 (ou seulement des
  avertissements déjà présents sur `mpp-integration-16`) — ces trois-là **ne sont pas faits dans la VM** ;
- front ciblé **91/91** (11 fichiers : 9, 9, 5, 14, 15, 7, 4, 15, 6, 3, 4) ; script INSEE **11/11** ;
- goldens **17, 11, 11, 4, 10** (aucune régénération) ; puis **9 + 5 + 2 + 5 + 4 + 5 = 30** ; `fiabilite.test.ts` **5/5** ;
- banc « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge **FIA-A06**, « 0 régression(s) » ;
- tsc du chat sans sortie ;
- copie « **224 fichiers, ≈ 3 267 816 octets** » (quelques octets d'écart possibles selon Node), `taille-fonction` sans
  ÉCHEC, `--verifier` « **0 écart** » ;
- `market-study-investisseur-v1` « **2 fichiers téléversés, 177041 octets** » ; `market-study-promoteur-v1`
  « **2 fichiers téléversés, 110382 octets** » ;
- `git status` vide (`supabase/.deploiement/` est ignoré). Sinon s'arrêter.

0.3 Copies Studio → site (Studio inchangé, a7af9e4) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ17 a7af9e4
cd ..\mimmozia-studio-integ17
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ17 --verifier
cd C:\Users\maigr\Dev\mimmozia-studio
git worktree remove ..\mimmozia-studio-integ17
```
Attendu : Studio `main` = **a7af9e4** ; « **41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s)** ». Tout
écart : s'arrêter. (Worktree détaché, sans `node_modules` : le script n'en a pas besoin.)

0.4 Préparer d'avance le RETOUR ARRIÈRE des trois fonctions (état de la n° 16) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-retour16 mpp-integration-16
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-retour16\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-retour16
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
node scripts/taille-fonction.mjs market-study-investisseur-v1 --max 4000000
node scripts/taille-fonction.mjs market-study-promoteur-v1 --max 4000000
```
Attendu : tête **a56cb6fc** ; copie « **224 fichiers, 3 265 696 octets** » ; `market-study-investisseur-v1` « 1 fichiers
téléversés, **173238** octets » ; `market-study-promoteur-v1` « 1 fichiers téléversés, **106579** octets ». Ce dossier
reste en place jusqu'à la fin de l'étape 8.

## Étape 1 — CONSTAT de la production (lecture seule)
La production attendue est l'état d'APRÈS la mise en production n° 16.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git rev-parse origin/main^2
git diff --stat mpp-integration-16 origin/main
cd C:\Users\maigr\Dev\mimmozia-studio
git fetch origin
git log --oneline -1 origin/main
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = commit « Mise en production 16 : … » dont le 2ᵉ parent est
**a56cb6fcfc6d183fb543609a286c7051462706b6** ; `git diff --stat` **vide** ; Studio `origin/main` = **a7af9e4** ;
`copilot-chat`, `market-study-investisseur-v1` et `market-study-promoteur-v1` présentes — **noter leurs trois VERSIONS**.
Sinon s'arrêter (la n° 16 n'est pas finie, ou `main` a reçu autre chose — par exemple le dossier banque : demander avant
de continuer).

## Étape 2 — Pousser la branche (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-17
```
Studio : rien à pousser. Retour arrière : `git push origin --delete mpp-integration-17`.

## Étape 3 — Site (Vercel), interrupteur des deals ÉTEINT
3.1 Vérifier AVANT que `VITE_DEALS_EN_BASE` n'existe pas : Vercel → projet → Settings → Environment Variables →
rechercher `VITE_DEALS_EN_BASE` → **aucune** ligne (ni Production, ni Preview, ni Development). Si elle existe : la
supprimer (ou la mettre à `0`) AVANT la fusion.
3.2 Fusion :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-17 -m "Mise en production 17 : titres des cartes de film accordés (serveur et éditeur), deals en base derrière VITE_DEALS_EN_BASE éteint, évolution de la population lue sur la vraie colonne et lue sur 5 ans dans la dynamique économique, préparateur INSEE"
git push origin main
```
`git log --oneline -1` doit montrer la fusion « Mise en production 16 : … » (étape 1) avant la fusion. Conflit :
`git merge --abort` et s'arrêter. Vérifier Vercel « Ready ».
3.3 Contrôle « éteint » (navigateur connecté, site de production) : F12 → Network, filtre `marchand_deals` → ouvrir le
Pipeline marchand et un deal → **aucune requête** ; pas d'indicateur de synchronisation en bas à gauche.
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 4 — Fonctions (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, sur `main` à jour)
Graphe des imports (157 fonctions, calculé dans la VM) : **seules** `market-study-investisseur-v1`,
`market-study-promoteur-v1` et `copilot-chat` atteignent un fichier modifié. Ordre : les deux études (indépendantes du
chat), puis `copilot-chat`. `TransportError` → relancer la dernière commande telle quelle.

4.1 Les deux études (lecture de `evolution_population_5y` sans colonne inexistante ; `verify_jwt = true`) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1
foreach ($f in "market-study-investisseur-v1","market-study-promoteur-v1") { node scripts/taille-fonction.mjs $f --max 4000000; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT taille $f"; break }; npx supabase functions deploy $f --project-ref fwvrqngbafqdaekbdfnm --yes; if ($LASTEXITCODE -ne 0) { Write-Host "ARRÊT sur $f (TransportError : relancer ce déploiement seul)"; break } }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : `main` = la fusion « Mise en production 17 : … » ; « **2 fichiers téléversés, 177041 octets** » puis
« **2 fichiers téléversés, 110382 octets** » ; VERSIONS des deux études **augmentées de 1**, `copilot-chat` inchangée.
Contrôle aussitôt : une étude de marché **investisseur** puis **promoteur** (commune connue) se termine normalement ;
Supabase → Logs → API : plus de `GET /rest/v1/insee_socioeco_communes?select=…evol_pop_5y…` en **400**. L'évolution de
la population reste vide côté investisseur tant que l'étape 7 n'est pas faite (normal).

4.2 `copilot-chat` (nouvelle copie compacte, FILM-TITRE-1) :
```powershell
node --version
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : Node ≥ v22.18 ; « **224 fichiers** », ≈ **3 267 816 octets** (marge ≈ 732 Ko) ; VERSION de `copilot-chat`
**augmentée de 1**, celles des deux études inchangées depuis 4.1.
**Essai du chat, AUSSITÔT** (connecté, nouvelle conversation) : « Quels sont les risques au 29 avenue Georges Mandel,
75016 Paris ? » → réponse complète avec la carte Risques, comme après la n° 16. Échec = message d'erreur, réponse vide,
chargement sans fin, ou dans Supabase (Edge Functions → copilot-chat → Logs) « BOOT_ERROR », « worker boot error »,
« SyntaxError », « is not defined », « Cannot find module » → retour arrière immédiat (ci-dessous).

Retours arrière des fonctions (depuis le worktree de l'étape 0.4 ; ne redéployer QUE la fonction en cause) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour16
git log --oneline -1
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions deploy market-study-investisseur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions deploy market-study-promoteur-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
```
(tête a56cb6fc : copie 224 fichiers 3 265 696 o ; études 173 238 o et 106 579 o.)

## Étape 5 — Migration 1 par l'ÉDITEUR SQL : `20261208200000_audit2_mark_dossier_events_sans_anon`
Retire EXECUTE à `anon` sur `public.mark_copilot_parcel_dossier_events_read(uuid)` (SECURITY DEFINER). Seul appelant :
le site, utilisateur connecté (`dossierRepository.ts`). `authenticated` et `service_role` gardent EXECUTE.

5.1 Vérification AVANT — copier, coller dans une nouvelle requête, exécuter :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208200000_audit2_mark_dossier_events_sans_anon.verification.sql | Set-Clipboard
```
Attendu : `anon = true`, `authenticated = true`, `service_role = true`, `public = false`,
acl `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}`. Sinon s'arrêter.

5.2 Migration :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208200000_audit2_mark_dossier_events_sans_anon.sql | Set-Clipboard
```
Attendu : succès avec l'avis « **OK : anon sans EXECUTE ; authenticated et service_role gardent EXECUTE.** ». Une erreur
« … : rien n'est appliqué. » = rien n'est gardé (transaction) : s'arrêter.

5.3 Vérification APRÈS : recoller le fichier `.verification.sql` (5.1). Attendu : **`anon = false`**, `authenticated =
true`, `service_role = true`, `public = false`, acl `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}`.
Puis Advisors → Security : `anon_security_definer_function_executable` passe de **9 à 8**.
Contrôle fonctionnel : connecté, ouvrir un dossier de parcelle qui a des alertes non lues → elles passent « lues » sans
erreur (F12 → Network : `rpc/mark_copilot_parcel_dossier_events_read` en 200/204).
Retour arrière (nouvelle requête) :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208200000_audit2_mark_dossier_events_sans_anon.rollback.sql | Set-Clipboard
```

## Étape 6 — Migration 2 : `20261208180000_deals1_marchand_deals`, puis allumage PROGRESSIF des deals en base
À appliquer **AVANT** tout allumage de `VITE_DEALS_EN_BASE`. Le site déployé reste **ÉTEINT** : la table ne sert à rien
tant que la variable est absente (aucune requête). Ne commencer l'étape 6 que si Albé décide de lancer les essais des
deals en base (journal DEALS-BASE-2 § 6) ; sinon s'arrêter à 6.0 et passer à l'étape 8.

6.0 Vérification AVANT — Supabase → SQL Editor :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208180000_deals1_marchand_deals.verification.sql | Set-Clipboard
```
Attendu, 1ʳᵉ requête (AVANT) : **`0 | 0 | 0 | false | true | true`** (pas de table, de politique ni de fonction ;
`is_org_member(uuid, text[])` et `organisations` présentes). Sinon s'arrêter.

6.1 Migration :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208180000_deals1_marchand_deals.sql | Set-Clipboard
```
Attendu : succès (transaction unique ; une erreur = rien gardé : s'arrêter).

6.2 Vérification APRÈS : recoller le `.verification.sql`. Attendu, 2ᵉ requête : **`1 | 3 | 1 | true | 0 |
INSERT,SELECT,UPDATE | true | 2 | 0`** ; 3ᵉ requête : **3 politiques**, toutes `{authenticated}`, aucune `DELETE`.
Le site de production ne change pas (toujours éteint).

6.3 Essais EN LOCAL (base de production, compte d'essai A, puis compte B) — journal DEALS-BASE-2 § 6.2, essais 0 à 10 :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ17
Copy-Item ..\mimmoza-front-v2\.env.local .\.env.local
Remove-Item Env:VITE_DEALS_EN_BASE -ErrorAction SilentlyContinue
npm run dev
```
(éteint : créer 3 deals sur http://localhost:5173 avec simulation travaux et bilan, puis Ctrl+C)
```powershell
$env:VITE_DEALS_EN_BASE = "1"
npm run dev
```
(allumé : essais 0 à 10 du § 6.2 — non-perte avec « Clear site data », reprise sans doublon, sans compte refusé, deuxième
navigateur, conflits, hors ligne, suppression, organisation, déblocage premium, copilote ; puis Ctrl+C)
```powershell
Remove-Item Env:VITE_DEALS_EN_BASE
Remove-Item .\.env.local
```
Contrôle SQL (SELECT) après les essais :
```sql
select count(*), count(distinct user_id), count(*) filter (where supprime_le is not null) from public.marchand_deals;
select user_id, client_deal_id, count(*) from public.marchand_deals group by 1, 2 having count(*) > 1;
```
Attendu : les deals du compte d'essai ; **0 ligne** pour la 2ᵉ requête (aucun doublon).

6.4 **Preview Vercel** (après des essais locaux réussis) : Vercel → Settings → Environment Variables →
`VITE_DEALS_EN_BASE` = `1` pour **Preview seulement** → redéployer la dernière preview (Deployments → … → Redeploy) →
refaire les essais **0, 3, 6 et 9** sur l'URL de preview avec le compte d'essai. Production toujours éteinte.

6.5 **Tous** (décision d'Albé, après 6.4) : même variable pour **Production** → Redeploy de la production. Le lendemain :
les deux requêtes SQL de 6.3 (0 doublon).

Retours arrière (dans cet ordre) : 1) Vercel : supprimer `VITE_DEALS_EN_BASE` (ou `0`) → Redeploy : comportement d'avant
à l'identique, rien perdu (le cache local est à jour) ; 2) SEULEMENT ensuite, si besoin, la table :
```powershell
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208180000_deals1_marchand_deals.rollback.sql | Set-Clipboard
```
(copie des lignes dans `sauvegardes_securite.deals1_marchand_deals_<date>` puis suppression ; rejouable).

## Étape 7 — INSEE (FACULTATIF, séparé) : alimenter `evolution_population_5y`
Seulement APRÈS l'étape 4.1 (études redéployées) et l'étape 3 (site avec MARCHE-EVOPOP-1). Mode d'emploi complet :
`docs/mon-petit-promoteur/INSEE-POP-1-journal.md` § 5 ; décision D2 (2017 → 2023 ramené à 5 ans) à confirmer avant.
7.1 Télécharger les deux fichiers Insee :
```powershell
Invoke-WebRequest -Uri "https://www.insee.fr/fr/statistiques/fichier/3698339/base-pop-historiques-1876-2023.xlsx" -OutFile "$HOME\Downloads\base-pop-historiques-1876-2023.xlsx"
Invoke-WebRequest -Uri "https://www.insee.fr/fr/statistiques/fichier/7671867/table_passage_annuelle_2025.zip" -OutFile "$HOME\Downloads\table_passage_annuelle_2025.zip"
Expand-Archive -Path "$HOME\Downloads\table_passage_annuelle_2025.zip" -DestinationPath "$HOME\Downloads\table_passage_annuelle_2025" -Force
```
7.2 Exporter les codes (SQL Editor, lecture seule) : `…_insee_pop1_evolution_population.export-codes.sql` → Run →
Export → Download CSV, puis :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
Get-Content -Raw -Encoding UTF8 supabase\migrations_a_decider\20261208230000_insee_pop1_evolution_population.export-codes.sql | Set-Clipboard
Get-ChildItem "$HOME\Downloads\*.csv" | Sort-Object LastWriteTime | Select-Object -Last 1 | Move-Item -Destination "$HOME\Downloads\insee_socioeco_codes.csv"
(Get-Content "$HOME\Downloads\insee_socioeco_codes.csv").Count
```
Attendu : **34931**. Moins : export tronqué, recommencer.
7.3 Préparer (depuis `main` à jour, qui contient le script) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1
node --test scripts/insee/evolution-population.test.mjs
$passage = (Get-ChildItem "$HOME\Downloads\table_passage_annuelle_2025" -Recurse -Include *.xlsx,*.xls,*.csv | Select-Object -First 1).FullName
node scripts/insee/evolution-population.mjs --population "$HOME\Downloads\base-pop-historiques-1876-2023.xlsx" --passage "$passage" --codes "$HOME\Downloads\insee_socioeco_codes.csv"
notepad (Get-ChildItem C:\Users\maigr\Dev\insee-pop-1-sortie\*_rapport.md | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
```
Attendu : 11/11 ; rapport : géographie détectée 2022 (≥ 98 %), **aucune alerte**, évolution nationale ≈ +2 %,
`arrondissement_non_couvert` = 25. Sinon s'arrêter.
7.4 Éditeur SQL, dans l'ordre, une seule fois : `…verification.sql` (AVANT : `lignes = 34930`, `renseignees = 0`) →
SQL généré :
```powershell
Get-Content -Raw (Get-ChildItem C:\Users\maigr\Dev\insee-pop-1-sortie\*_evolution_population.sql | Sort-Object LastWriteTime | Select-Object -Last 1).FullName | Set-Clipboard
```
(avis « INSEE-POP-1 : N lignes mises à jour ») → `…verification.sql` (APRÈS : `renseignees = N`, `hors_bornes = 0`,
`test_only_renseignees = 0`, `lyon_marseille_arrondissements_renseignes = 0`). Retour arrière :
`…_insee_pop1_evolution_population.rollback.sql` (attendu ensuite `renseignees = 0`).
7.5 Contrôle : étude **investisseur** sur une commune connue → l'évolution de la population s'affiche ; étude
**promoteur** → « Évo. pop. 5 ans » en % sur 5 ans, et la dynamique dit « pop. +x%/an (+y% sur 5 ans) » si > 1 %/an.

## Étape 8 — Essais réels (connecté, une fois chacun)
1. **Titre de film (serveur)** : dans le chat, demander un film de la maison → carte de 3 scénarios ; « raccourcis le 3ᵉ
   à 30 s » → titre « Format réseaux 9:16 de **30 s** » (plus « de 20 s »). « en paysage » → « … 16:9 … ».
2. **Titre de film (éditeur)** : sur la carte, onglet « 3. Format réseaux 9:16 de 20 s », pousser les durées des plans à
   7,5 s → l'onglet devient « …de 30 s · 30 s » tout de suite ; choisir « Paysage 16:9 » → « Format réseaux 16:9 de 30 s » ;
   remettre 5 s → titre reçu exact, carte non « retouchée ».
3. **Étude de marché promoteur** (commune connue) : indicateur « Évo. pop. 5 ans » en % ; la dynamique économique n'écrit
   plus « pop. +x%/an » avec la valeur sur 5 ans (une commune à +2,3 % sur 5 ans n'a plus de note « pop. »).
4. **Études investisseur et promoteur** : se terminent sans erreur ; journaux API sans 400 sur `insee_socioeco_communes`.
5. **Deals, éteint** : Pipeline et Deal Center comme avant ; aucune requête `marchand_deals` ; déconnexion sans question.
6. **Dossier de parcelle** (si l'étape 5 est faite) : alertes marquées lues sans erreur.
7. Le LENDEMAIN : une question au chat, une étude de marché, et un coup d'œil aux journaux de `copilot-chat`,
   `market-study-investisseur-v1` et `market-study-promoteur-v1` : aucune erreur nouvelle. Ensuite seulement, supprimer
   `..\mimmoza-front-v2-retour16` (Ménage).
Échec d'un essai : vérifier les VERSIONS (étape 4) et Vercel « Ready », puis retour arrière de la seule pièce en cause.

## Étape 9 — Ce qui n'est PAS fait par ce plan
- `VITE_DEALS_EN_BASE` en Production : seulement à l'étape 6.5, sur décision d'Albé.
- `COPILOT_CHAINE_RENDUS` : non posé (inchangé depuis la n° 16).
- Branches `banque-*` : hors de la n° 17 (essai de fusion de `banque-integration-3` sur `mpp-integration-17` : 0 conflit,
  tests banque 106/106 — journal § 7).
- Studio : rien (a7af9e4).

## Retours arrière (ordre inverse)
INSEE : `…insee_pop1_evolution_population.rollback.sql` ; deals : variable retirée + Redeploy, puis seulement
`…deals1_marchand_deals.rollback.sql` ; migration audit2 : `…sans_anon.rollback.sql` ; fonctions : depuis
`..\mimmoza-front-v2-retour16` (étape 4) ; site : `git revert -m 1` de la fusion.

## Ménage (à la main, par Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-integ17\node_modules
git worktree remove ..\mimmoza-front-v2-integ17
cmd /c rmdir ..\mimmoza-front-v2-retour16\node_modules
git worktree remove ..\mimmoza-front-v2-retour16
git worktree list
```
(Le retrait de `..\mimmoza-front-v2-retour16` attend la fin de l'étape 8. Si `.env.local` a été copié dans
`..\mimmoza-front-v2-integ17` à l'étape 6.3 et pas retiré : `Remove-Item ..\mimmoza-front-v2-integ17\.env.local` avant.)

## Récapitulatif pour Codex
```
MISE EN PRODUCTION 17 (Mimmoza, plan du 09/12/2026), APRÈS la n° 16 (site main = fusion de mpp-integration-16 a56cb6fc,
Studio main = a7af9e4). Branche : site mimmoza-front-v2 mpp-integration-17 (fusions sans conflit de film-editeur-1
9b3eb343 [contient film-titre-1 51a63f78], deals-base-2 49c46a47, marche-evopop-1 197790a8 [contient insee-pop-1 b33a4036,
correctifs-audit2-1 24a12287] ; tête « Intégration 17 : journal et plan », parent 0ec73a58). Studio : non concerné (a7af9e4).
ÉTAPES : 0 vérifs Windows (worktree -integ17 avec jonction node_modules ; Node >= 22.18 ; npm test, tsc -b, ESLint des
fichiers touchés ; front ciblé 91/91 ; script INSEE 11/11 ; goldens 17/11/11/4/10 ; lots 30 ; banc 63 verts seul rouge
FIA-A06 ; tsc chat 0 ; copie copilot-chat 224 fichiers ≈ 3 267 816 o, --verifier 0 écart ; études 177 041 o et 110 382 o ;
copies Studio a7af9e4 → site 0 écart ; worktree -retour16 sur mpp-integration-16) ; 1 constat (origin/main^2 = a56cb6fc,
diff vide, Studio a7af9e4, 3 VERSIONS notées) ; 2 push mpp-integration-17 ; 3 site (VITE_DEALS_EN_BASE absente partout,
merge --no-ff dans main, Vercel Ready, aucune requête marchand_deals) ; 4 fonctions : market-study-investisseur-v1 et
market-study-promoteur-v1 (plus de 400 sur insee_socioeco_communes), puis copilot-chat (copie compacte) + essai du chat ;
5 migration SQL Editor 20261208200000_audit2_mark_dossier_events_sans_anon (AVANT anon true ; APRÈS anon false,
authenticated/service_role true, public false ; advisor 9 → 8) ; 6 (sur décision) migration 20261208180000_deals1_marchand_deals
(AVANT 0|0|0|false|true|true ; APRÈS 1|3|1|true|0|INSERT,SELECT,UPDATE|true|2|0, 3 politiques authenticated) AVANT tout
allumage, puis essais locaux (VITE_DEALS_EN_BASE=1 en npm run dev), Preview Vercel seulement, puis Production ;
7 INSEE facultatif (INSEE-POP-1 § 5, après 3 et 4.1) ; 8 essais (titres de film serveur et éditeur, étude promoteur
dynamique en %/an, études sans 400, deals éteints, alertes du dossier).
RETOURS ARRIÈRE : rollback INSEE ; variable retirée puis rollback marchand_deals ; rollback audit2 ; fonctions depuis le
worktree mpp-integration-16 ; git revert -m 1. MÉNAGE manuel : worktrees -integ17 et -retour16.
```
