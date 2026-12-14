// src/spaces/promoteur/etudes/marche/utils/relanceSegments.ts
// =============================================================================
// MARCHE-MELANGES-5 (14/12/2026) — études de marché enregistrées AVANT le prix par segment (« non segmentées »).
//
// AVANT (MARCHE-MELANGES-3/4, interrupteur allumé) : une étude « logement » enregistrée sans
// `specific.marche_immobilier.prix_m2_ancien_statut` n'affichait aucun prix par segment, sans explication ; le Bilan et
// la Synthèse disaient « non disponible (… à relancer) ».
// APRÈS (VITE_ETUDE_MARCHE_SEGMENTS=actif seulement) : la carte DVF de la page Marché le dit et propose un bouton
// « Relancer l'étude de marché pour obtenir le prix par segment ». Aucun appel automatique : le bouton déclenche le
// lancement normal (même fonction, mêmes paramètres de l'écran). Éteint : rien n'est proposé. Pur.
// =============================================================================

import { prixAncienSegmenteDeReponse } from './prixAncienMarche';

export const LIBELLE_BOUTON_RELANCE = "Relancer l'étude de marché pour obtenir le prix par segment";
export const TEXTE_NON_SEGMENTE =
  "Cette étude a été enregistrée sans le prix par segment (neuf / ancien, appartements / maisons) : seul le prix médian "
  + "tous biens (neuf et ancien mêlés) est disponible, à titre de contexte.";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});

/** Vrai : réponse « logement » avec des ventes DVF mais sans prix par segment (interrupteur allumé seulement). */
export function relanceSegmentsProposee(actif: boolean, reponse: unknown): boolean {
  if (!actif) return false;
  const r = obj(reponse);
  if (obj(r.meta).project_type !== 'logement') return false;
  const n = obj(obj(r.core).dvf).nb_transactions;
  if (!(typeof n === 'number' && n > 0)) return false;
  return prixAncienSegmenteDeReponse(reponse) === null;
}
