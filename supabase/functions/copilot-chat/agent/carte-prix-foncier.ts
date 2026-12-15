// supabase/functions/copilot-chat/agent/carte-prix-foncier.ts
// =============================================================================
// CARTE-FONCIER-1 — prix d'acquisition du foncier dans la mission à la carte (constat de production du 15/12, 15:28).
//
// « Fais-moi une faisabilité sur l'assiette AI0001+AI0002 à Ascain, 12 logements R+2, prix du foncier 100 000 € » →
// configurateur (pack Faisabilité) ; le texte du chat disait « Prix du foncier : 100 000 € (à saisir à la validation…) »
// mais la confirmation n'avait AUCUN champ pour ce prix : le bilan M13 ne pouvait pas le comparer à la charge foncière
// admissible. Le texte affirmait aussi « Programme : R+2 » de mémoire alors que le PLU lu donne R+1.
//
// INTERRUPTEUR : COPILOT_CARTE_PRIX_FONCIER=actif (ÉTEINT par défaut, lu par `_shared/config/interrupteurs.ts`).
// Éteint : rien de ce module n'est appelé (schéma de mission_carte, bloc, validation, M13, consigne : comportement d'avant).
// Allumé :
//   1. configurateur : champ « Prix d'acquisition du foncier (€ HT, facultatif) » PRÉREMPLI avec le prix cité dans le
//      message de l'utilisateur (même lecteur que FAISA-ASSIETTE : `prixAcquisitionDeLaDemande`), sinon avec le paramètre
//      `prix_acquisition_eur` de l'outil (ajouté au schéma seulement allumé) ; transmis à la validation ;
//   2. M13 : le prix saisi devient le foncier du bilan ; la charge foncière admissible et l'écart restent affichés ;
//   3. consigne du TOUR (jamais le prompt de base : goldens inchangés) : aucun gabarit R+n affirmé de mémoire.
// Module pur (aucune E/S).
// =============================================================================

import { valeurInterrupteur } from '../../_shared/config/interrupteurs.ts';
import type { BlocConfigurateurMission, PrixFoncierDevis } from '../../_shared/conversation/blocs.ts';
import { eurosGroupes, prixFoncierNet, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import type { Prealable } from '../../_shared/mission-carte/execution.ts';
import { prixAcquisitionDeLaDemande } from './faisa-assiette.ts';

export const INTERRUPTEUR_CARTE_PRIX_FONCIER = 'COPILOT_CARTE_PRIX_FONCIER';

/** SEULE la valeur exacte « actif » allume le lot (secret individuel, sinon la liste COPILOT_INTERRUPTEURS). */
export function cartePrixFoncierActif(lire: (k: string) => string | undefined = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : undefined)): boolean {
  return valeurInterrupteur(lire, INTERRUPTEUR_CARTE_PRIX_FONCIER) === 'actif';
}

/** Paramètre ajouté au schéma de `mission_carte` (interrupteur allumé seulement : goldens éteints inchangés). */
export const PROPRIETE_PRIX_ACQUISITION = {
  prix_acquisition_eur: {
    type: 'number',
    description: 'Prix d’acquisition du foncier (terrain ou assiette) en € HT, SEULEMENT s’il a été DONNÉ par l’utilisateur ' +
      '(ex. « prix du foncier 100 000 € » → 100000). Il préremplit le champ du configurateur, modifiable par l’utilisateur. ' +
      'Jamais estimé ni déduit : sinon, omets-le.',
  },
} as const;

/** Clé de saisie de la mission (validation → préalable de M13), conservée avec les autres saisies en cas d'attente. */
export const CHAMP_PRIX_FONCIER_SAISI = 'prix_acquisition_foncier_eur';
/** Source écrite partout où le prix est repris (bilan M13, dossier banque, Excel). */
export const SOURCE_PRIX_FONCIER_SAISI = 'prix d’acquisition du foncier saisi par l’utilisateur (configurateur de la mission)';
/** Clé des données du préalable de M13 qui porte le prix saisi. */
export const CLE_PREALABLE_PRIX_FONCIER = 'prix_acquisition_foncier';

const sansBlocs = (t: string) => t.replace(/```[\s\S]*?(?:```|$)/g, ' ');

/**
 * Prix prérempli : celui ÉCRIT par l'utilisateur dans son message (lecteur de FAISA-ASSIETTE), sinon celui transmis par
 * l'assistant dans `prix_acquisition_eur` (borné, jamais corrigé). null : aucun prix donné (champ vide, rien d'inventé).
 */
