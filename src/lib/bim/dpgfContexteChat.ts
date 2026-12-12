// src/lib/bim/dpgfContexteChat.ts — BRANCHEMENTS-CHAT-2 (08/12/2026, décision d'Albé D3)
// ─────────────────────────────────────────────────────────────────────────────
// DPGF de la maquette → CONTEXTE DE PAGE envoyé au chat (`travauxDpgf`). Module PUR, testé.
// Forme attendue par copilot-chat (`agent/chaine-rendus.ts › travauxDpgfDuContexte`, lecture sans confiance) :
//   { lots, totalLotsHT, source, aleasTaux, lignesARenseigner, complet }
// `totalLotsHT` = somme des lots : le serveur refuse une liste dont la somme diffère (contexte réduit / tronqué), pour ne
// jamais sous-estimer les travaux en silence. Le chiffre vient du code (DPGF → moteur unique) ; l'IA ne fait que citer.
// Le serveur ne s'en sert que si COPILOT_CHAINE_RENDUS=actif (éteint : contexte ignoré, bilan d'avant).
// ─────────────────────────────────────────────────────────────────────────────
import type { LotTravaux } from '../../../supabase/functions/_shared/finance/bilan/types.ts';
import type { Dpgf } from './dpgf.ts';
import { lotsTravauxDepuisDpgf, sourceDpgf } from './dpgfVersBilan.ts';

export interface TravauxDpgfChat {
  readonly lots: readonly LotTravaux[];
  /** Somme des `montantHT` des lots (contrôle d'intégrité côté serveur). */
  readonly totalLotsHT: number;
  readonly source: string;
  /** Taux d'aléas de la DPGF en FRACTION (0,05 = 5 %). */
  readonly aleasTaux: number;
  readonly lignesARenseigner: number;
  readonly complet: boolean;
  /** CHIFFRAGE-1 : coefficient régional, département et date de valeur de la DPGF (dits par le bilan du chat, jamais réappliqués). */
  readonly coefficientRegional: number;
  readonly departement: string | null;
  readonly dateValeur: string;
}

/** null : pas de DPGF, ou aucun lot chiffré (le bilan du chat garde alors son coût des travaux). */
export function travauxDpgfPourChat(d: Dpgf | null | undefined): TravauxDpgfChat | null {
  if (!d) return null;
  const lots = lotsTravauxDepuisDpgf(d);
  if (lots.length === 0) return null;
  return {
    lots, totalLotsHT: lots.reduce((s, l) => s + l.montantHT, 0), source: sourceDpgf(d),
    aleasTaux: d.aleas.taux, lignesARenseigner: d.lignesARenseigner, complet: d.complet,
    coefficientRegional: d.coefficientRegional, departement: d.departement, dateValeur: d.dateValeur,
  };
}
