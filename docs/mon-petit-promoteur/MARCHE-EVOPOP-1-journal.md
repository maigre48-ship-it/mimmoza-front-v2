# MARCHE-EVOPOP-1 — Lire `evolution_population_5y` comme une évolution sur 5 ans dans la « dynamique économique »

Branche `marche-evopop-1`, partie de `insee-pop-1` = **b33a4036** (qui contient `correctifs-audit2-1` = 24a12287).
Nuit du 08/12/2026, Albé absent (agent INTEGRATION-17, étape A). Rien poussé, déployé, migré ni écrit en base ; aucun
paquet installé ; **aucun test existant modifié** ; `supabase/functions/copilot-chat` **non touché** (inutile, voir § 2).

## 1. Le défaut
`getEconomicMomentumV2` (`src/spaces/promoteur/etudes/marche/MarchePage.tsx`) calcule la « dynamique économique » de
l'étude de marché promoteur avec des **seuils annuels** (> 1 %/an : +2 ; > 0 : +1 ; < −0,5 %/an : −2) et écrit
« pop. +x%/an ». Or `insee.evolution_population_5y` est une évolution **TOTALE sur 5 ans, en %** :
- `market-study-promoteur-v1` → `fetchPopulationEvolutionApi` : `((pop_récente − pop_5_ans_avant) / pop_5_ans_avant) × 100` ;
- repli : colonne `insee_socioeco_communes.evolution_population_5y` (vide aujourd'hui ; INSEE-POP-1 la remplira dans la
  même unité, D3 de son journal).
Effet : une commune à +2,3 % en 5 ans (≈ +0,46 %/an, croissance modeste) était annoncée « pop. +2.3%/an » et comptait
comme très dynamique (+2) ; une commune à −1,5 % en 5 ans (≈ −0,3 %/an) comptait comme en déclin (−2).

## 2. Où la valeur est lue (vérification complète, `git grep` sur `src`, `supabase/functions`, `evals`)

| Endroit | Usage | Correct ? |
|---|---|---|
| `MarchePage.tsx` l. 217 | déclaration du type `InseeData` | — |
| `MarchePage.tsx` `getEconomicMomentumV2` | score et note de la dynamique | **NON → corrigé** |
| `MarchePage.tsx` indicateur « Évo. pop. 5 ans » (`formatPercent(n, true)` → « +2,3% ») | affichage du total sur 5 ans | oui (libellé « 5 ans ») — inchangé |
| `market-study-promoteur-v1/index.ts` | produit la valeur (API puis table en repli) | oui (total sur 5 ans) |
| `market-study-investisseur-v1/index.ts` | produit la valeur (table seule) ; drapeau de débogage `population_evolution_found` | oui ; **aucun affichage ni score** côté investisseur (front : 0 occurrence dans `src/spaces/investisseur`) |
| `_shared/insee/evolutionPopulation.ts` (CORRECTIFS-AUDIT2-1) | lecture de la colonne, arrondi 2 décimales | oui (aucune conversion) |
| chat (`supabase/functions/copilot-chat`, `src/spaces/copilot`, `evals`) | **aucune occurrence** : le bloc INSEE du chat n'a que population, revenu, chômage, pauvreté | rien à faire |

Hors périmètre, **non modifiés**, signalés :
- `evolution_pop_5ans` (autre champ, autre chaîne : `market-study-v1`, `smartscore.logement.ts` « > 2 », `buildInsights.ts`,
  `computeSubscores.ts`) : pas la même donnée (`mcInsee.evolution_pop_5ans`), pas branché sur `evolution_population_5y`.
- `evolution_revenu_5y` (même table, **même défaut possible** dans `getEconomicMomentumV2` : « revenus +x%/an », seuil
  > 2) : colonne **vide en production** (journal INSEE-POP-1 § 1) et aucune source définie ; laissé tel quel → **décision
  D-A3 pour Albé** quand une source sera choisie.
- `fetchPopulationEvolutionApi` prend, faute d'un recensement ≥ 5 ans plus ancien dans les 10 lignes lues, la plus
  ancienne disponible (`?? rows[rows.length - 1]`) : l'écart peut alors être < 5 ans. Non modifié (fonction serveur,
  hors mission) ; à revoir si besoin.

