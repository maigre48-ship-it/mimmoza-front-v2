// supabase/functions/_shared/mission-carte/choix-unite.ts
// =============================================================================
// MULTI-PARCELLES-UI-2 (12/12/2026) — choix explicite d'une mission sur plusieurs parcelles : ce que le SITE et le
// serveur partagent (phrases, règle du bouton « Valider la mission », demande de devis d'un groupe).
// Module PUR, sans `Deno` ni dépendance vers unite-fonciere.ts : il est assemblé dans le site (configurateur de mission).
// Aucune règle d'urbanisme : seulement le constat transmis par le serveur et la réserve « à valider par un professionnel ».
// =============================================================================

import type { ChoixUniteMission, MotifChoixUnite } from '../conversation/blocs.ts';

/** « A, B et C » (jamais de « | » ni de « + »). */
export const enumerer = (l: readonly string[]): string => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);

/** Phrase du motif, pour le site et pour le récapitulatif (aucune règle : seulement le constat). */
export const PHRASE_MOTIF_CHOIX: Readonly<Record<MotifChoixUnite, string>> = {
  plusieurs_zones: 'Vos parcelles sont dans des zones différentes du PLU',
  non_contigues: 'Vos parcelles ne se touchent pas toutes',
  contiguite_non_verifiable: 'La contiguïté de vos parcelles n’a pas pu être vérifiée',
  contours_non_raccordables: 'Les contours de vos parcelles ne se raccordent pas en un seul terrain',
};

export type VoieUnite = 'separer' | 'continuer' | null;

/**
 * La mission peut-elle être validée ? Sans choix à faire : oui. Avec : seulement « continuer sur la parcelle de
 * référence » ET la réserve cochée (« traiter séparément » ne valide jamais CE devis). Sans groupe à séparer, seule la
 * réserve est demandée. Pur — c'est la règle du bouton « Valider la mission » du configurateur.
 */
export function choixUniteValide(c: ChoixUniteMission | null | undefined, voie: VoieUnite, reserveAcceptee: boolean): boolean {
  if (!c) return true;
  return (c.groupes.length > 1 ? voie === 'continuer' : true) && reserveAcceptee;
}

/**
 * Demande de devis pré-remplie pour UN groupe de parcelles (« traiter séparément »). Mêmes mots que la demande de
 * l'accueil (« mission à la carte », « dossier complet »), identifiants complets : c'est ce que relit le serveur.
 */
export function demandeDuGroupe(idus: readonly string[]): string {
  if (!idus.length) return '';
  return idus.length === 1
    ? `Prépare une mission à la carte (dossier complet) sur la parcelle ${idus[0]}. Affiche le devis.`
    : `Prépare une mission à la carte (dossier complet) sur l’unité foncière formée de ces ${idus.length} parcelles : ${idus.join(', ')}. Affiche le récapitulatif des parcelles puis le devis.`;
}
