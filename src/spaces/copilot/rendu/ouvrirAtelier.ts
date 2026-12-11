// src/spaces/copilot/rendu/ouvrirAtelier.ts
// MISSION-UX-1 (D-FPA-2) — bouton « Ouvrir l'Atelier 3D » sous M14 / M15 « impossible ici » faute de version enregistrée
// de l'Atelier (raison RAISON_SANS_VERSION_ATELIER, envoyée par le serveur SEULEMENT interrupteurs COPILOT_MISSION_FILM /
// COPILOT_MISSION_IMAGES allumés ; sinon jamais de bouton). Même mécanisme que `demanderOuvertureBim` (studio3d/bim/
// bimChat.ts) : un événement de fenêtre, que le panneau de l'agent (agent/PanneauAgent.tsx, monté une fois par la page
// MimmozIA) traduit en ouverture de l'Atelier. Le rendu des blocs n'importe ainsi AUCUN magasin de l'agent (limite 6 de
// FILM-PONT-ATELIER-1 levée sans dépendance nouvelle). Module pur (hors l'envoi de l'événement).
import { consigneModuleImpossible } from '../../../../supabase/functions/_shared/mission-carte/configurateur.ts';

export const EVENEMENT_OUVRIR_ATELIER = 'mimmoza:ouvrir-atelier-3d';
export const LIBELLE_OUVRIR_ATELIER = 'Ouvrir l’Atelier 3D';

/** Détail de l'événement : module qui demande une version (M14 / M15). */
export interface DemandeOuvertureAtelier { readonly module: string; readonly quand: number }

/** Le bouton est-il montré sous ce module ? (exactement quand la consigne vers l'Atelier l'est). Pur. */
export const boutonAtelierVisible = (code: string, etat: string, raison: string | null): boolean =>
  etat === 'impossible' && consigneModuleImpossible(code, raison) !== null;

/** Diffuse la demande ; rend le détail envoyé (null hors navigateur). */
export function demanderOuvertureAtelier(module: string, maintenant = Date.now()): DemandeOuvertureAtelier | null {
  const d: DemandeOuvertureAtelier = { module, quand: maintenant };
  try {
    if (typeof window === 'undefined') return null;
    window.dispatchEvent(new CustomEvent<DemandeOuvertureAtelier>(EVENEMENT_OUVRIR_ATELIER, { detail: d }));
    return d;
  } catch {
    return null;
  }
}
