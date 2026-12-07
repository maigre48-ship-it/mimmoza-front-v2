# Plan de mise en production n° 14 (07/12/2026)

Branches : site `mpp-integration-14` (dépôt `mimmoza-front-v2`), Studio `mpp-integration-14` = **060c254** (dépôt
`mimmozia-studio`). Journal : `docs/mon-petit-promoteur/INTEGRATION-14-journal.md`.
Contenu : SÉCURITÉ-NETTOYAGE-1 (contrôle d'appelant risques / DVF, JWT de session côté site, taux BCE, migrations à
décider, script de suppression des lots A, B, C), CHAT-FIABILITE-2 (parcelle résolue transmise aux outils de lieu,
point vérifié dans dvf-comparables-v1, tranche de surface DVF, distances, sources du marché, bulle), MISSION-CARTE-3 **ouverte** (M17 dossier banque et M18 brochure inclus,
0 €), MARCHAND-BILAN-1 (moteur unique ; outil `calculer_bilan_marchand` derrière `COPILOT_BILAN_MARCHAND`, **éteint**), FILM-VISITE-2 (essai local de la
chaîne des rendus, pièces nues, passages VIS-41, fenêtres ajoutées marquées), AUDIT-PROD-1 (rapport), révocation de
TRUNCATE (migration à décider).

**Règles** : jamais `db push` ; migrations une par une dans l'**éditeur SQL** de Supabase, vérification avant / après ;
déploiements `--yes`, sortie NON redirigée ; s'arrêter au premier écart avec l'attendu.
`COPILOT_VARIANTES_PROGRAMME` : **reste à décider après essai** (ne pas le poser dans ce plan).

## Étape 0 — Vérifier sous Windows (aucun effet en production)

