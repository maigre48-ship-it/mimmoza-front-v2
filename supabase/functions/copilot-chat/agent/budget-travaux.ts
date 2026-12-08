// supabase/functions/copilot-chat/agent/budget-travaux.ts
// =============================================================================
// INTÉGRATION 14 (décision d'Albé du 07/12/2026, vérification contre D-MB2) — libellé du budget travaux transmis au
// modèle dans le contexte prédictif (`predictive_snapshot.travaux_budget`).
// Le montant transmis est toujours HORS TAXES : total du simulateur de travaux (« HT ») ou travaux saisis HT dans la
// Rentabilité. D-MB2 (MARCHAND-BILAN-1) : le bilan le compte TTC (+20 % [H]) si la revente est EXONÉRÉE de TVA (TVA sur
// travaux non récupérable), HT si la revente est soumise à TVA (sur marge ou sur le prix total). Le libellé dit donc,
// cas par cas, ce que contient le montant ET ce que le bilan retient ; jamais « HT » sur un montant qui contient de la TVA.
// Module PUR (testé par integration14-budget-travaux.test.ts).
// =============================================================================
import { REGLES_MARCHAND } from '../../_shared/finance/marchand/regles.ts';

export type RegimeTvaReventeSnapshot = 'exoneree' | 'marge' | 'prix_total';

const eur = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;

/** Lignes du bloc « Budget travaux » du contexte (sans le titre). Régime inconnu : le dire, sans choisir à sa place. */
export function lignesBudgetTravaux(montantHT: number, regime: unknown): string[] {
  const t = REGLES_MARCHAND.tvaTravauxPct.valeur;
  if (regime === 'exoneree') {
    return [
      `- Budget travaux saisi HT : ${eur(montantHT)}`,
      `- Budget travaux retenu au bilan (travaux TTC, revente exonérée) : ${eur(montantHT * (1 + t / 100))} — TVA sur travaux ${t} % [H] non récupérable (D-MB2)`,
    ];
  }
  if (regime === 'marge' || regime === 'prix_total') {
    return [
      `- Budget travaux HT : ${eur(montantHT)} — retenu HT au bilan (revente soumise à TVA ${regime === 'marge' ? 'sur la marge' : 'sur le prix total'}, TVA sur travaux récupérable)`,
    ];
  }
  return [
    `- Budget travaux saisi HT : ${eur(montantHT)} — régime de TVA de la revente non renseigné : compté TTC (+${t} % [H]) si la revente est exonérée, HT si elle est soumise à TVA`,
  ];
}