## 3. Solution retenue et pourquoi (décision D-A1, réversible)
**Convertir le total sur 5 ans en équivalent annuel composé, puis appliquer les seuils annuels existants, tels quels** :
`annuel = ((1 + total/100)^(1/5) − 1) × 100`.
- C'est la solution la plus sûre : les seuils de la fonction (et ceux, voisins, du revenu et du chômage) restent dans
  l'unité pour laquelle ils ont été écrits ; le libellé « %/an » devient vrai ; aucun seuil n'est réinventé.
- Conversion **composée** (et non « ÷ 5 ») : exacte, et cohérente avec INSEE-POP-1 (D2 : « ramené à 5 ans » géométrique).
  Écart avec ÷ 5 : quelques centièmes de point aux seuils.
- Équivalences des paliers : > 1 %/an ⇔ **> +5,10 % sur 5 ans** ; > 0 ⇔ > 0 ; < −0,5 %/an ⇔ **< −2,48 % sur 5 ans**.
- La note montre les deux : « pop. +1.2%/an (+6.0% sur 5 ans) » (même écriture à point décimal qu'avant pour le reste
  de la phrase — les autres notes de la fonction utilisent `toFixed` aussi).
- Valeur non calculable (null, NaN, infinie, ≤ −100 %) : aucune contribution (avant : NaN ne comptait pas non plus ;
  ≤ −100 % comptait −2 — cas impossible pour une population).
- L'indicateur affiché « Évo. pop. 5 ans » garde le total brut (il était juste).
Alternative écartée (D-A2) : multiplier les seuils par 5 (> 5 %, < −2,5 %) — presque identique, mais la note « %/an »
aurait dû changer d'unité et les seuils deviennent des approximations.

## 4. AVANT / APRÈS

`src/spaces/promoteur/etudes/marche/MarchePage.tsx` (UTF-8 avec BOM, fins de ligne LF : conservés) — import :
AVANT
```ts
import { messageErreur } from "@/components/ui/messageErreur";
```
APRÈS
```ts
import { messageErreur } from "@/components/ui/messageErreur";
import { signalEvolutionPopulation } from "./utils/evolutionPopulation5ans";
```
`getEconomicMomentumV2` :
AVANT
```ts
  if (evoPop != null) {
    if (evoPop > 1)      { score += 2; notes.push(`pop. +${evoPop.toFixed(1)}%/an`); }
    else if (evoPop > 0)  { score += 1; }
    else if (evoPop < -0.5) { score -= 2; notes.push(`pop. ${evoPop.toFixed(1)}%/an`); }
  }
```
APRÈS
```ts
  // MARCHE-EVOPOP-1 : evoPop est une évolution TOTALE sur 5 ans (en %) ; les seuils ci-dessous sont annuels.
  // signalEvolutionPopulation la convertit d'abord en équivalent annuel composé (utils/evolutionPopulation5ans.ts).
  const signalPop = signalEvolutionPopulation(evoPop);
  if (signalPop) {
    score += signalPop.points;
    if (signalPop.note) notes.push(signalPop.note);
  }
```
Nouveau `src/spaces/promoteur/etudes/marche/utils/evolutionPopulation5ans.ts` (UTF-8 sans BOM, LF) :
`ANNEES_EVOLUTION_POPULATION = 5`, `evolutionAnnuelleDepuisTotal5ans(total)`, `signalEvolutionPopulation(total)` →
`{ points: 2 | 1 | 0 | -2, note }` ou `null`.

Exemples (score de la seule population) :

| `evolution_population_5y` | AVANT | APRÈS |
|---|---|---|
| +6,0 | +2, « pop. +6.0%/an » | +2, « pop. +1.2%/an (+6.0% sur 5 ans) » |
| +2,3 | +2, « pop. +2.3%/an » | **+1**, pas de note (+0,46 %/an) |
| 0 | 0 | 0 |
| −1,5 | −2, « pop. -1.5%/an » | **0**, pas de note (−0,30 %/an) |
| −2,5 | −2, « pop. -2.5%/an » | −2, « pop. -0.5%/an (-2.5% sur 5 ans) » |

Conséquence visible : l'étiquette « positif / stable / fragile » de la dynamique peut changer pour les communes entre
+1 % et +5,1 % (ou entre −0,5 % et −2,48 %) sur 5 ans — c'est le but.

