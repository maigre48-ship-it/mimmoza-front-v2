# DEALS-BASE-3 — Deals marchand en base : import de l'ancienne clé nue (D5), suppression de compte, pagination

Agent : DEALS-BASE-3 — 09/12/2026. Branche **`deals-base-3`**, partie de `mpp-integration-17` = ab40fb50, **un commit**,
NON poussée. Références : `DEALS-BASE-1-etude.md` (étude), `DEALS-BASE-2-journal.md` (branchement, § 5 « Limites »).

**Rien n'est appliqué** : aucune migration, aucune écriture en base, aucun déploiement, aucun push, aucun paquet installé,
**aucun test existant modifié**. Base de production : deux lectures seulement (catalogues `pg_*`, § 3.2). Non touchés :
`supabase/functions/copilot-chat`, `macro-rates-refresh-v1`, branches `banque-*`, copies de travail ; ni les fichiers en
CRLF / avec BOM (`marchandSnapshot.store.ts`, `dealUnlock.ts`, `userScopedStorage.ts`, `ComptePage.tsx`,
`DealCenterPage.tsx`, `AppShell.tsx`) : aucun besoin d'y toucher.

**Interrupteur `VITE_DEALS_EN_BASE` ÉTEINT (défaut) = comportement strictement identique** : tout le code nouveau du site
vit dans le moteur et le branchement, qui ne démarrent pas si l'interrupteur est éteint ; vérifié par un test (§ 5.2).
La fonction Edge `delete-account-v1` n'est pas derrière l'interrupteur, mais elle ne change rien tant que la migration
`marchand_deals` n'est pas appliquée (table absente → étape sautée, testé).

---

## 1. Ce que fait la branche

| Fichier | Rôle |
|---|---|
| `src/spaces/marchand/shared/marchandDealsSync.ts` | **pagination** (`lireParPages`, reprise + lecture), **D5** (proposition / import / refus / confirmation de la clé nue), lecture de la base traitée **en mémoire** (coût linéaire au lieu de quadratique) |
| `src/spaces/marchand/shared/marchandDealsSync.branchement.ts` | 4 fonctions D5 pour l'écran ; ne font rien si l'interrupteur est éteint |
| `src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx` | bandeau « Importer N deals trouvés sur ce navigateur ? » : **Importer** / **Plus tard** / **Ne plus proposer** |
| `supabase/functions/delete-account-v1/marchandDeals.ts` (NOUVEAU) | anonymisation de `supprime_par` (la seule trace que la cascade ne couvre pas) |
| `supabase/functions/delete-account-v1/index.ts` | appelle l'anonymisation AVANT `auth.admin.deleteUser` |
| `src/spaces/marchand/shared/marchandDealsBase3.test.ts` (NOUVEAU) | 7 tests : pagination (dont **2 500 deals simulés**), D5 |
| `src/spaces/marchand/shared/marchandDealsBase3Branchement.test.ts` (NOUVEAU) | 2 tests avec le VRAI store : **éteint = identique**, D5 de bout en bout |
| `supabase/functions/delete-account-v1/marchandDeals.test.ts` (NOUVEAU) | 4 tests : cascade prouvée par lecture du SQL, anonymisation, table absente, ordre dans `index.ts` |

Fins de ligne : les 4 fichiers existants modifiés sont en LF (sans BOM) et le restent.

---

## 2. Point 1 — D5 : ancienne clé « nue » `mimmoza.marchand.snapshot.v1`

### 2.1 Décision (défaut de l'étude appliqué) et raisons
- **Proposition, jamais d'import automatique.** On ne sait pas à quel compte appartient une clé écrite sans compte
  (navigateur partagé, ancien compte, essai…) : l'utilisateur seul peut le dire. À l'ouverture de session (interrupteur
  allumé), si la clé nue contient des deals absents du compte, l'indicateur affiche « Importer N deals trouvés sur ce
  navigateur ? ».
