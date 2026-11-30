// src/lib/bim/chiffrageVersBilan.ts — BIM-04 (29/11/2026)
// ─────────────────────────────────────────────────────────────────────────────
// CHIFFRAGE DU MODÈLE → POSTES « COÛT DES TRAVAUX » DU BILAN (module PUR, testé par node --test).
//
//   coutTravauxDepuisChiffrage : postes par lot (montant HT, part mesurée), aléas DITS à part, TVA, TTC, ratios,
//                                niveau et précision, PROVENANCE (empreintes, date de valeur, département, prix).
//   sourceTravaux               : RÈGLE DE PRIORITÉ — chiffrage du modèle > ratio, sauf choix « ratio » de l'utilisateur
//                                ou mode réhabilitation (la simulation de réhabilitation reste maître chez elle).
//   assumptionsAvecChiffrage    : hypothèses passées au MOTEUR UNIQUE computeProForma (aucune formule dupliquée) :
//                                montant de travaux IMPOSÉ (voie « montant de travaux connu » du moteur), aléas du
//                                chiffrage ; VRD, extérieurs, ascenseurs et terrassement ratio NEUTRALISÉS quand le
//                                chiffrage couvre leur lot (01, 17, 18) — jamais compté deux fois ; sinon conservés et dits.
//   lignesTravauxBilan          : lignes de la section « C) TRAVAUX » de la page bilan.
// Le bilan promoteur reste HT : la TVA est affichée pour information (TTC du marché de travaux).
// ─────────────────────────────────────────────────────────────────────────────

import type { Chiffrage, CodeLot, LigneChiffree, NiveauChiffrage, ProvenancePrix } from './contratChiffrage.ts';

export const MENTION_ESTIMATION = 'Estimation — à confronter aux prix de vos entreprises';
export const LIBELLES_NIVEAU: Readonly<Record<NiveauChiffrage, string>> = {
  lot: 'Par corps d’état (esquisse / APS)',
  dpgf: 'DPGF détaillée par ouvrage (APD / PRO)',
};
/** Lots qui recouvrent un poste « ratio » du bilan (neutralisé quand le lot est chiffré). */
export const LOT_VRD: CodeLot = '01';
export const LOT_ASCENSEURS: CodeLot = '17';
export const LOT_EXTERIEURS: CodeLot = '18';

export interface PosteLot {
  readonly code: CodeLot;
  readonly libelle: string;
  readonly montantHT: number;
  /** 0-1 : part du montant dont la quantité est mesurée sur la maquette. */
  readonly partMesuree: number;
  readonly lignes: number;
  /** Part du total HT (0-1), pour la répartition affichée. */
  readonly part: number;
}

export interface CoutTravauxModele {
  readonly niveau: NiveauChiffrage;
  readonly libelleNiveau: string;
  /** Fraction (0,15 = ±15 %). */
  readonly precision: number;
  readonly precisionTexte: string;
  readonly lots: readonly PosteLot[];
  /** Lignes de DPGF (vide au niveau « lot » sans détail). */
  readonly lignes: readonly LigneChiffree[];
  readonly lotsCouverts: readonly CodeLot[];
  readonly totalHT: number;
  readonly aleas: { readonly taux: number; readonly montantHT: number };
  readonly totalAvecAleasHT: number;
  readonly tauxTVA: number;
  readonly montantTVA: number;
  readonly totalTTC: number;
  readonly parM2SDP: number | null;
  readonly parM2SHAB: number | null;
  readonly parLogement: number | null;
  /** Part mesurée pondérée par les montants (0-1). */
  readonly partMesuree: number;
  readonly mention: string;
  readonly hypotheses: readonly string[];
  readonly nonChiffre: Chiffrage['nonChiffre'];
  readonly provenance: {
    readonly source: 'maquette-studio';
    readonly empreinte: string;
    readonly empreinteModele: string;
    readonly dateValeur: string;
    readonly emisLe: string;
    readonly departement: string | null;
    readonly coefficientRegional: number;
    /** Montant HT par provenance des prix (grille Mimmoza, vos prix, ratio du lot). */
    readonly prix: Readonly<Record<ProvenancePrix, number>>;
  };
}

