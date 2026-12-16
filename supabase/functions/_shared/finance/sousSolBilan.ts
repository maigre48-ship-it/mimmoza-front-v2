// supabase/functions/_shared/finance/sousSolBilan.ts
// =============================================================================
// CHIFFRAGE-2 (16/12/2026) — STATIONNEMENT EN SOUS-SOL COMPTÉ AU BILAN.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_CHIFFRAGE_SOUS_SOL=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume), lu par
// valeurInterrupteur (secret individuel, sinon la liste COPILOT_INTERRUPTEURS). Éteint : aucune sortie ne change.
//
// Constat (CHIFFRAGE-1 § 1.3, point 3) : le moteur de bilan sait compter un poste « Stationnements » (forfait €,
// `construction.stationnementsEur`), mais ni le chat ni la mission ne l'alimentent. Un programme avec 16 places en
// sous-sol avait donc un bilan SANS sous-sol, et la marge était surestimée d'autant (CHIFFRAGE-1 ne faisait que le DIRE).
//
// Allumé, quand le bilan programme du chat reçoit `places_sous_sol` > 0 ET n'a aucun poste de stationnement, le poste
// « Stationnements » est AJOUTÉ au bilan : places × 25 000 € HT (hypothèse [H] à valider). Il n'est PAS ajouté :
//   · si le coût des travaux vient d'une DPGF de la maquette (le sous-sol peut déjà y être chiffré : double compte) ;
//   · si aucune place n'est déclarée (0, absent ou illisible).
// Le coût par place est celui de controleCoutTravaux.ts (COUT_PLACE_SOUS_SOL, repris de constructionCostModel.ts) :
// une seule valeur dans le dépôt. Module PUR (aucun réseau, aucune base, aucune horloge).
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { COUT_PLACE_SOUS_SOL } from './controleCoutTravaux.ts';

export const INTERRUPTEUR_CHIFFRAGE_SOUS_SOL = 'COPILOT_CHIFFRAGE_SOUS_SOL';
/** SEULE la valeur exacte « actif » allume. */
export const chiffrageSousSolActif = (lire: (k: string) => string | undefined): boolean =>
  valeurInterrupteur(lire, INTERRUPTEUR_CHIFFRAGE_SOUS_SOL) === 'actif';

export const MENTION_SOUS_SOL = 'Coût par place : hypothèse interne Mimmoza (pas une donnée de marché publiée) — à valider par un économiste de la construction ou par devis.';

export interface SousSolCompte {
  readonly places: number;
  readonly cout_place_eur: number;
  /** Montant ajouté au bilan (poste « Stationnements »), € HT. */
  readonly montant_eur: number;
  readonly fourchette_eur: { readonly bas: number; readonly haut: number };
  /** Source écrite dans les hypothèses du bilan (marque [H]). */
  readonly source: string;
  readonly mention: string;
  /** Phrase prête à dire. */
  readonly phrase: string;
}

const milliers = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Nombre de places lu SANS confiance : entier de 1 à 10 000, sinon null. */
export function placesSousSol(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 10_000 ? v : null;
}

/**
 * Poste à ajouter au bilan, ou null (aucune place, ou coût venu d'une DPGF). Pure.
 * `avecDpgf` : le coût des travaux vient des lots d'une DPGF (le sous-sol y est peut-être déjà).
 */
export function sousSolACompter(placesBrutes: unknown, avecDpgf: boolean): SousSolCompte | null {
  const places = placesSousSol(placesBrutes);
  if (places === null || avecDpgf) return null;
  const c = COUT_PLACE_SOUS_SOL;
  const montant = places * c.central;
  return {
    places, cout_place_eur: c.central, montant_eur: montant,
    fourchette_eur: { bas: places * c.bas, haut: places * c.haut },
    source: `[H] ${places} place(s) en sous-sol × ${milliers(c.central)} € HT par place — hypothèse Mimmoza à valider (fourchette ${milliers(c.bas)} à ${milliers(c.haut)} € par place)`,
    mention: MENTION_SOUS_SOL,
    phrase: `Stationnement en sous-sol COMPTÉ dans le bilan : ${places} place(s) × ${milliers(c.central)} € HT = ${milliers(montant)} € HT (poste « Stationnements », hypothèse à valider ; fourchette ${milliers(places * c.bas)} € – ${milliers(places * c.haut)} € selon que le sous-sol est semi-enterré ou complexe).`,
  };
}
