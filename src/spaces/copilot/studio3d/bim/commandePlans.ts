// src/spaces/copilot/studio3d/bim/commandePlans.ts — BIM-10 : commande « Plans d'architecte » envoyée au Studio
// (sortie de EcranPlansArchitecte.tsx pour que ce fichier n'exporte que des composants — règle react-refresh).
import { dernierMessagePersiste, envoyerCommandeStudio } from '../pontCommandesSite';
import { projetIdChat } from '../projetChat';
import { useCopilotStore } from '../../store/copilotStore';

/** Envoie la commande du dossier de plans ; rend l'appel ou un refus motivé. */
export function commanderPlans(conversationId: string | null, format: 'A3' | 'A1' = 'A3'): { ok: true; appelId: string } | { ok: false; erreur: string } {
  if (!conversationId) return { ok: false, erreur: 'ouvrez d’abord une conversation avec un projet 3D' };
  const appelId = `plans:${format}:${Date.now().toString(36)}`;
  void envoyerCommandeStudio({ projetId: projetIdChat(conversationId), conversationId, messageId: dernierMessagePersiste(useCopilotStore.getState().messages as never), appelId,
    libelle: 'Plans d’architecte', commande: { id: 'plans-architecte', params: { format }, confirme: true } });
  return { ok: true, appelId };
}
