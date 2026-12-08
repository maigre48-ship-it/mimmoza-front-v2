# BILAN-INDICES-4 — journal site (cuisine complète dans la complète, fourchette des petits logements, code commune dans chaque deal)

Date : 08/12/2026. Branche `bilan-indices-4`, créée depuis `bilan-indices-3` = `c51de205`. Le Studio n'est pas concerné.
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré (`MAJ_GOLDEN` non défini) ; aucune
migration écrite (aucune n'est nécessaire, § 3). Tests existants modifiés : seulement deux tests créés aux lots 2 et 3
(§ 2). Copie de travail du site non touchée (clone partiel de la VM).

## 0. Décisions d'Albé (08/12/2026, via AskUserQuestion)

1. Cuisine neuve COMPLÈTE dans le profil de référence de la rénovation complète ; fourchette « complète » relevée sous
   45 m² : plafonds 1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m², planchers inchangés
   700 / 800 / 1 000 ; forfaits cuisine 7 500 / 8 500 / 9 500 € HT (standard) inchangés ; éco et premium au même
   rapport acceptés. **Borne « < 45 m² » validée par Albé le 08/12/2026 (les petits logements coûtent plus cher au m²).**
2. Pas de régénération de golden : `get_couts_renovation` garde le code commune du contexte. Rien à faire.
3. Code INSEE enregistré dans chaque deal dès sa création (et à chaque modification d'adresse) ; reprise des deals
   existants ; l'écran Simulation travaux (et donc le bilan marchand) le lit en priorité, avant le géocodage.

## 1. Barème — `supabase/functions/_shared/finance/marchand/travaux/bareme.ts`

AVANT
```ts
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v3";
...
  full: { ...AUCUNE, cuisineRefaire: "partial", sdbRefaire: "full", electricite: "full", plomberie: "full", menuiseries: "partial", demolition: "full", gravats: "full" },
```
APRÈS
```ts
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v4";
...
  full: { ...AUCUNE, cuisineRefaire: "full", sdbRefaire: "full", electricite: "full", plomberie: "full", menuiseries: "partial", demolition: "full", gravats: "full" },
```

AJOUT (avant `LIBELLES_NIVEAU`)
```ts
/**
 * BILAN-INDICES-4 — fourchette « rénovation complète » des PETITS LOGEMENTS (surface < 45 m²), VALIDÉE PAR ALBÉ LE
 * 08/12/2026 : les petits logements coûtent plus cher au m² (forfaits cuisine / salle de bains répartis sur peu de m²).
 * Plafonds relevés à 1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m² ; planchers inchangés
 * (700 / 800 / 1 000). Les autres niveaux, et la complète à partir de 45 m², gardent FOURCHETTES_NIVEAU_HT_M2.
 */
export const SEUIL_PETIT_LOGEMENT_M2 = 45;
export const FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2: Readonly<Record<RegionTravaux, readonly [number, number]>> = {
  province: [700, 1300], idf: [800, 1550], paris: [1000, 2000],
};

/** Fourchette validée applicable à un niveau, une zone et une surface (borne « < 45 m² » pour la complète). */
export function fourchetteNiveau(niveau: RenovationLevel, region: RegionTravaux, surfaceM2?: number): readonly [number, number] { … }
```
Commentaires de `PROFILS_NIVEAU` (la mention « EN ATTENTE D'ARBITRAGE » du lot 3 est remplacée par la décision) et
de `FORFAITS_CUISINE_SURFACE` (« éco / premium … acceptés par Albé le 08/12/2026 ») mis à jour.
`FOURCHETTES_NIVEAU_HT_M2` est INCHANGÉ.

`couts-renovation-v1/calcul.ts` — lecture de la « cohérence » (profil le plus proche)
- AVANT : `const niv = ordre.find((n) => rMed <= FOURCHETTES_NIVEAU_HT_M2[n][regional.region][1]) ?? 'heavy';`
- APRÈS : `const niv = ordre.find((n) => rMed <= fourchetteNiveau(n, regional.region, surface)[1]) ?? 'heavy';`

## 2. Tests créés aux lots 2 et 3, mis à jour (anciennes bornes figées)

`supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts` (créé par BILAN-INDICES-2, e2826fd6)
- AVANT : import de `FOURCHETTES_NIVEAU_HT_M2` ; `const [lo, hi] = FOURCHETTES_NIVEAU_HT_M2[niveau][zone as keyof typeof COMMUNES];`
- APRÈS : import de `fourchetteNiveau` ; `const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof COMMUNES, s);`
  (commentaire « BILAN-INDICES-4 : fourchette selon la surface … décision d'Albé du 08/12/2026 »).

`supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts` (créé par BILAN-INDICES-3)
- AVANT : `const [lo, hi] = FOURCHETTES_NIVEAU_HT_M2[niveau][zone as keyof typeof C];`
- APRÈS : `const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof C, s); // BILAN-INDICES-4 : complète < 45 m² relevée`

Aucun test plus ancien ne fige ces bornes ; aucun autre test n'a été modifié (`bilan.test.ts` inchangé depuis le lot 3).

## 3. Code commune enregistré dans chaque deal

**Stockage retenu (le moins risqué) : deux champs facultatifs du deal dans le snapshot existant**, `codeCommune` et
`codeCommuneAdresse` (adresse pour laquelle le code a été géocodé). Les deals marchands ne sont PAS en base : ils vivent
dans le snapshot localStorage par utilisateur `mimmoza.marchand.snapshot.v1` (`marchandSnapshot.store.ts`, via
`userScopedStorage`). Donc **aucune colonne, aucun JSON en base, aucune migration**, et pas de fichier dans
`supabase/migrations_a_decider/` : il n'y a rien en base à reprendre. La reprise des deals existants se fait côté
navigateur, à l'ouverture du pipeline ou du Deal Center. Retour arrière : les champs sont facultatifs et ignorés par le
code d'avant.

Invariant : un code n'est gardé que s'il correspond à l'adresse ACTUELLE du deal (`codeCommuneAdresse` = adresse
géocodable « adresse, CP ville »). Changer l'adresse invalide le code et relance le géocodage.

- Nouveau module PUR `src/spaces/marchand/services/codeCommuneDeal.ts` : `adresseDuDeal`, `codeCommuneAJour`,
  `champsCodeCommune`, `assurerCodeCommuneDeal` (Base Adresse Nationale, `citycode` ; un seul géocodage en vol par deal
  et par adresse), `reprendreCodesCommuneDeals` (deals existants, l'un après l'autre, 20 au plus par passage).
- `src/spaces/marchand/shared/marchandSnapshot.store.ts` :
  - type `MarchandDeal` : + `codeCommune?`, `codeCommuneAdresse?` ;
  - `sanitizeDeals` : AVANT ces champs étaient perdus (liste blanche) ; APRÈS `...champsCodeCommune(…)` (gardés
    seulement s'ils correspondent à l'adresse) ;
  - `patchDeal` et `upsertDeal` (création ET modification) : APRÈS l'écriture, `planifierCodeCommune(id)` géocode en
    tâche de fond (navigateur seulement) si le code manque ou ne correspond plus ; l'écriture finale vérifie que
    l'adresse n'a pas changé entre-temps ;
  - nouvelle exportation `reprendreCodesCommuneDesDeals()`.
- `src/spaces/marchand/pages/Pipeline.tsx` et `src/spaces/investisseur/pages/deal-center/DealCenterPage.tsx` :
  `useEffect(() => { reprendreCodesCommuneDesDeals(); }, [])` au montage. Deal Center, `runRiskStudy` : APRÈS le
  géocodage existant, `patchDeal(deal.id, { codeCommune: geo.citycode, codeCommuneAdresse: adresseDuDeal(deal) })`.
- `SimulationTravauxPage.tsx` :
  - AVANT : `if (deal) return { codeCommune: codeCommuneStocke(deal), adresse: adresseGeocodable(deal) };`
  - APRÈS : `if (deal) return { codeCommune: codeCommuneAJour(deal), adresse: adresseGeocodable(deal), dealId: deal.id };`
    (le code ENREGISTRÉ dans le deal passe en premier, avant celui de la simulation et avant le géocodage) ; si la page
    doit géocoder, le code obtenu est aussi enregistré dans le deal (`patchDeal`).
- Bilan marchand : à l'écran (Rentabilité, Deal Center), les travaux viennent du total de la Simulation travaux, qui
  utilise désormais d'abord le code du deal. Une simulation enregistrée avant ce lot est recalculée avec ce code à sa
  prochaine ouverture. Dans le tchat, `calculer_bilan_marchand` et `get_couts_renovation` lisent le code du contexte
  copilot (lot 3) ; le contexte envoyé par le front ne porte pas encore le code du deal (voir question 2).

## 4. Les 36 totaux (gamme standard, complexité 1, aléas compris, profil de référence, € HT/m²)

Complète = cuisine neuve COMPLÈTE ; forfait cuisine selon la surface. **36/36 dans les fourchettes.**

| Niveau | Zone | 40 m² | 60 m² | 80 m² | Fourchette (40 m² : < 45 m²) | Fourchette (60, 80 m²) |
|---|---|---|---|---|---|---|
| Rafraîchissement | Province | 231 | 219 | 212 | 150–350 | 150–350 |
| | Île-de-France | 273 | 258 | 251 | 200–400 | 200–400 |
| | Paris | 347 | 328 | 318 | 250–600 | 250–600 |
| Partielle | Province | 718 | 589 | 524 | 400–750 | 400–750 |
| | Île-de-France | 847 | 695 | 618 | 500–900 | 500–900 |
| | Paris | 1 077 | 883 | 786 | 600–1 100 | 600–1 100 |
| Complète | Province | 1 285 | 1 069 | 940 | **700–1 300** | 700–1 200 |
| | Île-de-France | 1 516 | 1 261 | 1 110 | **800–1 550** | 800–1 400 |
| | Paris | 1 928 | 1 603 | 1 411 | **1 000–2 000** | 1 000–1 800 |
| Lourde | Province | 1 809 | 1 588 | 1 453 | 1 200–2 000 | 1 200–2 000 |
| | Île-de-France | 2 135 | 1 873 | 1 715 | 1 400–2 300 | 1 400–2 300 |
| | Paris | 2 714 | 2 382 | 2 180 | 1 800–3 200 | 1 800–3 200 |

Contrôle aussi à 50 et 70 m² (`bareme.test.ts`) : vert. **Point d'attention, hors des 36 points** : juste au-dessus du
seuil, la complète dépasse le plafond « 45 m² et plus » : province 45 m² 1 229 et 46 m² 1 213 (plafond 1 200) ;
Île-de-France 45 / 46 / 47 m² 1 450 / 1 431 / 1 414 (plafond 1 400) ; Paris 45 / 46 m² 1 843 / 1 820 (plafond 1 800).
À 47 m² en province (1 198) et à 48 m² partout, c'est dedans. Cause : à 45 m² le pack cuisine passe de 7 500 à 8 500 €.
Question 1.

## 5. Tests (VM Linux, Node 22.23.5, TMPDIR=/tmp/bi4-tmp, MAJ_GOLDEN non défini)

| Contrôle | Résultat |
|---|---|
| `bilanIndices3` (5), `bareme` (6), `couts-renovation-v1/calcul` (4), `marchand/bilan`, `integration14-marchand`, `-marchand-eteint`, `-budget-travaux` | **42/42** |
| Goldens SANS régénération | registre **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge FIA-A06, « 0 régression(s), 0 amélioration(s) » |
| Suite serveur, 249 fichiers, un processus par fichier | **1 776 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** |
| tsc ciblé (SimulationTravauxPage, DealCenterPage, Pipeline, marchandSnapshot.store, codeCommuneDeal + test, calcul, tests barème) | 0 erreur hors `import.meta.env` et import d'image `.png` (types `vite/client` absents de la VM) |
| Front : `codeCommuneDeal.test.ts` (3, nouveau), `codeCommuneBien.test.ts` (3), `bilanMarchandAdaptateurs.test.ts` (12), `securiteNettoyage1.test.ts` (6, lit DealCenterPage) | **24/24** |
| Copie compacte copilot-chat (préparer, `--verifier`, `taille-fonction --max 4000000`) | 212 fichiers, **3 187 746 o**, « 0 écart », code 0 |

## 6. À redéployer

- Edge **copilot-chat** (barème partagé : profil de la complète) : `node scripts/preparer-deploiement.mjs copilot-chat` juste avant.
- Edge **couts-renovation-v1** (profil de la complète, fourchette des petits logements dans la « cohérence »).
- **Front (Vercel)** : pipeline, Deal Center, Simulation travaux. Aucune migration.

## 7. Questions pour Albé

1. Entre 45 et 47 m², la complète dépasse de 1 à 4 % le plafond « 45 m² et plus » (§ 4). Garder ainsi, monter le seuil
   à 48 m², ou appliquer le forfait cuisine 8 500 € à partir de 48 m² ?
2. Envoyer le code commune du deal actif dans le contexte copilot (champ `code_insee` du contexte), pour que le tchat
   (bilan marchand, coûts de rénovation) l'utilise aussi ? Effet de bord : les autres outils qui lisent `code_insee`
   le recevraient aussi (vérifié par le référentiel geo.api côté serveur).

## 8. Commandes PowerShell (worktree, sans toucher la copie de travail)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\_wt-bilan-indices-4-site bilan-indices-4
cd ..\_wt-bilan-indices-4-site
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Remove-Item Env:MAJ_GOLDEN -ErrorAction SilentlyContinue
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts supabase/functions/couts-renovation-v1/calcul.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/services/codeCommuneDeal.test.ts src/spaces/investisseur/services/codeCommuneBien.test.ts src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts src/lib/securite/securiteNettoyage1.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit
npx tsc -b
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 4000000
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove --force ..\_wt-bilan-indices-4-site
```

## 9. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza, dépôt site mimmoza-front-v2, branche bilan-indices-4 depuis bilan-indices-3 (c51de205).
  Barème rénovation unique : supabase/functions/_shared/finance/marchand/travaux/bareme.ts (valeur T3 2026, HT, IPEA),
  utilisé par le simulateur de travaux (écran + bilan marchand) et l'Edge couts-renovation-v1. Les deals marchands
  vivent dans le snapshot localStorage mimmoza.marchand.snapshot.v1 (marchandSnapshot.store.ts), pas en base.
DÉCISIONS D'ALBÉ (08/12/2026) : cuisine neuve COMPLÈTE dans le profil de la rénovation complète ; fourchette complète des
  logements < 45 m² : 700-1300 (province) / 800-1550 (IdF) / 1000-2000 (Paris) € HT/m², borne « < 45 m² » validée
  (petits logements plus chers au m²) ; forfaits cuisine 7 500 / 8 500 / 9 500 inchangés, éco/premium au même rapport
  acceptés ; pas de régénération de golden ; code INSEE enregistré dans chaque deal (création, modification d'adresse,
  reprise des existants), lu en priorité par la Simulation travaux.
FAIT :
  - bareme.ts : PROFILS_NIVEAU.full.cuisineRefaire 'partial' → 'full' ; SEUIL_PETIT_LOGEMENT_M2 = 45,
    FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, fourchetteNiveau(niveau, region, surface) ; version v3 → v4.
  - couts-renovation-v1/calcul.ts : « cohérence » lue avec fourchetteNiveau(…, surface).
  - Tests des lots 2/3 mis à jour (bareme.test.ts, bilanIndices3.test.ts) : fourchetteNiveau au lieu de FOURCHETTES_NIVEAU_HT_M2.
  - src/spaces/marchand/services/codeCommuneDeal.ts (pur) + test (3) : code gardé seulement pour l'adresse actuelle
    (codeCommune + codeCommuneAdresse), géocodage BAN (citycode), reprise des deals existants (20 max par passage).
  - marchandSnapshot.store.ts : MarchandDeal.codeCommune?, codeCommuneAdresse? ; sanitizeDeals les garde s'ils
    correspondent à l'adresse ; patchDeal/upsertDeal géocodent en tâche de fond ; reprendreCodesCommuneDesDeals().
  - Pipeline.tsx et DealCenterPage.tsx : reprise au montage ; runRiskStudy enregistre le citycode dans le deal.
  - SimulationTravauxPage.tsx : code du deal (codeCommuneAJour) en priorité ; un géocodage de la page est enregistré dans le deal.
  - AUCUNE migration : pas de stockage en base des deals.
VÉRIFS : 36/36 totaux (40/60/80 m², 4 niveaux × 3 zones) dans les fourchettes ; 50 et 70 m² verts ; goldens 17/11/11/4/10
  sans régénération ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ; serveur 1 776 OK + 16 échecs d'environnement
  connus ; tsc copilot-chat 0 ; copie compacte 3 187 746 o, 0 écart ; front 24/24.
POINT OUVERT : complète entre 45 et 47 m² au-dessus du plafond « ≥ 45 m² » (1 229 / 1 450 / 1 843 à 45 m²) ; contexte
  copilot sans le code du deal.
À REDÉPLOYER : Edge copilot-chat, Edge couts-renovation-v1, front (Vercel). Aucune migration.
```
