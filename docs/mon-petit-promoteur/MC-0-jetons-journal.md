# MC-0 « Jetons harmonisés et grille des missions » — journal

Date : 01/12/2026. Rien n'est poussé, rien n'est déployé, aucun paquet installé, aucune migration appliquée.
Base `fwvrqngbafqdaekbdfnm` lue en SELECT seulement (structure, définitions de fonctions, agrégats ; aucune donnée
personnelle). Aucun solde modifié.

| Dépôt | Worktree | Branche | Base |
|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-jetons` | `mc-jetons` | `mpp-integration` 79c25a89 |

## 0. Fil de l'eau (UTC)

- 14:03 Lecture : `INTEGRATION-journal.md` (méthode worktree / plomberie), `UI-1-journal.md` (§ 0), `MISSION-A-LA-CARTE.md`
  (en entier), `grille.ts`, `catalog.ts`, `pricingPolicy.ts`, `actionCosts.ts`, `_shared/billing/featureBilling.ts`.
- 14:05 Worktree créé : `git worktree add --no-checkout -b mc-jetons ../mimmoza-front-v2-jetons mpp-integration`,
  `.git` du worktree réécrit en chemin relatif (`../mimmoza-front-v2/.git/worktrees/mimmoza-front-v2-jetons`, comme
  `-integ` et `-ui1`), `read-tree HEAD`, `checkout-index` par lots (100 puis 10 fichiers, appels coupés à ~60 s) :
  3 278 fichiers, 0 manquant. Avertissement git : `unable to unlink …/locked` (rm interdit) : le worktree reste
  marqué `locked`, sans effet. `node_modules` : lien symbolique de la VM vers `../mimmoza-front-v2/node_modules`
  (jonction Windows à recréer, § 9). Un `git status` coupé à 90 s n'a laissé aucun verrou (vérifié).
- 14:20-14:35 Audit en base (SELECT) : colonnes, politiques, privilèges, contraintes, définitions de
  `purchase_credit_pack`, `spend_credits`, `feature_spend/refund_credits`, `copilot_reserve/settle/refund_credits`,
  `agent_mission_reserver/debiter/regler/cloturer/valider_devis`, `_agent_missions_proteger/plafond`, `v_jobs`.
- 14:40-14:55 Catalogue unique (`_shared/billing/catalogue.ts`), calcul pur (`mission.ts`), générateur SQL
  (`catalogue-sql.ts`). Empreinte de la grille `2026-12-a` : `0a393c07` (51 lignes).
- 14:55-15:15 Migration + retour arrière écrits dans l'espace de travail cloud, puis **exécutés** dans un PostgreSQL 16
  jetable de cet espace (aucun paquet installé : binaire déjà présent), sur un bouchon du schéma de production recopié
  des définitions lues (`pg_get_functiondef`). Rien n'a touché la base Supabase.
- 15:15-15:30 Tests TS (mission, cohérence catalogue / table / serveur), front (grille, pages), tsc ciblé, ESLint.
- 15:35 Documentation (`MISSION-A-LA-CARTE.md` § 8, `DECISIONS-A-PRENDRE.md` « Décisions prises »), ajouts seulement.
- Un `git diff` coupé à 80 s a laissé `index.lock` du worktree : déplacé en `mimmoza-front-v2\.git\stale-jetons-index-lock-1`
  (rm interdit). Fins de ligne CRLF d'origine rétablies sur `catalog.ts`, `billing.types.ts`, `pricingPolicy.ts`.

## 1. Audit : tout ce qui définit un prix ou un pack, et les incohérences

Relevé le 01/12/2026 (code de `mpp-integration` 79c25a89 ; base en SELECT).

| Source | Contenu |
|---|---|
| `src/lib/billing/grille.ts` | `JETON_VALEUR_EUR = 0.1` ; packs `tokens_100` 10 €, `tokens_500` 45 €, `tokens_2000` 160 € ; rapport faisabilité 29 € ; analyse particulier 4,90 € ; Studio à l'acte (image 149, 5 images 590, film 1 490, visite 1 490, pack lancement 3 290) et dépassements (49, 990, 690, 5, 6) ; formules (jetons mensuels 0 / 200 / 800) |
| `src/lib/billing/catalog.ts` | `TOKEN_PACK_CATALOG` dérivé de `PACKS_JETONS` (prix Stripe à `null`) |
| `src/lib/billing/actionCosts.ts` | coûts d'actions en jetons (copilot 5/15, analyse 10, façade 10/20/40, scan 5, veille 30, rendu IA 15, export rapport 10) |
| `src/lib/billing/pricingPolicy.ts` | `MARGIN = 3`, `USD_TO_EUR = 0.95`, tarifs modèles |
| `copilot-chat/index.ts` l. 438-440 | `JETON_VALUE_EUR = 0.10`, `MARGIN = 3`, `USD_TO_EUR = 0.95` (débit du chat) |
| `agent-proactif-v1/logique.ts` l. 86 | mêmes trois constantes, recopiées |
| `_shared/billing/featureBilling.ts` `TARIFS` | `facade_ia` 40, `rendu_ia` 15, `rehab_analyse_plan` 3, `rehab_transcription` 5, `export_rapport_ia` 10, `refresh_veille` 30 |
| `stripe-webhook/index.ts` l. 47-49 | correspondance `price_tokens_*_REPLACE` → `tokens_100/500/2000` |
| table `credit_packs` | 6 packs actifs : 20 cr. 4,90 € · 50 cr. 9,90 € · 100 cr. 18,90 € · 250 cr. 39,90 € · 500 cr. 69,90 € · 1 000 cr. 119 € |
| table `credit_accounts` | 13 comptes, **4 921 jetons**, min 111, max 635, aucun négatif |
| table `credit_transactions` | 1 106 lignes ; types : copilot −9 565, copilot_settle_refund +4 543, admin_grant +9 400, deal_unlock −303, settle_complement −247, quick_analysis −173, project_unlock −13, signup_bonus +240, copilot_refund +204, rendu_ia −30, opportunity_scan −10, deal_unlock_refund +40 ; **aucun achat de pack** (aucune ligne `credit`) |
| table `billing_profiles` | 13 profils `pro` ; colonne `token_balance` : **847 jetons** au total |
| table `features_catalog` | 1 ligne : `SMARTSCORE_TERRAIN`, 2 crédits, `min_plan` pro |
| `copilot_credit_ledger`, `token_ledger` | vides ; `copilot_credits_balance`, `admin_user_billing_summary` : vues |
| `purchase_credit_pack(user, pack)` | SECURITY DEFINER, EXECUTE service_role seul ; crédite `credits` du pack, journal `credit` ; sans clé d'idempotence |
| `spend_credits(amount, …)` | SECURITY DEFINER, **authenticated** ; débite `auth.uid()` d'un montant libre ; admins exemptés |
| `feature_spend_credits` / `feature_refund_credits` | SECURITY DEFINER, garde `est_appel_service_role()` |
| `copilot_reserve/settle/refund_credits` | service_role ; settle prélève un complément au-delà de la réserve, borné au solde |
| `agent_mission_reserver/debiter/regler` | réserve `devis.jetons_max` ; débit à l'étape plafonné (perte absorbée) ; règlement `least(consommés, réservés)` |

**Incohérences**

| # | Constat | Traitement MC-0 |
|---|---|---|
| I-1 | **Deux grilles de packs** sans clé commune : `grille.ts` (100 / 500 / 2 000, codes `tokens_*`) et `credit_packs` (20 à 1 000, identifiants uuid, noms « crédits »). | Grille unique dans le catalogue ; `credit_packs` alignée (colonne `code`), anciens packs désactivés. |
| I-2 | Les packs en base vendent le jeton **0,119 à 0,245 €**, au-dessus de sa valeur de débit (0,10 €) ; `grille.ts` le vend 0,08 à 0,10 €. | Grille proposée : 0,085 à 0,10 € (remise ≤ 15 %), jamais au-dessus de 0,10 €. |
| I-3 | Aucun pack n'a jamais été acheté ; les soldes viennent d'attributions admin (9 400) et de bonus d'inscription (240). | Changer la grille ne lèse personne ; soldes intacts. |
| I-4 | `purchase_credit_pack` n'a pas de clé d'idempotence (rejeu d'un webhook = double crédit). | Non modifié (Stripe non déployé) ; à traiter avec D-3 a (§ 7). |
| I-5 | `credit_packs` : INSERT/UPDATE/DELETE accordés à `anon` et `authenticated` (la RLS les bloque). | Privilèges retirés par la migration. |
| I-6 | `credit_accounts` : tous privilèges pour `anon`/`authenticated` et politique `credit_accounts_update_admin` : un admin peut modifier un solde depuis le navigateur **sans journal**, en contournant `admin_attribuer_jetons`. | **Non modifié** (risque de casser l'écran admin) ; recommandé : retirer la politique UPDATE et les privilèges, comme SÉCURITÉ P0 l'a fait pour `credit_transactions`. |
| I-7 | Deux soldes : `credit_accounts.current_credits` (4 921, lu par toutes les RPC) et `billing_profiles.token_balance` (847, divergent). | Non modifié ; `credit_accounts` est la seule vérité ; `token_balance` à déprécier. |
| I-8 | Marge ×3, taux 0,95 et jeton 0,10 € recopiés à 3 endroits (chat, veille proactive, front). | Front : lu dans le catalogue. Serveur : lignes pour l'agent B (§ 6). Test d'égalité. |
| I-9 | `featureBilling.TARIFS.facade_ia = 40` pour toute qualité, alors que le front affiche 10 / 20 / 40 ; `rehab_analyse_plan` (3) et `rehab_transcription` (5) encore facturables côté serveur alors que les fonctions répondent 410 et que le front les a retirés. | Écart figé par un test ; correction pour l'agent B (§ 6). |
| I-10 | `features_catalog` (SMARTSCORE_TERRAIN, 2 crédits) n'apparaît dans aucune grille. | Signalé. |
| I-11 | `spend_credits` est appelable par tout compte connecté, montant et type libres (débit de soi-même seulement, mais hors grille). | Signalé ; à restreindre quand plus aucun écran ne l'appelle. |
| I-12 | Prix à l'acte du Studio présents seulement dans `grille.ts` ; aucun débit de rendu en base (`studio_jobs.cout_reel_jetons` vide). | Prix dans le catalogue et la table ; débit des rendus : T5.x. |
| I-13 | Bonus d'inscription de 20 jetons (`handle_new_user_credits`) absent de la grille (Découverte : 0 jeton). | Signalé. |
| I-14 | `agent_missions` : pas de type `mission_carte` ; `job_evenements.job_type` limité à `studio`/`mission` ; progression de `v_jobs` = étapes LLM. | Type ajouté ; transitions de modules écrites sous `job_type = 'mission'` ; vue `v_mission_carte_modules`. M6 et `v_jobs` non modifiés. |
| I-15 | Pack Commercialisation (§ 4.3) non fermé : M07 exige M06 → M03 → M01. | Le devis ajoute M01 + M03 + M06 (77 €) s'ils ne sont pas déjà faits ; testé. À confirmer par Albé. |
| I-16 | Avec la remise de volume, 1 000 + 200 jetons (115 €) paient le pack Faisabilité à 119 €. | Conséquence assumée d'une remise modérée ; à confirmer par Albé (option : remise du pack 1 000 ramenée à 0 %). |

## 2. Source unique de vérité : choix et justification

**Choix : un fichier TypeScript partagé `supabase/functions/_shared/billing/catalogue.ts`, recopié dans une table SQL
`billing_catalogue` par une migration, l'égalité étant vérifiée par empreinte.** (Option 2 de la consigne.)

- Le **front** et les **fonctions serveur** lisent le même fichier, sans appel réseau ni attente : le configurateur
  affiche un devis instantané, l'orchestrateur le recalcule à l'identique (`calculerDevisMission`, module pur).
- Les **RPC SQL** ne peuvent pas importer du TypeScript : la table leur donne les prix pour **revérifier** le devis
  (`mission_carte_enregistrer_devis`) et pour `purchase_credit_pack` (via `credit_packs.code`). Une table seule
  obligerait le front à une requête avant d'afficher un prix, et les tests purs à une base.
- **Versionnage** : `VERSION_GRILLE = '2026-12-a'` ; une version publiée est **figée** (déclencheur) ; une nouvelle grille
  = nouvelle version dans une nouvelle migration ; une seule version active (index unique partiel). Les lignes de devis
  gardent leur `version_grille`.
- **Synchronisation** : `empreinteCatalogue()` (FNV-1a du JSON canonique) = `billing_catalogue_versions.empreinte`
  (`0a393c07`). Le bloc d'insertion de la migration est **généré** par `catalogueEnSql()` et le test
  `catalogue-table.test.ts` exige l'égalité à l'octet ; en production, la RPC refuse un devis dont l'empreinte ne
  correspond pas à la version active (`CATALOGUE_DESYNCHRONISE`).
- Emplacement `_shared/billing/` (et non `_shared/mission-carte/` comme le proposait MC-M1) : un seul dossier pour
  toute la facturation, demandé par la consigne ; `featureBilling.ts`, déjà là, n'est pas modifié.

Le front importe `mission.ts` par l'alias `@shared` (`src/lib/billing/mission.ts`). `grille.ts`, `billing.types.ts`,
`actionCosts.ts` et `pricingPolicy.ts` l'importent par **chemin relatif** : ils sont chargés par les tests Node
(`npm test`), qui ne résolvent pas les alias de Vite (même raison que `grille.ts` → `./planAccess.ts`).

## 3. Grille unique de packs de jetons PROPOSÉE (à valider par Albé)

1 jeton = 0,10 € HT (valeur nominale inchangée : débit du chat, devis de mission, soldes existants).

| Pack | Jetons | Prix HT | € / jeton | Remise | Équivalent mission |
|---|---|---|---|---|---|
| `tokens_200` | 200 | **20 €** | 0,100 | 0 % | Pack express (290) avec un abonnement |
| `tokens_1000` | 1 000 | **95 €** | 0,095 | 5 % | Pack Faisabilité (1 190) avec 200 |
| `tokens_2500` | 2 500 | **225 €** | 0,090 | 10 % | 2 missions Faisabilité |
| `tokens_5000` | 5 000 | **425 €** | 0,085 | 15 % | Pack Dossier banque (4 790) |

Marge plancher : le chat débite 3 × le coût fournisseur ; au pack le plus remisé, 3 × 0,85 = **2,55 ×** (test).

**Écarts avec l'existant**

| | Avant (`grille.ts`) | Avant (`credit_packs`) | Après |
|---|---|---|---|
| Nombre de packs | 3 | 6 | 4 |
| Plus petit pack | 100 j. / 10 € | 20 cr. / 4,90 € | 200 j. / 20 € |
| Plus grand pack | 2 000 j. / 160 € | 1 000 cr. / 119 € | 5 000 j. / 425 € |
| Prix du jeton | 0,08 à 0,10 € | 0,119 à 0,245 € | 0,085 à 0,10 € |
| Remise maximale | 20 % | — (surcoût jusqu'à +145 %) | 15 % |
| Codes | `tokens_100/500/2000` | uuid | `tokens_200/1000/2500/5000` (anciens codes lisibles, plus vendus) |

Prix à l'acte inchangés (Studio 3D, rapport 29 €, analyse particulier 4,90 €, actions IA en jetons) ; ils sont désormais
dans le catalogue et la table. Modules et packs de mission : prix validés par Albé (D-MC1), voir `MISSION-A-LA-CARTE.md`
§ 4.2-4.3 et § 8.

## 4. Changements de code (AVANT → APRÈS)

Fichiers nouveaux (complets dans le commit) : `supabase/functions/_shared/billing/catalogue.ts`, `catalogue-sql.ts`,
`mission.ts`, `mission.test.ts`, `catalogue-table.test.ts` ; `src/lib/billing/mission.ts`,
`src/lib/billing/grilleCatalogue.test.ts` ; migration, retour arrière, `supabase/scripts/mc0_verification.sql`,
`mc0_scenarios.sql`, `mc0_devis/*.json`.

### 4.1 `src/lib/billing/grille.ts` — packs de jetons

AVANT
```ts
export interface PackJetons {
  code: "tokens_100" | "tokens_500" | "tokens_2000";
  jetons: number;
  prixHT: number;
}

export const PACKS_JETONS: readonly PackJetons[] = [
  { code: "tokens_100", jetons: 100, prixHT: 10 },
  { code: "tokens_500", jetons: 500, prixHT: 45 },
  { code: "tokens_2000", jetons: 2000, prixHT: 160 },
];
```
APRÈS
```ts
export type PackJetons = PackJetonsCatalogue;

/**
 * Packs de jetons — grille unique MC-0 (200 / 1 000 / 2 500 / 5 000 jetons), identique à la table credit_packs
 * après la migration 20261201120000. Avant MC-0 : 100 / 500 / 2 000 ici, 20 à 1 000 crédits en base.
 */
