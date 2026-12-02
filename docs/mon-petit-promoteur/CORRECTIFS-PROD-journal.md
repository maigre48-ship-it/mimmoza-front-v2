# Lot CORRECTIFS-PROD — journal (01-02/12/2026, nuit)

Périmètre GELÉ : deux corrections avant la mise en production n° 3 (tarifs par modèle ; façade facturée au prix affiché).
Rien n'est poussé, rien n'est déployé, aucune migration appliquée, aucune écriture en base, aucun appel au modèle, aucun
paquet installé, pas de computer-use. Base `fwvrqngbafqdaekbdfnm` lue en SELECT seulement (et `get_edge_function`, lecture).

| Dépôt | Worktree | Branche | Base |
|---|---|---|---|
| Site `mimmoza-front-v2` | `C:\Users\maigr\Dev\mimmoza-front-v2-prod` | `correctifs-prod` | `mpp-integration-3` 98000b4b |

## 0. Fil de l'eau (UTC)

- 22:45 Lectures : INTEGRATION-3-journal (Studio), PLAN-MISE-EN-PRODUCTION-3 (étape 8), MC-0-jetons-journal.
- 22:52 `git worktree add --no-checkout -b correctifs-prod ../mimmoza-front-v2-prod 98000b4b` (avertissement `unable to unlink
  …/locked` : rm interdit, le worktree reste marqué `locked`, sans effet). `.git` du worktree réécrit en chemin relatif ;
  `gitdir` du dépôt principal = `C:/Users/maigr/Dev/mimmoza-front-v2-prod/.git` (comme `-integ3`).
