# INTÉGRATION 18 — journal (09/12/2026)

Site `mpp-integration-18` = `mpp-integration-17` **ab40fb50** + `banque-declenchement-1` **feb26095** + `deals-base-3`
**e5b91abf** + `macro-rates-2` **ca1afa92** (fusions `--no-ff`), puis ce journal et `PLAN-MISE-EN-PRODUCTION-18.md`.
**Studio : non concerné** — il reste sur **a7af9e4** (= `mpp-integration-16` du Studio) ; aucune branche Studio créée ;
copies Studio → site vérifiées depuis a7af9e4 (0 écart, § 3).
La mise en production n° 18 passe **APRÈS la n° 17** (c'est Albé qui l'exécute).

Rien poussé, déployé ni migré ; aucune écriture en base ; aucun paquet installé ; aucun golden régénéré (`MAJ_GOLDEN`
non défini) ; **aucun test existant modifié**. Travail dans des clones `--shared` de la VM (`/tmp/i18-site` en
sparse-checkout sans `public/textures` ni images / zip / xlsx / pdf, sauf `public/illustrations/couverture/*.jpg` lu par
`couverture.test.ts` ; `/tmp/i18-studio` sur a7af9e4 sans `docs/` (sauf `docs/coordination/CONTRAT_FILM_VISITE.md`),
`textures`, `assets`, `public`, `output`), supprimés à la fin ; branche renvoyée par `git fetch`. Copies de travail
Windows NON touchées. Branches `banque-*` (autre conversation, « Intégration 5 du dossier REPRISE ») NON intégrées : essai
jetable seulement (§ 7).

## 1. Commits

