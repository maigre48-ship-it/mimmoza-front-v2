# BILAN-INDICES-5 — journal site (seuil « petit logement » à 50 m², code commune du deal envoyé au tchat)

Date : 08/12/2026. Branche `bilan-indices-5`, créée depuis `bilan-indices-4` = `de4cab93`. Le Studio n'est pas concerné.
Rien poussé, déployé ni migré ; aucun paquet installé ; aucun golden régénéré (`MAJ_GOLDEN` non défini). Rien ajouté au
stockage des deals (structure du snapshot inchangée : DEALS-BASE-1 prépare leur passage en base). `DealCenterPage.tsx`
et `marchandSnapshot.store.ts` NON modifiés (fins de ligne CRLF intactes) ; les fichiers CRLF modifiés
(`copilotClient.ts`, `useMarchandDealCopilotSync.ts`, `activeCopilotContext.store.ts`, `_shared/copilot-context/snapshot.ts`)
gardent leurs CRLF. Tests existants modifiés : seulement deux COMMENTAIRES dans des tests créés aux lots 2 et 3 (§ 2) ;
aucun test plus ancien touché. Copie de travail du site non touchée (clone partagé de la VM).

## 0. Décisions d'Albé (08/12/2026, via AskUserQuestion)

1. **Seuil « petit logement » de la rénovation complète : 50 m² au lieu de 45 m².** Sous 50 m², plafonds
   1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m², planchers inchangés 700 / 800 / 1 000. Le palier
   cuisine NE CHANGE PAS : 7 500 € sous 45 m², 8 500 € de 45 à 80 m², 9 500 € au-delà. **Borne « < 50 m² » validée par
   Albé le 08/12/2026.**
2. **Code commune du deal envoyé au tchat, SEULEMENT sur la page d'un deal** : `pageContext.code_insee` avec
   `pageContext.code_insee_origine = "deal"`. Règle stricte (lignée CHAT-FIABILITE-2) : ce code ne sert JAMAIS quand
   l'utilisateur demande une autre adresse ou un autre lieu.
3. Rien ajouté au stockage des deals.

## 1. Barème — `supabase/functions/_shared/finance/marchand/travaux/bareme.ts`