export const PACKS_JETONS: readonly PackJetons[] = PACKS_JETONS_CATALOGUE;

// ── Mission à la carte (MC-0) ────────────────────────────────────────────────

/** Modules et packs de la mission à la carte, pour l'affichage des tarifs (le devis : src/lib/billing/mission.ts). */
export const MISSION_A_LA_CARTE = {
  modules: MODULES_MISSION,
  packs: PACKS_MISSION.map((p) => ({ ...p, sommeModulesHT: sommeModulesPackHT(p) })),
} as const;
```

### 4.2 `src/lib/billing/grille.ts` — valeur du jeton et prix à l'acte

AVANT
```ts
/** Valeur d'un jeton, partout dans l'application. 1 jeton = 0,10 € HT. */
export const JETON_VALEUR_EUR = 0.1;
// …
  prixHT: 29,
// …
    { code: "image_4k", libelle: "Image 4K", prixHT: 149, detail: "1 vue extérieure ou intérieure" },
```
APRÈS
```ts
/** Valeur d'un jeton, partout dans l'application. 1 jeton = 0,10 € HT (catalogue unique). */
export const JETON_VALEUR_EUR = JETON_VALEUR_CATALOGUE;

/** Version de la grille affichée (catalogue unique, table billing_catalogue_versions). */
export const VERSION_GRILLE_TARIFS = VERSION_GRILLE;

/** Prix HT d'un acte du catalogue unique (lève une erreur si le code n'existe pas : grille désynchronisée). */
function prixActe(code: string): number { … }
// …
  prixHT: prixActe("rapport_faisabilite_parcelle"),
  detail: "Pack express de la mission à la carte : parcelle, PLU, risques",
// …
    { code: "image_4k", libelle: "Image 4K", prixHT: prixActe("image_4k"), detail: "1 vue extérieure ou intérieure" },
```
(Les 12 prix à l'acte et dépassements du Studio suivent le même modèle ; montants inchangés.)

### 4.3 `src/lib/billing/billing.types.ts`

AVANT
```ts
export type TokenPackCode =
  | "tokens_100"
  | "tokens_500"
  | "tokens_2000";
