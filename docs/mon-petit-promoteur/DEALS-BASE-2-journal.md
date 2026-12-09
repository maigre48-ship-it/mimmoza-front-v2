# DEALS-BASE-2 — Deals marchand en base, derrière l'interrupteur `VITE_DEALS_EN_BASE` (journal de nuit)

Agent : DEALS-BASE-2 — nuit du 08/12/2026. Branche **`deals-base-2`**, partie de `mpp-integration-16` = a56cb6fc,
**un commit**, NON poussée. Étude de référence : `docs/mon-petit-promoteur/DEALS-BASE-1-etude.md` (§ 3.0 en priorité).

**Rien n'est appliqué** : aucune migration, aucune écriture en base (aucune requête du tout cette nuit : tout est
testé contre un faux client Supabase), aucun déploiement, aucun push, aucun paquet installé, **aucun test existant
modifié**. Non touchés : `supabase/functions/copilot-chat` (exclusivité d'un autre agent), branches `banque-*`,
copies de travail, `DealCenterPage.tsx` (pas besoin, voir N8).

**Interrupteur ÉTEINT (défaut) = comportement strictement identique** : vérifié par un test automatique et par une
comparaison différentielle ancien store / nouveau store (§ 4).

---

## 1. Ce que fait la branche

| Fichier | Rôle |
|---|---|
| `src/spaces/marchand/shared/marchandDealsSync.ts` (NOUVEAU) | moteur de synchronisation, sans dépendance (client, stockage, cache, horloge injectés) : file d'attente par deal et par section, envoi, reprise, lecture + fusion, conflits, déconnexion, protection contre la purge, statut |
| `src/spaces/marchand/shared/marchandDealsSync.branchement.ts` (NOUVEAU) | branchement sur le vrai navigateur (client Supabase, localStorage, store, compte, `online` / `focus` / 30 s) ; **ne fait rien si l'interrupteur est éteint** |
| `src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx` (NOUVEAU) | indicateur discret, coin bas gauche ; ne rend rien si éteint ou si tout est à jour |
| `src/spaces/marchand/shared/marchandSnapshot.store.ts` (CRLF conservé) | observateur des écritures, garde « sans compte », lecture / écriture brutes pour dealUnlock et le copilote, écriture depuis la base sans remise en file |
| `src/spaces/marchand/services/dealUnlock.ts` (CRLF conservé) | passe par le module au lieu de la clé directe (même comportement) |
| `src/spaces/copilot/hooks/useCopilotContext.ts` | budget travaux lu par le module au lieu de la clé directe (même comportement) |
| `src/lib/storage/userScopedStorage.ts` (CRLF conservé) | protections contre la purge (aucune enregistrée si éteint) |
| `src/components/AppShell.tsx` (BOM conservé) | démarre la synchro (sans effet si éteint) et monte l'indicateur |
| `src/spaces/admin/components/AdminSidebar.tsx`, `src/spaces/particulier/pages/ComptePage.tsx` (CRLF conservé) | file envoyée AVANT `signOut()` (seulement si la synchro tourne) |
| `src/spaces/marchand/shared/marchandDealsBase.ts` | forçage de l'interrupteur réservé aux tests + commentaire d'en-tête |
| `src/spaces/marchand/shared/fauxSupabaseDeals.testutil.ts` (NOUVEAU) | faux client Supabase qui imite la migration (unique, DO NOTHING, révision, RLS, jsonb qui réordonne les clés, pannes) |
| `src/spaces/marchand/shared/marchandDealsSync.test.ts` (NOUVEAU) | 15 tests du moteur |
| `src/spaces/marchand/shared/marchandDealsBranchement.test.ts` (NOUVEAU) | 4 tests avec le VRAI store : éteint = identique, garde sans compte, **essai n° 0**, démarrage du branchement |

Fins de ligne : `marchandSnapshot.store.ts`, `dealUnlock.ts`, `userScopedStorage.ts`, `ComptePage.tsx` restent en CRLF,
`AppShell.tsx` garde son BOM ; `git diff --stat` ne montre que les lignes réellement changées (149 ajouts, 9 retraits
sur les 8 fichiers existants).

### 1.1 Fonctionnement, interrupteur ALLUMÉ
- **Cache** : `u:<id>:mimmoza.marchand.snapshot.v1` reste la source de LECTURE ; les 30 lecteurs synchrones
  (`readMarchandSnapshot()`) ne changent pas. La base est la référence : la lecture de la base remplit le cache.
- **Écriture** : `writeSnapshot()` (point unique) lit l'« avant », écrit, puis l'observateur compare avant / après par
  deal et par section (`deal`, `rentabilite`, `execution`, `sortie`, `due_diligence`, `marche_risques`) et marque les
  sections changées dans la file `u:<id>:mimmoza.marchand.deals.file.v1`. La file ne contient que des MARQUES (pas de
  double stockage) ; le contenu est relu dans le cache au moment de l'envoi. Envoi regroupé 1,5 s après la dernière
  écriture ; `activeDealId` reste local (jamais envoyé).
- **Envoi** : deal inconnu de la base → `INSERT … ON CONFLICT (user_id, client_deal_id) DO NOTHING` (upsert
  `ignoreDuplicates`) ; sinon `UPDATE` des SEULES colonnes changées `where id = … and revision = n`. Deal supprimé ici
  → `update supprime_le` (suppression logique). Marché / risques : RÉSUMÉ (D7, `resumerMarcheRisques`).
- **État connu** `u:<id>:mimmoza.marchand.deals.etat.v1` : id uuid, révision, empreinte de chaque section confirmée par
  la base (ancêtre commun des fusions). Empreinte = JSON à clés triées (jsonb réordonne les clés) + FNV-1a.
- **Conflit** (0 ligne mise à jour) : relecture de la ligne, fusion SECTION PAR SECTION : modifiée d'un seul côté → on
  la prend ; des deux côtés → la plus récente gagne (D3), la version écartée est gardée dans
  `u:<id>:mimmoza.marchand.deals.conflits.v1` et l'indicateur affiche « n conflit(s) réglé(s) … » (bouton OK = « vu »,
  rien n'est effacé).
- **Session** (connexion ou rechargement) : copie de sécurité `…snapshot.v1.avant-deals1` (une fois) → **reprise**
  (`planReprise` + `envoyerReprise`, lots de 20, DO NOTHING) → lecture de la base et fusion → envoi de la file.
  Puis : nouvelle lecture au retour en ligne et au focus (au plus une fois par minute), essais toutes les 30 s avec
  recul (30 s, 60 s, 120 s… plafonné à 10 min).
- **Déconnexion** : `viderDealsAvantDeconnexion()` envoie la file (5 s au plus) ; s'il reste des modifications,
  `confirm` : « n deal(s) modifié(s) ne sont pas encore enregistrés en ligne. Ils restent dans ce navigateur et
  partiront à votre prochaine connexion ici. Se déconnecter quand même ? ». Rien n'est purgé ; la synchro s'arrête,
  la file reste dans le navigateur.
- **Sans compte** : `writeSnapshot()` et l'écriture brute refusent (événement `mimmoza:marchand:ecriture-refusee`,
  avis console, l'indicateur affiche « Non enregistré : connectez-vous… »).
- **Purge** : `purgeCurrentUserStorage()` épargne le snapshot et la file tant que la file n'est pas vide, et toujours
  les clés `conflits`, `retires`, `avant-deals1`.
- **Indicateur** : « Hors ligne — n modifications en attente (gardées dans ce navigateur) », « Enregistrement en
  ligne… », « n modifications en attente d'enregistrement en ligne », « n deal(s) non enregistré(s) en ligne : … »,
  avis de conflit. Rien quand tout est à jour.

---

## 2. AVANT / APRÈS (fichiers existants)

### 2.1 `src/spaces/marchand/shared/marchandSnapshot.store.ts` (CRLF)
AVANT (imports) :
```ts
import { userStorage } from "@/lib/storage/userScopedStorage";
```
APRÈS :
```ts
import { userStorage } from "@/lib/storage/userScopedStorage";
import { getCurrentUserId } from "@/lib/auth/currentUser";
import { dealsEnBaseActif } from "./marchandDealsBase";
```
AVANT (constantes) :
```ts
export const MARCHAND_SNAPSHOT_EVENT = "mimmoza:marchand:snapshot";
```
APRÈS :
```ts
export const MARCHAND_SNAPSHOT_EVENT = "mimmoza:marchand:snapshot";
/** DEALS-BASE-2 : émis quand une écriture est refusée faute de compte (interrupteur VITE_DEALS_EN_BASE allumé). */
export const MARCHAND_ECRITURE_REFUSEE_EVENT = "mimmoza:marchand:ecriture-refusee";
```
AVANT (`writeSnapshot`) :
```ts
function writeSnapshot(next: MarchandSnapshotV1): void {
  if (!isBrowser()) return;

  const normalized = normalizeSnapshot(next);
  const toWrite: MarchandSnapshotV1 = {
    ...normalized,
    version: 1,
    updatedAt: nowIso(),
  };

  userStorage.setItem(LS_MARCHAND_SNAPSHOT_V1, JSON.stringify(toWrite));
  window.dispatchEvent(new CustomEvent(MARCHAND_SNAPSHOT_EVENT));
}
```
APRÈS :
```ts
type ObservateurEcritureMarchand = (avant: MarchandSnapshotV1, apres: MarchandSnapshotV1) => void;
let observateurEcriture: ObservateurEcritureMarchand | null = null;

/** Enregistre (ou retire, avec null) l'observateur des écritures du snapshot. Réservé à la synchronisation. */
export function definirObservateurEcritureMarchand(fn: ObservateurEcritureMarchand | null): void {
  observateurEcriture = fn;
}

function ecritureAutorisee(): boolean {
  if (!dealsEnBaseActif() || getCurrentUserId()) return true;
  // Interrupteur allumé et aucun compte : l'écriture partirait dans la clé nue (orpheline). Refus + avis.
  try {
    window.dispatchEvent(new CustomEvent(MARCHAND_ECRITURE_REFUSEE_EVENT));
  } catch {
    /* hors navigateur */
  }
  console.warn("[deals] Écriture non enregistrée : aucun compte connecté.");
  return false;
}

function notifierObservateur(avant: MarchandSnapshotV1 | null, apres: MarchandSnapshotV1): void {
  if (!observateurEcriture || !avant) return;
  try {
    observateurEcriture(avant, apres);
  } catch (e) {
    console.warn("[deals] File d'attente non mise à jour :", e);
  }
}

function writeSnapshot(next: MarchandSnapshotV1): void {
  if (!isBrowser()) return;
  if (!ecritureAutorisee()) return;
  const avant = observateurEcriture ? readRaw() : null;

  const normalized = normalizeSnapshot(next);
  const toWrite: MarchandSnapshotV1 = {
    ...normalized,
    version: 1,
    updatedAt: nowIso(),
  };

  userStorage.setItem(LS_MARCHAND_SNAPSHOT_V1, JSON.stringify(toWrite));
  window.dispatchEvent(new CustomEvent(MARCHAND_SNAPSHOT_EVENT));
  notifierObservateur(avant, toWrite);
}
```
AVANT (API publique) :
```ts
export function readMarchandSnapshot(): MarchandSnapshotV1 {
  return readRaw();
}
```
APRÈS (ajouts juste en dessous, rien d'autre ne change) :
```ts
export function readMarchandSnapshot(): MarchandSnapshotV1 {
  return readRaw();
}

/** DEALS-BASE-2 : texte BRUT du snapshot (non normalisé), pour les lecteurs qui l'analysaient eux-mêmes par la clé. */
export function lireSnapshotMarchandJson(): string | null {
  return userStorage.getItem(LS_MARCHAND_SNAPSHOT_V1);
}

/** DEALS-BASE-2 : snapshot BRUT analysé (non normalisé), null si absent ou illisible (useCopilotContext). */
export function lireSnapshotMarchandBrut(): unknown {
  try {
    const raw = lireSnapshotMarchandJson();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** DEALS-BASE-2 : écriture BRUTE (sans normalisation ni horodatage), à l'identique de l'ancienne écriture directe de
 * dealUnlock.ts ; passe par la garde « sans compte » et par la file d'attente quand l'interrupteur est allumé. */
export function ecrireSnapshotMarchandBrut(snapshot: MarchandSnapshotV1): void {
  if (!ecritureAutorisee()) return;
  const avant = observateurEcriture && isBrowser() ? readRaw() : null;
  const json = JSON.stringify(snapshot);
  userStorage.setItem(LS_MARCHAND_SNAPSHOT_V1, json);
  window.dispatchEvent(new CustomEvent(MARCHAND_SNAPSHOT_EVENT));
  if (avant) notifierObservateur(avant, safeParse(json) ?? defaultSnapshot());
}

/** DEALS-BASE-2 : écrit dans le cache local un snapshot venu de la base, SANS le remettre en file d'attente. */
export function appliquerSnapshotMarchandDepuisBase(snapshot: MarchandSnapshotV1): void {
  if (!isBrowser() || !getCurrentUserId()) return;
  const normalized = normalizeSnapshot(snapshot);
  const toWrite: MarchandSnapshotV1 = { ...normalized, version: 1, updatedAt: nowIso() };
  userStorage.setItem(LS_MARCHAND_SNAPSHOT_V1, JSON.stringify(toWrite));
  window.dispatchEvent(new CustomEvent(MARCHAND_SNAPSHOT_EVENT));
  syncDealContextFromSnapshot(toWrite);
}
```
Éteint : `dealsEnBaseActif()` est faux → `ecritureAutorisee()` vaut vrai ; aucun observateur n'est enregistré →
`avant` vaut null, `notifierObservateur` ne fait rien. Même clé, même contenu, même événement.

### 2.2 `src/spaces/marchand/services/dealUnlock.ts` (CRLF)
AVANT :
```ts
import { userStorage } from "@/lib/storage/userScopedStorage";
import { supabase } from "../../../lib/supabase";
import {
  LS_MARCHAND_SNAPSHOT_V1,
  type MarchandDeal,
  type MarchandSnapshotV1,
} from "../shared/marchandSnapshot.store";
…
function readSnapshot(): MarchandSnapshotV1 {
  const raw = userStorage.getItem(LS_MARCHAND_SNAPSHOT_V1);
  if (!raw) throw new Error("Snapshot Marchand introuvable.");
  return JSON.parse(raw) as MarchandSnapshotV1;
}

function writeSnapshot(snapshot: MarchandSnapshotV1): void {
  userStorage.setItem(LS_MARCHAND_SNAPSHOT_V1, JSON.stringify(snapshot));
  window.dispatchEvent(new CustomEvent("mimmoza:marchand:snapshot"));
}
```
APRÈS :
```ts
import { supabase } from "../../../lib/supabase";
import {
  ecrireSnapshotMarchandBrut,
  lireSnapshotMarchandJson,
  type MarchandDeal,
  type MarchandSnapshotV1,
} from "../shared/marchandSnapshot.store";
…
// DEALS-BASE-2 : lecture et écriture par le module du snapshot (plus par la clé directe), à l'identique :
// texte brut analysé ici, écriture brute + événement « mimmoza:marchand:snapshot » ; le module ajoute, quand
// l'interrupteur VITE_DEALS_EN_BASE est allumé, la mise en file d'attente vers public.marchand_deals.
function readSnapshot(): MarchandSnapshotV1 {
  const raw = lireSnapshotMarchandJson();
  if (!raw) throw new Error("Snapshot Marchand introuvable.");
  return JSON.parse(raw) as MarchandSnapshotV1;
}

function writeSnapshot(snapshot: MarchandSnapshotV1): void {
  ecrireSnapshotMarchandBrut(snapshot);
}
```

### 2.3 `src/spaces/copilot/hooks/useCopilotContext.ts`
AVANT :
```ts
import { userStorage } from '@/lib/storage/userScopedStorage';
…
    const ms = readScopedJson('mimmoza.marchand.snapshot.v1') as
```
APRÈS :
```ts
import { userStorage } from '@/lib/storage/userScopedStorage';
import { lireSnapshotMarchandBrut } from '@/spaces/marchand/shared/marchandSnapshot.store';
…
    // DEALS-BASE-2 : lu par le module du snapshot (même texte brut, même analyse), plus par la clé directe.
    const ms = lireSnapshotMarchandBrut() as
```
(`readScopedJson` reste utilisé pour le snapshot investisseur, hors périmètre — D8.)

### 2.4 `src/lib/storage/userScopedStorage.ts` (CRLF)
AVANT :
```ts
/**
 * Purge toutes les cles scopees de l'utilisateur courant (utile au logout).
 * Ne touche pas aux cles d'autres comptes ni aux cles Supabase (sb-...).
 */
export function purgeCurrentUserStorage(): void {
  try {
    const uid = getCurrentUserId();
    if (!uid) return;
    const prefix = `u:${uid}:`;
    const toRemove = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
```
APRÈS :
```ts
type ProtectionPurge = (cleBase: string) => boolean;
const protectionsPurge: ProtectionPurge[] = [];
export function enregistrerProtectionPurge(fn: ProtectionPurge): void {
  if (!protectionsPurge.includes(fn)) protectionsPurge.push(fn);
}
function protegeeDeLaPurge(cleBase: string): boolean {
  return protectionsPurge.some((fn) => {
    try {
      return fn(cleBase);
    } catch {
      return true; // dans le doute, on garde
    }
  });
}

/**
 * Purge toutes les cles scopees de l'utilisateur courant (utile au logout).
 * Ne touche pas aux cles d'autres comptes ni aux cles Supabase (sb-...).
 * DEALS-BASE-2 : epargne les cles protegees (voir enregistrerProtectionPurge).
 */
export function purgeCurrentUserStorage(): void {
  try {
    const uid = getCurrentUserId();
    if (!uid) return;
    const prefix = `u:${uid}:`;
    const toRemove = Object.keys(localStorage).filter(
      (k) => k.startsWith(prefix) && !protegeeDeLaPurge(k.slice(prefix.length)),
    );
```
(`purgeCurrentUserStorage()` n'est toujours appelée nulle part ; éteint, aucune protection n'est enregistrée.)

### 2.5 `src/components/AppShell.tsx` (BOM)
AVANT :
```tsx
import { setCurrentUserId, syncCurrentUserId } from "@/lib/auth/currentUser";
…
    // Synchro initiale du user_id (alimente userScopedStorage).
    void syncCurrentUserId();
…
        onOpenTokens={() => { closeProjectUnlock(); navigate("/compte?tab=jetons"); }}
      />
    </div>
  );
}
```
APRÈS :
```tsx
import { setCurrentUserId, syncCurrentUserId } from "@/lib/auth/currentUser";
// DEALS-BASE-2 : synchronisation des deals marchand avec la base (interrupteur VITE_DEALS_EN_BASE, éteint par défaut).
import { demarrerSynchroDealsSiActive } from "../spaces/marchand/shared/marchandDealsSync.branchement";
import IndicateurSynchroDeals from "../spaces/marchand/shared/ui/IndicateurSynchroDeals";
…
    // Synchro initiale du user_id (alimente userScopedStorage).
    void syncCurrentUserId();
    // DEALS-BASE-2 : sans effet si l'interrupteur VITE_DEALS_EN_BASE est éteint.
    demarrerSynchroDealsSiActive();
…
        onOpenTokens={() => { closeProjectUnlock(); navigate("/compte?tab=jetons"); }}
      />

      {/* DEALS-BASE-2 : ne rend rien si l'interrupteur est éteint ou si tout est à jour. */}
      <IndicateurSynchroDeals />
    </div>
  );
}
```

### 2.6 `src/spaces/admin/components/AdminSidebar.tsx`
AVANT :
```tsx
import { supabase } from "../../../lib/supabase";
…
  async function handleLogout(): Promise<void> {
    await supabase.auth.signOut();
```
APRÈS :
```tsx
import { supabase } from "../../../lib/supabase";
import {
  synchroDealsDemarree,
  viderDealsAvantDeconnexion,
} from "../../marchand/shared/marchandDealsSync.branchement";
…
  async function handleLogout(): Promise<void> {
    // DEALS-BASE-2 : file d'attente des deals envoyée avant la déconnexion (interrupteur allumé seulement).
    if (synchroDealsDemarree() && !(await viderDealsAvantDeconnexion())) return;
    await supabase.auth.signOut();
```

### 2.7 `src/spaces/particulier/pages/ComptePage.tsx` (CRLF)
AVANT :
```tsx
import type { Invoice, Quote } from "@/features/admin/billing/types";
…
  const handleLogout = async () => {
    await clearLocalAccount();
```
APRÈS :
```tsx
import type { Invoice, Quote } from "@/features/admin/billing/types";
import {
  synchroDealsDemarree,
  viderDealsAvantDeconnexion,
} from "@/spaces/marchand/shared/marchandDealsSync.branchement";
…
  const handleLogout = async () => {
    // DEALS-BASE-2 : file d'attente des deals envoyée avant la déconnexion (interrupteur allumé seulement).
    // (La suppression de compte n'attend pas : ses lignes marchand_deals partent en cascade avec le compte.)
    if (synchroDealsDemarree() && !(await viderDealsAvantDeconnexion())) return;
    await clearLocalAccount();
```
(Les deux autres « déconnexions » admin — `AdminLayout.tsx`, `components/admin/AdminSidebar.tsx` — n'appellent pas
`signOut()` : non touchées.)

### 2.8 `src/spaces/marchand/shared/marchandDealsBase.ts`
AVANT :
```ts
/** Interrupteur : « 1 » seulement l'allume. Absent, vide ou autre valeur → éteint. */
export function dealsEnBaseActif(env?: Record<string, unknown> | null): boolean {
  const e = env ?? ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? null);
  return !!e && e.VITE_DEALS_EN_BASE === "1";
}
```
APRÈS :
```ts
/** DEALS-BASE-2 : forçage réservé aux tests unitaires (Node n'a pas import.meta.env). null = pas de forçage. */
let forcageInterrupteur: boolean | null = null;
export function forcerDealsEnBasePourTests(valeur: boolean | null): void {
  forcageInterrupteur = valeur;
}

/** Interrupteur : « 1 » seulement l'allume. Absent, vide ou autre valeur → éteint. */
export function dealsEnBaseActif(env?: Record<string, unknown> | null): boolean {
  if (!env && forcageInterrupteur !== null) return forcageInterrupteur;
  const e = env ?? ((import.meta as unknown as { env?: Record<string, unknown> }).env ?? null);
  return !!e && e.VITE_DEALS_EN_BASE === "1";
}
```
(+ commentaire d'en-tête : « branché NULLE PART » remplacé par l'usage DEALS-BASE-2.)

---

## 3. Décisions prises la nuit (réversibles, la plus prudente à chaque fois)

Décisions d'Albé appliquées : D1 migration avec ce branchement ; D2 membres en lecture seule, owner / admin modifient
(le moteur le gère, test « organisation ») ; D7 résumé des études marché / risques ; **D3, D4, D5, D6, D8 : défauts
de l'étude** (D3 plus récent gagne + copie + avis ; D4 aucune purge des deals supprimés ; D5 l'ancienne clé nue n'est
JAMAIS reprise automatiquement — le bouton d'import manuel reste à faire ; D6 déblocage premium dans `deal` ; D8 due
diligence et investisseur dans des lots séparés).

| N° | Décision | Raison |
|---|---|---|
| N1 | La file ne garde que des MARQUES (deal, sections, heure, essais), le contenu est relu dans le cache à l'envoi | pas de double stockage (quota localStorage déjà serré) ; la dernière valeur part toujours |
| N2 | La reprise repasse à **chaque** ouverture de session (le repère `…deals.reprise.v1` n'est qu'informatif) | DO NOTHING la rend gratuite et sans doublon ; rattrape les deals créés pendant une période « éteint » (retour arrière puis rallumage) |
| N3 | Deal supprimé en base (depuis un autre poste) : il quitte le cache, mais sa version locale complète est d'abord COPIÉE dans `u:<id>:mimmoza.marchand.deals.retires.v1` (50 derniers) | essai n° 7 de l'étude (« disparaît sur le poste 2 ») sans rien effacer sans copie ; la reprise elle-même ne touche jamais au cache ; la ligne reste en base (suppression logique) |
| N4 | D3 compare l'heure de la modification locale (horloge du navigateur) à `maj_le` (horloge du serveur) | seule date disponible par section ; un décalage d'horloge peut inverser le gagnant, mais le perdant est toujours gardé dans `conflits` |
| N5 | Suppression ici + modification ailleurs en même temps : la suppression (logique, restaurable) est appliquée, la version distante est copiée dans `conflits` | cohérent avec l'intention la plus récente de l'utilisateur ; rien n'est perdu |
| N6 | « 0 ligne et même révision » = refus de la base (RLS, ex. membre en lecture seule) → erreur « définitive » affichée, pas de boucle, saisie locale gardée ; retentée une fois par session | `UPDATE` refusé par RLS ne renvoie pas d'erreur avec supabase-js |
| N7 | Les deals d'autrui (partagés par une organisation) ne sont jamais repris au nom du membre, ni réinsérés s'ils deviennent invisibles | sinon copie = doublon (bug trouvé par le test « organisation », corrigé) |
| N8 | Indicateur global (AppShell, coin bas gauche) au lieu d'un badge dans le pipeline et le Deal Center | une seule intégration, visible partout où l'on écrit un deal ; `DealCenterPage.tsx` non touché |
| N9 | Sans compte : refus de l'écriture du snapshot + événement + avis console. `marchandDealContext.store` (clé `…dealContext.v1`) n'est pas gardé | hors périmètre (clé dérivée, D8) ; noté en limite |
| N10 | Déconnexion avec file non vide : `window.confirm` (« Se déconnecter quand même ? ») ; annuler = rester connecté. La suppression de compte n'attend pas | demande § 3.0 ; les lignes partent en cascade avec le compte |
| N11 | Protections de purge seulement si allumé : snapshot + file tant que la file n'est pas vide ; `conflits`, `retires`, `avant-deals1` toujours | § 3.0 point 2 ; éteint = purge inchangée |
| N12 | Copie `u:<id>:mimmoza.marchand.snapshot.v1.avant-deals1` à la première session ; retirée après 90 jours seulement si la reprise est faite ET la file vide | § 3.2 point 6 |
| N13 | `forcerDealsEnBasePourTests()` dans `marchandDealsBase.ts` | Node n'a pas `import.meta.env` ; personne ne l'appelle dans l'appli |
| N14 | Erreurs « définitives » : 42501, 23514, 23502, 22P02, 23503, PGRST204. Table absente (PGRST205 / 42P01, migration oubliée) = transitoire : recul jusqu'à 10 min, tout reste local | allumer avant la migration ne casse rien et ne perd rien (testé) |
| N15 | `delete-account-v1` non modifié | fonction Edge ; `on delete cascade` sur `auth.users` suffit ; à faire dans un lot (cohérence) |
| N16 | Les appels Supabase sont différés (`setTimeout 0`) hors du rappel `onAuthStateChange` | appeler le client dans ce rappel peut bloquer supabase-js ; laisse aussi AppShell poser l'id courant |
| N17 | « Compte d'essai » = déploiement **Preview** Vercel avec la variable posée pour Preview seulement (pas de liste de comptes dans le code) | l'interrupteur est une variable de construction : pas de code de plus, retour arrière trivial |
| N18 | Une écriture faite hors observateur (avant le démarrage) est rattrapée à la lecture suivante (empreintes du cache ≠ état confirmé) | filet de sécurité, testé |

---

## 4. Tests

### 4.1 Nouveaux tests (`node --test`, VM Linux) — **26 / 26**
- `marchandDealsSync.test.ts` — **15/15** : forme canonique (jsonb) ; différences par section ; **reprise sans doublon**
  (deux ouvertures, un deal supprimé ailleurs jamais ressuscité, copie dans `retires`, sauvegarde `avant-deals1`, repère) ;
  reprise en échec (table absente) : rien effacé, rien marqué, réussie plus tard ; **file d'attente** (colonnes changées
  seules, regroupées par deal ; `activeDealId` jamais envoyé) ; hors ligne puis panne réseau (recul, aucun appel avant
  l'échéance, envoi au retour) ; création et suppression logique (y compris créé-puis-supprimé avant envoi) ;
  **déconnexion** (file envoyée avant signOut ; en panne : `restant: 1`, snapshot et file protégés, rien purgé, tout
  part à la reconnexion) ; délai maximum (base muette : rendu en < 2 s avec un délai de 50 ms) ; **conflits** (sections
  différentes sur deux postes → les deux restent ; même section → la plus récente gagne dans les deux sens, version
  écartée gardée, avis, « vu » sans rien effacer) ; suppression sur un poste → retirée de l'autre sans recréation ;
  organisation (membre : lecture, refus affiché sans boucle ; admin : enregistre ; aucune copie au nom du membre) ;
  marché / risques (base = résumé, cache = complet, aucun renvoi perpétuel) ; écriture hors observateur rattrapée.
- `marchandDealsBranchement.test.ts` — **4/4**, avec le VRAI store, `dealUnlock.ts`, `userScopedStorage.ts`, le
  branchement : **éteint = identique** (sans compte : clé nue comme avant, aucun refus ; avec compte : aucune clé
  `deals.*` ; écriture brute de dealUnlock à l'octet près + même événement ; `isDealPremiumUnlocked` par le module ;
  purge inchangée ; le branchement ne démarre pas, la déconnexion n'attend rien, **zéro appel Supabase**) ; allumé :
  refus sans compte + événement, observateur avec compte ; **ESSAI N° 0** (ci-dessous) ; démarrage unique du branchement.
- `marchandDealsBase.test.ts` (existant, non modifié) — **7/7**.

**Essai n° 0 (non-perte), automatisé** : compte A connecté → 2 deals créés par le store (`upsertDeal`) avec sortie et
bilan → déconnexion (file envoyée : `restant 0`) → **localStorage entièrement vidé** → reconnexion → les 2 deals, la
sortie (950) et les travaux du bilan (42 000) sont là. Variante : modification faite **hors ligne** juste avant la
déconnexion → la déconnexion signale `restant 1` ; une purge du compte appelée à ce moment épargne snapshot et file ;
reconnexion en ligne dans ce navigateur → la modification part (1 234) ; puis données effacées et reconnexion → elle
est là ; **2 lignes en base, aucun doublon**.

### 4.2 Comparaison différentielle ancien / nouveau store (éteint) — IDENTIQUE
Script jetable (non livré) : `git show a56cb6fc:…/marchandSnapshot.store.ts` chargé à côté du nouveau, même scénario
(upsert ×3, tous les patch*, patchExecutionTravaux, patchDeal, setActiveDeal, ensureActiveDeal, deleteDeal,
getMarchandDealById, saveMarchandSnapshot avec un deal invalide, reset, upsert), contenu complet du localStorage et
liste des événements comparés (horodatages neutralisés) : **IDENTIQUE sans compte et avec compte**.

### 4.3 Suite complète (`node --test`, 254 fichiers, découpée en lots à cause de la limite de 170 s de la VM)
**1 738 tests, 1 731 réussis, 0 échec** (les 7 autres sont des tests « skip » existants ; passage fait avant l'ajout
du 15e test du moteur, relancé ensuite avec les deux autres fichiers du lot : 26/26), dont `responseExport.test.ts`
9/9 lancé seul (81 s). **Non terminés dans la VM** (dépassent 170 s seuls : import d'exceljs à travers le montage
Windows, aucun lien avec ce lot — aucun n'importe un fichier modifié) : `conceptionLogique.test.ts`,
`chiffrageBilanChat.test.ts`, `rapportExport.test.ts` → à confirmer par `npm test` sous Windows. Les 3 tests vitest
restent ignorés par `npm test` (comme avant).

### 4.4 Types
`tsc --noEmit` (tsconfig.app.json, strict) sur les fichiers nouveaux et modifiés, y compris `AppShell.tsx`,
`ComptePage.tsx`, `AdminSidebar.tsx` et les deux fichiers de tests : **0 erreur**. Le `tsc` complet du projet et
ESLint dépassent la limite de temps de la VM : à lancer sous Windows (§ 6).

### 4.5 Tests existants : aucun modifié, aucun à modifier.

---

## 5. Limites connues (à traiter si besoin, aucune ne fait perdre de données)
- Allumé, chaque écriture lit l'« avant » et compare les sections (≈ 2 à 3 fois le coût d'une écriture actuelle).
- La lecture de la base ne pagine pas (PostgREST renvoie 1 000 lignes au plus par défaut) : au-delà de ~1 000 deals par
  compte + organisations, il faudra paginer.
- Plusieurs onglets ouverts envoient chacun la même file : sans danger (révision → fusion → rien à faire), un peu de
  trafic en plus.
- Sans compte, `…dealContext.v1` (clé dérivée) est encore écrit dans la clé nue (N9).
- Le résumé marché / risques venu de la base remplace l'étude complète dans le cache d'un AUTRE poste (D7 voulu).
- `useMarchandSnapshotTick` n'écoute pas les clés préfixées `u:<id>:` (défaut existant, hors lot) : un autre onglet ne
  se rafraîchit qu'au prochain événement local.
- Bouton « importer les deals de ce navigateur » (ancienne clé nue, D5) : non fait.

---

## 6. Plan de la future mise en production (Albé, lui-même)

### 6.1 Ordre d'application
1. **Migration** (éditeur SQL, projet fwvrqngbafqdaekbdfnm) : vérification AVANT
   (`0 | 0 | 0 | false | true | true`) → `20261208180000_deals1_marchand_deals.sql` → vérification APRÈS
   (`1 | 3 | 1 | true | 0 | INSERT,SELECT,UPDATE | true | 2 | 0`, 3 politiques `{authenticated}`) — § 7.1 de l'étude.
2. **Site avec l'interrupteur ÉTEINT** : fusionner `deals-base-2`, déployer SANS `VITE_DEALS_EN_BASE` (ou `0`).
   Attendu : aucun changement visible ; aucune requête vers `marchand_deals` (DevTools → Réseau, filtre `marchand_deals`).
3. **Allumage pour un compte d'essai** (N17) : d'abord en local (`npm run dev`, § 7.3, essais 0 à 10 ci-dessous),
   puis Vercel → Settings → Environment Variables → `VITE_DEALS_EN_BASE` = `1` pour **Preview seulement** →
   redéployer la preview → refaire les essais 0, 3, 6 et 9 sur l'URL de preview avec le compte d'essai.
4. **Allumage pour tous** : même variable pour **Production** → redéployer. Le lendemain : contrôle SQL (SELECT) :
   `select count(*), count(distinct user_id), count(*) filter (where supprime_le is not null) from public.marchand_deals;`
   et `select user_id, client_deal_id, count(*) from public.marchand_deals group by 1,2 having count(*) > 1;` (attendu : 0 ligne).

### 6.2 Essais à faire dans un vrai navigateur (compte d'essai A, compte B ; DevTools ouvert)
0. **Non-perte** : 2 deals → se déconnecter → F12 → Application → Storage → « Clear site data » → se reconnecter →
   les 2 deals reviennent (avec bilan et simulation travaux) ; idem avec une modification faite en mode Offline juste
   avant la déconnexion : la boîte « … pas encore enregistrés en ligne. Se déconnecter quand même ? » s'affiche ;
   « Annuler » → repasser Online → se déconnecter : plus d'avertissement.
1. Reprise : avec l'interrupteur éteint, créer 3 deals (dont simulation travaux et bilan) ; l'allumer ; se connecter →
   3 lignes en base ; recharger 3 fois → toujours 3 (requête du § 6.1 point 4 : 0 doublon) ; B ne voit rien.
2. Sans compte (page publique, interrupteur allumé) : une tentative d'enregistrer un deal affiche « Non enregistré :
   connectez-vous… » ; F12 → la clé nue `mimmoza.marchand.snapshot.v1` n'est pas créée.
3. Deuxième navigateur : A retrouve les 3 deals, montants au centime.
4. Poste 1 modifie la sortie, poste 2 la rentabilité → les deux restent (après focus / rechargement).
5. Même section sur les deux postes → la plus récente gagne ; l'autre poste affiche l'avis de conflit ; F12 → clé
   `u:<id>:mimmoza.marchand.deals.conflits.v1` contient la version écartée.
6. DevTools → Network → Offline : créer / modifier / supprimer → indicateur « Hors ligne — n modifications en
   attente » ; Online → l'indicateur disparaît, base à jour.
7. Suppression sur le poste 1 → disparaît sur le poste 2 (copie dans `…deals.retires.v1`), jamais recréée.
8. Organisation (pas encore d'écran de partage : le partage se fait pour l'essai dans l'éditeur SQL,
   `update public.marchand_deals set organisation_id = '<id de l'organisation>' where client_deal_id = '<id du deal>' and user_id = '<id de A>';`)
   → B `member` voit le deal, sa modification est refusée (indicateur « non enregistré en ligne ») ; B `admin` peut
   l'enregistrer.
9. Déblocage premium : jeton débité une seule fois, déblocage visible sur le deuxième navigateur.
10. Copilote : sur un deal avec simulation travaux, le copilote reçoit toujours le budget travaux.

### 6.3 Retour arrière
- **Site (immédiat, sans perte)** : Vercel → `VITE_DEALS_EN_BASE` supprimée (ou `0`) → redéployer. Comportement
  d'avant à l'identique ; le cache local est à jour de tout ce qui a été fait. Seuls les deals créés sur un AUTRE poste
  n'apparaissent plus sur celui-ci (ils restent en base et reviennent au rallumage). Les clés `…deals.*` restent dans
  les navigateurs, sans effet ; la file repartira au rallumage.
- **Base (seulement après le retour arrière du site)** : `20261208180000_deals1_marchand_deals.rollback.sql` (copie
  de toutes les lignes dans `sauvegardes_securite.deals1_marchand_deals_<date>`, puis suppression). Rejouable.
- **Code** : `git revert` du commit de `deals-base-2` sur la branche d'intégration (aucune donnée concernée).

---

## 7. Commandes PowerShell (Windows)

### 7.1 Voir la branche
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -3 deals-base-2
git diff --stat mpp-integration-16 deals-base-2
```

### 7.2 Dossier séparé (ne touche pas la copie de travail), tests, types, lint
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\mimmoza-deals-base-2 deals-base-2
cd ..\mimmoza-deals-base-2
cmd /c mklink /J node_modules ..\mimmoza-front-v2\node_modules
node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/shared/marchandDealsSync.test.ts src/spaces/marchand/shared/marchandDealsBranchement.test.ts src/spaces/marchand/shared/marchandDealsBase.test.ts
npm test
npx tsc -p tsconfig.app.json --noEmit
npx eslint src/spaces/marchand/shared/marchandDealsSync.ts src/spaces/marchand/shared/marchandDealsSync.branchement.ts src/spaces/marchand/shared/ui/IndicateurSynchroDeals.tsx src/spaces/marchand/shared/marchandSnapshot.store.ts src/spaces/marchand/services/dealUnlock.ts
```

### 7.3 Essais en local dans un vrai navigateur (base de production, compte d'essai)
```powershell
cd C:\Users\maigr\Dev\mimmoza-deals-base-2
Copy-Item ..\mimmoza-front-v2\.env.local .\.env.local
# 1) éteint : créer quelques deals sur http://localhost:5173
Remove-Item Env:VITE_DEALS_EN_BASE -ErrorAction SilentlyContinue
npm run dev
# (Ctrl+C) 2) allumé : la reprise envoie les deals du navigateur
$env:VITE_DEALS_EN_BASE = "1"
npm run dev
# (Ctrl+C) puis éteindre pour la suite de la session PowerShell
Remove-Item Env:VITE_DEALS_EN_BASE
```
(À faire seulement APRÈS la migration § 6.1 point 1 ; allumé sans migration, rien n'est perdu : l'indicateur
affiche l'attente et tout reste dans le navigateur.)

### 7.4 Nettoyage du dossier séparé
```powershell
cd C:\Users\maigr\Dev\mimmoza-deals-base-2
Remove-Item .\.env.local
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove ..\mimmoza-deals-base-2
```
(`cmd /c rmdir` retire la jonction SANS toucher au `node_modules` du dépôt principal ; ne pas utiliser
`Remove-Item -Recurse` sur la jonction.)

### 7.5 Fusion (quand Albé le décide)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git status
git switch mpp-integration-16
git merge --no-ff deals-base-2
```

---

## 8. Récapitulatif pour Codex (autonome)
```
MIMMOZA — DEALS-BASE-2 (nuit du 08/12/2026) — branche deals-base-2 (depuis mpp-integration-16 = a56cb6fc, 1 commit),
NON poussée, RIEN appliqué en base, aucun test existant modifié.
Contexte : les deals marchand / investisseur vivent dans le localStorage (clé u:<userId>:mimmoza.marchand.snapshot.v1,
src/spaces/marchand/shared/marchandSnapshot.store.ts, 30 lecteurs synchrones via readMarchandSnapshot()). La table
public.marchand_deals (migration À DÉCIDER supabase/migrations_a_decider/20261208180000_deals1_marchand_deals.sql :
une ligne par deal, colonnes jsonb par section deal/rentabilite/execution/sortie/due_diligence/marche_risques,
revision +1 par UPDATE, suppression logique supprime_le, unique (user_id, client_deal_id), RLS : propriétaire,
membres d'organisation en lecture, owner/admin en écriture) sera appliquée par Albé AVEC ce branchement.
Livré, tout derrière VITE_DEALS_EN_BASE (« 1 » allume ; absent = ÉTEINT = comportement strictement identique, prouvé
par test et par comparaison différentielle de l'ancien store) :
- marchandDealsSync.ts : moteur injecté (client, stockage, cache, horloge). File u:<id>:mimmoza.marchand.deals.file.v1
  (marques par deal et section, contenu relu dans le cache), état confirmé …deals.etat.v1 (uuid, révision, empreintes
  canoniques par section), INSERT … ON CONFLICT DO NOTHING pour un nouveau deal, UPDATE des seules colonnes changées
  « where id and revision », conflit → fusion par section (D3 : plus récent gagne, perdant dans …deals.conflits.v1,
  avis), suppression logique, reprise (planReprise/envoyerReprise) à chaque ouverture de session sans doublon, copie
  …snapshot.v1.avant-deals1, deals supprimés ailleurs copiés dans …deals.retires.v1 avant de quitter le cache,
  refus RLS (0 ligne + même révision) affiché sans boucle, recul 30 s → 10 min, viderAvantDeconnexion (5 s max),
  cleProtegee pour la purge.
- marchandDealsSync.branchement.ts : démarre (AppShell) seulement si allumé ; onAuthStateChange (appels différés),
  online/focus/30 s ; viderDealsAvantDeconnexion() appelé avant signOut() dans ComptePage et admin/AdminSidebar
  (confirm s'il reste des modifications ; rien purgé).
- marchandSnapshot.store.ts (CRLF) : observateur des écritures, refus d'écrire sans compte quand allumé,
  lireSnapshotMarchandJson/Brut, ecrireSnapshotMarchandBrut, appliquerSnapshotMarchandDepuisBase.
- dealUnlock.ts et copilot/hooks/useCopilotContext.ts passent par ces fonctions (plus par la clé), même comportement.
- userScopedStorage.ts : enregistrerProtectionPurge (aucune si éteint).
- ui/IndicateurSynchroDeals.tsx : indicateur discret (hors ligne / en attente / erreur / conflits), rien si éteint.
- Tests : marchandDealsSync.test.ts 15/15, marchandDealsBranchement.test.ts 4/4 (dont ESSAI N° 0 non-perte : 2 deals,
  déconnexion, localStorage vidé, reconnexion → 2 deals), faux client fauxSupabaseDeals.testutil.ts ; suite node --test
  0 échec (3 fichiers exceljs trop lents pour la VM, à relancer sous Windows) ; tsc strict 0 erreur sur les fichiers
  touchés.
Mise en production (Albé) : 1) migration (vérif AVANT/APRÈS) ; 2) site interrupteur éteint ; 3) compte d'essai
(local puis Preview Vercel avec VITE_DEALS_EN_BASE=1 pour Preview) ; 4) Production. Retour arrière : retirer la
variable + redéployer (identique à avant), puis seulement ensuite rollback.sql (sauvegarde avant suppression).
Restes : bouton d'import de la clé nue (D5), marchand_deals dans delete-account-v1, pagination > 1 000 lignes,
due diligence / investisseur (D8), déblocage premium côté serveur (D6).
Ne pas toucher : supabase/functions/copilot-chat, branches banque-*. Migrations à la main dans l'éditeur SQL.
```