AVANT
```ts
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v4";
...
 * BILAN-INDICES-4 — fourchette « rénovation complète » des PETITS LOGEMENTS (surface < 45 m²), VALIDÉE PAR ALBÉ LE
 * 08/12/2026 : les petits logements coûtent plus cher au m² (forfaits cuisine / salle de bains répartis sur peu de m²).
 * Plafonds relevés à 1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m² ; planchers inchangés
 * (700 / 800 / 1 000). Les autres niveaux, et la complète à partir de 45 m², gardent FOURCHETTES_NIVEAU_HT_M2.
 */
export const SEUIL_PETIT_LOGEMENT_M2 = 45;
...
/** Fourchette validée applicable à un niveau, une zone et une surface (borne « < 45 m² » pour la complète). */
...
 * surface, prixPackCuisine) ; sous 45 m², sa fourchette est celle des petits logements
 * (FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, borne « < 45 m² » validée par Albé le 08/12/2026).
```
APRÈS
```ts
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v5";
...
 * BILAN-INDICES-4 — fourchette « rénovation complète » des PETITS LOGEMENTS, VALIDÉE PAR ALBÉ LE 08/12/2026 : les
 * petits logements coûtent plus cher au m² (forfaits cuisine / salle de bains répartis sur peu de m²).
 * Plafonds relevés à 1 300 (province) / 1 550 (Île-de-France) / 2 000 (Paris) € HT/m² ; planchers inchangés
 * (700 / 800 / 1 000). Les autres niveaux, et la complète à partir de 50 m², gardent FOURCHETTES_NIVEAU_HT_M2.
 * BILAN-INDICES-5 — borne « < 50 m² » validée par Albé le 08/12/2026 (au lieu de « < 45 m² ») : entre 45 et 47 m², le
 * forfait cuisine 8 500 € faisait dépasser le plafond « 45 m² et plus ». Le palier cuisine (prixPackCuisine) ne change
 * PAS : 7 500 € sous 45 m², 8 500 € de 45 à 80 m², 9 500 € au-delà.
 */
export const SEUIL_PETIT_LOGEMENT_M2 = 50;
...
/** Fourchette validée applicable à un niveau, une zone et une surface (borne « < 50 m² » pour la complète, BILAN-INDICES-5). */
...
 * surface, prixPackCuisine) ; sous 50 m², sa fourchette est celle des petits logements
 * (FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, borne « < 50 m² » validée par Albé le 08/12/2026, BILAN-INDICES-5).
```
`FORFAITS_CUISINE_SURFACE`, `prixPackCuisine`, `FOURCHETTES_NIVEAU_HT_M2` et `FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2`
sont INCHANGÉS ; aucun prix unitaire ne bouge, donc aucun total ne bouge. Seule change la fourchette de contrôle (et, dans
`couts-renovation-v1`, la « cohérence » affichée pour un ratio de complète entre 45 et 50 m²). Version v4 → v5 pour la
traçabilité (elle n'apparaît dans aucun golden).

`supabase/functions/couts-renovation-v1/calcul.ts` (commentaire seul)
- AVANT : `// BILAN-INDICES-4 : fourchette de la surface (complète des petits logements < 45 m², validée par Albé le 08/12/2026).`
- APRÈS : `// BILAN-INDICES-4/5 : fourchette de la surface (complète des petits logements < 50 m², borne validée par Albé le 08/12/2026).`

## 2. Tests des lots 2 et 3 (commentaires seuls) et nouveau test

- `travaux/bareme.test.ts` (BILAN-INDICES-2) — AVANT `// BILAN-INDICES-4 : fourchette selon la surface (complète < 45 m² relevée, décision d'Albé du 08/12/2026).`
  APRÈS `// BILAN-INDICES-4/5 : fourchette selon la surface (complète < 50 m² relevée, borne validée par Albé le 08/12/2026).`
- `travaux/bilanIndices3.test.ts` (BILAN-INDICES-3) — AVANT `// BILAN-INDICES-4 : complète < 45 m² relevée` ; APRÈS `// BILAN-INDICES-4/5 : complète < 50 m² relevée`.
  Son test « forfait cuisine < 45 → 7 500 ; 45–80 → 8 500 » reste VRAI et inchangé (le palier cuisine ne bouge pas).
- NOUVEAU `travaux/bilanIndices5.test.ts` (4 tests) : seuil = 50 et fourchettes ; palier cuisine inchangé ;
  **balayage de 40 à 80 m² par pas de 1 m², 4 niveaux × 3 zones (492 totaux), gamme standard, complexité 1, aléas compris :
  tous dans leur fourchette** ; les 36 totaux du tableau. Aucun test plus ancien ne fige le seuil.

## 3. Les 36 totaux (gamme standard, complexité 1, aléas compris, profil de référence, € HT/m²) — 36/36 dedans

Fourchette de la complète : « < 50 m² » à 40 m² ; générale à 60 et 80 m². Totaux identiques au lot 4 (aucun prix changé).

| Niveau | Zone | 40 m² | 60 m² | 80 m² | Fourchette 40 m² | Fourchette 60, 80 m² |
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

Autour du seuil (complète, € HT/m²) — le point d'attention du lot 4 est réglé :

| Surface | Province | Île-de-France | Paris | Fourchette appliquée |
|---|---|---|---|---|
| 44 m² | 1 214 | 1 432 | 1 821 | < 50 m² (1 300 / 1 550 / 2 000) |
| 45 m² (cuisine 8 500 €) | 1 229 | 1 450 | 1 843 | < 50 m² |
| 47 m² | 1 198 | 1 414 | 1 797 | < 50 m² |
| 49 m² | 1 170 | 1 380 | 1 754 | < 50 m² |
| 50 m² | 1 169 | 1 379 | 1 753 | générale (1 200 / 1 400 / 1 800) |
| 51 m² | 1 157 | 1 366 | 1 736 | générale |

## 4. Code commune du deal envoyé au tchat

### 4.1 Ce que le serveur faisait déjà (vérifié)
- `code_insee` à la RACINE du contexte et `parcel.code_insee` sont lus par `resoudreInseeFiable` (outils de lieu :
  risques, DVF, PLU…) et par `codeCommuneTravaux` (barème : `calculer_bilan_marchand` via `avecCodeCommuneTravaux`,
  `get_couts_renovation`).
- `pageContext` n'était lu que pour l'en-tête du bloc « Données de la page » (espace / onglet) : jamais montré au modèle
  en entier.
- CHAT-FIABILITE-2 (`agent/parcelle-reference.ts`) : parcelle de référence (adresse résolue ce tour / au tour précédent),
  `autreLieu`, `REGLE_AUTRE_LIEU` jointe au rappel des données déjà obtenues.
- `_shared/copilot-context/snapshot.ts` (`mergeContexts`) fusionne en PROFONDEUR le contexte persistant de la
  conversation et celui du tour : un `pageContext.code_insee` d'une page précédente aurait survécu sur une page qui ne
  l'envoie plus. Corrigé (§ 4.3).

**Choix** : le code du deal est placé dans `pageContext` (pas à la racine ni dans `parcel`), si bien qu'AUCUN outil de lieu
ne le lit : seul le barème rénovation le lit, en DERNIER recours, derrière une garde « autre lieu ».

### 4.2 Site
- NOUVEAU module pur `src/spaces/copilot/lib/codeInseeDeal.ts` : `PAGES_DU_DEAL` (deal-center, analyse, execution,
  execution/simulation, planning, sortie, exports du marchand ; PAS le pipeline, le sourcing, le marché, les risques,
  l'estimation), `estPageDuDeal`, `champsCodeInseeDuDeal(deal, pathname)` (code à jour de l'adresse, `codeCommuneAJour`
  du lot 4, origine « deal »), `pageContextPourEnvoi(pageContext, pathnameCourant)` (retire le code si la page ouverte
  n'est pas la page de deal qui l'a posé : le contexte actif est un état global qui survit à la navigation, MimmozIA compris).
- `src/spaces/marchand/hooks/useMarchandDealCopilotSync.ts`
  - AVANT : `const dealRef = buildDealRef(deal, exec);` … `pageContext,`
  - APRÈS : `const dealRef = buildDealRef(deal, exec);` + `const pageContextDeal = { ...pageContext, ...champsCodeInseeDuDeal(deal, pathname) };` … `pageContext: pageContextDeal,`
- `src/spaces/copilot/lib/copilotClient.ts`
  - AVANT : `...(pageContext ? { pageContext } : {}),`
  - APRÈS : `...(pageContext ? { pageContext: pageContextPourEnvoi(pageContext, window.location.pathname) } : {}),`
- Types `PageContextRef` (`activeCopilotContext.store.ts`, `copilot.types.ts`) : + `code_insee?: string; code_insee_origine?: 'deal';`.

### 4.3 Serveur (`copilot-chat`, exclusivité de ce lot)
- NOUVEAU module `supabase/functions/copilot-chat/agent/code-commune-deal.ts` : `codeInseeDuContexteDeal` (origine
  « deal » obligatoire, forme INSEE valide), `retenirMessagesUtilisateur` (3 derniers messages de l'utilisateur, courant
  compris), `lieuAutreQueLeDeal` (texte), `refusCodeDuDeal` (raison du refus), `codeCommuneDuDealPourBareme`.
  **Le code du deal est refusé si :**
  1. l'entrée de l'outil (ou son `travaux_bareme`) désigne un lieu : identifiant cadastral, coordonnées, adresse, ou
     code / commune / code postal qui n'est pas celui du deal ;
  2. une adresse a été demandée dans le tchat : non confirmée ce tour, ou résolue (ce tour ou au tour précédent) dans
     une autre commune que le deal (`etatLieuConversation`, nouvel export de lecture de `parcelle-reference.ts`) ;
  3. un des 3 derniers messages de l'utilisateur nomme un autre lieu : code postal / code commune à 5 caractères (hors
     montants « 50000 € », surfaces, %), numéro + voie ou « rue / avenue / boulevard … » d'une autre voie, « à / sur /
     près de / en <Ville> », arrondissement, « autre adresse / ville / commune / bien… », « ailleurs » ;
  4. les messages de l'utilisateur sont inconnus (mission, appel hors tchat).
  Alors le barème dit « zone inconnue : tarif province » (comportement d'avant ce lot). Le lieu du deal lui-même (sa
  ville, son code postal, sa voie) ne déclenche pas de refus.
