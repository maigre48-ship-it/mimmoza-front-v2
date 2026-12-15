// supabase/functions/_shared/finance/hypothesesCout.ts
// =============================================================================
// CHIFFRAGE-1 (12/12/2026) — hypothèses de COÛT DES TRAVAUX du bilan programme du chat, dites en clair.
// -----------------------------------------------------------------------------
// INTERRUPTEUR : COPILOT_BILAN_HYPOTHESES_COUT=actif (ÉTEINT par défaut ; seule la valeur exacte « actif » allume).
// Éteint : la sortie de calculer_bilan_financier est celle d'avant, à l'octet près.
// SOURCES-BILAN-1 : les textes de ce bloc (source, coefficient régional, aléas, phrases) sont écrits pour le client —
// aucun nom de fichier ni de constante du code ; la marque d'hypothèse vient de MARQUE_H (_shared/texte/client.ts).
//
// Aucun montant du bilan n'est modifié : ce module LIT le bilan calculé par le moteur unique et dit, pour le poste
// travaux : d'où vient le coût (défaut du moteur, barème, saisie, DPGF de la maquette), ce qu'il vaut au m² de SDP,
// ce qu'il en est du coefficient régional (jamais appliqué deux fois), les aléas retenus, et — quand la DPGF remplace
// un ratio — l'écart avec ce ratio, à périmètre dit (VRD et aménagements extérieurs). Mention fixe : estimation, à
// valider par un économiste de la construction. Module PUR.
// =============================================================================

import { valeurInterrupteur } from '../config/interrupteurs.ts';
import { DEFAUTS } from './bilan/defauts.ts';
import type { BilanArrondi, EntreesProgramme, HypotheseProgramme } from './bilan/programme.ts';
// SOURCES-BILAN-1 : textes de ce bloc lisibles par un client (ni fichier ni constante du code), marque [H] centralisée.
import { LEGENDE_H, MARQUE_H, nombreFr, sourceBilanClient } from '../texte/client.ts';

export const INTERRUPTEUR_BILAN_HYPOTHESES_COUT = 'COPILOT_BILAN_HYPOTHESES_COUT';
/** SEULE la valeur exacte « actif » allume. */
export const bilanHypothesesCoutActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, INTERRUPTEUR_BILAN_HYPOTHESES_COUT) === 'actif';

/** Mention portée par tout coût de travaux estimé (chat, mission, bilan). */
export const MENTION_ECONOMISTE = 'Estimation — à valider par un économiste de la construction.';

/** Ce que la page transmet de la DPGF en plus des lots (facultatif ; absent : dit « non transmis »). */
export interface ContexteDpgf {
  readonly coefficientRegional?: number | null;
  readonly departement?: string | null;
  readonly dateValeur?: string | null;
}

export type ModeCout = 'dpgf' | 'montant' | 'ratio_donne' | 'ratio_defaut';

export interface HypothesesCout {
  readonly mode: ModeCout;
  /** Base travaux HT du bilan (hors VRD et extérieurs en pourcentage, hors aléas), somme des postes affichés. */
  readonly base_travaux_eur: number;
  readonly cout_eur_m2_sdp: number;
  readonly source: string;
  readonly coefficient_regional: string;
  readonly aleas: { readonly pct: number | null; readonly source: string };
  /** DPGF à la place d'un ratio ou d'un montant : écart avec ce que le bilan aurait compté sans elle. */
  readonly ecart_avec_ratio?: {
    readonly reference: string; readonly reference_eur: number; readonly dpgf_eur: number; readonly ecart_eur: number; readonly ecart_pct: number;
    /** Lots 01 (VRD) et 18 (aménagements extérieurs) de la DPGF, que la référence ne compte pas dans sa base. */
    readonly vrd_exterieurs_dpgf_eur: number;
  };
  readonly mention: string;
  /** SOURCES-BILAN-1 : légende de la marque d'hypothèse, présente seulement si un texte du bloc la porte. */
  readonly legende_hypothese?: string;
  /** Phrases prêtes à dire, dans l'ordre. */
  readonly phrases: readonly string[];
}

