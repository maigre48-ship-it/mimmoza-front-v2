# INTÉGRATION 17 — journal (nuit du 08 au 09/12/2026)

Site `mpp-integration-17` = `mpp-integration-16` **a56cb6fc** + `film-editeur-1` **9b3eb343** + `deals-base-2` **49c46a47**
+ `marche-evopop-1` **197790a8** (fusions `--no-ff`), puis ce journal et `PLAN-MISE-EN-PRODUCTION-17.md`.
**Studio : non concerné.** Aucune branche Studio n'entre dans la n° 17 : le Studio de la n° 17 est **a7af9e4**
(= `mpp-integration-16` du Studio), inchangé. Aucune branche `mpp-integration-17` n'a été créée côté Studio (rien à y
mettre) ; les copies Studio → site ont été vérifiées depuis a7af9e4 (0 écart, § 3).
La mise en production n° 17 passe APRÈS la n° 16 (c'est Albé qui l'exécute).

Rien poussé, déployé ni migré ; aucune écriture en base ; aucun paquet installé ; aucun golden régénéré (`MAJ_GOLDEN`
non défini) ; **aucun test existant modifié**. Travail dans des clones `--shared` de la VM (`/tmp/i17-site` en
sparse-checkout sans `public/textures`, `public/illustrations` ni images / zip / xlsx / pdf ; `/tmp/i17-studio` sur
a7af9e4 sans `docs/` (sauf `CONTRAT_FILM_VISITE.md`), `textures`, `assets`, `public`, `output`), supprimés à la fin ;
branches renvoyées par `git fetch`. Copies de travail Windows NON touchées. Branches `banque-*` NON intégrées (essai
jetable seulement, § 7). La session a été coupée une fois (arrêt du serveur) pendant la suite serveur : état vérifié à
la reprise (clone propre, aucun verrou, fusions complètes), suite reprise là où elle s'était arrêtée, rien compté deux fois.

## 1. Commits

| Dépôt | Commit | Contenu |
|---|---|---|
| site | **197790a8** | `marche-evopop-1` (étape A, sur `insee-pop-1` b33a4036) : dynamique économique de l'étude de marché — `evolution_population_5y` lue comme un total sur 5 ans (journal `MARCHE-EVOPOP-1-journal.md`) |
| site | aa152a5d | fusion `film-editeur-1` (9b3eb343 ; chaîne 51a63f78 FILM-TITRE-1 → 9b3eb343) — **sans conflit** (`copilot-chat/agent/studio-films.ts` + test `film-titre-1`, `src/lib/studio/titreFilm.ts` + test, `CarteScenarioFilm.tsx`) |
| site | c4f43c1e | fusion `deals-base-2` (49c46a47) — **sans conflit** (moteur `marchandDealsSync*`, store, `dealUnlock`, `userScopedStorage`, `AppShell`, `AdminSidebar`, `ComptePage`, `useCopilotContext`, indicateur, tests) |
| site | 0ec73a58 | fusion `marche-evopop-1` (197790a8 ; chaîne 24a12287 CORRECTIFS-AUDIT2-1 → b33a4036 INSEE-POP-1 → 197790a8) — **sans conflit** (`_shared/insee/evolutionPopulation.ts`, deux `market-study-*`, `scripts/insee/*`, SQL à décider, `MarchePage.tsx`) |
| site | (ce commit) | ce journal et `PLAN-MISE-EN-PRODUCTION-17.md` |

Toutes les branches partent de a56cb6fc (`merge-base --is-ancestor` vérifié).

## 2. Conflits et résolutions
**Aucun conflit git, aucune résolution à la main** : les trois branches touchent des fichiers disjoints.
Contrôle : les **40 fichiers** modifiés entre a56cb6fc et 0ec73a58 sont, chacun, **identiques à l'octet** (même blob) à
la version d'une des trois branches → aucune ligne perdue, ajoutée ni reformatée.
- `supabase/functions/copilot-chat/index.ts` : **non modifié** (les tests qui lisent son texte exact restent verts sans
  changement) ; seul `copilot-chat/agent/studio-films.ts` change (FILM-TITRE-1).
