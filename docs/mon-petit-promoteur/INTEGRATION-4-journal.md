# Intégration 4 « Mimmoza — Mon petit promoteur » — journal de l'intégrateur n° 4

Lot INTEGRATION-4 : réunir les quatre lots de la nuit (CORRECTIFS-PROD, QUALITE-1, CONFIG-1 côté site ;
LECTURE-PLANS-3 côté Studio), corriger les bugs validés par Albé (B1 à B5), écrire la migration de sécurité (NON
appliquée), faire suivre le débit en jetons au modèle réel (décision d'Albé du 02/12, 07:19 heure de Paris), et produire
`PLAN-MISE-EN-PRODUCTION-4.md`. Périmètre gelé : intégration et corrections seulement.
Rien n'est poussé, déployé ni appliqué en base. Tous les interrupteurs restent éteints.

## 0. Fil de l'eau (UTC)

- 06:17-06:32 PC injoignable (« device not connected ») ; pendant l'attente, base `fwvrqngbafqdaekbdfnm` en LECTURE
  SEULE : `list_migrations`, `list_tables` (§ 7).
- 06:33 VM : 227 Mo libres sur `/sessions` (98 %), 2,1 Go sur `/` (`/tmp`). Travail dans le clone `/tmp/site` (objets
  partagés avec `mimmoza-front-v2\.git`) et son worktree de brouillon `/tmp/essai`.
- 06:36 Empreintes vérifiées dans le dépôt Windows : mpp-integration-3 98000b4b, correctifs-prod 5c66cd6e,
  qualite-1 7e737347, configurateur-mission ffea4ac4. `mpp-integration-4` n'existait pas.
- 06:37 Fusions `--no-ff` sur 98000b4b : correctifs-prod → ee3addee, qualite-1 → b7e90a34, configurateur-mission →
  995f0d48. **Aucun conflit** (fusion automatique de `copilot-chat/index.ts`, seul fichier commun aux trois lots).
- 06:38-06:49 Lecture des journaux (QUALITE-1 § 4 et § 6.4, CORRECTIFS-PROD, CONFIG-1) ; corrections B1-B5 ; débit
  par modèle réel (message de la coordination reçu pendant l'attente du PC) ; migration de sécurité ; tests nouveaux.
- 06:44 B4 : le test `snapshot` n° 5 ne mesurait PAS la borne de taille (voir § 2.4) ; jeu d'essai corrigé, listé § 6.
- 06:47 Migration de sécurité jouée sur une base PostgreSQL 16 JETABLE (bac à sable, rôles anon / authenticated /
  service_role simulés ; aucune base Supabase touchée) : application ×2 (idempotente), vérification, retour arrière ×2.
- 06:50-07:05 Studio : branche `mpp-integration-4` = fusion `--no-ff` de lecture-plans-3 sur 085711e par plomberie
  (`commit-tree` de l'arbre de 7fde8ad, parents 085711e et 7fde8ad) → **e31ccb8** ; worktree `mimmozia-studio-integ4`
  (`worktree add --no-checkout`, `.git` et `gitdir` en chemins Windows, index construit hors montage, mêmes 2 191 fichiers
  en `skip-worktree` que `-integ3` : docs/coordination, docs/vis, assets/archviz, assets/portes, public/assets, textures),
  `checkout-index` par lots : 3 833 fichiers, **contenu contrôlé (SHA-1) : 3 831 OK + 2 réécrits** (écrits à moitié par un
  appel coupé) → 3 833 / 3 833. `.env` copié (ignoré).
- 07:06-07:09 Studio : `paquet-import-plans.mjs --verifier` à jour ; `synchroniser-copies-site.mjs` vers le clone :
  `--verifier` 2 écarts (paquet, manifeste) → synchronisation → `--verifier` 0 écart ; commit site **1a15458d**.
- 07:09-07:22 Site : suite Deno complète, `npm test`, bancs (§ 5). La lecture de `node_modules` par le montage était très
  lente ce matin : copies LOCALES (VM, `/tmp`) de `exceljs` et de ses dépendances, de `typescript`, et de la fermeture des
  dépendances d'ESLint (aucune installation : copies des paquets déjà présents sous Windows).
- 07:22-07:26 tsc par morceaux, ESLint par lots (§ 5) ; 1 erreur ESLint de MON test (`no-explicit-any`) corrigée → **3c3444b7**.
- 07:27-07:31 Worktree site `mimmoza-front-v2-integ4` : même méthode ; 3 445 fichiers, contenu contrôlé : **3 445 / 3 445**
  (2 réécrits, 142 noms non ASCII vérifiés à part) ; `.env.local` copié (ignoré) ; `synchroniser-copies-site.mjs
  ..\mimmoza-front-v2-integ4 --verifier` : **0 écart**.
- 07:31-07:43 Studio : tests (§ 5) dans le worktree `-integ4` (empaquetage + vitest), tsc sur une copie VM.
- 07:43 Fumée dans le worktree Windows du site : 31/31. Liens `node_modules` de la VM renommés `node_modules.lien-vm`
  dans les deux worktrees (la jonction est l'étape 0 du plan).
- 07:45 Ce journal, `PLAN-MISE-EN-PRODUCTION-4.md`, commits des documents (§ 8).

## 1. Fusions

| Dépôt | Base | Fusionné | Commit | Conflits |
|---|---|---|---|---|
| Site | `mpp-integration-3` 98000b4b | `correctifs-prod` 5c66cd6e | ee3addee | aucun |
| Site | | `qualite-1` 7e737347 (a2311b17..7e737347) | b7e90a34 | aucun (`copilot-chat/index.ts` fusionné automatiquement) |
| Site | | `configurateur-mission` ffea4ac4 | 995f0d48 | aucun (`copilot-chat/index.ts` fusionné automatiquement) |
| Studio | `mpp-integration-3` 085711e | `lecture-plans-3` 5fefaf8, 7fde8ad | e31ccb8 | aucun (descendant direct) |

Fichier commun aux trois lots du site : `copilot-chat/index.ts` seulement. Contrôle de sens : tsc d'`index.ts` = **0**
erreur après fusion et corrections (QUALITE-1 : 15, toutes B1/B2) ; golden 17/17 sans régénération ; golden mission-carte 11/11.

## 2. Corrections (AVANT → APRÈS)

### 2.1 B1 et B2 — `get_dispositif_fiscal` (`supabase/functions/copilot-chat/index.ts`, `toolDispositifFiscal`)
B1 (5 retours) :
```ts
// AVANT
      return {
        ok: true,
        source: SOURCE,
// APRÈS
      return {
        status: 'ok',
        source: SOURCE,
```
B2 :
```ts
// AVANT
  if (prix === null || prix <= 0) {
  …
    tmiPct: tmiBrut !== null && [0, 11, 30, 41, 45].includes(tmiBrut) ? tmiBrut : 30,
  …
  const tmiParDefaut = tmiBrut === null;
// APRÈS
  if (prix === undefined || prix <= 0) {
  …
    tmiPct: tmiBrut !== undefined && [0, 11, 30, 41, 45].includes(tmiBrut) ? tmiBrut : 30,
  …
  const tmiParDefaut = tmiBrut === undefined;
```
Effet : la carte de l'outil n'affiche plus « Indisponible » ; sans prix, l'outil renvoie la fiche (mode explication) au
lieu de calculer sur un prix absent ; sans TMI, « 30 % retenu par défaut » est enfin signalé au modèle.
Test : `copilot-chat/agent/integration4-dispositif.test.ts` (3 tests : 5 branches → `status: 'ok'`, prix absent / texte /
0 / négatif → explication, TMI absente → signalée, TMI fournie ou en texte → non signalée). `index.ts` exporte en plus,
pour les tests seulement, `debitJetons, TIER_MODEL_ID, TIER_RATES, toolDispositifFiscal, worstCaseJetons`.

### 2.2 B3 — `src/lib/billing/adminAnalytics.ts`
```ts
// AVANT
import { getUserInvoiceSummary } from "./invoices";
…
  const mrrCents = activeSubs.reduce((sum, p) => {
    const { getPlanEntry } = require("./catalog");
    return sum + getPlanEntry(p.plan_code).monthly_price_cents;
  }, 0);
// APRÈS
import { getPlanEntry } from "./catalog";
import { getUserInvoiceSummary } from "./invoices";
…
  const mrrCents = activeSubs.reduce((sum, p) => sum + getPlanEntry(p.plan_code).monthly_price_cents, 0);
```
Aucune boucle d'import (`catalog.ts` n'importe que `billing.types` et `grille`). Test : `src/lib/billing/adminAnalytics.test.ts`
(2 tests : plus de `require()` hors commentaire, import statique, `getPlanEntry` rend un prix pour chaque formule). tsc front : 1 → 0.

### 2.3 B4 — `supabase/functions/_shared/copilot-context/snapshot.ts`, `sanitizeContext`
```ts
// AVANT
  let result = sanitized as Record<string, JsonValue>;
  while (new TextEncoder().encode(stableStringify(result)).length > CONTEXT_SNAPSHOT_LIMITS.maxSerializedBytes) {
    const keys = Object.keys(result);
    if (!keys.length) break;
    const next = { ...result };
    delete next[keys[keys.length - 1]];          // dernière clé ALPHABÉTIQUE : vertical, version_id, user, study, route…
    result = next;
  }
// APRÈS
export const CLES_CONTEXTE_PRIORITAIRES: readonly string[] = ['vertical', 'route', 'user'];
…
  while (total > max) {
    // plus GROS bloc hors clés prioritaires (les prioritaires seulement s'il ne reste qu'elles)
    const reduit = reduireValeur(result[cle], taille - (total - max));
    if (reduit === undefined || octets(reduit) >= taille) delete result[cle]; else result[cle] = reduit;
    total = octets(result);
  }
// reduireValeur : objet → garde ses sous-clés de la plus PETITE à la plus grosse tant qu'elles tiennent ;
//                 tableau → préfixe ; chaîne → tronquée ; scalaire → retiré.
```
Le hash (`stableStringify`) et `mergeContexts` sont inchangés ; sous la borne, rien ne change.
Test : `_shared/copilot-context/integration4-snapshot.test.ts` (4 tests). Vérifié : l'ANCIEN code échoue à 2 de ces 4 tests
et au test n° 5 corrigé ; le nouveau passe les 9.

### 2.4 Test `snapshot` n° 5 — pourquoi il échouait vraiment (modification listée § 6)
QUALITE-1 l'attribuait à B4. En réalité, son jeu d'essai (`'x'.repeat(16 100)`, `'y'.repeat(1 000)`) a une longueur
multiple de 4 et l'alphabet base64 : la règle « pas de base64 » (test n° 4, `'A'.repeat(1 024)` doit être retiré) le
retirait AVANT la borne de taille. Les tests 4 et 5 se contredisaient donc avec ces chaînes, et le test 5 ne mesurait pas la
borne. Jeu d'essai remplacé par `'é'` (hors alphabet base64), **assertions inchangées** : l'ancien code échoue (`text`
retiré par ordre alphabétique), le nouveau passe. La règle base64 n'est pas touchée.

### 2.5 B5 — `supabase/functions/_shared/providers/types.ts`
```ts
// AVANT : seul `export type Coverage = …` ; finess.ts importait FinessResult, FinessEhpad (inexistants)
// APRÈS (ajout, aucun autre changement)
export interface FinessEhpad { name: string; finess?: string; lat: number; lon: number; address: string; city?: string; distance_m?: number; }
export interface FinessResult { provider: "finess"; source: "api"; coverage: Coverage; reason?: string; cached?: boolean;
  fetched_at?: string; radius_m: number; count: number; nearest: FinessEhpad | null; items: FinessEhpad[]; }
```
Typer suffisait (forme exacte produite par `finessEhpadNearby`). Test : `_shared/providers/integration4-finess.test.ts`
(2 tests) ; tsc strict sur `finess.ts` : 0 (QUALITE-1 : 2).

### 2.6 Débit en jetons au tarif du modèle RÉEL (décision d'Albé, 02/12 07:19, heure de Paris)
`supabase/functions/copilot-chat/index.ts` :
```ts
// AVANT
const TIER_RATES = {
  haiku:  { in: 1, out: 5  },
  sonnet: { in: 3, out: 15 },
  opus:   { in: 5, out: 25 },
} as const;
type ModelTier = keyof typeof TIER_RATES;
const TIER_MODEL_ID: Record<ModelTier, string> = {
  haiku:  Deno.env.get('COPILOT_MODEL_HAIKU')  ?? 'claude-haiku-4-5',
  sonnet: Deno.env.get('COPILOT_MODEL_SONNET') ?? (Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-4-6'),
  opus:   Deno.env.get('COPILOT_MODEL_OPUS')   ?? 'claude-opus-4-8',
};
// APRÈS
import { modelesDesPaliers, tauxDebit } from '../_shared/registre/tarifs.ts';
type ModelTier = 'haiku' | 'sonnet' | 'opus';
const TIER_MODEL_ID: Record<ModelTier, string> = modelesDesPaliers((cle) => Deno.env.get(cle));
const TIER_RATES: Record<ModelTier, { in: number; out: number }> = {
  haiku:  tauxDebit(TIER_MODEL_ID.haiku),
  sonnet: tauxDebit(TIER_MODEL_ID.sonnet),
  opus:   tauxDebit(TIER_MODEL_ID.opus),
};
```
`apiCostEur`, `debitJetons` (même formule, même marge `MARGIN` = 3, même arrondi), `worstCaseJetons` : INCHANGÉS. Tout passe
par eux : réservation (`worstCaseJetons` + supplément documents), règlement (`debitJetons` sur l'usage réel), missions
(`deps.debitJetons` : étapes, pire cas, devis), suivi BIM-17. Le routage par tâche (éteint) change le palier, donc le modèle
ET le taux ensemble.
`supabase/functions/_shared/registre/tarifs.ts` (source unique, AJOUT en fin de fichier) : `MODELES_PAR_DEFAUT`,
`modelesDesPaliers(lireEnv)` (mêmes secrets, mêmes défauts qu'avant), `tauxDebit(modele)` = tarif entrée / sortie de
l'identifiant réel via `tarifSuivi` → **modèle inconnu = tarif le plus haut connu** (`TARIF_REPLI`, Opus 4.8 5 / 25,
avertissement unique), comme le suivi des coûts. Aucun palier n'est mis en dur à 2 / 10.
`supabase/functions/agent-proactif-v1/logique.ts` :
```ts
// AVANT
const TIER_RATES: Record<Tier, { in: number; out: number }> = {
  haiku: { in: 1, out: 5 }, sonnet: { in: 3, out: 15 }, opus: { in: 5, out: 25 },
};
export function debitJetons(tier: Tier, entree: number, sortie: number, recherches = 0): number {
  const r = TIER_RATES[tier];
// APRÈS
export const MODELES_APPELES: Readonly<Record<Tier, string>> = modelesDesPaliers(lireEnv);   // mêmes secrets COPILOT_MODEL_*
export function debitJetons(tier: Tier, entree: number, sortie: number, recherches = 0, modeles = MODELES_APPELES): number {
  const r = tauxDebit(modeles[tier]);
```
(`pireCasEtape` / `pireCasRapport` prennent le même paramètre facultatif.) Les secrets Supabase sont communs aux fonctions du
projet : le devis d'une veille proactive suit donc le modèle que `copilot-chat` appellera.

Débits obtenus (jetons, pire cas, recherches web comprises — leur coût ne change pas avec le modèle) :

| Cas | Sonnet 4.6 (production) | Sonnet 5.5 | Haiku 4.5 | Opus 4.8 | Opus 5.5 (si posé) |
|---|---|---|---|---|---|
| Étape de mission (60 k / 4 096) | **7** (inchangé) | **5** | 3 | 12 | 10 |
| Réservation `quick` / `advanced` / `report` | 5 / 8 / 19 (inchangés) | 4 / 6 / 13 | 2 / 4 / 8 | 7 / 13 / 30 | 6 / 10 / 25 |
| Message type (20 k / 1 500, sans web) | 3 | 2 | — | — | — |

Interface (ce qui change à l'écran) : RIEN tant que la production reste sur 4.6. Au passage à 5.5, baissent
automatiquement (calculés par le serveur) : le débit réel de chaque message, la réservation affichée en cas de solde
insuffisant, le devis des missions (carte de devis : `jetons_max` = étapes × pire cas), le devis des veilles proactives.
Ne changent pas : les forfaits du catalogue (mission à la carte de CONFIG-1, packs, actes `featureBilling`), et
l'estimation de lecture d'une pièce jointe calculée DANS LE NAVIGATEUR (`src/spaces/copilot/pieces-jointes/piecesJointesLogique.ts`,
« ≤ ~N jetons ») : le navigateur ne connaît pas le secret du modèle ; elle garde les tarifs par défaut et reste une BORNE
HAUTE vraie (commentaire mis à jour, aucun code changé). Limite : si un identifiant INCONNU était posé, le serveur débiterait
au tarif le plus haut (5 / 25) et cette estimation (3 / 15) serait sous-évaluée — cas d'erreur de saisie, signalé au journal.
`src/lib/billing/pricingPolicy.ts` (`MODEL_RATES`) n'est lu par aucun écran pour un montant (seul `MARGIN` est importé) :
non modifié. `evals/copilot/bim17/banc-agent.ts` a sa propre table (déjà 5.5) : non modifié.
Tests : `_shared/registre/integration4-debit.test.ts` (5 tests : résolution des modèles ; taux réels et repli ; **4.6 =
débits identiques au jeton près** sur 8 cas × 3 paliers, via `index.ts` chargé ET via `logique.ts` ; **5.5 : étape 7 → 5**,
rapport 7 → 5, ≈ − 1/3 sur les gros messages, jamais plus cher ; câblage). Le golden et les tests de facturation existants
passent sans changement (sauf le test listé § 6, dont la règle a changé).

### 2.7 Migration de sécurité (NON appliquée) — `supabase/migrations/20261202090000_integration4_securite_anon.sql`
(+ `supabase/migrations_rollback/20261202090000_integration4_securite_anon_rollback.sql`)
1. `spatial_ref_sys` : `revoke insert, update, delete, truncate, references, trigger … from anon, authenticated` (lecture
   gardée ; RLS NON activée) dans un bloc qui n'échoue jamais, puis un constat `has_table_privilege` (AVERTISSEMENT si le
   REVOKE est resté sans effet : table de `supabase_admin`, déjà tenté par `securite_p0_avis_supabase`, appliquée).
2. `is_current_user_admin()` et `st_estimatedextent` ×3 : `revoke execute … from public, anon` puis `grant execute … to
   authenticated, service_role` (retirer anon seul ne fermait rien : le droit passe par PUBLIC) ; constat par fonction.
3. Les deux politiques de `sources_donnees_reference` (rôle PUBLIC, elles appellent `is_current_user_admin`) passent
   `to authenticated` : sinon une requête anonyme sur cette table ÉCHOUERAIT (« permission denied for function ») au lieu
   de ne rien rendre. Bloc final : AVERTISSEMENT pour toute autre politique PUBLIC/anon qui appelle la fonction.
Dépendances (LECTURE SEULE, grep du site et des fonctions Edge) : site → `adminAccess.ts` et `RequirePlan.tsx`, tous deux
APRÈS vérification de session ; Edge → 6 fonctions (`admin-society-agents`, `agent-communication-campaign`,
`agent-commercial-generate`, `-health`, `-integration-status`, `-oauth-start`), toutes avec le client UTILISATEUR et APRÈS
`auth.getUser()` réussi (401 sinon) → rôle authenticated, non touché. `st_estimatedextent`, `spatial_ref_sys` : aucun appel.
Essai sur une base PostgreSQL 16 JETABLE (rôles simulés, AUCUNE base Supabase) : application ×2 (idempotente) → anon lit
`spatial_ref_sys` oui / écrit non ; anon `is_current_user_admin` non, authenticated oui ; `st_estimatedextent` anon non ;
anon sur `sources_donnees_reference` : 0 ligne, SANS erreur ; une table témoin à politique PUBLIC → avertissement émis
(et erreur pour anon, comme annoncé) ; retour arrière ×2 → droits et politiques rétablis. Limite : le superutilisateur
local ne reproduit pas le refus « propriétaire supabase_admin » — d'où les constats dans la migration et l'étape 3 bis du plan.
Test : `_shared/auth/integration4-securite-anon.test.ts` (3 tests statiques : SQL, retour arrière, appelants).

### 2.8 Décision 4 (visuels) — rien à changer
« je veux les visuels » lance le rendu sans question préalable : comportement ORCH-2 conservé (aucun fichier d'ORCH-2
touché par ce lot ; `orch2-correctifs` 7/7, `orch2-banc` vert).

## 3. Interrupteurs et modèle
Aucun interrupteur posé ni modifié. `COPILOT_MISSION_CARTE` reste ÉTEINT (jusqu'au lot MC-6). Modèle par défaut du code
inchangé (`claude-sonnet-4-6`). Le passage à Sonnet 5.5 reste l'étape 8 du plan n° 4, lancée par Albé ; la baisse du prix
client s'y applique automatiquement.

## 4. Branches et worktrees
| Dépôt | Branche | Commits de ce lot | Worktree |
|---|---|---|---|
| Site | `mpp-integration-4` | ee3addee, b7e90a34, 995f0d48 (fusions) ; a7db321e (corrections, débit, migration) ; 1a15458d (copies du Studio) ; 3c3444b7 (test B5 sans any) ; puis commit des documents | `C:\Users\maigr\Dev\mimmoza-front-v2-integ4` |
| Studio | `mpp-integration-4` | e31ccb8 (fusion lecture-plans-3) ; puis commit du renvoi | `C:\Users\maigr\Dev\mimmozia-studio-integ4` |

## 5. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; AUCUNE commande coupée n'est comptée)
`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs` ; Deno : `node --experimental-transform-types --no-warnings --import $S --test <f>`,
un processus par fichier (`$HOME/q1/lancer.sh`, budget 40 s par appel ; un fichier coupé est relancé en entier).

| Suite (site, clone `/tmp/site` = `mpp-integration-4`) | Résultat |
|---|---|
| Suite Deno complète (143 fichiers : copilot-chat, _shared, projet-core-v1, import-plans-v1, agent-proactif-v1) | **1 182 réussis / 11 échecs** = les anciens d'environnement (PGlite absent : `contrat-sql`, `extension-sql`, `studio-sql`, `studio`, `vis04/10/14/18b/19-temoins-sql`, `conception-c9` n° 18 ; `unpdf` absent : `extractionPdf`). QUALITE-1 : 1 122 / 12 → `snapshot` n° 5 réparé. `harnais` coupé une fois (budget), relancé en entier : 198/198 |
| Golden `registre-golden` SANS régénération (`MAJ_GOLDEN` jamais posé) / golden `mission-carte-golden` (interrupteur allumé dans le test) | **17/17** / **11/11** |
| Sécurité `securite-p0-bilan` / `_shared/auth/appelant` | 7/7 / 7/7 |
| Registre `registre` / `registre-integration` / `couts` / `couts-m7` | 9/9 / 4/4 / 5/5 / 1/1 |
| BIM-17 `bim17-agent` / interrupteur `bim17-interrupteur` | 12/12 / 2/2 |
| B (a) `orch-bim17-correctifs` / (b) `projet-contexte` / (c) `reponse-blocs` ; `conversation/blocs` | 7/7 / 8/8 / 7/7 ; 12/12 |
| `orch2-correctifs` / `fournisseurIA-orch2` | 7/7 / 4/4 |
| MC-0 `_shared/billing/mission` / `catalogue-table` ; `agent/mission.test` | 21/21 / 10/10 ; 48/48 |
| `integration3-facturation` ; `correctifs-prod-tarifs` (1 test adapté, § 6) ; `tarifsFonctionnalites` | 3/3 ; 4/4 ; 4/4 |
| `mission-carte` / `mission-carte-interrupteur` / `mission-carte/configurateur` / `mission-carte/execution` | 5/5 / 3/3 / 7/7 / 8/8 |
| `import-plans` / `import-plans-moteur` / `outil-analyser-plan` / `fileMoteur` / `suivi-moteur` | 3/3 / 4/4 / 6/6 / 4/4 / 2/2 |
| `agent-proactif-v1/logique` ; `projet-core` | 12/12 ; 13/13 |
| NOUVEAUX : `integration4-debit` / `integration4-dispositif` / `integration4-snapshot` / `integration4-finess` / `integration4-securite-anon` ; `snapshot` (dont n° 5) | **5/5 / 3/3 / 4/4 / 2/2 / 3/3 ; 5/5** |
| evals `notation` + `orch2-banc` + `integration3-banc` (`node --experimental-transform-types --no-warnings --test …`) ; `node --test evals/copilot/` | **12/12** ; 37/37 |
| Banc à blanc `banc-agent.ts --a-blanc` | 23 scénarios joués et notés, **2/23** (modèle factice, comme avant) |
| `npm test` : 196 fichiers (ceux de `scripts/lancer-tests.mjs`), `node --import ./scripts/crochets-tests.mjs --test`, un par un (`$HOME/q1/lancer-node.sh`) | **1 425 / 12**, les 12 dans 9 fichiers `studio3d` (`histoEchecsRemplaces`, `vis17/18b/20/21/28/30/31/33`) = esbuild Windows du `node_modules` dans la VM ; ces 9 fichiers avec l'esbuild Linux du Studio (`ESBUILD_MODULE`, `--import $HOME/q1/esbuild-vm.mjs`) : **70/70** → **1 440 / 0**. `conceptionLogique` et `chiffrageBilanChat` coupés plusieurs fois (montage lent, `exceljs`), relancés EN ENTIER avec une copie locale de `exceljs` : verts |
| tsc `copilot-chat/index.ts` (config commitée `__outils__/tsc/tsconfig.index.json`) | **0** (QUALITE-1 : 15 = B1 + B2) |
| tsc serveur strict, `noUnused*` (`/tmp/i4r/tsc/serveur.json` : tarifs, logique, snapshot, providers/types + finess, import-plans-v1/handler, fileMoteur, outil-analyser-plan, catalogue, billing/mission, agent/mission, fournisseurIA, notation, mission-carte, tarifsFonctionnalites, couts, tests nouveaux sans `index.ts`) | **rc 0** (QUALITE-1 : 0 ; `finess` : 2 → 0) |
| tsc des tests qui chargent `index.ts` (config de `index.ts` étendue : `integration4-debit`, `correctifs-prod-tarifs`, `integration4-dispositif`) | **rc 0** |
| tsc front (`tsconfig.app.json` étendu : `adminAnalytics.ts` + test, `piecesJointesLogique.ts`) | **rc 0** (QUALITE-1 : 1, `require`) |
| ESLint (config du dépôt, copie VM) sur 312 fichiers : `copilot-chat`, `_shared`, `agent-proactif-v1` | **3** = les 3 anciens de la zone exclue (`agent/mission.ts` ×2, `agent/mission.test.ts` ×1) ; 1 de mon test B5 corrigée. QUALITE-1 : 3 |
| ESLint front touché : `adminAnalytics.ts` AVANT / APRÈS ; `adminAnalytics.test.ts`, `piecesJointesLogique.ts` | 4 / **3** (`no-require-imports` disparu ; 3 `no-unused-vars` anciens, hors périmètre) ; 0, 0 |
| Fumée dans le worktree Windows `mimmoza-front-v2-integ4` (`integration4-debit`, `snapshot`, `integration4-snapshot` ; puis golden) | **14/14 ; 17/17** (un premier appel groupé coupé à 43 s : NON compté) |

| Suite (Studio, worktree `mimmozia-studio-integ4`) | Résultat |
|---|---|
| `lecturePlans3` (`emp.mjs` puis `lancer-seul.sh`, outillage de LECTURE-PLANS-3 copié dans `_to_delete\i4\verif`) | **7/7** |
| `lecturePlans2` | **14/14** |
| D7a `lecturePlan/lecturePlanD7a` | **29/29** |
| `importPlansLecteur` + `importPlansReconnaissance` | **15/15** |
| `importPlansAllerRetour` | **NON lancé** : son empaquetage dépasse 42 s (coupé deux fois, NON compté ; LECTURE-PLANS-3 : 8/8 sur le même arbre). À lancer sous Windows (plan, étape 0.6) |
| `moteurAnalysePlan` / `moteurFile` (`node services/moteur/scripts/tester-vm.mjs <test> /tmp/i4m`) | **8/8** / **10/10** |
| tsc `tsconfig.lp3.json` (importPlans, lecturePlan, tests LP-2/LP-3, Lecteur, Reconnaissance) | sur le montage : coupé (NON compté) ; sur une copie VM (`git archive`) : **rc 0** (un 1er passage : 3 erreurs « module introuvable » dues à la copie — 3 JSON de données absents de l'archive — ajoutés, relancé) |
| `paquet-import-plans.mjs --verifier` | à jour : 2 929 196 octets, 454 modules, sha256 `f1ad390a…` |
| `synchroniser-copies-site.mjs` → clone : `--verifier` 2 écarts → synchro → 0 ; → `..\mimmoza-front-v2-integ4 --verifier` | **0 écart** |

Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` et `tsc -b` sous Windows, suite complète du Studio,
`importPlansAllerRetour`, tests navigateur, migrations SQL sur Supabase (seule la production existe ; essai sur une base
PostgreSQL jetable, § 2.7).

## 6. Tests existants modifiés
1. `supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts`, 4e test — **règle changée par Albé (07:19)**.
   AVANT : « le PRIX en jetons ne dépend PAS du modèle » (texte exact de `TIER_RATES` en dur, `index.ts` n'importe pas
   `tarifs.ts`, `logique.ts` garde 1/5, 3/15, 5/25). APRÈS : `TIER_RATES` lus par `tauxDebit(TIER_MODEL_ID.*)`, import de
   `tarifs.ts` exigé, `logique.ts` lit `tauxDebit(modeles[tier])`, et les débits des modèles par défaut restent 3 / 7 / 12.
2. `supabase/functions/_shared/copilot-context/snapshot.test.ts`, test n° 5 — **jeu d'essai seulement** (`'x'`, `'y'` → `'é'`),
   assertions inchangées : les chaînes d'origine déclenchaient la règle base64 du test n° 4, le test ne pouvait pas passer
   et ne mesurait pas la borne (§ 2.4). Demandé : « le test snapshot n° 5 doit passer ».
Golden et `registre.json` : NON régénérés.

## 7. Base de production (LECTURE SEULE, 02/12 ≈ 06 h 20 UTC, `fwvrqngbafqdaekbdfnm`)
`list_migrations` : dernières appliquées : `securite_p0_*` (×4), `projet_m1_racine`, `projet_m2_rattachement`,
`projet_m3_versions`, `projet_m6_jobs`, `projet_m7_usage_couts`, `projet_d3_formules` (01/12, 12 h 40-12 h 46 UTC).
**Aucune** de : `import_plans_pieces_jointes`, `mc0_catalogue_facturation`, `moteur_t15_file`, `mc0b_solde_unique`,
`moteur_analyse_plans`, `integration4_securite_anon`. `list_tables` (public) : `billing_catalogue(_versions)`,
`agent_mission_modules`, `moteur_jobs`, `moteur_executants` ABSENTES (créées par le plan) ; prérequis présents ;
`credit_accounts` 13 lignes, `credit_transactions` 1 106. Avis critique remonté : `public.spatial_ref_sys` sans RLS
(traité par la migration § 2.7, sans activer la RLS ; l'avis restera affiché tant que la RLS n'est pas active).
Aucune requête SQL exécutée, rien écrit.

## 8. Commits, restes, verrous
Identités : celles des commits existants (`Albé` site, `maigre48-ship-it` Studio) ; lignes Co-Authored-By / Claude-Session
sur chaque commit d'intégration. Rien poussé ; `main` non touché ; aucun autre worktree modifié (le worktree
`mimmozia-studio-plans3` a seulement été LU pour copier l'outillage de test dans `-integ4\_to_delete\i4`).
Restes (suppression interdite) : liens `node_modules.lien-vm` dans les deux worktrees ; `mimmozia-studio-integ4\_to_delete\i4\`
(outillage, ignoré par git) ; fichiers `locked` des deux nouveaux worktrees (non effaçables) ; verrou déplacé :
`mimmoza-front-v2\.git\stale-integ4-maintenance-lock-1`. Le verrou `mimmozia-studio\.git\objects\maintenance.lock`
(daté du 01/12 09:03, antérieur à ce lot) n'a PAS été touché. Dans la VM : `/tmp/site` (clone, worktree de brouillon
`/tmp/essai` = `mpp-integration-4`), `/tmp/i4nm`, `/tmp/i4lnm` (copies locales de paquets), `/tmp/i4r` (journaux de tests).

## 9. Ce qu'Albé doit décider ou lancer
- Lancer `PLAN-MISE-EN-PRODUCTION-4.md` dans l'ordre (il remplace le n° 3) ; l'étape 8 (Sonnet 5.5) fait baisser le prix
  client d'un tiers automatiquement, sans autre manipulation.
- Étape 3 bis : lire le contrôle AVANT de la migration de sécurité (politiques PUBLIC/anon qui appellent
  `is_current_user_admin`) avant de l'appliquer.
- Sous Windows : `npm test`, `importPlansAllerRetour`, `npx tsc -p tsconfig.app.json --noEmit` (étape 0.6).
- Restent ouverts (hors périmètre) : estimation navigateur des pièces jointes au tarif réel
  (il faudrait que le serveur publie ses taux), `COPILOT_MISSION_CARTE` (MC-6), nettoyage des verrous et `_to_delete`.

## 10. Récapitulatif pour Codex (autonome)

```
CONTEXTE — Mimmoza (SaaS immobilier, site React/Vite + Edge Functions Supabase Deno ; Studio 3D séparé). Projet Supabase
fwvrqngbafqdaekbdfnm. Lot INTEGRATION-4 du 02/12/2026 : intégration + corrections uniquement. Rien n'est poussé, déployé,
ni appliqué en base ; tous les interrupteurs restent éteints ; modèle par défaut inchangé (claude-sonnet-4-6).

BRANCHES
- Site, branche mpp-integration-4 (worktree C:\Users\maigr\Dev\mimmoza-front-v2-integ4), base mpp-integration-3 98000b4b :
  fusions sans conflit de correctifs-prod (5c66cd6e), qualite-1 (7e737347), configurateur-mission (ffea4ac4) ;
  a7db321e corrections + débit + migration ; 1a15458d copies du Studio ; 3c3444b7 test ; puis documents.
- Studio, branche mpp-integration-4 (worktree C:\Users\maigr\Dev\mimmozia-studio-integ4), base mpp-integration-3 085711e :
  e31ccb8 = fusion de lecture-plans-3 (5fefaf8, 7fde8ad) ; puis renvoi vers ce journal.

CORRECTIONS (site)
- B1/B2 copilot-chat/index.ts toolDispositifFiscal : `ok: true` → `status: 'ok'` (5 retours) ; `prix === null` →
  `prix === undefined` ; `tmiBrut !== null` / `=== null` → `!== undefined` / `=== undefined` (num() rend undefined).
- B3 src/lib/billing/adminAnalytics.ts : `require("./catalog")` → `import { getPlanEntry } from "./catalog"`.
- B4 _shared/copilot-context/snapshot.ts sanitizeContext : la borne de 96 000 octets réduit d'abord le plus gros bloc
  (sous-clés gardées de la plus petite à la plus grosse ; tableau → préfixe ; chaîne → tronquée), garde vertical, route,
  user (CLES_CONTEXTE_PRIORITAIRES) et les petites clés. Hash et mergeContexts inchangés.
- B5 _shared/providers/types.ts : interfaces FinessEhpad et FinessResult ajoutées (forme produite par finess.ts).
- DÉBIT (décision d'Albé) : TIER_RATES d'index.ts = tauxDebit(TIER_MODEL_ID[palier]) ; agent-proactif-v1/logique.ts
  debitJetons → tauxDebit(modeles[tier]) ; source unique _shared/registre/tarifs.ts (modelesDesPaliers, tauxDebit,
  MODELES_PAR_DEFAUT). Même formule, même marge (×3), même arrondi. Sonnet 4.6 → débits identiques ; Sonnet 5.5 (2/10) →
  environ −1/3 (étape de mission 7 → 5, réservation advanced 8 → 6, report 19 → 13) ; modèle inconnu → tarif le plus
  haut connu (Opus 4.8 5/25). Estimation navigateur des pièces jointes inchangée (borne haute).
- MIGRATION NON APPLIQUÉE supabase/migrations/20261202090000_integration4_securite_anon.sql (+ migrations_rollback/…) :
  spatial_ref_sys sans écriture pour anon/authenticated (lecture gardée, RLS non activée) ; EXECUTE de
  is_current_user_admin() et st_estimatedextent ×3 retiré à PUBLIC et anon, rendu à authenticated et service_role ;
  politiques de sources_donnees_reference → authenticated ; avertissements pour les autres politiques PUBLIC/anon.

TESTS AJOUTÉS : _shared/registre/integration4-debit.test.ts (5), copilot-chat/agent/integration4-dispositif.test.ts (3),
_shared/copilot-context/integration4-snapshot.test.ts (4), _shared/providers/integration4-finess.test.ts (2),
_shared/auth/integration4-securite-anon.test.ts (3), src/lib/billing/adminAnalytics.test.ts (2).
TESTS MODIFIÉS : correctifs-prod-tarifs.test.ts n° 4 (règle changée : débit par modèle réel) ; snapshot.test.ts n° 5
(jeu d'essai 'x'/'y' → 'é' : les chaînes d'origine étaient retirées par la règle base64 ; assertions inchangées).

RÉSULTATS (VM, adaptateur Node pour Deno) : Deno 143 fichiers 1 182 / 11 (anciens : PGlite, unpdf) ; golden 17/17 sans
régénération ; mission-carte golden 11/11 ; npm test 196 fichiers 1 440 / 0 (9 fichiers avec l'esbuild Linux) ; bancs
12/12 et 37/37 ; banc à blanc 2/23 (factice) ; tsc index.ts 0 (avant 15), serveur strict 0, front 0 (avant 1) ; ESLint 3
(anciens, zone exclue). Studio : lecturePlans3 7/7, lecturePlans2 14/14, D7a 29/29, Lecteur+Reconnaissance 15/15,
moteurAnalysePlan 8/8, moteurFile 10/10, tsc rc 0 ; importPlansAllerRetour NON lancé (coupé) ; copies Studio→site 0 écart.

À FAIRE PAR ALBÉ : PLAN-MISE-EN-PRODUCTION-4.md (même dossier), étapes 0 à 8 dans l'ordre. Ne pas poser
COPILOT_MISSION_CARTE (attendre MC-6), ni COPILOT_ROUTAGE, ni COPILOT_REGISTRE_VALIDATION.
```
