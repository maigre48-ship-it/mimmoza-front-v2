# BANQUE-SERVEUR-SECU-1 — dossiers Banque réservés à leur propriétaire côté serveur (17-18/12/2026)

Branche `banque-serveur-secu-1`, partie de `banque-espace-1` (a9f23ebf). Rien n'a été poussé, déployé ni migré.
Base de prod : lecture seule. `supabase/functions/copilot-chat` non touché. Aucune migration. Site (`src/`) non touché.

## 1. État des lieux (constaté en lecture seule, 17/12)

| Fonction | Prod | verify_jwt prod | config.toml | Code prod = dépôt ? |
|---|---|---|---|---|
| `banque-operation-enrich-v1` | v116 (07/08/2026) | true | true | oui (aux fins de ligne près) |
| `risks-refresh-v1` | v120 (07/12/2026) | true | true | oui |
| `banque-smartscore-v1` | v114 (07/08/2026) | true | true | oui |
| `banque-market-v1` | v113 (07/08/2026) | true | true | oui |
| `banque-risques-v1` (référence sûre) | v127 | true | true | — |

**Faille** (toutes avec la clé de service, donc sans RLS) :
- `banque-operation-enrich-v1` : `POST /rest/v1/banque_dossiers` avec `Prefer: resolution=merge-duplicates` sur l'id
  fourni et `user_id = appelant` → tout compte connecté qui connaît l'id d'un dossier le réécrit **et se l'approprie** ;
  appelée avec la seule clé anon (verify_jwt la laisse passer : c'est un JWT), elle créait des lignes **sans propriétaire**.
  PATCH `risk_study_data` / `market_data` et lecture lat/lng par id seul. Étape 4 : `banque-committee-report-v1`,
  supprimée (avertissement à chaque appel).
- `risks-refresh-v1`, `banque-smartscore-v1`, `banque-market-v1` : `select` puis `update … eq('id')`, aucun contrôle
  du propriétaire → lecture (adresse, commune, lat/lng renvoyés) et réécriture du dossier de n'importe qui.

**Appelants** :
- site : seul `src/spaces/banque/services/banqueEnrichOperation.service.ts` → `banque-operation-enrich-v1`
  (`supabase.functions.invoke`, session de l'utilisateur), **coupé** par `ENRICHISSEMENT_SERVEUR_BANQUE = false`
  (BANQUE-ESPACE-1) et l'espace Banque est lui-même éteint (`VITE_ESPACE_BANQUE`). `_drafts/banque/pages/Analyse.tsx`
  (hors build) appelle `risks-refresh-v1`.
- autres fonctions : `banque-operation-enrich-v1` → `risks-refresh-v1` (en transmettant l'Authorization de l'appelant),
  `risk-study-v1`, `market-study-promoteur-v1`. Aucune autre fonction n'appelle smartscore / market / enrich.
- cron : aucun des 10 travaux `cron.job` ne cite ces fonctions ni `banque_dossiers`. Aucune fonction SQL ne les appelle.
- **Activité** (function_edge_logs + edge_logs, tranches de 24 h du 10/12 22 h au 17/12 14 h 30 UTC, ~45 000 lignes) :
  **0 appel** `banque-*` / `risks-refresh` / `banque_dossiers`. Rien en production n'utilise ces fonctions aujourd'hui.

**Table `banque_dossiers`** : PK `id` text ; `user_id` uuid nullable (FK auth.users ON DELETE SET NULL) ; RLS active,
4 politiques `authenticated` `user_id = auth.uid()` ; déclencheur `updated_at`. **2 lignes, toutes deux sans
propriétaire** : `DOSS-2026-7411-7124` (créée 12/02/2026, modifiée 17/02) et `DOSS-2026-5657-7330` (18/02/2026),
avec adresse, risks_data et market_data.
Hors périmètre, vu en passant : fonctions SQL `banque_dossier_upsert_v1` / `banque_dossier_patch_v1` (SECURITY DEFINER,
la variante `p_user_id` s'approprie une ligne sans propriétaire) — **non exécutables par anon ni authenticated**
(service_role seul) : pas de faille ouverte, à supprimer un jour si inutilisées.

## 2. Ce qui change

Module commun **`supabase/functions/_shared/banque/dossierProprietaire.ts`** (sans import réseau) :
- `ouvrirDossier(depot, appelant, id, colonnes)` → `ok` (propriétaire) / `absent` / `refuse` (autre compte **ou
  user_id null**) / `erreur` (lecture impossible : on ne peut pas vérifier → refus 500) ;
- `depotSupabase(client)` : `lire` (toujours avec `user_id`), `modifier` (UPDATE `eq('id')` **+ `eq('user_id', appelant)`**
  pour un compte connecté), `creer` (**INSERT simple**, conflit 23505 signalé) — aucun upsert ;
- `reponseInterdit` : 403 `{ success: false, error: 'FORBIDDEN' }` sans détail.

L'identité vient **uniquement** du JWT vérifié auprès de GoTrue (`identifierAppelant`, `_shared/auth/appelant.ts`,
comme `banque-risques-v1`), identifié **avant** la lecture du corps ; les champs `userId` / `user_id` du corps sont ignorés.

Chaque fonction : gestionnaire sorti dans `<fonction>/gestionnaire.ts` (testable sous Node), `index.ts` ne fait plus
que brancher le vrai client, GoTrue et les calculs. Calculs, corps de réponse et codes d'erreur d'avant inchangés.

| Fonction | Appelants acceptés | Dossier d'autrui / sans propriétaire | Dossier absent |
|---|---|---|---|
| `banque-operation-enrich-v1` | compte connecté **seul** (un propriétaire est nécessaire pour créer) | 403, rien lu / écrit / appelé | créé par INSERT, `user_id` = appelant ; conflit d'id → relu → 403 s'il n'est pas à l'appelant |
| `risks-refresh-v1` | compte connecté ou clé de service | 403 **avant** Géorisques | inchangé : calcul puis 404 « Dossier introuvable » (rien créé) |
| `banque-smartscore-v1` | compte connecté ou clé de service | 403 | 404 « Dossier not found » (inchangé) |
| `banque-market-v1` | compte connecté ou clé de service | 403 | 404 « Dossier not found » (inchangé) |

Clé anon seule / aucun jeton → 401 `{ success:false, error:'UNAUTHORIZED' }` (CORS conservés pour enrich et risks-refresh).
Clé de service : accès par id comme avant (appels serveur ; aucun aujourd'hui).
Enrich : étape 4 `banque-committee-report-v1` **retirée** ; `committee` reste `null` dans `operation_enriched`
(il l'était déjà puisque la fonction n'existe plus) et l'avertissement « banque-committee-report-v1 HTTP … » disparaît.

### AVANT / APRÈS (blocs clés)

**banque-operation-enrich-v1 — création / appropriation**
```ts
// AVANT (index.ts, ensureDossierRow)
const row: Record<string, any> = { id: dossierId, updated_at: now };
if (userId) row.user_id = userId;               // userId « best-effort », null avec la clé anon
…
headers: { Authorization: `Bearer ${SERVICE_ROLE_JWT}`, …, Prefer: "resolution=merge-duplicates,return=minimal" },
// APRÈS (gestionnaire.ts, preparerDossier)
const acces = await ouvrirDossier(depot, appelant, dossierId, "id");
if (acces.statut === "refuse") return { statut: "refuse" };                       // → 403
if (acces.statut === "ok") { await depot.modifier(dossierId, appelant.userId, { ...champs, updated_at: now }); … }
const cree = await depot.creer({ id: dossierId, user_id: appelant.userId, updated_at: now, ...champs }); // INSERT simple
if (cree.conflit) { const relu = await ouvrirDossier(…); if (relu.statut !== "ok") return { statut: "refuse" }; … }
```
**banque-operation-enrich-v1 — étape 4**
```ts
// AVANT
const step4 = await callFn(req, "banque-committee-report-v1", { dossierId, userId, persist: true, debug }, 90_000);
// APRÈS
// STEP 4 — banque-committee-report-v1 a été supprimée : étape retirée (BANQUE-SERVEUR-SECU-1).
```
**banque-operation-enrich-v1 — entrée**
```ts
// AVANT
const body: EnrichInput = await req.json(); … const userId = await extractUserId(req, debug); // jamais bloquant
// APRÈS
const appelant = await d.identifier(req);   // identifierAppelant(r, ["utilisateur"])
if (!appelant || appelant.type !== "utilisateur") return reponseNonAutorise(CORS_HEADERS);
const body: EnrichInput = await req.json();
```
**risks-refresh-v1 / banque-smartscore-v1 / banque-market-v1 — lecture et écriture**
```ts
// AVANT
const { data: dossier } = await supabase.from("banque_dossiers").select("id, commune_insee, adresse").eq("id", input.dossierId).maybeSingle();
… await supabase.from("banque_dossiers").update({ … }).eq("id", input.dossierId)
// APRÈS
const appelant = await d.identifier(req);  if (!appelant) return reponseNonAutorise(…);   // avant req.json()
const acces = await ouvrirDossier(d.depot, appelant, input.dossierId, "id, commune_insee, adresse");
if (acces.statut === "refuse") return reponseInterdit(…);                                  // 403
… await d.depot.modifier(input.dossierId, proprietaire, { … })   // eq('id') + eq('user_id', appelant)
```

### Interrupteur
**Aucun** : pour un propriétaire qui travaille sur son propre dossier, le comportement est identique (mêmes calculs,
mêmes réponses). Ce qui change n'est que du refus (autrui, sans propriétaire, sans JWT) et la disparition de l'étape
morte du comité. L'interrupteur du site `ENRICHISSEMENT_SERVEUR_BANQUE` (BANQUE-ESPACE-1) reste **éteint** : on peut
l'allumer après le déploiement de ces 4 fonctions (décision séparée).

## 3. Les 2 lignes sans propriétaire de `banque_dossiers`

`DOSS-2026-7411-7124` et `DOSS-2026-5657-7330` (user_id null, février 2026, probablement créées par enrich appelée
avec la seule clé anon) :
- **avant** : invisibles par la RLS, mais tout compte connecté qui appelait enrich avec leur id se les appropriait
  (merge-duplicates posait son user_id) ; smartscore / market / risks-refresh les lisaient et réécrivaient pour n'importe qui ;
- **après** : **personne** ne peut plus les lire, les réécrire ni se les approprier par ces fonctions (403 pour tout
  compte, y compris Albé) ; enrich ne peut pas non plus les « recréer » (l'id existe → 403). Seul un appel serveur
  (clé de service) y a encore accès. Elles ne sont ni supprimées ni modifiées (base en lecture seule).
- Décision pour Albé : les laisser (inoffensives, inaccessibles) ou les supprimer plus tard par une migration dédiée
  (données de test de février ; rien ne les lit).

## 4. Tests

| Contrôle | Résultat |
|---|---|
| `supabase/functions/_shared/banque/banque-serveur-secu-1.test.ts` (Node, deno-node.mjs, fausse base en mémoire derrière un faux client supabase-js, vrai `depotSupabase`, GoTrue simulé, `fetch` réel interdit) | **16/16** |
| dont : sans JWT / clé anon → 401 (et clé de service → 401 pour enrich), rien lu | 4 fonctions |
| dont : B ne lit ni ne réécrit le dossier de A (403, ligne intacte, aucune sous-fonction ni Géorisques appelés) | 4 fonctions |
| dont : A lit et met à jour son dossier (200, user_id inchangé) | 4 fonctions |
| dont : ligne sans propriétaire → 403 ; enrich crée un id absent au nom du JWT (pas du corps) ; course à la création → 403 ; plus de merge-duplicates ni de committee-report dans le code | oui |
| Mutation : retrait du contrôle du propriétaire seul → 1 rouge (le filtre `user_id` des écritures bloque encore) ; retrait du contrôle ET du filtre → 7 rouges | les tests mordent |
| risk-study-v1 (risques3/4, lisent la source de risks-refresh), banque-risques-v1, _shared/auth (+ securiteP0) | 55/55 + 10/10 |
| `npm test` | **2 685 / 2 669 / 0** (16 ignorés) — inchangé (site non touché) |
| `npx tsc -b` | 0 erreur ; gestionnaires + module commun vérifiés à part par `tsc --strict` : 0 erreur |
| `npx vite build` | non lancé (machine saturée ; site non modifié) |
| Deno réel | non disponible ici : `index.ts` (imports esm.sh) non exécutés ; vérifiés par l'analyse TypeScript de preparer-deploiement |

## 5. Déploiement (à faire par Albé, dans cet ordre conseillé : enrich en dernier)

| Fonction | `node scripts/preparer-deploiement.mjs <fonction>` | verify_jwt |
|---|---|---|
| `risks-refresh-v1` | `risks-refresh-v1 : sources 9 fichiers, 82238 octets -> copie 9 fichiers, 25654 octets (0.026 Mo ; plafond 4000000)` | **true** (inchangé) |
| `banque-smartscore-v1` | `banque-smartscore-v1 : sources 4 fichiers, 19697 octets -> copie 4 fichiers, 7043 octets (0.007 Mo ; plafond 4000000)` | **true** (inchangé) |
| `banque-market-v1` | `banque-market-v1 : sources 4 fichiers, 18089 octets -> copie 4 fichiers, 7338 octets (0.007 Mo ; plafond 4000000)` | **true** (inchangé) |
| `banque-operation-enrich-v1` | `banque-operation-enrich-v1 : sources 4 fichiers, 31803 octets -> copie 4 fichiers, 14593 octets (0.015 Mo ; plafond 4000000)` | **true** (inchangé) |

Aucun secret nouveau (`SUPABASE_URL`, `SUPABASE_ANON_KEY`/publishable et la clé de service existent déjà dans le
runtime). Risque nul en production : 0 appel en 7 jours, et le site n'appelle pas ces fonctions (espace éteint).

## 6. Décisions pour Albé
1. Déployer les 4 fonctions (ferme une faille ouverte en production, sans effet visible).
2. 403 (demandé) contre 404 discret (choix de `banque-risques-v1`, qui ne révèle pas qu'un id existe) : ici 403 ;
   harmoniser l'un sur l'autre plus tard si souhaité.
3. Les 2 dossiers sans propriétaire : laisser ou supprimer (migration dédiée).
4. Après déploiement : allumer `ENRICHISSEMENT_SERVEUR_BANQUE` (site) quand l'espace Banque sera ouvert.
