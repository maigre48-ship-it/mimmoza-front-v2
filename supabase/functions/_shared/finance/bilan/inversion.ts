// supabase/functions/_shared/finance/bilan/inversion.ts
// =============================================================================
// Bilan « à rebours » par INVERSION NUMÉRIQUE du moteur unique (ARCHITECTURE_CIBLE § 8.1) :
// charge foncière maximale X telle que marge nette(X) = marge cible × CA HT.
// Même moteur à l'endroit et à rebours : l'écart entre les deux sens est nul par
// construction (à 1 € près, propriété testée). Dichotomie comme la page v3.7
// (computeFoncierMaxAdmissible), mais jusqu'au centime : la marge décroît avec le
// prix du foncier (frais d'acquisition, intérêts sur l'encours), donc la
// dichotomie converge.
// =============================================================================
import { DEFAUTS } from './defauts.ts';
import { arrondi2, calculerBilanUnique } from './moteur.ts';
import type { Ajustements, EntreesBilan, Provenance } from './types.ts';

export interface ResultatInversion {
  /** Charge foncière maximale HT (prix d'acquisition, hors frais), arrondie au centime inférieur ; null si impossible. */
  readonly chargeFonciereMax: number | null;
  readonly margeCiblePctCa: number;
  readonly margeCibleSource: Provenance;
  readonly margeObtenue: number | null;
  readonly margeCible: number | null;
  readonly parM2Sdp: number | null;
  readonly parM2Terrain: number | null;
  readonly iterations: number;
  readonly motif?: string;
  readonly formule: string;
}

export function chargeFonciereMaximale(e: EntreesBilan, aj: Ajustements = {}): ResultatInversion {
  const saisie = typeof e.margeCiblePctCa === 'number' && Number.isFinite(e.margeCiblePctCa);
  const cible = saisie ? e.margeCiblePctCa! : DEFAUTS.margeCiblePctCa.valeur;
  const source: Provenance = saisie ? 'saisi' : 'defaut';
  const formule = `X tel que marge nette(X) = ${cible} % × CA HT, par dichotomie sur le moteur unique (tolérance 1 centime)`;
  const avec = (x: number) => calculerBilanUnique({ ...e, foncier: { ...e.foncier, prixEur: x } }, { ...aj, foncier: 1 });
  const ecart = (x: number) => {
    const r = avec(x);
    return { r, d: r.indicateurs.margeNette.valeur - cible / 100 * r.indicateurs.caHT.valeur };
  };
  const base = ecart(0);
  const vide = { margeCiblePctCa: cible, margeCibleSource: source, parM2Sdp: null, parM2Terrain: null, formule };
  if (base.r.manques.some((m) => !m.startsWith('Prix d\'acquisition'))) {
    return { ...vide, chargeFonciereMax: null, margeObtenue: null, margeCible: null, iterations: 0, motif: `bilan incomplet : ${base.r.manques.join(' ; ')}` };
  }
  const ca = base.r.indicateurs.caHT.valeur;
  if (base.d < 0) {
    return { ...vide, chargeFonciereMax: 0, margeObtenue: base.r.indicateurs.margeNette.valeur, margeCible: cible / 100 * ca, iterations: 0, motif: 'marge cible inatteignable même avec un foncier gratuit' };
  }
  let lo = 0, hi = Math.max(1, ca), i = 0;
  while (ecart(hi).d > 0 && i < 60) { lo = hi; hi *= 2; i++; }
  for (; i < 200 && hi - lo > 0.001; i++) {
    const mid = (lo + hi) / 2;
    if (ecart(mid).d >= 0) lo = mid; else hi = mid;
  }
  const x = Math.floor(lo * 100) / 100;
  const fin = avec(x);
  const sdp = e.surfaces.sdpM2, terrain = e.surfaces.terrainM2;
  return {
    ...vide,
    chargeFonciereMax: x,
    margeObtenue: fin.indicateurs.margeNette.valeur,
    margeCible: arrondi2(cible / 100 * fin.indicateurs.caHT.valeur),
    parM2Sdp: sdp ? arrondi2(x / sdp) : null,
    parM2Terrain: terrain ? arrondi2(x / terrain) : null,
    iterations: i,
  };
}