const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fr0 = (v: number): string => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const eur = (v: number): string => `${v < 0 ? '−' : ''}${fr0(Math.abs(v))} €`;
const signe = (v: number): string => `${v > 0 ? '+' : ''}${eur(v)}`;
const frDec = (v: number): string => String(v).replace('.', ',');
const pct1 = (v: number): string => `${v > 0 ? '+' : v < 0 ? '−' : ''}${(Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace('.', ',')} %`;

export interface EntreeHypothesesCout {
  /** Programme calculé (après complément DPGF éventuel). */
  readonly programme: EntreesProgramme;
  /** Programme AVANT complément DPGF (ce que le bilan aurait compté sans elle) ; même objet s'il n'y a pas de DPGF. */
  readonly sansDpgf: EntreesProgramme;
  readonly bilan: BilanArrondi;
  readonly hypotheses: readonly HypotheseProgramme[];
  readonly defautsMoteur: readonly { readonly libelle: string; readonly valeur: number | string | null; readonly unite: string; readonly source: string }[];
  readonly dpgf?: ContexteDpgf | null;
}

/** Hypothèses de coût des travaux d'un bilan programme calculé. Pure ; ne recalcule aucun montant du bilan. */
export function hypothesesCout(e: EntreeHypothesesCout): HypothesesCout {
  const p = e.programme, p0 = e.sansDpgf;
  const sdp = p.sdpM2;
  const base = e.bilan.postes.filter((x) => x.cle === 'travaux.base' || x.cle.startsWith('travaux.lot.')).reduce((t, x) => t + x.montant_eur, 0);
  const lots = (p.travauxParLot?.lots ?? []).filter((l) => fini(l.montantHT) && l.montantHT > 0);
  const mode: ModeCout = lots.length ? 'dpgf' : fini(p.travauxEur) && p.travauxEur > 0 ? 'montant' : fini(p.coutTravauxEurM2Sdp) && p.coutTravauxEurM2Sdp > 0 ? 'ratio_donne' : 'ratio_defaut';
  const defaut = DEFAUTS.coutTravauxEurM2Sdp.valeur;
  const h = (cle: string) => e.hypotheses.find((x) => x.cle === cle);
  const sourceRatio = h('coutTravauxEurM2Sdp');
  const sourceDonnee = sourceRatio && sourceRatio.provenance !== 'utilisateur' && sourceRatio.provenance !== 'defaut' ? sourceRatio.source : null;

  const source = mode === 'dpgf' ? (p.travauxParLot?.source || 'DPGF de la maquette')
    : mode === 'montant' ? 'montant de travaux donné par l’utilisateur, pris tel quel'
    : mode === 'ratio_donne' ? (sourceDonnee ? `${frDec(p.coutTravauxEurM2Sdp!)} €/m² SDP — ${sourceDonnee}` : `${nombreFr(p.coutTravauxEurM2Sdp!)} €/m² SDP donné par l’utilisateur, pris tel quel`)
    : `${MARQUE_H} ${fr0(defaut)} €/m² SDP, défaut du moteur de bilan Mimmoza : moyenne nationale, gamme standard — à remplacer par le barème de la commune, un chiffrage ou votre coût`;

  const d = e.dpgf ?? null;
  const coefficient_regional = mode === 'dpgf'
    ? (d && fini(d.coefficientRegional)
      ? `Coefficient régional : ×${frDec(d.coefficientRegional)}${d.departement ? ` (département ${d.departement})` : ' (département non renseigné)'}${d.dateValeur ? `, prix en valeur ${d.dateValeur}` : ''}, déjà appliqué dans la DPGF ; le bilan ne l’applique pas une seconde fois.`
      : 'Coefficient régional : celui de la DPGF (non transmis par la page) ; le bilan ne l’applique pas une seconde fois.')
    : mode === 'montant' ? 'Coefficient régional : sans objet (montant de travaux donné, pris tel quel).'
    : mode === 'ratio_donne'
      ? (sourceDonnee
        ? 'Coefficient régional : ×1 dans le bilan. Le coût au m² vient d’une source citée : si c’est le barème Mimmoza, le coefficient de zone et l’indexation y sont déjà compris ; le bilan ne les applique pas une seconde fois.'
        : 'Coefficient régional : ×1 dans le bilan (coût au m² donné par l’utilisateur, pris tel quel).')
      : `Coefficient régional : aucun (×1). Le ratio par défaut de ${fr0(defaut)} €/m² SDP n’est pas ajusté à la commune.`;

  const hAleas = h('taux.aleasPct');
  const dAleas = e.defautsMoteur.find((x) => /al[ée]as/i.test(x.libelle));
  const aleas = hAleas && typeof hAleas.valeur === 'number'
    ? { pct: hAleas.valeur, source: hAleas.provenance === 'utilisateur' ? 'donné par l’utilisateur' : sourceBilanClient(hAleas.source) }
    : dAleas && typeof dAleas.valeur === 'number' ? { pct: dAleas.valeur, source: sourceBilanClient(dAleas.source) } : { pct: null, source: 'taux d’aléas non identifié dans les hypothèses du bilan' };

  let ecart: HypothesesCout['ecart_avec_ratio'];
  if (mode === 'dpgf' && sdp > 0) {
    const montant = fini(p0.travauxEur) && p0.travauxEur > 0 ? p0.travauxEur : null;
    const ratio = fini(p0.coutTravauxEurM2Sdp) && p0.coutTravauxEurM2Sdp > 0 ? p0.coutTravauxEurM2Sdp : null;
    const refEur = montant ?? Math.round(sdp * (ratio ?? defaut) * 100) / 100;
    const reference = montant !== null ? 'montant de travaux donné' : ratio !== null ? `ratio donné de ${frDec(ratio)} €/m² SDP` : `ratio par défaut de ${fr0(defaut)} €/m² SDP ${MARQUE_H}`;
    const vrd = lots.filter((l) => l.code === '01' || l.code === '18').reduce((t, l) => t + l.montantHT, 0);
    if (refEur > 0) ecart = { reference, reference_eur: refEur, dpgf_eur: base, ecart_eur: Math.round((base - refEur) * 100) / 100, ecart_pct: Math.round(((base - refEur) / refEur) * 1000) / 10, vrd_exterieurs_dpgf_eur: vrd };
  }
  const m2 = sdp > 0 ? Math.round((base / sdp) * 100) / 100 : 0;
  const phrases = [
    `Coût des travaux retenu : ${eur(base)} HT hors aléas, soit ${fr0(m2)} €/m² de SDP. Source : ${source}.`,
    coefficient_regional,
    aleas.pct !== null ? `Aléas travaux : ${frDec(aleas.pct)} % (${aleas.source}).` : `Aléas travaux : ${aleas.source}.`,
    ...(ecart ? [
      `Écart avec le ${ecart.reference} (${eur(ecart.reference_eur)}) : ${signe(ecart.ecart_eur)} (${pct1(ecart.ecart_pct)}). Une seule source fait foi : la DPGF ; l’autre valeur n’est pas comptée.`,
      ...(ecart.vrd_exterieurs_dpgf_eur > 0 ? [`À périmètre égal : la DPGF chiffre ${eur(ecart.vrd_exterieurs_dpgf_eur)} de VRD / aménagements extérieurs (lots 01 et 18) que le ratio ne compte pas dans sa base ; hors ces lots, elle vaut ${eur(base - ecart.vrd_exterieurs_dpgf_eur)}.`] : []),
    ] : []),
    MENTION_ECONOMISTE,
  ];
  // Légende dite seulement quand la marque est écrite dans un texte de ce bloc (source, aléas, référence de l'écart).
  const marque = [source, aleas.source, ecart?.reference ?? ''].some((t) => t.includes(MARQUE_H));
  return { mode, base_travaux_eur: base, cout_eur_m2_sdp: m2, source, coefficient_regional, aleas, ...(ecart ? { ecart_avec_ratio: ecart } : {}), mention: MENTION_ECONOMISTE, ...(marque ? { legende_hypothese: LEGENDE_H } : {}), phrases };
}