const arrondi = (x: number): number => Math.round(x);
export const fPrecision = (p: number): string => `±${String(Math.round(p * 1000) / 10).replace('.', ',')} %`;

export function coutTravauxDepuisChiffrage(c: Chiffrage): CoutTravauxModele {
  const lots: PosteLot[] = [...c.lots].sort((a, b) => a.lot.localeCompare(b.lot)).map((l) => ({
    code: l.lot, libelle: l.libelle, montantHT: l.montantHT, partMesuree: l.partMesuree, lignes: l.lignes,
    part: c.totalHT > 0 ? l.montantHT / c.totalHT : 0,
  }));
  const prix: Record<ProvenancePrix, number> = { 'grille-mimmoza': 0, utilisateur: 0, 'ratio-lot': 0 };
  for (const l of c.lignes) prix[l.provenancePrix] += l.montantHT;
  if (c.lignes.length === 0) prix['ratio-lot'] = c.totalHT;
  const partMesuree = c.totalHT > 0 ? lots.reduce((s, l) => s + l.partMesuree * l.montantHT, 0) / c.totalHT : 0;
  return {
    niveau: c.niveau, libelleNiveau: LIBELLES_NIVEAU[c.niveau], precision: c.precision, precisionTexte: fPrecision(c.precision),
    lots, lignes: [...c.lignes], lotsCouverts: lots.filter((l) => l.montantHT > 0).map((l) => l.code),
    totalHT: c.totalHT, aleas: { ...c.aleas }, totalAvecAleasHT: c.totalAvecAleasHT,
    tauxTVA: c.tauxTVA, montantTVA: c.totalTTC - c.totalAvecAleasHT, totalTTC: c.totalTTC,
    parM2SDP: c.ratios.parM2SDP, parM2SHAB: c.ratios.parM2SHAB, parLogement: c.ratios.parLogement,
    partMesuree, mention: MENTION_ESTIMATION, hypotheses: [...c.hypotheses], nonChiffre: [...c.nonChiffre],
    provenance: {
      source: 'maquette-studio', empreinte: c.empreinte, empreinteModele: c.empreinteModele, dateValeur: c.dateValeur, emisLe: c.emisLe,
      departement: c.departement, coefficientRegional: c.coefficientRegional, prix,
    },
  };
}

export type SourceTravaux = 'modele' | 'ratio';
export interface EntreeSourceTravaux {
  readonly cout: CoutTravauxModele | null;
  /** Choix mémorisé de l'utilisateur (« Revenir au ratio »). */
  readonly choix: 'modele' | 'ratio';
  readonly rehabMode: boolean;
}
/** LE CHIFFRAGE DU MODÈLE FAIT FOI quand il existe ; l'ancien comportement (ratio) reste intact sans chiffrage. */
export function sourceTravaux(e: EntreeSourceTravaux): SourceTravaux {
  return e.cout && e.choix !== 'ratio' && !e.rehabMode ? 'modele' : 'ratio';
}

/** Sous-ensemble des hypothèses du moteur touchées ici (structurel : le moteur n'est pas importé). */
export interface HypothesesTravaux {
  rehabMode: boolean; travauxRehabTotal: number; contingencyPct: number; vrdPct: number; extPct: number;
  nbAscenseurs: number; terrassementEur: number;
}

export interface Neutralisations { vrd: boolean; exterieurs: boolean; ascenseurs: boolean; terrassement: boolean }
export function neutralisations(cout: CoutTravauxModele): Neutralisations {
  const couvre = (l: CodeLot) => cout.lotsCouverts.includes(l);
  return { vrd: couvre(LOT_VRD), exterieurs: couvre(LOT_EXTERIEURS), ascenseurs: couvre(LOT_ASCENSEURS), terrassement: couvre(LOT_VRD) };
}

