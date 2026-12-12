// src/spaces/copilot/accueil/BandeauRepriseSession.tsx
// MISSION-CHAT-1 (manque 2) — « Reprendre votre dernière conversation » sur l'accueil de MimmozIA, après un
// rechargement ou un retour. Titre lu dans la liste des conversations relue en base (jamais du stockage local).
// Rien n'est affiché si l'interrupteur VITE_CHAT_REPRISE_SESSION est éteint (le crochet ne propose rien).
import { MessageSquare, X } from 'lucide-react';
import { useCopilotStore } from '../store/copilotStore';
import { usePropositionReprise } from '../hooks/useRepriseSession';

export function BandeauRepriseSession() {
  const conversations = useCopilotStore((s) => s.conversations);
  const courante = useCopilotStore((s) => s.currentConversationId);
  const { proposition, fermer } = usePropositionReprise(conversations, courante);
  if (!proposition) return null;
  return (
    <div className="mzia-reprise" role="region" aria-label="Reprendre la dernière conversation"
      style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 auto 12px', maxWidth: 720, padding: '8px 12px', borderRadius: 12, background: 'rgba(15,23,42,.05)' }}>
      <MessageSquare size={16} aria-hidden="true" />
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        Dernière conversation : « {proposition.titre} »
      </span>
      <button type="button" className="mzia-chip" onClick={() => void useCopilotStore.getState().selectConversation(proposition.id)}>
        Reprendre
      </button>
      <button type="button" className="mzia-chip__x" onClick={fermer} title="Ne plus proposer" aria-label="Ne plus proposer cette conversation">
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}