- `index.ts`
  - import : AJOUT `import { codeCommuneDuDealPourBareme, retenirMessagesUtilisateur } from './agent/code-commune-deal.ts';`
  - type du contexte — AVANT `pageContext?: { pathname?: string; space?: string; mode?: string; tab?: string } | null;`
    APRÈS `pageContext?: { pathname?: string; space?: string; mode?: string; tab?: string; code_insee?: string; code_insee_origine?: 'deal' } | null;`
  - `codeCommuneTravaux` — AVANT
    `const c = str(tb.code_commune) ?? str(input.code_commune) ?? resolveParcelRef(input, ctx).code_insee ?? (ctx as ContexteAvecChampsPage).code_insee;`
    APRÈS
    `const c = str(tb.code_commune) ?? str(input.code_commune) ?? resolveParcelRef(input, ctx).code_insee ?? (ctx as ContexteAvecChampsPage).code_insee`
    `  ?? codeCommuneDuDealPourBareme(input, ctx);`
  - tour de tchat — AVANT `retenirParcelleConversation(effectiveContext, await appelsLieu);`
    APRÈS la même ligne + `retenirMessagesUtilisateur(effectiveContext, payload.message, messages);`
  - exports de test : AJOUT `export { avecCodeCommuneTravaux, codeCommuneTravaux };`