/**
 * Hypothèses du moteur unique quand le chiffrage fait foi. La voie « montant de travaux connu » de computeProForma
 * (rehabMode + travauxRehabTotal) porte le total HT du chiffrage ; honoraires (MOE, BET, DO), financement et marge se
 * recalculent par le moteur. Les SURFACES sont résolues AVANT, avec les hypothèses réelles (rien de la réhabilitation
 * n'est activé ailleurs).
 */
export function assumptionsAvecChiffrage<A extends HypothesesTravaux>(ass: A, cout: CoutTravauxModele): A {
  const n = neutralisations(cout);
  return {
    ...ass,
    rehabMode: true,
    travauxRehabTotal: cout.totalHT,
    contingencyPct: cout.aleas.taux * 100,
    vrdPct: n.vrd ? 0 : ass.vrdPct,
    extPct: n.exterieurs ? 0 : ass.extPct,
    nbAscenseurs: n.ascenseurs ? 0 : ass.nbAscenseurs,
    terrassementEur: n.terrassement ? 0 : ass.terrassementEur,
  };
}

export interface LigneTravaux { label: string; valueEur: number; hint?: string; kind?: 'subtotal' }

const eurTexte = (x: number): string => `${arrondi(x).toLocaleString('fr-FR')} €`;

/** Lignes de la section « C) TRAVAUX » (par lot, aléas) ; les postes ratio conservés sont ajoutés par la page. */
export function lignesTravauxBilan(cout: CoutTravauxModele): LigneTravaux[] {
  const out: LigneTravaux[] = cout.lots.filter((l) => l.montantHT > 0).map((l) => ({
    label: `Lot ${l.code} — ${l.libelle}`, valueEur: arrondi(l.montantHT),
    hint: `maquette · ${Math.round(l.partMesuree * 100)} % mesuré${l.lignes ? ` · ${l.lignes} ligne(s)` : ''}`,
  }));
  out.push({ label: 'Total travaux du modèle (HT)', valueEur: arrondi(cout.totalHT), hint: `${cout.libelleNiveau} · ${cout.precisionTexte} · ${cout.mention}`, kind: 'subtotal' });
  return out;
}

/** Notes affichées sous le bilan (provenance, postes neutralisés, TVA pour information). */
export function notesTravauxModele(cout: CoutTravauxModele): string[] {
  const n = neutralisations(cout);
  const neutres = [n.vrd && 'VRD et terrassement (lot 01)', n.exterieurs && 'aménagements extérieurs (lot 18)', n.ascenseurs && 'ascenseurs (lot 17)'].filter(Boolean);
  const prix = cout.provenance.prix;
  const total = prix['grille-mimmoza'] + prix.utilisateur + prix['ratio-lot'];
  const pctPrix = (x: number) => (total > 0 ? Math.round((x / total) * 100) : 0);
  return [
    `Coût des travaux tiré du chiffrage du modèle 3D — ${cout.libelleNiveau}, précision ${cout.precisionTexte} (${Math.round(cout.partMesuree * 100)} % des montants mesurés sur la maquette). ${cout.mention}.`,
    `Prix : grille Mimmoza ${pctPrix(prix['grille-mimmoza'])} % · vos prix ${pctPrix(prix.utilisateur)} % · ratio du lot ${pctPrix(prix['ratio-lot'])} % — valeur ${cout.provenance.dateValeur}${cout.provenance.departement ? `, département ${cout.provenance.departement} (×${cout.provenance.coefficientRegional.toFixed(2)})` : ''}.`,
    `Aléas du chiffrage ${String(Math.round(cout.aleas.taux * 1000) / 10).replace('.', ',')} % (${eurTexte(cout.aleas.montantHT)} HT) ; TVA ${Math.round(cout.tauxTVA * 100)} % pour information : ${eurTexte(cout.totalTTC)} TTC (le bilan reste HT).`,
    ...(neutres.length ? [`Postes du ratio remplacés par le chiffrage : ${neutres.join(', ')}.`] : []),
    ...(cout.nonChiffre.length ? [`Non chiffré par le modèle : ${cout.nonChiffre.map((x) => `${x.ouvrage} (lot ${x.lot} — ${x.raison})`).join(' ; ')}.`] : []),
  ];
}
