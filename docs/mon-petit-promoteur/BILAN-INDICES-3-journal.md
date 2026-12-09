# BILAN-INDICES-3 — journal site (code commune partout, forfait cuisine par surface, ± 15 % validée, IPEA)

Date : 08/12/2026. Branche `bilan-indices-3`, créée depuis `bilan-indices-2` = `e2826fd6`.
Rien poussé, déployé ni migré ; aucun paquet installé ; **aucun golden régénéré** (`MAJ_GOLDEN` non défini) ; seul test
existant modifié : `supabase/functions/_shared/finance/marchand/bilan.test.ts` (accord explicite d'Albé, § 3).
Copie de travail du site non touchée (clone partiel dans la VM).

## 0. Décisions d'Albé (08/12/2026, via AskUserQuestion) et suite donnée

| # | Décision | Fait |
|---|---|---|
| 2 | Code commune transmis partout ; sans lui, tarif province et sortie « zone inconnue : tarif province » | **Fait** (écran Simulation travaux, tchat bilan marchand, `get_couts_renovation`) — sans changer de description d'outil du registre (§ 2) |
| 3 | Forfait cuisine neuve complète selon la surface (< 45 : 7 500 ; 45–80 : 8 500 ; > 80 : 9 500 € HT) ; cuisine COMPLÈTE dans le profil de la rénovation complète ; accord pour modifier `bilan.test.ts` | Forfait par surface **fait** (simulateur simple + expert, couts-renovation-v1) ; `bilan.test.ts` modifié. **Cuisine complète dans le profil de la complète : NON appliquée** — elle sort 3 des 36 totaux des fourchettes (§ 4, question 1) |
| 4 | Fourchette ± 15 % de couts-renovation-v1 acceptée | **Fait** : mention [hypothèse] retirée → « validée par Albé le 08/12/2026 » |
| 5 | Indexation du barème sur l'IPEA | **Fait** : série officielle lue par l'API SDMX, actualisation vers le dernier trimestre publié (= T3 2026 → × 1 aujourd'hui) |

## 1. Barème unique — `supabase/functions/_shared/finance/marchand/travaux/bareme.ts`

AVANT (en-tête)
```ts
//   Valeur : T3 2026, montants HT, fourni-posé. Non indexé (option décrite dans le journal BILAN-INDICES-2 : IPEA Insee
//   ou BT01) : à recaler à chaque révision.
...
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v2";
```
APRÈS
```ts
//   Valeur : T3 2026, montants HT, fourni-posé. BILAN-INDICES-3 (décision d'Albé du 08/12/2026) : actualisé sur l'IPEA
//   Insee « Résidentiel » (idbank 011779962, trimestriel) vers la dernière valeur publiée — voir IPEA_RESIDENTIEL.
...
export const BAREME_TRAVAUX_VERSION = "bareme-renovation-2026-T3-v3";
```
Ajouts (nouvelles exportations) :
- `IPEA_RESIDENTIEL` (table sourcée, § 5), `DERNIER_TRIMESTRE_IPEA = "2026-T3"`, `actualisationIpea(vers?)` → `{ de, vers,
  indiceDe, indiceVers, coef, mention }` ; trimestre absent → × 1 et mention « non publié ou non lu » (rien d'inventé).
- `FORFAITS_CUISINE_SURFACE` et `prixPackCuisine(surfaceM2)` :

  | Surface du logement | éco | **standard** | premium |
  |---|---|---|---|
  | < 45 m² | 3 555 | **7 500** | 14 210 |
  | 45 à 80 m² (bornes comprises) | 4 025 | **8 500** | 16 105 |
  | > 80 m², ou surface inconnue | 4 500 | **9 500** (prix du catalogue `cuisine_pack`, inchangé) | 18 000 |

  Éco / premium : même rapport que le standard, arrondi à 5 € (règle du lot 2 ; Albé n'a fixé que le standard).
- `MENTION_ZONE_INCONNUE = "zone inconnue : tarif province"`, `codeCommuneValide()`, `mentionZoneTravaux()`
  (« zone Paris (code commune 75111, × 1,5) » ou « zone inconnue : tarif province »).

AVANT (commentaire de `PROFILS_NIVEAU`)
```ts
 * intérieurs sans structure (cuisine reprise partiellement : le forfait cuisine de 9 500 € HT est figé par le test
 * bilan.test.ts et une cuisine neuve complète sort la complète de sa fourchette sous 60 m²) ; lourde = complète + cloisons (ajoutées par le niveau), menuiseries, isolation.
```
APRÈS (le profil lui-même est INCHANGÉ : `full.cuisineRefaire = "partial"`)
```ts
 * intérieurs sans structure ; lourde = complète + cloisons (ajoutées par le niveau), menuiseries, isolation.
 * BILAN-INDICES-3 : Albé a choisi le 08/12/2026 une cuisine neuve COMPLÈTE dans la complète, avec un forfait cuisine
 * selon la surface (prixPackCuisine). Vérification faite : même à 7 500 € HT sous 45 m², la complète à 40 m² sort de sa
 * fourchette (1 285 / 1 516 / 1 928 € HT/m² pour 1 200 / 1 400 / 1 800). La cuisine du profil de la complète reste donc
 * « partial » EN ATTENTE D'ARBITRAGE (journal BILAN-INDICES-3, question 1) ; le forfait par surface s'applique partout.
```
Le prix catalogue `cuisine_pack` reste 9 500 (le test du lot 2 `bareme.test.ts` le fige ; il n'est pas modifié).

## 2. Simulateur, types, bilan marchand, tchat, copilot-chat

`travaux/simulateur.ts`
- AVANT (mode simple) : `lineFromPricing("cuisine_pack", 1, range)` → toujours 9 500 (standard).
  APRÈS : prix unitaire `getUnitPrice(prixPackCuisine(surface), range)` ; × 0,5 si cuisine « partielle » (inchangé).
- AVANT (mode expert) : `const unitPrice = getUnitPrice(m.prices, range);`
  APRÈS : `li.itemCode === "cuisine_pack" ? getUnitPrice(prixPackCuisine(surfaceLogement), range) : getUnitPrice(m.prices, range)`
  (surfaceLogement = somme des surfaces des pièces).
- AVANT : `const coefTotal = complexityCoef * regional.coef;`
  APRÈS : `const ipea = actualisationIpea(); const coefTotal = complexityCoef * regional.coef * ipea.coef;`
- Résultat (`ComputedTravaux`, champs facultatifs ajoutés dans `types.ts`) : `zoneConnue`, `mentionZone`, `actualisationIpea`.

`marchand/bilan.ts` — formule du poste `travaux.bareme`
- AVANT : `` `${fmt(simu.total)} HT × (1 + … % aléas), coef. complexité … inclus` ``
- APRÈS : `` `… coef. complexité … inclus ; ${simu.mentionZone ?? 'zone inconnue : tarif province'} ; IPEA × ${fmt(coef, 4)}` ``

`marchand/chat.ts` (outil `calculer_bilan_marchand`, derrière `COPILOT_BILAN_MARCHAND`, éteint par défaut, hors goldens)
- `travaux_bareme` gagne la propriété FACULTATIVE `code_commune` ; `entreesDepuisTchat` la recopie dans `codeCommune`.

`copilot-chat/index.ts` (aucune description ni schéma d'outil du registre modifié)
- Nouvelle `codeCommuneTravaux(input, ctx)` : `travaux_bareme.code_commune` / `code_commune` de l'entrée, sinon
  `resolveParcelRef(input, ctx).code_insee` (parcelle du contexte, IDU compris), sinon `code_insee` de la page ; forme
  invalide → rien. **Aucun appel réseau.**
- `get_couts_renovation` : AVANT, le corps envoyé à couts-renovation-v1 n'avait pas de code commune ; APRÈS
  `code_commune: codeCommuneTravaux(input, ctx)`.
- `calculer_bilan_marchand` : AVANT `if (name === OUTIL_BILAN_MARCHAND && …) return executerOutilBilanMarchand(input)` ;
  APRÈS une ligne la précède : `if (name === OUTIL_BILAN_MARCHAND) input = avecCodeCommuneTravaux(input, ctx);`
  (complète `travaux_bareme.code_commune` depuis le contexte si le modèle ne l'a pas donné ; la ligne d'aiguillage est
  identique à l'octet, comme l'exige `integration14-marchand.test.ts`).
- **Vérification du paramètre facultatif** : ajouter `code_commune` au schéma de `get_couts_renovation` casse 6 des 17
  tests de `registre-golden.test.ts` (outils déclarés quick / advanced / report et corps de requête ×3), car les
  schémas sont figés dans `__golden__/outils-*.json` et `corps-requete-*.json`. Essai annulé : le code commune vient du
  contexte seulement. Pour que le modèle puisse aussi le transmettre, il faudrait régénérer ces goldens (décision d'Albé).

## 3. couts-renovation-v1 (`calcul.ts`) et test modifié avec accord

`calcul.ts`
- AVANT : `/** Incertitude retenue autour du montant du barème [H]. */` et `fourchette: \`± ${MARGE_FOURCHETTE * 100} % [H]\``
- APRÈS : `MENTION_FOURCHETTE = "± 15 % (validée par Albé le 08/12/2026)"`, reprise dans `stats.bareme.fourchette` et
  dans l'avertissement ; commentaires d'en-tête idem (plus aucun « [H] » sur la fourchette).
- Pack cuisine au forfait de la surface habitable (`surface_habitable_m2` ; absente → prix catalogue).
- Montants × coefficient IPEA ; `stats.bareme.actualisation_ipea = { de, vers, indice_de, indice_vers, coef, source }`.
- `stats.zone` ; sans code commune exploitable, `summary` se termine par « Zone inconnue : tarif province. » et
  l'avertissement dit « Zone inconnue : tarif province (× 1 ; coefficient régional à confirmer …) ».

`marchand/bilan.test.ts` — **modification AUTORISÉE par Albé (accord explicite du 08/12/2026, ce point seulement)**

AVANT
```ts
  // 50 × 75 + 130 × 32 + 9 500 + 450 + 400 + 600 × 0,6 = 18 620 ; × 1,10 aléas = 20 482 HT.
  assert.equal(computeTravauxSimulation(sim).totalWithBuffer, 20_482);
  const b = calculerBilanMarchand({ ...R1, travaux: { simulation: sim } });
  assert.equal(b.travaux.totalHT, 20_482);
  assert.equal(b.indicateurs.travauxRetenus, 24_578.4);       // TTC : revente exonérée
  const taxe = calculerBilanMarchand({ ...R2, travaux: { simulation: sim, devis: [{ libelle: 'toiture', montantHT: 8_000 }] } });
  assert.equal(taxe.indicateurs.travauxRetenus, 28_482);      // HT : revente taxée
```
APRÈS
```ts
  // BILAN-INDICES-3 (accord explicite d'Albé du 08/12/2026) : pack cuisine au forfait de la surface, 50 m² → 8 500 € HT.
  // 50 × 75 + 130 × 32 + 8 500 + 450 + 400 + 600 × 0,6 = 17 620 ; × 1,10 aléas = 19 382 HT.
  assert.equal(computeTravauxSimulation(sim).totalWithBuffer, 19_382);
  const b = calculerBilanMarchand({ ...R1, travaux: { simulation: sim } });
  assert.equal(b.travaux.totalHT, 19_382);
  assert.equal(b.indicateurs.travauxRetenus, 23_258.4);       // TTC : revente exonérée
  const taxe = calculerBilanMarchand({ ...R2, travaux: { simulation: sim, devis: [{ libelle: 'toiture', montantHT: 8_000 }] } });
  assert.equal(taxe.indicateurs.travauxRetenus, 27_382);      // HT : revente taxée
```
Les trois montants dérivés (19 382 ; 19 382 × 1,2 = 23 258,4 ; 19 382 + 8 000 = 27 382) découlent du seul 9 500 → 8 500.

## 4. Écran Simulation travaux (front)

- Nouveau module PUR `src/spaces/investisseur/services/codeCommuneBien.ts` : `codeCommuneStocke` (champs `codeCommune`,
  `codeInsee`, `code_insee`, `communeInsee`, `commune_insee`, `citycode` ; un code postal n'est PAS pris pour un code
  commune), `adresseGeocodable`, `codeCommuneDepuisAdresse` (Base Adresse Nationale, `citycode`, comme le Deal Center).
- `SimulationTravauxPage.tsx` :
  - `lireBienActif()` (deal marchand actif, sinon asset investisseur) ; état `codeCommune` = code porté par le bien,
    sinon celui enregistré avec la simulation, sinon géocodage BAN de l'adresse du bien (les deals ne portent
    aujourd'hui que adresse / CP / ville) ; `codeCommune` entre dans la simulation, donc dans le snapshot persisté lu par
    le bilan marchand et le Copilot ;
  - AVANT `const coef = complexityCoef > 0 ? complexityCoef : 1;` (le détail par lots ignorait le coefficient régional)
    APRÈS `const coef = (complexityCoef > 0 ? complexityCoef : 1) * (computed.coefRegional ?? 1) * (computed.actualisationIpea?.coef ?? 1);`
  - ligne ajoutée sous les cartes de synthèse : zone (ou « zone inconnue : tarif province »), mention du coefficient
    régional, mention IPEA.

## 5. Les 36 totaux (gamme standard, complexité 1, aléas compris, profil de référence, € HT/m²)

Profil retenu (complète = cuisine **partielle**, forfait cuisine par surface) — **36/36 dans les fourchettes** :

| Niveau | Zone | 40 m² | 60 m² | 80 m² | Fourchette validée |
|---|---|---|---|---|---|
| Rafraîchissement | Province | 231 | 219 | 212 | 150–350 |
| | Île-de-France | 273 | 258 | 251 | 200–400 |
| | Paris | 347 | 328 | 318 | 250–600 |
| Partielle | Province | 718 | 589 | 524 | 400–750 |
| | Île-de-France | 847 | 695 | 618 | 500–900 |
| | Paris | 1 077 | 883 | 786 | 600–1 100 |
| Complète | Province | 1 147 | 966 | 863 | 700–1 200 |
| | Île-de-France | 1 354 | 1 139 | 1 019 | 800–1 400 |
| | Paris | 1 721 | 1 448 | 1 295 | 1 000–1 800 |
| Lourde | Province | 1 809 | 1 588 | 1 453 | 1 200–2 000 |
| | Île-de-France | 2 135 | 1 873 | 1 715 | 1 400–2 300 |
| | Paris | 2 714 | 2 382 | 2 180 | 1 800–3 200 |

Variante demandée par Albé (complète = cuisine neuve **COMPLÈTE**, même forfait par surface) — **33/36** : seule la
complète change.

| Complète, cuisine complète | 40 m² | 60 m² | 80 m² | Fourchette |
|---|---|---|---|---|
| Province | **1 285 — HORS** | 1 069 | 940 | 700–1 200 |
| Île-de-France | **1 516 — HORS** | 1 261 | 1 110 | 800–1 400 |
| Paris | **1 928 — HORS** | 1 603 | 1 411 | 1 000–1 800 |

(À 50 m² : 1 169 / 1 379 / 1 753, dedans ; à 45 m² province : 1 229, dehors.) Pour tenir à 40 m², le pack cuisine
standard sous 45 m² devrait descendre à environ 4 460 € HT (pose de 1 000 € en sus ; contrainte la plus forte : Île-de-France, 4 880 € suffiraient en province et à Paris),
ou le haut de la fourchette « complète » devrait monter sous 45 m². **Non tranché : question 1.**

## 6. IPEA — valeurs et sources

Série : « Indice des prix de l'entretien-amélioration des bâtiments - Résidentiel - IPEA (CPF 43 hors 43.1) - Base 2021 »,
**idbank 011779962**, fréquence **trimestrielle** (FREQ = T ; il n'existe pas de série mensuelle : l'actualisation se fait
au trimestre), LAST_UPDATE Insee 26/11/2026. Lue le 08/12/2026 par l'API SDMX
`https://bdm.insee.fr/series/sdmx/data/SERIES_BDM/011779962` (famille BDM « Indice des prix d'entretien-amélioration des
bâtiments » base 2021, plan du site insee.fr famille 127971780). Concorde avec le rapport BILAN-INDICES-1 (R3 : T3 2026
logement 121,4).

| Trimestre | IPEA résidentiel | Statut Insee (OBS_STATUS / OBS_QUAL) | Source |
|---|---|---|---|
| 2024-T1 | 117,1 | A / DEF (définitif) | SDMX 011779962, lu le 08/12/2026 |
| 2024-T2 | 117,2 | A / DEF | idem |
| 2024-T3 | 117,3 | A / DEF | idem |
| 2024-T4 | 117,4 | A / DEF | idem |
| 2025-T1 | 117,9 | A / DEF | idem |
| 2025-T2 | 118,5 | A / DEF | idem |
| 2025-T3 | 118,5 | A / DEF | idem |
| 2025-T4 | 118,8 | A / DEF | idem |
| 2026-T1 | 119,9 | P / P (provisoire, révisé) | idem |
| 2026-T2 | 121,1 | P / P (provisoire, révisé) | idem |
| 2026-T3 | **121,4** | P / P (provisoire) | idem |

Date de valeur du barème : 2026-T3 (121,4). Dernier trimestre publié : 2026-T3 → **coefficient 1** aujourd'hui (aucun
montant ne bouge). À la publication du T4 2026 (fin février 2027), ajouter la ligne `"2026-T4"` à `IPEA_RESIDENTIEL`
et passer `DERNIER_TRIMESTRE_IPEA` à `"2026-T4"` : tout le barème suivra (simulateur, bilan marchand, couts-renovation-v1).
Accès : depuis la VM et le conteneur, bdm.insee.fr est refusé par le proxy ; la série a été lue par l'outil de lecture web.

## 7. Tests (VM Linux, Node 22.23.5, TMPDIR=/tmp/bi3-tmp, MAJ_GOLDEN non défini)

| Contrôle | Résultat |
|---|---|
| Nouveau `travaux/bilanIndices3.test.ts` (5) : forfait cuisine, 36 totaux, IPEA, zone inconnue (simulateur, bilan, couts-renovation-v1), ± 15 % validée | **5/5** |
| `travaux/bareme.test.ts` (6), `couts-renovation-v1/calcul.test.ts` (4), `marchand/bilan.test.ts`, `integration14-marchand`, `-marchand-eteint`, `-budget-travaux` | **42/42** au total avec le nouveau |
| Goldens SANS régénération | registre **17/17**, urbanisme **11/11**, mission-carte **11/11**, registre-integration **4/4**, faisabilité allumée **10/10** (53/53) |
| Banc de fiabilité | « **67 cas — 63 vert(s), 1 rouge(s), 3 non testable(s)** », seul rouge FIA-A06, « 0 régression(s), 0 amélioration(s) » |
| Suite serveur : 249 fichiers `supabase/functions/**/*.test.ts`, un processus par fichier | **1 776 réussis, 16 échecs** = les 16 d'environnement connus (PGlite ×10 dont conception-c9, extractionPdf, agent-action-envoyer-v1, interior-architect-v1 ×4) ; 1 771 + 5 nouveaux |
| tsc `copilot-chat/__outils__/tsc/tsconfig.index.json` | **0 erreur** |
| tsc ciblé (SimulationTravauxPage, codeCommuneBien + test, couts-renovation-v1/calcul, bilanIndices3, bilan.test) | 0 erreur hors 3 `import.meta.env` connus (types `vite/client` hors VM) |
| Front : `codeCommuneBien.test.ts` (3, nouveau) + `bilanMarchandAdaptateurs.test.ts` (12) | **15/15** |
| Copie compacte copilot-chat : `preparer-deploiement.mjs copilot-chat`, puis `--verifier`, puis `taille-fonction --max 4000000` | 212 fichiers, **3 187 326 o** (+4 450 o), « 0 écart », code 0, marge 812 674 o |

## 8. À redéployer

- Edge **`copilot-chat`** (code commune vers `get_couts_renovation` et `calculer_bilan_marchand` ; barème partagé) :
  `node scripts/preparer-deploiement.mjs copilot-chat` juste avant.
- Edge **`couts-renovation-v1`** (forfait cuisine, IPEA, ± 15 % validée, zone inconnue).
- Aucune autre fonction Edge n'importe `_shared/finance/marchand` (vérifié par `taille-fonction --source` sur chaque fonction).
- **Front (Vercel)** : écran Simulation travaux, Deal Center / Rentabilité (barème partagé). Aucune migration.

## 9. Questions pour Albé

1. **Cuisine complète dans la rénovation complète** : avec 7 500 € HT sous 45 m², la complète à 40 m² fait 1 285 /
   1 516 / 1 928 € HT/m² (fourchettes 1 200 / 1 400 / 1 800). Choisir : (a) garder la cuisine « partielle » dans le
   profil de référence (état actuel de la branche) ; (b) pack cuisine < 45 m² à ~4 460 € HT ; (c) relever le haut de la
   fourchette « complète » sous 45 m² (≥ 1 285 / 1 516 / 1 928). Le test `bareme.test.ts` (lot 2) vérifie aussi 40 et 50 m².
2. Laisser le modèle transmettre lui-même `code_commune` à `get_couts_renovation` demande de régénérer 6 goldens
   (outils ×3, corps de requête ×3) : à décider ; aujourd'hui le code vient du contexte du bien.
3. Écran Simulation travaux : les deals ne stockent pas de code INSEE ; il est obtenu par géocodage BAN de l'adresse.
   Faut-il l'enregistrer dans le deal à sa création (Deal Center géocode déjà l'adresse) ?

## 10. Commandes PowerShell (worktree, sans toucher la copie de travail)

```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git -c core.autocrlf=false worktree add ..\_wt-bilan-indices-3-site bilan-indices-3
cd ..\_wt-bilan-indices-3-site
New-Item -ItemType Junction -Path node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
Remove-Item Env:MAJ_GOLDEN -ErrorAction SilentlyContinue
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts supabase/functions/couts-renovation-v1/calcul.test.ts supabase/functions/_shared/finance/marchand/bilan.test.ts supabase/functions/copilot-chat/integration14-marchand.test.ts supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts supabase/functions/copilot-chat/integration14-budget-travaux.test.ts
node --import ./scripts/crochets-tests.mjs --test src/spaces/investisseur/services/codeCommuneBien.test.ts src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts supabase/functions/copilot-chat/urbanisme-golden.test.ts supabase/functions/copilot-chat/mission-carte-golden.test.ts supabase/functions/copilot-chat/registre-integration.test.ts supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs evals/copilot/fiabilite/banc-fiabilite.ts
npx tsc -p supabase/functions/copilot-chat/__outils__/tsc/tsconfig.index.json --noEmit
npx tsc -b
node scripts/preparer-deploiement.mjs copilot-chat
node scripts/preparer-deploiement.mjs copilot-chat --verifier
node scripts/taille-fonction.mjs copilot-chat --max 4000000
cmd /c rmdir node_modules
cd ..\mimmoza-front-v2
git worktree remove --force ..\_wt-bilan-indices-3-site
```

## 11. Récapitulatif pour Codex

```
CONTEXTE : Mimmoza, dépôt site mimmoza-front-v2, branche bilan-indices-3 depuis bilan-indices-2 (e2826fd6).
  Barème rénovation UNIQUE (supabase/functions/_shared/finance/marchand/travaux/bareme.ts, valeur T3 2026, HT) utilisé par
  le simulateur de travaux (écran + bilan marchand) et l'Edge couts-renovation-v1 ; coefficient régional par code commune
  (75 Paris ×1,5 ; 77, 78, 91-95 IdF ×1,18 ; sinon province ×1).
DÉCISIONS D'ALBÉ (08/12/2026) : code commune transmis partout, sinon « zone inconnue : tarif province » ; forfait cuisine
  neuve selon la surface (standard HT : <45 m² 7 500 ; 45-80 m² 8 500 ; >80 m² 9 500) ; fourchette ±15 % validée ;
  indexation sur l'IPEA Insee ; accord explicite pour modifier bilan.test.ts (montants issus du 9 500).
FAIT :
  - bareme.ts : prixPackCuisine(surface) + FORFAITS_CUISINE_SURFACE (éco/premium au même rapport, arrondi 5 €) ;
    IPEA_RESIDENTIEL (idbank 011779962, trimestriel, 2024-T1..2026-T3, statut par valeur, source SDMX lue le 08/12/2026),
    DERNIER_TRIMESTRE_IPEA '2026-T3', actualisationIpea() ; MENTION_ZONE_INCONNUE, codeCommuneValide, mentionZoneTravaux ;
    version bareme-renovation-2026-T3-v3.
  - simulateur.ts : pack cuisine au forfait de la surface (simple et expert) ; coefTotal = complexité × région × IPEA ;
    résultat + zoneConnue, mentionZone, actualisationIpea (types.ts).
  - bilan.ts : formule du poste travaux.bareme avec la zone et l'IPEA. chat.ts : travaux_bareme.code_commune facultatif.
  - copilot-chat/index.ts : codeCommuneTravaux(input, ctx) sans réseau (entrée, parcelle/IDU, code_insee de la page) ;
    get_couts_renovation envoie code_commune ; calculer_bilan_marchand complété par avecCodeCommuneTravaux. AUCUN schéma
    d'outil du registre modifié (ajouter code_commune à get_couts_renovation casse 6 goldens : vérifié puis annulé).
  - couts-renovation-v1/calcul.ts : MENTION_FOURCHETTE « ± 15 % (validée par Albé le 08/12/2026) » (plus de [H]) ;
    cuisine au forfait de la surface ; × IPEA ; stats.zone, stats.bareme.actualisation_ipea ; « Zone inconnue : tarif
    province » dans summary et avertissement.
  - Front : services/codeCommuneBien.ts (pur) ; SimulationTravauxPage : code commune du bien (champ stocké ou géocodage
    BAN de l'adresse) dans la simulation persistée ; coef d'affichage = complexité × région × IPEA ; ligne zone + IPEA.
  - Tests : nouveaux travaux/bilanIndices3.test.ts (5), codeCommuneBien.test.ts (3) ; bilan.test.ts 20 482 → 19 382,
    24 578,4 → 23 258,4, 28 482 → 27 382 (accord d'Albé).
NON FAIT (question à Albé) : cuisine COMPLÈTE dans le profil de référence de la rénovation complète — à 40 m² elle sort
  des fourchettes (1 285 / 1 516 / 1 928 €/m² pour 1 200 / 1 400 / 1 800) ; profil laissé en cuisine « partielle ».
VÉRIFS : 36/36 totaux dans les fourchettes (profil actuel) ; goldens 17/11/11/4/10 sans régénération ; banc 67 cas
  63 verts, seul rouge FIA-A06, 0 régression ; serveur 1 776 OK + 16 échecs d'environnement connus ; tsc copilot-chat 0 ;
  copie compacte 3 187 326 o < 4 000 000, --verifier 0 écart ; front 15/15.
À REDÉPLOYER : Edge copilot-chat, Edge couts-renovation-v1, front (Vercel). Aucune migration.
```
