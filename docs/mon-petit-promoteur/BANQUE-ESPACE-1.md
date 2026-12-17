# BANQUE-ESPACE-1 — retour de l'espace Banque (/banque) dans le build (17-18/12/2026)

Branche `banque-espace-1`, partie de `mep-54` (fa1ab1fc). Rien n'a été poussé, déployé ni migré. Base de prod : lecture seule.
Aucune fonction serveur modifiée, aucune migration. `supabase/functions/copilot-chat` non touché.

## 1. État des lieux (constaté)

- `src/App.tsx` : `/banque/*` → `BientotDisponiblePage` sans condition ; `ESPACES_VISIBLES.banque` lu par aucune route.
- `_drafts/banque` : 108 fichiers sortis du build le 18/06 (commit bd89e26c, premier commit de l'historique : aucune
  ancienne route `/banque` à restaurer depuis git — elles ont été réécrites d'après `BanqueLayout.tsx` et les pages).
- Cause réelle de la « migration de types inachevée » : **`shared/types/banque.types.ts` était VIDE (0 octet)** alors que
  le store (`store/banqueSnapshot.store.ts`) en importait 11 types, et sous un mauvais chemin (`../types/banque.types`).
  Deux modèles concurrents coexistaient : le store réel (un seul dossier actif + modules à plat, localStorage
  `mimmoza.banque.snapshot.v1`) et `store/banqueSnapshot.types.ts` (`dossiersById`, jamais persisté).
- Compilation du dossier entier remis dans `src/` : **231 erreurs** ; du seul parcours de base (5 pages et leurs
  dépendances, 34 fichiers) : **70 erreurs**, dont 41 dans AnalysePage (champs `dvf`, `commune`, `osmServices`, `finess`,
  `urbanism`, `risks.geo` objet absents de `OperationSummary`).
- Le store « Pipeline » ne gardait **qu'un dossier** : créer un deuxième dossier fusionnait ses données avec le premier
  (comité, décision, modules risques/garanties… du précédent restaient attachés au nouveau).

### Base de prod (lecture seule, 17/12)

| Objet | État |
|---|---|
| table `banque_dossiers` | existe, RLS active, 4 politiques `authenticated` `user_id = auth.uid()` (select/insert/update/delete) ; **2 lignes, 2 sans propriétaire** (invisibles pour tous via RLS) |
| vue `v_insee_socioeco_communes_latest` | existe, `security_invoker=on`, lisible par `authenticated` (pas `anon`) — lue par CommitteeSectionMarket |
| `banque-operation-enrich-v1` | déployée v116, verify_jwt true ; appelle `banque-committee-report-v1` (**supprimée** : étape 4 en avertissement) |
| `risks-refresh-v1`, `banque-smartscore-v1`, `banque-market-v1` | déployées, verify_jwt true |
| `banque-risques-v1` | déployée v127, verify_jwt true (sécurisée MEP 48) |
| `banque-committee-narrative-v1`, `banque-dossier-generate-v1` | **absentes** (ni en prod ni dans le dépôt) |
| journaux 24 h (function_edge_logs) | aucun appel `banque-*` ni `risks-refresh` |

**Faille constatée (non corrigée ici, fonctions serveur)** : `banque-operation-enrich-v1` écrit dans `banque_dossiers` avec
la clé de service par `POST … Prefer: resolution=merge-duplicates` sur l'`id` fourni, en posant `user_id = appelant` :
tout utilisateur connecté qui connaît (ou devine) l'id d'un dossier peut le réécrire **et se l'approprier**.
`risks-refresh-v1`, `banque-smartscore-v1`, `banque-market-v1` font des `update` par id avec la clé de service **sans
aucun contrôle du propriétaire** (0 occurrence de getUser / user_id). Seule `banque-risques-v1` est sûre (MEP 48).

## 2. Inventaire de _drafts/banque (108 fichiers)

| Groupe | Fichiers | Verdict |
|---|---|---|
| **Parcours de base** : BanqueLayout, Pipeline, DossierPage (fiche opération), AnalysePage (analyse crédit + risques + score), ComitePage (note de comité + PDF), sections analyse/garanties/documents, composants comité, adapters, scoring universel, store, types | 34 | **ramenés** (ce lot) |
| Anciennes versions des mêmes écrans : Dossier, Analyse (lit `banque_dossiers` + `risks-refresh-v1`), BanqueAnalyse, Decision, BanqueDecision, Comite (10 l.), Documents, DocumentsPage, Garanties, GarantiesPage (1 l.), Dashboard, BanqueDashboard, BanqueHomePage, BanqueRedirectToDossier, Origination | 15 | **abandonner** (doublons des 5 pages ramenées ; Analyse.tsx appelle une fonction non sécurisée) |
| Suivi / alertes : Monitoring, Alertes, alerts/* (5), shared/selectors, shared/services/banqueAlerts, shared/index, shared/hooks | ~12 | **plus tard** (lot 3) — modèle « modules » partiellement couvert par les types écrits ici |
| SmartScore bancaire : SmartScore, SmartScoreDebug, shared/smartscoreBank.*, financialSnapshot.*, FinancialSnapshotEditor, SmartScorePanel, hooks/useSmartScore | ~10 | **abandonner** : doublon du scoring universel déjà ramené ; SmartScore lit le store promoteur |
| Workflow comité multi-rôles : services/committee-engine, dossier-committee-service, useCommitteeWorkflow, DossierCommitteeContext, roles/*, types/committee-workflow, __tests__/committee-engine.test.ts | ~9 | **plus tard** si des banques veulent un circuit de validation (analyste → comité) |
| Due diligence : useDueDiligence, dueDiligence.*, store/dueDiligenceSnapshot | 5 | plus tard |
| Appels serveur absents : services/banqueCommitteeNarrative.service (fonction absente), shared/services/banqueDossier.service (banque-dossier-generate-v1 absente) | 2 | **abandonner** (ou réécrire sur une fonction sécurisée) |
| Divers : nav.ts (+2 .bak), BanqueLayout .bak, INTEGRATION_GUIDE.md (vide), README, DvfSection, generateReportPdf, utils, AddDossierModal/DossierCard/ScoreBars, required-documents | ~19 | à trier ; les .bak et le guide vide sont supprimables |

Il reste **74 fichiers** dans `_drafts/banque`, inchangés.

### Doublons avec le Dossier banque du chat (M17)

Le chat produit le **dossier de financement** (PDF/Word/Excel/zip : bilan du moteur unique, trésorerie, garanties,
fiche comité une page). L'espace Banque produit l'**analyse côté financeur** (score crédit, risques, note de comité,
PDF de comité). Doublon partiel : la « note de comité » de ComitePage et la fiche comité du chat. Ce ne sont pas les
mêmes lecteurs (emprunteur qui présente / banquier qui décide) : on garde les deux, et on les relie (§ 3, passerelle).

## 3. Recommandation

1. **Ramener le parcours de base** (fait) : Dossiers → Fiche opération → Analyse → Comité, 100 % navigateur.
2. **Relier au chat** (fait, éteint avec l'espace) : bouton « Ouvrir dans l'espace Banque » sous les documents du projet ;
   le dossier reprend les montants du bilan du moteur (coût total, CA HT, marge, fonds propres, crédit max du moteur),
   sous les noms déjà lus par l'analyse : une seule source de chiffres. Même conversation → même dossier.
3. **Avant d'ouvrir l'enrichissement serveur** (Géorisques/DVF/marché) : corriger les 4 fonctions qui écrivent dans
   `banque_dossiers` avec la clé de service (lot serveur dédié, § 6).
4. Abandonner les 15 doublons d'écrans, le SmartScore bancaire et les 2 services sans fonction ; garder le suivi
   (alertes) et le workflow comité pour un lot ultérieur, à la demande.
5. Ouverture : d'abord à Albé seul (Preview Vercel avec `VITE_ESPACE_BANQUE=actif`), puis décider si l'espace est
   réservé à une formule « Financeur » (RequirePlan) ou ouvert à tout compte connecté.

## 4. Lot fait (2 commits)

1. `… déplacé de _drafts/banque vers src/spaces/banque` : 34 fichiers **déplacés sans modification** (git les voit comme
   des renommages ; ce commit seul ne compile pas, le suivant le corrige).
2. `BANQUE-ESPACE-1 : …` : types, interrupteur, routes, classeur, passerelle, tests.

### Interrupteurs

| Nom | Où | Défaut | Effet |
|---|---|---|---|
| `VITE_ESPACE_BANQUE` | variable Vercel (build) | absente = **éteint** | seule la valeur `actif` ouvre `/banque` et montre le bouton du chat ; sinon `/banque/*` = « Bientôt disponible » (route d'avant, inchangée) |
| `ENRICHISSEMENT_SERVEUR_BANQUE` | `src/spaces/banque/interrupteurs.ts` (constante) | **false** | aucun appel à `banque-operation-enrich-v1` ; bouton « Lancer l'analyse » grisé + bandeau d'explication |

### AVANT / APRÈS (blocs modifiés)

**src/App.tsx — route éteinte (inchangée dans son effet)**
```tsx
// AVANT
{/* ⚠️ Banque hors-build : toute ancienne route /banque/* → accueil */}
<Route path="/banque/*"    element={<BientotDisponiblePage titre="L'espace Banque" />} />
// APRÈS
{/* Banque éteinte (VITE_ESPACE_BANQUE ≠ actif) : « Bientôt disponible », comme avant BANQUE-ESPACE-1 */}
{!ESPACES_VISIBLES.banque && (
  <Route path="/banque/*"    element={<BientotDisponiblePage titre="L'espace Banque" />} />
)}
```
**src/App.tsx — routes allumées (nouveau, dans le bloc PrivateRoute des espaces métier)**
```tsx
{ESPACES_VISIBLES.banque && (
<Route path="/banque" element={<BanqueLayout />}>
  <Route index element={<Navigate to="/banque/dossiers" replace />} />
  <Route path="dossiers"       element={<BanquePipeline />} />
  <Route path="dossier/:id"    element={<BanqueDossierPage />} />
  <Route path="analyse/:id"    element={<BanqueAnalysePage />} />
  <Route path="comite/:id"     element={<BanqueComitePage />} />
  <Route path="*"              element={<Navigate to="/banque/dossiers" replace />} />
</Route>
)}
```
(+ 5 `differer(() => import(...))` à la place du commentaire « Espace BANQUE mis hors-build ».)

**src/lib/espacesEnPreparation.ts**
```ts
// AVANT
  banque: false,
