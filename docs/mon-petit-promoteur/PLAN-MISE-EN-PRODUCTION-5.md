# PLAN DE MISE EN PRODUCTION n° 5 — branche `mpp-integration-5` (remplace le n° 4)

Rien n'est poussé, déployé ni migré sans l'accord d'Albé. Chaque étape est indépendante ; s'arrêter après n'importe laquelle laisse la production cohérente.
Supabase : `fwvrqngbafqdaekbdfnm`. Toutes les commandes : PowerShell, depuis `C:\Users\maigr\Dev\mimmoza-front-v2-integ5` sauf mention contraire.

## Étape 0 — Préparer le worktree et vérifier sous Windows (aucun effet en production)
0.1 Finir la copie des fichiers du worktree (créé depuis la VM, copie interrompue) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ5
git reset --hard mpp-integration-5
git status
```
0.2 Jonction `node_modules` (comme pour integ4) :
```powershell
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
```
0.3 Tests que la VM ne peut pas lancer (esbuild Windows) : les 4 exports PDF/Word et les fichiers studio3d :
```powershell
npm test
```
Attendu : 0 échec (VM : 0 échec en dehors des fichiers qui chargent esbuild).
0.4 Fumée serveur + goldens (sans régénération) :
```powershell
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/_shared/finance/bilan/programme.test.ts
```
0.5 Studio (worktree à créer, puis tests des deux lots) :
```powershell
cd C:\Users\maigr\Dev\mimmozia-studio
git worktree add ..\mimmozia-studio-integ5 mpp-integration-5
cd ..\mimmozia-studio-integ5
New-Item -ItemType Junction -Path .\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
npx vitest run tests/planMeubles1Symboles.test.ts tests/planMeubles1Captures.test.ts tests/enveloppeReglementaire.test.ts
```
0.6 Pousser les deux branches (accord d'Albé) :
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 push origin mpp-integration-5
git -C C:\Users\maigr\Dev\mimmozia-studio push origin mpp-integration-5
```

## Étape 1 — Fonctions (accord d'Albé ; ordre conseillé)
1.1 Fonctions de données, sans dépendance au chat :
```powershell
npx supabase functions deploy risques-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy ppr-detail-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy gpu-parcelle-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy servitudes-gpu-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy plu-reglement-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy market-study-promoteur-v1 --project-ref fwvrqngbafqdaekbdfnm
npx supabase functions deploy market-study-investisseur-v1 --project-ref fwvrqngbafqdaekbdfnm
```
`risques-v1` et `ppr-detail-v1` sont CASSÉS en production (anciennes URL Géorisques) : les déployer en premier.
Facultatif (code partagé modifié, comportement inchangé pour elles) : `agent-proactif-v1` (registre), `import-plans-v1` (lecture de documents).
1.2 copilot-chat (toujours la copie compacte) :
```powershell
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/taille-fonction.mjs copilot-chat --max 4000000
npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm
```
Mesuré dans la VM : 208 fichiers, **3,740 Mo** téléversés (source brute 5,14 Mo).
1.3 Interrupteurs (tableau de bord Supabase → Edge Functions → Secrets), un à la fois, essai réel entre chaque :
- `COPILOT_SYNTHESE_URBANISME=actif` (URBA-1) ;
- puis bancs réels ORCH-3 : O3a–O3e, R26a, R26b.
1.4 Site : fusionner `mpp-integration-5` dans `main` (Vercel déploie). Changements visibles : SHAB = SDP × 0,85, commercialisation 5 % par défaut sur la page Bilan, étude de marché exportable, bloc « contraintes réglementaires ».

## Étape 2 — Ménage de la base (MENAGE-1, avant DVF)
- Lot A (15 index, ≈ 1,5 Go) et B1 (purge du journal cron) : rapport `docs/mon-petit-promoteur/MENAGE-1-rapport.md` (worktree integ4).
- B2 (VACUUM FULL `cadastre_parcelles`, ≈ 2,6 Go) : la nuit. `cadastre_batiments` est GARDÉE.
- Lu le 02/12 (lecture seule) : base **15 Go**, `cadastre_parcelles` **5 067 Mo**.

## Étape 3 — DVF national (DVF-IMPORT-1)
3.0 Lire la taille du disque PROVISIONNÉ (tableau de bord → Database → Disk). Besoin : ≈ 15 Go − ménage (≈ 4 Go) + 8,3 Go DVF ≈ **19 à 20 Go**.
3.1 Migration `supabase/migrations/20261202120000_dvf_mutations.sql` (retour arrière : `supabase/migrations_rollback/20261202120000_dvf_mutations_rollback.sql`) :
```powershell
npx supabase db push --project-ref fwvrqngbafqdaekbdfnm
```
3.2 Import (reprenable) : commande exacte dans `docs/mon-petit-promoteur/DVF-IMPORT-1-journal.md`, script `scripts/dvf/importer-dvf.mjs`, sans les dépendances (option validée).
3.3 Mise à jour hebdomadaire : copier `scripts/dvf/dvf-mise-a-jour.workflow.yml` dans `.github/workflows/` (commit séparé).

## Étape 4 — Modèle Sonnet 5.5 (après l'étape 1.2)
Secret `COPILOT_MODEL_SONNET=claude-sonnet-5-5` (banc 18/18 ; débit client ≈ −⅓). Retour arrière : supprimer le secret.

## Retours arrière
- Fonctions : redéployer depuis `mpp-integration-4` (même commandes, worktree integ4).
- Site : revenir sur le commit de fusion dans `main`.
- Interrupteurs : remettre la valeur à vide.
- DVF : script de rollback ci-dessus (les tables existantes `dvf_2025_s1`, `dvf_prix_m2`, `dvf_geo` ne sont pas touchées).
