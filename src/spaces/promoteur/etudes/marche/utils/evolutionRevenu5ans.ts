// src/spaces/promoteur/etudes/marche/utils/evolutionRevenu5ans.ts — MENAGE-1
// =============================================================================
// `insee.evolution_revenu_5y` vient de la colonne insee_socioeco_communes.evolution_revenu_5y (numeric(6,2)), lue telle
// quelle par market-study-promoteur-v1. Elle est la jumelle de evolution_population_5y (même table, même suffixe
// « _5y », même type) : une évolution TOTALE sur 5 ans, en %. La colonne est vide en production (09/12/2026) ; la
// source qui la remplira devra garder cette unité (voir docs/mon-petit-promoteur/MENAGE-1-journal.md).
// La « dynamique économique » (getEconomicMomentumV2, MarchePage.tsx) raisonne en %/an (> 2 %/an : +2 ; > 0 : +1 ;
// < 0 : −1, note « revenus +x%/an »). Comme pour la population (MARCHE-EVOPOP-1), on convertit d'abord le total en
// équivalent annuel composé, avec la même fonction partagée, et on garde les seuils tels quels.
// Équivalences : > 2 %/an ⇔ > +10,41 % sur 5 ans ; > 0 ⇔ > 0 ; < 0 ⇔ < 0.
// =============================================================================

import { evolutionAnnuelleDepuisTotal5ans } from "./evolutionPopulation5ans";

export interface SignalEvolutionRevenu {
  /** Points ajoutés au score de dynamique : +2, +1, 0 ou −1 (mêmes paliers qu'avant, en %/an). */
  points: number;
  /** Note affichée dans l'explication, ou null (évolution modérée). */
  note: string | null;
}

/** Contribution de l'évolution du revenu (total sur 5 ans, en %) au score de dynamique. null si non calculable. */
export function signalEvolutionRevenu(total5ans: number | null | undefined): SignalEvolutionRevenu | null {
  const annuelle = evolutionAnnuelleDepuisTotal5ans(total5ans);
  if (annuelle === null || typeof total5ans !== "number") return null;
  const total = `${total5ans > 0 ? "+" : ""}${total5ans.toFixed(1)}% sur 5 ans`;
  if (annuelle > 2) return { points: 2,  note: `revenus +${annuelle.toFixed(1)}%/an (${total})` };
  if (annuelle > 0) return { points: 1,  note: null };
  if (annuelle < 0) return { points: -1, note: "revenus en baisse" };
  return { points: 0, note: null };
}
