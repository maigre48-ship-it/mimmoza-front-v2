# SECU-APPORTEUR-1 — Fermeture de la faille `apporteur_deals` (12/12/2026)

Branche `secu-apporteur-1`, créée sur `1333ad25` (origin/main = production). **Rien n'est appliqué, rien n'est poussé, rien n'est déployé.**

## 1. La faille (relevée en lecture seule le 12/12/2026, PostgreSQL 17.6)

| Objet | Définition actuelle | Conséquence |
|---|---|---|
| `apporteur_deals_select` (authenticated) | `(auth.uid() = user_id) OR (auth.uid() = transmis_a) OR (status = 'depose')` | Tout compte connecté lit **en direct** (`from('apporteur_deals')`) les deals déposés des autres : nom, e-mail, téléphone de l'apporteur, adresse, commentaire — ce que `debloquer_apporteur_deal` fait payer en jetons. |
| `apporteur_deals_update` (authenticated) | USING identique (avec `status = 'depose'`) ; WITH CHECK `(auth.uid() = user_id) OR (auth.uid() = transmis_a)` | Tout compte peut se poser en `transmis_a` d'un deal déposé d'autrui (prise en charge **sans payer**, puis lecture complète et réécriture de prix / commission). |
| `project_unlocks.own_unlocks_insert` (public) | INSERT WITH CHECK `auth.uid() = user_id` | Tout compte peut s'insérer un déverrouillage de projet gratuit. Le navigateur n'insère **jamais** dans cette table (seule lecture : `src/lib/billing/projectUnlock.ts` l. 92 ; l'écriture se fait par `unlock_project`, SECURITY DEFINER). |
| `v_apporteur_deals_pool` | `security_invoker=true`, anon et authenticated : `arwdxtm` | La vue du pool **dépend** de la clause `status='depose'` de la politique SELECT pour montrer les deals libres ; son propre WHERE filtre déjà par `auth.uid()`, `deal_unlocks` et réservation, et masque les coordonnées tant que le deal n'est pas débloqué. |

État des données (comptes seulement) : 8 deals — 1 `depose` libre, 2 `en_etude`, 3 `qualifie`, 1 `transmis_promoteur` (ancien code, `transmis_a` sans réservation), 1 `refuse`.

## 2. Cartographie des parcours (site 1333ad25)

| # | Parcours | Code | Accès base | Qui / statut | Si on retire `status='depose'` |
|---|---|---|---|---|---|
| A1 | Apporteur : déposer | `DeposerPage.tsx` l. 78 → `createApporteurDeal` | INSERT table (politique INSERT `user_id = moi`) | apporteur, `depose` | Rien (politique INSERT non modifiée). |
| A2 | Apporteur : lister ses deals | `apporteur/pages/Dashboard.tsx` l. 370 → `listMesApporteurDeals` | SELECT table `eq(user_id, moi)` | propriétaire | Rien. |
| A3 | Apporteur : modifier | `apporteur/pages/Dashboard.tsx` l. 152 → `updateApporteurDeal` (adresse, commune, type, surface, prix, commentaire) | UPDATE table | propriétaire, tout statut | Rien (clause `user_id`). |
| A4 | Apporteur : supprimer | `apporteur/pages/Dashboard.tsx` l. 392 → `deleteApporteurDeal` | DELETE table (politique DELETE non modifiée) | propriétaire | Rien. |
| A5 | Compteurs | `countApporteurDealsByStatus` | SELECT table | — | **Fonction appelée nulle part.** Elle ne comptera plus que ses deals + ceux reçus (c'était faux avant : elle comptait aussi les `depose` d'autrui). |
| A6 | Migration localStorage | `migrateLegacyApporteurDeals` | INSERT table | propriétaire | Rien. |
| P1 | Promoteur : voir le pool | `OpportunitesApporteursPage.tsx` l. 275 → `listDealsOuverts` ; `NouvelleOpportunitePage.tsx` l. 115/156 → `getPoolDeal` | SELECT **vue** `v_apporteur_deals_pool` | tout promoteur | **CASSÉ** si la vue reste `security_invoker=true` (le deal libre `depose` disparaît du pool). → la vue passe en droits du propriétaire. |
| P2 | Promoteur : débloquer / réserver (30 j) | `debloquerDeal` → rpc `debloquer_apporteur_deal` | SECURITY DEFINER : débit jetons, `deal_unlocks`, `reserve_par`, `reserve_jusqu_a`, `status depose→en_etude`, `transmis_a = coalesce(transmis_a, moi)` | promoteur | Rien (la fonction ignore la RLS). Il n'existe **aucune** autre fonction de réservation : la réservation est posée par le déblocage. |
| P3 | Promoteur : créer l'opportunité depuis un deal (« Qualifier → ») | `NouvelleOpportunitePage.tsx` l. 205-210 : `debloquerDeal` puis `updateApporteurDeal(status 'qualifie', promoteurStudyId)` | UPDATE table en tant que `transmis_a` | promoteur destinataire, `en_etude` | Rien à l'étape 1 (clause `transmis_a`). **Cassé à l'étape 2** → passe par `rattacher_etude_apporteur_deal(…, qualifier=true)`. |
| P4 | Promoteur : rattacher une étude depuis son tableau de bord | `promoteur/pages/Dashboard.tsx` l. 475 `listApporteurDeals(status ∈ en_etude/qualifie/transmis_promoteur)` puis l. 558 `updateApporteurDeal(promoteurStudyId)` | SELECT + UPDATE table en tant que `transmis_a` | promoteur destinataire | Lecture : rien (ces statuts ne sont jamais `depose`). Écriture : rien à l'étape 1, **cassé à l'étape 2** → `rattacher_etude_apporteur_deal`. |
| P5 | Promoteur : refuser | `OpportunitesApporteursPage.tsx` l. 319 → `refuserDeal` → `updateApporteurDeal(status 'refuse')` | UPDATE table | promoteur | **Déjà cassé aujourd'hui pour un deal non débloqué** : USING passe (`depose`) mais WITH CHECK échoue (ni propriétaire ni destinataire) → erreur RLS 42501. Ne fonctionne que sur un deal débloqué (destinataire). → `refuser_apporteur_deal`, et bouton « Refuser » affiché seulement sur les deals débloqués. |
| P6 | Pré-remplissage par `?dealId=` | `useApporteurDealPrefill.ts` → `getApporteurDeal` | SELECT table | — | **Hook importé nulle part.** |
| — | `transmettreApporteurDeal` | store | UPDATE table | — | **Appelée nulle part.** |
| — | Edge Functions, copilot-chat | — | — | — | Aucune référence à `apporteur_deals` / `deal_unlocks` dans `supabase/functions`. |

## 3. Solution

### 3.1 Pool : vue en droits du propriétaire (choix retenu) plutôt qu'une fonction
`alter view v_apporteur_deals_pool set (security_invoker = false, security_barrier = true)` ; `revoke all … from anon` ; authenticated : `SELECT` seulement.
- **Le front ne change pas** pour le pool (`from(POOL_VIEW).select().order()` et `.eq("id").maybeSingle()` continuent de marcher) ; une fonction `pool_apporteur_deals()` aurait obligé à réécrire deux lectures, sans gain de sécurité : la clause WHERE de la vue (empreinte `e5c5b04a…`, inchangée) filtre déjà par `auth.uid()` (`user_id <> moi`, pas `refuse`, et débloqué par moi / libre / destiné à moi / réservé par moi) et masque adresse, commune, code postal, commentaire et coordonnées tant que `deal_unlocks` n'a pas de ligne pour moi.
- `security_barrier` : un filtre envoyé par le navigateur (`?id=eq.…`, etc.) ne peut pas être évalué avant ce WHERE.
- anon : `auth.uid()` est nul, la vue ne rendait déjà rien ; on retire quand même tout droit.
- Le propriétaire de la vue et des tables est `postgres`, sans FORCE RLS : la vue voit toutes les lignes, puis filtre (garde-fou vérifié dans la migration).
- Contrepartie : le conseiller Supabase signalera `security_definer_view` pour cette vue. C'est voulu et documenté.

### 3.2 Politiques
- SELECT : `(auth.uid() = user_id) OR (auth.uid() = transmis_a)`.
- UPDATE étape 1 : même expression en USING et WITH CHECK (plus de `depose`).
- UPDATE étape 2 : `auth.uid() = user_id` seulement — le destinataire ne peut plus réécrire prix, commission, coordonnées, `transmis_a`, `reserve_par`.
- `own_unlocks_insert` : supprimée.

### 3.3 Deux fonctions SECURITY DEFINER (`SET search_path = ''`, noms qualifiés, EXECUTE : authenticated et service_role seulement)
- `rattacher_etude_apporteur_deal(p_deal_id uuid, p_study_id text, p_qualifier boolean default false) → jsonb`
  droit : `transmis_a = moi`, ou propriétaire, ou (`reserve_par = moi` ET ligne `deal_unlocks` à moi) ; statut ∈ `en_etude`/`qualifie`/`transmis_promoteur` ; l'étude doit exister dans `promoteur_studies` avec `user_id = moi`. Écrit **seulement** `promoteur_study_id`, et `status = 'qualifie'` si `p_qualifier` et statut `en_etude`. Erreurs : `NOT_AUTHENTICATED`, `DEAL_NOT_FOUND`, `NON_PRIS_EN_CHARGE`, `STATUT_INCOMPATIBLE`, `ETUDE_INTROUVABLE`.
- `refuser_apporteur_deal(p_deal_id uuid) → jsonb`
  droit : `transmis_a = moi` ou (`reserve_par = moi` ET `deal_unlocks`) ; pas son propre dépôt. Écrit **seulement** `status = 'refuse'` (idempotent). Même effet que l'ancien `refuserDeal` quand il aboutissait.
- `_garde_utilisateur_courant` n'est pas utilisée : ces fonctions ne reçoivent pas d'identifiant d'utilisateur en paramètre, elles prennent `auth.uid()`.

### 3.4 Essais (PostgreSQL 16 jetable, rôles et `auth.uid()` simulés, politiques et vue recréées à l'identique — mêmes empreintes md5 qu'en production)
- AVANT : un compte quelconque lit 3 deals `depose` dans la table ; modification directe → erreur 42501 (WITH CHECK) ; prise `transmis_a` → **autorisée par la politique** (arrêtée seulement par la clé étrangère pour un id fictif) ; insertion `project_unlocks` autorisée.
- APRÈS étape 1 : table 0 ligne pour un tiers ; pool identique (deals libres, coordonnées masquées) ; débloquer → coordonnées visibles pour l'acheteur seul ; mise à jour directe d'un deal d'autrui → `UPDATE 0` ; rattacher/refuser par un tiers → `NON_PRIS_EN_CHARGE` ; étude d'un autre → `ETUDE_INTROUVABLE` ; anon sur la vue → 42501 ; `project_unlocks` → 42501 ; apporteur : liste, modification, pool sans ses propres deals → OK ; ancien site (mise à jour directe par le destinataire) → toujours OK.
- APRÈS étape 2 : destinataire en direct → `UPDATE 0` ; via fonctions → OK ; apporteur sur son deal → `UPDATE 1`.
- Rejouer l'étape 1 ou 2 → refus par le garde-fou, rien n'est changé. Retour arrière (après étape 1 seule, ou après 1+2, et rejoué) → politiques, options et définition de la vue, fonctions : **identiques** à l'origine (seul l'ordre des entrées de la liste de droits de la vue diffère : mêmes droits).
- `debloquer_apporteur_deal` : empreinte vérifiée par le garde-fou (`7716c791…`) ; pour l'essai local une copie fonctionnelle a été utilisée (empreinte remplacée dans la copie d'essai seulement).

