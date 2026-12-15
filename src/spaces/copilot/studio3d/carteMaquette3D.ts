// src/spaces/copilot/studio3d/carteMaquette3D.ts
// =============================================================================
// TOUT-EN-LIGNE-1 (15/12/2026) — carte « Ouvrir la maquette 3D » du chat. Le serveur la joint à la sortie de deux outils
// (`data.maquette_3d`, contrat de copilot-chat/agent/maquette-3d.ts et mission-m07-maquette.ts) :
//   · studio_preparer_3d (COPILOT_MAQUETTE_3D) : { type, libelle, evenement, preparation_id?, conception_id?, panneau? } —
//     le site ouvre la 3D préparée COURANTE de la conversation ;
//   · mission_carte, M07 livré (COPILOT_M07_MAQUETTE) : { type, libelle, evenement, module: "M07", proposition } — le site
//     dessine la maquette depuis CETTE proposition (parcelles, règles lues, programme de la mission).
// Le bouton envoie l'événement fenêtre « mimmoza:ouvrir-maquette-3d » (EVENEMENT_OUVRIR_MAQUETTE_3D), écouté par
// MimmozIAPage quand CONVERGENCE_3D_SITE_ACTIF est allumé. Module PUR (lecture sans confiance de la sortie d'outil).
// =============================================================================
import { EVENEMENT_OUVRIR_MAQUETTE_3D, lirePropositionMission, type DemandeOuvertureMaquette, type PropositionMission } from '../../../lib/maquette3d/convergence';
// MISSION-IMAGES-1 : bons des rendus de la mission (M14 / M15) portés par la carte de M07 (`rendus`).
import { lireBonsCarte, RENDUS_MISSION_SITE_ACTIF, type BonRenduSite } from '../../../lib/studio/bonsRenduMission';

export const LIBELLE_BOUTON_MAQUETTE_3D = 'Ouvrir la maquette 3D';

export interface CarteMaquette3D {
  readonly cle: string;
  readonly libelle: string;
  readonly panneau?: 'pro';
  readonly preparationId?: string;
  readonly proposition?: PropositionMission;
  /** MISSION-IMAGES-1 : bons des rendus de la mission (absents : carte d'avant). */
  readonly bons?: readonly BonRenduSite[];
}

interface AppelOutil { readonly id: string; readonly name: string; readonly status?: string; readonly output?: unknown }

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Carte d'un appel d'outil terminé, ou null (pas de carte, forme inattendue : rien n'est affiché). */
export function lireCarteMaquette3D(tc: AppelOutil): CarteMaquette3D | null {
  if (tc.status === 'running' || !estObjet(tc.output)) return null;
  const data = tc.output.data;
  const c = estObjet(data) ? data.maquette_3d : null;
  if (!estObjet(c) || c.type !== 'maquette_3d' || c.evenement !== EVENEMENT_OUVRIR_MAQUETTE_3D) return null;
  const libelle = typeof c.libelle === 'string' && c.libelle.trim() ? c.libelle.trim().slice(0, 60) : LIBELLE_BOUTON_MAQUETTE_3D;
  const panneau = c.panneau === 'pro' ? { panneau: 'pro' as const } : {};
  if (c.module === 'M07') {
    const proposition = lirePropositionMission(c.proposition);
    // MISSION-IMAGES-1 (interrupteur du site éteint, ou aucun bon : carte d'avant, à l'identique).
    const bons = RENDUS_MISSION_SITE_ACTIF ? lireBonsCarte(c.rendus) : [];
    return proposition ? { cle: tc.id, libelle, ...panneau, proposition, ...(bons.length ? { bons } : {}) } : null;
  }
  const prep = typeof c.preparation_id === 'string' && RE_UUID.test(c.preparation_id) ? c.preparation_id : null;
  const conc = typeof c.conception_id === 'string' && RE_UUID.test(c.conception_id) ? c.conception_id : null;
  if (!prep && !conc) return null;
  return { cle: tc.id, libelle, ...panneau, ...(prep ? { preparationId: prep } : {}) };
}

/** Cartes d'un message (une par appel ; la dernière d'une même 3D préparée seulement). */
export function cartesMaquette3D(appels: readonly AppelOutil[]): CarteMaquette3D[] {
  const cartes = appels.map(lireCarteMaquette3D).filter((c): c is CarteMaquette3D => !!c);
  return cartes.filter((c, i) => !c.preparationId || !cartes.slice(i + 1).some((d) => d.preparationId === c.preparationId));
}

/**
 * Envoie la demande d'ouverture (même geste que CopilotChat.tsx pour les étapes du parcours). Rend false si personne ne
 * l'a prise (page sans écouteur : interrupteur du site éteint), true sinon ; `repondre` reçoit null (ouvert) ou la raison.
 */
export function demanderOuvertureMaquette(carte: CarteMaquette3D, repondre: (message: string | null) => void, cible: Pick<Window, 'dispatchEvent'> = window): boolean {
  const demande: DemandeOuvertureMaquette = {
    repondre, ...(carte.panneau ? { panneau: carte.panneau } : {}), ...(carte.proposition ? { proposition: carte.proposition } : {}),
    ...(carte.bons?.length ? { bons: carte.bons } : {}),
  };
  cible.dispatchEvent(new CustomEvent(EVENEMENT_OUVRIR_MAQUETTE_3D, { detail: demande }));
  return demande.prise === true;
}