- **Aucune suppression de la clé nue avant confirmation de la base.** Après l'import, la clé nue n'est retirée que
  lorsque la base contient TOUS les deals importés (lecture paginée des `client_deal_id` du compte), et seulement
  APRÈS une copie de son texte brut dans `u:<id>:mimmoza.marchand.snapshot.v1.nu-importe` (relue pour vérifier ; copie
  protégée de toute purge). Échec réseau, table absente, quota : la clé nue reste, la confirmation est retentée à la
  session suivante.
- **Un import fait ne se reproduit pas.** Repère par compte `u:<id>:mimmoza.marchand.deals.import-nu.v1`
  (`en_cours` / `fait` / `refuse` + empreinte du texte brut + ids) : pendant `en_cours`, aucune nouvelle proposition ;
  `fait` ou `refuse` pour le même contenu, plus de proposition. Repère navigateur `mimmoza.marchand.snapshot.v1.import-nu`
  (sans préfixe) : un AUTRE compte du même navigateur ne se voit pas proposer des deals qu'un compte est en train
  d'importer. Insertion en `INSERT … ON CONFLICT DO NOTHING` : rejouer ne crée jamais de doublon.

### 2.2 Choix de détail
| N° | Choix | Raison |
|---|---|---|
| B1 | Sont proposés les deals valides (id, titre, statut) de la clé nue dont l'id n'existe pas déjà chez le compte | même id = même deal (`D-<horodatage>-<aléa>`) ; jamais d'écrasement d'un deal du compte |
| B2 | Le cache reçoit les sections COMPLÈTES (marché / risques complet) ; la base reçoit le résumé D7 | comme la reprise DEALS-BASE-2 |
| B3 | « Plus tard » = masqué jusqu'à la prochaine connexion ; « Ne plus proposer » = repère `refuse` pour CE contenu | la clé nue reste intacte dans les deux cas ; un contenu différent (nouveaux deals écrits pendant une période éteinte) est reproposé |
| B4 | Import impossible hors ligne (message) | la confirmation par la base est la condition du retrait |
| B5 | Si l'insertion échoue, les deals restent dans le compte (cache) et partent par la file normale ; confirmation à la session suivante | aucune perte ; pas de retour arrière du cache qui ferait « disparaître » les deals importés |
| B6 | Confirmation : un deal importé puis supprimé ici avant d'atteindre la base compte comme « réglé » | sinon la clé nue ne serait jamais retirée et resterait « en cours » à vie |
| B7 | La proposition est calculée une fois par session (pas à chaque mise à jour du statut) | la clé nue peut peser plusieurs centaines de Ko |

### 2.3 AVANT / APRÈS (extraits)
`marchandDealsSync.ts` — statut :

AVANT :
```ts
    else if (erreurs > 0) etat = "erreur";
    return { etat, enAttente, erreurs, conflitsNonVus, derniereErreur };
```
APRÈS :
```ts
    else if (erreurs > 0) etat = "erreur";
    const importNu = propositionNu && !propositionNuMasquee ? propositionNu.n : 0;
    return { etat, enAttente, erreurs, conflitsNonVus, derniereErreur, ...(importNu > 0 ? { importNu } : {}) };
```
`marchandDealsSync.ts` — ouverture de session :

AVANT :
```ts
      rapport.lecture = await rafraichir();
      await vider();
    } catch (ex) {
      derniereErreur = ex instanceof Error ? ex.message : String(ex);
    }
    rapport.restant = Object.keys(lireFile(u)).length;
```
APRÈS :
```ts
      rapport.lecture = await rafraichir();
      await vider();
      // DEALS-BASE-3 (D5) : import de la clé nue resté à confirmer, puis proposition (jamais d'import automatique).
      if (uid === u && lire<RepereImportNu | null>(u, CLE_IMPORT_NU, null)?.etat === "en_cours") await finaliserImportNu(u);
    } catch (ex) {
      derniereErreur = ex instanceof Error ? ex.message : String(ex);
    }
    if (uid === u) {
      propositionNuMasquee = false;
      propositionNu = calculerPropositionNu(u);
    }
    rapport.restant = Object.keys(lireFile(u)).length;
```
`marchandDealsSync.ts` — protection contre la purge :

