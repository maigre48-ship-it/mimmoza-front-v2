# SÉCURITÉ-NETTOYAGE-1 — journal (07/12/2026)

Branche `securite-nettoyage-1` depuis `main` = `3a1bc1c5` (MEP-13). Base du travail : `docs/mon-petit-promoteur/AUDIT-PROD-1.md` (branche `audit-prod-1`, `22046760`).
Production Supabase `fwvrqngbafqdaekbdfnm` : **lecture seule** (SELECT, `list_edge_functions`, `get_edge_function`). Rien n'a été déployé, supprimé, migré ni modifié en production. `copilot-chat` n'a **pas** été modifiée (inutile : elle appelle déjà avec la clé de service).

## 0. Résumé

| # | Décision d'Albé | Fait | À faire par Albé |
|---|---|---|---|
| 1 | Supprimer les lots A + B + C (34 fonctions) | Liste revérifiée (aucun appelant) ; script `suppression-fonctions-lots-ABC.ps1` (sauvegarde vérifiée → suppression, arrêt au 1er échec, retour arrière par fonction) | Lancer le script, un lot à la fois |
| 2 | `dvf-comparables-v1`, `risk-study-v1` réservées aux comptes connectés et au serveur | Contrôle d'appelant dans le code (401 JSON), `verify_jwt` inchangé (false) ; **3 pages du site** envoyaient la clé anon : corrigées | Déployer le site **puis** les 2 fonctions |
| 3 | Taux macro (406) | `.maybeSingle()` + « non disponible » ; **cause du 500 trouvée** : URL BCE fausse (clé avec le flux + format non documenté) → corrigée | Déployer `macro-rates-refresh-v1` + le site |
| 4 | Tables des dossiers de parcelle | Prod : **aucun objet n'existe** → migration d'origine telle quelle, testée sur PostgreSQL jetable | L'appliquer dans l'éditeur SQL |
| 5 | Balayage jetons, index doublons, bucket `visites`, `maires_rne` sans anon | Relues contre la prod, testées sur PostgreSQL jetable ; 2 retouches (lock_timeout ; `revoke all` pour anon) | Les appliquer dans l'éditeur SQL (si accord) |

## 1. Lots A, B, C : revérification et script

### 1.1 Revérification (07/12, ~15 h 30 UTC)
- **Site** (`main` 3a1bc1c5) : `git grep -o -E "(<34 noms>)" HEAD -- . ':!supabase/_archive/' ':!docs/' ':!*.md' ':!*.bak*'`, puis filtrage des références depuis le propre dossier de la fonction et des correspondances partielles. Seules références restantes :
  - `supabase/config.toml` (sections `[functions.x]`, sans effet en production) ;
  - `api-gateway/gateway.ts` → importe le **module** `_shared/apiKeyAuth.ts` (pas la fonction `apiKeyAuth`) ;
  - `_shared/auth/appelant.test.ts` lit le **fichier** `auth-bridge/index.ts` du dépôt (le dossier reste) ;
  - `PluUploaderPanel.tsx` (`plu-upload`, `plu-ingest-from-storage`) n'est importé que par `pages.bak-encoding/` (code mort ; la page vivante `FoncierPluPage.tsx` a son propre `PluUploaderPanel` local qui n'appelle pas ces fonctions) ;
  - `banque-operation-enrich-v1` (`_drafts/`, lot B lui-même), `smartscore-report-v1` → `smartscore-enriched-v2` (les deux supprimés), `plu-ingest-from-storage` → `plu-ingest-rulesets` (les deux supprimés) ;
  - « promoteur-v1 » : uniquement des sous-chaînes de `market-study-promoteur-v1` (vérifié avec bornes de mot : 0 appel).
  - Aucun nom construit dynamiquement (`functions/v1/${…}`, `smartscore-${…}`…) : 0 résultat.