export function prixFoncierPrerempli(input: Record<string, unknown>, messageUtilisateur: unknown): PrixFoncierDevis {
  const lu = typeof messageUtilisateur === 'string' && messageUtilisateur.trim()
    ? prixAcquisitionDeLaDemande(null, sansBlocs(messageUtilisateur)) : null;
  const duMessage = lu ? prixFoncierNet(lu.valeur_eur) : undefined;
  if (duMessage !== undefined) return { valeurEur: duMessage, origine: 'message' };
  const outil = prixFoncierNet(input.prix_acquisition_eur);
  return outil !== undefined ? { valeurEur: outil, origine: 'outil' } : { valeurEur: null, origine: null };
}

/** Pose le champ sur le configurateur (bloc rendu avec `prixFoncier`). */
export function avecPrixFoncier(bloc: BlocConfigurateurMission, p: PrixFoncierDevis): BlocConfigurateurMission {
  return { ...bloc, prixFoncier: p };
}

/** Note ajoutée au message de l'outil (proposer / devis) : ce que le configurateur porte, à dire tel quel. */
export function notePrixFoncier(p: PrixFoncierDevis): string {
  return p.valeurEur !== null
    ? ` Prix d’acquisition du foncier : ${eurosGroupes(p.valeurEur)} € HT, PRÉREMPLI dans le configurateur (champ « Prix d’acquisition du foncier », ` +
      'modifiable à la confirmation) ; il part avec la validation et le bilan M13 le compare à la charge foncière admissible. ' +
      'Dis-le ainsi (jamais « à saisir à la validation » ni « à préciser dans les critères »).'
    : ' Aucun prix d’acquisition du foncier n’a été donné : le configurateur porte un champ facultatif « Prix d’acquisition du foncier » ' +
      '(sans lui, le bilan M13 calcule la charge foncière admissible). N’invente aucun prix.';
}

/** Saisie de la mission portée par la validation (objet vide sans prix : saisies d'avant). */
export function saisiePrixFoncier(v: ValidationMission): Record<string, number> {
  const p = prixFoncierNet(v.prixAcquisitionEur);
  return p !== undefined ? { [CHAMP_PRIX_FONCIER_SAISI]: p } : {};
}

/** Prix saisi relu dans les données du préalable de M13 (null : aucun). */
export function prixFoncierDuPrealable(prealable: Readonly<Record<string, unknown>> | undefined): { valeur_eur: number; source: string } | null {
  const p = prealable?.[CLE_PREALABLE_PRIX_FONCIER];
  if (!p || typeof p !== 'object') return null;
  const v = prixFoncierNet((p as Record<string, unknown>).valeur_eur);
  return v !== undefined ? { valeur_eur: v, source: SOURCE_PRIX_FONCIER_SAISI } : null;
}

/**
 * Préalable de M13 enrichi : le prix saisi (s'il est dans les saisies de la mission) est rendu avec les données du
 * préalable d'origine, qui reste seul juge du reste (prix du neuf, mixité, terrain bâti, questions).
 */
export function avecPrixFoncierPrealable(pre: Prealable): Prealable {
  return async (c) => {
    const d = await pre(c);
    const v = prixFoncierNet(c.saisies[CHAMP_PRIX_FONCIER_SAISI]);
    return v === undefined ? d : { ...(d ?? {}), [CLE_PREALABLE_PRIX_FONCIER]: { valeur_eur: v, source: SOURCE_PRIX_FONCIER_SAISI } };
  };
}

/** Consigne du tour quand le configurateur est offert : prix du foncier et gabarit jamais affirmés de mémoire. */
export const CONSIGNE_CARTE_PRIX_FONCIER = [
  '# MISSION À LA CARTE — PRIX DU FONCIER ET GABARIT (règle du serveur)',
  '- Prix d’acquisition du foncier donné par l’utilisateur : passe-le dans `prix_acquisition_eur` ; il est PRÉREMPLI dans le configurateur (modifiable) et repris par le bilan M13. Ne dis jamais qu’il est « à saisir à la validation ».',
  '- N’affirme aucun gabarit (R+1, R+2, nombre de niveaux, hauteur) tiré de la mémoire du projet ou de la demande : c’est M06 qui le recalcule selon le PLU lu. Un programme cité par l’utilisateur ou la mémoire s’écrit « programme envisagé (ex. 12 logements R+2), gabarit recalculé par M06 selon le PLU ».',
].join('\n');

/** Consigne du tour : seulement quand `mission_carte` est offert au tour et l'interrupteur allumé (sinon null). */
export function consigneFoncierCarteDuTour(outilsDuTour: readonly { name: string }[], lire?: (k: string) => string | undefined): string | null {
  return cartePrixFoncierActif(lire) && outilsDuTour.some((o) => o.name === 'mission_carte') ? CONSIGNE_CARTE_PRIX_FONCIER : null;
}
