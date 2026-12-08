# DEALS-BASE-1 — Passage des deals marchand / investisseur en base Supabase (étude + préparation)

Agent : DEALS-BASE-1 — 08/12/2026. Branche `deals-base-1`, partie de `mpp-integration-15` = a61e9c5b.
**Rien n'est appliqué** : aucune migration en production, aucune écriture en base (lecture `information_schema`,
`pg_policies` et catalogues seulement), aucun déploiement, aucun push, aucun paquet installé, aucun test existant modifié.
Fichiers NON touchés (autres chantiers) : `marchandSnapshot.store.ts`, `DealCenterPage.tsx`, `copilot-chat`, branches `banque-*`.

Contenu de la branche (deux commits au-dessus de a61e9c5b : 6dc64eee, puis le complément « décisions du 08/12 +
privilèges par défaut d'anon ») :

| Fichier | Rôle |
|---|---|
| `supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql` | migration À DÉCIDER (table, déclencheur, droits, RLS, contrôles) |
| `…deals1_marchand_deals.verification.sql` | contrôles AVANT / APRÈS (SELECT seulement) |
| `…deals1_marchand_deals.rollback.sql` | retour arrière (copie des lignes dans `sauvegardes_securite`, puis suppression) |
| `supabase/migrations_a_decider/essai/deals1-socle.sql`, `essai-deals1.sh` | banc PostgreSQL jetable : **45 OK** |
| `supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.sql` (+ `.verification.sql`, `.rollback.sql`) | migration À DÉCIDER : plus aucun privilège PAR DÉFAUT pour anon sur les FUTURES tables de public (§ 8) |
| `supabase/migrations_a_decider/essai/deals1-anon-socle.sql`, `essai-deals1-anon.sh` | banc PostgreSQL jetable de la migration ci-dessus : **27 OK** |
| `src/spaces/marchand/shared/marchandDealsBase.ts` (+ `.test.ts`) | prototype NON BRANCHÉ, interrupteur `VITE_DEALS_EN_BASE` éteint : conversions snapshot ⇄ lignes (marché/risques RÉSUMÉ, D7), plan de reprise, envoi par lots — **7/7** |
| ce document | étude, plan de bascule, décisions, commandes, récapitulatif Codex |

---

## 1. État des lieux (code de a61e9c5b, + de4cab93 pour le code commune)

### 1.1 Où sont les deals aujourd'hui
- Clé localStorage **`u:<userId>:mimmoza.marchand.snapshot.v1`** : `userScopedStorage` préfixe chaque clé par l'id du
  compte connecté (sans compte : clé nue). Donc déjà isolée par utilisateur **dans un navigateur**, mais : perdue si les
  données du site sont effacées (cache / cookies et données, navigation privée, autre profil), invisible ailleurs, et
  plafonnée par le quota du localStorage (≈ 5 Mo pour TOUT le site ; un dépassement est **silencieux** : `setItem` avale
  l'erreur).
- **Déconnexion (précision du 08/12, relecture du code)** : la première version de cette étude disait la clé purgée à la
  déconnexion. C'est inexact pour a61e9c5b : `purgeCurrentUserStorage()` (userScopedStorage.ts, « utile au logout »)
  existe mais **n'est appelée nulle part** ; `signOut()` (ComptePage, AdminSidebar) ne vide que la session, et
  `onAuthStateChange` remet l'id courant à null. Effets réels : après déconnexion, les deals **disparaissent de l'écran**
  (lecture de la clé nue, vide), ils restent dans le navigateur sous `u:<id>:` et réapparaissent à la reconnexion **dans
  ce navigateur seulement** ; ce qui serait écrit pendant que l'id est null part dans la clé nue (orphelin). Le risque de
  perte est donc : effacement des données du site, changement de poste ou de navigateur — et **perte immédiate le jour
  où quelqu'un branchera `purgeCurrentUserStorage()` sur la déconnexion**, comme son commentaire l'invite. Traité en
  PRIORITÉ dans DEALS-BASE-2 (§ 3.0).
- Module : `src/spaces/marchand/shared/marchandSnapshot.store.ts` (738 lignes). Un seul point d'écriture interne,
  `writeSnapshot()` (normalise, horodate, écrit, émet l'événement `mimmoza:marchand:snapshot`).

### 1.2 Structure exacte (`MarchandSnapshotV1`)
```
{ version: 1, updatedAt, activeDealId: string|null,
  deals: MarchandDeal[],
  rentabiliteByDeal:   { [dealId]: RentabiliteSaved }    // inputs (travauxEstimes, travauxSource…), taxRegime, taxConfig, computed  → « bilan »
  executionByDeal:     { [dealId]: ExecutionSaved }      // global, tasks[], phases[], planningMode, stats, travaux{input: TravauxSimulationV1, computed: ComputedTravaux, updatedAt, sourceMode}  → « simulation travaux »
  sortieByDeal:        { [dealId]: SortieSaved }         // holdingMensuel, scenarios[]
  dueDiligenceByDeal:  { [dealId]: DueDiligenceSaved }   // state, missingCritical/Important/Optional[], updatedAt  → « études »
  marcheRisquesByDeal: { [dealId]: MarcheRisquesSaved }  // data (réponse BRUTE de l'API marché/risques), scoreGlobal, breakdown  → « risques »
}
MarchandDeal = { id: "D-<Date.now()>-<4 car.>", title, address?, zipCode?, city?, country?("FR"),
                 prixAchat?, surfaceM2?, prixReventeCible?, note?,
                 codeCommune?, codeCommuneAdresse?        // ajoutés par bilan-indices-4 (de4cab93), pas encore dans a61e9c5b
                 premiumUnlocked?, premiumUnlockedAt?, premiumUnlockLedgerId?,
                 status: "Nouveau"|"Visite"|"Offre"|"Sous promesse"|"Travaux"|"En vente"|"Vendu", createdAt, updatedAt }
```
- Identifiant **texte** côté client (`Pipeline.tsx` l. 108 / 168, `QuickAnalysisPage.tsx` l. 633), jamais un uuid.
- `normalizeSnapshot()` élague les sections dont le deal n'existe plus et écarte les deals sans id / titre / statut valide.
- **Pièces jointes : aucune** dans le snapshot (pas de fichier, pas de base64). Les images de « rendu travaux »
  (`useTravauxImageRender.ts`) passent en base64 vers une fonction mais ne sont pas stockées dans le snapshot.
- Hors périmètre de ce lot (autres clés locales, à traiter ensuite) : `mimmoza.marchand.dealContext.v1` (dérivée du deal
  actif), `mimmoza.marchand.duediligence.v1` (items DD par dossier), `mimmoza.investisseur.snapshot.v1`.

### 1.3 Qui écrit, qui lit
- **Écrivent** (via le module) : `Pipeline.tsx` (upsertDeal ×7, deleteDeal, setActiveDeal), `QuickAnalysisPage.tsx`
  (upsertDeal, setActiveDeal, patchRentabilite), `Sourcing.tsx` / `Qualification.tsx` (setActiveDeal),
  `RentabilitePanel.tsx` et `SimulationTravauxPage.tsx` (patchRentabiliteForDeal, patchExecutionTravaux),
  `Execution.tsx` (patchExecutionForDeal), `Sortie.tsx` (patchSortieForDeal), `AnalysePage.tsx` (patchDueDiligence,
  patchMarcheRisques), `MarcheRisquesPanel.tsx`, `DealCenterPage.tsx`, `RisquesPage.tsx` (patchMarcheRisques),
  `InvestisseurRisquesPanel.tsx` (saveMarchandSnapshot), `store/investisseurSnapshot.store.ts` (upsertDeal),
  et `ensureActiveDeal()` (21 fichiers) qui peut écrire l'activeDealId.
- **Écrivent EN CONTOURNANT le module** (à reprendre à la bascule) : `services/dealUnlock.ts` (lit/écrit la clé
  directement pour `premiumUnlocked*`, après `spend_credits`).
- **Lisent** : `readMarchandSnapshot()` dans 30 fichiers (Deal Center et ses 5 onglets + 6 exports, pipeline, tableau de
  bord, exécution, sortie, rendu travaux, analyse, exports PDF/CSV, copilote prédictif…), toujours en **synchrone** ;
  `useMarchandSnapshotTick` (rafraîchit sur l'événement et sur `storage`) ; et **en direct par la clé** :
  `copilot/hooks/useCopilotContext.ts` (budget travaux `executionByDeal[activeDealId].travaux.computed.totalWithBuffer`).

### 1.4 Taille typique (estimation, faute d'accès aux navigateurs des utilisateurs)
- deal : 0,3–1 Ko ; rentabilité : 1–5 Ko ; exécution avec simulation travaux (lots + calculs) : 5–60 Ko ; sortie : < 5 Ko ;
  due diligence : 1–10 Ko ; **marché/risques : 10–200 Ko** (réponse API brute dans `data`). Soit ≈ 20–300 Ko par deal :
  10 deals tiennent, 30–50 deals approchent déjà du quota local. Mesure réelle dans la console du navigateur (F12) :
  `Object.keys(localStorage).filter(k=>k.endsWith('mimmoza.marchand.snapshot.v1')).map(k=>[k,(localStorage.getItem(k).length/1024).toFixed(1)+' Ko'])`

### 1.5 Base de production (lecture seule, 08/12/2026 ; PostgreSQL 17.6)
- **Aucune table de deals marchand** (`public.marchand%` : 0). Tables voisines, aucune ne convient :
  - `apporteur_deals` (deals déposés par des apporteurs ; RLS par user_id / transmis_a / statut « depose ») ;
  - `opportunities`, `market_opportunities*`, `opportunity_watches*`, `user_opportunity_views` (annonces / veille) ;
  - `deal_unlocks` (`deal_id uuid`, SELECT propriétaire seulement) et `pipeline_alerts` (`deal_id uuid`, ALL
    propriétaire) : elles visent un deal par **uuid**, alors que les deals actuels ont un id texte : la nouvelle table
    leur donnera enfin une cible (décision D6) ;
  - `projects` (promoteur : `organisation_id`, `user_id`, `data jsonb`, versions `projet_versions`, politique
    `moteur_bail_projet`) : trop liée au parcours promoteur pour y mêler les deals (rejeté, § 2.1).
- Modèle d'accès à reprendre (`projects`) : propriétaire `user_id = (select auth.uid())` **ou** organisation via
  `is_org_member(organisation_id, array['owner','admin','member'])` (SECURITY DEFINER, `search_path` fixé) ; modification
  d'organisation réservée à owner/admin. `organisation_members` : (organisation_id, user_id, role).
- `copilot_parcel_dossiers` : RLS propriétaire seule (`auth.uid() = user_id`), politiques `{public}`.
- Privilèges : la MEP 14 est passée (TRUNCATE absent pour anon / authenticated sur les tables visées et dans les
  privilèges par défaut de postgres : `anon=arwdxtm`, `authenticated=arwdxtm`). **Mais les privilèges par défaut donnent
  encore SELECT/INSERT/UPDATE/DELETE à anon sur toute nouvelle table** : la migration fait donc un `REVOKE ALL … FROM anon`
  explicite.
- Disponibles : `gen_random_uuid()`, `public.set_updated_at()` (non réutilisée : il faut aussi la révision), schéma privé
  `sauvegardes_securite` (créé par la MEP 14 ; recréé au besoin par le retour arrière).

---

## 2. Conception

### 2.1 Choix : UNE table, une ligne par deal, colonnes jsonb par section
- **Pourquoi pas une table par section / colonnes relationnelles** : les sections sont des objets riches et mouvants
  (`unknown` dans les types : tâches, phases, scénarios, calculs, réponse API brute) ; les normaliser figerait un format
  qui évolue chaque semaine, pour aucun besoin de requête SQL dessus aujourd'hui.
- **Pourquoi pas un seul jsonb « snapshot » par utilisateur** : un deal modifié réécrirait tout le snapshot (jusqu'à
  plusieurs Mo), deux postes s'écraseraient, impossible de partager UN deal avec une organisation.
- **Pourquoi une colonne par section** : deux onglets / postes qui modifient deux sections différentes du même deal ne
  se marchent pas dessus (l'UPDATE ne porte que sur la colonne changée) ; la fusion des conflits se fait par section.
- **Colonnes générées** (`titre`, `statut`, `code_postal`, `ville`, `code_commune`) calculées depuis `deal` : tri, filtre,
  index et requêtes d'administration sans double saisie, donc sans divergence possible.
- **Versionnage** : `version_schema` (format des jsonb : 1 = `MarchandSnapshotV1` ; une v2 se migrera ligne par ligne)
  et `revision` (+1 à chaque UPDATE, par le déclencheur) pour la **concurrence optimiste**
  (`update … where id = … and revision = n` → 0 ligne = quelqu'un a écrit entre-temps).
- **Horodatage** : `cree_le`, `maj_le` (serveur, imposés par le déclencheur), `maj_client_le` (= `deal.updatedAt`, horloge
  du navigateur, sert au plan de reprise).
- **Suppression logique** : `supprime_le`, `supprime_par` (rempli par le déclencheur). Aucune suppression physique par
  l'API (DELETE non accordé). Le propriétaire voit ses deals supprimés (corbeille / restauration) ; les membres de
  l'organisation non. Purge définitive : décision D4.
- **Garde-fous** : `deal->>'id' = client_deal_id`, titre non vide, sections objets, taille ≤ 256 Ko (deal) et
  ≤ 2 Mo par section ; unique `(user_id, client_deal_id)` → reprise idempotente par `ON CONFLICT DO NOTHING`.
- `activeDealId` (deal sélectionné) **reste local** : c'est un état d'écran, propre à chaque poste.

### 2.2 Accès
- **anon : aucun privilège** (`REVOKE ALL`), contrôlé dans la migration (exception sinon).
- **authenticated : SELECT, INSERT, UPDATE** — ni DELETE, ni **TRUNCATE**, ni REFERENCES, ni TRIGGER.
- service_role : SELECT, INSERT, UPDATE, DELETE (administration, purge ; pas de TRUNCATE accordé).
- RLS (3 politiques, toutes `to authenticated`) + déclencheur :

| Action | Propriétaire | Membre org (`member`) | `owner` / `admin` org | Autre compte |
|---|---|---|---|---|
| Lire | oui (supprimés compris) | oui, si `organisation_id` renseigné et non supprimé | oui (idem) | non |
| Créer | oui, pour lui-même ; org seulement s'il en est membre | — | — | — |
| Modifier | oui | non (décision D2) | oui, si partagé et non supprimé | non |
| Changer `organisation_id` | oui (vers une org dont il est membre, ou null) | non | **non** (déclencheur) | non |
| Changer `user_id`, `client_deal_id`, `cree_le` | non (déclencheur) | non | non | non |
| Supprimer physiquement / TRUNCATE | non | non | non | non |

### 2.3 SQL (extrait ; texte complet dans la migration)
```sql
create table if not exists public.marchand_deals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  organisation_id uuid null references public.organisations (id) on delete set null,
  client_deal_id text not null,
  deal jsonb not null,
  rentabilite jsonb, execution jsonb, sortie jsonb, due_diligence jsonb, marche_risques jsonb,
  titre text generated always as (nullif(btrim(deal ->> 'title'), '')) stored,
  statut text generated always as (deal ->> 'status') stored,
  code_postal text generated always as (deal ->> 'zipCode') stored,
  ville text generated always as (deal ->> 'city') stored,
  code_commune text generated always as (deal ->> 'codeCommune') stored,
  version_schema smallint not null default 1,
  revision integer not null default 1,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  maj_client_le timestamptz, supprime_le timestamptz, supprime_par uuid,
  constraint marchand_deals_proprietaire_id_uk unique (user_id, client_deal_id),
  -- + contrôles : id cohérent, titre non vide, sections objets, tailles, suppression cohérente
);
create index if not exists marchand_deals_user_maj_idx on public.marchand_deals (user_id, maj_le desc) where supprime_le is null;
create index if not exists marchand_deals_org_maj_idx on public.marchand_deals (organisation_id, maj_le desc)
  where organisation_id is not null and supprime_le is null;
-- déclencheur BEFORE INSERT OR UPDATE public.marchand_deals_avant_ecriture() : horodatage, revision+1, champs immuables,
-- organisation_id modifiable par le seul propriétaire, supprime_par ; EXECUTE retiré à public/anon/authenticated.

revoke all on table public.marchand_deals from public, anon, authenticated;
grant select, insert, update on table public.marchand_deals to authenticated;
grant select, insert, update, delete on table public.marchand_deals to service_role;
alter table public.marchand_deals enable row level security;

create policy marchand_deals_select on public.marchand_deals for select to authenticated using (
  user_id = (select auth.uid())
  or (organisation_id is not null and supprime_le is null
      and public.is_org_member(organisation_id, array['owner','admin','member'])));
create policy marchand_deals_insert on public.marchand_deals for insert to authenticated with check (
  user_id = (select auth.uid())
  and (organisation_id is null or public.is_org_member(organisation_id, array['owner','admin','member'])));
create policy marchand_deals_update on public.marchand_deals for update to authenticated
  using (user_id = (select auth.uid())
         or (organisation_id is not null and supprime_le is null
             and public.is_org_member(organisation_id, array['owner','admin'])))
  with check ((user_id = (select auth.uid())
               and (organisation_id is null or public.is_org_member(organisation_id, array['owner','admin','member'])))
              or (organisation_id is not null and public.is_org_member(organisation_id, array['owner','admin'])));
-- pas de politique DELETE (suppression logique).
```
La migration est dans une transaction, rejouable (`if not exists`, `drop policy if exists`), et se termine par des
contrôles qui annulent tout en cas d'écart (anon sans droit, authenticated = INSERT,SELECT,UPDATE, RLS active, 3 politiques).

### 2.4 Banc (PostgreSQL 16.15 jetable, conteneur de travail ; production en 17.6)
Aucun `postgres` dans la VM ; le conteneur de travail en avait un (déjà utilisé par INTEGRATION-14), rien n'a été
installé. Socle `essai/deals1-socle.sql` : rôles anon / authenticated / service_role, `auth.uid()`, organisations,
`is_org_member(uuid, text[])` de production, privilèges par défaut de production après MEP 14.
`essai/essai-deals1.sh` — **45 OK, 0 échec** : vérification AVANT (`0|0|0|f|t|t`) ; migration ×2 (rejouable) ;
vérification APRÈS (`1|3|1|t|0|INSERT,SELECT,UPDATE|t|2|0`) ; anon refusé en lecture et écriture ; TRUNCATE et DELETE
refusés ; user_id par défaut ; colonnes générées ; insertion pour autrui refusée (RLS) ; id incohérent, titre vide,
section non objet, section > 2 Mo refusés ; reprise ×2 sans doublon ; même id chez deux comptes accepté ; révision +1 et
`cree_le` figé ; concurrence optimiste (0 ligne) ; user_id / client_deal_id immuables ; isolation entre comptes ;
partage : non-membre refusé, membre lit sans modifier, admin modifie, admin ne peut pas « départager » ; suppression
logique (supprime_par, invisible au membre, visible au propriétaire, pas de résurrection par la reprise, restauration) ;
index partiel utilisé ; retour arrière (table + fonction supprimées, **2 lignes sauvegardées** dans
`sauvegardes_securite`, schéma fermé à anon / authenticated), retour arrière rejouable, AVANT de nouveau, ré-application.
Les requêtes AVANT et APRÈS du fichier `.verification.sql` ont aussi été lancées (SELECT) sur la production :
AVANT = `0|0|0|false|true|true` (attendu), APRÈS sans erreur (cases vides, normal avant application).

---

## 3. Plan de bascule côté front (décrit, non codé ; prototype des briques pures seulement)

### 3.0 PRIORITÉ DEALS-BASE-2 : plus aucune perte de deals à la déconnexion
Demande d'Albé (08/12) : c'est le risque de perte d'aujourd'hui pour l'utilisateur ; il passe avant tout le reste du
branchement.
1. **Avant tout** : envoyer en base les deals du navigateur dès la connexion (reprise § 3.2) et vider la file d'attente
   **avant** `signOut()` (attendre l'envoi, 5 s maximum, puis avertir « n modifications pas encore enregistrées en
   ligne — se déconnecter quand même ? »).
2. **Ne jamais purger** `u:<id>:mimmoza.marchand.snapshot.v1` ni la file `…deals.file.v1` tant qu'ils contiennent des
   données non confirmées par la base ; si `purgeCurrentUserStorage()` est un jour branché sur la déconnexion, il doit
   épargner ces deux clés (liste d'exceptions) ou n'être appelé qu'après confirmation de l'envoi.
3. Pendant que l'id est null (déconnecté, ou démarrage avant la session), **ne rien écrire** dans le snapshot marchand
   (aujourd'hui l'écriture part dans la clé nue) : `writeSnapshot()` sans compte → refus + avis.
4. À la reconnexion (même navigateur ou un autre) : lecture depuis la base (§ 3.1-2) → les deals reviennent partout.
5. Essai dédié (§ 5, n° 0) : créer 2 deals, se déconnecter, vider les données du site, se reconnecter → les 2 deals sont là.


### 3.1 Principe : le localStorage devient un CACHE, la base la source
Les 30 lecteurs sont synchrones (`readMarchandSnapshot()`) : les rendre asynchrones serait un chantier énorme et
risqué. On garde donc le snapshot local comme cache de lecture, et on ajoute une **synchronisation** :
1. **Écriture** : `writeSnapshot()` reste le point unique. Derrière l'interrupteur, après l'écriture locale, il compare
   l'ancien et le nouveau snapshot **par deal et par section** et pousse les sections changées dans une **file d'attente
   persistante** (`u:<id>:mimmoza.marchand.deals.file.v1`), vidée en arrière-plan (regroupement ~1,5 s par deal).
   Deal disparu → `update … set supprime_le = now()`. Nouveau deal → insert. `dealUnlock.ts` doit passer par le module
   (il écrit aujourd'hui la clé en direct).
2. **Lecture** : à l'ouverture de l'application (session prête) puis au retour en ligne / au focus : `select` des lignes du
   compte et de ses organisations → `lignesVersSnapshot()` → fusion avec le cache → `writeSnapshot` local (sans
   ré-émission vers la base) → l'événement `mimmoza:marchand:snapshot` rafraîchit déjà toutes les pages.
3. **Concurrence** : chaque envoi porte la `revision` connue (`… where id = … and revision = n`). 0 ligne → relire la
   ligne, fusionner **par section** : section modifiée d'un seul côté → on la prend ; modifiée des deux côtés → la plus
   récente gagne et l'autre version est gardée dans `u:<id>:mimmoza.marchand.deals.conflits.v1` avec un avis à
   l'écran (décision D3).

### 3.2 Reprise automatique des deals du navigateur (première connexion avec l'interrupteur allumé)
1. Lire les lignes du **propriétaire** (supprimées comprises) : `client_deal_id, maj_client_le, supprime_le`.
2. `planReprise()` (prototypé) : **à insérer** (absents en base) ; **déjà en base** ; **plus récents ici** (modifiés dans ce
   navigateur après la version en base) ; **supprimés en base** (jamais ressuscités).
3. `envoyerReprise()` (prototypé) : lots de 20, `upsert(…, { onConflict: "user_id,client_deal_id", ignoreDuplicates: true })`
   = `INSERT … ON CONFLICT DO NOTHING` : rejouable, **aucun doublon, n'écrase jamais** une ligne existante.
4. « Plus récents ici » : envoyés en UPDATE avec la révision lue (décision D3 si refus).
5. Marquer `u:<id>:mimmoza.marchand.deals.reprise.v1 = { faite_le, n }` **seulement si aucune erreur** ; sinon retentée à
   la connexion suivante.
6. **Aucune perte** : le snapshot local n'est jamais effacé par la reprise ; une copie
   `…snapshot.v1.avant-deals1` est gardée 90 jours. Cas particulier : une ancienne clé **nue** (sans préfixe `u:`,
   antérieure à `userScopedStorage`) n'est pas reprise automatiquement (on ne sait pas à quel compte elle appartient) —
   proposer un bouton « importer les deals de ce navigateur » (décision D5).
7. Déconnexion : voir § 3.0 (envoi de la file avant `signOut()`, aucune purge de données non confirmées).

### 3.3 Hors ligne
Écriture locale immédiate (comme aujourd'hui), file d'attente persistante, nouvel essai sur `online`, au focus et toutes les
30 s avec recul exponentiel ; badge « non synchronisé (n) » dans le pipeline / Deal Center. Un échec RLS ou de
contrainte (taille) n'est pas retenté en boucle : il est affiché.

### 3.4 Retour arrière
- **Front** : éteindre `VITE_DEALS_EN_BASE` (variable Vercel + redéploiement) → retour exact au comportement actuel, le
  cache local étant tenu à jour pendant la période allumée. Seuls les deals créés sur un AUTRE poste n'apparaissent plus
  sur celui-ci (ils restent en base).
- **Base** : `…rollback.sql` copie d'abord toutes les lignes dans `sauvegardes_securite.deals1_marchand_deals_<date>`
  (aucune perte), puis supprime table et fonction. Rejouable.

### 3.5 Prototype livré (non branché)
`src/spaces/marchand/shared/marchandDealsBase.ts` : `dealsEnBaseActif()` (éteint sauf `VITE_DEALS_EN_BASE === "1"`),
`snapshotVersLignes`, `dealVersLigne`, `lignesVersSnapshot`, `planReprise`, `envoyerReprise` (client injecté : aucun
import du client Supabase, aucun effet au chargement). Aucun fichier existant ne l'importe. Tests :
`marchandDealsBase.test.ts` **7/7** (interrupteur, aller-retour sans perte y compris `codeCommune`, supprimés écartés,
plan de reprise, envoi par lots + erreur rapportée, **résumé D7** des études marché/risques, repli « scores seuls » au-delà
de 64 Ko) ; `tsc --noEmit` strict sur les deux fichiers : 0 erreur.

**D7 — ce qui part en base pour une étude marché / risques** (`resumerMarcheRisques`, appliqué par `dealVersLigne`) :
- gardé : `scoreGlobal`, `breakdown`, **`updatedAt` (date de l'étude)**, et dans `data` tout ce que lisent les pages et
  exports — `scores`, `meta` (commune, rayon, date de génération), `core.dvf` (médiane, moyenne, min, max, évolution,
  nb_transactions), `core.insee`, `core.transport` (score, arrêt le plus proche, métro/tram), `core.bpe` (comptes),
  `insights`, et les anciennes formes `dvf.medianeM2`, `risques.*` (exports comité, pack, qualification, ZIP) ;
- retiré : `debug`, `raw`, `rawResponse`, `geometry` ; listes de détail **vidées** (`transactions`, `details`,
  `features` → `[]`, le type reste une liste) ; toute autre liste ramenée à 10 éléments (ex. arrêts) ; texte > 2 000
  caractères coupé ; profondeur > 6 → null ;
- repère : `resume = { version: 1, retire: [chemins…], reduitAuxScores? }` — l'écran pourra afficher « étude résumée,
  relancer pour le détail » ; au-delà de 64 Ko malgré tout, seuls `scores`, `meta`, `version` et la date restent ;
- exemple du test : étude de 460 Ko (4 200 transactions DVF, 300 arrêts, debug) → **3,6 Ko**, scores et chiffres intacts ;
- rejouable : résumer un résumé ne change rien. Le snapshot LOCAL garde l'étude complète tant qu'elle y est ; sur un autre
  poste, on recharge le résumé (le panneau marché accepte `data.scores` / `data.core`, donc s'affiche).
Le branchement (lot DEALS-BASE-2) touchera `marchandSnapshot.store.ts` (dans `writeSnapshot`) et `dealUnlock.ts` : à
faire **après** la fusion de BILAN-INDICES-5, qui modifie ce fichier en ce moment.

---

## 4. Risques
| Risque | Parade |
|---|---|
| Quota localStorage déjà proche pour les gros utilisateurs (marché/risques brut) | la base reçoit le RÉSUMÉ (D7, ≈ 100× plus petit) ; à terme, ranger aussi le résumé dans le cache local |
| **Deals invisibles après déconnexion, perdus si les données du site sont effacées** (et perdus d'un coup si `purgeCurrentUserStorage()` est branché sur la déconnexion) | **priorité n° 1 de DEALS-BASE-2** (§ 3.0) |
| `premiumUnlocked` écrit par le navigateur (déjà le cas aujourd'hui) : un utilisateur peut se l'accorder via l'API | même niveau de confiance qu'aujourd'hui ; durcissement : dériver le déblocage de `deal_unlocks` (serveur) avec `deal_id = marchand_deals.id` (D6) |
| Écrasement entre deux postes | colonnes par section + révision + fusion par section (§ 3.1) |
| Résurrection d'un deal supprimé ailleurs | reprise en DO NOTHING + `supprimesEnBase` (testé) |
| Déconnexion avec file non vide | envoi avant `signOut()`, avertissement, pas de purge (§ 3.0) |
| Future table créée sans RLS ouverte à anon (droits par défaut) | migration à décider `…190000_deals1_defauts_anon_tables` (§ 8) |
| Écart PostgreSQL 16 (banc) / 17.6 (production) | seules des fonctionnalités communes sont utilisées ; la vérification APRÈS le confirmera en production |
| Suppression de compte | `on delete cascade` sur `auth.users` ; ajouter `marchand_deals` à la liste de `delete-account-v1` par cohérence (lot 2) |
| Deux chantiers sur le même store | branchement seulement après fusion de BILAN-INDICES-5 |

## 5. Essais à faire (lot de branchement)
0. **Déconnexion (prioritaire)** : 2 deals créés → déconnexion → données du site effacées → reconnexion : les 2 deals
   reviennent (depuis la base) ; idem avec une modification faite hors ligne juste avant la déconnexion.
1. Éditeur SQL : vérification AVANT → migration → vérification APRÈS (valeurs attendues ci-dessous).
2. Deux comptes de test A et B : A crée 3 deals (avec simulation travaux et bilan) en local, allume l'interrupteur
   (préproduction), se connecte → 3 lignes, aucune en double après 3 rechargements ; B ne voit rien.
3. A sur un 2ᵉ navigateur : retrouve les 3 deals, bilan et simulation identiques (montants au centime).
4. A modifie la sortie sur le poste 1 et la rentabilité sur le poste 2 en même temps → les deux modifications restent.
5. A modifie la même section sur les deux postes → la plus récente gagne, l'autre est dans « conflits », avis affiché.
6. Hors ligne (DevTools → Offline) : créer / modifier / supprimer → badge, puis retour en ligne → base à jour.
7. Suppression sur le poste 1 → disparaît sur le poste 2 ; la reprise du poste 2 ne la recrée pas.
8. Organisation : A partage un deal → B (member) le lit sans pouvoir l'enregistrer ; B admin peut l'enregistrer.
9. Déblocage premium : jeton débité une seule fois, déblocage visible sur les deux postes.
10. Retour arrière front (interrupteur éteint) : tout fonctionne comme avant ; puis retour arrière SQL : sauvegarde présente.
11. Suites existantes : `npm test` complet sous Windows (aucun test existant n'a été modifié).

## 6. Décisions (Albé, 08/12/2026)
- **D1 — décidé** : la migration `marchand_deals` sera appliquée **avec le branchement** (lot DEALS-BASE-2), pas avant.
- **D2 — décidé** : les membres d'une organisation **lisent seulement** ; seuls owner / admin modifient. Vérifié dans la
  migration : politique UPDATE `using (… is_org_member(organisation_id, array['owner','admin']))` (le rôle `member`
  n'y figure pas) et banc : « U2 (member) ne le modifie pas (0) », « U2 (admin) modifie le deal partagé (1) ».
- **D3 — défaut retenu, à confirmer à DEALS-BASE-2** : conflit sur la même section → la plus récente gagne, l'autre
  version est gardée (`…deals.conflits.v1`) et un avis s'affiche.
- **D4 — défaut retenu, à confirmer à DEALS-BASE-2** : pas de purge des deals supprimés pour commencer.
- **D5 — défaut retenu, à confirmer à DEALS-BASE-2** : ancienne clé nue → bouton d'import manuel, jamais automatique.
- **D6 — défaut retenu, à confirmer à DEALS-BASE-2** : déblocage premium laissé dans `deal` (comme aujourd'hui) ;
  durcissement par `deal_unlocks` (serveur) à prévoir ensuite.
- **D7 — décidé** : la base garde seulement le **résumé utile et la date** des études marché / risques, pas la réponse
  brute (prototype adapté, § 3.5). La migration ne change pas : la colonne `marche_risques` reçoit le résumé.
- **D8 — défaut retenu, à confirmer à DEALS-BASE-2** : étendre ensuite à `mimmoza.marchand.duediligence.v1` et
  `mimmoza.investisseur.snapshot.v1`, dans des lots séparés.

## 7. Commandes

### 7.1 Éditeur SQL de Supabase (projet fwvrqngbafqdaekbdfnm) — au moment du branchement (D1)
1. **Vérification AVANT** : coller le bloc « AVANT » de `20261208180000_deals1_marchand_deals.verification.sql`.
   Attendu : `0 | 0 | 0 | false | true | true`.
2. **Migration** : coller tout `20261208180000_deals1_marchand_deals.sql` → « Success. No rows returned ».
3. **Vérification APRÈS** : coller les blocs « APRÈS » et « Détail des politiques ».
   Attendu : `1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 2 | 0`, puis 3 politiques
   `marchand_deals_insert/INSERT`, `marchand_deals_select/SELECT`, `marchand_deals_update/UPDATE`, rôles `{authenticated}`.
4. En cas de besoin : `20261208180000_deals1_marchand_deals.rollback.sql` (copie de sauvegarde puis suppression).

### 7.1 bis Éditeur SQL — privilèges par défaut d'anon (§ 8), si Albé le décide (indépendant de D1)
1. **Vérification AVANT** : bloc « AVANT » de `20261208190000_deals1_defauts_anon_tables.verification.sql`.
   Attendu : `DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,TRIGGER,UPDATE | 8 | false | false` (relevé du 08/12).
2. **Migration** : coller tout `20261208190000_deals1_defauts_anon_tables.sql` → succès, avec l'avis « Privilèges par
   défaut de supabase_admin non modifiables par postgres : inchangés ».
3. **Vérification APRÈS** : bloc « APRÈS ». Attendu : `NULL | 8 | true | 1` ; bloc « AMPLEUR » : **identique à l'avant**.
4. En cas de besoin : `…defauts_anon_tables.rollback.sql` (rend les 7 privilèges par défaut à anon).

### 7.2 PowerShell (Windows)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 deals-base-1
git diff --stat mpp-integration-15 deals-base-1

# Copier un fichier SQL dans le presse-papiers (sans changer de branche), accents préservés :
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
git show deals-base-1:supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.verification.sql | Set-Clipboard
git show deals-base-1:supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql | Set-Clipboard
git show deals-base-1:supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.rollback.sql | Set-Clipboard
git show deals-base-1:supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.verification.sql | Set-Clipboard
git show deals-base-1:supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.sql | Set-Clipboard
git show deals-base-1:supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.rollback.sql | Set-Clipboard

# Lancer le test du prototype dans un dossier séparé (ne touche pas la copie de travail) :
git worktree add ..\mimmoza-deals-base-1 deals-base-1
cd ..\mimmoza-deals-base-1
node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBase.test.ts
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-deals-base-1
```
Les bancs SQL (`essai-deals1.sh`, `essai-deals1-anon.sh`) demandent un PostgreSQL jetable (Linux) : ils ne sont pas à
lancer sous Windows.

---

## 8. Privilèges PAR DÉFAUT d'anon sur les futures tables (migration À DÉCIDER, non appliquée)
Fichiers : `supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.sql` (+ `.verification.sql`,
`.rollback.sql`), banc `essai/deals1-anon-socle.sql` + `essai/essai-deals1-anon.sh`.

**Constat (production, lecture seule, 08/12/2026, PostgreSQL 17.6, éditeur SQL = rôle postgres)**
- Défauts des tables de `public` créées par **postgres** : anon = `arwdxtm` → DELETE, INSERT, MAINTAIN, REFERENCES,
  SELECT, TRIGGER, UPDATE (TRUNCATE déjà retiré par la MEP 14).
- Créées par **supabase_admin** : anon = `arwdDxtm` (8 privilèges). `pg_has_role(postgres, supabase_admin) = false` :
  **non modifiable depuis l'éditeur SQL** ; la migration le dit par un avis, sans erreur (comme la MEP 14).
  supabase_admin ne crée dans public que des objets d'extension (PostGIS).
- Séquences (`anon=rwU`) et fonctions (`anon=X`) : **non touchées** (une RPC appelée par une page publique en dépend
  peut-être ; décision séparée si besoin).

**Ce que fait la migration** : instantané des défauts d'anon dans `sauvegardes_securite.deals1_defauts_anon_avant`
(et l'ACL des autres rôles dans `…deals1_defauts_autres_avant`) ; `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN
SCHEMA public REVOKE ALL ON TABLES FROM anon` (+ supabase_admin si permis) ; contrôles (anon vide chez postgres, autres
rôles strictement inchangés), sinon exception et rien n'est gardé. Rejouable.

**Ce qu'elle NE fait PAS : elle ne touche AUCUNE table existante.** Seules les tables, vues et vues matérialisées
créées APRÈS son application naissent sans droit pour anon. authenticated et service_role ne changent pas.
Conséquence à retenir : une future table destinée aux pages publiques (sans connexion) devra porter
`grant select on table public.<table> to anon;` dans sa migration.

**Ampleur actuelle (requête « AMPLEUR » du fichier de vérification, production, 08/12/2026)** — inchangée par la migration :

| Type | Total | anon a ≥ 1 droit | SELECT | INSERT | UPDATE | DELETE | … sans RLS | … RLS sans politique |
|---|---|---|---|---|---|---|---|---|
| tables (`r`) | 271 | **234** | 234 | 227 | 227 | 227 | 1 (`spatial_ref_sys`, PostGIS) | 77 (fermées à tous par RLS) |
| vues (`v`) | 135 | 5 | 5 | 4 | 4 | 4 | — | — |
| vues matérialisées (`m`) | 2 | 0 | 0 | 0 | 0 | 0 | — | — |

Les 5 vues : `geometry_columns`, `geography_columns` (PostGIS, supabase_admin) et `v_market_active_listings`,
`v_apporteur_deals_pool`, `v_billing_catalogue` (toutes `security_invoker` : RLS des tables sous-jacentes appliquée).
Aujourd'hui c'est donc **RLS** qui protège ces 234 tables ; un nettoyage des tables existantes serait un autre lot
(liste table par table des pages publiques qui ont besoin d'anon, puis REVOKE ciblés).

**Banc PostgreSQL 16.15 jetable — 27 OK** (socle : superutilisateur `sup`, `postgres` NON superutilisateur et non
membre de supabase_admin, comme sur Supabase ; défauts de production) : vérification AVANT ; migration ×2 par le rôle
postgres avec l'avis supabase_admin ; vérification APRÈS ; sauvegarde (6 + 7 privilèges en v16, sans MAINTAIN) fermée à
anon / authenticated ; **ampleur identique avant / après** ; table et vue existantes : droits d'anon inchangés ; nouvelle
table et nouvelle vue : aucun droit anon, refus réel (« permission denied for table t_nouvelle ») ; authenticated et
service_role inchangés ; ouverture explicite par `grant select … to anon` possible ; table créée par supabase_admin :
hors de portée (droits anon conservés) ; retour arrière → privilèges par défaut **identiques à l'avant** (comparaison
de l'ACL complète), nouvelle table de nouveau ouverte à anon, tables créées entre-temps restées fermées (documenté),
retour arrière rejouable ; ré-application ; scénario « rôle autorisé sur supabase_admin » (superutilisateur) : les deux
propriétaires fermés, puis retour arrière identique.
La vérification AVANT a aussi été lancée sur la production (SELECT) : `DELETE,INSERT,MAINTAIN,REFERENCES,SELECT,
TRIGGER,UPDATE | 8 | false | false`, conforme.

---

## 9. Récapitulatif pour Codex (autonome)
```
MIMMOZA — DEALS-BASE-1 (08/12/2026) — branche deals-base-1 (depuis mpp-integration-15 = a61e9c5b, 2 commits), NON poussée,
RIEN appliqué en production.
Contexte : les deals de l'espace marchand de biens / investisseur (pipeline, Deal Center, simulation travaux, bilan,
risques) vivent uniquement dans le localStorage, clé « u:<userId>:mimmoza.marchand.snapshot.v1 »
(src/spaces/marchand/shared/marchandSnapshot.store.ts, MarchandSnapshotV1 = deals[] + rentabiliteByDeal,
executionByDeal, sortieByDeal, dueDiligenceByDeal, marcheRisquesByDeal ; id de deal texte « D-<ts>-<alea> »).
Invisibles après déconnexion et sur un autre poste, perdus si les données du site sont effacées ;
purgeCurrentUserStorage() existe (« utile au logout ») mais n'est appelée nulle part : la brancher effacerait les deals.
Livré :
1. supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql (+ .verification.sql, .rollback.sql) :
   table public.marchand_deals, une ligne par deal (user_id défaut auth.uid(), organisation_id, client_deal_id unique
   par user_id, deal jsonb, sections rentabilite/execution/sortie/due_diligence/marche_risques, colonnes générées,
   revision, cree_le/maj_le, maj_client_le, supprime_le/supprime_par). anon : aucun droit ; authenticated :
   SELECT/INSERT/UPDATE ; RLS : propriétaire lit/modifie, membres de l'organisation LISENT seulement, owner/admin
   modifient (D2). Banc 45 OK. À appliquer AVEC le branchement (D1), pas avant.
2. supabase/migrations_a_decider/20261208190000_deals1_defauts_anon_tables.sql (+ .verification.sql, .rollback.sql) :
   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon (+ supabase_admin si
   permis : en production postgres n'en est pas membre → avis, inchangé). Sauvegarde dans
   sauvegardes_securite.deals1_defauts_anon_avant ; rollback rend exactement les privilèges. NE TOUCHE AUCUNE TABLE
   EXISTANTE (production 08/12 : anon a encore un droit sur 234/271 tables et 5/135 vues, protégées par RLS).
   Toute future table publique devra faire « grant select … to anon ». Banc 27 OK. À décider par Albé.
3. Prototype NON BRANCHÉ src/spaces/marchand/shared/marchandDealsBase.ts (interrupteur VITE_DEALS_EN_BASE éteint
   sauf "1") : snapshotVersLignes / dealVersLigne (marche_risques = resumerMarcheRisques : résumé + date, sans
   réponse brute, D7 ; 460 Ko → 3,6 Ko dans le test), lignesVersSnapshot, planReprise, envoyerReprise (lots de 20,
   upsert onConflict "user_id,client_deal_id" ignoreDuplicates). Test 7/7, tsc strict 0 erreur.
4. docs/mon-petit-promoteur/DEALS-BASE-1-etude.md : état des lieux, conception, plan de bascule, décisions, commandes.
Décisions : D1 migration avec le branchement ; D2 membres = lecture seule ; D7 résumé + date seulement.
Défauts retenus à confirmer à DEALS-BASE-2 : D3 le plus récent gagne + copie + avis ; D4 pas de purge ; D5 import
manuel de la clé nue ; D6 premium dans deal pour l'instant ; D8 due diligence et investisseur ensuite.
DEALS-BASE-2 (APRÈS fusion de BILAN-INDICES-5, qui modifie marchandSnapshot.store.ts) — PRIORITÉ 1 : aucune perte à la
déconnexion (reprise dès la connexion, file d'attente envoyée avant signOut, jamais de purge de données non
confirmées, aucune écriture sans compte). Puis : synchro dans writeSnapshot() (localStorage = cache, file par
deal/section, lecture à l'ouverture, fusion par section avec revision), dealUnlock.ts par le module, badge hors ligne,
marchand_deals dans delete-account-v1, appliquer la migration 1 (éditeur SQL, vérification AVANT puis APRÈS :
1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 2 | 0).
Ne pas toucher : copilot-chat, branches banque-*. Migrations à la main dans l'éditeur SQL, jamais db push.
```
