// src/spaces/copilot/rendu/composants/AjouterModule.tsx
// MISSION-UX-1 (D-MF-2) — bouton « Ajouter ce module » (action `commander_module`) sous la proposition d'achat d'un
// livrable de M07 retiré. Après le clic : bouton désactivé et message ; le configurateur arrive dans la réponse suivante
// (prix et total calculés par le catalogue, rien n'est débité avant « Valider la mission » puis la confirmation).
import { useState } from 'react';
import type { ActionProposee } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLE_AJOUTER_MODULE, messageCommanderModule } from '../commanderModule';

export function AjouterModule({ action }: { action: ActionProposee }) {
  const ctx = useRendu();
  const [envoye, setEnvoye] = useState(false);
  if (!ctx.envoyer) return null;
  const message = messageCommanderModule(action, ctx);
  if (!message) return null;
  const module = String(action.contexte?.module ?? '');
  return (
    <div className="mzr-actions mzr-actions--visible mzr-ajouter-module" role="group" aria-label={`Ajouter le module ${module}`}>
      <button type="button" className={`mzr-bouton${envoye ? ' mzr-bouton--discret' : ''}`} disabled={envoye} aria-pressed={envoye}
        onClick={(e) => { e.stopPropagation(); if (envoye) return; setEnvoye(true); ctx.envoyer?.(message); }}>
        {envoye ? 'Demande envoyée' : action.libelle ?? LIBELLE_AJOUTER_MODULE}
      </button>
      {envoye
        ? <p className="mzr-secondaire" role="status" style={{ width: '100%', margin: 0 }}>Le configurateur de la mission s’ouvre dans la réponse suivante avec le module {module} coché ; rien n’est débité avant votre validation.</p>
        : <p className="mzr-secondaire" style={{ width: '100%', margin: 0 }}>Ouvre le configurateur avec ce module coché ; prix et total y sont calculés par le catalogue.</p>}
    </div>
  );
}
