// supabase/functions/_shared/marche/prixAncienSegment.ts
// =============================================================================
// CADASTRE-MARCHE-2 (13/12/2026, décision n° 5 de MARCHE-ETUDE-NEUF-1) — `marche_immobilier.prix_m2_ancien` de
// market-study-investisseur-v1 (computeLogementSpecific).
//
// AVANT : `prix_m2_ancien` = médiane DVF « tous biens » de la commune (neuf ET ancien, appartements ET maisons) :
// une médiane mêlée présentée comme un prix de l'ancien.
// Interrupteur COPILOT_ETUDE_MARCHE_SEGMENTS=actif (lu par l'appelant ; éteint : ce module n'est pas appelé, champ
// d'avant à l'identique). Allumé, ce module PUR rend les champs de remplacement, lus dans `segments_dvf`
// (segmentsDvf.ts, mêmes lignes que la médiane) :
//   · type du projet connu (collectif → appartements, individuel → maisons ; normaliserTypeProjet) : médiane du
//     segment ANCIEN de ce type, ou null + statut « insuffisant » (moins de SEUIL_VENTES_TYPE ventes) ;
//   · type inconnu ou mixte : AUCUN chiffre unique (le choix serait arbitraire) — `prix_m2_ancien` null, statut
//     « par_type », les deux segments anciens (appartements, maisons) donnés séparément ;
//   · segments absents (lecture DVF en échec ou vide) : null + statut « non_disponible ».
// Jamais de médiane recalculée ici, jamais de repli sur la médiane tous biens.
// =============================================================================
import type { SegmentsDvf, StatSegmentDvf, TypeLogementDvf } from './segmentsDvf.ts';
import { normaliserTypeProjet, typeLocalDuProjet } from './typeProjetDvf.ts';

export type StatutPrixAncien = 'ok' | 'insuffisant' | 'par_type' | 'non_disponible';

export interface SegmentAncienDetail {
  readonly segment: 'ancien';
  readonly type_local: TypeLogementDvf;
  readonly statut: StatSegmentDvf['statut'];
  readonly transactions: number;
  readonly mediane: number | null;
  readonly fourchette: StatSegmentDvf['fourchette'];
  readonly du: string | null;
  readonly au: string | null;
}

export interface PrixAncienSegmente {
  readonly prix_m2_ancien: number | null;
  readonly prix_m2_ancien_statut: StatutPrixAncien;
  /** Type retenu (null : type inconnu ou mixte, ou segments absents). */
  readonly prix_m2_ancien_type_local: TypeLogementDvf | null;
  /** Segment(s) ancien(s) lus : un seul si le type est connu, les deux sinon ; absent sans segments. */
  readonly prix_m2_ancien_segments?: readonly SegmentAncienDetail[];
  readonly prix_m2_ancien_source: string;
}

export const SOURCE_PRIX_ANCIEN_SEGMENT = 'DVF (vue dvf, ventes « Vente » hors VEFA), segment ancien par type de logement — segments-dvf';

const detail = (t: TypeLogementDvf, s: StatSegmentDvf): SegmentAncienDetail => ({
  segment: 'ancien', type_local: t, statut: s.statut, transactions: s.transactions, mediane: s.statut === 'ok' ? s.mediane : null,
  fourchette: s.statut === 'ok' ? s.fourchette : null, du: s.du, au: s.au,
});

/** Champs de `marche_immobilier` remplaçant `prix_m2_ancien` (interrupteur allumé). Pur. */
export function prixAncienSegmente(segments: SegmentsDvf | null | undefined, typeProjet: unknown): PrixAncienSegmente {
  const anc = segments?.parType?.ancien;
  const periode = segments ? [segments.perimetre?.libelle, segments.periode?.libelle].filter(Boolean).join(', ') : '';
  const source = periode ? `${SOURCE_PRIX_ANCIEN_SEGMENT} (${periode})` : SOURCE_PRIX_ANCIEN_SEGMENT;
  if (!anc?.Appartement || !anc?.Maison) {
    return { prix_m2_ancien: null, prix_m2_ancien_statut: 'non_disponible', prix_m2_ancien_type_local: null, prix_m2_ancien_source: 'DVF non lu : aucun prix de l’ancien' };
  }
  const type = typeLocalDuProjet(normaliserTypeProjet(typeProjet));
  if (type) {
    const d = detail(type, anc[type]);
    return {
      prix_m2_ancien: d.statut === 'ok' ? d.mediane : null, prix_m2_ancien_statut: d.statut === 'ok' && d.mediane !== null ? 'ok' : 'insuffisant',
      prix_m2_ancien_type_local: type, prix_m2_ancien_segments: [d], prix_m2_ancien_source: source,
    };
  }
  return {
    prix_m2_ancien: null, prix_m2_ancien_statut: 'par_type', prix_m2_ancien_type_local: null,
    prix_m2_ancien_segments: [detail('Appartement', anc.Appartement), detail('Maison', anc.Maison)], prix_m2_ancien_source: source,
  };
}