## 4. Changements de code (AVANT → APRÈS)

**Nouveau** `src/spaces/apporteur/shared/apporteurDealsPriseEnCharge.ts` (partie pure : noms des fonctions SQL, paramètres, traduction des erreurs) et son test `apporteurDealsPriseEnCharge.test.ts` (4 tests node:test).

`src/spaces/apporteur/shared/apporteurDeals.store.ts`
AVANT
```ts
/** Refus par le promoteur : le deal sort du pool. */
export async function refuserDeal(id: string): Promise<ApporteurDeal | null> {
  return updateApporteurDeal(id, { status: "refuse" });
}
```
APRÈS
```ts
export async function rattacherEtudeApporteurDeal(
  dealId: string,
  studyId: string,
  options: { qualifier?: boolean } = {}
): Promise<void> {
  const { error } = await supabase.rpc(
    RPC_RATTACHER_ETUDE,
    parametresRattacherEtude(dealId, studyId, options.qualifier ?? false)
  );
  if (error) throw new PriseEnChargeError(codePriseEnCharge(error.message));
}

/** Refus par le promoteur qui a débloqué le deal : le deal sort du pool. */
export async function refuserDeal(id: string): Promise<void> {
  const { error } = await supabase.rpc(RPC_REFUSER, parametresRefuser(id));
  if (error) throw new PriseEnChargeError(codePriseEnCharge(error.message));
}
```
(+ import du module pur, ré-export de `PriseEnChargeError`, commentaire de `listMesApporteurDeals` mis à jour.)