0.1 Worktrees :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -1 mpp-integration-14
git worktree list
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-integ14 mpp-integration-14
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-integ14\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 mpp-integration-14
git -c core.autocrlf=false worktree add ..\mimmozia-studio-integ14 mpp-integration-14
New-Item -ItemType Junction -Path ..\mimmozia-studio-integ14\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
```
Attendu : site en tête « Intégration 14 : journal et plan n° 14 » ; Studio **060c254**. Si `worktree list` montre déjà le
dossier, ne pas le recréer. Retour arrière : `cmd /c rmdir <dossier>\node_modules` puis `git worktree remove <dossier>`.

0.2 Site — tests et compilation. **`npm test` est à lancer ICI sous Windows** : dans la VM, l'esbuild du dépôt (Windows)
ne s'exécute pas ; les fichiers y ont été lancés un par un avec un esbuild Linux hors dépôt (front 240 fichiers avant
CHAT-FIABILITE-2 : 1 688 réussis, 0 échec ; après : fichiers touchés relancés 56/56). Serveur (VM, arbre final) : 243
fichiers, 1 757 réussis + les 16 échecs d'environnement connus (tête 70bd460a).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ14
if ($env:MAJ_GOLDEN) { Remove-Item Env:MAJ_GOLDEN }
npm test *> C:\Users\maigr\Dev\_mimmoza-agents\tests-integ14.txt
"npm test : code $LASTEXITCODE"
npx tsc -b *> C:\Users\maigr\Dev\_mimmoza-agents\tsc-b-integ14.txt
"tsc -b : code $LASTEXITCODE"
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/urbanisme/rejeu.test.ts
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts supabase/functions/copilot-chat/chat-fiabilite-2.test.ts supabase/functions/copilot-chat/agent/marche1-chat.test.ts supabase/functions/_shared/billing/integration14-packs.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/grille-2026-12-b.test.ts supabase/functions/copilot-chat/agent/mission-carte-reel.test.ts supabase/functions/copilot-chat/agent/mission-carte-documents.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts supabase/functions/_shared/auth/securite-nettoyage-1.test.ts supabase/functions/macro-rates-refresh-v1/logique.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
node --experimental-transform-types --no-warnings --import $S --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 4000000
git status --short
```
Attendu : `npm test` code 0 (aucun « not ok » dans `tests-integ14.txt`) ; `tsc -b` code 0 et aucun « error TS » (NON fait
dans la VM) ; `chatFiabilite2.test.ts` 4/4 (dans `npm test`) ; goldens et ciblés 17, 11, 11, 4, 10, 7, 4 (goldens d'AVANT, meta-4, aucune régénération) puis 5, 2, 5, 13, 6, 3, 10, 21, (grille-2026-12-b : réussis + sautés, 0 échec),
8, (mission-carte-documents : 0 échec), 15, 7, 4 ; `fiabilite.test.ts` 5/5 ; banc « 67 cas — 63 vert(s), 1 rouge(s), 3 non
testable(s) », seul rouge FIA-A06, « 0 régression(s) » ; tsc du chat sans sortie ; copie **3 967 831 octets** (228
fichiers, **32,2 Ko** sous le plafond) ; `--verifier` « 0 écart » ; `git status` vide (hors `supabase/.deploiement/`, ignoré). Sinon s'arrêter.

0.3 Studio :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ14
npm run build:server
npx vitest run tests/worker
npx vitest run tests/filmVisite2PassageAuNu.test.ts tests/filmVisite2FenetresAjoutees.test.ts tests/vis42CoquePassages.test.ts
python -m unittest unreal/tests/test_vis42_passages.py unreal/tests/test_film_visite2_pieces_nues.py
node scripts\paquet-import-plans.mjs --verifier
node scripts\generer-catalogue-commandes.mjs --verifier
npx tsc -b
```
Attendu (VM) : `tests/worker` **397 / 402**, 5 échecs connus (briefFormes, interieursImage, privatifs, vis35PoseDessin,
vis39TemoinFormeLibre) ; 18/18 ; Python 19/19 ; les deux `--verifier` code 0 et `tsc -b` code 0 (NON faits dans la VM).

0.4 Copies Studio → site :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio-integ14
node scripts/synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ14 --verifier
```
Attendu : **0 écart** (41 fichiers suivis, 20 entrées). Tout écart : s'arrêter.

## Étape 1 — CONSTAT de la production (lecture seule)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git fetch origin
git log --oneline -1 origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline -1 main
npx supabase functions list --project-ref fwvrqngbafqdaekbdfnm
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm
```
Attendu : site `origin/main` = **3a1bc1c5** (« Mise en production 13 … ») ; Studio `main` = **e0f81a3** (constaté dans la VM
le 07/12). Secrets `COPILOT_VARIANTES_PROGRAMME` et `COPILOT_BILAN_MARCHAND` **absents** (ce plan ne les pose pas). Sinon s'arrêter.

## Étape 2 — Pousser les branches (accord d'Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-14
cd C:\Users\maigr\Dev\mimmozia-studio
git push origin mpp-integration-14
```
Retour arrière : `git push origin --delete mpp-integration-14` (dans chaque dépôt).

## Étape 3 — Site (Vercel) EN PREMIER
Raison : les pages Risques (marchand, Deal Center, promoteur) envoient désormais le JWT de session ; si `risk-study-v1`
passait avant le site, ces pages recevraient 401.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git checkout main
git pull --ff-only origin main
git log --oneline -1
git merge --no-ff mpp-integration-14 -m "Mise en production 14 : sécurité des fonctions de risques et DVF, taux BCE, dossier banque et brochure inclus dans la mission, bilan marchand de biens, essai local de la chaîne des rendus"
git push origin main
```
`git log --oneline -1` doit montrer 3a1bc1c5 avant la fusion. Conflit : `git merge --abort` et s'arrêter. Vérifier Vercel
« Ready ». Effet transitoire connu : entre le site et l'étape 4 + 5.1, une validation de mission à la carte depuis le site
peut être refusée « la grille de prix a changé » (rien n'est débité) ; enchaîner sans attendre.
Retour arrière : `git revert -m 1 <commit de fusion> --no-edit` puis `git push origin main`.

## Étape 4 — Fonctions (depuis `C:\Users\maigr\Dev\mimmoza-front-v2`, sur `main` à jour)
Fonctions modifiées (graphe des imports relatifs depuis chaque `index.ts`, calculé dans la VM) : `copilot-chat`,
`risk-study-v1`, `dvf-comparables-v1` (contrôle d'appelant de SÉCURITÉ-NETTOYAGE-1 ET point vérifié / tranche de surface /
distances de CHAT-FIABILITE-2), `macro-rates-refresh-v1`, et via `_shared/billing/catalogue.ts` : `commande-image-v1`
(compare la version de grille de ses devis), `agent-proactif-v1`, `commande-image-depot-v1`, `export-report-v1`,
`facade-ai-render`, `relire-plan-v1`, `rendu-travaux-v1`, `stream-estate-ingest-v1`, `studio-ai` (ces 8 dernières ne lisent
ni la version de grille ni M17 / M18 : redéploiement facultatif, recommandé pour rester alignées).
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy risk-study-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
node scripts/preparer-deploiement.mjs copilot-chat
if ($LASTEXITCODE -eq 0) { node scripts/taille-fonction.mjs copilot-chat --max 4000000 }
if ($LASTEXITCODE -eq 0) { npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm --yes }
npx supabase functions deploy commande-image-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Copie compacte de `copilot-chat` : VM 228 fichiers, **3 967 831 o** (marge **32,2 Ko** sous 4 000 000) ; `TransportError` →
relancer la dernière commande telle quelle ; vérifier `functions list` (VERSION augmentée). Garder `--no-verify-jwt` pour les trois premières
(verify_jwt est false en production). Enchaîner aussitôt l'étape 5.1.
Contrôle 401 anonyme (clé anon jamais affichée) :
```powershell
$anon = (Get-Content .env.local -Raw | Select-String 'VITE_SUPABASE_ANON_KEY=(.+)').Matches[0].Groups[1].Value.Trim()
foreach ($f in 'risk-study-v1','dvf-comparables-v1') { try { Invoke-WebRequest -Method Post -Uri "https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/$f" -Headers @{ Authorization = "Bearer $anon"; apikey = $anon } -Body '{}' -ContentType 'application/json' | Out-Null; "$f : 2xx (ANORMAL)" } catch { "$f : $($_.Exception.Response.StatusCode.value__) (attendu 401)" } }
Remove-Variable anon
```
Retour arrière : worktree sur `3a1bc1c5` puis les mêmes commandes `deploy` depuis ce dossier (copie compacte pour
copilot-chat) ; le contrôle d'appelant disparaît alors.

## Étape 5 — Migrations par l'ÉDITEUR SQL, une à une (jamais `db push`)
Pour chacune : exécuter la vérification AVANT, le fichier, puis la vérification APRÈS ; noter les résultats.
Fichiers dans `supabase\migrations_a_decider\`. Toutes ont été rejouées sur PostgreSQL 16 jetable dans cet ordre (journal § 6).

| # | Fichier | Vérification | Attendu APRÈS | Retour arrière |
|---|---|---|---|---|
| 5.1 | `20261207120000_mc3_grille_2026_12_b.sql` (JUSTE après copilot-chat) | `select version_grille, empreinte, active from billing_catalogue_versions order by 1;` | `2026-12-a 0a393c07 false` ; `2026-12-b 99a1fa79 true` | `…_mc3_grille_2026_12_b_rollback.sql` + redéployer copilot-chat et le site d'avant |
| 5.2 | `20261207160000_securite1_copilot_parcel_dossiers.sql` (UNE seule fois) | `…copilot_parcel_dossiers.verification.sql` | AVANT `0|0|0` ; APRÈS `2|5|1|t|t|f|t|t` | `….rollback.sql` (supprime les dossiers créés) |
| 5.3 | `20261207150000_audit1_balayage_reservations_copilot.sql` | `VERIFICATIONS-audit1.sql` | 1 tâche cron `copilot-reservations-orphelines` ; EXECUTE réservé au service | `….rollback.sql` |
| 5.4 | `20261207150100_audit1_index_doublons.sql` | `VERIFICATIONS-audit1.sql` | 17 index supprimés, contraintes intactes | `….rollback.sql` (recrée les 17) |
| 5.5 | `20261207150200_audit1_bucket_visites_limite.sql` | `VERIFICATIONS-audit1.sql` | `visites` limité à 20 Mo | `….rollback.sql` |
| 5.6 | `20261207150300_audit1_maires_rne_sans_anon.sql` | `VERIFICATIONS-audit1.sql` | anon : aucun droit ; authenticated lit | `….rollback.sql` (rend les 7 privilèges) |
| 5.7 | `20261207170000_integ14_revoquer_truncate.sql` | `…revoquer_truncate.verification.sql` | `accordes_par_postgres` 0 ; `hors_portee` au plus spatial_ref_sys, geometry_columns, geography_columns ; `defaut_postgres_truncate` false ; `instantane` = nombre révoqué | `….rollback.sql` |

Après 5.1 : poser une question « dossier banque » au chat (étape 7) ; un devis doit porter `2026-12-b`.

## Étape 6 — Studio : `main` en avance rapide e0f81a3 → 060c254
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git log --oneline -1 main
git merge-base --is-ancestor main mpp-integration-14; "avance rapide possible : code $LASTEXITCODE (0 attendu)"
git fetch . mpp-integration-14:main
git log --oneline -1 main
git push origin main
npm run build:server
```
Si `main` est la branche extraite, `git fetch . x:main` refuse : extraire d'abord une autre branche (le montage est sur
une branche d'agent : la laisser). **À savoir** : la version « pd1 » des dessins à tourelle ou aile enfoncée change
(largeur réelle des passages, FILM-VISITE-2 D5-bis) → leurs **dossiers de plans sont à refaire** avant images ou film ;
les fenêtres ajoutées pour l'éclairement apparaissent désormais sur les plans (tirets, « F* »), l'IFC et le métré.
Retour arrière : `git branch -f main e0f81a3` puis `git push --force-with-lease origin main`.

## Étape 7 — Essais réels (connecté, une seule fois chacun)
1. **Mission à la carte, dossier banque inclus** : « Prépare-moi un dossier banque pour <adresse réelle> » → le
   configurateur coche M17 (« Dossier banque », 0 €) ; devis = pack Faisabilité + dossier (1 190 jetons) ; valider ; à la fin,
   carte « Dossier de financement — prêt », bouton « Dossier banque » → PDF avec parcelle et programme renseignés.
   Brochure : M18 seul = 770 jetons.
2. **Bilan marchand** : l'outil est ÉTEINT (interrupteur non posé) → ne PAS l'attendre dans le chat. Vérifier seulement,
   sur une analyse marchand avec travaux et « TVA à la revente » = exonérée, que Mimmo parle d'un budget travaux « saisi HT »
   et « retenu au bilan (travaux TTC, revente exonérée) » ; avec « sur la marge » : « HT, retenu HT ». La question
   « Je suis marchand de biens : achat 200 000 €, travaux 40 000 € HT, revente 300 000 €, crédit 80 % à 4,8 %, 4 mois de
   travaux et 4 de vente ; quelle marge ? » sert à l'essai APRÈS allumage (étape 9) : étape « Calcul du bilan marchand »,
   marge sur coût de revient ET sur CA, TRI, hypothèses [H], aucun calcul de tête.
3. **Risques** : sans connexion, contrôle 401 de l'étape 4 ; connecté, ouvrir les 3 pages (Risques du marchand, Deal
   Center, Risques promoteur) → résultats affichés, aucun 401 dans la console.
