// src/spaces/promoteur/shared/marcheEvaluation.ts
// =============================================================================
// MARCHE-MELANGES-5 (14/12/2026) — cartes « Médian ancien DVF » et « Prix marché neuf » de la page Évaluation.
//
// AVANT : « Médian ancien DVF » = `marche.prix_m2_median` (médiane DVF « tous biens » : neuf et ancien, appartements et
// maisons) ; « Prix marché neuf » = cette médiane × 1,2, libellée « Estimé : médiane DVF ancien +20 % » ; « — » sans valeur.
// Interrupteur du site VITE_ETUDE_MARCHE_SEGMENTS=actif (éteint → cartes d'avant, à l'identique) :
//   · l'écran parle d'ANCIEN et de NEUF : si l'étude de marché enregistrée porte les segments, chaque carte prend le
//     bon segment (ancien / neuf VEFA du type du programme), ou dit « insuffisant » / « non disponible » ;
//   · sinon, la médiane mêlée reste affichée, étiquetée « tous biens (neuf et ancien mêlés) — contexte », et
//     l'estimation du neuf dit qu'elle part de cette médiane mêlée.
// Le calcul du prix de sortie de la page (médiane × 1,2) n'est PAS modifié ici (libellé seulement). Pur.
// =============================================================================

import { COEF_NEUF_SUR_ANCIEN, estimerPrixNeufM2 } from './prixNeuf';
import { lignesPrixAncien, prixAncienSegmenteDeReponse } from '../etudes/marche/utils/prixAncienMarche';
import { prixNeufSegmenteEtude } from './prixNeufEtude';

const MAJ = `+${Math.round((COEF_NEUF_SUR_ANCIEN - 1) * 100)} %`;
export const ETIQUETTE_TOUS_BIENS = 'tous biens (neuf et ancien mêlés) — contexte';

export interface LigneCarte {
  readonly libelle: string | null;
  readonly prix: number | null;
  /** Texte à la place du chiffre (« insuffisant », « non disponible ») ; null : « — » comme avant. */
  readonly mention: string | null;
}

export interface CarteMarche {
  readonly titre: string;
  readonly lignes: readonly LigneCarte[];
  /** Petite note sous la valeur (null : aucune). */
  readonly note: string | null;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});

/** Carte « Médian ancien DVF ». */
export function carteAncienEvaluation(actif: boolean, marcheEtude: unknown, medianeTousBiens: number | null): CarteMarche {
  if (!actif) return { titre: 'Médian ancien DVF', lignes: [{ libelle: null, prix: medianeTousBiens, mention: null }], note: null };
  const lignes = lignesPrixAncien(prixAncienSegmenteDeReponse(obj(marcheEtude).raw_data));
  if (lignes.length > 0) return { titre: 'Prix ancien DVF', lignes, note: null };
  return {
    titre: 'Médian DVF tous biens',
    lignes: [{ libelle: null, prix: medianeTousBiens, mention: null }],
    note: medianeTousBiens != null ? ETIQUETTE_TOUS_BIENS : null,
  };
}

/** Carte « Prix marché neuf ». `baseEstimation` : la valeur d'avant (`prix_m2_median_neuf ?? prix_m2_median`). */
export function carteNeufEvaluation(actif: boolean, marcheEtude: unknown, baseEstimation: number | null): CarteMarche {
  const est = estimerPrixNeufM2(null, baseEstimation);
  if (!actif) {
    return { titre: 'Prix marché neuf', lignes: [{ libelle: null, prix: est ? est.prixM2 : null, mention: null }], note: est ? est.label : null };
  }
  const neuf = prixNeufSegmenteEtude(marcheEtude);
  if (neuf.prix !== undefined) return { titre: 'Prix marché neuf', lignes: [{ libelle: null, prix: neuf.prix, mention: null }], note: neuf.detail.texte };
  const connu = neuf.detail.statut !== 'non_segmente';
  if (est) {
    return {
      titre: 'Prix marché neuf',
      lignes: [{ libelle: null, prix: est.prixM2, mention: null }],
      note: `Estimé : médiane DVF tous biens (neuf et ancien mêlés) ${MAJ}${connu ? ` — ${neuf.detail.texte}` : ''}`,
    };
  }
  return {
    titre: 'Prix marché neuf',
    lignes: [{ libelle: null, prix: null, mention: connu ? (neuf.detail.statut === 'non_disponible' ? 'non disponible' : 'insuffisant') : null }],
    note: connu ? neuf.detail.texte : null,
  };
}

/** Source affichée du prix de sortie (calcul inchangé) : allumé, la médiane mêlée est dite « tous biens ». */
export function sourcePrixSortie(actif: boolean, labelEstimation: string, origine: string): string {
  if (!actif || origine === 'DVF local') return `${labelEstimation} (${origine})`;
  return `Estimé : médiane DVF tous biens (neuf et ancien mêlés) ${MAJ} (${origine})`;
}