- 22:53-23:05 Index construit HORS montage (`/tmp/prodw/index`, `read-tree HEAD`, 3 409 entrées) ; `checkout-index` par
  lots de 350 (un premier lot coupé à 25 s a laissé 3 fichiers incomplets) ; contrôle du CONTENU de chaque fichier
  (SHA-1 git recalculé en Python contre l'index : 3 409 / 3 409 après réécriture en place des 3 fichiers incomplets, 0 écart).
- 23:08 `node_modules` = lien symbolique de la VM vers `..\mimmoza-front-v2\node_modules` (jonction Windows à créer, § 7) ;
  `.env.local` copié depuis `-integ3` (ignoré par git). Aucun autre worktree touché (`-qualite`, `-config`, Studio : non ouverts).
- 23:10 Témoin AVANT modification : `couts.test` + `catalogue-table.test` 15/15.
- 23:12-23:20 Lecture du code : `copilot-chat/index.ts` (l. 470-612 : `TIER_RATES`, `TIER_MODEL_ID`, `apiCostEur`, `debitJetons`),
  `_shared/registre/{tarifs,couts}.ts` (T1.8, journal `usage_couts`), `agent-proactif-v1/logique.ts`, `evals/copilot/bim17/banc-agent.ts`,
  `_shared/billing/{featureBilling,catalogue}.ts`, `facade-ai-render/index.ts`, `FacadeGeneratorPage.tsx`, `actionCosts.ts`.
- 23:20 Base (SELECT seulement) : `billing_catalogue` et `billing_catalogue_versions` ABSENTES (MC-0 non appliquée) ;
  `usage_couts` PRÉSENTE (M7 appliquée) : 8 lignes, toutes `claude-sonnet-4-6` ; `credit_packs` : 6 anciens packs actifs
  (20 / 4,90 € … 1 000 / 119 €) ; `features_catalog` : `SMARTSCORE_TERRAIN` 2 crédits ; `credit_transactions` : aucune ligne
  `facade_ia`. `get_edge_function facade-ai-render` (version 100 déployée) : débit PAR QUALITÉ (table locale 10 / 20 / 40) — même
  code que la branche.
- 23:22 Page des prix Anthropic (`platform.claude.com/docs/en/about-claude/pricing`) et page du cache relues : Sonnet 5.5 2 / 10
  (cache 5 min 2,50, 1 h 4, lecture 0,10 = 0,05 × entrée), Opus 5.5 4 / 20 (5 ; 8 ; 0,20), Sonnet 4.6 3 / 15, Opus 4.8 5 / 25,
  Haiku 4.5 1 / 5 ; cache minimal 512 jetons pour les 5.5. Identifiants : `claude-sonnet-5-5`, `claude-opus-5-5`.
- 23:25-23:40 Corrections (§ 2, § 3) ; nouveaux tests verts ; 3 assertions de tests existants adaptées (§ 5).
- 23:40-00:05 tsc par morceaux et ESLint AVANT / APRÈS sur copies VM (§ 4) ; 3 erreurs ESLint `no-regex-spaces` de MES tests
  corrigées ; 1 erreur tsc `noUnusedLocals` de MA modification de `catalogue-table.test.ts` corrigée.
- 00:05-00:12 Suites (§ 4). Suite Deno complète en 3 appels, aucun coupé.
- 00:12 **La VM a été réinitialisée** (« Device disconnected », puis « Workspace still downloading ») : `/tmp` vidé (copies
  `/tmp/prodw`, journaux de tests ; aussi `/tmp/site` et `/tmp/run` des lots précédents — rien de commité n'y était). Les fichiers du
  worktree Windows sont intacts (vérifié : `git diff --numstat` sur les 7 fichiers modifiés, 3 nouveaux présents). Index
  reconstruit dans `$HOME/prodw/index` (`read-tree 98000b4b`). Les résultats ci-dessous ont été relevés AVANT la
  réinitialisation, sur des commandes terminées.

## 1. Constats

### 1.1 Tarifs par modèle
- Le DÉBIT en jetons de l'utilisateur dépend de `TIER_RATES` (index.ts) : `debitJetons(tier, …)` = `ceil(coût USD(TIER_RATES[tier])
  × 0,95 × 3 / 0,10)`, réservation `worstCaseJetons`, règlement `copilot_settle_credits`, missions (`debitActuel`, `debitTourSuivant`).
  `agent-proactif-v1/logique.ts` recopie les mêmes `TIER_RATES` pour son plafond (pire cas haiku 3 / sonnet 7 / opus 12).
  **Donc `TIER_RATES` n'est PAS modifié** : ce que paie l'utilisateur reste identique (décision de prix d'Albé, § 6).
- Le SUIVI des coûts réels (`usage_couts`, T1.8) est DÉJÀ calculé sur l'identifiant réel (`noterUsageAppel(params.model, …)`, seul
  point d'appel au modèle de copilot-chat), mais la table `TARIFS_MODELES` ne connaissait que `claude-haiku-4-5`, `claude-sonnet-4-6`,
  `claude-opus-4-8`. Avec `COPILOT_MODEL_SONNET=claude-sonnet-5-5`, chaque appel aurait eu `cout_eur = null` → **ligne NON écrite**
  (colonne NOT NULL) : le suivi des coûts serait devenu muet (et, avec un tarif « par palier », faux de + 50 %).
- Banc `evals/copilot/bim17/banc-agent.ts` : table inline (haiku, sonnet, opus, sonnet5, opus5) dans un SCRIPT exécutable (lit les
  arguments, `Deno.exit`) : non partageable. Ses valeurs concordent avec la nouvelle table ; non modifié (hors production).
  Source unique de production : `_shared/registre/tarifs.ts` (déjà dans `_shared`).

### 1.2 Façade
- `featureBilling.TARIFS.facade_ia = 40` est une constante **inutilisée** (aucun appelant). Le débit réel est fait par
  `facade-ai-render` selon la qualité (table LOCALE `{ low: 10, medium: 20, high: 40 }`, inconnue → 40), égal au catalogue
  (`ACTES_JETONS.facade_low/medium/high`) et à l'affichage (`facadeCost`). Le front (`FacadeGeneratorPage`) n'envoie que
  `quality: "high"` et affiche 40 : **aucun utilisateur n'a payé un prix différent du prix affiché** (aucune transaction `facade_ia`
  en base). L'écart I-9 de MC-0 était dans une constante morte ; la correction supprime la double source (montants recopiés).
- `rehab_analyse_plan` (3) / `rehab_transcription` (5) : sans appelant (fonctions en 410, retirées du front au lot F5) : supprimés.

## 2. Correctif 1 — coût réel par identifiant de modèle (AVANT → APRÈS)

`supabase/functions/_shared/registre/tarifs.ts`
AVANT
```ts
// Valeurs relevées le 01/12/2026 sur la page publique des prix Anthropic ; AUCUNE valeur estimée ou inventée.
// Un modèle absent de la table a un coût `null` (journalisé comme inconnu), jamais un tarif supposé.
…
/** Les trois modèles de TIER_MODEL_ID (index.ts) — valeurs par défaut des secrets COPILOT_MODEL_*. */
export const TARIFS_MODELES: Readonly<Record<string, TarifModele>> = {
  'claude-haiku-4-5': T('claude-haiku-4-5', 1, 1.25, 2, 0.10, 5, 4096),
  'claude-sonnet-4-6': T('claude-sonnet-4-6', 3, 3.75, 6, 0.30, 15, 1024),
  'claude-opus-4-8': T('claude-opus-4-8', 5, 6.25, 10, 0.50, 25, 1024),
};
…
/** Coût réel d'un appel en USD (null si le modèle n'a pas de tarif relevé). */
export function coutUsd(modele: string, j: JetonsAppel): number | null {
  const t = tarifDe(modele);
  if (!t) return null;
  return (j.entreeNonCachee * t.entree + … + j.sortie * t.sortie) / 1_000_000 + j.recherchesWeb * USD_PAR_RECHERCHE_WEB;
}
```
APRÈS
```ts
// Valeurs relevées le 01/12/2026 sur la page publique des prix Anthropic ; AUCUNE valeur estimée ou inventée.
// `tarifDe` / `coutUsd` : tarif DOCUMENTÉ seulement (null pour un modèle absent de la table).
// Suivi des coûts réels (usage_couts) : `tarifSuivi` / `coutUsdSuivi` — un modèle absent de la table est compté au tarif
// le PLUS HAUT connu (repli prudent : le coût réel n'est jamais sous-estimé), avec un avertissement dans le journal
// (CORRECTIFS-PROD, 02/12/2026). Le DÉBIT en jetons de l'utilisateur n'utilise PAS cette table (TIER_RATES d'index.ts).
…
export const TARIFS_MODELES: Readonly<Record<string, TarifModele>> = {
  'claude-haiku-4-5': T('claude-haiku-4-5', 1, 1.25, 2, 0.10, 5, 4096),
  'claude-sonnet-4-6': T('claude-sonnet-4-6', 3, 3.75, 6, 0.30, 15, 1024),
  'claude-opus-4-8': T('claude-opus-4-8', 5, 6.25, 10, 0.50, 25, 1024),
  'claude-sonnet-5-5': T('claude-sonnet-5-5', 2, 2.5, 4, 0.10, 10, 512),
  'claude-opus-5-5': T('claude-opus-5-5', 4, 5, 8, 0.20, 20, 512),
};
…
export const TARIF_REPLI: TarifModele = Object.values(TARIFS_MODELES)
  .reduce((max, t) => (t.sortie > max.sortie || (t.sortie === max.sortie && t.entree > max.entree) ? t : max));   // = claude-opus-4-8
export function tarifSuivi(modele: string): { tarif: TarifModele; repli: boolean } { … console.warn UNE fois par identifiant … }
const coutAvecTarif = (t: TarifModele, j: JetonsAppel): number => (…même formule…);
export function coutUsd(modele: string, j: JetonsAppel): number | null { const t = tarifDe(modele); return t ? coutAvecTarif(t, j) : null; }
export function coutUsdSuivi(modele: string, j: JetonsAppel): { usd: number; tarif: TarifModele; repli: boolean } { … }
```
`supabase/functions/_shared/registre/couts.ts`
AVANT
```ts
import { coutUsd, tarifDe, VERSION_TARIFS, type JetonsAppel } from './tarifs.ts';
…
  const usd = coutUsd(modele, j);
…
    cout_eur: usd === null || etat.usdVersEur === null ? null : arrondi(usd * etat.usdVersEur),
…
      cout_usd: arrondi(usd), usd_vers_eur: etat.usdVersEur, tarif_ref: tarifDe(modele) ? VERSION_TARIFS : 'inconnu',
```
APRÈS
```ts
import { coutUsdSuivi, VERSION_TARIFS, type JetonsAppel } from './tarifs.ts';
…
  const { usd, tarif, repli } = coutUsdSuivi(modele, j);
…
    cout_eur: etat.usdVersEur === null ? null : arrondi(usd * etat.usdVersEur),
…
      cout_usd: arrondi(usd), usd_vers_eur: etat.usdVersEur, tarif_ref: repli ? `repli:${tarif.modele}@${VERSION_TARIFS}` : VERSION_TARIFS,
```
(+ deux commentaires mis à jour : colonne `cout_eur`, condition d'écriture.)

`supabase/functions/copilot-chat/index.ts` — commentaire seulement (code et montants inchangés)
AVANT
```ts
const TIER_RATES = {
  haiku:  { in: 1, out: 5  },
```
APRÈS
```ts
// TIER_RATES = GRILLE DE DÉBIT en jetons, par palier (USD / million, × USD_TO_EUR × MARGIN / JETON_VALUE_EUR) :
// c'est le PRIX payé par l'utilisateur, décision d'Albé, volontairement indépendant du modèle réellement appelé
// (CORRECTIFS-PROD, 02/12/2026 : inchangé). Le COÛT RÉEL (usage_couts) est calculé à part, sur l'identifiant réel du
// modèle (TIER_MODEL_ID → noterUsageAppel → _shared/registre/tarifs.ts, repli prudent si le modèle est inconnu).
// Avec COPILOT_MODEL_SONNET=claude-sonnet-5-5 (2 / 10), le palier « sonnet » reste débité à 3 / 15 : marge réelle × 4,5
// au lieu de × 3 ; avec COPILOT_MODEL_OPUS=claude-opus-5-5 (4 / 20), « opus » reste à 5 / 25 : × 3,75.
const TIER_RATES = {
  haiku:  { in: 1, out: 5  },
```

**Effet sur l'utilisateur : aucun.** Exemple (60 000 jetons d'entrée, 4 096 de sortie, palier sonnet) : 7 jetons débités avant
comme après, que le modèle soit Sonnet 4.6 ou 5.5. Coût réel journalisé : 0,2294 € (4.6) → 0,1529 € (5.5).

## 3. Correctif 2 — façade au prix affiché, tarifs serveur lus dans le catalogue (AVANT → APRÈS)

NOUVEAU `supabase/functions/_shared/billing/tarifsFonctionnalites.ts` (module pur) : `TARIFS = { facade_low, facade_medium,
facade_high, rendu_ia, export_rapport_ia, refresh_veille }`, chaque valeur `ACTES_JETONS.<code>` ; `tarifFacade(qualite)` :
low 10, medium 20, high 40, toute autre valeur (`auto`, absente, inconnue) → le plus élevé (40).

`supabase/functions/_shared/billing/featureBilling.ts`
AVANT
```ts
export const TARIFS = {
  /** gpt-image-1.5, 1536x1024 qualité high ≈ 0,25 € l'image. */
  facade_ia: 40,
  rendu_ia: 15,
  rehab_analyse_plan: 3,
  rehab_transcription: 5,
  export_rapport_ia: 10,
  refresh_veille: 30,
} as const;
```
APRÈS
```ts
export { TARIFS, tarifFacade, type QualiteFacade } from './tarifsFonctionnalites.ts';
```
`supabase/functions/facade-ai-render/index.ts`
AVANT
```ts
import {
  debiter,
  reponseErreurFacturation,
  verifierSolde,
} from "../_shared/billing/featureBilling.ts";
…
const TARIF_FACADE: Record<string, number> = { low: 10, medium: 20, high: 40 };
const tarifFacade = (q: string): number => TARIF_FACADE[q] ?? 40;
```
APRÈS
```ts
import {
  debiter,
  reponseErreurFacturation,
  tarifFacade,
  verifierSolde,
} from "../_shared/billing/featureBilling.ts";
// (commentaire : tarif du catalogue unique ; inconnu → le plus élevé ; montants identiques)
```
Appelants inchangés : `rendu-travaux-v1` (`TARIFS.rendu_ia` 15), `export-report-v1` (`TARIFS.export_rapport_ia` 10),
`stream-estate-ingest-v1` (`TARIFS.refresh_veille` 30). Type de mouvement `facade_ia` (credit_transactions) inchangé.
**Montants débités : identiques** (10 / 20 / 40 ; le front envoie « high » = 40 affiché).

Cohérence front ⇄ edge ⇄ base : front `ACTION_COSTS` = `ACTES_JETONS` (MC-0) ; edge `TARIFS` / `tarifFacade` = `ACTES_JETONS` ;
table `billing_catalogue` : ABSENTE en production (migration MC-0 non appliquée) ; le bloc de la migration est généré depuis le
même catalogue et vérifié à l'octet par `catalogue-table.test.ts` (10/10) : après l'étape 2 du plan n° 3, la table aura
`facade_low/medium/high` = 10 / 20 / 40.

## 4. Tests exacts (VM Linux, Node 22.23.5 ; Deno absent → adaptateur ; aucune commande coupée n'est comptée)

`$S = ./supabase/functions/copilot-chat/__outils__/deno-node.mjs`. Racine = worktree Windows `mimmoza-front-v2-prod` sauf mention.

| Suite | Commande | Résultat |
|---|---|---|
| Témoin AVANT : `couts` + `catalogue-table` | `node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/registre/couts.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts` | 15/15 |
| NOUVEAU `correctifs-prod-tarifs.test.ts` + `couts.test.ts` (3 assertions adaptées) | `… --import $S --test supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts supabase/functions/_shared/registre/couts.test.ts` | **9/9** (4 + 5) |
| NOUVEAU `tarifsFonctionnalites.test.ts` + `catalogue-table.test.ts` (1 test adapté) | `node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts` | **14/14** (4 + 10) |
| Golden SANS régénération, sécurité, orch2, intégration 3 facturation, MC-0 | `… --import $S --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts supabase/functions/copilot-chat/agent/integration3-facturation.test.ts supabase/functions/_shared/billing/mission.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts` | **72/72** (golden 17, sécurité 7 + 7, orch2 7, facturation 3, MC-0 21 + 10) ; aucun fichier golden modifié |
| `mission.test`, coûts, nouveau, proactif, requête Anthropic | `… --import $S --test supabase/functions/copilot-chat/agent/mission.test.ts supabase/functions/_shared/registre/couts.test.ts supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts supabase/functions/agent-proactif-v1/logique.test.ts supabase/functions/copilot-chat/requete-anthropic.test.ts` | **73/73** (48 + 5 + 4 + 12 + 4) |
| Front facturation | `node --experimental-transform-types --no-warnings --test src/lib/billing/<f>.test.ts`, un fichier par appel | grille 4, grilleCatalogue 4, grilleValidee 3, planAccess 4, studio3d 1 : **16/16** |
| Front `modificationSolde` / `securiteP0` | sur le montage : COUPÉS à 18 s puis 60 s (parcours de `src/` sur le montage) — **NON comptés** ; sur une copie VM de l'arbre (`git archive 98000b4b src supabase/migrations supabase/migrations_rollback` + fonctions modifiées) | **9/9 / 7/7** (front facturation : 32/32 au total) |
| Suite Deno complète : 133 fichiers (`copilot-chat`, `_shared`, `projet-core-v1`, `import-plans-v1`, `agent-proactif-v1` ; 131 + 2 nouveaux), copie VM de l'arbre APRÈS, `lancer.sh` (3 appels, aucun coupé) | `bash lancer.sh <copie> liste.txt res 75` | 1 123 réussis, 16 échecs = **les 13 anciens** (snapshot n° 5, extractionPdf / unpdf, conception-c9, 10 tests PGlite `*-sql` / studio / vis32) + 3 dus à la COPIE (fichiers absents : `supabase/config.toml`, `supabase/scripts/mc0_devis`) ; rejoués avec ces fichiers : appelant 7/7, catalogue-table 10/10 ; `import-plans` rejoué dans le worktree Windows : 3/3. **Bilan : 1 126 réussis, 13 échecs anciens** |
| tsc serveur strict (`noUnused*`) : tarifs, couts, featureBilling, catalogue, facade-ai-render, logique, tarifsFonctionnalites (copie VM, configs `_tsc/`) | `node node_modules/typescript/bin/tsc -p _tsc/tsconfig.serveur.json` | AVANT rc 0 ; APRÈS **rc 0** |
| tsc tests (couts, catalogue-table, 2 nouveaux) | `… -p _tsc/tsconfig.tests.json` | AVANT rc 0 ; APRÈS **rc 0** (après correction d'un import devenu inutile) |
| tsc `copilot-chat/index.ts` (arbre partiel : 190 erreurs d'environnement, surtout TS2307 / TS7006) | `… -p _tsc/tsconfig.index.json` | AVANT 190 / APRÈS 190, **liste identique** |
| ESLint (config du dépôt, `node_modules` ESLint local de la VM) sur les 10 fichiers | `node node_modules/eslint/bin/eslint.js --no-warn-ignored -f stylish <fichiers>` | 9 fichiers : AVANT 0, APRÈS **0** (3 `no-regex-spaces` de mes tests corrigées) ; `index.ts` : 168 = 168, **liste identique** |

Non lancés : `deno test` / `deno check` réels (Deno absent), `npm test` complet, banc BIM-17 (aucun appel au modèle).

## 5. Tests existants modifiés (la règle a changé)
1. `_shared/registre/couts.test.ts`, test « tarifs — table sourcée… » : AVANT `cacheLecture = 0,1 × entrée` pour tout modèle ;
   APRÈS 0,05 × pour les modèles 5.5 (page des prix d'Anthropic), 0,1 × sinon.
2. Même fichier, test « ligne usage_couts » : AVANT `noterUsageAppel('modele-inconnu').cout_eur === null` ; APRÈS coût au tarif de
   repli (Opus 4.8) et `tarif_ref = 'repli:claude-opus-4-8@anthropic@2026-12-01'` (règle demandée : repli prudent).
3. Même fichier, test « écriture » : AVANT un modèle inconnu n'était pas écrit ; APRÈS il est écrit (au tarif de repli).
4. `_shared/billing/catalogue-table.test.ts`, test « serveur : TARIFS… » : AVANT figeait l'écart (`facade_ia` = 40, `rehab_*`
   présents) ; APRÈS exige la réexportation depuis `tarifsFonctionnalites.ts`, des valeurs `ACTES_JETONS.<code>` sans montant
   recopié, ni `facade_ia` ni `rehab_*`.
Inchangés : `coutUsd('modele-inconnu') === null`, `tarifDe('modele-inconnu') === null` (tarif documenté strict).

## 6. Décisions de prix laissées à Albé (rien n'a été changé)
1. **Débit du chat avec Sonnet 5.5** : `TIER_RATES.sonnet` reste 3 / 15 → l'utilisateur paie comme avec 4.6 ; marge réelle × 4,5
   au lieu de × 3 (Opus 5.5 : × 3,75). Baisser à 2 / 10 diminuerait les débits d'un tiers (ex. pire cas d'étape 7 → 5 jetons) :
   changer `TIER_RATES` dans index.ts ET `agent-proactif-v1/logique.ts` (test « pire cas »).
2. **Affichage fixe du chat** : `CopilotModeSelector` montre `CREDIT_COST` 5c / 15c (copilot.types.ts ; catalogue
   `copilot_quick` 5 / `copilot_advanced` 15) alors que le serveur débite au réel (`debitJetons`, variable) ; `CREDIT_COST` serveur
   ne sert que de repli d'affichage/journal.
3. **studio-ai** : `TARIFS_STUDIO` plan 1 jeton, plan-image 3 jetons — absents du catalogue unique.
4. **Packs** : 6 anciens packs actifs en base (0,119-0,245 €/jeton) jusqu'à la migration MC-0 ; grille 200 / 1 000 / 2 500 / 5 000
   « proposée, à valider » (MC-0 § 3) ; paiement en ligne désactivé.
5. **Bonus d'inscription** 20 jetons (base) absent de la grille (I-13) ; **SMARTSCORE_TERRAIN** 2 crédits (`features_catalog`) affiché nulle part (I-10).
6. **Prix à l'acte du Studio** (image 149 €, film 1 490 €…) affichés, débit non implémenté (I-12).
7. **Façade « auto »** : facturée 40 (le plus haut) ; le front n'envoie jamais « auto ».

## 7. Commandes PowerShell
```powershell
# Jonction node_modules (le lien créé par la VM est illisible sous Windows), réparation et déverrouillage du worktree
cd C:\Users\maigr\Dev\mimmoza-front-v2-prod
Rename-Item C:\Users\maigr\Dev\mimmoza-front-v2-prod\node_modules node_modules.lien-vm
New-Item -ItemType Junction -Path C:\Users\maigr\Dev\mimmoza-front-v2-prod\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree repair C:\Users\maigr\Dev\mimmoza-front-v2-prod
git -C C:\Users\maigr\Dev\mimmoza-front-v2 worktree unlock C:\Users\maigr\Dev\mimmoza-front-v2-prod
Test-Path C:\Users\maigr\Dev\mimmoza-front-v2-prod\.env.local
# Index posé par plomberie (sans dates) : la première commande relit tout ; attendu : « ?? node_modules.lien-vm » seulement
git -C C:\Users\maigr\Dev\mimmoza-front-v2-prod status --short
git -C C:\Users\maigr\Dev\mimmoza-front-v2-prod log --oneline -2

# Tests
cd C:\Users\maigr\Dev\mimmoza-front-v2-prod
$S = "./supabase/functions/copilot-chat/__outils__/deno-node.mjs"
node --experimental-transform-types --no-warnings --import $S --test supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts supabase/functions/_shared/registre/couts.test.ts supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/agent/securite-p0-bilan.test.ts supabase/functions/_shared/auth/appelant.test.ts supabase/functions/copilot-chat/agent/orch2-correctifs.test.ts supabase/functions/copilot-chat/agent/integration3-facturation.test.ts supabase/functions/copilot-chat/agent/mission.test.ts supabase/functions/_shared/billing/mission.test.ts supabase/functions/agent-proactif-v1/logique.test.ts supabase/functions/copilot-chat/requete-anthropic.test.ts
node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts supabase/functions/_shared/billing/catalogue-table.test.ts src/lib/billing/grille.test.ts src/lib/billing/grilleCatalogue.test.ts src/lib/billing/grilleValidee.test.ts src/lib/billing/planAccess.test.ts src/lib/billing/studio3d.test.ts src/spaces/admin/lib/modificationSolde.test.ts src/lib/securite/securiteP0.test.ts
npx eslint supabase/functions/_shared/registre supabase/functions/_shared/billing supabase/functions/facade-ai-render/index.ts

# Mise en production (plan n° 3) : la fusion de correctifs-prod dans mpp-integration-3 et le déploiement restent à décider par Albé.
# Fonctions concernées par ces correctifs : copilot-chat (journal des coûts), facade-ai-render, et toute fonction qui importe featureBilling.ts
# (rendu-travaux-v1, export-report-v1, stream-estate-ingest-v1, studio-ai).
```

## 8. Commit et état git
Commit sur `correctifs-prod` (parent 98000b4b), par plomberie (index hors montage `$HOME/prodw/index`, `hash-object -w`,
`update-index --cacheinfo`, `write-tree`, `commit-tree`, `update-ref`) : voir § 9. Rien poussé ; `main` et `mpp-integration-3` non touchés.
Restes (suppression interdite) : lien `node_modules` de la VM ; `.git\worktrees\mimmoza-front-v2-prod\locked` ; copies de travail
`$HOME/prodw`, `$HOME/lintprod` (VM, hors dépôt).

## 10. Récapitulatif pour Codex

```text
CONTEXTE — Mimmoza (site React/Vite + Supabase Edge Deno, projet fwvrqngbafqdaekbdfnm). Lot CORRECTIFS-PROD (nuit du 01 au
02/12/2026), deux corrections avant la mise en production n° 3. Périmètre gelé. Rien poussé, déployé ni appliqué en base ; base lue
en SELECT seulement ; aucun appel au modèle.

DÉPÔT — worktree C:\Users\maigr\Dev\mimmoza-front-v2-prod, branche correctifs-prod, 1 commit sur mpp-integration-3 (98000b4b).
Journal : docs/mon-petit-promoteur/CORRECTIFS-PROD-journal.md.

1) COÛT RÉEL PAR MODÈLE. Le débit en jetons de l'utilisateur dépend de TIER_RATES (copilot-chat/index.ts, par palier) : NON
modifié (prix = décision d'Albé ; commentaire ajouté). Le suivi des coûts (usage_couts, _shared/registre/couts.ts) est calculé sur
l'identifiant réel ; _shared/registre/tarifs.ts (source unique) gagne claude-sonnet-5-5 (2 / 2,50 / 4 / 0,10 / 10 $ par million,
cache min 512) et claude-opus-5-5 (4 / 5 / 8 / 0,20 / 20, 512), TARIF_REPLI = tarif le plus haut connu (claude-opus-4-8),
tarifSuivi / coutUsdSuivi (repli + un console.warn par identifiant inconnu). Ligne usage_couts d'un modèle inconnu : écrite au tarif
de repli, details.tarif_ref = "repli:claude-opus-4-8@anthropic@2026-12-01". tarifDe / coutUsd restent stricts (null si inconnu).
Avant : avec COPILOT_MODEL_SONNET=claude-sonnet-5-5, cout_eur = null → aucune ligne usage_couts écrite.

2) FAÇADE. featureBilling.TARIFS.facade_ia (40, constante INUTILISÉE) et rehab_* (sans appelant) supprimés ; nouveau module pur
_shared/billing/tarifsFonctionnalites.ts : TARIFS (facade_low/medium/high, rendu_ia, export_rapport_ia, refresh_veille) =
ACTES_JETONS du catalogue MC-0, tarifFacade(qualité) (inconnue/auto → 40) ; featureBilling.ts le réexporte ; facade-ai-render utilise
tarifFacade au lieu de sa table locale. Montants débités identiques (10/20/40 ; le front envoie « high » = 40 affiché ; version
déployée v100 vérifiée : déjà par qualité ; aucune transaction facade_ia en base).

TESTS — nouveaux : _shared/registre/correctifs-prod-tarifs.test.ts (4), _shared/billing/tarifsFonctionnalites.test.ts (4).
Modifiés (règle changée) : couts.test.ts (3 assertions : cache 0,05× en 5.5 ; inconnu → repli, écrit), catalogue-table.test.ts
(test « serveur : TARIFS » : plus d'écart toléré). Résultats : golden 17/17 sans régénération, sécurité 7+7, orch2 7, intégration3
facturation 3, MC-0 21+10, mission 48, couts 5, logique 12, requête Anthropic 4, front facturation 32/32, suite Deno 133 fichiers
1 126 réussis / 13 échecs anciens ; tsc ciblé rc 0 (index.ts : liste d'erreurs identique) ; ESLint 0 nouvelle (index.ts 168 = 168).

DÉCISIONS À ALBÉ — marge Sonnet 5.5 (×4,5) / Opus 5.5 (×3,75) si TIER_RATES inchangés ; affichage fixe 5c/15c du sélecteur de mode
contre débit réel variable ; studio-ai 1 et 3 jetons hors catalogue ; packs en base (anciens) et grille proposée ; bonus 20 jetons ;
SMARTSCORE_TERRAIN 2 crédits ; prix Studio à l'acte sans débit ; façade « auto » à 40.
```