- **Studio** : `git -C $HOME/mnt/Dev/mimmozia-studio grep -o -E "(<34 noms>)" main -- . ':!*.md'` → **0**.
- Dépôts voisins (`mimmoza-plu-parser`, `mimmoza-bpe-api`) : 0.
- **Tâches planifiées** (`cron.job`, 8 tâches) : aucune ne vise ces fonctions.
- **Chat** : `copilot_tool_calls.tool_output->>'source'` ne cite **aucune** des 34 fonctions (toute l'histoire de la table). Les secrets `COPILOT_FN_PARCEL` / `COPILOT_FN_PLU` (valeurs illisibles) ne pointent donc vers aucune d'elles en pratique.
- `list_edge_functions` : les 34 sont ACTIVE ; `verify_jwt = false` pour `auth-bridge`, `smartscore-report-v1`, `smartscore-enriched-v2` seulement (identique à `config.toml`).

→ **Aucune fonction douteuse : aucune ne passe dans le lot D.** Les listes A (4), B (26), C (4) sont celles de l'audit.

### 1.2 Script `docs/mon-petit-promoteur/suppression-fonctions-lots-ABC.ps1`
- Sauvegarde de **chaque** fonction dans son propre dossier `C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<date>\<fonction>\` (le `_shared` téléchargé peut différer d'une fonction à l'autre : un dossier par fonction évite qu'il soit écrasé), `npx supabase functions download <nom> --project-ref fwvrqngbafqdaekbdfnm --use-api` (sans Docker).
- Vérification : `supabase\functions\<nom>` existe et contient au moins un `.ts/.tsx/.js` ; `SAUVEGARDE.txt` (verify_jwt d'origine, SHA-256 de chaque fichier).
- Toutes les sauvegardes du lot d'abord, puis confirmation (taper `SUPPRIMER`), puis `npx supabase functions delete <nom> --project-ref fwvrqngbafqdaekbdfnm --yes` (sortie non redirigée). `$LASTEXITCODE` contrôlé après chaque commande : **arrêt au premier échec**.
- Retour arrière d'une fonction : `-Restaurer <nom> -Depuis Sauvegarde -Date <AAAA-MM-JJ>` (crée au besoin un `supabase\config.toml` minimal dans le dossier de sauvegarde) ou `-Depuis Depot` (code de `main`, qui peut différer du code déployé par `Mimmoza_backend` le 07/08). `--no-verify-jwt` ajouté automatiquement pour les 3 fonctions qui l'avaient.
- ⚠ Non exécuté ici (pas de PowerShell dans la VM, et aucune action en production) : **syntaxe non vérifiée par un interpréteur**. Faire d'abord `-SauvegardeSeulement` sur le lot A.
- `--use-api` (download) et `--yes` sont documentés pour la CLI 3.x ; `--project-ref` y est encore accepté (remplacé par `--remote` en 4.x). Si `download` échoue à cause d'un drapeau, le script s'arrête avant toute suppression.
- 10 fonctions du lot B/C avaient un `deno.json` (import map) côté `Mimmoza_backend` : si une restauration « Sauvegarde » échoue sur les imports, utiliser `-Depuis Depot`.

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A -SauvegardeSeulement
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot A
# 24 h plus tard (aucun 404 sur ces noms dans les journaux) :
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot B
# 24 h plus tard :
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Lot C
# Retour arrière d'une fonction :
powershell -ExecutionPolicy Bypass -File .\docs\mon-petit-promoteur\suppression-fonctions-lots-ABC.ps1 -Restaurer smartscore-v2 -Depuis Sauvegarde -Date 2026-12-08
```

## 2. `dvf-comparables-v1` et `risk-study-v1` : contrôle d'appelant

### 2.1 Appelants recensés et façon de s'authentifier
| Appelant | Fonction | Authentification | Après le contrôle |
|---|---|---|---|
| `copilot-chat` `callInternalFunction` | les deux | `Bearer` = 1ʳᵉ clé de `SUPABASE_SECRET_KEYS` (sinon legacy) | accepté (service) |
| `etude-parcelle-v1` `callSource` | les deux (via `COPILOT_FN_DVF` / `COPILOT_FN_RISKS`) | `serviceKey()` = même ordre | accepté |
| `smartscore-enriched-v3` `callEdgeFunction` | `risk-study-v1` | `SERVICE_ROLE_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` | accepté (ces deux variables sont dans `clesService`) |
| `copilot-health-cases-v1` (diagnostic) | `dvf-comparables-v1` | `SUPABASE_SERVICE_ROLE_KEY`, sinon clé anon | accepté (clé de service présente) |
| `dossier-terrain-v1`, `banque-operation-enrich-v1` | les deux | — | lot B (supprimées) |
| Site `useValuationEngine.ts` (`/analyse-rapide`, page publique **mais** analyse lancée seulement si `aUneSession()`) | `risk-study-v1` | `supabase.functions.invoke` → JWT de session | accepté |
| Site `knowledgeGraph.providers.ts` (`KnowledgeGraphPage`, non routée) | les deux | `functions.invoke` → JWT de session | accepté |
| Site `useQuickAnalysisData.ts` | `risk-study-v1` | `functions.invoke` | code mort (non importé) |
| **Site `InvestisseurRisquesPanel.tsx`, `DealCenterPage.tsx`, `RisquesPage.tsx`** (espaces connectés, `PrivateRoute`) | `risk-study-v1` | **`Authorization: Bearer <clé anon>`** | **aurait été refusé → corrigé (JWT de session)** |
| Studio, crons, autres dépôts | — | aucun appel (la mention Studio de l'audit est un commentaire dans `copie-site/…/blocs.ts`) | — |

`verify_jwt` reste **false** : la passerelle refuserait les clés `sb_secret_…` de `copilot-chat` (non‑JWT) si on le passait à true ; le contrôle est donc dans le code (même principe que SÉCURITÉ P0).

### 2.2 Code — AVANT → APRÈS

`supabase/functions/_shared/auth/exigerAppelant.ts` (NOUVEAU) : enveloppe de `identifierAppelant` / `reponseNonAutorise` (`appelant.ts`, inchangé). OPTIONS passe sans contrôle ; sinon refus **401** `{"success":false,"error":"UNAUTHORIZED"}` avec les en-têtes CORS de la fonction, **avant** toute lecture du corps.

`supabase/functions/dvf-comparables-v1/index.ts`
```ts
// AVANT
import { corsHeaders, getDvfComparables } from "./handler.ts";
…
serve(async (req: Request): Promise<Response> => {
  …
});
// APRÈS
import { corsHeaders, getDvfComparables } from "./handler.ts";
// SÉCURITÉ-NETTOYAGE-1 : verify_jwt = false en production → l'appelant est vérifié ici …
import { exigerAppelant } from "../_shared/auth/exigerAppelant.ts";
…
serve(exigerAppelant(["service", "utilisateur"], corsHeaders, async (req: Request): Promise<Response> => {
  …   // corps du gestionnaire inchangé
}));
```

`supabase/functions/risk-study-v1/index.ts` : même changement (import après `serve` ; `serve(async (req…) => {` → `serve(exigerAppelant(["service", "utilisateur"], corsHeaders, async (req…) => {` ; `});` final → `}));`).

`src/lib/supabase/entetesFonction.ts` (NOUVEAU) : `entetesAppelFonction(cleAnon)` → `{ "Content-Type": "application/json", Authorization: "Bearer <JWT de session>", apikey: cleAnon }` ; sans session : clé anon (ancien comportement → 401 affiché par la page).

`src/spaces/investisseur/pages/analyse/InvestisseurRisquesPanel.tsx`
```ts
// AVANT
const apiResponse = await fetch(`${SUPABASE_URL}/functions/v1/risk-study-v1`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY }, body: JSON.stringify(payload) });
// APRÈS
// SÉCURITÉ-NETTOYAGE-1 : JWT de la session (la clé anon seule est refusée par risk-study-v1).
const apiResponse = await fetch(`${SUPABASE_URL}/functions/v1/risk-study-v1`, { method: "POST", headers: await entetesAppelFonction(SUPABASE_ANON_KEY), body: JSON.stringify(payload) });
```
`DealCenterPage.tsx` et `RisquesPage.tsx` : même remplacement de l'objet `headers` (+ `import { entetesAppelFonction } from "@/lib/supabase/entetesFonction";`). Fins de ligne CRLF d'origine conservées.

## 3. Taux macro (406 + 500 quotidien)

### 3.1 Diagnostic de `macro-rates-refresh-v1` (code lu dans `main` et dans la version déployée v83 via `get_edge_function` : même URL)
URL appelée : `https://data-api.ecb.europa.eu/service/data/EST/EST.B.EU000A2X2A25.WT?lastNObservations=15&format=sdmx-json` (et `…/data/YC/YC.B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y?…`).
Documentation de l'API de la BCE (data.ecb.europa.eu/help/api/data, …/data-examples, …/content-negotiation) :
1. structure `…/service/data/<flowRef>/<key>` ; exemple officiel `data/EXR/M.USD.EUR.SP00.A` pour la série « EXR.M.USD.EUR.SP00.A » → la clé **ne répète pas** le flux. La série €STR a 3 dimensions (B, EU000A2X2A25, WT) : `EST.B.EU000A2X2A25.WT` en donne 4 ;
2. valeurs documentées de `format` : `csvdata`, `jsondata`, `structurespecificdata`, `genericdata` — **`sdmx-json` n'en fait pas partie**.
Cohérence avec la production : le corps de la 500 fait 354 octets, soit `{"ok": false, "error": "ECB fetch failed <code>: <300 premiers caractères de la réponse BCE>"}` mis en forme — c'est la branche « réponse non OK de la BCE ». Aucune autre cause trouvée côté base : `macro_rates` a bien l'index unique `(rate_date, series_key)` exigé par l'`upsert`, `as_of` a une valeur par défaut.
**Limite** : l'hôte de la BCE n'est joignable ni depuis la VM ni depuis le conteneur (proxy 403) et WebFetch n'a pas pu lire l'API : la réponse exacte de la BCE n'a pas été vue. Pour la lire sans clé : le lendemain d'un échec, entre 06:10 et ~12:10 UTC (rétention de 6 h de `pg_net`), dans l'éditeur SQL :
`select status_code, created, left(content, 600) from net._http_response where status_code <> 200 order by created desc limit 5;`
Seconde cause possible, non vérifiable ici : si la clé legacy `SUPABASE_SERVICE_ROLE_KEY` était refusée par l'API de données, l'`upsert` échouerait ensuite (le message serait alors visible grâce aux nouveaux `console.error`).

### 3.2 Correction — AVANT → APRÈS
`supabase/functions/macro-rates-refresh-v1/logique.ts` (NOUVEAU, pur) : `SERIES` (clés **sans** flux : `B.EU000A2X2A25.WT`, `B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y`), `urlBce()` (`format=jsondata`, retire un préfixe de flux résiduel), `parseSdmxJson()` (repris tel quel : `jsondata` est du SDMX-JSON).
`supabase/functions/macro-rates-refresh-v1/index.ts`
```ts
// AVANT
const url =
  `https://data-api.ecb.europa.eu/service/data/${encodeURIComponent(flowRef)}/${encodeURIComponent(series)}` +
  `?lastNObservations=${lastN}&format=sdmx-json`;
…
payload = await fetchSdmxLastN(spec.flowRef, spec.sdmxSeries, lastN);
…
} catch (e) {
  lastErr = e;
}
…
} catch (e) {
  return json({ ok: false, error: String(e?.message ?? e) }, 500);
// APRÈS
const url = urlBce(flowRef, series, lastN);
…
payload = await fetchSdmxLastN(spec.flowRef, spec.cle, lastN);
…
} catch (e) {
  lastErr = e;
  console.error(`[macro-rates] ${spec.seriesKey} essai ${attempt}/2 :`, String((e as Error)?.message ?? e).slice(0, 400));
}
…
} catch (e) {
  console.error("[macro-rates] échec :", String((e as Error)?.message ?? e).slice(0, 400));
  return json({ ok: false, error: String((e as Error)?.message ?? e) }, 500);
```
Contrôle d'appelant (`cron`, `service`) inchangé.

`src/spaces/investisseur/services/macroRates.service.ts`
```ts
// AVANT
    .eq("series_key", seriesKey)
    .single();
…
    rateDate: new Date().toISOString().slice(0, 10),
    source: "fallback",
// APRÈS
    .eq("series_key", seriesKey)
    .maybeSingle();          // 0 ligne n'est plus une erreur (fin du 406 PGRST116)
…
    rateDate: "",            // plus de date du jour inventée
    source: SOURCE_TAUX_REPLI,
```
`src/spaces/investisseur/services/macroRatesAffichage.ts` (NOUVEAU, pur) + `RentabilitePanel.tsx` :
```tsx
// AVANT
{formatPct(riskFreeRate.valuePct)} <span>{riskFreeRate.source === "fallback" ? "(fallback)" : ""}</span>
<p>{riskFreeRate.rateDate}</p>
// APRÈS
const taux = affichageTauxSansRisque(riskFreeRate, formatPct);
<p>{taux.principal}</p>            // « 1,93 % » ou « non disponible »
{taux.detail && <p>{taux.detail}</p>}  // date du taux, ou « hypothèse de calcul : 3,15 % »
```
Les calculs utilisent toujours la même valeur (taux mesuré, ou 3,15 % / 2,85 % de repli) : aucun résultat chiffré ne change.

## 4. Tables des dossiers de parcelle
Lecture seule en production : **0 table, 0 politique, 0 fonction** de la migration ; rien dans l'historique ; pré-requis présents (`copilot_conversations.id` et `copilot_messages.id` uuid clés primaires, `auth.users`, `gen_random_uuid`). → **migration d'origine telle quelle** (aucune ligne changée, seul un en-tête de commentaires ajouté) : `supabase/migrations_a_decider/20261207160000_securite1_copilot_parcel_dossiers.sql` + `.verification.sql` + `.rollback.sql`.
Les colonnes lues par `dossierRepository.ts`, `alertes-accueil-v1` (jointure `copilot_parcel_dossiers!inner`) et `parcel-dossier-watch-v1` (upsert `onConflict: dossier_id,event_hash`) existent toutes dans la migration.
Notes : les `create policy` ne sont pas idempotents — **ne l'appliquer qu'une fois** (un rejeu échoue sans rien changer). Avec les privilèges par défaut du schéma `public`, `anon` aura EXECUTE sur `mark_copilot_parcel_dossier_events_read` (sans effet : bornée à `auth.uid()`) ; si l'on veut éviter l'avertissement du conseiller : `revoke execute on function public.mark_copilot_parcel_dossier_events_read(uuid) from anon;` (facultatif, non inclus).

## 5. Les 4 migrations de l'audit (`supabase/migrations_a_decider/`)
| Migration | Relecture contre la production (SELECT) | Changement |
|---|---|---|
| `20261207150000_audit1_balayage_reservations_copilot` | Colonnes et statuts (`CHECK`) de `copilot_reservations`, `agent_missions`, `studio_jobs`, `moteur_jobs`, `rendu_commandes` conformes ; `copilot_refund_credits(uuid, uuid, text)` idempotente (ne touche que `reserved`) ; seules tables portant `reservation_id` : celles-ci (+ `copilot_credit_ledger`, journal) ; réserveurs : `copilot-chat`, `relire-plan-v1`, `agent_mission_reserver`, `rendu_commande_reserver` (règlement dans l'appel ou rattachés à une table couverte) | aucun |
| `20261207150100_audit1_index_doublons` | Les 17 index ont une définition **strictement identique** à l'index gardé ; 0 contrainte (y compris FK) ni dépendance sur eux | `set lock_timeout = '5s'` ajouté |
| `20261207150200_audit1_bucket_visites_limite` | Plus gros objet 8,8 Mo (204 jpeg, 19 png ≤ 7 ko, 19 json), 0 au-delà de 20 Mo ; types MIME limités | aucun |
| `20261207150300_audit1_maires_rne_sans_anon` | Seul lecteur site : `rechercheContacts.service.ts` (`/promoteur/recherche-contacts`, connecté) ; `copilot-chat` et `import-maires-rne-v1` en clé de service ; 0 vue, 0 fonction SQL, Studio : 0. **anon avait aussi INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER** | `revoke all … from anon` (au lieu de `revoke select`) ; retour arrière rend exactement les 7 privilèges |
Contrôles avant/après : `supabase/migrations_a_decider/VERIFICATIONS-audit1.sql` (SELECT uniquement).

### Banc PostgreSQL jetable
`supabase/migrations_a_decider/essai/socle.sql` + `essai.sh` (PostgreSQL 16.15, rôles `anon`/`authenticated`/`service_role`, `auth.uid()`, `cron`, `storage` simulés ; privilèges par défaut de la production ; pas de PostGIS : index GiST sur `box`). Résultat : **40 contrôles OK, 0 échec** :
- balayage : rejeu → 1 seule tâche cron ; EXECUTE anon/authenticated refusé, service_role accordé ; 8 réservations → rembourse exactement les 3 orphelines (libre, studio terminé, mission annulée), garde mission en cours / rendu soumis / moteur en attente / < 2 h / réglée ; solde et journal corrects ; 2ᵉ passage = 0 ; délai plancher 30 min ; retour arrière (et son rejeu) ;
- index : 17 → 0, contraintes intactes, 10 index gardés présents, `ON CONFLICT` toujours servi, rejeu, retour arrière (17 recréés) ;
- bucket : limite posée, autre bucket inchangé, retour arrière ;
- `maires_rne` : anon lisait et pouvait TRUNCATE → après : refusé, `authenticated` lit, politique `authenticated` seule, rejeu, retour arrière (7 privilèges, politique d'origine) ;
- dossiers de parcelle : vérification AVANT 0|0|0, APRÈS 2|5|1|t|t|f|t|t ; insertion par le propriétaire, refus sur la conversation d'autrui, invisibilité pour un autre compte, jointure d'`alertes-accueil-v1`, marquage de lecture borné au propriétaire, rejeu refusé (attendu), retour arrière, ré-application.

## 6. Tests (exécutés)
VM Linux, Node 22.23, adaptateur `supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; front avec `scripts/crochets-tests.mjs` et `ESBUILD_MODULE` (esbuild Linux hors dépôt).
- **Nouveaux** (et échec vérifié sur l'ancien code) :
  - `supabase/functions/_shared/auth/securite-nettoyage-1.test.ts` : **7/7** (anonyme/clé anon/sans jeton → 401 JSON + CORS, corps non lu ; utilisateur accepté ; service sb_secret et legacy acceptés sans appel GoTrue ; cron seul refusé ; OPTIONS libre ; câblage des 2 fonctions ; appelants serveur inchangés ; `verify_jwt` false). Ancien code (+ nouveau module) : **1 échec** (câblage) ; sans le module : échec à l'import.
  - `supabase/functions/macro-rates-refresh-v1/logique.test.ts` : **4/4** (URL exacte, séries, lecture SDMX-JSON, `index.ts`). Ancien `index.ts` : **1 échec**. ⚠ La réponse SDMX-JSON du test est **construite** selon le format documenté, pas enregistrée (BCE injoignable).
  - `src/lib/securite/securiteNettoyage1.test.ts` : **6/6**. Ancien code (+ nouveaux modules) : **3 échecs** (pages en clé anon, `.single()`, affichage).
- **Suites serveur complètes** : 237 fichiers `supabase/functions/**/*.test.ts` un par un → **221 verts, 16 échecs d'environnement connus** (unpdf : `extractionPdf` ; `agent-action-envoyer-v1/logique` ; PGlite : `conception-c9` (1 test), `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql` ; `interior-architect-v1` ×4).
- **Goldens sans régénération** : `registre-golden` 17/17, `urbanisme-golden` 11/11, `mission-carte-golden` 11/11 ; aucun fichier `__golden__` touché.
- `copilot-chat/agent/securite-p0-bilan` **7/7** ; `_shared/auth/appelant.test.ts` 7/7 ; `risk-study-v1` (4 fichiers) et `dvf-comparables-v1/handler.test.ts` verts.
- **Front complet** : 236 fichiers (les mêmes que `npm test`), **0 échec** (4 fichiers lents lancés seuls : `conceptionLogique` 12/12, `chiffrageBilanChat` 3/3, `rapportExport` 10/10, `responseExport` 9/9).
- **tsc ciblé** : front (8 fichiers modifiés/nouveaux, `tsconfig.app.json`, types node + vite/client) **0 erreur** ; serveur (`exigerAppelant`, test, `logique.ts`, test, les 3 `index.ts`, avec la config `copilot-chat/__outils__/tsc` + déclaration de `serve`) **0 erreur** (une erreur antérieure `e?.message` sur `{}` dans `macro-rates-refresh-v1` corrigée par `(e as Error)`).
- Non fait : `deno check` / `deno test` (Deno absent), syntaxe PowerShell (pas d'interpréteur), appel réel à la BCE.

## 7. Fonctions à redéployer
`risk-study-v1`, `dvf-comparables-v1`, `macro-rates-refresh-v1` (toutes trois `--no-verify-jwt`). Pas `copilot-chat`. Aucun secret.

## 8. Ordre de mise en production
1. **Site (Vercel)** en premier : les 3 pages passent le JWT de session (compatible avec l'ancienne fonction). Si les fonctions passaient avant le site, ces pages recevraient 401.
2. Fonctions (PowerShell, depuis le dépôt, sortie non redirigée) :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy risk-study-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
npx supabase functions deploy dvf-comparables-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
npx supabase functions deploy macro-rates-refresh-v1 --project-ref fwvrqngbafqdaekbdfnm --no-verify-jwt --yes
```
   Contrôle 401 anonyme (clé anon lue dans `.env.local`, jamais affichée) :
```powershell
$anon = (Get-Content .env.local -Raw | Select-String 'VITE_SUPABASE_ANON_KEY=(.+)').Matches[0].Groups[1].Value.Trim()
foreach ($f in 'risk-study-v1','dvf-comparables-v1') { try { Invoke-WebRequest -Method Post -Uri "https://fwvrqngbafqdaekbdfnm.supabase.co/functions/v1/$f" -Headers @{ Authorization = "Bearer $anon"; apikey = $anon } -Body '{}' -ContentType 'application/json' | Out-Null; "$f : 2xx (ANORMAL)" } catch { "$f : $($_.Exception.Response.StatusCode.value__) (attendu 401)" } }
Remove-Variable anon
```
   Puis, connecté : ouvrir une page Risques (marchand / promoteur) et poser au chat une question DVF + risques.
3. Taux BCE : le lendemain après 06:10 UTC, `select series_key, count(*), max(rate_date) from public.macro_rates group by 1;` (attendu : 2 lignes) ; sinon lire `net._http_response` (§ 3.1) et les journaux de la fonction (`[macro-rates] …`).
4. Éditeur SQL (une par une, avec `VERIFICATIONS-audit1.sql` / `.verification.sql` avant et après) : `20261207160000_securite1_copilot_parcel_dossiers.sql`, puis si accord `…150000_balayage…`, `…150100_index…`, `…150200_bucket…`, `…150300_maires_rne…`. **Jamais `db push`.**
5. Suppression des fonctions : lot A → 24 h → lot B → 24 h → lot C (§ 1.2).

## 9. Retours arrière
- Site : redéployer le commit précédent sur Vercel.
- Fonctions : redéployer la version d'avant depuis un dossier sur `main` = `3a1bc1c5` (avant fusion de cette branche), avec les 3 commandes `deploy` du § 8 (`--no-verify-jwt`). Le contrôle d'appelant disparaît alors (retour à la faille d'origine).
- Migrations : fichiers `.rollback.sql` correspondants (le retour arrière des dossiers de parcelle supprime les dossiers créés entre-temps).
- Fonctions supprimées : `-Restaurer <nom> -Depuis Sauvegarde|Depot` (§ 1.2).

## 10. Récapitulatif pour Codex
```
SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — branche securite-nettoyage-1 (depuis main 3a1bc1c5). Rien n'a été fait en production.
1) Suppression des Edge Functions lots A (4) + B (26) + C (4) de AUDIT-PROD-1 : listes revérifiées (site main, Studio main,
   cron.job, copilot_tool_calls, dépôts voisins) : aucun appelant, aucune ne passe en lot D. Script
   docs/mon-petit-promoteur/suppression-fonctions-lots-ABC.ps1 : -Lot A|B|C [-SauvegardeSeulement] ; sauvegarde par fonction
   (functions download --use-api) dans C:\Users\maigr\Dev\_mimmoza-agents\sauvegarde-fonctions\<date>\<fonction>\ + SAUVEGARDE.txt,
   confirmation SUPPRIMER, functions delete --yes, arrêt au 1er échec ; -Restaurer <nom> -Depuis Sauvegarde|Depot
   (--no-verify-jwt auto pour auth-bridge, smartscore-report-v1, smartscore-enriched-v2). Syntaxe PowerShell non vérifiée par un interpréteur.
2) dvf-comparables-v1 et risk-study-v1 : serve(exigerAppelant(["service","utilisateur"], corsHeaders, …)) — nouveau
   supabase/functions/_shared/auth/exigerAppelant.ts (sur identifierAppelant/reponseNonAutorise) ; 401 JSON {success:false,error:"UNAUTHORIZED"} ;
   verify_jwt reste false. Appelants serveur (copilot-chat, etude-parcelle-v1, smartscore-enriched-v3, copilot-health-cases-v1) déjà en clé de
   service. Site : InvestisseurRisquesPanel.tsx, DealCenterPage.tsx, RisquesPage.tsx envoyaient la clé anon → src/lib/supabase/entetesFonction.ts
   (JWT de session). DÉPLOYER LE SITE AVANT LES FONCTIONS.
3) Taux BCE : cause du 500 de macro-rates-refresh-v1 = URL BCE fausse (clé « EST.B.… » au lieu de « B.… », format=sdmx-json non documenté)
   → logique.ts (urlBce, format=jsondata, SERIES sans flux), console.error ajoutés. Réponse BCE réelle non vue (hôte injoignable).
   Site : macroRates.service .maybeSingle() (fin du 406), taux de repli affiché « non disponible » + « hypothèse de calcul » (macroRatesAffichage.ts).
4) supabase/migrations_a_decider/ : 20261207160000_securite1_copilot_parcel_dossiers (migration du 26/09 à l'identique, rien n'existait en prod)
   + 4 migrations audit1 relues (index : lock_timeout ; maires_rne : revoke ALL from anon) ; .rollback.sql, VERIFICATIONS ; banc essai/ (PostgreSQL 16 jetable) 40/40.
Tests : nouveaux 7 + 4 (serveur) + 6 (front), échouent sur l'ancien code ; serveur 221 verts + 16 échecs d'environnement connus ;
goldens 17/11/11 sans régénération ; securite-p0-bilan 7/7 ; front 236 fichiers 0 échec ; tsc ciblé front et serveur 0.
Redéployer : risk-study-v1, dvf-comparables-v1, macro-rates-refresh-v1 (--no-verify-jwt). Ordre : site → 3 fonctions → SQL (éditeur) → lots A, B, C à 24 h d'intervalle.
```
