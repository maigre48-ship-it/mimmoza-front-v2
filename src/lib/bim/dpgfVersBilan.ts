// src/lib/bim/dpgfVersBilan.ts — C2-BIM-CHIFFRAGE-1 (03/12/2026)
// ─────────────────────────────────────────────────────────────────────────────
// DPGF → POSTE « TRAVAUX » DU BILAN (moteur unique `supabase/functions/_shared/finance/bilan`). Module PUR, testé.
//
//   lotsTravauxDepuisDpgf   : un poste par corps d'état (sous-total de la DPGF), avec son ORIGINE (empreinte du chiffrage,
//                             valeur, lignes, part mesurée, lignes à renseigner non comptées) ;
//   baseTravauxDepuisDpgf   : base du moteur en mode « lots » — le moteur neutralise lui-même VRD (lot 01) et
//                             aménagements extérieurs (lot 18) quand la DPGF les chiffre : jamais comptés deux fois ;
//   programmeAvecDpgf       : entrées du bilan « programme » du tchat (BILAN-2) dont les travaux viennent de la DPGF
//                             (`travauxParLot`, prioritaire) et les aléas du taux de la DPGF ; un coût des travaux donné
//                             par ailleurs (montant ou €/m² SDP) est RETIRÉ et c'est dit — une seule source fait foi.
// Le chiffre vient du code (DPGF → moteur) ; l'IA ne fait que passer la DPGF à l'outil.
// ─────────────────────────────────────────────────────────────────────────────

import type { BaseTravaux, LotTravaux } from '../../../supabase/functions/_shared/finance/bilan/types.ts';
import type { EntreesProgramme } from '../../../supabase/functions/_shared/finance/bilan/programme.ts';
import type { Dpgf } from './dpgf.ts';

const fr = (v: number): string => String(v).replace('.', ',');
const eur = (v: number): string => `${Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ')} €`;

export function sourceDpgf(d: Dpgf): string {
  return `DPGF de la maquette 3D (chiffrage ${d.empreinteChiffrage}, modèle ${d.empreinteModele}, valeur ${d.dateValeur}) — ${d.mention.toLowerCase()}${d.complet ? '' : ` ; ${d.lignesARenseigner} ligne(s) à renseigner non comptée(s) : total partiel`}`;
}

export function lotsTravauxDepuisDpgf(d: Dpgf): LotTravaux[] {
  return d.lots.filter((l) => l.sousTotalHT > 0).map((l) => ({
    code: l.code, libelle: l.libelle, montantHT: l.sousTotalHT,
    origine: `DPGF ${d.empreinteChiffrage} · ${l.lignes.length - l.lignesARenseigner} ligne(s) · ${Math.round(l.partMesuree * 100)} % mesuré${l.lignesARenseigner ? ` · ${l.lignesARenseigner} à renseigner (non comptée(s))` : ''}`,
  }));
}

export function baseTravauxDepuisDpgf(d: Dpgf): BaseTravaux {
  return { mode: 'lots', lots: lotsTravauxDepuisDpgf(d) };
}

export interface ProgrammeAvecDpgf {
  readonly programme: EntreesProgramme;
  /** Vrai si la DPGF porte au moins un montant (sinon programme inchangé). */
  readonly applique: boolean;
  /** Ce qui a changé ou mérite d'être dit à l'utilisateur. */
  readonly notes: readonly string[];
}

export function programmeAvecDpgf(p: EntreesProgramme, d: Dpgf | null): ProgrammeAvecDpgf {
  if (!d) return { programme: p, applique: false, notes: [] };
  const lots = lotsTravauxDepuisDpgf(d);
  if (lots.length === 0) return { programme: p, applique: false, notes: ['La DPGF ne porte encore aucun montant : le coût des travaux du bilan reste inchangé.'] };
  const notes: string[] = [];
  const { travauxEur, coutTravauxEurM2Sdp, ...reste } = p;
  if (travauxEur !== undefined) notes.push(`Montant de travaux donné (${eur(travauxEur)}) remplacé par la DPGF de la maquette (${eur(d.totalHT)} HT).`);
  if (coutTravauxEurM2Sdp !== undefined) notes.push(`Coût des travaux au m² (${fr(coutTravauxEurM2Sdp)} €/m² SDP) remplacé par la DPGF de la maquette (${eur(d.totalHT)} HT).`);
  const aleasDonne = p.taux?.aleasPct !== undefined;
  if (!aleasDonne) notes.push(`Aléas travaux : ${fr(Math.round(d.aleas.taux * 1000) / 10)} %, taux de la DPGF.`);
  if (!d.complet) notes.push(`${d.lignesARenseigner} ligne(s) de la DPGF à renseigner : le coût des travaux est PARTIEL (sous-estimé).`);
  const source = sourceDpgf(d);
  return {
    applique: true, notes,
    programme: {
      ...reste,
      travauxParLot: { lots, source },
      taux: { ...p.taux, ...(aleasDonne ? {} : { aleasPct: Math.round(d.aleas.taux * 100000) / 1000 }) },
      provenances: { ...p.provenances, travauxParLot: 'outil', ...(aleasDonne ? {} : { 'taux.aleasPct': 'outil' as const }) },
      sources: { ...p.sources, travauxParLot: source, ...(aleasDonne ? {} : { 'taux.aleasPct': `taux d’aléas de la ${source}` }) },
    },
  };
}
