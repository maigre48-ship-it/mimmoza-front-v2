// src/spaces/copilot/studio3d/vis83Chat.ts
// =============================================================================
// VIS-85 (VIS-83) — logique PURE des cartes « Variantes de façade » et « Finitions du lot » dans le chat
// (composant : CartesVis83Chat.tsx). Sans React, testée par `npx tsx --test`.
// =============================================================================
import { lireCarteConfigurateur, lireCarteVariantes, type CarteConfigurateur, type CarteVariantes, type CommandeBouton } from '../../../lib/variantes/cartesVis83.ts';
import { OUTIL_CONFIGURATEUR_LOT, OUTIL_VARIANTES_FACADE, type DemandeCommande } from './pontCommandesSite.ts';
import { projetIdChat } from './projetChat.ts';

export interface AppelOutil { id: string; name: string; status?: string; output?: unknown }

/** L'appel est-il un outil VIS-83 terminé avec succès ? Rend les données de sa carte (null : autre outil, en cours, erreur). */
export function lireCartesVis83(tc: AppelOutil): { variantes: CarteVariantes | null; configurateur: CarteConfigurateur | null } | null {
  if ((tc.name !== OUTIL_VARIANTES_FACADE && tc.name !== OUTIL_CONFIGURATEUR_LOT) || tc.status === 'running') return null;
  const o = tc.output as { status?: unknown; data?: unknown } | null | undefined;
  if (!o || o.status !== 'ok') return null;
  const variantes = tc.name === OUTIL_VARIANTES_FACADE ? lireCarteVariantes(o.data) : null;
  const configurateur = tc.name === OUTIL_CONFIGURATEUR_LOT ? lireCarteConfigurateur(o.data) : null;
  return variantes || configurateur ? { variantes, configurateur } : null;
}

/** Commande envoyée au Studio par un bouton de carte (null : pas de conversation, ou réponse non persistée). */
export function demandeDuBouton(b: CommandeBouton, conversationId: string | null | undefined, messageId: string): DemandeCommande | null {
  if (!conversationId || messageId.startsWith('local-')) return null;
  // VIS-89 — bouton à devis : l'accord a été donné dans la carte (« Oui, lancer ») ; la commande part confirmée.
  return { projetId: projetIdChat(conversationId), conversationId, messageId, appelId: b.cle, libelle: b.libelle, commande: { id: b.id, params: b.params, ...(b.confirme === true ? { confirme: true } : {}) } };
}