- Fins de ligne et BOM (contrôlés sur 0ec73a58) : `marchandSnapshot.store.ts` CRLF 857/857, `dealUnlock.ts` CRLF 158/158,
  `userScopedStorage.ts` CRLF 101/101, `ComptePage.tsx` CRLF 1079/1079, `AppShell.tsx` **BOM** + LF, `DealCenterPage.tsx`
  (`src/spaces/investisseur/pages/deal-center/`) CRLF 649/649 **non touché** ; `MarchePage.tsx` BOM + LF conservés.

## 3. Tests (VM Linux, Node 22.23.5 ; `TMPDIR=/tmp/i17-tmp` ; `MAJ_GOLDEN` non défini ; une commande coupée n'est jamais comptée)
esbuild : `ESBUILD_MODULE=/opt/cowork-node-tools/node_modules/esbuild/lib/main.js` ; `node_modules` du clone = dossier
local de liens vers celui du dépôt (exclu par `.git/info/exclude`).

| Suite | Résultat (site 0ec73a58) |
|---|---|
| Serveur : **258** fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 828 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 : contrat-sql, extension-sql, studio-sql, studio, vis04/10/14/18b/19-temoins-sql, conception-c9 n° 18 ; extractionPdf/unpdf ; agent-action-envoyer-v1 ; interior-architect-v1 ×4). 1 828 = 1 814 (n° 16) + 9 (film-titre-1) + 5 (evolutionPopulation). Note : au premier passage, `_shared/billing/catalogue-table` (1) et `grille-2026-12-b` échouaient parce que le clone partiel excluait `supabase/scripts/` (fichier `mc0_devis/devis_faisabilite.json` absent) ; dossier rajouté, relancés : **10/10** et **7/7** (comptés ci-dessus) |
| Goldens SANS régénération | registre-golden **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** ; `git status` vide après coup |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s) hors ligne** », seul rouge **FIA-A06**, « 0 régression(s), 0 amélioration(s) » |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** (aucune sortie, code 0) |
| Copie compacte `copilot-chat` | sources 243 fichiers, 5 693 574 o → **224 fichiers, 3 267 816 o** (n° 16 : 3 265 696 o ; **+2 120 o**, FILM-TITRE-1) ; `--verifier` « **0 écart** » ; `taille-fonction --max 4000000` code 0 ; marge **732 184 o** |
| `taille-fonction` des études | `market-study-investisseur-v1` **2 fichiers, 177 041 o** (n° 16 : 1 fichier, 173 238 o) ; `market-study-promoteur-v1` **2 fichiers, 110 382 o** (n° 16 : 1 fichier, 106 579 o) ; code 0 |
| Tests de lot | `agent/film-titre-1` **9/9** ; `titreFilm` **9/9** ; `marchandDealsSync` **15/15** ; `marchandDealsBranchement` **4/4** ; `marchandDealsBase` **7/7** ; `_shared/insee/evolutionPopulation` **5/5** ; `marche-evopop` **6/6** ; `scripts/insee/evolution-population.test.mjs` **11/11** ; `_shared/marche/marche2-gardes` 2/2 |
| Autres tests touchant les fichiers modifiés | `branchements-chat-1-allume` 5/5 ; `allegement-deploiement` 4/4 ; `taille-deploiement` 5/5 ; front : `vis57HabillageProjet` 9, `vis46CarteScenarioFilm` 5, `vis46ScenarioFilm` 14, `film1` 15, `codeCommuneDeal` 3, `codeInseeDeal` 4 → front **91/91** (11 fichiers) |
| tsc front ciblé (`tsconfig.app.json` restreint aux 14 fichiers `src/**` modifiés et leurs imports, types `vite/client` + `node`) | **0 erreur**, code 0. (Sans les types `node`, 2 erreurs `NodeJS` **déjà présentes** dans `MarchePage.tsx` l. 4059-4060, hors de ce lot.) |
| Copies Studio → site (`synchroniser-copies-site.mjs /tmp/i17-site --verifier`, Studio a7af9e4) | **41 fichiers suivis (20 entrées) ; vérification seule ; 0 écart(s)**, code 0 |
| Non exécutés | `npm test` complet et `tsc -b` (trop longs pour la VM), ESLint (`MarchePage.tsx` dépasse 3 min dans la VM), Deno réel, navigateur, bancs SQL, vrais fichiers Insee → **étape 0 du plan, sous Windows** |

