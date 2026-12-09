// src/spaces/copilot/rendu/composants/RetenirBilan.tsx
// PARCOURS-AFFICHAGE-1 — bouton « Retenir ce bilan » du second bilan (DPGF du service moteur). Après le clic, l'état
// « retenu » est visible (bouton désactivé, message) ; la confirmation vient de la réponse suivante du chat (le serveur
// enregistre le choix). Aucun remplacement automatique du bilan de M13.
import { useState } from 'react';
import type { ActionProposee } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLE_RETENIR, messageRetenirBilan } from '../retenirBilan';

export function RetenirBilan({ action, retenuInitial = false }: { action: ActionProposee; retenuInitial?: boolean }) {
  const ctx = useRendu();
  const [retenu, setRetenu] = useState(retenuInitial);
  if (!ctx.envoyer) return null;
  const message = messageRetenirBilan(action, ctx);
  if (!message) return null;
  return (
    <div className="mzr-actions mzr-actions--visible mzr-retenir-bilan" role="group" aria-label="Second bilan">
      <button type="button" className={`mzr-bouton${retenu ? ' mzr-bouton--discret' : ''}`} disabled={retenu} aria-pressed={retenu}
        onClick={(e) => { e.stopPropagation(); if (retenu) return; setRetenu(true); ctx.envoyer?.(message); }}>
        {retenu ? 'Bilan retenu' : action.libelle ?? LIBELLE_RETENIR}
      </button>
      {retenu
        ? <p className="mzr-secondaire" role="status" style={{ width: '100%', margin: 0 }}>Choix envoyé : ce second bilan (travaux de la DPGF du moteur) devient le bilan de référence de la mission ; la réponse suivante le confirme.</p>
        : <p className="mzr-secondaire" style={{ width: '100%', margin: 0 }}>Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.</p>}
    </div>
  );
}