```
APRÈS
```ts
export type TokenPackCodeVendu = CodePackJetons;
export type TokenPackCode = CodePackJetons | CodePackJetonsHistorique;
```

### 4.4 `src/lib/billing/catalog.ts`

AVANT
```ts
export function getTokenPackEntry(
  code: TokenPackCode
): TokenPackCatalogEntry {
  return TOKEN_PACK_CATALOG[code];
}
```
APRÈS
```ts
export function getTokenPackEntry(
  code: TokenPackCode
): TokenPackCatalogEntry | null {
  return (TOKEN_PACK_CATALOG as Partial<Record<TokenPackCode, TokenPackCatalogEntry>>)[code] ?? null;
}
```
(`TOKEN_PACK_CATALOG` est typé `Record<TokenPackCodeVendu, …>` ; `savings_pct` = `remisePct` du catalogue. Aucun
appelant de `getTokenPackEntry` dans `src/` hors réexport.)

### 4.5 `src/lib/billing/actionCosts.ts`

AVANT
```ts
export const ACTION_COSTS = {
  copilot_quick:      5,
  // …
  export_rapport_ia:  10,   // Anthropic sonnet, jusqu'a 8 600 tokens (~0,25 € reel)
} as const;
```
APRÈS
```ts
import { ACTES_JETONS } from "../../../supabase/functions/_shared/billing/catalogue.ts";
type ActionCostsDocumentes = {
  copilot_quick:      5,
  // … (mêmes lignes commentées)
  export_rapport_ia:  10,   // Anthropic sonnet, jusqu'a 8 600 tokens (~0,25 € reel)
};

/** Coûts en jetons des actions IA : catalogue unique ; le type ci-dessus refuse à la compilation tout écart. */
export const ACTION_COSTS: Readonly<ActionCostsDocumentes> = ACTES_JETONS;
```

### 4.6 `src/lib/billing/pricingPolicy.ts`

AVANT
```ts
export const MARGIN = 3;
export const USD_TO_EUR = 0.95;
```
APRÈS
```ts
import { MARGE_CHAT, USD_VERS_EUR } from "../../../supabase/functions/_shared/billing/catalogue.ts";
export const MARGIN = MARGE_CHAT; // 3, catalogue unique (MC-0)
export const USD_TO_EUR = USD_VERS_EUR; // 0,95, catalogue unique (MC-0)
```

### 4.7 `src/pages/JetonsPage.tsx` — 4 packs, mention de paiement

AVANT
```tsx
            <div className="grid gap-5 md:grid-cols-3">
              {[
                { icon: Ticket,   color: "text-amber-500",  label: "Pack découverte", pack: PACKS_JETONS[0], desc: "…" },
                { icon: Sparkles, color: "text-sky-500",    label: "Pack standard",   pack: PACKS_JETONS[1], desc: "…" },
                { icon: History,  color: "text-indigo-500", label: "Pack intensif",   pack: PACKS_JETONS[2], desc: "…" },
              ].map(…)
```
APRÈS
```tsx
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              {PACKS_JETONS.map((pack, i) => ({
                ...PRESENTATION_PACKS[i % PRESENTATION_PACKS.length],
                qty: pack.jetons,
                prix: pack.prixHT,
                remise: pack.remisePct,
              })).map(({ icon: Icon, color, label, qty, prix, remise, desc }) => ( … ))}
            </div>
            {!PAIEMENT_EN_LIGNE_DISPONIBLE && (
              <p className="text-sm text-slate-500">
                {MESSAGE_PAIEMENT_INDISPONIBLE}. 1 jeton = 0,10 € HT.
              </p>
            )}
```
Aucun bouton d'achat ajouté (paiement en ligne désactivé, `PAIEMENT_EN_LIGNE_DISPONIBLE = false`).

### 4.8 `src/components/billing/GrilleTarifaire.tsx` (/tarifs, /abonnement)

AVANT
```tsx
                <span>{p.jetons.toLocaleString("fr-FR")} jetons</span>
…
      <GrilleStudio3D />
```
APRÈS
```tsx
                <span>
                  {p.jetons.toLocaleString("fr-FR")} jetons
                  {p.remisePct > 0 && <span className="text-emerald-600"> (−{p.remisePct} %)</span>}
                </span>
…
      {/* Mission à la carte (MC-0) : packs et modules disponibles aujourd'hui, prix du catalogue unique */}
      <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5"> … packs (prix barré = somme des
        modules, « bientôt » si non ouvert), modules disponibles, règle de remboursement, mention professionnelle … </div>

      <GrilleStudio3D />