// APRÈS
import { ESPACE_BANQUE_ACTIF } from "../spaces/banque/interrupteurs";
  banque: ESPACE_BANQUE_ACTIF,
```

**src/spaces/copilot/components/DocumentsProjet.tsx** (ajout seul, après « Compléter la brochure »)
```tsx
// AVANT
<button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
// APRÈS
<button type="button" onClick={() => setFormulaire((v) => !v)} aria-expanded={formulaire}>Compléter la brochure</button>
{ESPACE_BANQUE_ACTIF && <OuvrirDansEspaceBanque donnees={donnees} cleProjet={messages.find((m) => m.id)?.id ?? 'conversation'} />}
```

**services/banqueEnrichOperation.service.ts — coupure avant tout appel**
```ts
// AVANT
): Promise<{ data: EnrichResult | null; error: EnrichError | null }> {
  const startMs = performance.now();
// APRÈS
): Promise<{ data: EnrichResult | null; error: EnrichError | null }> {
  // BANQUE-ESPACE-1 : aucun appel tant que banque-operation-enrich-v1 n'est pas sécurisée.
  if (!ENRICHISSEMENT_SERVEUR_BANQUE) {
    return { data: null, error: { message: MESSAGE_ENRICHISSEMENT_SUSPENDU } };
  }
  const startMs = performance.now();
```

**store/banqueSnapshot.store.ts — changement de dossier sans mélange (classeur)**
```ts
// AVANT
export function upsertDossier(dossier: BanqueDossier): void {
  const snap = readRaw();
  const prev: any = snap.dossier ?? {};
// APRÈS
export function upsertDossier(dossier: BanqueDossier): void {
  let snap = readRaw();
  if (snap.dossier && snap.dossier.id !== dossier.id) snap = basculerDossierActif(snap, dossier.id);
  else if (!snap.dossier && snap.classeur?.[dossier.id]) snap = basculerDossierActif(snap, dossier.id);
  const prev: any = snap.dossier ?? {};
```
+ `basculerDossierActif`, `listerDossiers`, `trouverDossier` (nouveaux) ; `removeDossier` supprime aussi un dossier
rangé ; import des types corrigé (`../shared/types/banque.types`) ; `dates` complété sans planter s'il manque.
Un snapshot d'avant (un seul dossier, sans `classeur`) se relit tel quel (testé).

**pages/Pipeline.tsx** : liste = `listerDossiers(...)` (actif + classeur) relue à chaque changement du store
(`useBanqueSnapshotTick`) ; « Documents » ouvre la fiche opération `/banque/dossier/:id` (la route `/banque/documents`
n'existe plus) ; après suppression → `/banque/dossiers` (au lieu de `/banque/pipeline`, inexistante).

**hooks/useBanqueDossierContext.ts** : une URL `/banque/…/:id` d'un dossier rangé le reprend du classeur (avant : dossier
vide nommé « Dossier »).

**Corrections de types sans effet d'écran** : `shared/types/banque.types.ts` écrit (était vide) ;
`types/operationSummary.types.ts` + `OperationDvf`, `OperationCommune`, `GeoRiskSummary`, `market.commune/osmServices/finess`,
`dvf`, `urbanism`, `risks.geo` objet ; `CommitteePanel` (props `operation` passées à CommitteeOverview, retirées de
CommitteeDevRaw) ; `banqueSmartScoreUniversal` (ancienne forme liste lue en `any`) ; `ComitePage` (tableaux typés,
note de grade typée `string`).
**Une correction de comportement** (ComitePage, note de comité) :
```ts
// AVANT
    if (marketScore !== null) {
// APRÈS
    if (marketScore != null) {
```
sans étude de marché, la note écrivait « profil tendu ou défavorable (score undefined/100) » ; la phrase est omise.

### Nouveaux fichiers
`src/spaces/banque/interrupteurs.ts`, `depuisProjetChat.ts` (passerelle pure), `OuvrirDansEspaceBanque.tsx`,
`banqueEspace1.test.ts` (9 tests).

## 5. Tests

| Contrôle | Résultat |
|---|---|
| `npx tsc -b` | **0 erreur** |
| `npx vite build` | **NON VÉRIFIÉ ici** : tué 6 fois par manque de mémoire (conteneur partagé par les agents de la nuit : OOM du groupe mémoire, puis « JavaScript heap out of memory » à 2,5 Go ; aucune erreur de code avant l'arrêt). À lancer sur le PC (script de vérification) avant la MEP |
| `npm test` | **2 685 / 2 669 / 0 échec** (16 ignorés) — base 2 676 / 2 660 / 0, + 9 tests de ce lot |
| `banqueEspace1.test.ts` | 9/9 : interrupteur (seul « actif » allume, éteint aux tests) ; routes éteintes identiques ; garde avant l'appel serveur et aucun `invoke/insert/upsert/update/delete` dans le parcours ; classeur (A → B → A restitué, sans mélange ; suppressions) ; ancien snapshot relu ; passerelle sur la sortie de référence du moteur (`moteurMain-sortie-reference.json` : coût 4 208 204 €, CA HT 4 420 000 €, marge 4,8 %) ; réouverture ; bouton du chat sous l'interrupteur |
| routesDifferees.test.ts | vert |

Aucun test existant modifié ; aucun golden touché.

## 6. Ce qui reste (non fait, décrit)

1. **Lot serveur « banque_dossiers »** (avant d'allumer `ENRICHISSEMENT_SERVEUR_BANQUE`) :
   `banque-operation-enrich-v1` : exiger le JWT utilisateur (`auth.getUser`, 401 sinon), lire le dossier avec le client
   **de l'utilisateur** (RLS) ou vérifier `user_id = appelant` avant tout upsert/patch, ne jamais poser `user_id` sur une
   ligne existante d'un autre ; retirer l'étape `banque-committee-report-v1` (supprimée).
   `risks-refresh-v1`, `banque-smartscore-v1`, `banque-market-v1` : même contrôle de propriétaire (ou les retirer si seuls
   l'enrichissement et banque-risques-v1 servent). Aucune migration nécessaire : la RLS de `banque_dossiers` est déjà
   correcte ; c'est la clé de service des fonctions qui la contourne.
2. Persistance serveur des dossiers de l'espace (aujourd'hui localStorage, donc par navigateur) : à décider ; la table
   `banque_dossiers` et sa RLS existent déjà.
3. Les 2 lignes sans propriétaire de `banque_dossiers` : inaccessibles (RLS) ; à supprimer ou laisser (décision BANQUE-REPRISE-1).
4. Navigation : l'espace n'apparaît pas dans le sélecteur d'espaces d'AppShell (`banque: []`) — accès par URL et par le
   bouton du chat. Ajouter l'entrée « Financeur » si l'espace s'ouvre aux clients.
5. Tri du reste de `_drafts/banque` (§ 2).

## 7. Ce que verra Albé

- **Éteint (défaut, production)** : rien ne change. `/banque` = « Bientôt disponible » ; aucun bouton nouveau dans le chat.
- **Allumé** (`VITE_ESPACE_BANQUE=actif` sur une Preview) : `/banque` → liste des dossiers (création, suppression, plusieurs
  dossiers) ; fiche opération ; analyse (score crédit, ratios, risques, bouton « Lancer l'analyse » grisé avec bandeau
  « Analyse automatique … momentanément suspendue ») ; comité (note + PDF). Dans le chat, sous les documents d'un projet
  qui a un bilan : « Ouvrir dans l'espace Banque » → la fiche du dossier pré-remplie avec les montants du bilan.
  Tout reste dans le navigateur.

## 8. Décisions pour Albé

1. Allumer `VITE_ESPACE_BANQUE=actif` sur une Preview pour essayer (recommandé avant toute ouverture).
2. Accès une fois ouvert : tout compte connecté, ou formule « Financeur » dédiée (RequirePlan) ?
3. Lancer le lot serveur « banque_dossiers » (§ 6.1) — **faille existante en production**, indépendante de ce lot :
   les 4 fonctions sont déployées et appelables aujourd'hui par tout utilisateur connecté.
4. Abandonner les doublons listés au § 2 (supprimer de `_drafts`) ?
5. Persistance serveur des dossiers Banque (oui / plus tard).
