# Plan de mise en production n° 4 (remplace le n° 3) — intégration 3 + CORRECTIFS-PROD, QUALITE-1, CONFIG-1 (éteint), LECTURE-PLANS-3, corrections B1-B5, débit au tarif du modèle réel, migration de sécurité

**Document seulement : rien de ce qui suit n'a été exécuté.** Chaque étape demande l'accord d'Albé, dans l'ordre.
Projet Supabase : `fwvrqngbafqdaekbdfnm`. Preuves : `INTEGRATION-4-journal.md` (ce dossier).

| Dépôt | Worktree à utiliser | Branche | Tête |
|---|---|---|---|
| Site | `C:\Users\maigr\Dev\mimmoza-front-v2-integ4` | `mpp-integration-4` | commit des documents, sur 3c3444b7 (journal § 4) |
| Studio | `C:\Users\maigr\Dev\mimmozia-studio-integ4` | `mpp-integration-4` | commit du renvoi, sur e31ccb8 |

Les plans n° 2 et n° 3 ne sont PAS à exécuter séparément : `mpp-integration-4` contient `mpp-integration-3`, qui contient
`mpp-integration-2`. Le plan n° 1 est déjà appliqué en base. Lu le 02/12 vers 06 h 20 UTC (`list_migrations`,
`list_tables`, lecture seule) : rien de neuf n'est appliqué depuis le plan n° 3 (dernière migration : `projet_d3_formules`).

**Tout part ÉTEINT.** Sans les interrupteurs de l'étape 7, la production se comporte comme avant, sauf : ce qu'annonçait le
plan n° 3 (accueil de /mimmozia, DXF/DWG acceptés, grille de packs, écran admin « Modifier le solde »), plus les corrections
de ce lot : l'outil fiscal ne s'affiche plus « Indisponible » (B1/B2), le tableau de bord admin calcule le MRR sans erreur
(B3), un contexte trop lourd garde la page et l'utilisateur (B4), le coût réel par modèle est suivi (CORRECTIFS-PROD) et la
façade est débitée au prix du catalogue (CORRECTIFS-PROD). Le débit en jetons ne change PAS tant que le modèle reste
`claude-sonnet-4-6` ; il baisse d'un tiers automatiquement à l'étape 8. `COPILOT_MISSION_CARTE` reste éteint (lot MC-6).

## Étape 0 — Préalables sur le PC (aucun effet sur la production)

