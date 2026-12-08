// src/spaces/investisseur/services/macroRatesAffichage.ts
// =============================================================================
// SÉCURITÉ-NETTOYAGE-1 (07/12/2026) — affichage du taux sans risque (BCE).
//
// Quand la table macro_rates est vide (rafraîchissement BCE en échec), le service renvoie un taux de
// repli (source « fallback ») qui sert encore d'hypothèse aux calculs. Avant : la page l'affichait comme
// un taux BCE daté du jour. Maintenant : « non disponible », et l'hypothèse de calcul est nommée.
// Module pur (aucun import de Supabase) : testable sous node --test.
// =============================================================================
import type { MacroRate } from "../types/strategy.types";

/** Valeur de `MacroRate.source` quand aucun taux BCE n'a pu être lu. */
export const SOURCE_TAUX_REPLI = "fallback";

export interface AffichageTauxSansRisque {
  disponible: boolean;
  /** Ligne principale : le taux mesuré, ou « non disponible ». */
  principal: string;
  /** Ligne secondaire : date du taux mesuré, ou hypothèse retenue pour les calculs. */
  detail: string | null;
}

export function affichageTauxSansRisque(
  taux: MacroRate,
  formatPct: (v: number) => string,
): AffichageTauxSansRisque {
  const chiffre = typeof taux.valuePct === "number" && Number.isFinite(taux.valuePct);
  if (taux.source === SOURCE_TAUX_REPLI || !chiffre) {
    return {
      disponible: false,
      principal: "non disponible",
      detail: chiffre ? `hypothèse de calcul : ${formatPct(taux.valuePct)}` : null,
    };
  }
  return { disponible: true, principal: formatPct(taux.valuePct), detail: taux.rateDate || null };
}