- `supabase/functions/_shared/copilot-context/snapshot.ts` (`mergeContexts`)
  - AVANT : `if (!has(incoming, 'pageContext')) delete merged.pageContext;`
  - APRÈS : la même ligne + `else retirerCodeDealNonRedonne(merged, incoming);` (le code du deal et son origine sont
    retirés de la fusion quand la page du tour ne les redonne pas).
- Aucun schéma d'outil, aucun texte de prompt, aucune règle modifiés : goldens inchangés.
- NOUVEAU test `supabase/functions/copilot-chat/bilan-indices-5-code-deal.test.ts` (6 tests), dont **« autre lieu → code
  du deal NON utilisé »** (Lyon, autre adresse, Saint-Cloud, « autre adresse », 16e arrondissement, 33063 ; suite d'une
  question sur Bordeaux ; entrée de l'outil commune / CP / IDU / coordonnées ; adresse résolue à Lyon ce tour, non
  confirmée, ou au tour précédent), via `codeCommuneTravaux` et `avecCodeCommuneTravaux` du vrai `index.ts` ; aucun outil
  de lieu ne lit le code ; fusion de contexte.
- NOUVEAU test front `src/spaces/copilot/lib/codeInseeDeal.test.ts` (4 tests).

## 5. Contrôles (VM Linux, Node 22.23.5, TMPDIR=/tmp/bi5-tmp, MAJ_GOLDEN non défini)

| Contrôle | Résultat |
|---|---|
| `bilanIndices5` (4, nouveau), `bareme` (6), `bilanIndices3` (5), `couts-renovation-v1/calcul` (4) | **19/19** |
| `bilan-indices-5-code-deal` (6, nouveau), `snapshot` + `chat-fiabilite-2` + `chat-fiabilite-1`, `integration4-snapshot` | **6/6, 29/29, 4/4** |
| `marchand/bilan`, `integration14-marchand`, `-marchand-eteint`, `-budget-travaux` | **27/27** |
| Goldens SANS régénération | registre **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** (53/53, aucun fichier réécrit) |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge FIA-A06, « 0 régression(s), 0 amélioration(s) » |
| Suite serveur, 251 fichiers, un processus par fichier | **1 786 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; 1 776 + 10 nouveaux |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** |
| tsc ciblé front (codeInseeDeal + test, useMarchandDealCopilotSync, copilotClient, store, types, MarchandLayout) | 0 erreur hors `import.meta.env` (types `vite/client` absents de la VM) |
| Front : `codeInseeDeal.test.ts` (4, nouveau), `codeCommuneDeal` (3), `codeCommuneBien` (3), `bilanMarchandAdaptateurs` (12), `securiteNettoyage1` (6) ; `copilot/results/*` + `maps/thematicMapModel` | **28/28 ; 28/28** |
| Copie compacte copilot-chat (préparer, `--verifier`, `taille-fonction --max 4000000`) | 213 fichiers, **3 194 886 o**, « 0 écart », code 0 |

## 6. À redéployer

- Edge **copilot-chat** (garde du code du deal, fusion de contexte, barème partagé) : `node scripts/preparer-deploiement.mjs copilot-chat` juste avant.
- Edge **couts-renovation-v1** (seuil 50 m² dans la « cohérence », version du barème v5).
- **Front (Vercel)** : synchronisation du deal et client du tchat. Aucune migration.