```powershell
# 0.1 Jonctions node_modules. Le lien créé par la VM (illisible sous Windows) a DÉJÀ été renommé node_modules.lien-vm.
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-integ4\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree repair C:\Users\maigr\Dev\mimmoza-front-v2-integ4
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-integ4
cd C:\Users\maigr\Dev\mimmozia-studio-integ4
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmozia-studio-integ4\node_modules -Target C:\Users\maigr\Dev\mimmozia-studio\node_modules
git -C C:\Users\maigr\Dev\mimmozia-studio worktree repair C:\Users\maigr\Dev\mimmozia-studio-integ4
git -C C:\Users\maigr\Dev\mimmozia-studio worktree unlock C:\Users\maigr\Dev\mimmozia-studio-integ4
# Vérification : les deux jonctions existent, .env.local (site) et .env (Studio) sont présents (copiés, ignorés par git)
(Get-Item C:\Users\maigr\Dev\mimmoza-front-v2-integ4\node_modules).LinkType      # attendu : Junction
(Get-Item C:\Users\maigr\Dev\mimmozia-studio-integ4\node_modules).LinkType       # attendu : Junction
Test-Path C:\Users\maigr\Dev\mimmoza-front-v2-integ4\.env.local                  # True
Test-Path C:\Users\maigr\Dev\mimmozia-studio-integ4\.env                         # True
# Retour arrière : Remove-Item C:\Users\maigr\Dev\mimmoza-front-v2-integ4\node_modules (supprime la jonction, pas la cible)

# 0.2 Index des worktrees (posés par plomberie, sans dates) : la première commande relit tout, c'est normal
git -C C:\Users\maigr\Dev\mimmoza-front-v2-integ4 status --short
git -C C:\Users\maigr\Dev\mimmozia-studio-integ4 status --short
# Attendu : seulement « ?? node_modules.lien-vm » (et _to_delete\ ignoré côté Studio). Rien d'autre.
git -C C:\Users\maigr\Dev\mimmoza-front-v2-integ4 log --oneline -8
git -C C:\Users\maigr\Dev\mimmozia-studio-integ4 log --oneline -3

# 0.3 Rien n'a bougé sur GitHub depuis l'intégration (les deux log ne doivent rien afficher)
git -C C:\Users\maigr\Dev\mimmoza-front-v2 fetch origin
git -C C:\Users\maigr\Dev\mimmoza-front-v2 log --oneline mpp-integration-4..origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio fetch origin
git -C C:\Users\maigr\Dev\mimmozia-studio log --oneline mpp-integration-4..origin/main

# 0.4 Copies Studio → site et paquet à jour (0 écart attendu)
cd C:\Users\maigr\Dev\mimmozia-studio-integ4
node scripts\paquet-import-plans.mjs --verifier
node scripts\synchroniser-copies-site.mjs C:\Users\maigr\Dev\mimmoza-front-v2-integ4 --verifier

# 0.5 Tests de contrôle sous Windows (aucun réseau, aucun appel au modèle)
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/_shared/registre/integration4-debit.test.ts supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts supabase/functions/copilot-chat/agent/integration4-dispositif.test.ts supabase/functions/_shared/copilot-context/snapshot.test.ts supabase/functions/_shared/copilot-context/integration4-snapshot.test.ts supabase/functions/_shared/providers/integration4-finess.test.ts supabase/functions/_shared/auth/integration4-securite-anon.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/bim17-interrupteur.test.ts supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts supabase/functions/copilot-chat/agent/mission.test.ts supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts supabase/functions/agent-proactif-v1/logique.test.ts supabase/functions/import-plans-v1/tests/import-plans.test.ts supabase/functions/_shared/moteur/fileMoteur.test.ts
node --experimental-transform-types --no-warnings --test evals/copilot/bim17/notation.test.ts evals/copilot/bim17/orch2-banc.test.ts evals/copilot/bim17/integration3-banc.test.ts
npm test
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json     # attendu : 0 erreur
npx tsc -p tsconfig.app.json --noEmit
npx eslint supabase/functions/copilot-chat supabase/functions/_shared supabase/functions/agent-proactif-v1     # attendu : 3 erreurs anciennes (agent/mission.ts ×2, mission.test.ts ×1)
cd C:\Users\maigr\Dev\mimmozia-studio-integ4
npx vitest run tests/moteur tests/importPlans/lecturePlans3.test.ts tests/importPlans/lecturePlans2.test.ts tests/importPlans/importPlansLecteur.test.ts tests/importPlans/importPlansReconnaissance.test.ts tests/importPlans/importPlansAllerRetour.test.ts tests/lecturePlan/lecturePlanD7a.test.ts
npx tsc -p services/moteur/tsconfig.json
```
Attendu : tout vert ; `npm test` : 0 échec (sous Windows, esbuild est le bon binaire) ; `services/moteur` : 15 erreurs
anciennes (copies du site, `src/ui`). `importPlansAllerRetour` n'a PAS pu être relancé dans la VM (journal § 5) : c'est ici
qu'il est contrôlé (8/8 attendu). Retour arrière : aucun (lecture seule).

## Étape 1 — Sauvegarde (avant toute écriture)