```

### 4.9 `src/spaces/admin/pages/Tarifs.tsx`

AVANT
```ts
const COUT_REEL_PAR_JETON_EUR = JETON_VALEUR_EUR / 3;
```
APRÈS
```ts
import { MARGIN } from "@/lib/billing/pricingPolicy";
const COUT_REEL_PAR_JETON_EUR = JETON_VALEUR_EUR / MARGIN;
```

## 5. Migration de facturation (écrite, NON appliquée) et retour arrière

Fichiers : `supabase/migrations/20261201120000_mc0_catalogue_facturation.sql` (après `20261201100500` D-3 ; dernière
migration distante `20261130200946`) ; `supabase/migrations_rollback/20261201120000_mc0_catalogue_facturation_rollback.sql`.
Comme pour les migrations M1-M7 : **ne pas utiliser `supabase db push`** (historique distant aux noms différents) ;
appliquer en préproduction d'abord, par l'éditeur SQL ou `apply_migration`.

| Partie | Contenu |
|---|---|
| 1. Catalogue | `billing_catalogue_versions` (version, empreinte, jeton = 0,1, une seule active) ; `billing_catalogue` (genre, code, prix €, prix jetons = € × 10 par contrainte, statut d'offre, détails jsonb) ; déclencheur de gel ; RLS lecture publique, aucune écriture client ; bloc **généré** (51 lignes) ; vue `v_billing_catalogue` (`security_invoker`) ; `_billing_prix_module_jetons()` (paliers, version réduite) |
| 2. `credit_packs` | colonnes `code`, `version_grille` ; contrainte `credits > 0 and price_eur >= 0` ; 6 anciens packs `is_active = false` (non supprimés) ; 4 packs du catalogue insérés ; privilèges d'écriture retirés à `anon`/`authenticated` |
| 3. Missions | type `mission_carte` ; index unique partiel : **une** mission à la carte active par compte (D-MC3) ; table `agent_mission_modules` (forfait figé `prix_jetons`, `prix_base_jetons`, `pack_code`, `depend_de`, `statut`, `jetons_debites`, `jetons_rembourses`, **`resultat_visible_le`**, `verifie_le`, `artefact_ids`, `job_type`/`job_id` vers `v_jobs`, `version_source_id`, `regle_le`) |
| Contraintes | `livre` ⇒ artefact + `verifie_le` ; débit **ou** remboursement ; débit + remboursement ≤ forfait ; **`resultat_visible_le` renseigné ⇒ aucun remboursement** (règle d'Albé inscrite en base) ; réglé ⇒ statut final |
| Déclencheurs | protection (forfait, dépendances, identité figés ; `resultat_visible_le` ineffaçable ; ligne réglée figée) ; plafond différé (somme des forfaits ≤ `devis.jetons_max`, somme débitée ≤ `jetons_reserves`) ; transitions → `job_evenements` (`job_type = 'mission'`) ; D-MC8 : `agent_mission_debits` refuse tout débit à l'étape d'une mission à la carte ; une mission à la carte ne quitte `devis` que si ses lignes totalisent le devis |
| RPC (service_role seul, garde `est_appel_service_role()`) | `mission_carte_enregistrer_devis(mission, devis)` revérifie TOUT contre la table (version et empreinte, modules disponibles, prix de base, forfaits hors pack, packs, dépendances, total = `jetons_max`, échéance ≤ 25 h) puis insère les lignes ; `mission_module_demarrer(module, job_type, job_id)` (mission réservée, amonts livrés) ; `mission_module_marquer_visible(module)` ; `mission_module_terminer(module, 'livre'│'echec'│'annule', artefacts, raison)` (débit au livrable vérifié ; échec/annulation : débit si visible, sinon remboursement ; cascade des dépendants non démarrés ; débit borné au reste de la réservation, excédent absorbé) ; `mission_carte_cloturer(mission, rapport)` (règle le reste, `agent_mission_cloturer`, puis `agent_mission_regler` : débit réel = `least(consommés, réservés)`, reste rendu) |
| Vue | `v_mission_carte_modules` (`security_invoker`, vocabulaire de `v_jobs`) pour le bloc `progression_taches` |

Aucune écriture directe dans `credit_transactions` ni `credit_accounts` par les nouvelles RPC : la réservation et le
règlement passent par `agent_mission_reserver` / `agent_mission_regler` existants (P0 R3). **Aucun solde n'est modifié**
par la migration (vérifié par test et par l'exécution sur bouchon).

**Compatibilité vérifiée**
- `agent_missions` : `devis.jetons_max` et `devis.expire_le` lus tels quels par `agent_mission_valider_devis` et
  `agent_mission_reserver` ; `_agent_missions_proteger` et `_agent_missions_plafond` inchangés ; le nouveau déclencheur
  `agent_missions_c_carte_devis` s'exécute après eux (ordre alphabétique) et ne vise que `mission_carte`.
- M6 : `job_evenements` et `v_jobs` **non modifiés** ; une mission à la carte apparaît dans `v_jobs` comme `mission`,
  `sous_type = 'mission_carte'` ; le détail par module est dans `v_mission_carte_modules`.
- MC-M1 (catalogue) : fait (table et fichier, emplacement `_shared/billing/`). MC-M2 (lignes de modules) : fait. MC-M3
  (type) : fait ; `etapes_max <= 40` conservé (plafond des tours d'orchestration). MC-M4 (`projet_artefacts`) : **non
  fait** (P4) ; en attendant, `artefact_ids uuid[]` + `verifie_le`, sans clé étrangère. MC-M5 (exécutant `moteur`) :
  `job_type` de la ligne accepte déjà `moteur` ; `job_evenements` / `v_jobs` à étendre par T1.5. MC-M6 (coûts par
  module) : colonnes `cout_ia_eur`, `temps_machine_s` ; `usage_couts.ref_type = 'mission_module'`, `ref_id = id de la
  ligne` ; vue de marge à écrire avec T1.8. MC-M7 (pièces jointes) : hors périmètre. MC-M8 (RPC) : fait.

**Exécution réelle (bouchon PostgreSQL 16, espace de travail cloud)** : migration OK ; rejouée OK (idempotente) ;
`mc0_scenarios.sql` → `MC0_SCENARIOS_OK` ; `mc0_verification.sql` → `0 ECHEC` sur 22 contrôles ; retour arrière →
schéma `pg_dump -s` **identique** à l'avant (aux jetons `\restrict` près) et 6 anciens packs actifs ; retour arrière
refusé quand une mission `mission_carte` existe. Le bouchon reproduit les tables et fonctions de facturation lues en
production ; ce n'est pas la base réelle : à rejouer en préproduction.

## 6. Ce que l'agent B (ou l'intégrateur) doit reporter dans `supabase/functions/**`

Je n'ai rien modifié sous `supabase/functions/` hors du nouveau dossier `_shared/billing/` (3 modules + 2 tests ;
`featureBilling.ts` intact).

1. `copilot-chat/index.ts` l. 438-440 et `agent-proactif-v1/logique.ts` l. 86 : remplacer les constantes recopiées par
   `import { JETON_VALEUR_EUR as JETON_VALUE_EUR, MARGE_CHAT as MARGIN, USD_VERS_EUR as USD_TO_EUR } from '../_shared/billing/catalogue.ts';`
   (le test `catalogue-table.test.ts` vérifie aujourd'hui l'égalité des valeurs ; à adapter après le report).
2. `copilot-chat/agent/devis.ts` : `DEVIS_VALIDITE_MS` depuis `../../_shared/billing/catalogue.ts` ; ajouter
   `calculerDevisCarte` = `calculerDevisMission(selection, { maintenant: Date.now(), etats })` (`_shared/billing/mission.ts`).
   Le prix envoyé par le navigateur n'est jamais repris : seule la sélection l'est.
3. Orchestrateur, type `mission_carte` : créer la mission (`type = 'mission_carte'`, statut `devis`) ; appeler
   `mission_carte_enregistrer_devis(mission_id, devis)` avec le devis calculé côté serveur ; confirmation utilisateur par
   `agent_mission_valider_devis` (existant) ; `agent_mission_reserver` (existant) ; pour chaque module :
   `mission_module_demarrer` → **`mission_module_marquer_visible` au moment où un bloc montrant une partie du résultat
   est envoyé au chat** → `mission_module_terminer(module, 'livre', artefact_ids)` ou `('echec' | 'annule', '{}', raison)` ;
   à la fin `mission_carte_cloturer`. Ne **jamais** appeler `agent_mission_debiter` pour ce type (refusé en base, D-MC8).
4. `_shared/billing/featureBilling.ts` `TARIFS` : `facade_ia: 40` → débiter selon la qualité (`ACTES_JETONS.facade_low /
   medium / high` : 10 / 20 / 40) ou afficher 40 partout ; supprimer `rehab_analyse_plan` et `rehab_transcription`
   (fonctions en 410) ; importer les montants depuis `ACTES_JETONS`. Mettre à jour le dernier test de
   `catalogue-table.test.ts`, qui fige aujourd'hui l'écart.
5. `stripe-webhook/index.ts` l. 47-49 (quand Stripe sera déployé) : correspondance vers `tokens_200`, `tokens_1000`,
   `tokens_2500`, `tokens_5000` ; garder les anciens codes en lecture ; ajouter une clé d'idempotence (identifiant de
   paiement) à `purchase_credit_pack` (I-4).

## 7. Tests exacts et résultats

Toutes les commandes ci-dessous ont **terminé** (aucune coupée) ; résultats relevés le 01/12/2026.

| Test | Commande (VM, racine du worktree) | Résultat |
|---|---|---|
| Devis, dépendances, packs, arrondis, plafond, remboursement | `node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/mission.test.ts` | **21/21** |
| Cohérence catalogue ⇄ migration ⇄ devis figés ⇄ constantes serveur ⇄ retour arrière | `node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/catalogue-table.test.ts` | **10/10** |
| Front : grille ⇄ catalogue, actions IA, mission exposée, paiement désactivé (+ tests billing existants) | `node --test src/lib/billing/grilleCatalogue.test.ts src/lib/billing/grille.test.ts src/lib/billing/planAccess.test.ts src/lib/billing/studio3d.test.ts` | **13/13** (ensemble des 6 fichiers : 44/44) |
| Tests Node qui importent la facturation ou les pages touchées (26 fichiers) | `node --test <26 fichiers>` | 216/220 ; les **4 échecs existent à l'identique** sur `mimmoza-front-v2-integ` (même commande, 211/215) : `vis71StyleFacade`, `filtreVente`, deux rendus statiques Studio — sans lien avec MC-0 |
| SQL : migration, idempotence, scénarios, politiques, retour arrière | PostgreSQL 16 jetable (cloud) : bouchon + migration ×2 + `mc0_scenarios.sql` + `mc0_verification.sql` + retour arrière + `pg_dump -s` avant/après | migration OK ×2 ; `MC0_SCENARIOS_OK` ; `0 ECHEC` (22 contrôles) ; schéma identique après retour arrière |
| tsc ciblé (module partagé + tests) | `node node_modules/typescript/bin/tsc -p _to_delete/mc0/tsconfig.mc0-shared.json` | **rc 0** |
| tsc ciblé (front : grille, catalog, types, actionCosts, pricingPolicy, mission, index, JetonsPage, GrilleTarifaire, Tarifs admin, FAQ) | `node node_modules/typescript/bin/tsc -p _to_delete/mc0/tsconfig.mc0-front.json` | 1 erreur **préexistante**, identique sur la référence `-integ` : `adminAnalytics.ts(130,30) Cannot find name 'require'` (fichier non touché, tiré par `index.ts`) |
| ESLint (configuration du dépôt) | `node node_modules/eslint/bin/eslint.js --no-warn-ignored <15 fichiers modifiés ou créés>` | **0 erreur, 0 avertissement** (une erreur `no-unused-vars` dans `actionCosts.ts` corrigée) |
| `npm test` complet, Deno | non lancés : `npm test` (187+ fichiers) dépasse la coupure des appels (8-85 s) ; Deno absent | **non exécutés** — à lancer sous Windows (§ 9) |

Scénarios SQL (`supabase/scripts/mc0_scenarios.sql`, base jetable seulement, tout est annulé par `ROLLBACK`) :
S1 prix falsifié refusé (`PRIX_INCORRECT`), mission non « à la carte » refusée, devis exact enregistré (1 190),
second enregistrement idempotent, empreinte fausse refusée (`CATALOGUE_DESYNCHRONISE`), débit à l'étape refusé (D-MC8) ;
S2 RPC et écritures interdites au client, RLS (le propriétaire lit 6 lignes, un autre 0), catalogue public, 4 packs
visibles, réservation 1 190, solde 810 ; S3 seconde mission à la carte active refusée ; S4 démarrage avant l'amont
refusé, « livré » sans artefact refusé, M01 livré → 71 débités, idempotent ; S5 **M03 montré puis en échec → 151
débités, pas de remboursement**, M06 et M13 non démarrés retirés et remboursés, ligne réglée figée, **contrainte :
remboursement d'un module visible refusé**, `resultat_visible_le` ineffaçable ; S6 **M04 sans rien de visible →
remboursé**, plus montrable ensuite ; S7 clôture : M05 en cours mais montré → débité ; consommé 452 = 71 + 151 + 230 ;
débité + remboursé = 1 190 ; solde final 1 548 (reste de la réservation rendu) ; clôture idempotente ; transitions dans
`job_evenements` ; S7b mission jamais lancée → annulée, aucun jeton bougé ; S8 plafond (forfaits > devis) refusé ;
S9 grille publiée figée.

## 8. Commit

Un commit sur `mc-jetons` (plomberie : index temporaire, `write-tree` / `commit-tree` / `update-ref`), parent
`79c25a89`. Hors commit (suppression interdite) : `_to_delete\mc0\` (morceaux de la migration, configurations tsc,
devis de travail), lien `node_modules` de la VM, verrou déplacé `mimmoza-front-v2\.git\stale-jetons-index-lock-1`.
Les deux documents du Studio (`mimmozia-studio\docs\mon-petit-promoteur\MISSION-A-LA-CARTE.md`,
`DECISIONS-A-PRENDRE.md`) ne sont pas suivis par git dans ce dépôt : modifiés sur disque, par ajouts, non commités.

## 9. Commandes PowerShell

```powershell
# Jonction node_modules (remplace le lien créé par la VM, illisible sous Windows) et déverrouillage du worktree
cmd /c rmdir C:\Users\maigr\Dev\mimmoza-front-v2-jetons\node_modules
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-jetons\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-jetons

# Remettre l'index du worktree sur la tête de la branche (le commit a été fait par plomberie)
cd C:\Users\maigr\Dev\mimmoza-front-v2-jetons
git read-tree HEAD
git status --short

# Tests MC-0
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts
node --test src/lib/billing/grilleCatalogue.test.ts src/lib/billing/grille.test.ts
npx tsc -p _to_delete/mc0/tsconfig.mc0-shared.json
npx eslint src/lib/billing src/pages/JetonsPage.tsx src/components/billing/GrilleTarifaire.tsx src/spaces/admin/pages/Tarifs.tsx supabase/functions/_shared/billing
npm test

# Régénérer le bloc SQL du catalogue (nouvelle grille = nouvelle version, dans une NOUVELLE migration)
node --experimental-transform-types --no-warnings -e "import('./supabase/functions/_shared/billing/catalogue-sql.ts').then(m => console.log(m.catalogueEnSql()))"

# Préproduction SEULEMENT (jamais en production avant validation) : migration, scénarios, vérification
$D = "supabase/scripts/mc0_devis"
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261201120000_mc0_catalogue_facturation.sql
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -v devis="$(Get-Content -Raw $D/devis_faisabilite.json)" -v devis_faux="$(Get-Content -Raw $D/devis_falsifie.json)" -v devis_m04="$(Get-Content -Raw $D/devis_m04.json)" -f supabase/scripts/mc0_scenarios.sql
psql $env:PREPROD_DB_URL -f supabase/scripts/mc0_verification.sql
# Retour arrière si besoin
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations_rollback/20261201120000_mc0_catalogue_facturation_rollback.sql
```
(Le passage d'un JSON à `psql -v` depuis PowerShell est sensible aux guillemets : en cas d'erreur, lancer ces scripts
depuis WSL ou Git Bash avec `-v devis="$(cat …)"`, ou coller le contenu dans l'éditeur SQL de Supabase en préproduction.)

## 10. Récapitulatif pour Codex

```
MIMMOZA — LOT MC-0 « Jetons harmonisés et grille des missions » (01/12/2026)
Dépôt site mimmoza-front-v2, worktree C:\Users\maigr\Dev\mimmoza-front-v2-jetons, branche mc-jetons (depuis
mpp-integration 79c25a89), 1 commit, rien de poussé, rien de déployé, AUCUNE migration appliquée, aucun solde touché.

DÉCISIONS D'ALBÉ (01/12/2026) APPLIQUÉES
- Prix des modules et packs de la mission à la carte VALIDÉS (M01 9 €, M03 19 €, M04 5 €, M05 29 €, M06 49 €,
  M13 39 €… ; pack express 29 €, Faisabilité 119 €, Dossier banque 479 €, Commercialisation 3 390 €). 1 jeton = 0,10 € HT.
- Remboursement : un module n'est remboursé QUE s'il n'a produit AUCUN résultat visible ; dès qu'une partie a été
  montrée (chiffres, plan partiel, une image, rapport incomplet), pas de remboursement ; les modules dépendants non
  démarrés sont remboursés ; plafond = devis.
- D-MC3 à D-MC10 validés : une mission à la carte active par compte ; jetons (Stripe plus tard > 500 €) ; pas de délai
  garanti ; actualisation 50 % calculs / 100 % rendus ; mention « à valider par un professionnel » ; messages inclus ;
  rapport express 29 € ; lecture de plan incluse.

SOURCE UNIQUE
- supabase/functions/_shared/billing/catalogue.ts : packs de jetons, actes (Studio, rapport, actions IA en jetons),
  21 modules M01-M19 (+M12a/b, M13b) avec dépendances (obligatoire / substituable / conseillée), 4 packs de mission ;
  VERSION_GRILLE '2026-12-a', empreinte FNV-1a '0a393c07'.
- Table sœur billing_catalogue (+ billing_catalogue_versions), remplie par un bloc généré (catalogue-sql.ts) ; test
  d'égalité à l'octet ; RPC refuse un devis d'empreinte différente.
- supabase/functions/_shared/billing/mission.ts (PUR) : calculerDevisMission (dépendances ajoutées et expliquées,
  modules « bientôt » / « impossible ici » écartés, ordre topologique, packs disjoints les moins chers, répartition du
  pack au plus fort reste, actualisation, plafond, échéance 24 h, jetons_max) ; decisionModule / reglerMission (règle
  de remboursement d'Albé, cascade, plafond). Front : src/lib/billing/mission.ts l'importe via @shared.
- Front aligné : grille.ts (PACKS_JETONS, prix à l'acte, JETON_VALEUR_EUR, MISSION_A_LA_CARTE), catalog.ts,
  billing.types.ts (TokenPackCode = nouveaux + anciens codes), actionCosts.ts, pricingPolicy.ts (MARGIN, USD_TO_EUR),
  JetonsPage (4 packs, mention « paiement en ligne bientôt disponible », aucun bouton d'achat), GrilleTarifaire
  (bloc mission à la carte), admin Tarifs.

GRILLE DE PACKS DE JETONS PROPOSÉE (À VALIDER PAR ALBÉ)
  200 j. 20 € (0 %) · 1 000 j. 95 € (−5 %) · 2 500 j. 225 € (−10 %) · 5 000 j. 425 € (−15 %).
  Avant : grille.ts 100/10 €, 500/45 €, 2 000/160 € ; credit_packs 20/4,90 € … 1 000/119 € (0,119-0,245 €/jeton).

MIGRATION supabase/migrations/20261201120000_mc0_catalogue_facturation.sql (+ migrations_rollback/…_rollback.sql)
- catalogue + RLS lecture publique ; credit_packs : colonnes code/version_grille, 6 anciens packs désactivés (non
  supprimés), 4 nouveaux, privilèges d'écriture retirés à anon/authenticated.
- agent_missions.type + 'mission_carte' ; index unique : 1 mission à la carte active par compte.
- agent_mission_modules : forfait figé par ligne, resultat_visible_le (ineffaçable), contrainte « visible ⇒ jamais
  remboursé », « livré ⇒ artefact vérifié », plafond différé (forfaits ≤ devis, débits ≤ réservé), transitions dans
  job_evenements (job_type 'mission'), D-MC8 : agent_mission_debits refuse un débit à l'étape pour ce type.
- RPC service_role : mission_carte_enregistrer_devis (revérifie tout contre la table), mission_module_demarrer,
  mission_module_marquer_visible, mission_module_terminer, mission_carte_cloturer (→ agent_mission_regler existant).
- Vue v_mission_carte_modules (security_invoker). M6 / v_jobs non modifiés.
- Exécutée sur un bouchon PostgreSQL 16 : OK, idempotente, scénarios OK, 0 ECHEC aux 22 contrôles de politiques,
  retour arrière → schéma identique. À rejouer en préproduction avant toute production ; pas de supabase db push.

TESTS : mission.test.ts 21/21 ; catalogue-table.test.ts 10/10 ; grilleCatalogue.test.ts + tests billing 13/13 ;
26 fichiers touchant la facturation 216/220 (4 échecs préexistants identiques sur la référence) ; tsc ciblé rc 0
(front : 1 erreur préexistante adminAnalytics.ts) ; ESLint 0. npm test complet et Deno : NON exécutés.

À FAIRE PAR L'AGENT B (supabase/functions, non touché) : constantes MARGIN/USD_TO_EUR/JETON du chat et de la veille
depuis _shared/billing/catalogue.ts ; devis.ts → calculerDevisMission ; orchestrateur mission_carte (séquence des RPC,
appeler mission_module_marquer_visible dès qu'un résultat partiel est montré, jamais agent_mission_debiter) ;
featureBilling.TARIFS (facade_ia 40 vs 10/20/40, retirer rehab_*) ; stripe-webhook (nouveaux codes, idempotence).

POINTS OUVERTS POUR ALBÉ : valider la grille de packs ; le pack Commercialisation ajoute M01+M03+M06 (77 €) si la
faisabilité n'est pas déjà faite ; 1 000 + 200 jetons (115 €) couvrent le pack Faisabilité à 119 € ; credit_accounts
modifiable par un admin depuis le navigateur sans journal (I-6) ; deux soldes divergents (I-7).
```

---

# MC-0b « Un seul solde de jetons, et un journal pour chaque modification par l'administrateur »

Date : 01/12/2026. Branche `mc-jetons`, à la suite de `1941ae1a`. Rien n'est poussé, rien n'est déployé, aucun paquet
installé, aucune migration appliquée. Base `fwvrqngbafqdaekbdfnm` lue en SELECT seulement (structure, définitions,
comptages ; aucune donnée personnelle). Aucun solde de `credit_accounts` modifié.

## MC-0b.0 Fil de l'eau (UTC)

- 17:35 Lecture : § 1 de ce journal (I-6, I-7), `SECURITE-P0-journal.md` (`git show mpp-integration:…`, § 2 et § 7),
  migrations P0 `20261130230000` et `20261130230300`.
- 17:40-17:55 Audit en base (SELECT) : politiques, privilèges, colonnes, contraintes de `credit_accounts`,
  `billing_profiles`, `credit_transactions`, `token_ledger` ; toutes les fonctions de `public` qui citent
  `token_balance`, `credit_accounts` ou `billing_profiles` ; vues ; comptages de divergence.
- 17:55 Audit du code (grep `src/`, `supabase/functions/`).
- ~18:00 Coupure du serveur (session interrompue après ~19 min) ; reprise : vérifié `git log` (tête `1941ae1a`, rien
  de commité), aucun fichier MC-0b écrit, aucun verrou `index.lock` nouveau ; ce fil reprend ici.
- 18:05-18:20 Bouchon PostgreSQL 16 jetable (espace de travail cloud) reconstruit pour MC-0b : tables de facturation
  (colonnes, contraintes, RLS, politiques et privilèges de production), **13 fonctions qui débitent ou créditent recopiées
  à l'identique** (`pg_get_functiondef`), `apply_token_ledger_entry`, vue `admin_user_billing_summary`, déclencheur
  `on_auth_user_created_credits`, privilèges EXECUTE de production. Le serveur PostgreSQL du cloud s'était arrêté avec la
  coupure : redémarré.
- 18:20-18:35 Migration `20261201140000_mc0b_solde_unique.sql` et retour arrière écrits ; exécutés sur le bouchon :
  migration OK, rejouée OK (idempotente), retour arrière → `pg_dump -s` identique à l'avant (lignes triées : seul l'ordre
  des entrées d'ACL diffère, mêmes droits).
- 18:35-18:50 Script de vérification (`supabase/scripts/mc0b_verification.sql`, 17 contrôles), scénarios
  (`mc0b_scenarios.sql`, 70 assertions), rapprochement facultatif (`mc0b_rapprochement_token_balance.sql`, NON exécuté
  sur Supabase ; essai à blanc sur la base jetable, données synthétiques, terminé par ROLLBACK). Exécution complète
  (`supabase/scripts/mc0b_bouchon/run.sh`) : voir MC-0b.6. Contrôle négatif : les scénarios lancés SANS la migration
  échouent dès la 1re assertion (le client peut écrire son solde : faille I-6 reproduite sur le bouchon).
- 18:50 Fichiers SQL recopiés dans le worktree (migration, retour arrière, 3 scripts, bouchon).
- 18:50-19:20 Front : `Utilisateurs.tsx` (3 RPC, motif), module pur `src/spaces/admin/lib/modificationSolde.ts` + test,
  `tokenLedger.ts`, `adminAnalytics.ts`, `subscriptions.ts`, `billing.types.ts`. Catalogue : statut de la grille.
  Documents du Studio (ajouts). Tests, tsc ciblé.
- 19:20-19:45 ESLint : lancé depuis le worktree, coupé 3 fois (chargement de `@typescript-eslint` depuis le disque
  Windows monté : 20 à 40 s par paquet, aucun cache) — **résultats non comptés**. Contournement : copie locale dans la
  VM (`$HOME/lint`, hors dépôt) des paquets ESLint/TypeScript et de copies **identiques** (vérifiées par `cmp`) des
  9 fichiers, même `eslint.config.js` ; exécution terminée en 32 s.

## MC-0b.1 Audit : qui lit et qui écrit chaque solde (01/12/2026)

Comptages en base (SELECT, aucune donnée personnelle) : 13 comptes, 13 profils, les 13 ont les deux lignes ;
**13 comptes divergents sur 13** : `credit_accounts` plus grand sur 12 (où `token_balance` = 0), plus petit sur 1 ;
Σ `current_credits` = 4 921, Σ `token_balance` = 847 ; `token_ledger` : 0 ligne ; `credit_transactions` : 1 106 lignes,
dont 35 `admin_grant` (toutes avec une description).

| Solde | Lecteurs (avant MC-0b) | Écrivains (avant MC-0b) |
|---|---|---|
| `credit_accounts.current_credits` | Front : `DashboardHomePage`, `JetonsPage`, `ComptePage`, `copilotClient`, `projectUnlock`, `Utilisateurs` (via `admin_users_list`). Edge : `agent-proactif-v1`, `emails-cycle-vie`, `_shared/billing/featureBilling.ts`, `delete-account-v1` (suppression). SQL : `admin_users_list`, `admin_dashboard_metrics`, `agent_mission_valider_devis`, toutes les RPC de débit | 13 fonctions SECURITY DEFINER (propriétaire `postgres`) : `copilot_reserve/settle/refund_credits`, `feature_spend/refund_credits`, `spend_credits`, `debit_quick_analysis`, `refund_quick_analysis`, `debloquer_apporteur_deal`, `unlock_project`, `purchase_credit_pack`, `handle_new_user_credits`, `admin_attribuer_jetons`. **Plus (I-6)** : politiques `credit_accounts_insert_admin` / `credit_accounts_update_admin` et privilèges INSERT/UPDATE/DELETE/TRUNCATE de `anon` et `authenticated` → écriture directe possible depuis un navigateur admin, sans journal |
| `billing_profiles.token_balance` | Front : `tokenLedger.getTokenBalance` (aucun appelant), `adminAnalytics.buildAdminUserBillingView` (aucun appelant ; `index.ts` les réexporte, personne n'importe `@/lib/billing`). SQL : vue `admin_user_billing_summary` (aucun lecteur dans le code ; pas de SELECT pour `authenticated`) | SQL : `apply_token_ledger_entry` (+ journal `token_ledger`), appelée par `stripe-webhook` (Stripe non déployé) et `tokenLedger.writeLedgerEntry` (aucun appelant). Front : `subscriptions.getOrCreateBillingProfile` insère `token_balance: 2` (aucun appelant ; refusé par la RLS : `billing_profiles` n'a qu'une politique SELECT) |

Signalé, non modifié : `src/spaces/admin/services/adminStorage.ts` `addAdminUserTokens` écrit
`admin_users.tokens_remaining`, colonne **inexistante** en base (code de prototype, aucun appelant) ;
`billing_profiles` garde INSERT/UPDATE/DELETE pour `anon`/`authenticated` (bloqués par la RLS, à retirer dans un lot
ultérieur) ; `copilot_credit_ledger` / vue `copilot_credits_balance` : ancien troisième compteur, vide.

## MC-0b.2 Migration `20261201140000_mc0b_solde_unique.sql` (écrite, NON appliquée)

Retour arrière : `supabase/migrations_rollback/20261201140000_mc0b_solde_unique_rollback.sql`. Vérification :
`supabase/scripts/mc0b_verification.sql`. Scénarios : `supabase/scripts/mc0b_scenarios.sql`. Bouchon et exécution :
`supabase/scripts/mc0b_bouchon/` (`stub.sql`, `stub_fonctions.sql`, `stub_p0.sql`, `donnees.sql` synthétiques, `run.sh`).

| Partie | Contenu |
|---|---|
| 0 | Refuse de s'appliquer si SÉCURITÉ P0 n'est pas en place (`_garde_admin_uniquement`, `admin_attribuer_jetons`) |
| 1. Journal | `credit_transactions` + `admin_id`, `motif`, `solde_avant`, `solde_apres` (nullables) ; contrainte `credit_transactions_admin_motif` (types `admin_grant`/`admin_retrait`/`admin_correction` ⇒ motif ≥ 3 caractères), **NOT VALID** : l'historique n'est ni réécrit ni rejeté |
| 2. I-6 | `credit_accounts` : suppression de TOUTE politique non-SELECT (boucle sur `pg_policies` + `drop policy if exists` nominatifs) ; REVOKE INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER à `authenticated`, REVOKE ALL à `anon`, GRANT SELECT conservé. Même traitement pour `token_ledger`. Commentaire SQL : source unique |
| 3. RPC | `_admin_mouvement_jetons` (interne, EXECUTE `service_role` seul) : garde admin, motif 3-500 caractères, verrou `for update`, solde + ligne de journal dans la même transaction. `admin_attribuer_jetons(user, montant, description)` : **même signature**, motif désormais obligatoire. `admin_retirer_jetons(user, montant, motif)` : 1-100 000, jamais sous zéro (`SOLDE_INSUFFISANT`). `admin_corriger_solde(user, ancien_solde, nouveau_solde, motif)` : refusée si le solde a changé depuis la lecture (`SOLDE_MODIFIE`), si inchangé (`SOLDE_INCHANGE`), nouveau solde 0-1 000 000 ; journal `admin_correction`, montant = écart, description lisible « Correction admin : 40 → 100. Motif : … ». Les trois : SECURITY DEFINER, `search_path` fixé, gardées par `_garde_admin_uniquement()`, EXECUTE retiré à `public`/`anon` |
| 4. I-7 | `apply_token_ledger_entry` : même signature, même autorisation, même forme de retour ; écrit `credit_accounts` + `credit_transactions` (crédit : compte créé s'il manque ; action admin du `service_role` journalisée en `admin_grant`/`admin_retrait` avec motif = `metadata.note` ou la raison) ; n'écrit plus `token_balance` ni `token_ledger` |
| 5 | Vue `admin_user_billing_summary` (`security_invoker` conservé) : `token_balance` = `coalesce(credit_accounts.current_credits, 0)` (valeur dérivée, nom conservé) ; totaux crédité / consommé lus dans `credit_transactions` |
| 6 | `comment on column billing_profiles.token_balance is 'OBSOLÈTE depuis MC-0b …'` (colonne **conservée**) ; `token_ledger` commentée obsolète |

**Aucun solde de `credit_accounts` n'est modifié** (vérifié par empreinte md5 des soldes avant / après migration et
après retour arrière). Les 13 fonctions de débit/crédit ne sont pas modifiées (seule `admin_attribuer_jetons` l'est, à
signature identique) ; propriétaire `postgres` : ni la RLS ni les privilèges retirés ne les concernent.

Rapprochement facultatif (NON exécuté sur Supabase) : `supabase/scripts/mc0b_rapprochement_token_balance.sql` —
comptages, `update billing_profiles set token_balance = greatest(current_credits, 0)` pour les lignes divergentes,
comptages après, **`rollback` par défaut** (remplacer par `commit` pour appliquer). Essai à blanc sur la base jetable :
13 à réaligner, puis 0, Σ 4 921 = 4 921.

## MC-0b.3 Changements de code (AVANT → APRÈS)

Fichiers nouveaux (complets dans le commit) : `src/spaces/admin/lib/modificationSolde.ts`,
`src/spaces/admin/lib/modificationSolde.test.ts`, `src/lib/billing/grilleValidee.test.ts`, la migration, le retour
arrière, les 3 scripts et le bouchon.

### `src/spaces/admin/pages/Utilisateurs.tsx` — écriture du solde

AVANT
```tsx
async function addCreditsToUser(userId: string, userEmail: string, amount: number): Promise<{ source: "supabase" | "localStorage" }> {
  try {
    const { error } = await supabase.rpc("admin_attribuer_jetons", {
      p_user_id: userId, p_amount: amount, p_description: "Attribution manuelle admin",
    });
    if (error) throw new Error(error.message);
    return { source: "supabase" };
  } catch (supabaseError) {
    // Fallback localStorage …
    const ok = addCreditsLocalStorage(userEmail, amount);
    if (ok) return { source: "localStorage" };
    throw supabaseError;
  }
}
```
APRÈS
```tsx
async function modifierSoldeJetons(m: ModificationSoldePreparee): Promise<number> {
  const { data, error } =
    m.rpc === "admin_attribuer_jetons" ? await supabase.rpc("admin_attribuer_jetons", m.params)
    : m.rpc === "admin_retirer_jetons" ? await supabase.rpc("admin_retirer_jetons", m.params)
    : await supabase.rpc("admin_corriger_solde", m.params);
  if (error) throw new Error(messageErreurSolde(error.message));
  return typeof data === "number" ? data : Number(data ?? m.soldeApres);
}
```
(`addCreditsLocalStorage` et `readLocalCredits` supprimés : plus de solde de secours dans le navigateur.)

### `Utilisateurs.tsx` — fenêtre

AVANT : `AddCreditsModal` — « Ajouter des jetons », un champ montant, boutons +5/+10/+20/+50, solde affiché = solde
`localStorage` s'il existe, sinon `current_credits`, nouveau solde = calcul local.

APRÈS : `SoldeJetonsModal` — « Modifier le solde de jetons », onglets **Ajouter / Retirer / Corriger**, champ montant
(ou nouveau solde), **champ Motif obligatoire** (« inscrit au journal avec votre identifiant, l'ancien et le nouveau
solde »), aperçu du nouveau solde calculé par `preparerModificationSolde`, bouton désactivé tant que la saisie est
invalide ; le tableau affiche le solde **renvoyé par la RPC**.

AVANT
```tsx
                    const localC    = readLocalCredits(user.email);
                    const credits   = localC > 0 ? localC : user.currentCredits;
```
APRÈS
```tsx
                    const credits   = user.currentCredits; // credit_accounts.current_credits (MC-0b)
```
AVANT
```tsx
              inaccessible. Le tableau est vide mais les actions (jetons) fonctionnent
              via localStorage.
```
APRÈS
```tsx
              inaccessible. Le tableau est vide ; aucun solde ne peut être modifié tant que
              la base ne répond pas.
```

### `src/lib/billing/tokenLedger.ts`

AVANT
```ts
  const { data, error } = await supabase
    .from("billing_profiles")
    .select("token_balance")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as { token_balance: number } | null)?.token_balance ?? 0;
```
APRÈS
```ts
  const { data, error } = await supabase
    .from("credit_accounts")
    .select("current_credits")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as { current_credits: number } | null)?.current_credits ?? 0;
```
AVANT (`getTokenLedgerSummary`)
```ts
  const { data, error } = await supabase.from("token_ledger").select("direction, amount").eq("user_id", userId);
  …
  return { total_purchased: totalPurchased, total_consumed: totalConsumed, balance: totalPurchased - totalConsumed };
```
APRÈS
```ts
  const [{ data, error }, balance] = await Promise.all([
    supabase.from("credit_transactions").select("amount").eq("user_id", userId),
    getTokenBalance(userId),
  ]);
  …  // crédits = montants > 0, consommés = montants < 0
  return { total_purchased: totalPurchased, total_consumed: totalConsumed, balance };
```

### `src/lib/billing/adminAnalytics.ts`

AVANT
```ts
  const [ledgerSummary, invoiceSummary] = await Promise.all([getTokenLedgerSummary(userId), getUserInvoiceSummary(userId)]);
  const { data: lastUsage } = await supabase.from("token_ledger").select("created_at")
    .eq("user_id", userId).eq("direction", "debit") …
    token_balance: p.token_balance,
```
APRÈS
```ts
  const [ledgerSummary, invoiceSummary, tokenBalance] = await Promise.all([
    getTokenLedgerSummary(userId), getUserInvoiceSummary(userId), getTokenBalance(userId),
  ]);
  const { data: lastUsage } = await supabase.from("credit_transactions").select("created_at")
    .eq("user_id", userId).lt("amount", 0) …
    token_balance: tokenBalance, // MC-0b : solde unique credit_accounts
```

### `src/lib/billing/subscriptions.ts`

AVANT
```ts
      subscription_status: null,
      token_balance: 2, // jetons offerts à l'inscription
      is_admin: false,
```
APRÈS
```ts
      subscription_status: null,
      // MC-0b : plus de token_balance (colonne obsolète). Le bonus d'inscription est
      // crédité dans credit_accounts par le déclencheur handle_new_user_credits.
      is_admin: false,
```

### `src/lib/billing/billing.types.ts`

AVANT
```ts
  trial_end: string | null;
  token_balance: number;
```
APRÈS
```ts
  trial_end: string | null;
  /**
   * @deprecated MC-0b (01/12/2026) : colonne obsolète, valeur figée, ne plus lire.
   * Solde de jetons = credit_accounts.current_credits (getTokenBalance).
   */
  token_balance: number;