## 5. Tests
Nouveau `src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts` — **6/6** (VM, Node 22.23.5) :
conversion (valeurs exactes aux seuils, aller-retour sur 7 valeurs), valeurs non calculables, paliers, le défaut corrigé
(+2,3 % et −1,5 %), câblage dans `MarchePage.tsx` (import, `signalEvolutionPopulation(evoPop)`, plus aucune comparaison
directe `evoPop < / >`), indicateur « Évo. pop. 5 ans » inchangé. Le test 5 échoue sur l'ancien code (garde-fou).
Autres : `scripts/insee/evolution-population.test.mjs` **11/11**, `_shared/insee/evolutionPopulation.test.ts` **5/5** ;
tsc ciblé (`tsconfig.app.json` restreint à `MarchePage.tsx`, au module et au test, types `vite/client` + `node`) :
**0 erreur** ; ESLint sur le module et le test : **0** ; ESLint sur `MarchePage.tsx` : non abouti dans la VM (> 3 min) →
à lancer sous Windows (commande ci-dessous).
Le test est pris par `npm test` (`src/**/*.test.ts`, sans vitest).

## 6. Commandes PowerShell (Albé)
```powershell
cd C:\Users\maigr\Dev\mimmoza-front-v2
git log --oneline -2 marche-evopop-1
git diff --stat insee-pop-1 marche-evopop-1
git -c core.autocrlf=false worktree add ..\mimmoza-front-v2-evopop marche-evopop-1
New-Item -ItemType Junction -Path ..\mimmoza-front-v2-evopop\node_modules -Target C:\Users\maigr\Dev\mimmoza-front-v2\node_modules
cd ..\mimmoza-front-v2-evopop
node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts
npx eslint src/spaces/promoteur/etudes/marche/MarchePage.tsx src/spaces/promoteur/etudes/marche/utils/evolutionPopulation5ans.ts src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts
cd ..\mimmoza-front-v2
cmd /c rmdir ..\mimmoza-front-v2-evopop\node_modules
git worktree remove ..\mimmoza-front-v2-evopop
```
Attendu : 6/6 ; ESLint sans erreur nouvelle. Déploiement : site seul (Vercel) ; aucune fonction Edge touchée par cette
branche (celles de CORRECTIFS-AUDIT2-1 sont dans le plan n° 17).

## 7. Décisions prises seul (réversibles)
- **D-A1** : conversion en équivalent annuel composé, seuils annuels inchangés (§ 3).
- **D-A2** : seuils × 5 écartés.
- **D-A3** : `evolution_revenu_5y` non touché (colonne vide, unité non établie) — **à trancher par Albé** quand la colonne
  aura une source (même correctif possible, une ligne).
- **D-A4** : aucune modification serveur (`fetchPopulationEvolutionApi` : écart possible < 5 ans, signalé).

## 8. Récapitulatif pour Codex (autonome)
```
MARCHE-EVOPOP-1 — site mimmoza-front-v2, branche marche-evopop-1 (depuis insee-pop-1 = b33a4036). Front seulement.
Défaut : MarchePage.tsx getEconomicMomentumV2 lisait insee.evolution_population_5y (évolution TOTALE sur 5 ans, en %,
produite par market-study-promoteur-v1 : ((P_récente - P_5ans)/P_5ans)*100, repli table insee_socioeco_communes) comme un
taux annuel (seuils > 1 %/an : +2 ; > 0 : +1 ; < -0,5 %/an : -2 ; note « pop. +x%/an »).
Correctif : nouveau src/spaces/promoteur/etudes/marche/utils/evolutionPopulation5ans.ts :
  evolutionAnnuelleDepuisTotal5ans(t) = ((1 + t/100)^(1/5) - 1) * 100 (null si non fini ou <= -100) ;
  signalEvolutionPopulation(t) -> { points 2|1|0|-2, note "pop. +1.2%/an (+6.0% sur 5 ans)" | null } | null,
  mêmes seuils annuels (équivalences : > +5,10 % / 5 ans ; < -2,48 % / 5 ans).
  MarchePage.tsx : import + bloc evoPop remplacé par signalEvolutionPopulation(evoPop). Indicateur « Évo. pop. 5 ans »
  inchangé (total brut). BOM et LF de MarchePage conservés.
Vérifié : aucune autre lecture à corriger (investisseur : valeur non affichée ni scorée ; chat : champ jamais lu).
Non touché, signalé : evolution_revenu_5y (même lecture « %/an », colonne vide) ; evolution_pop_5ans (autre chaîne).
Tests : src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts 6/6 (node --import ./scripts/crochets-tests.mjs
--test ...) ; insee 11/11 ; evolutionPopulation 5/5 ; tsc ciblé 0. Aucun test existant modifié, copilot-chat non touché.
```
