# PLANCHES-CPU-1 — mission-plans-v1 coupée à « CPU Time exceeded » (26/12/2026)

Base : `mep-61` (facf1dce = main en production). Branche : `planches-cpu-1`.

## Incident
26/12 09:29 UTC, mission à la carte Ascain (AI0001 + AI0002, 3 bâtiments, 12 logements) : 4 appels POST
`mission-plans-v1` (M08 `plans`, M09 `ifc`, M12a `chiffrage`, M12b `chiffrage + dpgf`) → HTTP 546 « CPU Time
exceeded » (limite CPU d'une fonction Edge ≈ 2 s), modules remboursés.

## Mesure (machine de test, 2 cœurs, Node 22, CPU = process.cpuUsage, médiane de 3 appels à chaud)
Proposition M07 RÉELLE de la mission, relue en LECTURE SEULE dans `copilot_tool_calls` (appel 535aceda…, 26/12
09:30) ; elle n'est pas versée au dépôt (les tests utilisent une fixture synthétique).
R = COPILOT_PLANS_REDRESSES, F = COPILOT_PLANCHES_FORMAT_ISO ; M09_IFC et M11_STRUCTURE allumés (éteints, `ifc` /
`structure` sont refusés en 400 « livrables absents » sans calcul).

| Livrable | R0 F0 avant → après | R1 F0 | R0 F1 | R1 F1 |
|---|---|---|---|---|
| plans (M08) | 2 090 → 478 ms | 2 384 → 349 | 2 379 → 360 | 2 430 → 362 |
| ifc (M09) | 2 365 → 367 | 2 411 → 374 | 2 392 → 376 | 2 611 → 412 |
| structure (M11) | 2 283 → 276 | 2 367 → 329 | 2 349 → 344 | 2 469 → 366 |
| chiffrage (M12a) | 2 329 → 387 | 2 354 → 339 | 2 356 → 337 | 2 387 → 341 |
| chiffrage + dpgf (M12b) | 2 137 → 342 | 2 405 → 345 | 2 482 → 349 | 2 427 → 353 |
| tout | 2 437 → 368 | 2 389 → 424 | 2 465 → 398 | 2 480 → 388 |

Premier appel d'un processus neuf (sans chauffe, R1 F1) : avant 1 750 à 2 000 ms, après 590 à 750 ms.

### Cause
Le suspect n° 1 (PLANCHES-FORMAT-1, choix de la feuille ISO) est INNOCENTÉ : la mise en page (planches SVG + PDF)
coûte < 30 ms ; les 4 combinaisons d'interrupteurs coûtent la même chose. Le profil montre ≈ 80 % du temps dans
`chercherPose` (src/lib/maquette3d/planPropose.ts, recherche de la pose des bâtiments sur le terrain), appelée par
TOUS les livrables : 3 dispositions × 104 angles (contour réel à 32 côtés) × 78 × 105 positions → 722 000 appels de
`distanceSignee` × 32 côtés (`Math.hypot`). Le reste : quantitatif (≈ 90 ms, dont toitures), IFC (≈ 16 ms).
Le 19/12 la même mission passait de justesse (même calcul, ≈ la limite) : la marge était nulle.

### Pourquoi « < 1 s local » suffit
Avant : ≈ 2,1 à 2,6 s ici, coupé en production à ≈ 2 s → Deno Deploy est au plus ≈ aussi rapide que cette machine.
Après : 0,3 à 0,5 s à chaud, ≤ 0,75 s à froid → marge ≥ 2,5 × sous la limite, même au premier appel d'une instance.

## Correctif (résultat identique au bit près)
1. `src/lib/maquette3d/placementParcelle.ts` — nouvelle `preparerDistanceSignee(contour)` (contour préparé une fois,
   tableaux Float64Array, `Math.hypot` évalué seulement sur les côtés dont le carré de la distance est à 1e-6 près du
   minimum, mêmes expressions ; valeur non finie → calcul d'origine). `distanceSignee` inchangée.
2. `src/lib/maquette3d/planPropose.ts`, `chercherPose` / `marge` :
   - distance préparée ;
   - rejets 1-lipschitziens dans les DEUX directions (majorant par case : valeur calculée ou voisin + 1 m) — seules des
     positions qui échoueraient au même test sont sautées ;
   - coins essayés en commençant par celui qui a fait échouer la position précédente, arrêt dès que la position est
     perdue (sous le recul ou sous la meilleure marge). Une position qui passe a tous ses coins évalués.
   Les positions retenues sont donc évaluées toutes, dans le même ordre, avec les mêmes valeurs : même pose.

AVANT (planPropose.ts, boucle des coins)
```ts
          let coins = Infinity;
          for (const r of tournes) {
            for (const c of r) coins = Math.min(coins, distanceSignee([c[0] + tx, c[1] + ty], contour));
            if (coins < recul - 1e-6) break;
          }
```
APRÈS
```ts
          const borne = Math.min((haut[j] ?? Infinity) + 1, j > 0 ? courant[j - 1] + 1 : Infinity);
          courant[j] = borne;
          if (ty < sauterJusqua) continue;
          if (borne < recul - 1e-6 - 1e-7 || (meilleur && borne <= meilleur.marge + 1e-6 - 1e-7)) continue;
          let coins = Infinity;
          for (let q = 0; q < nCoins; q++) {
            const i = (q + premier) % nCoins;
            const d = ds(coinsX[i] + tx, coinsY[i] + ty);
            coins = Math.min(coins, d);
            if (d < recul - 1e-6 || (meilleur && d <= meilleur.marge + 1e-6)) { premier = i; break; }
          }
          courant[j] = Math.min(borne, coins);
```
(+ `const ds = preparerDistanceSignee(contour)`, `marge(…, contour, ds)`, `haut = courant` en fin de colonne.)

Non fait, et pourquoi : « ne produire que les livrables demandés / mémoriser le dossier » — les planches et le PDF
coûtent < 30 ms, la réponse de chaque appel porte `planches` (formats) : gain négligeable pour un risque de changer
la réponse. Le cache en mémoire entre appels ne servirait que si la même instance reçoit les 4 appels (non garanti).

## Vérification « aucun changement »
- Mesure Ascain réelle : réponse (sans `duree_ms`) et chaque fichier déposé, sha256 identiques à mep-61 pour
  6 jeux de livrables × 4 combinaisons d'interrupteurs.
- `proposerPlan` comparé à mep-61 (JSON complet) sur 128 terrains (Ascain réel et 3 variantes, 124 polygones
  aléatoires de 4 à 13 côtés, programmes de 2 à 31 logements, reculs 2 à 5 m) : 0 différence ; CPU total 90 s → 11 s.
- Tests ajoutés :
  - `src/lib/maquette3d/planchesCpu1.test.ts` (npm test) : `preparerDistanceSignee` = `distanceSignee` (Object.is) sur
    20 000 points ; empreinte de `proposerPlan` sur la bande courbe = celle de mep-61 ;
  - `supabase/functions/mission-plans-v1/planches-cpu-1.test.ts` : empreintes réponse + fichiers = mep-61 pour
    plans / ifc / structure / chiffrage+dpgf × 4 combinaisons ; non-régression de performance : appel « plans » R1 F1
    < 1 500 ms CPU (≈ 3 × la mesure à chaud ; mep-61 : 3 482 ms → le test échoue bien sur l'ancien code) ;
  - fixture synthétique `src/lib/maquette3d-bim/__fixtures__/bandeCourbe.ts` (bande courbe à 28 sommets, 2 parcelles :
    2,5 à 2,9 s avant, 0,4 à 0,85 s après).
- Aucun test existant modifié.

## Contrôles
npm test 2796 / 2780 / 0 (base 2794 / 2778 / 0, + 2) ; tests mission-plans-v1 33/33 ; tests de fonctions touchant la
chaîne (plans-moteur-2, plans-multi-1, tout-en-ligne-1, mission-m10-m19, PMR) 37/37 ; tsc -b 0 ; vite build OK.

## Déploiement
- `mission-plans-v1` (verify_jwt = false, inchangé) : copie 40 fichiers, 319 998 octets (mep-61 : 318 688).
- Site (Vercel) : même code, maquette proposée identique et plus rapide à l'ouverture de /maquette-3d.
- copilot-chat : NON touché (il n'importe pas planPropose.ts).
- Aucun interrupteur (aucun changement visible : résultat identique).
