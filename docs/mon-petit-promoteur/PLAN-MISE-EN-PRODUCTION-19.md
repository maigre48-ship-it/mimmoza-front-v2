# Plan de mise en production n° 19 (10/12/2026)

Branche : site `mpp-integration-19` (dépôt `mimmoza-front-v2`), base **902f1478** (« Mise en production 18 », en
production). **Studio : non concerné** (reste sur e35724c). **Aucune migration** (celles du 10/12 sont déjà appliquées et
désormais inscrites au registre).

Contenu :
- **MENAGE-1B** (34deb531) : registre `MIGRATIONS-APPLIQUEES.md` (MEP 14, 16, 17, 18 et MENAGE-1, avec preuves) et
  marquage « APPLIQUÉE EN PRODUCTION » des fichiers concernés ; `evolution_revenu_5y` lu comme un total sur 5 ans
  (équivalent annuel composé) dans la dynamique économique de l'étude de marché promoteur (`MarchePage.tsx`,
  `utils/evolutionRevenu5ans.ts`).
- **NETTOYAGE-LINT-1** (b6eba284) : 7 erreurs ESLint (PanneauMissions, reponseMission, deux tests) ; aucun changement de
  comportement.
- **GEORISQUES-VARIABILITE-1** (cbb3e099) : `risk-study-v1` garde le code INSEE transmis (arrondissement) quand
  geo.api.gouv.fr est lent ; dit les PPR retournés au point (ex. « R111.3 - Anciennes carrières ») sans dépendre de
  `get_ppr_detail` ; nomme les PPR de la commune.

À redéployer : **le site** (Vercel) et **`risk-study-v1`** (125 010 o). `georisques.ts` n'a reçu que des AJOUTS :
`marchand-risques-v1` et `risks-refresh-v1`, qui l'importent, ne changent pas de comportement et ne sont pas redéployées.
`copilot-chat` inchangé.

## Étape 0 — Vérifier sous Windows
`powershell -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\_mimmoza-agents\etape0-integ19.ps1`
Attendu : `npm test` avec les 3 échecs connus d'environnement seulement (fraîcheur du catalogue, copies du contrat,
VIS-45 câblage) ; `tsc -b` 0 ; ESLint des 4 fichiers de NETTOYAGE-LINT-1 : 0 ; tests risk-study + ppr-detail 29/29 ;
chaîne GEORISQUES-VARIABILITE-1 3/3 ; marché 10/10 ; goldens 53/53 ; banc 63 V / 1 R (FIA-A06) / 3 n.t., 0 régression ;
`risk-study-v1` 8 fichiers, 125 010 o.

## Étape 1 — Constat
`main` = `origin/main` = 902f1478 ; `risk-study-v1` en version 109.

## Étape 2 — Pousser
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git push origin mpp-integration-19
```

## Étape 3 — Site
```powershell
git checkout main
git pull --ff-only origin main
git log --oneline -1
$M = "Mise en production 19 : risques fiables quand geo.api est lent (arrondissement gardé, PPR au point nommés), évolution des revenus sur 5 ans, registre des migrations, nettoyage ESLint"
git merge --no-ff mpp-integration-19 -m $M
git push origin main
```
Vercel « Ready ». Retour arrière : `git revert -m 1 <fusion> --no-edit` puis `git push origin main`.

## Étape 4 — `risk-study-v1`
```powershell
node scripts/taille-fonction.mjs risk-study-v1 --max 4000000
npx supabase functions deploy risk-study-v1 --project-ref fwvrqngbafqdaekbdfnm --yes
```
Attendu : 8 fichiers, 125 010 o ; version 110.
Retour arrière (dans un message SÉPARÉ, seulement si besoin) : depuis `C:\Users\maigr\Dev\mimmoza-front-v2-integ18`
(état MEP-18) : `npx supabase functions deploy risk-study-v1 --project-ref fwvrqngbafqdaekbdfnm --yes`.

## Étape 5 — Essais
1. « Quels sont les risques au 29 avenue Georges Mandel, 75016 Paris ? » → séisme zone 1, radon classe 1, et le constat
   « point testé dans le périmètre numérisé du PPR « R111.3 - Anciennes carrières » » ; PPRi et gypse nommés comme non
   retournés au point.
2. Étude de marché promoteur (commune connue) : la dynamique économique cite l'évolution des revenus en %/an.
3. Le lendemain : journaux de `risk-study-v1` sans erreur nouvelle.

## Récapitulatif pour Codex
```
MEP-19 Mimmoza (10/12/2026) — branche mpp-integration-19 (base 902f1478 = MEP-18) = fusion de menage-1b (34deb531),
nettoyage-lint-1 (b6eba284), georisques-variabilite-1 (cbb3e099) + registre des migrations complété (bd1, packs,
devis MENAGE-1 appliqués le 10/12, avec preuves et incident d'encodage). Aucune migration. Déployer : site (Vercel) +
risk-study-v1 (125 010 o). copilot-chat, Studio, marchand-risques-v1, risks-refresh-v1 inchangés.
```
