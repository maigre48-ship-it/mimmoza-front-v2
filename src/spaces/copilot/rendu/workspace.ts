// src/spaces/copilot/rendu/workspace.ts
// =============================================================================
// UI-2 — Ouverture d'un livrable dans le workspace (zone C), sans dépendre du code de UI-1.
//
// Le composant émet l'événement DOM `mimmoza:workspace:ouvrir` (annulable) avec la cible en `detail`.
// Le workspace de UI-1 l'écoute et appelle `event.preventDefault()` pour dire « je l'ouvre ».
// Si personne ne l'a traité (workspace absent), `ouvrirDansWorkspace` renvoie false : le composant applique son
// repli (plein écran local, ou nouvel onglet sur le fichier signé). Voir COORDINATION-UI.md, section UI-2.
// Module pur (EventTarget et CustomEvent existent dans Node ≥ 19 et dans le navigateur).
// =============================================================================
import type { RefMedia, TypeLivrable } from '../../../../supabase/functions/_shared/conversation/blocs.ts';

export const EVENEMENT_WORKSPACE = 'mimmoza:workspace:ouvrir';

export type GenreCible = 'livrable' | 'bilan' | 'plan' | 'bim' | 'image' | 'document' | 'video' | 'visite' | 'etude_marche' | 'variante';

export interface CibleWorkspace {
  readonly genre: GenreCible;
  /** Identifiant réel de l'objet (livrable, variante…), tel que reçu dans le bloc. */
  readonly id: string;
  readonly titre: string;
  readonly projetId?: string;
  readonly versionProjet?: string;
  readonly typeLivrable?: TypeLivrable;
  readonly media?: RefMedia | null;
  /** Visite : identifiant de la visite (page /visite/<id>). */
  readonly visiteId?: string | null;
}

/** Émet la demande ; true si un workspace l'a prise en charge. */
export function ouvrirDansWorkspace(cible: CibleWorkspace, cibleEvenements: EventTarget | undefined = globalThis as unknown as EventTarget): boolean {
  if (!cibleEvenements || typeof cibleEvenements.dispatchEvent !== 'function') return false;
  const ev = new CustomEvent<CibleWorkspace>(EVENEMENT_WORKSPACE, { detail: cible, cancelable: true });
  cibleEvenements.dispatchEvent(ev);
  return ev.defaultPrevented;
}