```powershell
New-Item -ItemType Directory -Force C:\Users\maigr\Sauvegardes\mpp4-20261202 | Out-Null
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
npx supabase link --project-ref fwvrqngbafqdaekbdfnm
npx supabase db dump -f C:\Users\maigr\Sauvegardes\mpp4-20261202\schema.sql
npx supabase db dump --data-only -f C:\Users\maigr\Sauvegardes\mpp4-20261202\donnees.sql
npx supabase db dump --role-only -f C:\Users\maigr\Sauvegardes\mpp4-20261202\roles.sql
npx supabase secrets list --project-ref fwvrqngbafqdaekbdfnm | Out-File C:\Users\maigr\Sauvegardes\mpp4-20261202\secrets-noms.txt
git -C C:\Users\maigr\Dev\mimmoza-front-v2 tag avant-mpp4 origin/main
git -C C:\Users\maigr\Dev\mimmozia-studio tag avant-mpp4 origin/main
# Worktree de RETOUR ARRIÈRE des fonctions (l'état de origin/main) :
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\mimmoza-front-v2-retour4 avant-mpp4
```
Vérification : les trois fichiers `.sql` existent et ne sont pas vides (`Get-ChildItem C:\Users\maigr\Sauvegardes\mpp4-20261202`).
Instantané des soldes, en LECTURE (éditeur SQL), à garder dans le même dossier :
```sql
select count(*) as comptes, sum(current_credits) as total, md5(string_agg(user_id::text || ':' || current_credits, ',' order by user_id)) as empreinte
from public.credit_accounts;                                   -- le 02/12 : 13 comptes
```
Retour arrière : aucun (rien n'a été écrit) ; `git tag -d avant-mpp4` si l'on renonce.

## Étape 2 — Migrations du plan n° 3 (éditeur SQL, une par une ; JAMAIS `supabase db push`)

Inchangées depuis le plan n° 3, aucune appliquée (vérifié le 02/12). Le nom local n'est pas la version de l'historique
distant : appliquer par l'éditeur SQL. Après chaque migration : sa vérification ; en cas d'échec, son retour arrière.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
# 2.1 Bucket des pièces jointes : DXF / DWG
Get-Content supabase\migrations\20261201120500_import_plans_pieces_jointes.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL, exécuter, vérifier « Success », puis Entrée"
# 2.2 Catalogue de facturation unique + mission à la carte (MC-0) — aucun solde touché
Get-Content supabase\migrations\20261201120000_mc0_catalogue_facturation.sql -Raw | Set-Clipboard
Read-Host "Coller, exécuter, vérifier « Success », puis Entrée"
Get-Content supabase\scripts\mc0_verification.sql -Raw | Set-Clipboard
Read-Host "Coller le script de vérification (lecture seule) : attendu 0 ECHEC, puis Entrée"
# 2.3 File du service moteur (T1.5)
Get-Content supabase\migrations\20261201130000_moteur_t15_file.sql -Raw | Set-Clipboard
Read-Host "Coller, exécuter, vérifier « Success », puis Entrée"
# 2.4 Lecture des pièces jointes par le moteur, bornée au bail
Get-Content supabase\migrations\20261201150000_moteur_analyse_plans.sql -Raw | Set-Clipboard
Read-Host "Coller, exécuter, vérifier « Success », puis Entrée"
```
Vérifications (éditeur SQL, lecture) :
```sql
select allowed_mime_types from storage.buckets where id = 'copilot-pieces-jointes';                 -- contient image/vnd.dxf, image/vnd.dwg
select with_check like '%dxf|dwg%' from pg_policies where policyname = 'copilot_pj_depot_proprietaire';  -- true
select version, empreinte, active from public.billing_catalogue_versions;                          -- 2026-12-a | 0a393c07 | true
select code, credits, price_eur, is_active from public.credit_packs order by is_active desc, credits; -- 4 actifs (200/1000/2500/5000)
select count(*), sum(current_credits) from public.credit_accounts;                                  -- identique à l'étape 1
select to_regclass('public.moteur_jobs'), to_regclass('public.moteur_executants');                   -- non nuls
select policyname from pg_policies where policyname in ('moteur_lecture_bail', 'moteur_depot_bail', 'moteur_lecture_pieces_jointes_bail'); -- 3 lignes
```
Retour arrière (ordre inverse) : `supabase\migrations_rollback\20261201150000_moteur_analyse_plans_rollback.sql`,
`…\20261201130000_moteur_t15_file_rollback.sql`, `…\20261201120000_mc0_catalogue_facturation_rollback.sql`,
`…\20261201120500_import_plans_pieces_jointes_rollback.sql` (même méthode : `Get-Content … -Raw | Set-Clipboard`, coller, exécuter).
`20261201140000_mc0b_solde_unique.sql` vient APRÈS la publication du site (étape 5d), comme au plan n° 3.

## Étape 3 — Edge Functions (toutes éteintes par défaut)

Fonctions dont le code (ou un fichier `_shared` qu'elles importent) a changé depuis la production (`origin/main`), d'après
le graphe d'imports de `mpp-integration-4` :

| Fonction | Pourquoi | Effet visible |
|---|---|---|
| `import-plans-v1` | nouvelle (intégrations 2-3) ; paquet `importPlans.mjs` de LECTURE-PLANS-3 | rien tant que l'interrupteur 7a est éteint |
| `agent-proactif-v1` | catalogue MC-0 ; **débit au tarif du modèle réel** (`tarifs.ts`) | aucun avec Sonnet 4.6 |
| `facade-ai-render` | CORRECTIFS-PROD : façade débitée au prix du catalogue (`tarifFacade`) | prix affiché = prix débité |
| `export-report-v1`, `rendu-travaux-v1`, `stream-estate-ingest-v1`, `studio-ai` | importent `featureBilling.ts` / `tarifsFonctionnalites.ts` (CORRECTIFS-PROD) | aucun (mêmes montants) |
| `smartscore-enriched-v3` | `providers/finess.ts`, `hash.ts`, `types.ts` (QUALITE-1, B5 : types seulement) | aucun |
| `api-gateway` | `apiBase.ts`, `apiValidation.ts` (QUALITE-1, nettoyage sans changement de comportement) | aucun |
| `banque-committee-report-v1` | `decision/decision-engine.ts` (QUALITE-1, idem) | aucun |
| `copilot-chat` | tout le reste : ORCH-2, MC-0, CONFIG-1 (éteint), CORRECTIFS-PROD, QUALITE-1, B1/B2/B4, débit par modèle | B1/B2/B4 ; débit inchangé avec 4.6 |

Ordre : d'abord les fonctions sans effet visible, `copilot-chat` en dernier.
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
$P = "fwvrqngbafqdaekbdfnm"
foreach ($f in @("import-plans-v1","agent-proactif-v1","smartscore-enriched-v3","api-gateway","banque-committee-report-v1","export-report-v1","rendu-travaux-v1","stream-estate-ingest-v1","studio-ai","facade-ai-render","copilot-chat")) {
  npx supabase functions deploy $f --project-ref $P
  if ($LASTEXITCODE -ne 0) { Write-Host "ÉCHEC du déploiement de $f : s'arrêter ici"; break }
}
npx supabase functions list --project-ref $P          # vérification : les 11 fonctions ont une version nouvelle
# Contrôle : sans JWT d'utilisateur, import-plans-v1 refuse (401 attendu)
$anon = (Get-Content C:\Users\maigr\Dev\mimmoza-front-v2-integ4\.env.local -Raw | Select-String 'VITE_SUPABASE_ANON_KEY=(.+)').Matches[0].Groups[1].Value.Trim()
try { Invoke-WebRequest -Method Post -Uri "https://$P.supabase.co/functions/v1/import-plans-v1" -Headers @{ Authorization = "Bearer $anon"; apikey = $anon } -Body '{}' -ContentType 'application/json' | Out-Null; "2xx (ANORMAL)" } catch { $_.Exception.Response.StatusCode.value__ }
Remove-Variable anon
```
Contrôles fonctionnels : une conversation ordinaire répond comme avant ; « quel avantage Denormandie pour un bien à
200 000 € ? » → la carte de l'outil fiscal n'est plus « Indisponible » (B1) et, sans TMI, la réponse signale les 30 % par
défaut (B2) ; le dernier débit (étape 8, requête de contrôle) est identique au calcul « 4.6 ». Façade : un rendu « standard »
débite le prix affiché.
Retour arrière (fonction par fonction, depuis l'état de `origin/main`) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-retour4
npx supabase functions deploy copilot-chat --project-ref fwvrqngbafqdaekbdfnm      # idem pour chaque fonction concernée
npx supabase functions delete import-plans-v1 --project-ref fwvrqngbafqdaekbdfnm  # nouvelle : la retirer
```

## Étape 3 bis — Migration de sécurité (NOUVELLE, intégration 4) : fermer aux visiteurs non connectés

`supabase/migrations/20261202090000_integration4_securite_anon.sql` : `spatial_ref_sys` sans écriture pour anon /
authenticated (lecture gardée, RLS non activée) ; `is_current_user_admin()` et `st_estimatedextent` ×3 fermées à anon et
PUBLIC, rendues à authenticated et service_role ; politiques de `sources_donnees_reference` → authenticated. Dépendances
vérifiées (journal § 2.7) : site et fonctions Edge appellent `is_current_user_admin` SEULEMENT après avoir vérifié la session.

**Contrôle AVANT (lecture seule, éditeur SQL) — à lire avant d'appliquer :**
```sql
-- (a) Politiques qui visent PUBLIC ou anon et appellent is_current_user_admin : après la migration, une requête ANONYME
--     sur leur table échouera au lieu de ne rien rendre. Attendu : seulement les 2 de sources_donnees_reference
--     (corrigées par la migration). S'il y en a d'autres sur une table que des visiteurs lisent : NE PAS appliquer, me le signaler.
select schemaname, tablename, policyname, roles from pg_policies
where (roles && array['public','anon']::name[])
  and (coalesce(qual,'') ilike '%is_current_user_admin%' or coalesce(with_check,'') ilike '%is_current_user_admin%');
-- (b) État actuel des droits (pour comparer après)
select has_table_privilege('anon','public.spatial_ref_sys','insert') as anon_ecrit_srs,
       has_function_privilege('anon','public.is_current_user_admin()','execute') as anon_admin,
       has_function_privilege('anon','public.st_estimatedextent(text,text)','execute') as anon_extent;
-- (c) La vue my_account_context est-elle lisible par anon ? (si true : elle échouera pour un visiteur ; seul delete-account-v1 la cite, avec la clé de service, non concernée)
select has_table_privilege('anon','public.my_account_context','select');
```
Application :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
Get-Content supabase\migrations\20261202090000_integration4_securite_anon.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL, exécuter, lire les NOTICE / WARNING, vérifier « Success », puis Entrée"
```
Vérification (éditeur SQL, lecture) — attendu : `t f f f t f` :
```sql
select has_table_privilege('anon','public.spatial_ref_sys','select')           as anon_lit,
       has_table_privilege('anon','public.spatial_ref_sys','insert')           as anon_ecrit,
       has_table_privilege('authenticated','public.spatial_ref_sys','delete')  as auth_efface,
       has_function_privilege('anon','public.is_current_user_admin()','execute')          as anon_admin,
       has_function_privilege('authenticated','public.is_current_user_admin()','execute') as auth_admin,
       has_function_privilege('anon','public.st_estimatedextent(text,text)','execute')     as anon_extent;
```
Si `anon_ecrit` ou `anon_extent` reste `true` : le rôle de l'éditeur n'a pas le droit (objets de PostGIS appartenant à
`supabase_admin`) — un AVERTISSEMENT l'a dit ; ouvrir un ticket au support Supabase (aucun risque à laisser en l'état).
Contrôles : se déconnecter, ouvrir la page d'accueil publique (aucune erreur) ; se connecter en admin → l'espace admin
s'ouvre (`is_current_user_admin` = vrai) et admin → Fraîcheur des données → « date manuelle » s'enregistre (politique `sources_donnees_ecriture_admin`, désormais `to authenticated`) ; un compte non admin → espace admin refusé comme avant. L'avis Supabase
`rls_disabled_in_public` sur `spatial_ref_sys` restera affiché (la RLS n'est volontairement pas activée).
Retour arrière : `supabase\migrations_rollback\20261202090000_integration4_securite_anon_rollback.sql` (même méthode).

## Étape 4 — Évaluation (déjà faite pour le modèle)

Banc réel du 01/12 sur `orch-2` : Sonnet 5.5, 17/18 ; renotation après correction du banc : **18/18**. Les corrections de
ce lot ne touchent ni les consignes ni les outils du chat (golden 17/17 sans régénération). Pour rejouer (facultatif, coûte
des crédits API) : commandes du journal ORCH-2 § 7, depuis `C:\Users\maigr\Dev\mimmoza-front-v2-integ4`.

## Étape 5 — Publier `main` (site puis Studio) ; Vercel publie ; puis la migration MC-0b

```powershell
# 5a. SITE (depuis le worktree d'intégration)
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
git fetch origin
git merge-base --is-ancestor origin/main mpp-integration-4; if ($LASTEXITCODE -eq 0) { git push origin mpp-integration-4:main } else { Write-Host "origin/main a divergé : ne rien pousser, refusionner d'abord" }
git log --oneline -1 origin/main                     # vérification : la tête de mpp-integration-4
# 5b. STUDIO (ne pas changer de branche dans le dossier principal)
cd C:\Users\maigr\Dev\mimmozia-studio-integ4
git fetch origin
git merge-base --is-ancestor origin/main mpp-integration-4; if ($LASTEXITCODE -eq 0) { git push origin mpp-integration-4:main } else { Write-Host "origin/main a divergé : ne rien pousser, refusionner d'abord" }
git log --oneline -1 origin/main
# 5c. Suivre les déploiements Vercel (Deployments) jusqu'à « Ready »
# 5d. SEULEMENT quand le site est « Ready » : solde unique et journal admin (MC-0b)
cd C:\Users\maigr\Dev\mimmoza-front-v2-integ4
Get-Content supabase\migrations\20261201140000_mc0b_solde_unique.sql -Raw | Set-Clipboard
Read-Host "Coller dans l'éditeur SQL, exécuter, vérifier « Success », puis Entrée"
Get-Content supabase\scripts\mc0b_verification.sql -Raw | Set-Clipboard
Read-Host "Coller la vérification (lecture seule) : attendu 17 OK, 0 ECHEC, puis Entrée"
```
Contrôles : /mimmozia (grille de 9 cartes) ; /jetons (4 packs) ; admin → tableau de bord : le MRR s'affiche sans erreur
(B3) ; admin → Utilisateurs → Jetons : Ajouter 1 jeton avec un motif → une ligne `admin_grant` ; la requête de l'étape 1
donne le même total (+1 si ce test a été fait).
Retour arrière : Vercel → déploiement précédent → *Instant Rollback* ; MC-0b : `supabase\migrations_rollback\20261201140000_mc0b_solde_unique_rollback.sql` ;
git : `git revert` sur décision d'Albé, jamais de réécriture forcée (tag `avant-mpp4`).

## Étape 6 — Service moteur sur le PC d'Albé (inchangée depuis le plan n° 3, worktree `-integ4`)

```powershell
# 6.1 Compte EXÉCUTANT (une fois) : Supabase → Authentication → Users → Add user (e-mail dédié, « Auto Confirm User »),
#     copier son UUID, puis dans l'éditeur SQL :
Set-Clipboard "insert into public.moteur_executants (user_id, libelle) values ('<UUID du compte>', 'PC Albé');"
Read-Host "Remplacer <UUID du compte>, exécuter, puis Entrée"
# 6.2 Configuration (jamais de clé service_role : le service refuse de démarrer s'il en voit une)
Copy-Item C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\.env.example C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\.env
notepad C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\.env
# 6.3 Essai sans réseau, puis connexion réelle
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\DEMARRER-MOTEUR.ps1 -Empaqueter -TestFictif
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\DEMARRER-MOTEUR.ps1 -Verifier
# 6.4 Tâche planifiée « Mimmoza Service Moteur »
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\INSTALLER-TACHE-MOTEUR.ps1 -DemarrerMaintenant
powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\maigr\Dev\mimmozia-studio-integ4\services\moteur\INSTALLER-TACHE-MOTEUR.ps1 -Etat
```
Attendu : `-TestFictif` → « ISSUE : termine » ; `-Verifier` → `moteur_executant_moi : {…}` ; `-Etat` → « Running ». Le
service lit le paquet de LECTURE-PLANS-3 (`paquets\importPlans\importPlans.mjs`, sha256 `f1ad390a…`).
Retour arrière : `…\INSTALLER-TACHE-MOTEUR.ps1 -Desinstaller` ; `update public.moteur_executants set actif = false where libelle = 'PC Albé';`

## Étape 7 — Interrupteurs, dans cet ordre, un par un (contrôle entre chaque)

```powershell
$P = "fwvrqngbafqdaekbdfnm"
# 7a. Nouveau Mimmo : BIM-17 corrigé (ORCH-2), T1.7, analyser_plan, suivi des travaux du moteur
npx supabase secrets set COPILOT_MIMMO_BIM17=actif --project-ref $P
# 7b. Réponses en composants (blocs)
npx supabase secrets set COPILOT_REPONSE_BLOCS=actif --project-ref $P
# 7c. ProjectGraph v2 accepté (projet-core-v1 ET import-plans-v1)
npx supabase secrets set PROJET_CORE_ACCEPTER_V2=1 --project-ref $P
# 7d. Front : Vercel → Settings → Environment Variables → VITE_MIMMO_LECTURE_PLANS = actif (Production), puis Redeploy.
npx supabase secrets list --project-ref $P          # vérification : les trois noms sont présents, COPILOT_MISSION_CARTE ABSENT
```
Contrôles : comme au plan n° 3 (7a : « que puis-je construire ? » sur un projet de test ; DXF de test → carte « plan
reconnu » ; PDF > 10 Mo → « EN FILE … PC moteur » ; 7b : carte de synthèse ; 7c : `select n, origine, schema_version from
projet_versions where projet_id = '<projet de test>' order by n;` → dernière ligne `import`, `2.0` ; 7d : « Déposer un plan »
sans « bientôt »). Décision 4 d'Albé : « je veux les visuels » lance le rendu sans question préalable (ORCH-2, conservé).
**NE PAS poser** : `COPILOT_MISSION_CARTE` (mission à la carte de CONFIG-1 : reste éteint jusqu'au lot MC-6 — le port
Supabase n'est pas branché, l'exécution est simulée), `COPILOT_ROUTAGE=par-tache`, `COPILOT_REGISTRE_VALIDATION=bloquante`.
Retour arrière (immédiat, sans redéploiement), dans l'ordre inverse :
```powershell
npx supabase secrets unset PROJET_CORE_ACCEPTER_V2 --project-ref $P
npx supabase secrets unset COPILOT_REPONSE_BLOCS --project-ref $P
npx supabase secrets unset COPILOT_MIMMO_BIM17 --project-ref $P
```
et Vercel : supprimer `VITE_MIMMO_LECTURE_PLANS`, puis Redeploy.

## Étape 8 — Modèle principal : `claude-sonnet-5-5` — lancé par Albé ; plus de prérequis de tarif

Depuis l'intégration 4, le débit en jetons suit le tarif de l'identifiant RÉEL du modèle (`TIER_RATES` ←
`_shared/registre/tarifs.ts`, même marge ×3). Il n'y a donc plus rien à vérifier ni à corriger avant : **la baisse du prix
client s'applique automatiquement au passage à 5.5** — environ un tiers de moins pour le palier « sonnet » (Sonnet 5.5 :
2 $ / 10 $ par million contre 3 $ / 15 $) : étape de mission 7 → 5 jetons, réservation `advanced` 8 → 6, `report` 19 → 13,
devis des missions et des veilles proactives d'autant. Les forfaits du catalogue (packs, actes, mission à la carte) ne
bougent pas. Le secret est commun au projet : `copilot-chat` ET `agent-proactif-v1` le lisent.

**8.1 Mesure AVANT** (éditeur SQL, lecture) — envoyer d'abord un message ordinaire court dans le chat (compte de test,
formule Avancée ou Pro), puis :
```sql
select created_at, model, input_tokens, output_tokens, credits_cost,
       greatest(1, ceil(((input_tokens * 3 + output_tokens * 15) / 1e6 * 0.95) * 3 / 0.10)) as debit_tarif_46,
       greatest(1, ceil(((input_tokens * 2 + output_tokens * 10) / 1e6 * 0.95) * 3 / 0.10)) as debit_tarif_55
from public.copilot_messages where role = 'assistant' order by created_at desc limit 1;
```
Attendu : `model` = `claude-sonnet-4-6` et `credits_cost` = `debit_tarif_46` (un peu plus si Mimmo a fait une recherche web : 0,29 jeton chacune avant arrondi ; prendre une question sans recherche).
**8.2 Passage à 5.5 :**
```powershell
$P = "fwvrqngbafqdaekbdfnm"
npx supabase secrets list --project-ref $P          # noter si ANTHROPIC_MODEL / COPILOT_MODEL_SONNET existent déjà
npx supabase secrets set COPILOT_MODEL_SONNET=claude-sonnet-5-5 --project-ref $P
npx supabase secrets list --project-ref $P          # vérification : COPILOT_MODEL_SONNET présent
```
**8.3 Mesure APRÈS** : envoyer le MÊME message court, relancer la requête de 8.1. Attendu : `model` = `claude-sonnet-5-5`
et `credits_cost` = `debit_tarif_55` (≈ deux tiers de `debit_tarif_46` pour un message de même taille ; 1 jeton minimum).
Dans les journaux de la fonction (`npx supabase functions logs copilot-chat --project-ref $P`) : AUCUN avertissement
« modèle sans tarif relevé ». S'il apparaît, l'identifiant est mal saisi : le débit est alors au tarif le plus haut
connu (5 / 25, le client paierait PLUS) → retour arrière immédiat.
Coût réel suivi : `select modele, count(*), sum(cout_eur) from public.usage_couts where cree_le > now() - interval '1 hour' group by 1;`
→ des lignes `claude-sonnet-5-5`.
Retour arrière : `npx supabase secrets unset COPILOT_MODEL_SONNET --project-ref $P` (immédiat ; débits et modèle reviennent à 4.6).

## Résumé des retours arrière (du plus léger au plus lourd)
1. Modèle : `secrets unset COPILOT_MODEL_SONNET` (le prix client revient avec lui). 2. Interrupteurs : `secrets unset` (7) +
Vercel. 3. Service moteur : `-Desinstaller`, exécutant `actif = false`. 4. Site / Studio : Vercel *Instant Rollback*.
5. Migration de sécurité : `…\20261202090000_integration4_securite_anon_rollback.sql`. 6. Fonctions : redéployer depuis
`C:\Users\maigr\Dev\mimmoza-front-v2-retour4` (tag `avant-mpp4`), supprimer `import-plans-v1`. 7. Migrations du plan n° 3 :
fichiers `migrations_rollback` en ordre inverse (MC-0b d'abord si appliquée). 8. Git : `git revert` jusqu'au tag
`avant-mpp4`, sur décision d'Albé seulement.