| Dépôt | Commit | Contenu |
|---|---|---|
| site | 523ca524 | fusion `banque-declenchement-1` (feb26095 ; chaîne b48de68e phase 1 → 8ae0a53b phase 2 → ceda21d7 journal → 662aabf5 migration à décider → 61f52194 phase 3 → feb26095 journal) — **sans conflit** |
| site | c1019dbe | fusion `deals-base-3` (e5b91abf) — **sans conflit** |
| site | 51404953 | fusion `macro-rates-2` (ca1afa92) — **sans conflit** |
| site | (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-18.md` |

Les trois branches partent exactement de ab40fb50 (`merge-base` = ab40fb50 pour chacune).

## 2. Conflits et résolutions
**Aucun conflit git, aucune résolution à la main** : les trois branches touchent des fichiers disjoints.
Contrôle : les **45 fichiers** modifiés entre ab40fb50 et 51404953 sont, chacun, **identiques à l'octet** (même blob) à
la version de leur branche → aucune ligne perdue, ajoutée ni reformatée ; fins de ligne et BOM d'origine conservés.
- `supabase/functions/copilot-chat/index.ts` : modifié par `banque-declenchement-1` seulement (aiguillage du document
  de mission, `repriseDuTour` asynchrone avec `lireAttenteMission`) ; repris tel quel. Les tests qui lisent son texte
  exact restent verts **sans changement** (`mission-carte-interrupteur` 3/3, `banque-declenchement-1` 14/14 dont le
  câblage, goldens).
- Fichiers CRLF / BOM signalés : `marchandSnapshot.store.ts`, `dealUnlock.ts`, `userScopedStorage.ts`, `ComptePage.tsx`,
  `DealCenterPage.tsx`, `AppShell.tsx` — **non touchés** par la n° 18 (blobs identiques à ab40fb50). Les 4 fichiers
  existants modifiés par `deals-base-3` sont en LF sans BOM et le restent.

## 3. Tests (VM Linux, Node 22.23.5 ; `TMPDIR=/tmp/i18-tmp` ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)
esbuild : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ; `node_modules` du clone = dossier
local de liens vers celui du dépôt (exclu par `.git/info/exclude`).

| Suite | Résultat (site 51404953) |
|---|---|
| Serveur : **263** fichiers `supabase/functions/**/*.test.ts`, un processus par fichier (25 s) | **1 883 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; extractionPdf/unpdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). `allegement-deploiement` 4/4 et `taille-deploiement` 5/5 relancés seuls (85 s, comptés). 1 883 = 1 828 (n° 17) + 37 (banque-declenchement-1 : 14 + 13 + 10) + 4 (delete-account-v1/marchandDeals) + 14 (macro-rates-2) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** ; `git status` vide après coup |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s) hors ligne** », seul rouge **FIA-A06**, « 0 régression(s), 0 amélioration(s) » |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (aucune sortie, code 0) |
| Copie compacte `copilot-chat` | sources 245 fichiers, 5 759 533 o → **226 fichiers, 3 302 762 o** (n° 17 : 224 fichiers, 3 267 816 o ; **+34 946 o**) ; `--verifier` « **0 écart** » ; `taille-fonction --max 4000000` code 0 ; **marge 697 238 o** |
| `taille-fonction` des autres fonctions | `delete-account-v1` **2 fichiers, 8 549 o** (n° 17 : 1 fichier, 4 947 o) ; `macro-rates-refresh-v1` **3 fichiers, 25 508 o** (n° 17 : 3 fichiers, 13 640 o) ; code 0 |
| Tests de lot (serveur) | `banque-declenchement-1` **14/14**, `-phase2` **13/13**, `-phase3` **10/10** ; `mission-carte-reel` 8/8 ; `mission-carte-interrupteur` 3/3 ; `_shared/mission-carte/execution` 8/8, `port-supabase` 10/10 ; `delete-account-v1/marchandDeals` **4/4** (`node --test`) ; `macro-rates-refresh-v1/logique` **4/4** + `macro-rates-2` **14/14** |
| Tests de lot (front) | `marchandDealsBase3` **7/7**, `marchandDealsBase3Branchement` **2/2**, `marchandDealsSync` 15/15, `marchandDealsBranchement` 4/4, `marchandDealsBase` 7/7 (35) ; `agentLogique` 18/18 ; 21 fichiers `src/spaces/copilot/document`, `rendu/**` et ceux qui importent le contrat / `BlocActions` / `GrilleLivrables` / `PanneauMissions` (dont `conclusionSansAnnonce` 5, `livrablesMission` 2, `reponseMission` 3, `documentModele` 12, `chatQualite1` 6, `chatFiabilite2` 4, `couverture`, `dossierBanque`, `brochure`, `configurateur`, `rendu`…) **138/138** → front **191/191** (27 fichiers) |
| tsc front ciblé (`tsconfig.app.json` restreint aux 11 fichiers `src/**` modifiés et leurs imports, types `vite/client` + `node`) | **0 erreur**, code 0 |
| Copies Studio → site (`synchroniser-copies-site.mjs /tmp/i18-site --verifier`, Studio a7af9e4) | **41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s)**, code 0 |
| Non exécutés | `npm test` complet et `tsc -b` (trop longs pour la VM), ESLint, Deno réel, navigateur, SQL réel → **étape 0 du plan, sous Windows** |

Note : `couverture.test.ts` échoue (3 tests) si `public/illustrations/couverture/*.jpg` est absent du dossier (clone
partiel) ; dossier rajouté au clone, 138/138. Sous Windows (dépôt complet) rien à faire.

## 4. Fonctions à redéployer (graphe des imports depuis chaque `supabase/functions/*/index.ts`)
Calcul : `node scripts/taille-fonction.mjs <f> --source --json` pour les **157** fonctions, croisé avec les 26 fichiers
non-doc / non-test / non-SQL modifiés entre ab40fb50 et 51404953.
- **`copilot-chat`** : `index.ts`, `agent/document-mission.ts`, `agent/mission-carte*.ts`, `agent/reponse-blocs.ts`,
  `_shared/mission-carte/{execution,port-supabase,recapitulatif}.ts`, `_shared/conversation/blocs.ts` → **copie compacte**.
- **`delete-account-v1`** : `index.ts`, `marchandDeals.ts` (`verify_jwt = true`).
- **`macro-rates-refresh-v1`** : `index.ts`, `logique.ts` (`verify_jwt = false` dans `config.toml` → `--no-verify-jwt`).
- **`plu-reglement-v1`** atteint aussi `_shared/conversation/blocs.ts` (via `_shared/urbanisme/bloc.ts`, qui n'en lit que
  `lienPublicAdmis` et des types). Le seul changement de `blocs.ts` est l'ajout de l'action `repondre_mission` à
  `NomAction` / `NOMS_ACTION` / `LIBELLES_ACTION`, que `plu-reglement-v1` n'utilise pas → **comportement identique, NON
  redéployée** (décision I3, réversible : la redéployer ne changerait rien).
- **Aucune autre.**
- Front (Vercel) : carte d'attente avec champ de saisie (`BlocActions.tsx`, `ReponseMission.tsx`, `reponseMission.ts`,
  `rendu.css`, contrat `blocs.ts`), Conclusion du document (`documentModele.ts`), livrables de mission
  (`GrilleLivrables.tsx`, `livrablesMission.ts`, `agentLogique.ts`, `PanneauMissions.tsx`), deals (inerte tant que
  `VITE_DEALS_EN_BASE` est absente). **Le site doit être en ligne AVANT (ou en même temps que) `copilot-chat`** : un
  ancien site refuse au validateur (`bloc_invalide`) le bloc `action` `repondre_mission` de la carte d'attente.

## 5. Migrations
`git diff ab40fb50 51404953 -- supabase/migrations supabase/config.toml` : **vide**. À décider dans
`supabase/migrations_a_decider/` :
- `20261209120000_bd1_mission_module_attendre` (+ `.verification.sql`, `.rollback.sql`) — FACULTATIVE : fonction
  `mission_module_attendre(uuid, text)` (service_role seulement) ; un module passe `attente_utilisateur` sans débit ni
  remboursement. Le code marche AVANT (appel en erreur détecté, modules laissés `en_attente`, comportement de la
  phase 2) et APRÈS. À appliquer APRÈS le déploiement de `copilot-chat`, par l'éditeur SQL.
- Rappel n° 17 : `20261208180000_deals1_marchand_deals` doit être appliquée avant tout essai D5 (allumage local / Preview).
- Scripts `supabase/scripts/bd1_*` : base PostgreSQL jetable seulement, jamais sur Supabase.

## 6. Points d'attention
1. **Prérequis** : la n° 17 est ENTIÈREMENT en ligne (site `main` = fusion de `mpp-integration-17` ab40fb50, trois
   fonctions de la n° 17 déployées, migration audit2 appliquée).
2. **Ordre** : site AVANT `copilot-chat` (carte d'attente) ; migration bd1 APRÈS `copilot-chat`.
3. **`VITE_DEALS_EN_BASE`** reste absente en Production ; l'essai D5 se fait en local ou en Preview, après la migration
   `marchand_deals` (n° 17, étape 6).
4. **`delete-account-v1`** : sans risque avant la migration `marchand_deals` (table absente → étape sautée, testé).
5. **macro-rates** : après déploiement, relance manuelle par `net.http_post` (secret lu dans Vault `cron_edge_secret`),
   reprise `{"startPeriod":"2026-11-01","series":["YC_10Y_AAA_EA"]}`.
6. Limites BD1 (journal § 18) : nombre de bâtiments non lu ; coût de démolition non compté ; surélévation chiffrée sur
   la seule surface créée ; la reprise vise la mission en attente la plus récente de l'utilisateur.
7. Transparence BD1 : un test écrit par le lot lui-même en phase 2 (`banque-declenchement-1-phase2.test.ts` n° 6) a été
   adapté en phase 3 par ce lot ; aucun test antérieur au lot n'a été modifié ; rien modifié ici.

## 7. Branches `banque-*` (non intégrées) — essais de fusion jetables
Sur une branche jetable partant de 51404953 :
1. `git merge --no-commit --no-ff origin/banque-integration-4` (**9ab32e24**, partie de a61e9c5b) → « Automatic merge
   went well », **0 conflit**, **aucun fichier en commun** avec la n° 18 (61 fichiers banque, 45 de la n° 18).
2. Puis, sur ce résultat, `origin/banque-chat-prep-1` (**ea78fe80**, partie de ab40fb50 ; ne contient pas
   banque-integration-4) → « Automatic merge went well », **0 conflit** ; fusion automatique de
   `supabase/functions/copilot-chat/index.ts` (seul recoupement avec la n° 18 : import `sansAffichage`, deux appels
   `sansAffichage(...)`, une phrase ajoutée à la consigne 4sexvicies) et de `rendu/export/dossierBanque.ts` (recoupement
   entre les deux branches banque, pas avec la n° 18).
Tests sur le résultat (integ-4 + chat-prep) : banqueFiche1 7, banqueForme1 8, banqueIntegration1 5, banqueIntegration2 12,
banqueIntegration3 8, banqueLots1 7, banqueMarcheRaccord1 8, banqueMoteurFront1 10, banquePieces1 12, banquePj1 9,
banqueTableur1 5, banqueTresorerie1 8, dossierBanque 8, etudeMarcheNeuf 6, `_shared/marche/ecln` 8, `prixNeuf` 11,
`agent/sortie-ecran` 5 → **137/137** ; non-régression : banque-declenchement-1 14 + 13 + 10, mission-carte-reel 8,
mission-carte-interrupteur 3, goldens 17/11/11/4/10 ; tsc copilot-chat **0** ; banc « 67 cas — 63 vert(s), 1 rouge(s) »
(FIA-A06), 0 régression. (`banqueIntegration3` met ~95 s dans la VM : relancé seul, 8/8.) Puis branche jetable
supprimée : rien gardé.

## 8. Décisions prises (réversibles)
- **I1** : aucune branche Studio créée ni modifiée (Studio = a7af9e4).
- **I2** : fusions dans l'ordre banque-declenchement-1, deals-base-3, macro-rates-2 (indifférent : fichiers disjoints).
- **I3** : `plu-reglement-v1` non redéployée (changement de `blocs.ts` sans effet sur elle).
- **I4** : ordre de mise en production : site (Vercel) → `delete-account-v1` et `macro-rates-refresh-v1`
  (indépendantes du chat) → relance manuelle des taux → `copilot-chat` (jamais avant le site) → migration bd1 facultative.

## 9. Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 mpp-integration-18
git merge-base --is-ancestor mpp-integration-17 mpp-integration-18; "descend de la n° 17 : code $LASTEXITCODE (0 attendu)"
git diff --stat mpp-integration-17 mpp-integration-18
```
Puis le plan `docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-18.md`, étapes 0 à 9.

## 10. Récapitulatif pour Codex
```
INTÉGRATION 18 (Mimmoza, 09/12/2026). Passe APRÈS la mise en production 17. Rien poussé, déployé ni migré ; aucune
écriture en base ; aucun paquet ; aucun golden régénéré ; aucun test existant modifié.
SITE mimmoza-front-v2, branche mpp-integration-18 = mpp-integration-17 ab40fb50 + fusions --no-ff, toutes SANS conflit :
  523ca524 banque-declenchement-1 feb26095 (dossier banque / brochure → mission à la carte M17 / M18 ; Conclusion sans
    annonce ; prix du neuf élargi puis demandé ; terrain bâti → M13 et M17 en attente ; action repondre_mission +
    ReponseMission.tsx ; migration À DÉCIDER 20261209120000_bd1_mission_module_attendre) ;
  c1019dbe deals-base-3 e5b91abf (import D5 de la clé nue, delete-account-v1/marchandDeals.ts, lireParPages ;
    VITE_DEALS_EN_BASE éteint) ;
  51404953 macro-rates-2 ca1afa92 (macro-rates-refresh-v1 : essais à 2 s / 8 s / 30 s, 207 si partiel, startPeriod) ;
  puis journal + plan. 45 fichiers, chacun identique à sa branche ; CRLF/BOM conservés (fichiers signalés non touchés).
STUDIO : non concerné, reste a7af9e4 ; copies Studio→site 0 écart.
TESTS (VM, Node 22.23.5) : serveur 263 fichiers 1883 OK + 16 échecs d'environnement connus ; goldens 17/11/11/4/10 sans
  régénération ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ; tsc copilot-chat 0 ; copie compacte 226 fichiers
  3 302 762 o (marge 697 238 o, --verifier 0 écart) ; delete-account-v1 8 549 o ; macro-rates-refresh-v1 25 508 o ;
  lots bd1 14/13/10, marchandDeals (delete-account) 4, macro-rates 4+14, deals front 35 ; front 27 fichiers 191/191 ;
  tsc front ciblé 0.
FONCTIONS : delete-account-v1, macro-rates-refresh-v1 (--no-verify-jwt), copilot-chat (copie compacte, APRÈS le site).
  plu-reglement-v1 atteint blocs.ts mais n'est pas concernée (ajout d'action inutilisé). Aucune autre.
MIGRATION (facultative, éditeur SQL, après copilot-chat) : 20261209120000_bd1_mission_module_attendre.
BANQUE : non intégrée ; essai jetable banque-integration-4 9ab32e24 puis banque-chat-prep-1 ea78fe80 sur la n° 18 :
  0 conflit (index.ts fusionné automatiquement), tests banque 137/137, bd1 + goldens + banc verts, tsc 0 ; essai jeté.
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-18.md ; journal : INTEGRATION-18-journal.md.
```
