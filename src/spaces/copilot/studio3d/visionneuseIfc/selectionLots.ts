// src/spaces/copilot/studio3d/visionneuseIfc/selectionLots.ts
//
// BIM-05 — « Voir la maquette avec les lots choisis en surbrillance et leur montant » (pur).
//   · tableau des 19 lots du contrat : montant HT (Chiffrage.lots), part du total, nombre
//     d'éléments 3D (dont « supposés » d'après la classe IFC), lot sans représentation 3D ;
//   · sélection multiple (+ « non classé ») → éléments SURLIGNÉS / FANTÔMES ;
//   · bandeau : total HT des lots cochés, TTC, part, €/m² SDP au prorata, précision.
// Jamais de montant silencieusement absent : un lot coché sans élément 3D est listé comme tel,
// un lot sans montant au chiffrage est dit « non chiffré ».

import { LOTS, type Chiffrage, type CodeLot } from '../../../../lib/bim/contratChiffrage.ts';
import { supposition, type LotElement } from './maquette.ts';
import type { MaquetteIfc } from './types.ts';

export const NON_CLASSE = 'non-classe' as const;
export type CleLot = CodeLot | typeof NON_CLASSE;

export interface LigneLot {
  readonly lot: CodeLot;
  readonly libelle: string;
  /** Montant HT du lot au chiffrage ; null si le chiffrage est absent ou ne chiffre pas ce lot. */
  readonly montantHT: number | null;
  /** Part du total HT du chiffrage (0-1) ; null sans montant. */
  readonly part: number | null;
  /** Éléments 3D rattachés au lot, et combien sont SUPPOSÉS (lot déduit de la classe IFC, ou élément dérivé / à confirmer). */
  readonly elements: number;
  readonly elementsSupposes: number;
  /** Faux : le lot n'a aucun élément dans la maquette (installation de chantier, réseaux…) → montant seul. */
  readonly avec3d: boolean;
}

export interface TableauLots {
  readonly lignes: readonly LigneLot[];
  /** Éléments 3D sans lot connu (groupe « non classé »). */
  readonly nonClasses: number;
  readonly totalHT: number | null;
}

export function tableauLots(m: MaquetteIfc, lots: ReadonlyMap<number, LotElement>, chiffrage: Chiffrage | null): TableauLots {
  const compte = new Map<string, { n: number; s: number }>();
  let nonClasses = 0;
  for (const o of m.objets.values()) {
    if (!o.aGeometrie || o.classe === 'IfcSpace') continue;
    const l = lots.get(o.id);
    if (!l) { nonClasses += 1; continue; }
    const c = compte.get(l.lot) ?? { n: 0, s: 0 };
    c.n += 1;
    if (l.provenance === 'classe-ifc' || supposition(o) !== null) c.s += 1;
    compte.set(l.lot, c);
  }
  const total = chiffrage ? chiffrage.totalHT : null;
  const lignes = LOTS.map(({ code, libelle }): LigneLot => {
    const t = chiffrage?.lots.find((x) => x.lot === code);
    const montant = t ? t.montantHT : null;
    const c = compte.get(code);
    return { lot: code, libelle, montantHT: montant, part: montant !== null && total ? montant / total : null,
      elements: c?.n ?? 0, elementsSupposes: c?.s ?? 0, avec3d: (c?.n ?? 0) > 0 };
  });
  return { lignes, nonClasses, totalHT: total };
}

export interface Surbrillance {
  /** Éléments des lots cochés (et du groupe « non classé » s'il est coché). */
  readonly surlignes: ReadonlySet<number>;
  /** Lot affiché de chaque élément surligné (pour sa couleur ; « non-classe » sinon). */
  readonly lotDe: ReadonlyMap<number, CleLot>;
}

/** Éléments à surligner pour les lots cochés (les autres seront « fantômes » ou masqués). */
export function surbrillance(m: MaquetteIfc, lots: ReadonlyMap<number, LotElement>, coches: ReadonlySet<CleLot>): Surbrillance {
  const surlignes = new Set<number>();
  const lotDe = new Map<number, CleLot>();
  if (coches.size === 0) return { surlignes, lotDe };
  for (const o of m.objets.values()) {
    if (!o.aGeometrie || o.classe === 'IfcSpace') continue;
    const cle: CleLot = lots.get(o.id)?.lot ?? NON_CLASSE;
    if (!coches.has(cle)) continue;
    surlignes.add(o.id);
    lotDe.set(o.id, cle);
  }
  return { surlignes, lotDe };
}

export interface Bandeau {
  readonly nombreLots: number;
  /** Somme HT des lots cochés qui ont un montant (null sans chiffrage). */
  readonly totalHT: number | null;
  /** TTC = HT × (1 + TVA du chiffrage) — hors aléas, dit comme tel. */
  readonly totalTTC: number | null;
  readonly part: number | null;
  /** €/m² SDP des lots cochés, au prorata du ratio du chiffrage (null si le ratio manque). */
  readonly parM2SDP: number | null;
  readonly precision: number | null;
  /** Lots cochés sans élément 3D : « montant seul ». */
  readonly lotsSans3d: readonly CodeLot[];
  /** Lots cochés absents du chiffrage (aucun montant). */
  readonly lotsNonChiffres: readonly CodeLot[];
  /** Éléments surlignés (dont non classés si coché). */
  readonly elements: number;
  readonly nonClassesCoches: boolean;
}

export function bandeauSelection(t: TableauLots, coches: ReadonlySet<CleLot>, chiffrage: Chiffrage | null, elementsSurlignes: number): Bandeau {
  const lignes = t.lignes.filter((l) => coches.has(l.lot));
  const chiffrees = lignes.filter((l) => l.montantHT !== null);
  const totalHT = chiffrage ? chiffrees.reduce((s, l) => s + (l.montantHT ?? 0), 0) : null;
  const part = totalHT !== null && chiffrage && chiffrage.totalHT > 0 ? totalHT / chiffrage.totalHT : null;
  const r = chiffrage?.ratios.parM2SDP ?? null;
  return {
    nombreLots: lignes.length,
    totalHT,
    totalTTC: totalHT !== null && chiffrage ? totalHT * (1 + chiffrage.tauxTVA) : null,
    part,
    parM2SDP: r !== null && part !== null ? r * part : null,
    precision: chiffrage ? chiffrage.precision : null,
    lotsSans3d: lignes.filter((l) => !l.avec3d).map((l) => l.lot),
    lotsNonChiffres: chiffrage ? lignes.filter((l) => l.montantHT === null).map((l) => l.lot) : [],
    elements: elementsSurlignes,
    nonClassesCoches: coches.has(NON_CLASSE),
  };
}

/** Lots cochés par défaut : ceux demandés (`lotsInitiaux`), filtrés sur les codes du contrat. */
export function cochesInitiales(lotsInitiaux: readonly string[] | undefined): Set<CleLot> {
  const codes = new Set<string>(LOTS.map((l) => l.code));
  return new Set((lotsInitiaux ?? []).filter((c): c is CleLot => codes.has(c) || c === NON_CLASSE));
}
