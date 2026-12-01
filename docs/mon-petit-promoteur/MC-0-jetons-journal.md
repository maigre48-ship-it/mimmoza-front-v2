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
