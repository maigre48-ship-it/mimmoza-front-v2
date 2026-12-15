// src/spaces/copilot/rendu/contexte.ts
// UI-2 — Contexte du rendu riche : projet et version du message, envoi au chat, résolution des médias.
import { createContext, useContext } from 'react';
import type { RefMedia } from '@shared/conversation/blocs';
import type { CarteMaquette3D } from '../studio3d/carteMaquette3D';

export interface ValeurRendu {
  readonly projetId?: string;
  readonly versionProjet?: string;
  /** Envoie un message dans le chat (actions transmises à l'orchestrateur). Absent : actions orchestrateur masquées. */
  readonly envoyer?: (texte: string) => void;
  /**
   * MULTI-PARCELLES-UI-2 — écrit un texte dans la zone de saisie du chat, SANS l'envoyer (l'utilisateur relit puis envoie).
   * Absent : le composant montre le texte à recopier.
   */
  readonly preRemplir?: (texte: string) => void;
  /** URL affichable d'un fichier du projet (signée pour les seaux privés) ; null si inaccessible. */
  readonly resoudreMedia: (ref: RefMedia, telecharger?: string) => Promise<string | null>;
  /**
   * MISSION-UX-1 : relit dans la mission si le second bilan a été retenu (clé de mission du bouton) ; true / false, ou
   * null si la lecture est impossible. Absent (tests, démonstration) : état local seulement, comme avant.
   */
  readonly lireBilanRetenu?: (cleMission: string) => Promise<boolean | null>;
  /**
   * LIVRABLES-UX-1 : cartes « Ouvrir la maquette 3D » du message (sortie `data.maquette_3d` des outils, lues par
   * CopilotMessage). La carte de livrable « Maquette 3D et volumétrie » et le bloc de M07 s'en servent. Absent : rien.
   */
  readonly maquettes?: readonly CarteMaquette3D[];
  /**
   * LIVRABLES-UX-2 : titres des sections (repères `data-mzr-section`) de la réponse entière, posés par RenduRiche. Une carte
   * de livrable ou une étape dont le titre y figure propose « Voir dans la réponse » / « Voir le résultat ». Absent : rien.
   */
  readonly sections?: readonly string[];
}

export const ContexteRendu = createContext<ValeurRendu>({ resoudreMedia: async () => null });

/**
 * LIVRABLES-UX-1 : cartes « Ouvrir la maquette 3D » du message, posées par CopilotMessage autour du rendu riche (le
 * composant RenduRiche garde sa signature d'appel). Valeur par défaut : aucune carte.
 */
export const MaquettesDuMessage = createContext<readonly CarteMaquette3D[]>([]);
export const useRendu = (): ValeurRendu => useContext(ContexteRendu);