AVANT :
```ts
    if (base === CLE_CONFLITS || base === CLE_RETIRES || base === CLE_SAUVEGARDE) return true;
```
APRÈS :
```ts
    if (base === CLE_CONFLITS || base === CLE_RETIRES || base === CLE_SAUVEGARDE || base === CLE_COPIE_NU) return true;
```
Ajouts (nouveaux, rien de remplacé) : constantes `CLE_IMPORT_NU`, `CLE_COPIE_NU`, `CLE_IMPORT_NU_NAVIGATEUR`, types
`RepereImportNu`, `ResultatImportNu`, champ facultatif `StatutSynchro.importNu`, fonctions internes `lireNu`,
`candidatsNu`, `calculerPropositionNu`, `importerNu`, `finaliserImportNu`, `masquerImportNu`, `refuserImportNu`,
`propositionImportNu` (exposées par le moteur), `arreter()` oublie la proposition.

`marchandDealsSync.branchement.ts` — AVANT : (rien après `marquerConflitsDealsVus`). APRÈS : quatre fonctions
`propositionImportDealsNavigateur()`, `importerDealsNavigateur()`, `masquerImportDealsNavigateur()`,
`refuserImportDealsNavigateur()` — toutes `synchro ? … : null` / `synchro?.…` (éteint : rien).

`IndicateurSynchroDeals.tsx` :

AVANT :
```tsx
  if (!message && conflits === 0) return null;
```
APRÈS :
```tsx
  const importNu = statut?.importNu ?? 0;
  if (!message && conflits === 0 && importNu === 0 && !resultatImport) return null;
```
+ un bloc bleu « Importer N deal(s) trouvé(s) sur ce navigateur ? — Enregistré(s) ici avant la connexion à un compte ;
ils seront ajoutés au vôtre. » avec **Importer** / **Plus tard** / **Ne plus proposer**, puis un message de résultat
(8 s). Le `if (!actif) return null;` du début est inchangé.

---

## 3. Point 2 — Suppression de compte (`delete-account-v1`)