`src/spaces/promoteur/pages/Dashboard.tsx`
AVANT
```ts
import {
  listApporteurDeals,
  updateApporteurDeal,
} from "../../apporteur/shared/apporteurDeals.store";
…
      await updateApporteurDeal(deal.id, { promoteurStudyId: newStudy.id });
```
APRÈS
```ts
import {
  listApporteurDeals,
  rattacherEtudeApporteurDeal,
} from "../../apporteur/shared/apporteurDeals.store";
…
      await rattacherEtudeApporteurDeal(deal.id, newStudy.id);
```

`src/spaces/promoteur/pages/NouvelleOpportunitePage.tsx`
AVANT
```ts
  getPoolDeal,
  updateApporteurDeal,
  debloquerDeal,
…
        await updateApporteurDeal(sourceDeal.id, {
          status:           "qualifie",
          promoteurStudyId: study.id,
        });
```
APRÈS
```ts
  getPoolDeal,
  rattacherEtudeApporteurDeal,
  debloquerDeal,
…
        await rattacherEtudeApporteurDeal(sourceDeal.id, study.id, { qualifier: true });
```

`src/spaces/promoteur/pages/OpportunitesApporteursPage.tsx` (le bouton échouait déjà en erreur RLS sur un deal non débloqué)
AVANT
```tsx
        {deal.status !== "refuse" && !reserveParAutre && (
```
APRÈS
```tsx
        {estDebloque && deal.status !== "refuse" && !reserveParAutre && (
```

