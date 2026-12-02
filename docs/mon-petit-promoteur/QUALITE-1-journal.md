# QUALITE-1 « nettoyage, AUCUN changement de comportement » — journal

Date : nuit du 01 au 02/12/2026. Lot validé par Albé. Rien poussé vers GitHub, rien déployé, aucune migration, aucune écriture
en base, aucun appel au modèle, aucun paquet installé, pas de computer-use, aucun `rm`.

| Dépôt | Worktree | Branche | Base | Commits |
|---|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-qualite` | `qualite-1` | `mpp-integration-3` 98000b4b | `a2311b17`, `b03f4919`, `135de53b`, `eb98c4f9`, puis ce journal |

Zones exclues respectées (CORRECTIFS-PROD, CONFIGURATEUR) : bloc `TIER_RATES` / `TIER_MODEL_ID` / tarifs, `featureBilling`,
`_shared/billing/**`, les deux `mission.ts` (et `agent/mission.test.ts`) : NON touchés. Dans `copilot-chat/index.ts` :
modifications locales uniquement (aucun déplacement de bloc). **Fusion d'essai** (clone VM) : `qualite-1` + `correctifs-prod`
(5c66cd6e) + `configurateur-mission` (ffea4ac4) → **aucun conflit**.

## 0. Fil de l'eau (UTC)

- 22:52 Avis Supabase (lecture seule) security + performance (§ 6).
- 22:55-23:05 Lectures : INTEGRATION-3 (§ 5), ORCH-2, INTEGRATION-2 et INTEGRATION (listes des échecs anciens).
- 23:04-23:10 Mesures AVANT (tsc, ESLint) sur un clone VM à 98000b4b.
- 23:10-00:06 tsc puis ESLint (`index.ts`, reste de `copilot-chat`, `_shared`) ; 4 commits dans le clone `/tmp/site`.
- 00:10 **Incident** : la VM du poste a été réinitialisée (« workspace still downloading ») : `/tmp` effacé, y compris le clone
  et ses 4 commits (jamais ramenés dans le dépôt Windows). Récupération : les copies des fichiers modifiés gardées pour ESLint
  dans `$HOME/lint3/q1` (hors `/tmp`) ont survécu ; nouveau clone à 98000b4b, recopie des 48 fichiers, CRLF rétablies
  (4 fichiers), 2 retouches refaites (massingGeometry, config tsc) ; vérifié : tsc 15 et ESLint identiques aux mesures
  d'avant l'incident. Commits refaits (regroupés en 3) ; **après chaque commit, la branche est ramenée dans le dépôt Windows**
  (`git fetch /tmp/site qualite-1:qualite-1`, maintenance automatique coupée).
- 00:20-01:05 Suite Deno complète AVANT (clone 98000b4b) / APRÈS ; `npm test` complet AVANT / APRÈS (194 fichiers) ;
  crochets du lanceur de tests ; banc à blanc AVANT / APRÈS ; evals.
- 01:10-01:24 Worktree `mimmoza-front-v2-qualite` (index construit hors montage, `checkout-index` par lots de 350, contenu
  contrôlé : 3 413 / 3 413 empreintes identiques), `.env.local` copié, lien VM renommé `node_modules.lien-vm` ; fumée Windows.
- 01:15-01:25 Lecture seule SQL des définitions des fonctions SECURITY DEFINER signalées (§ 6.3) ; fusion d'essai ; ce journal.

## 1. Comptes avant / après

| Mesure | AVANT (98000b4b) | APRÈS (qualite-1) |
|---|---|---|
| tsc `copilot-chat/index.ts` (config de l'intégration 3) | **30** | — |
| tsc `copilot-chat/index.ts` (config commitée `__outils__/tsc/tsconfig.index.json`, + types vite/client) | 28 | **15** (= deux vrais bugs, § 4) |
| tsc serveur strict (`massingGeometry.ts`, `noUnusedLocals`) | 1 | **0** |
| tsc front `adminAnalytics.ts` (`require`) | 1 | 1 (vrai bug, § 4) |
| ESLint `copilot-chat/index.ts` | **168** (99 any, 65 escape, 4 unused) | **0** |
| ESLint reste de `copilot-chat` (148 fichiers) | 136 | **3** (`agent/mission.ts` ×2, `agent/mission.test.ts` ×1 : zone exclue) |
| ESLint `_shared` (137 fichiers) | 27 | **0** |
| **ESLint total copilot-chat + _shared** | **331** | **3** |
| Suite Deno (131 fichiers, adaptateur) | 1 118 réussis / 13 échecs | **1 122 / 12** |
| `npm test` (194 fichiers, VM, `node --test` un par un) | 1 375 / 18 (15 fichiers) | **1 421 / 11 (8 fichiers)** ; avec `ESBUILD_MODULE` : **1 432 / 0** |

Remarques : aucune désactivation GLOBALE de règle ; désactivations LOCALES toujours motivées (`-- raison`). Deux `any` ont été
NOMMÉS plutôt que supprimés (`JsonLibre` dans `index.ts`, `JsonFhir` dans `finess.ts`) : JSON sans schéma, un seul point
d'entrée chacun, une seule désactivation motivée ; les remplacer par `unknown` imposerait une réécriture des résumés d'outils.

## 2. Changements significatifs (AVANT → APRÈS)

### 2.1 tsc — `copilot-chat/index.ts`
```ts
// AVANT
type ToolStatus = 'ok' | 'confirmation_requise' | 'not_configured' | 'not_found' | 'partial' | 'error';
// APRÈS (5 outils renvoient déjà 'empty' ; l'orchestrateur le traite comme not_found)
type ToolStatus = 'ok' | 'confirmation_requise' | 'not_configured' | 'not_found' | 'partial' | 'error' | 'empty';
```
```ts
// AVANT
let minuteur: number | undefined;
.map((r) => String((r as Record<string, unknown>)[colonneLibelle] ?? '').trim())
// APRÈS
let minuteur: ReturnType<typeof setTimeout> | undefined;
.map((r: unknown) => String((r as Record<string, unknown>)[colonneLibelle] ?? '').trim())
```
`_shared/finance/chatBilan.ts` : `type: 'object',` → `type: 'object' as const,` (valeur identique ; golden 17/17).
`agent/studio.ts` : `(…) as EntreePreparation` → `(…) as unknown as EntreePreparation` (idem `ResumePreparation`, commenté) ;
`${'erreur' in opts0 ? opts0.erreur : ''}` → `${erreurDesOptions(opts0)}` avec
`const erreurDesOptions = (o: object): unknown => ('erreur' in o ? o.erreur : '');` (même valeur ; tsc croyait `opts0` réduit
à `never`, variable réassignée dans une fermeture) ; `let idDevis = crypto.randomUUID();` → `let idDevis: string = …`.
Outil commité : `supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json` + `deno-globals.d.ts`.

### 2.2 ESLint — `copilot-chat/index.ts`
```ts
// AVANT                                              // APRÈS
(ctx as any).city / .zip_code / .listing_id …         ctx.city / ctx.zip_code / ctx.listing_id … (déjà dans MimmozaContext)
const ctxAny = ctx as any;                            const ctxAny: ContexteAvecChampsPage = ctx;   // champs « à plat » des pages
const root = raw as Record<string, any>;              const root = raw as Record<string, JsonLibre>;
num((dvfData as any)?.prix_m2_median …)               num(dvfData?.prix_m2_median …)
(gpu.data as any).empty                               (gpu.data as { empty?: unknown }).empty
(payload as any).tier as ModelTier                    (payload as ChatRequest & { tier?: unknown }).tier as ModelTier
"… l\'outil …" (65 fois, prompt système)              "… l'outil …" (chaînes identiques, vérifié ligne à ligne)
const V1_MODES = …; const BASE_MODEL = …;             (retirés : jamais lus) + commentaire
const MODEL_BY_MODE = { quick: Deno.env.get('COPILOT_MODEL_QUICK') … }
```
⚠ À savoir : les secrets `COPILOT_MODEL_QUICK / _ADVANCED / _REPORT` n'ont JAMAIS eu d'effet (table non lue) ; le modèle vient de
`TIER_MODEL_ID` (`COPILOT_MODEL_HAIKU / _SONNET / _OPUS`, repli `ANTHROPIC_MODEL` pour sonnet) — non touché.

### 2.3 ESLint — reste de `copilot-chat` et `_shared` (extraits)
- `agent/vis32-matieres-exactes.test.ts` : AVANT `import { PGlite } from 'npm:@electric-sql/pglite@0.5.15';` + 44 imports
  inutilisés ; APRÈS retirés → le test passe sous l'adaptateur (0/1 → 4/4).
- Espaces insécables dans des expressions régulières (`garde-calcul.ts`, `zonage-assiette.ts`, `extension/parcours.ts`,
  `extension/reglementation.ts`) : caractère brut → `\u00a0` / `\u202f` (mêmes correspondances, vérifié sur un jeu d'essai).
- `webTools.ts` : `/[\[\]<>\n\r]/g` → `/[[\]<>\n\r]/g` (suggestion ESLint).
- `providers/hash.ts` : `sortKeysDeep(value: any): any` → `(value: unknown): unknown` (même corps).
- `decision-engine.ts` : déstructurations sans les variables jamais lues ; `predictive/ecb.ts` : `CACHE_KEY`, `CACHE_TTL_MS`
  retirés (aucun cache n'est branché).
- Omissions `{ x: _x, ...reste }` (12) : désactivation sur la ligne suivante, motivée ; clients Supabase non typés : `// eslint-disable-line … -- raison`.
- Fins de ligne CRLF conservées (`apiBase`, `apiValidation`, `decision-engine`, `finess`).

### 2.4 Lanceur `npm test`
`scripts/lancer-tests.mjs` — AVANT `spawnSync(process.execPath, ["--test", ...retenus], …)` ; APRÈS
`spawnSync(process.execPath, ["--import", crochets, "--test", ...retenus], …)` avec `scripts/crochets-tests.mjs` (+ `-impl`) :
import relatif sans extension cherché en `.ts/.tsx/index.ts/index.tsx` ; `.tsx` transformé par esbuild (JSX automatique) ;
`ESBUILD_MODULE` facultatif (VM Linux : autre paquet esbuild, `require` compris). Aucun fichier testé modifié.

## 3. Classification des échecs anciens

| Échec | Classe | Traitement |
|---|---|---|
| Deno : `vis32-matieres-exactes` (import PGlite INUTILISÉ) | environnement / adaptateur | **corrigé** (import retiré) : 4/4 |
| Deno : 9 fichiers SQL PGlite (`contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`) + `conception-c9` n° 18 | environnement : `npm:@electric-sql/pglite` absent de `node_modules` (installation interdite) | listé ; à lancer sous Deno réel ou après `npm i -D @electric-sql/pglite` (décision d'Albé) |
| Deno : `_shared/documents/extractionPdf` | environnement : `npm:unpdf` absent | listé (même remède) |
| Deno : `_shared/copilot-context/snapshot` n° 5 | **VRAI BUG** (§ 4, B4) | rapporté, non corrigé |
| Front : `vis21UneSeuleAction` test 9 | environnement VM : esbuild du `node_modules` = binaire Windows | vert dans la VM avec un esbuild Linux (`ESBUILD_MODULE`) : **10/10** |
| `npm test` : `revue`, `vis85Revue`, `vis71StyleFacade`, `filtreVente`, `metadonnees`, `xrLogique` | adaptateur : imports sans extension (forme Vite) | **corrigé** (crochets) : 8+7+7+3+9+8 |
| `npm test` : `histoEchecsRemplaces` | adaptateur : import d'un `.tsx` | **corrigé** (crochets) : 4/4 |
| `npm test` : `vis17/18b/20/21/28/30/31/33` | environnement VM (esbuild Windows) | verts avec `ESBUILD_MODULE` (8+11+10+10+6+5+10+6) ; sous Windows : à confirmer par Albé (commande § 7) |
Test périmé : **aucun** trouvé. Aucune assertion modifiée.

## 4. VRAIS BUGS trouvés (rapportés, NON corrigés)

- **B1 — `get_dispositif_fiscal` toujours affiché en échec.** `toolDispositifFiscal` (`copilot-chat/index.ts`) renvoie
  `{ ok: true, source, data }` SANS `status` (5 retours). L'orchestrateur teste `output.status === 'ok'` : la carte d'outil
  passe en « Indisponible » et le journal note `undefined: `. (tsc : 6 erreurs « 'ok' does not exist in type 'ToolResult' ».)
  Correctif suggéré : `status: 'ok'` à la place de `ok: true`.
- **B2 — même outil : `null` contre `undefined`.** `num()` rend `undefined`, jamais `null` : `if (prix === null || prix <= 0)`
  ne détecte pas un prix absent → le mode « explication » n'est jamais pris et le calcul part avec un prix `undefined` ;
  `tmiParDefaut = tmiBrut === null` vaut toujours `false` (le TMI par défaut de 30 % n'est jamais signalé). (tsc : 9 erreurs.)
  Correctif suggéré : `prix === undefined`, `tmiBrut !== undefined`, `tmiBrut === undefined`.
- **B3 — tableau de bord admin : `require` dans du code navigateur.** `src/lib/billing/adminAnalytics.ts` l. 131
  `const { getPlanEntry } = require("./catalog");` dans un module ESM servi par Vite : `ReferenceError: require is not defined`
  dès qu'il existe un abonnement actif non admin (calcul du MRR). (Dossier `billing` voisin de la zone exclue : non touché.)
- **B4 — instantané de contexte : la borne de taille retire les mauvaises clés.** `sanitizeContext`
  (`_shared/copilot-context/snapshot.ts`) trie les clés par ordre alphabétique puis, tant que le JSON dépasse 96 000 octets,
  retire la DERNIÈRE clé : un contexte trop lourd perd d'abord `vertical`, `version_id`, `user`, `study`, `route`… et garde le
  bloc volumineux. Le test n° 5 (`snapshot.test.ts`) le montre (`list` et `text` retirés, `huge` gardé).
- **B5 (type seulement, sans effet à l'exécution)** : `_shared/providers/finess.ts` importe `FinessResult` et `FinessEhpad`
  de `./types.ts`, qui ne les exporte pas (import de type : effacé à l'exécution, mais les objets ne sont plus typés).

Observations (pas des bugs) : le statut `empty` (5 outils) est traité comme un échec par l'orchestrateur, comme `not_found` ;
`_shared/predictive/ecb.ts` avait des constantes de cache sans cache.

## 5. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée)

`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>`,
un processus par fichier (`$HOME/q1/lancer.sh`, budget 75 s par appel ; un fichier coupé est relancé en entier, jamais compté).

| Suite | AVANT (clone 98000b4b) | APRÈS (qualite-1) |
|---|---|---|
| Suite Deno complète (131 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1) — comprend golden `registre-golden` (SANS régénération), sécurité `securite-p0-bilan` + `_shared/auth/appelant`, registre (`registre`, `registre-integration`, `couts`, `couts-m7`), BIM-17 `bim17-agent`, interrupteur `bim17-interrupteur`, B (a) `orch-bim17-correctifs` (b) `projet-contexte` (c) `reponse-blocs`, ORCH-2 (`orch2-correctifs`, `fournisseurIA-orch2`), MC-0 (`_shared/billing/mission.test`, `catalogue-table`), `agent/mission.test`, `integration3-*`, `import-plans*` | 1 118 / 13 | **1 122 / 12** ; une seule différence, fichier par fichier : `vis32-matieres-exactes` 0/1 → 4/0 |
| Golden seul `registre-golden.test.ts` | 17/17 | **17/17** (aucune régénération, `MAJ_GOLDEN` jamais posé) |
| evals `notation` + `orch2-banc` + `integration3-banc` (`node --experimental-transform-types --no-warnings --test …`) | — | **12/12** |
| Banc à blanc `banc-agent.ts --a-blanc` | 23 scénarios, 2/23 | 23 scénarios, 2/23 ; **synthèse identique** ; sorties identiques sauf l'horodatage `emis_le` |
| `npm test` (194 fichiers, mêmes que `scripts/lancer-tests.mjs`, `$HOME/q1/lancer-node.sh`) | 1 375 / 18 (15 fichiers) | 1 421 / 11 (8 fichiers, tous esbuild Windows) ; avec `ESBUILD_MODULE` (esbuild Linux du Studio) sur ces 8 fichiers (vis21 compris) : 66/66 |
| tsc index.ts / serveur strict / `_shared` touchés | 30 (28) / 1 / 2 (finess, B5) | 15 / 0 / 2 (identiques) |
| ESLint | 331 | 3 (zone exclue) |
| Fumée dans le worktree Windows `mimmoza-front-v2-qualite` | — | Deno golden + sécurité + vis32 **28/28** ; `node --import ./scripts/crochets-tests.mjs` revue + filtreVente **11/11** |
| Fusion d'essai avec `correctifs-prod` puis `configurateur-mission` | — | **aucun conflit** |
Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` sous Windows, `tsc -b` complet, tests navigateur, Studio.

## 6. Supabase — avis (LECTURE SEULE, projet fwvrqngbafqdaekbdfnm, 01/12 22:52 UTC) et SQL PROPOSÉ (non appliqué)

### 6.1 Sécurité
| Avis | Niveau | Nb | Explication |
|---|---|---|---|
| `rls_disabled_in_public` | ERROR | 1 | `public.spatial_ref_sys` (table de PostGIS, catalogue des systèmes de coordonnées) est exposée par l'API sans RLS : lisible ET, selon les droits, modifiable par `anon` / `authenticated`. Données publiques sans secret, mais une écriture fausserait toutes les reprojections. |
| `rls_enabled_no_policy` | INFO | 81 | RLS active sans politique = table fermée à `anon` / `authenticated` (seul `service_role` passe). Voulu pour les tables de référentiel et d'administration lues par les fonctions Edge (`dvf_*`, `plu_*`, `admin_*`, `stripe_webhook_logs`…). À ne changer que si le front doit lire une de ces tables directement. |
| `extension_in_public` | WARN | 4 | `unaccent`, `postgis`, `pg_net`, `pg_trgm` installées dans `public` : leurs fonctions sont exposées par PostgREST. Déplacer `postgis` est lourd (toutes les colonnes `geometry`) : non recommandé sans fenêtre de maintenance. |
| `anon_security_definer_function_executable` | WARN | 9 | Appelables sans connexion : `_revue_est_proprietaire`, `_revue_job_courant`, `revue_lien_courant`, `revue_lien_info` (liens de revue partagés par jeton `x-revue-jeton` : anonymes PAR CONCEPTION), `report_client_error` (rapport d'erreur du navigateur, voulu), `is_current_user_admin` (rend faux pour anon, sans danger), `st_estimatedextent` ×3 (PostGIS). |
| `authenticated_security_definer_function_executable` | WARN | 75 | Fonctions SECURITY DEFINER appelables par tout compte connecté. Contrôle en lecture seule des définitions (§ 6.3) : les fonctions d'administration et celles qui prennent un `p_user_id` appellent `_garde_admin_uniquement()` / `_garde_utilisateur_courant()` (ajouts du 22/10) ou `auth.uid()`. Sans garde : uniquement des lectures de référentiel (DVF, PLU, INSEE, SITADEL, centroïdes) et `studio_machine_etat`. Aucune élévation trouvée. |

### 6.2 Performance
| Avis | Niveau | Nb | Explication |
|---|---|---|---|
| `auth_rls_initplan` | WARN | 121 (63 tables) | Politiques qui appellent `auth.uid()` pour CHAQUE ligne ; remède : `(select auth.uid())`. |
| `multiple_permissive_policies` | WARN | 76 (14 tables) | Plusieurs politiques permissives pour un même rôle et une même action (ex. `admin_users`, `credit_accounts`, `credit_transactions`, `promoteur_studies`, `projects`, `invoices`, `quotes`…) : toutes évaluées ; à fusionner. |
| `duplicate_index` | WARN | 15 | Index identiques (ex. `insee_socioeco_communes` : 4 index sur le code commune ; `admin_users_email_idx`/`_key` ; `projects` `idx_projects_org`/`projects_organisation_id_idx`). |
| `unindexed_foreign_keys` | INFO | 52 | Clés étrangères sans index (ex. `copilot_tool_calls.message_id`, `copilot_credit_ledger.conversation_id`, `projet_versions.parent`). |
| `unused_index` | INFO | 261 | Index jamais utilisés depuis la remise à zéro des statistiques : à revoir après une période représentative, pas avant. |
| `no_primary_key` | INFO | 16 | Tables d'import / staging sans clé primaire (`dvf_2025_s1/s2`, `filosofi_*`, `bpe_*`…). |
| `auth_db_connections_absolute` | INFO | 1 | Auth limité à 10 connexions fixes ; passer en pourcentage avant toute montée de taille d'instance. |
Liens : https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public ,
…?lint=0008_rls_enabled_no_policy , …?lint=0014_extension_in_public , …?lint=0028_anon_security_definer_function_executable ,
…?lint=0029_authenticated_security_definer_function_executable , …?lint=0003_auth_rls_initplan , …?lint=0006_multiple_permissive_policies ,
…?lint=0009_duplicate_index , …?lint=0001_unindexed_foreign_keys , …?lint=0005_unused_index , …?lint=0004_no_primary_key.

### 6.3 Contrôle en lecture seule (SELECT sur `pg_proc`, aucune écriture)
Requête : fonctions `public` SECURITY DEFINER exécutables par `authenticated` dont la définition ne contient ni `auth.uid()`,
ni `_garde_`, ni `is_admin` / `is_current_user_admin` → 21 résultats, tous des lectures de référentiel ou des fonctions de lien
de revue (liste au § 6.1). `admin_adjust_copilot_credits`, `admin_attribuer_jetons`, `admin_api_definir_formule`,
`admin_copilot_users`, `admin_subscriptions_list` → `_garde_admin_uniquement()` ; `get_unread_alerts`, `save_user_weights` →
`_garde_utilisateur_courant(p_user_id)`.

### 6.4 SQL PROPOSÉ — NON APPLIQUÉ (à passer en migration, après sauvegarde, par Albé)
```sql
-- 1) spatial_ref_sys (ERROR) : la table appartient à l'extension PostGIS ; activer la RLS peut échouer (propriétaire
--    supabase_admin) et casse les mises à jour de PostGIS. Remède sûr : retirer l'écriture et garder la lecture.
revoke insert, update, delete, truncate on table public.spatial_ref_sys from anon, authenticated;
-- (l'avis restera affiché tant que la RLS n'est pas active ; si Albé veut l'éteindre et que la commande est permise :)
-- alter table public.spatial_ref_sys enable row level security;
-- create policy spatial_ref_sys_lecture on public.spatial_ref_sys for select to anon, authenticated using (true);

-- 2) Fonctions SECURITY DEFINER inutiles pour anon (les liens de revue et report_client_error restent ouverts : voulus)
revoke execute on function public.is_current_user_admin() from anon;
revoke execute on function public.st_estimatedextent(text, text) from anon;
revoke execute on function public.st_estimatedextent(text, text, text) from anon;
revoke execute on function public.st_estimatedextent(text, text, text, boolean) from anon;

-- 3) Lectures de référentiel appelées seulement par les fonctions Edge (service_role) : à fermer à authenticated
--    SEULEMENT après vérification que le front ne les appelle pas en rpc() (grep « rpc('get_dvf » dans src/).
-- revoke execute on function public.get_dvf_estimate_v3(text, numeric, integer, text, integer, text, integer) from authenticated;

-- 4) Performance : modèle de correction auth_rls_initplan (une politique ; à répéter sur les 121)
-- alter policy analyses_select_own on public.analyses using (user_id = (select auth.uid()));

-- 5) Index en double (exemples sûrs : on garde la contrainte d'unicité, on retire l'index simple identique)
drop index if exists public.admin_users_email_idx;              -- doublon de admin_users_email_key
drop index if exists public.listings_canonical_canonical_key_idx; -- doublon de listings_canonical_canonical_key_key
drop index if exists public.idx_projects_org;                    -- doublon de projects_organisation_id_idx
drop index if exists public.idx_sne_dept;                        -- doublon de idx_sne_departement
drop index if exists public.agent_missions_projet_idx;           -- doublon de agent_missions_projet_id_idx

-- 6) Clés étrangères les plus sollicitées par le chat
create index if not exists copilot_tool_calls_message_id_idx on public.copilot_tool_calls (message_id);
create index if not exists copilot_credit_ledger_conversation_id_idx on public.copilot_credit_ledger (conversation_id);
create index if not exists copilot_analyses_conversation_id_idx on public.copilot_analyses (conversation_id);
```
Non proposé : déplacement des extensions (`postgis` surtout), fusion des politiques multiples (demande une relecture
politique par politique), suppression des 261 index « inutilisés ».

## 7. Commandes PowerShell (Albé)

```powershell
# 0. Jonction node_modules du worktree (la VM ne sait pas créer de jonction ; son lien est renommé node_modules.lien-vm)
cd C:\Users\maigr\Dev\mimmoza-front-v2-qualite
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git status --short          # attendu : « ?? node_modules.lien-vm » seulement (la 1re commande relit tout l'index)
git log --oneline -6

# 1. Tests de contrôle (aucun réseau, aucun appel au modèle)
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/bim17-interrupteur.test.ts supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts supabase/functions/copilot-chat/agent/mission.test.ts supabase/functions/copilot-chat/agent/vis32-matieres-exactes.test.ts supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts
node --experimental-transform-types --no-warnings --test evals/copilot/bim17/notation.test.ts evals/copilot/bim17/orch2-banc.test.ts evals/copilot/bim17/integration3-banc.test.ts
npm test                    # attendu sous Windows : 0 fichier en échec (les 15 anciens compris) — À CONFIRMER
node node_modules/typescript/bin/tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json   # attendu : 15 erreurs (B1, B2)
npx eslint supabase/functions/copilot-chat supabase/functions/_shared                                          # attendu : 3 erreurs (mission.ts ×2, mission.test.ts ×1)
node --experimental-transform-types --no-warnings --import $S evals/copilot/bim17/banc-agent.ts --a-blanc       # 23 scénarios, 2/23

# 2. Fusion (après CORRECTIFS-PROD et CONFIGURATEUR ; essai fait dans la VM : aucun conflit)
git -C C:\Users\maigr\Dev\mimmoza-front-v2-integ3 merge --no-ff qualite-1
```

## 8. Restes (suppression interdite)
- VM : lien `node_modules.lien-vm` dans le worktree ; dossier `$HOME/q1` (scripts et résultats) et `$HOME/lint3/q1`.
- Dépôt : verrou déplacé `mimmoza-front-v2\.git\stale-qualite1-maintenance-lock-1` ; fichier `locked` du worktree
  (non effaçable, comme les autres worktrees) ; `.git` du worktree écrit en chemins `C:/…` (comme `-integ3`).
- Résultat du banc à blanc non commité (`evals/copilot/bim17/resultats/…-a-blanc.json`, dossier ignoré).

## 9. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (site React/Vite + Supabase Edge Deno, projet fwvrqngbafqdaekbdfnm). Lot QUALITE-1 (nuit du 01→02/12/2026) :
nettoyage SANS changement de comportement. Rien poussé, déployé ni appliqué en base ; aucun appel au modèle ; aucun paquet installé.
DÉPÔT — worktree C:\Users\maigr\Dev\mimmoza-front-v2-qualite, branche qualite-1 depuis mpp-integration-3 98000b4b.
Commits : a2311b17 (index.ts : tsc 30→15, ESLint 168→0 ; outil tsc commité copilot-chat/__outils__/tsc/tsconfig.index.json ;
ToolStatus + 'empty' ; ChampsPageHerites ; JsonLibre = ancien any nommé ; V1_MODES/BASE_MODEL/MODEL_BY_MODE morts retirés ; studio.ts,
chatBilan.ts, massingGeometry.ts typés), b03f4919 (reste de copilot-chat 136→3, les 3 dans mission.ts/mission.test.ts exclus ;
vis32 n'importe plus PGlite), 135de53b (_shared 27→0, CRLF conservées), eb98c4f9 (npm test : scripts/crochets-tests.mjs + -impl,
imports sans extension et .tsx, ESBUILD_MODULE facultatif pour VM), puis le journal docs/mon-petit-promoteur/QUALITE-1-journal.md.
ZONES NON TOUCHÉES : TIER_RATES/TIER_MODEL_ID/tarifs, featureBilling, _shared/billing/**, les deux mission.ts. Fusion d'essai avec
correctifs-prod (5c66cd6e) et configurateur-mission (ffea4ac4) : aucun conflit.
PREUVES : Deno 131 fichiers 1118/13 → 1122/12 (seule différence : vis32 0/1 → 4/0) ; golden 17/17 sans régénération ; evals 12/12 ;
banc à blanc 23 scénarios, synthèse identique ; npm test 194 fichiers 1375/18 → 1421/11 (8 fichiers esbuild Windows dans la VM ;
1432/0 avec ESBUILD_MODULE) ; tsc index 15 = B1+B2 ; ESLint 331 → 3.
ÉCHECS RESTANTS (environnement) : PGlite ×10 + c9 n°18, unpdf (paquets absents) ; snapshot n°5 = vrai bug B4.
VRAIS BUGS (non corrigés) : B1 toolDispositifFiscal renvoie {ok:true} sans status → carte « Indisponible » ; B2 même outil, test
=== null alors que num() rend undefined (prix absent non détecté, tmiParDefaut toujours faux) ; B3 adminAnalytics.ts require() dans
le navigateur (MRR admin) ; B4 sanitizeContext retire les clés par ordre alphabétique inverse (perd vertical/route/user avant les
gros blocs) ; B5 finess.ts importe des types inexistants (type seulement).
SUPABASE (lecture seule) : spatial_ref_sys sans RLS (ERROR) → revoke écriture proposé ; 81 tables RLS sans politique (voulu) ;
4 extensions dans public ; 9 SECURITY DEFINER pour anon (revue/report voulus ; is_current_user_admin, st_estimatedextent à fermer) ;
75 pour authenticated : définitions contrôlées, gardes présentes, aucune élévation ; perf : 121 initplan, 76 politiques multiples,
15 index doublons, 52 FK sans index. SQL proposé au journal § 6.4, NON appliqué.
À FAIRE PAR ALBÉ : jonction node_modules, npm test sous Windows, décider des correctifs B1-B4 et du SQL.
```