### 3.1 Lecture du code
- `delete-account-v1/index.ts` : vérifie le jeton, supprime les lignes du compte dans 43 tables (`DELETE_TARGETS`, clé
  de service ; une erreur sur une table → 500 et le compte n'est PAS supprimé), puis `auth.admin.deleteUser(userId)`.
  `deleteUser(id)` sans second argument = suppression **définitive** (`shouldSoftDelete = false`) : la ligne de
  `auth.users` est supprimée, donc les clés étrangères `on delete cascade` jouent.
- Migration `20261208180000_deals1_marchand_deals.sql` :
  `user_id uuid not null default auth.uid() references auth.users (id) on delete cascade` → **toutes les lignes du
  compte partent avec lui**. C'est la seule référence à `auth.users` dans la table. `organisation_id … on delete set
  null` (organisation supprimée : deals gardés, partage retiré).
- **Ce que la cascade NE couvre PAS** : `supprime_par uuid null` n'a pas de clé étrangère. Quand un owner / admin
  d'organisation supprime (logiquement) le deal partagé d'un AUTRE compte, son id reste dans `supprime_par` de cette
  ligne, qui n'est pas la sienne : après suppression de son compte, cet id resterait. On ne peut pas le vider :
  `marchand_deals_suppression_ck` exige `(supprime_le is null) = (supprime_par is null)`.

### 3.2 Lecture de la production (SELECT sur catalogues, 09/12/2026)
- `public.marchand_deals` : **absente** (migration non appliquée) → l'ajout ne doit jamais faire échouer la suppression
  de compte quand la table manque.
- 90 clés étrangères de `public` vers `auth.users`, dont 61 en cascade ; certaines sont « no action » (ex. `projects`),
  d'où la liste `DELETE_TARGETS`. Déclencheur sur `auth.users` : `on_auth_user_created_credits` (création seulement).
- Rôle `authenticator` : `session_preload_libraries = supautils, safeupdate` (UPDATE sans WHERE refusé) — l'anonymisation
  a un WHERE.

### 3.3 Décision et raisons
- **Lignes du compte : la cascade suffit** (prouvée par lecture du SQL et vérifiée par un test qui lit la migration).
  `marchand_deals` n'est **volontairement PAS** ajoutée à `DELETE_TARGETS` : avant la migration, la table absente
  renverrait une erreur et **toute suppression de compte échouerait** (500) ; et la cascade fait déjà le travail.
- **Trace `supprime_par` sur les deals d'autres comptes : anonymisée** par `delete-account-v1`, juste avant
  `deleteUser` : `update marchand_deals set supprime_par = '00000000-0000-0000-0000-000000000000' where supprime_par =
  <compte> and user_id <> <compte>` (uuid nul = « supprimé par un compte qui n'existe plus »). Le déclencheur garde
  cette valeur (clé de service : `auth.uid()` nul, `supprime_le` déjà posé), la contrainte reste vraie, le deal reste
  supprimé logiquement. Table absente (`PGRST205` / `42P01`) → étape sautée. Autre erreur → 500, compte NON supprimé
  (même règle que les 43 tables).

### 3.4 AVANT / APRÈS — `supabase/functions/delete-account-v1/index.ts`
AVANT :
```ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
```
APRÈS :
```ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { anonymiserMarchandDeals, type ClientAnonymisation } from "./marchandDeals.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
```
AVANT :
```ts
    deletedFrom.push(`${target.table}.${target.column}`);
  }

  const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(
```
APRÈS :
```ts
    deletedFrom.push(`${target.table}.${target.column}`);
  }

  // DEALS-BASE-3 : public.marchand_deals. Les deals DU compte partent en cascade avec auth.users (on delete cascade) ;
  // ici, seule la trace « supprime_par » laissée sur les deals d'AUTRES comptes est anonymisée. Table absente
  // (migration non appliquée) : rien à faire.
  const anonymisation = await anonymiserMarchandDeals(
    adminClient as unknown as ClientAnonymisation,
    userId,
  );

  if (!anonymisation.ok) {
    return jsonResponse(
      {
        error: "delete_user_data_failed",
        table: "marchand_deals",
      },
      500,
    );
  }

  const { error: deleteAuthError } = await adminClient.auth.admin.deleteUser(
```
La réponse en cas de succès (`{ success, deletedFrom }`) ne change pas.

### 3.5 Vérification SQL (après application de la migration ; SELECT seulement, éditeur SQL)
```sql
-- (a) la clé étrangère user_id → auth.users est bien en cascade : attendu « c »
select conname, confdeltype from pg_constraint
 where conrelid = 'public.marchand_deals'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass;
-- (b) après une suppression de compte <id> : attendu 0 | 0
select count(*) filter (where user_id = '<id>') as lignes_du_compte,
       count(*) filter (where supprime_par = '<id>') as traces_supprime_par
  from public.marchand_deals;
```

---

## 4. Point 3 — Pagination au-delà de 1 000 lignes

### 4.1 Constat (code DEALS-BASE-2)
`rafraichir()` (`select(COLONNES_LUES)`) et `reprise()` (`select(…).eq("user_id", u)`) lisaient en une requête.
PostgREST plafonne la réponse (« Max rows », 1 000 par défaut sur Supabase) **sans erreur** : au-delà, la reprise
croyait absents les deals suivants (réinsérés en DO NOTHING, sans dégât) et ne voyait pas leur suppression en base ;
la lecture ignorait leurs mises à jour, suppressions et nouveaux deals ; les deals locaux correspondants étaient remis
en file (trafic inutile, coût quadratique). Le test « AVANT » le reproduit (1 100 deals : 100 pris pour absents).

### 4.2 Décision
- `lireParPages()` : tri stable `order("id")` (clé primaire), pages par `range(début, fin)`, page suivante à partir du
  nombre de lignes **réellement reçues**, arrêt sur une page incomplète, garde-fou de 200 pages. Une erreur sur une page
  = erreur de toute la lecture (jamais de résultat partiel : la reprise / la lecture repassent plus tard, comme pour une
  panne réseau).
- **Pages de 500** (`TAILLE_PAGE_LECTURE`) : doit rester ≤ « Max rows » (sinon l'arrêt sur page incomplète serait faux) ;
  500 laisse de la marge si le réglage est abaissé et limite le poids d'une réponse (sections jsonb, `statement_timeout`
  de 8 s pour `authenticated`). « Max rows » ne se lit pas en SQL : Dashboard → Project Settings → API → « Max rows »
  (doit rester ≥ 500).
- Utilisée par la reprise, la lecture, et la confirmation D5. Les lectures d'UNE ligne (`lireLigne`) ne changent pas.
- Client sans `order` / `range` (faux clients des tests DEALS-BASE-2) : une lecture, comme avant — les 15 + 4 tests
  existants passent sans modification. supabase-js a toujours `order` et `range`.
- **Performance** : la lecture de la base relisait et réécrivait cache, file et état connu À CHAQUE ligne (coût
  quadratique : le test de 2 500 deals prenait plus d'une minute). Elle travaille maintenant sur une copie en mémoire,
  écrite une fois à la fin, avec exactement la même logique ligne par ligne (aucune attente dans la boucle, donc aucun
  entrelacement possible). 2 500 deals : ≈ 1 s dans la VM.

### 4.3 AVANT / APRÈS
`rafraichir()` — requête :

AVANT :
```ts
    const { data, error } = await deps.client.from(TABLE_MARCHAND_DEALS).select(COLONNES_LUES);
```
APRÈS :
```ts
    // DEALS-BASE-3 : par pages (au-delà de 1 000 lignes, PostgREST tronquerait la réponse).
    const { data, error } = await lireParPages(() => deps.client.from(TABLE_MARCHAND_DEALS).select(COLONNES_LUES));
```
`reprise()` — requête :

AVANT :
```ts
    const { data, error } = await deps.client
      .from(TABLE_MARCHAND_DEALS)
      .select("client_deal_id,maj_client_le,supprime_le")
      .eq("user_id", u);
```
APRÈS :
```ts
    const { data, error } = await lireParPages(() =>
      deps.client.from(TABLE_MARCHAND_DEALS).select("client_deal_id,maj_client_le,supprime_le").eq("user_id", u),
    );
```
`rafraichir()` — boucle :

AVANT :
```ts
    for (const [id, l] of parId) {
      const f = lireFile(u);
      const snap = cacheDe(u);
      if (!snap) return rapport;
      …
          appliquerSuppressionDistante(u, id, "supprimé en base (autre poste)");
      …
        deps.appliquerCache(copie);
        const etats = lireEtats(u);
        …
        ecrireEtats(u, etats);
      …
      const r = integrerLigne(u, id, l);
      rapport.conflits += r?.conflits.length ?? 0;
    }
```
APRÈS :
```ts
    const snap = cloner(snap0);
    const f = lireFile(u);
    const etats = lireEtats(u);
    … // même logique ligne par ligne, sur snap / f / etats en mémoire (suppression distante copiée dans « retires »,
      // nouveau deal posé, « rien de neuf », fusion fusionnerDeal + conflits)
    for (const r of retiresLus) ajouterRetire(u, r);
    if (cacheChange) deps.appliquerCache(snap);
    if (etatsChange) ecrireEtats(u, etats);
    if (fileChange) ecrireFile(u, f);
    ajouterConflits(u, conflitsLus);
```
(Type `RequeteLecture` : `order?` et `range?` ajoutés, facultatifs.)

---

## 5. Tests

### 5.1 Nouveaux — **13 / 13**
- `marchandDealsBase3.test.ts` — **7/7** : `lireParPages` sur 2 500 lignes (6 pages de 500 ; 3 pages de 1 000 ; page
  vide finale quand la dernière est pleine ; panne à la 2e page → erreur, aucun résultat partiel ; client sans range →
  tronqué à 1 000) ; **session avec 2 500 deals simulés** (faux PostgREST plafonné à 1 000) : reprise de 2 500 deals,
  lecture de 2 500 lignes, puis suppression ailleurs d'un deal au-delà de la 1 000e ligne et création d'un nouveau →
  reprise `aInserer 0` et `supprimesEnBase 1`, lecture `2 501` lignes, deal retiré, nouveau deal présent, aucun
  doublon ; « AVANT » (client tronqué) ; D5 : proposition sans import automatique, « Plus tard », « Ne plus proposer »,
  contenu différent reproposé ; import confirmé → copie puis retrait de la clé nue, rien de reproduit même si la clé
  nue réapparaît ; hors ligne / table absente → clé nue gardée, `en_cours`, autre compte sans proposition,
  confirmation et retrait à la session suivante ; clé nue illisible / vide → rien.
- `marchandDealsBase3Branchement.test.ts` — **2/2**, avec le VRAI store : **éteint = identique** (sans compte, écriture
  et lecture de la clé nue comme avant ; avec compte, clé nue ni lue ni touchée ; branchement non démarré ; fonctions
  D5 sans effet ; indicateur rendu vide ; **localStorage identique octet pour octet** avant / après ; **zéro appel
  Supabase**) ; allumé : deals écrits sans compte (éteint) → connexion → proposition (rien d'importé, rien en base) →
  Importer → deals dans le store et en base, clé nue retirée après confirmation, copie et repère `fait` ; une
  modification suivante part par la file.
- `supabase/functions/delete-account-v1/marchandDeals.test.ts` — **4/4** : cascade prouvée par lecture du SQL de la
  migration (`on delete cascade`, une seule référence à `auth.users`, `supprime_par` sans clé étrangère, contrainte,
  déclencheur) ; anonymisation (seule la ligne d'un autre compte supprimée par le compte est touchée, puis cascade →
  plus aucune trace) ; table absente (`PGRST205`, `42P01`) → continue, autre erreur → arrêt ; `index.ts` :
  anonymisation après les 43 tables, avant `deleteUser`, 500 en cas d'échec, `marchand_deals` absente de `DELETE_TARGETS`.

### 5.2 Existants (non modifiés)
`marchandDealsSync.test.ts` 15/15, `marchandDealsBranchement.test.ts` 4/4 (dont « interrupteur ÉTEINT : comportement
identique »), `marchandDealsBase.test.ts` 7/7. Lot `src/spaces/marchand`, `src/lib`, `src/components` (72 fichiers,
nouveaux compris) : **542 / 542**.

### 5.3 Types
`tsc --noEmit` strict (tsconfig.app.json + types node) sur les fichiers modifiés et nouveaux, `AppShell.tsx` et les
deux fichiers de tests DEALS-BASE-2 : **0 erreur**. `delete-account-v1/index.ts` (imports Deno par URL) non vérifié par
tsc ; `marchandDeals.ts` l'est. `npm test` complet, `tsc` complet et ESLint : à lancer sous Windows (§ 6).

---

## 6. Commandes PowerShell (Windows)

### 6.1 Voir la branche
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 deals-base-3
git diff --stat mpp-integration-17 deals-base-3
```

### 6.2 Dossier séparé, tests, types, lint
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-deals-base-3 deals-base-3
cd ..\mimmoza-deals-base-3
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsBase3.test.ts src/spaces/marchand/shared/marchandDealsBase3Branchement.test.ts src/spaces/marchand/shared/marchandDealsSync.test.ts src/spaces/marchand/shared/marchandDealsBranchement.test.ts src/spaces/marchand/shared/marchandDealsBase.test.ts
node --test supabase/functions/delete-account-v1/marchandDeals.test.ts
npm test
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/spaces/marchand/shared/marchandDealsSync.ts src/spaces/marchand/shared/marchandDealsSync.branchement.ts src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx
```

### 6.3 Nettoyage
```powershell
cd C:\Users\maigr\Dev\mimmoza-deals-base-3
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-deals-base-3
```
(`cmd /c rmdir` retire la jonction sans toucher au `node_modules` du dépôt principal ; pas de `Remove-Item -Recurse`.)

### 6.4 Fusion (quand Albé le décide)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git switch mpp-integration-17
git merge --no-ff deals-base-3
```

### 6.5 Fonction à redéployer : `delete-account-v1` (une seule)
Sans risque AVANT la migration (table absente → étape sautée). Depuis la copie de travail fusionnée :
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
npx supabase functions deploy delete-account-v1 --project-ref fwvrqngbafqdaekbdfnm
```
Contrôle : Dashboard → Edge Functions → `delete-account-v1` → nouvelle version ; un compte d'essai supprimé depuis
« Mon compte » doit toujours renvoyer `success: true`. Le site (front) se redéploie comme d'habitude (Vercel) ; rien à
faire pour l'interrupteur, qui reste éteint.

### 6.6 Essais dans un vrai navigateur (interrupteur allumé en local, APRÈS la migration)
1. D5 : interrupteur éteint, déconnecté → créer 2 deals (clé nue) → allumer (`$env:VITE_DEALS_EN_BASE = "1"`,
   `npm run dev`) → se connecter : bandeau « Importer 2 deals trouvés sur ce navigateur ? » → « Plus tard » : disparaît,
   revient à la reconnexion → « Importer » : les 2 deals apparaissent ; F12 → Application → Local Storage : la clé nue
   `mimmoza.marchand.snapshot.v1` a disparu, `u:<id>:mimmoza.marchand.snapshot.v1.nu-importe` existe ; reconnexion :
   plus de bandeau. Variante : DevTools → Offline au moment d'« Importer » → message, clé nue gardée.
2. Suppression de compte (compte d'essai) : requête § 3.5 (b) → `0 | 0`.
3. Pagination : non réalisable à la main (2 500 deals) ; couverte par le test.

---

## 7. Limites connues
- Pages de 500 : si « Max rows » est abaissé SOUS 500 dans le Dashboard, la lecture s'arrêterait après la 1re page →
  garder « Max rows » ≥ 500 (défaut 1 000).
- Pagination par décalage : un deal inséré ou supprimé PENDANT la lecture peut décaler une page (une ligne lue deux fois
  — sans effet, dédoublonnée — ou manquée — rattrapée à la lecture suivante ; la reprise est en DO NOTHING).
- L'envoi de la file (`vider()`) relit encore cache et file à chaque entrée : rapide pour une file de quelques dizaines
  d'entrées, lent pour des milliers (cas d'un import D5 de centaines de deals qui échouerait en base, puis repartirait
  par la file). À optimiser si besoin.
- D5 : un compte qui laisse un import `en_cours` sans jamais le confirmer bloque la proposition pour les autres comptes
  de ce navigateur (aucune perte : la clé nue reste).
- La copie `…nu-importe` n'a pas de durée de garde (gardée indéfiniment, comme les copies `retires` / `conflits`).
- Restes DEALS-BASE-2 non traités ici : due diligence / investisseur (D8), déblocage premium côté serveur (D6),
  `useMarchandSnapshotTick` et les clés préfixées.

---

## 8. Récapitulatif pour Codex (autonome)
```
MIMMOZA — DEALS-BASE-3 (09/12/2026) — branche deals-base-3 (depuis mpp-integration-17 = ab40fb50, 1 commit), NON poussée,
RIEN appliqué en base, rien déployé, aucun test existant modifié.
Contexte : deals marchand (localStorage u:<userId>:mimmoza.marchand.snapshot.v1) synchronisés avec public.marchand_deals
(migration À DÉCIDER supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql, non appliquée) par
src/spaces/marchand/shared/marchandDealsSync.ts (moteur injecté) + marchandDealsSync.branchement.ts, derrière
VITE_DEALS_EN_BASE (« 1 » allume ; ÉTEINT par défaut = comportement strictement identique, testé).
Livré :
1. D5 (ancienne clé NUE « mimmoza.marchand.snapshot.v1 », écrite sans compte) : à l'ouverture de session, si elle contient
   des deals valides absents du compte, l'indicateur (ui/IndicateurSynchroDeals.tsx) propose « Importer N deals trouvés
   sur ce navigateur ? » [Importer | Plus tard | Ne plus proposer]. Jamais d'import automatique. Import = deals ajoutés
   au cache (sections complètes) + INSERT … ON CONFLICT DO NOTHING ; la clé nue n'est retirée qu'APRÈS confirmation de
   la base (tous les ids présents, lecture paginée) ET copie relue dans u:<id>:mimmoza.marchand.snapshot.v1.nu-importe
   (protégée de la purge). Repères : u:<id>:mimmoza.marchand.deals.import-nu.v1 {etat en_cours|fait|refuse, empreinte
   du texte brut, ids} et mimmoza.marchand.snapshot.v1.import-nu (navigateur : un autre compte ne réimporte pas).
   Un import fait ne se reproduit pas ; un échec garde la clé nue et la confirmation est retentée à la session suivante.
2. Suppression de compte : les lignes du compte partent EN CASCADE (user_id … references auth.users on delete cascade ;
   auth.admin.deleteUser = suppression définitive). marchand_deals volontairement PAS dans DELETE_TARGETS (table absente
   avant migration → toute suppression de compte échouerait). Seule trace hors cascade : supprime_par (sans FK) sur les
   deals d'AUTRES comptes supprimés logiquement par le compte → supabase/functions/delete-account-v1/marchandDeals.ts
   anonymiserMarchandDeals() : supprime_par = uuid nul where supprime_par = compte and user_id <> compte, appelé dans
   index.ts avant deleteUser ; table absente (PGRST205/42P01) → sauté ; autre erreur → 500. À REDÉPLOYER :
   npx supabase functions deploy delete-account-v1 --project-ref fwvrqngbafqdaekbdfnm (sans risque avant la migration).
3. Pagination : lireParPages() (order("id") + range, pages de 500 ≤ « Max rows » 1 000, arrêt sur page incomplète,
   erreur d'une page = erreur de toute la lecture) dans la reprise, la lecture de la base et la confirmation D5.
   La lecture de la base travaille désormais en mémoire (une écriture du cache / de la file / de l'état à la fin) :
   2 500 deals ≈ 1 s au lieu de > 1 min.
Tests : marchandDealsBase3.test.ts 7/7 (dont 2 500 deals simulés, faux PostgREST plafonné à 1 000),
marchandDealsBase3Branchement.test.ts 2/2 (vrai store : éteint = localStorage identique octet pour octet, zéro appel
Supabase ; D5 de bout en bout), delete-account-v1/marchandDeals.test.ts 4/4 (cascade prouvée par lecture du SQL) ;
existants DEALS-BASE-1/2 26/26 ; lot marchand+lib+components 542/542 ; tsc strict 0 erreur sur les fichiers touchés.
À faire par Albé : npm test / tsc / eslint sous Windows ; garder « Max rows » ≥ 500 (Dashboard → API) ; après la
migration, vérification § 3.5 du journal (confdeltype « c », 0 | 0 après une suppression de compte d'essai).
Ne pas toucher : supabase/functions/copilot-chat, macro-rates-refresh-v1, branches banque-*. Migrations à la main dans
l'éditeur SQL, jamais db push.
```