## 7. Commandes PowerShell (worktree, sans toucher la copie de travail)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\_wt-bilan-indices-5-site bilan-indices-5
cd ..\_wt-bilan-indices-5-site
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Remove-Item Env:MAJ_GOLDEN -ErrorAction SilentlyContinue
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/marchand/travaux/bilanIndices5.test.ts supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts supabase/functions/couts-renovation-v1/calcul.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/bilan-indices-5-code-deal.test.ts supabase/functions/_shared/copilot-context/snapshot.test.ts supabase/functions/_shared/copilot-context/integration4-snapshot.test.ts supabase/functions/copilot-chat/chat-fiabilite-2.test.ts supabase/functions/copilot-chat/chat-fiabilite-1.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/lib/codeInseeDeal.test.ts src/spaces/marchand/services/codeCommuneDeal.test.ts src/spaces/investisseur/services/codeCommuneBien.test.ts src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts src/lib/securite/securiteNettoyage1.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit
npx tsc -b
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 4000000
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove --force ..\_wt-bilan-indices-5-site
```

## 8. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza, dépôt site mimmoza-front-v2, branche bilan-indices-5 depuis bilan-indices-4 (de4cab93).
  Barème rénovation unique : supabase/functions/_shared/finance/marchand/travaux/bareme.ts (T3 2026, HT), utilisé par
  le simulateur de travaux (écran + bilan marchand), l'Edge couts-renovation-v1 et le tchat (copilot-chat :
  calculer_bilan_marchand, get_couts_renovation). Zone : 75 Paris ; 77, 78, 91-95 IdF ; sinon province.
  Deals marchands dans le snapshot localStorage (marchandSnapshot.store.ts), code commune du deal = codeCommune +
  codeCommuneAdresse (lot 4), lu par codeCommuneAJour.
DÉCISIONS D'ALBÉ (08/12/2026) :
  1. Seuil « petit logement » de la rénovation complète = 50 m² (au lieu de 45) : sous 50 m², 700-1300 / 800-1550 /
     1000-2000 € HT/m² ; palier cuisine INCHANGÉ (7 500 € < 45 m², 8 500 € 45-80 m², 9 500 € au-delà).
  2. Code commune du deal envoyé au tchat SEULEMENT sur la page d'un deal : pageContext.code_insee +
     pageContext.code_insee_origine = 'deal' ; JAMAIS utilisé quand l'utilisateur demande un autre lieu.
  3. Rien ajouté au stockage des deals (DEALS-BASE-1 en cours).
FAIT :
  - bareme.ts : SEUIL_PETIT_LOGEMENT_M2 45 → 50, mentions « < 50 m² validée par Albé le 08/12/2026 », version v4 → v5.
    Aucun prix changé (totaux identiques). couts-renovation-v1/calcul.ts : commentaire.
  - Tests lots 2/3 : deux commentaires. Nouveau travaux/bilanIndices5.test.ts : balayage 40→80 m² pas 1, 4 niveaux ×
    3 zones (492 totaux) tous dans les fourchettes ; 36 totaux 40/60/80 m².
  - Site : src/spaces/copilot/lib/codeInseeDeal.ts (pur : PAGES_DU_DEAL, champsCodeInseeDuDeal, pageContextPourEnvoi)
    + test ; useMarchandDealCopilotSync ajoute le code au pageContext sur les pages d'un deal ; copilotClient ne
    l'envoie que si la page ouverte est la page de deal qui l'a posé ; types PageContextRef.
  - copilot-chat : agent/code-commune-deal.ts (garde « autre lieu » : entrée de l'outil, adresse demandée dans le
    tchat via parcelle-reference.etatLieuConversation, 3 derniers messages utilisateur, messages inconnus → refus) ;
    index.ts : codeCommuneTravaux prend le code du deal en DERNIER recours, retenirMessagesUtilisateur à chaque tour,
    exports de test ; aucun outil de lieu ne lit pageContext. _shared/copilot-context/snapshot.ts : mergeContexts retire
    le code du deal que la page du tour ne redonne pas. Test bilan-indices-5-code-deal.test.ts (dont « autre lieu →
    code du deal non utilisé »).
VÉRIFS : goldens 17/11/11/4/10 sans régénération ; banc 67 cas 63 verts, seul rouge FIA-A06, 0 régression ; serveur
  1 786 OK + 16 échecs d'environnement connus ; tsc copilot-chat 0 ; copie compacte 3 194 886 o, 0 écart ; front OK.
À REDÉPLOYER : Edge copilot-chat, Edge couts-renovation-v1, front (Vercel). Aucune migration.
```
