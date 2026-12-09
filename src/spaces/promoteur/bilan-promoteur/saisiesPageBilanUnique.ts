// src/spaces/promoteur/bilan-promoteur/saisiesPageBilanUnique.ts
// =============================================================================
// BILAN-BASCULE-2 — saisies de la page « Bilan promoteur » quand l'interrupteur
// VITE_BILAN_MOTEUR_UNIQUE vaut « parallele » ou « unique » (décisions d'Albé du 09/12) :
//   · q. 3 — le prix de vente est saisi et lu TTC, comme dans le chat ; le HT est calculé
//     par le code avec la TVA du moteur unique et affiché à côté ;
//   · q. 4 — vrai champ « Fonds propres (€) », transmis au moteur unique ; sans saisie,
//     l'ancienne hypothèse de 30 % du coût total reste, marquée [H] et signalée.
// Mode « eteint » (interrupteur non posé) : chaque fonction rend EXACTEMENT l'ancien
// comportement (même objet, même formule), la page ne change pas.
// Fonctions pures : aucun montant inventé, aucun appel réseau.
// =============================================================================
import type { ModeBilanMoteurUnique } from './interrupteurBilanUnique.ts';
import { PART_FONDS_PROPRES_TRI, TVA_VENTE_PCT_MOTEUR, fondsPropresValides, prixHtDepuisTtc } from './bilanMoteurUnique.ts';
import { basePrixEtude, tvaLotEtude } from './basePrixEtude.ts';

/** true quand la page applique les décisions q. 3 et q. 4 (modes « parallele » et « unique »). */
export const saisiesTtcActives = (mode: ModeBilanMoteurUnique): boolean => mode !== 'eteint';

/** Clé de stockage (par étude) du champ « Fonds propres (€) ». */
export const cleFondsPropres = (studyId: string): string => `mimmoza.bilan.fonds_propres_eur.${studyId}`;

/** Lecture tolérante de la valeur stockée : null si vide, illisible ou ≤ 0. */
export function lireFondsPropresStockes(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === '') return null;
  return fondsPropresValides(Number(raw));
}

/**
 * Hypothèses passées aux calculs de la page (ancien `computeProForma` compris) : en mode « eteint »,
 * l'objet saisi tel quel ; sinon le prix saisi TTC est converti en HT (TVA du moteur unique), pour que
 * l'ancien calcul (affiché en « parallele ») et le moteur unique partent du même chiffre d'affaires HT.
 */
export function hypothesesPrixHt<A extends { salePriceEurM2Hab: number }>(ass: A, mode: ModeBilanMoteurUnique): A {
  if (!saisiesTtcActives(mode)) return ass;
  // BILAN-BASCULE-3 : base enregistrée avec l'étude. HT (étude ancienne ou base confirmée HT) → prix tel quel ;
  // TTC (ou base absente, convention BILAN-BASCULE-2) → HT calculé avec le taux de TVA du lot « Logements ».
  if (basePrixEtude(ass) === 'HT') return ass;
  return { ...ass, salePriceEurM2Hab: prixHtDepuisTtc(ass.salePriceEurM2Hab, tvaLotEtude(ass)) };
}

export interface FondsPropresTri {
  readonly montant: number;
  readonly source: 'saisi' | 'hypothese30';
  /** Texte de la carte « TRI Promoteur ». */
  readonly libelle: string;
}

const eur0 = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;

/**
 * Fonds propres du TRI de la page. « eteint » : 0,3 × coût total, libellé d'origine. Sinon : montant saisi,
 * ou à défaut 0,3 × coût total marqué [H] et signalé.
 */
export function fondsPropresPourTri(mode: ModeBilanMoteurUnique, saisis: number | null, coutTotal: number): FondsPropresTri {
  const fp = saisiesTtcActives(mode) ? fondsPropresValides(saisis) : null;
  if (fp !== null) return { montant: fp, source: 'saisi', libelle: `Fonds propres saisis ${eur0(fp)}` };
  const montant = PART_FONDS_PROPRES_TRI * coutTotal;
  return {
    montant, source: 'hypothese30',
    libelle: saisiesTtcActives(mode)
      ? `Fonds propres ${eur0(montant)} [H] : hypothèse 30 % du coût, aucun montant saisi`
      : `Fonds propres estimés ${eur0(montant)} (30 % du coût)`,
  };
}

/** Indication sous le champ prix : « soit 4 583 €/m² HT (TVA 20 %, calculée) ». */
export function indicationPrixHt(prixTtc: number, tvaPct: number = TVA_VENTE_PCT_MOTEUR): string {
  const ht = prixHtDepuisTtc(prixTtc, tvaPct);
  return `soit ${Math.round(ht).toLocaleString('fr-FR')} €/m² HT (TVA ${tvaPct.toLocaleString('fr-FR')} %, calculée)`;
}

/** Indication de la ligne « CA logements » quand le prix est saisi TTC. */
export function indicationCaLogements(surfaceTexte: string, prixTtc: number): string {
  const ht = prixHtDepuisTtc(prixTtc);
  return `${surfaceTexte} × ${Math.round(ht).toLocaleString('fr-FR')} €/m² HT (${Math.round(prixTtc).toLocaleString('fr-FR')} €/m² TTC saisis, TVA ${TVA_VENTE_PCT_MOTEUR} %)`;
}
