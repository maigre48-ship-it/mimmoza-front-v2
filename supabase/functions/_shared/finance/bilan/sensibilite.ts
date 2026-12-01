// supabase/functions/_shared/finance/bilan/sensibilite.ts
// =============================================================================
// Sensibilité du bilan unique (cahier § 16) : prix du foncier, coûts de
// construction, prix de vente, durée de construction, taux d'intérêt, vitesse
// de commercialisation. Chaque cellule = un calcul complet du moteur (trésorerie
// et frais financiers compris), donc déterministe et cohérent avec le bilan.
// Durée : nombre de mois de travaux arrondi au mois. Vitesse : rythme de vente
// multiplié (durée de commercialisation divisée).
// =============================================================================
import { PAS_SENSIBILITE_DEFAUT } from './defauts.ts';
import { arrondi2, calculerBilanUnique } from './moteur.ts';
import type { Ajustements, EntreesBilan } from './types.ts';

export const VARIABLES_SENSIBILITE = ['foncier', 'couts', 'prix', 'duree', 'taux', 'vitesse'] as const;
export type VariableSensibilite = (typeof VARIABLES_SENSIBILITE)[number];
export const LIBELLES_SENSIBILITE: Readonly<Record<VariableSensibilite, string>> = {
  foncier: 'Prix du foncier', couts: 'Coûts de construction', prix: 'Prix de vente',
  duree: 'Durée de construction', taux: 'Taux d\'intérêt', vitesse: 'Vitesse de commercialisation',
};

export interface CelluleSensibilite {
  readonly variable: VariableSensibilite;
  readonly variationPct: number;
  readonly margeNette: number;
  readonly margeSurCaPct: number;
  readonly ecartMarge: number;
  readonly triProjetPct: number | null;
  readonly besoinMaxTresorerie: number;
}

export function sensibilite(e: EntreesBilan, pas: readonly number[] = PAS_SENSIBILITE_DEFAUT, variables: readonly VariableSensibilite[] = VARIABLES_SENSIBILITE) {
  const base = calculerBilanUnique(e);
  const cellules: CelluleSensibilite[] = [];
  for (const v of variables) {
    for (const d of pas) {
      const aj: Ajustements = { [v]: 1 + d };
      const r = calculerBilanUnique(e, aj);
      cellules.push({
        variable: v, variationPct: arrondi2(d * 100),
        margeNette: r.indicateurs.margeNette.valeur, margeSurCaPct: r.indicateurs.margeSurCaPct.valeur,
        ecartMarge: arrondi2(r.indicateurs.margeNette.valeur - base.indicateurs.margeNette.valeur),
        triProjetPct: r.tri.projet.valeurPct, besoinMaxTresorerie: r.indicateurs.besoinMaxTresorerie.valeur,
      });
    }
  }
  return { base: { margeNette: base.indicateurs.margeNette.valeur, margeSurCaPct: base.indicateurs.margeSurCaPct.valeur, triProjetPct: base.tri.projet.valeurPct }, cellules };
}
