// src/spaces/copilot/rendu/composants/RetenirBilan.tsx
// PARCOURS-AFFICHAGE-1 — bouton « Retenir ce bilan » du second bilan (DPGF du service moteur). Après le clic, l'état
// « retenu » est visible (bouton désactivé, message) ; la confirmation vient de la réponse suivante du chat (le serveur
// enregistre le choix). Aucun remplacement automatique du bilan de M13.
// MISSION-UX-1 : au montage (donc au rechargement de la conversation), l'état est RELU dans la mission
// (`ctx.lireBilanRetenu`, pont `etat.mission_pont.bilanRetenu`, aucune table). Retenu → « Bilan retenu » + « enregistré
// dans la mission ». Rien d'enregistré, lecture impossible ou lecteur absent : affichage d'avant, à l'identique.
import { useEffect, useState } from 'react';
import type { ActionProposee } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLE_RETENIR, messageRetenirBilan } from '../retenirBilan';
import { cleMissionValide } from '../bilanRetenu';

/** D'où vient l'état « retenu » : clic dans cette page, ou relu dans la mission. */
export type OrigineRetenu = 'clic' | 'mission';

export function RetenirBilan({ action, retenuInitial = false, origineInitiale = 'clic' }: { action: ActionProposee; retenuInitial?: boolean; origineInitiale?: OrigineRetenu }) {
  const ctx = useRendu();
  const [retenu, setRetenu] = useState(retenuInitial);
  const [origine, setOrigine] = useState<OrigineRetenu>(origineInitiale);
  const cle = action.contexte?.mission;
  const lire = ctx.lireBilanRetenu;
  useEffect(() => {
    if (!lire || !cleMissionValide(cle)) return;
    let actif = true;
    void lire(cle).then((r) => { if (actif && r === true) { setRetenu(true); setOrigine('mission'); } }).catch(() => undefined);
    return () => { actif = false; };
  }, [lire, cle]);
  if (!ctx.envoyer) return null;
  const message = messageRetenirBilan(action, ctx);
  if (!message) return null;
  return (
    <div className="mzr-actions mzr-actions--visible mzr-retenir-bilan" role="group" aria-label="Second bilan">
      <button type="button" className={`mzr-bouton${retenu ? ' mzr-bouton--discret' : ''}`} disabled={retenu} aria-pressed={retenu}
        onClick={(e) => { e.stopPropagation(); if (retenu) return; setRetenu(true); setOrigine('clic'); ctx.envoyer?.(message); }}>
        {retenu ? 'Bilan retenu' : action.libelle ?? LIBELLE_RETENIR}
      </button>
      {retenu
        ? origine === 'mission'
          ? <p className="mzr-secondaire" role="status" style={{ width: '100%', margin: 0 }}>Choix enregistré dans la mission : ce second bilan (travaux de la DPGF du moteur) est le bilan de référence de la mission.</p>
          : <p className="mzr-secondaire" role="status" style={{ width: '100%', margin: 0 }}>Choix envoyé : ce second bilan (travaux de la DPGF du moteur) devient le bilan de référence de la mission ; la réponse suivante le confirme.</p>
        : <p className="mzr-secondaire" style={{ width: '100%', margin: 0 }}>Le bilan de M13 reste celui de la mission tant que vous ne retenez pas celui-ci.</p>}
    </div>
  );
}
