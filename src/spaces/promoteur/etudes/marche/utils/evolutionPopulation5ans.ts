// src/spaces/promoteur/etudes/marche/utils/evolutionPopulation5ans.ts — MARCHE-EVOPOP-1
// =============================================================================
// `insee.evolution_population_5y` (renvoyé par market-study-promoteur-v1) est une évolution TOTALE de la population
// sur 5 ans, en % : ((pop_récente − pop_5_ans_avant) / pop_5_ans_avant) × 100 (fetchPopulationEvolutionApi), ou la
// colonne insee_socioeco_communes.evolution_population_5y alimentée par INSEE-POP-1 (même unité).
// La « dynamique économique » de l'étude de marché (getEconomicMomentumV2, MarchePage.tsx) raisonne en %/an, avec des
// seuils annuels (> 1 %/an : dynamique ; > 0 : en hausse ; < −0,5 %/an : en baisse). Elle lisait la valeur sur 5 ans
// comme un taux annuel. On convertit donc le total en équivalent annuel composé, (1 + t/100)^(1/5) − 1, et on garde
// les seuils tels quels. Équivalences : > 1 %/an ⇔ > +5,10 % sur 5 ans ; < −0,5 %/an ⇔ < −2,48 % sur 5 ans.
// =============================================================================

export const ANNEES_EVOLUTION_POPULATION = 5;

/** Équivalent annuel composé (en %/an) d'une évolution totale sur 5 ans (en %). null si non calculable. */
export function evolutionAnnuelleDepuisTotal5ans(total5ans: number | null | undefined): number | null {
  if (typeof total5ans !== "number" || !Number.isFinite(total5ans) || total5ans <= -100) return null;
  return (Math.pow(1 + total5ans / 100, 1 / ANNEES_EVOLUTION_POPULATION) - 1) * 100;
}

export interface SignalEvolutionPopulation {
  /** Points ajoutés au score de dynamique : +2, +1, 0 ou −2 (mêmes paliers qu'avant, en %/an). */
  points: number;
  /** Note affichée dans l'explication, ou null (évolution modérée). */
  note: string | null;
}

/** Contribution de l'évolution de la population (total sur 5 ans, en %) au score de dynamique. null si non calculable. */
export function signalEvolutionPopulation(total5ans: number | null | undefined): SignalEvolutionPopulation | null {
  const annuelle = evolutionAnnuelleDepuisTotal5ans(total5ans);
  if (annuelle === null || typeof total5ans !== "number") return null;
  const total = `${total5ans > 0 ? "+" : ""}${total5ans.toFixed(1)}% sur 5 ans`;
  if (annuelle > 1)    return { points: 2,  note: `pop. +${annuelle.toFixed(1)}%/an (${total})` };
  if (annuelle > 0)    return { points: 1,  note: null };
  if (annuelle < -0.5) return { points: -2, note: `pop. ${annuelle.toFixed(1)}%/an (${total})` };
  return { points: 0, note: null };
}