4. **Taux macro** : le LENDEMAIN après 06:10 UTC, `select series_key, count(*), max(rate_date) from public.macro_rates group by 1;`
   → 2 lignes datées du jour ouvré ; sinon `select status_code, created, left(content, 600) from net._http_response where status_code <> 200 order by created desc limit 5;`
   et journaux `[macro-rates]`.
5. **Les 4 questions du 07/12 (CHAT-FIABILITE-2)** — nouvelles conversations sauf la 3ᵉ :
   - « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » → cartes Risques ET PPR mesurées au point de la
     parcelle (ou « point d'adresse situé dans la parcelle »), plus jamais « à la commune » ni « Aucune coordonnée fournie » ;
     score global dit « non calculable » s'il manque des critères.
   - « Et les risques naturels sur la parcelle AI 0001 à Ascain ? » → parcelle d'Ascain (64065), pas une voie d'Urrugne ;
     risques au point cadastral.
   - Dans la MÊME conversation, ensuite : « Quels sont les risques au 10 rue de Paris, Montreuil ? » → nouvelle parcelle
     résolue (Montreuil), aucune mention d'Ascain ni « je dispose déjà des données ».
   - « Lance une étude de marché DVF pour un grand appartement de 200 m², 6 parc de la Bérengère à Saint-Cloud » → rayon
     centré sur la parcelle (pas « centre de la commune »), bien « DANS la tranche » des ventes, distances mesurées depuis
     la parcelle, revenu médian dit « base socio-économique », équipements cohérents carte / texte ; la bulle montre la
     réponse finale, pas une annonce de travail.
   **Jamais testé en réel** : le second essai cadastral (API Carto avec `code_arr`) pour les IDU d'arrondissement de
   Paris, Lyon et Marseille ; si la carte Paris reste « à la commune », le noter (repli « adresse dans la parcelle » attendu).
6. **Dossiers de parcelle** : depuis le chat, enregistrer un dossier de parcelle puis le retrouver ; alerte d'accueil sans erreur.

## Étape 8 — Suppression des fonctions des lots A, B, C (un lot par jour)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A -SauvegardeSeulement
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A
# J+1 (aucun 404 sur ces noms dans les journaux) :
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot B
# J+2 :
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot C
```
Syntaxe PowerShell jamais vérifiée par un interpréteur : la première commande (`-SauvegardeSeulement`) sert aussi de test.
Retour arrière d'une fonction : `… -Restaurer <nom> -Depuis Sauvegarde -Date <AAAA-MM-JJ>` (ou `-Depuis Depot`).

## Étape 9 — `COPILOT_VARIANTES_PROGRAMME` et `COPILOT_BILAN_MARCHAND` : **à décider par Albé après essai** (rien dans ce plan).
Pour un essai ultérieur du bilan marchand (après accord) : `npx supabase secrets set COPILOT_BILAN_MARCHAND=actif --project-ref fwvrqngbafqdaekbdfnm`,
poser la question de l'étape 7.2 ; retour arrière : `npx supabase secrets unset COPILOT_BILAN_MARCHAND --project-ref fwvrqngbafqdaekbdfnm`.

## Retours arrière (ordre inverse)
Migrations : `.rollback.sql` de 5.7 → 5.1 ; Studio : `main` sur e0f81a3 ; fonctions : redéploiement depuis 3a1bc1c5 ;
site : `git revert -m 1` de la fusion. Les lots A/B/C : restauration par le script.

## Ménage
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-integ14\node_modules
git worktree remove ..\mimmoza-front-v2-integ14
cd C:\Users\maigr\Dev\mimmozia-studio
cmd /c rmdir ..\mimmozia-studio-integ14\node_modules
git worktree remove ..\mimmozia-studio-integ14
```
