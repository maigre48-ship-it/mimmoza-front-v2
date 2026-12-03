// src/spaces/copilot/components/defilementChat.ts
// =============================================================================
// UX-IMAGES-1 (03/12/2026) — défaut n° 8 : le fil du chat sautait tout en bas à CHAQUE changement de `messages`
// (y compris la mise à jour en place de la carte de progression d'un rendu), même quand l'utilisateur était remonté
// pour lire. Règle : le défilement n'est jamais repris à l'utilisateur.
//   · on ne suit le bas que si l'utilisateur y est DÉJÀ (position mesurée avant le changement, au fil de ses défilements) ;
//   · et seulement à l'arrivée d'un NOUVEAU message (ou pendant l'écriture de la réponse de Mimmo, s'il est en bas) ;
//   · son propre message envoyé, une autre conversation ou le premier chargement : on va en bas (action de l'utilisateur).
// Module PUR (testé par node --test : defilementChat.test.ts).
// =============================================================================

/** Marge (px) sous laquelle on considère que l'utilisateur est « en bas » du fil. */
export const SEUIL_BAS_PX = 80;

export interface MesureDefilement { scrollTop: number; scrollHeight: number; clientHeight: number }

/** L'utilisateur est-il en bas du fil (à `seuil` px près) ? Pur. */
export function estEnBas(m: MesureDefilement, seuil: number = SEUIL_BAS_PX): boolean {
  if (![m.scrollTop, m.scrollHeight, m.clientHeight].every(Number.isFinite)) return true;
  return m.scrollHeight - m.clientHeight - m.scrollTop <= seuil;
}

/** Empreinte minimale du fil, comparée d'un rendu à l'autre. */
export interface SignatureFil {
  conversation: string | null;
  nombre: number;
  dernierId: string | null;
  dernierRole: string | null;
  /** La dernière réponse est en cours d'écriture (streaming). */
  ecriture: boolean;
}

type MessageMinimal = { id: string; role: string; status?: string };

export function signatureFil(conversation: string | null, messages: readonly MessageMinimal[]): SignatureFil {
  const d = messages.length ? messages[messages.length - 1]! : null;
  return { conversation, nombre: messages.length, dernierId: d?.id ?? null, dernierRole: d?.role ?? null, ecriture: d?.status === 'streaming' };
}

/**
 * Nature du changement du fil :
 *   · `reinitialisation` : autre conversation, ou fil qui passe de vide à rempli (chargement) ;
 *   · `nouveau-message`  : un message de plus (ou un nouveau dernier message) ;
 *   · `mise-a-jour`      : même dernier message, contenu modifié (texte qui s'écrit, carte de progression, statut…) ;
 *   · `aucun`            : rien de changé dans la signature.
 */
export type ChangementFil = 'reinitialisation' | 'nouveau-message' | 'mise-a-jour' | 'aucun';

export function changementFil(avant: SignatureFil | null, apres: SignatureFil): ChangementFil {
  if (!avant || avant.conversation !== apres.conversation) return 'reinitialisation';
  if (avant.nombre === 0 && apres.nombre > 0) return 'reinitialisation';
  if (apres.nombre > avant.nombre || (apres.dernierId !== avant.dernierId && apres.nombre >= avant.nombre)) return 'nouveau-message';
  if (apres.nombre < avant.nombre) return 'aucun';
  return 'mise-a-jour';
}

/**
 * Faut-il amener le fil en bas ? Jamais une simple mise à jour quand l'utilisateur lit plus haut ; jamais une mise à jour
 * d'une carte (rendu, progression) même s'il est en bas — sauf la réponse de Mimmo en cours d'écriture, suivie tant
 * qu'il reste en bas (il ne perd rien de sa position).
 */
export function doitSuivreLeBas(changement: ChangementFil, etaitEnBas: boolean, apres: SignatureFil): boolean {
  if (changement === 'reinitialisation') return true;
  if (changement === 'nouveau-message') return etaitEnBas || apres.dernierRole === 'user';
  if (changement === 'mise-a-jour') return etaitEnBas && apres.ecriture;
  return false;
}
