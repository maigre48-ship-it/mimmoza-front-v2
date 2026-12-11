// supabase/functions/_shared/billing/tarifsFonctionnalites.ts
// Tarifs en jetons des fonctionnalités facturées côté SERVEUR (featureBilling.ts), lus dans le catalogue UNIQUE
// (_shared/billing/catalogue.ts, MC-0, grille validée par Albé). Module PUR : aucun import réseau, testable sous Node.
// CORRECTIFS-PROD (02/12/2026) : plus aucun montant recopié ; la façade est débitée selon la qualité choisie, au prix
// affiché (facade_low / facade_medium / facade_high) ; les tarifs « rehab_* » (fonctions retirées, réponse 410, aucun
// appelant) sont supprimés.
import { ACTES_JETONS } from './catalogue.ts';

/** Tarifs nommés, en jetons (1 jeton = 0,10 € HT). Mêmes valeurs que l'affichage (src/lib/billing/actionCosts.ts). */
// TARIFS-ADMIN (11/12/2026) : lectures VIVANTES du catalogue (accesseurs) — un prix publié depuis l'administration
// s'applique sans redéploiement, dès que la grille active a été chargée (grilleServeur.ts).
export const TARIFS = {
  /** Façade IA, gpt-image qualité « low ». */
  get facade_low(): number { return ACTES_JETONS.facade_low; },
  /** Façade IA, qualité « medium ». */
  get facade_medium(): number { return ACTES_JETONS.facade_medium; },
  /** Façade IA, qualité « high » (gpt-image-1.5, 1536x1024 ≈ 0,25 € l'image). */
  get facade_high(): number { return ACTES_JETONS.facade_high; },
  /** gpt-image-1, qualité medium, edits ≈ 0,08 € l'image. */
  get rendu_ia(): number { return ACTES_JETONS.rendu_ia; },
  /** Anthropic sonnet, jusqu'à 8 600 tokens de sortie ≈ 0,25 €. */
  get export_rapport_ia(): number { return ACTES_JETONS.export_rapport_ia; },
  /** Ingestion Stream Estate ≈ 0,50 € le run. */
  get refresh_veille(): number { return ACTES_JETONS.refresh_veille; },
};

export type QualiteFacade = 'low' | 'medium' | 'high';

/**
 * Prix en jetons d'une façade IA selon la qualité demandée (corps de requête : elle fixe aussi le coût réel chez
 * OpenAI). Toute autre valeur (« auto », absente, inconnue) retombe sur le tarif le PLUS ÉLEVÉ : le client ne doit
 * jamais pouvoir baisser son prix en envoyant n'importe quoi.
 */
export function tarifFacade(qualite: unknown): number {
  switch (qualite) {
    case 'low': return TARIFS.facade_low;
    case 'medium': return TARIFS.facade_medium;
    case 'high': return TARIFS.facade_high;
    default: return Math.max(TARIFS.facade_low, TARIFS.facade_medium, TARIFS.facade_high);
  }
}