## 4. Fonctions à redéployer (graphe des imports depuis chaque `supabase/functions/*/index.ts`)
Calcul : `node scripts/taille-fonction.mjs <f> --source --json` pour les **157** fonctions, croisé avec les 26 fichiers
non-doc / non-test modifiés entre a56cb6fc et 0ec73a58.
- **`copilot-chat`** : `agent/studio-films.ts` → **copie compacte**.
- **`market-study-investisseur-v1`** : `index.ts`, `_shared/insee/evolutionPopulation.ts` (verify_jwt = true).
- **`market-study-promoteur-v1`** : `index.ts`, `_shared/insee/evolutionPopulation.ts` (verify_jwt = true).
- **Aucune autre.** (`src/lib/studio/titreFilm.ts` n'est importé par aucune fonction.)
- Front (Vercel) : carte « Scénario du film » (titre accordé en direct), deals en base (inerte tant que
  `VITE_DEALS_EN_BASE` est absente), étude de marché promoteur (dynamique économique).

## 5. Migrations
`git diff a56cb6fc 0ec73a58 -- supabase/migrations supabase/config.toml` : **vide**. À décider dans
`supabase/migrations_a_decider/` :
- `20261208200000_audit2_mark_dossier_events_sans_anon` (+ `.verification.sql`, `.rollback.sql`) — CORRECTIFS-AUDIT2-1 :
  retire EXECUTE à `anon` sur `mark_copilot_parcel_dossier_events_read(uuid)` ; aucun appel anonyme légitime.
- `20261208180000_deals1_marchand_deals` (+ vérification, retour arrière) — DEALS-1 : table `marchand_deals` ; à appliquer
  **AVANT** d'allumer `VITE_DEALS_EN_BASE` ; le site déployé reste ÉTEINT.
- `20261208230000_insee_pop1_*` (export des codes, vérification, retour arrière) : pas des migrations ; servent à
  l'alimentation INSEE facultative (plan, étape 7), le SQL de mise à jour étant généré hors dépôt.

## 6. Points d'attention
1. **Prérequis** : la n° 16 est ENTIÈREMENT en ligne (site `main` = fusion de `mpp-integration-16` a56cb6fc, Studio `main`
   = a7af9e4, migration `defauts_anon_tables` appliquée).
2. **`VITE_DEALS_EN_BASE`** : ne doit être posée NULLE PART sur Vercel au déploiement (vérifié à l'étape 3 du plan).
3. **Évolution de la population** : la colonne `insee_socioeco_communes.evolution_population_5y` est vide en production ;
   après déploiement, l'investisseur n'affiche toujours rien tant que l'alimentation INSEE (étape 7) n'est pas faite ; le
   promoteur garde l'API en priorité. La « dynamique économique » promoteur change pour les communes entre +1 % et +5,1 %
   (ou −0,5 % et −2,48 %) sur 5 ans : voulu (MARCHE-EVOPOP-1).
4. **`evolution_revenu_5y`** a le même défaut de lecture possible (« %/an ») ; colonne vide : décision D-A3 d'Albé.
5. Test 1 de `branchements-chat-1-allume.test.ts` « À VALIDER PAR ALBÉ » : FILM-TITRE-1 recommande de **garder** la
   modification ; inchangé ici (5/5).
6. FILM-EDITEUR-1 : `titreFilm.ts` est une COPIE de `titreAccorde` (test de concordance) ; la suppression de la copie
   reste à décider.

## 7. Branches `banque-*` (non intégrées) — essai de fusion jetable
Tête la plus récente : **`banque-integration-3` b0d5fe4d** (contient `banque-integration-2` 7e0e9727 ; partie de
a61e9c5b). Essai : branche jetable sur 0ec73a58, `git merge --no-commit --no-ff origin/banque-integration-3` →
« Automatic merge went well », **0 conflit** ; **aucun fichier en commun** (49 fichiers banque, 40 de la n° 17).
Tests banque sur le résultat : banqueFiche1 7, banqueForme1 8, banqueIntegration1 5, banqueIntegration2 12,
banqueIntegration3 8, banqueLots1 7, banquePieces1 12, banquePj1 9, banqueTableur1 5, banqueTresorerie1 8, dossierBanque 8,
etudeMarcheNeuf 6, `_shared/marche/prixNeuf` 11 → **106/106**. Puis `git merge --abort`, branche jetable supprimée :
rien gardé.

## 8. Décisions prises la nuit (réversibles)
- **I1** : aucune branche Studio créée ni modifiée (Studio = a7af9e4).
- **I2** : MARCHE-EVOPOP-1 — conversion en équivalent annuel composé, seuils inchangés (voir son journal, D-A1 à D-A4).
- **I3** : migrations NON appliquées ; ordre proposé dans le plan : `audit2` d'abord, puis `marchand_deals` seulement si
  Albé décide de lancer les essais d'allumage (sans effet tant que l'interrupteur est éteint).
- **I4** : fonctions : les deux études AVANT `copilot-chat` (indépendantes ; le chat en dernier, avec essai aussitôt).
- **I5** : alimentation INSEE hors du chemin principal (étape facultative, après le déploiement des études).

## 9. Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -5 mpp-integration-17
git log --oneline -2 marche-evopop-1
git merge-base --is-ancestor mpp-integration-16 mpp-integration-17; "descend de la n° 16 : code $LASTEXITCODE (0 attendu)"
git diff --stat mpp-integration-16 mpp-integration-17
```
Puis le plan `docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-17.md`, étapes 0 à 9.

## 10. Récapitulatif pour Codex
```
INTÉGRATION 17 (Mimmoza, nuit du 08 au 09/12/2026). Passe APRÈS la mise en production 16. Rien poussé, déployé ni migré ;
aucune écriture en base ; aucun paquet ; aucun golden régénéré ; aucun test existant modifié.
SITE mimmoza-front-v2, branche mpp-integration-17 = mpp-integration-16 a56cb6fc + fusions --no-ff, toutes SANS conflit :
  aa152a5d film-editeur-1 9b3eb343 (contient film-titre-1 51a63f78 : titres des cartes de film accordés à la durée et au
    format réels, serveur copilot-chat/agent/studio-films.ts + éditeur src/lib/studio/titreFilm.ts / CarteScenarioFilm.tsx) ;
  c4f43c1e deals-base-2 49c46a47 (deals marchand en base derrière VITE_DEALS_EN_BASE, ÉTEINT ; moteur marchandDealsSync) ;
  0ec73a58 marche-evopop-1 197790a8 (contient insee-pop-1 b33a4036 et correctifs-audit2-1 24a12287 : lecture de
    evolution_population_5y par _shared/insee/evolutionPopulation.ts, préparateur scripts/insee/evolution-population.mjs,
    MarchePage getEconomicMomentumV2 en équivalent annuel) ; puis journal + plan.
  40 fichiers, chacun identique à la version de sa branche ; CRLF/BOM conservés ; copilot-chat/index.ts non modifié.
STUDIO : non concerné, reste a7af9e4 (mpp-integration-16 du Studio) ; copies Studio→site 0 écart.
TESTS (VM, Node 22.23.5) : serveur 258 fichiers 1828 OK + 16 échecs d'environnement connus ; goldens 17/11/11/4/10 sans
  régénération ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ; tsc copilot-chat 0 ; copie compacte 224 fichiers
  3 267 816 o (--verifier 0 écart) ; market-study-investisseur-v1 177 041 o, -promoteur-v1 110 382 o ; lots film-titre-1 9,
  titreFilm 9, marchandDealsSync 15 (+ branchement 4, base 7), evolutionPopulation 5, marche-evopop 6, insee 11 ;
  front 11 fichiers 91/91 ; tsc front ciblé 0.
FONCTIONS : market-study-investisseur-v1, market-study-promoteur-v1, copilot-chat (copie compacte). Aucune autre.
MIGRATIONS (éditeur SQL, à décider) : 20261208200000_audit2_mark_dossier_events_sans_anon ; 20261208180000_deals1_marchand_deals
  (avant tout allumage de VITE_DEALS_EN_BASE ; site déployé éteint). INSEE (facultatif) après déploiement des études.
BANQUE : non intégrée ; essai jetable banque-integration-3 b0d5fe4d sur mpp-integration-17 : 0 conflit, 0 fichier commun,
  tests banque 106/106 ; essai jeté.
Plan : docs/mon-petit-promoteur/PLAN-MISE-EN-PRODUCTION-17.md ; journal : INTEGRATION-17-journal.md.
```