Contrôles : `tsc` (options de `tsconfig.app.json`) sur les 6 fichiers touchés ou voisins : **0 erreur**. Test : `node --import ./scripts/crochets-tests.mjs --test src/spaces/apporteur/shared/apporteurDealsPriseEnCharge.test.ts` → 4/4. ESLint : voir RAPPORT.

## 5. Mise en production (ordre sans coupure)

Fichiers (branche `secu-apporteur-1`, dossier `supabase/migrations_a_decider/`) :
- `20261212220000_secu_apporteur_1.sql` — étape 1 (compatible avec le site actuel)
- `20261212220100_secu_apporteur_1_etape2.sql` — étape 2 (après le nouveau site)
- `20261212220000_secu_apporteur_1.verification.sql` — contrôles AVANT/APRÈS + simulation annulée
- `20261212220000_secu_apporteur_1_rollback.sql` — retour arrière complet

**0. Préparer une copie de travail propre** (la copie `mimmoza-front-v2` contient des fichiers non commités d'un autre chantier : ne pas y faire de checkout) :
```powershell
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree add C:\Users\maigr\Dev\wt-secu-apporteur-1 secu-apporteur-1
```

**1. AVANT** — éditeur SQL Supabase, coller et lancer chaque bloc V1, V2, V3, V4 de la vérification :
```powershell
Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\wt-secu-apporteur-1\supabase\migrations_a_decider\20261212220000_secu_apporteur_1.verification.sql | Set-Clipboard
```
Attendu V4 : `table_X=` nombre de deals déposés (aujourd'hui 1) — c'est la faille ; noter `pool_X`, `pool_P`, `pool_debloques_P`, `pool_coord_P`.

**2. Étape 1** — coller, lancer (une seule fois) :
```powershell
Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\wt-secu-apporteur-1\supabase\migrations_a_decider\20261212220000_secu_apporteur_1.sql | Set-Clipboard
```
Attendu : succès. Si un message « SECU-APPORTEUR-1 : … Rien n'est appliqué » apparaît, s'arrêter et transmettre le message.

**3. APRÈS étape 1** — relancer V1 à V4 (même commande qu'en 1). Attendu V4 : `table_X=0 pool_X=<même valeur> pool_coord_X=0 maj_X=0 prise_X=0 refuser_X=NON_PRIS_EN_CHARGE rattacher_X=NON_PRIS_EN_CHARGE unlock_X=ERREUR 42501 anon_pool=ERREUR 42501`, et `pool_P`, `pool_debloques_P`, `pool_coord_P` **identiques** à l'étape 1. Puis essais navigateur du § 6 avec le site actuel (le site 1333ad25 doit tout faire marcher, sauf « Refuser » sur un deal non débloqué, déjà en panne aujourd'hui).

**4. Site** — fusionner `secu-apporteur-1` dans `main` et déployer selon la procédure habituelle (Vercel) ; contrôles avant :
```powershell
cd C:\Users\maigr\Dev\wt-secu-apporteur-1
npm test
npx tsc -p tsconfig.app.json --noEmit
```
Puis essais navigateur du § 6 sur le site en ligne.

**5. Étape 2** — seulement quand le nouveau site est en ligne et les essais bons :
```powershell
Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\wt-secu-apporteur-1\supabase\migrations_a_decider\20261212220100_secu_apporteur_1_etape2.sql | Set-Clipboard
```
Puis V1 (attendu : `apporteur_deals_update` = `(auth.uid() = user_id)` en USING et WITH CHECK) et V4 (inchangé par rapport au point 3), puis les essais du § 6 à nouveau.

**6.** Enregistrer les deux applications dans `docs/mon-petit-promoteur/MIGRATIONS-APPLIQUEES.md`.

## 6. Essais manuels navigateur

Apporteur (compte A) :
1. Espace apporteur → Déposer une opportunité → elle apparaît dans « Mes opportunités ».
2. Modifier l'adresse / le prix → enregistré.
3. Supprimer une opportunité de test → disparaît.
4. Console du navigateur (F12) : `await (await import('/src/lib/supabaseClient.ts')).supabase.from('apporteur_deals').select('id,user_id')` (en local `npm run dev`) → seules ses propres lignes (et celles qui lui sont transmises).

Promoteur (compte B, avec des jetons) :
1. Promoteur → Opportunités → Deals apporteurs : le deal de A apparaît, **adresse et coordonnées masquées**, bouton « Débloquer — N jetons », **pas** de bouton « Refuser ».
2. Débloquer → jetons débités, la page Nouvelle opportunité s'ouvre pré-remplie (adresse, coordonnées).
3. Créer l'étude → redirection vers Foncier ; dans le tableau de bord promoteur, le deal apparaît (statut « qualifié »), avec l'étude rattachée.
4. Tableau de bord promoteur → ouvrir un deal pris en charge sans étude → une étude est créée et rattachée (pas d'erreur « Liaison étude ↔ deal échouée » dans la console).
5. Deals apporteurs → sur un deal débloqué : « Refuser » → le deal sort de la liste.
6. Compte C (autre promoteur) : le deal débloqué par B n'est plus dans son pool ; en console, `from('apporteur_deals').select('*')` ne rend aucun deal de A.

## 7. Retour arrière (section séparée)

- **Annuler seulement l'étape 2** (site nouveau gardé) : coller et lancer
  ```sql
  alter policy apporteur_deals_update on public.apporteur_deals
    using ((auth.uid() = user_id) or (auth.uid() = transmis_a))
    with check ((auth.uid() = user_id) or (auth.uid() = transmis_a));
  ```
- **Annuler tout** (rouvre la faille) : 1) remettre le site `1333ad25` en ligne (il n'appelle pas les fonctions qui vont être supprimées) ; 2) lancer
  ```powershell
  Get-Content -Raw -Encoding UTF8 C:\Users\maigr\Dev\wt-secu-apporteur-1\supabase\migrations_a_decider\20261212220000_secu_apporteur_1_rollback.sql | Set-Clipboard
  ```
  Le fichier se contrôle lui-même (empreintes d'origine) et annule tout s'il ne retrouve pas l'état du 12/12 ; il est rejouable.
- Site seul : redéployer la version précédente sur Vercel (« Promote to Production » du déploiement précédent).

## 8. Risques restants (hors périmètre, à décider)

1. **Politique INSERT** (`public`, `auth.uid() = user_id`) : un compte peut créer un deal à son nom avec `transmis_a` = un promoteur choisi, un statut avancé, `reserve_par`… (pollution du tableau de bord d'un promoteur, pas de fuite). Durcissement possible : `WITH CHECK (auth.uid() = user_id AND status IN ('depose','refuse') AND transmis_a IS NULL AND reserve_par IS NULL AND reserve_jusqu_a IS NULL)` — vérifier d'abord `migrateLegacyApporteurDeals`.
2. **Propriétaire** : l'apporteur peut toujours, en direct, remettre `transmis_a`/`reserve_par` à vide et le statut à `depose` après un déblocage payé (revente à un 2ᵉ promoteur), ou changer `commission_status`. Correctif proposé : déclencheur BEFORE UPDATE refusant la modification de `transmis_a`, `transmis_at`, `reserve_par`, `reserve_jusqu_a`, `commission_*` et des statuts avancés quand `current_user` est `authenticated` (les fonctions SECURITY DEFINER s'exécutent en `postgres` et ne sont pas gênées).
3. **Suppression** : l'apporteur peut supprimer un deal déjà payé par un promoteur (le promoteur perd l'accès, jetons non rendus).
4. **Refus global** : « Refuser » met le deal en `refuse` pour tout le monde (comportement d'avant, conservé). Une « remise dans le pool » serait peut-être plus juste — décision produit.
5. La vue expose `reserve_par` et `transmis_a` (identifiants) : ils ne valent que pour soi ou des deals libres (nuls), sans fuite réelle.
6. Les gardes-fous de l'étape 2 comparent le texte des politiques tel que PostgreSQL 16 le réécrit ; si PostgreSQL 17 l'écrivait autrement, l'étape 2 refuserait de s'appliquer (sans rien changer) — transmettre le message.
