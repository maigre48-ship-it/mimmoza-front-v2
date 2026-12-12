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
      // UI-CAPTURES-1 : largeur bornée au conteneur (sans cela le bandeau prenait la largeur de son texte et débordait
      // de l'écran d'un téléphone), texte à la taille des autres mentions de l'accueil, titre sur deux lignes au plus
      // (sur une seule ligne, un téléphone n'en montrait rien).
      style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 auto 12px', width: '100%', maxWidth: 720, boxSizing: 'border-box', padding: '8px 12px', borderRadius: 12, background: 'rgba(15,23,42,.05)', fontSize: 13 }}>
      <MessageSquare size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span title={proposition.titre} style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere', lineHeight: 1.35 }}>
        Dernière conversation : « {proposition.titre} »
      </span>
      <button type="button" className="mzia-chip" style={{ flexShrink: 0, cursor: 'pointer' }} aria-label={`Reprendre la conversation « ${proposition.titre} »`} onClick={() => void useCopilotStore.getState().selectConversation(proposition.id)}>
        Reprendre
      </button>
      {/* MISSION-CHAT-3 : cible de 24 × 24 px au moins (la classe commune fait 16 × 16 sur ordinateur). La taille est dans
          MimmozIAPage.css (.mzia-chip__x--24), pas en style direct : sur téléphone la règle des 44 px doit l'emporter. */}
      <button type="button" className="mzia-chip__x mzia-chip__x--24" style={{ flexShrink: 0 }} onClick={fermer} title="Ne plus proposer" aria-label="Ne plus proposer cette conversation">
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}