```
(et `AdminUserBillingView.token_balance` documenté « = credit_accounts.current_credits ».)

### `supabase/functions/_shared/billing/catalogue.ts` — statut de la grille (prix inchangés)

AVANT
```ts
/**
 * Grille unique PROPOSÉE (à valider par Albé) : remise dégressive modérée, plafonnée à 15 %, pour que le débit
```
APRÈS
```ts
/**
 * Statut de la grille de packs de jetons de la version 2026-12-a. Hors empreinte (…) : changer le statut ne change
 * ni un prix ni la table sœur.
 */
export const STATUT_GRILLE_PACKS = 'validée par Albé le 01/12/2026' as const;

/**
 * Grille unique VALIDÉE par Albé le 01/12/2026 (proposée par MC-0 le même jour ; prix inchangés) : 200 j. = 20 €,
 * 1 000 j. = 95 €, 2 500 j. = 225 €, 5 000 j. = 425 € HT. Remise dégressive modérée, plafonnée à 15 %, pour que le débit
```
(+ une ligne dans l'en-tête « Décision d'Albé du 01/12/2026, 17 h 30 (MC-0b) ». Empreinte `0a393c07` inchangée, testée.)

Edge Functions : **aucune modifiée**. `stripe-webhook` continue d'appeler `apply_token_ledger_entry`, qui écrit
désormais le solde unique (son commentaire l. 4 « token_ledger » est à mettre à jour par l'agent B).

Documents du Studio (non suivis par git dans ce dépôt, ajouts seulement) : `MISSION-A-LA-CARTE.md` § 8.3 ;
`DECISIONS-A-PRENDRE.md`, une ligne au tableau « Décisions prises ».

Tests existants modifiés : **aucun**.

## MC-0b.4 Tests exacts et résultats

Seules les commandes **terminées** sont comptées.

| Test | Commande | Résultat |
|---|---|---|
| Écran admin, saisie, I-6 / I-7 statiques (pas d'écriture `credit_accounts` dans `src/`, plus de `token_balance` lu ou écrit), migration | `node --test src/spaces/admin/lib/modificationSolde.test.ts` | **9/9** |
| SÉCURITÉ P0 (existant, inchangé) | `node --test src/lib/securite/securiteP0.test.ts` | **7/7** |
| Grille validée, prix et empreinte inchangés + tests billing existants | `node --experimental-transform-types --no-warnings --test src/lib/billing/*.test.ts` | **16/16** (dont 3 nouveaux) |
| Catalogue et mission (MC-0, non modifiés) | `node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts` | **31/31** |
| SQL, base jetable : bouchon + données synthétiques, vérification avant, migration ×2, md5 des soldes, scénarios, vérification après, retour arrière ×2, `pg_dump -s` | `supabase/scripts/mc0b_bouchon/run.sh` (PostgreSQL 16, espace de travail cloud) | avant : 15 ECHEC / 17 (faille constatée) ; migration OK ×2 ; soldes et `token_balance` identiques ; **`MC0B_SCENARIOS_OK` (70 assertions)** ; après : **17 OK, 0 ECHEC** ; retour arrière OK ×2 ; schéma identique à l'avant (lignes triées : seul l'ordre des ACL diffère) ; soldes identiques |
| Contrôle négatif | `mc0b_scenarios.sql` sur le bouchon SANS la migration | échoue à la 1re assertion : le client modifie son propre solde (I-6 reproduite) |
| tsc ciblé (module pur + tests, types Node) | `node node_modules/typescript/bin/tsc -p _to_delete/mc0b/tsconfig.mc0b-tests.json` | **rc 0** |
| tsc ciblé (front : Utilisateurs, modificationSolde, tokenLedger, adminAnalytics, subscriptions, billing.types, index) | `node node_modules/typescript/bin/tsc -p _to_delete/mc0b/tsconfig.mc0b-front.json` | 1 erreur **préexistante** (relevée par MC-0) : `adminAnalytics.ts(131,30) Cannot find name 'require'` (ligne 130 avant, décalée d'une ligne) |
| ESLint (configuration du dépôt) sur les 9 fichiers modifiés ou créés | `node node_modules/eslint/bin/eslint.js --no-warn-ignored src supabase` dans `$HOME/lint` (copies identiques) | 5 erreurs, **toutes préexistantes** : même lint sur les versions `1941ae1a` → les 5 mêmes (`adminAnalytics.ts` : 3 `no-unused-vars`, 1 `no-require-imports` ; `Utilisateurs.tsx` : `set-state-in-effect` sur `useEffect(() => { void loadUsers(); }, [])`). **0 nouvelle** |
| `npm test` complet, Deno | — | **non exécutés** (coupure des appels ; Deno absent) : à lancer sous Windows |

Scénarios SQL (`mc0b_scenarios.sql`, une transaction annulée par `ROLLBACK`) : S0 inscription → compte à 20 + journal
(`handle_new_user_credits`) ; S1 client : UPDATE / INSERT / DELETE de `credit_accounts`, INSERT dans
`credit_transactions` et `token_ledger` **refusés** (`permission denied`), ne lit que son compte, les 3 RPC admin
refusées (`FORBIDDEN_ADMIN_ONLY`), `_admin_mouvement_jetons` refusée, crédit par `apply_token_ledger_entry` refusé ;
S2 anon : aucune lecture, aucune écriture, aucune RPC ; S3 **admin connecté : UPDATE direct du solde refusé**, lit tous
les comptes, motif vide ou absent refusé, montants hors bornes refusés, attribution 20 → 70, retrait > solde refusé,
retrait 70 → 40, correction avec mauvais ancien solde refusée (`SOLDE_MODIFIE`), inchangée refusée, négative refusée,
motif trop court refusé, corrections 40 → 100 et 100 → 25 ; **4 lignes de journal, chacune avec auteur, motif,
solde avant + montant = solde après** ; une ligne `admin_*` sans motif refusée même pour la clé de service ;
S4 clé de service : `admin_attribuer_jetons` (auteur NULL), `feature_spend_credits`, `feature_refund_credits`,
`copilot_reserve_credits`, `copilot_settle_credits` (remboursement 6 puis complément 7), `copilot_refund_credits`,
`purchase_credit_pack`, `apply_token_ledger_entry` (crédit Stripe journalisé, action admin journalisée avec motif,
compte absent créé) ; S5 client : `spend_credits`, `debit_quick_analysis`, `refund_quick_analysis`, `unlock_project`,
`debloquer_apporteur_deal`, débit de soi-même par `apply_token_ledger_entry`, débit d'un tiers refusé ;
S6 invariants : pour chaque compte, solde = somme du journal ; `token_balance` inchangé ; `token_ledger` vide ; la vue
admin lit `credit_accounts`. **Les 13 fonctions qui débitent ou créditent fonctionnent toutes après la migration.**

## MC-0b.5 Commandes PowerShell

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2-jetons
# Index du worktree sur la tête de la branche (commit fait par plomberie)
git read-tree HEAD
git status --short

# Tests MC-0b
node --test src/spaces/admin/lib/modificationSolde.test.ts src/lib/securite/securiteP0.test.ts
node --experimental-transform-types --no-warnings --test src/lib/billing/grilleValidee.test.ts src/lib/billing/grilleCatalogue.test.ts
npx tsc -p _to_delete/mc0b/tsconfig.mc0b-tests.json
npx eslint src/spaces/admin/pages/Utilisateurs.tsx src/spaces/admin/lib src/lib/billing/tokenLedger.ts src/lib/billing/adminAnalytics.ts src/lib/billing/subscriptions.ts src/lib/billing/billing.types.ts
npm test

# Comptages en production, LECTURE SEULE (avant et après) : à coller dans l'éditeur SQL de Supabase
Get-Content .\supabase\scripts\mc0b_verification.sql -Raw | Set-Clipboard

# Préproduction SEULEMENT, dans cet ordre : site déployé avec le nouvel écran Utilisateurs, PUIS la migration
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations/20261201140000_mc0b_solde_unique.sql
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -f supabase/scripts/mc0b_scenarios.sql
psql $env:PREPROD_DB_URL -f supabase/scripts/mc0b_verification.sql
# Retour arrière si besoin (rétablit aussi la faille I-6)
psql $env:PREPROD_DB_URL -v ON_ERROR_STOP=1 -f supabase/migrations_rollback/20261201140000_mc0b_solde_unique_rollback.sql

# FACULTATIF, sur décision d'Albé : réaligner l'ancienne colonne token_balance (essai à blanc par défaut)
Get-Content .\supabase\scripts\mc0b_rapprochement_token_balance.sql -Raw | Set-Clipboard
```
(Sans `psql` sous Windows : `Get-Content <fichier> -Raw | Set-Clipboard`, puis coller dans l'éditeur SQL de Supabase en
préproduction. Ne jamais utiliser `supabase db push`.)

Vérification fonctionnelle après déploiement : connecté en admin, page Utilisateurs → « Jetons » → Ajouter 1 jeton
avec un motif : une ligne `admin_grant` apparaît (motif, auteur, solde avant / après) ; Retirer 1 : ligne
`admin_retrait` ; Corriger : ligne `admin_correction`. Dans la console du navigateur, en admin :
`supabase.from('credit_accounts').update({ current_credits: 1 }).eq('user_id', '<id>')` doit échouer (`permission denied`).

## MC-0b.6 Commit

Un commit sur `mc-jetons` (plomberie : index temporaire, `write-tree` / `commit-tree` / `update-ref`), parent
`1941ae1a`. Hors commit : `_to_delete\mc0b\` (configurations tsc), copie de lint de la VM (`$HOME/lint`, hors dépôt),
documents du Studio (non suivis par git ici, modifiés sur disque par ajouts).

## MC-0b.7 Récapitulatif pour Codex

```
MIMMOZA — LOT MC-0b « Un seul solde de jetons, et un journal pour chaque modification par l'administrateur » (01/12/2026)
Dépôt site mimmoza-front-v2, worktree C:\Users\maigr\Dev\mimmoza-front-v2-jetons, branche mc-jetons (après MC-0
1941ae1a), 1 commit, rien de poussé, rien de déployé, AUCUNE migration appliquée, aucun solde credit_accounts modifié.

DÉCISIONS D'ALBÉ (01/12/2026, 17 h 30)
- Grille de packs VALIDÉE : 200 j. = 20 €, 1 000 = 95 €, 2 500 = 225 €, 5 000 = 425 € HT ; 1 jeton = 0,10 € HT.
  → catalogue.ts : STATUT_GRILLE_PACKS = 'validée par Albé le 01/12/2026' ; prix et empreinte 0a393c07 inchangés.
- credit_accounts.current_credits = SEULE source de vérité du solde.
- Toute modification d'un solde passe par une fonction journalisée (credit_transactions).

CONSTAT (SELECT, comptages seulement)
- I-7 : 13 comptes, 13 divergents (token_balance 847 au total, 12 comptes à 0 ; credit_accounts 4 921). token_balance
  n'était écrit que par apply_token_ledger_entry (stripe-webhook) et lu par du code mort (tokenLedger.getTokenBalance,
  adminAnalytics) et la vue admin_user_billing_summary. token_ledger : vide.
- I-6 : credit_accounts avait les politiques credit_accounts_insert_admin / credit_accounts_update_admin et tous les
  privilèges pour anon/authenticated : un admin pouvait écrire un solde depuis le navigateur sans journal.

MIGRATION supabase/migrations/20261201140000_mc0b_solde_unique.sql (NON appliquée, idempotente)
  + supabase/migrations_rollback/20261201140000_mc0b_solde_unique_rollback.sql
- credit_transactions : colonnes admin_id, motif, solde_avant, solde_apres ; contrainte NOT VALID « admin_* ⇒ motif ».
- credit_accounts et token_ledger : politiques d'écriture supprimées, REVOKE écriture à authenticated, REVOKE ALL à
  anon, SELECT conservé.
- RPC SECURITY DEFINER gardées par _garde_admin_uniquement(), solde + journal dans la même transaction :
  admin_attribuer_jetons(user, montant, description) [signature inchangée, motif désormais OBLIGATOIRE],
  admin_retirer_jetons(user, montant, motif) [jamais sous zéro],
  admin_corriger_solde(user, ancien_solde, nouveau_solde, motif) [refus SOLDE_MODIFIE si le solde a changé] ;
  interne _admin_mouvement_jetons (service_role seul).
- apply_token_ledger_entry : écrit credit_accounts + credit_transactions (plus token_balance ni token_ledger).
- Vue admin_user_billing_summary : token_balance = credit_accounts.current_credits ; totaux = credit_transactions.
- COMMENT : billing_profiles.token_balance « OBSOLÈTE » (colonne conservée), token_ledger obsolète.
- Scripts : supabase/scripts/mc0b_verification.sql (17 contrôles, lecture seule), mc0b_scenarios.sql (70 assertions,
  ROLLBACK), mc0b_rapprochement_token_balance.sql (FACULTATIF, non exécuté, ROLLBACK par défaut),
  mc0b_bouchon/ (bouchon de la structure de production + run.sh).

FRONT
- src/spaces/admin/pages/Utilisateurs.tsx : fenêtre « Modifier le solde de jetons » (Ajouter / Retirer / Corriger,
  motif obligatoire), appelle les 3 RPC, affiche le solde renvoyé ; fallback localStorage supprimé.
- src/spaces/admin/lib/modificationSolde.ts (pur) : validation + choix de la RPC + messages d'erreur.
- tokenLedger.getTokenBalance → credit_accounts ; getTokenLedgerSummary → credit_transactions ; adminAnalytics →
  credit_accounts ; subscriptions n'écrit plus token_balance ; billing.types : token_balance @deprecated.
- Edge Functions : aucune modifiée.

TESTS : modificationSolde.test.ts 9/9 ; securiteP0.test.ts 7/7 (inchangé) ; src/lib/billing/*.test.ts 16/16 (dont
grilleValidee.test.ts 3) ; mission + catalogue-table 31/31 ; SQL sur PostgreSQL 16 jetable : migration ×2 OK, soldes
identiques (md5), MC0B_SCENARIOS_OK, 17/17 OK après (15 ECHEC avant), retour arrière ×2 → schéma identique ; contrôle
négatif sans migration : échoue (faille reproduite). tsc ciblé : rc 0 (tests) ; front : 1 erreur préexistante
(adminAnalytics require). ESLint : 0 nouvelle erreur (5 préexistantes identiques sur 1941ae1a). npm test complet et
Deno : NON exécutés. Aucun test existant modifié.

ORDRE DE DÉPLOIEMENT : site (nouvel Utilisateurs.tsx) AVANT ou en même temps que la migration ; préproduction d'abord ;
jamais supabase db push.

À FAIRE (agent B / plus tard) : commentaire l. 4 de stripe-webhook (token_ledger → credit_transactions) ; idempotence
de purchase_credit_pack / apply_token_ledger_entry sur l'identifiant de paiement (I-4) ; retirer INSERT/UPDATE/DELETE
de billing_profiles à anon/authenticated ; supprimer adminStorage.addAdminUserTokens (écrit une colonne inexistante) ;
après stabilisation, supprimer token_balance / token_ledger / copilot_credit_ledger dans une migration dédiée.
```
