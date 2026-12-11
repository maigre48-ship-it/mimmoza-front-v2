// src/spaces/copilot/rendu/composants/ReponseMission.tsx
// BANQUE-DECLENCHEMENT-1, phase 3 — champ de saisie de la carte d'une mission en attente (action `repondre_mission`).
import { useState } from 'react';
import type { ActionProposee } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { formatSaisie, messageReponseMission } from '../reponseMission';

export function ReponseMission({ action }: { action: ActionProposee }) {
  const ctx = useRendu();
  const [valeur, setValeur] = useState('');
  const [envoye, setEnvoye] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const prix = formatSaisie(action) === 'prix_ht_m2';
  const question = typeof action.contexte?.question === 'string' ? action.contexte.question : null;
  // PARCOURS-MISSION-1 (PC-C) : exemple et libellé fournis par le serveur (hauteur / niveaux) ; sinon ceux du terrain bâti.
  const exemple = typeof action.contexte?.exemple === 'string' ? action.contexte.exemple : null;
  const libelleChamp = typeof action.contexte?.libelle_champ === 'string' ? action.contexte.libelle_champ : null;
  if (!ctx.envoyer) return <p className="mzr-secondaire">Répondez à la question de la mission dans la conversation.</p>;
  const envoyer = () => {
    const t = messageReponseMission(action, valeur, ctx.projetId);
    if (!t) { setErreur(prix ? 'Indiquez un prix entre 1 000 et 50 000 € HT/m².' : 'Indiquez votre réponse.'); return; }
    setErreur(null); setEnvoye(true); ctx.envoyer?.(t);
  };
  return (
    <form className="mzr-actions mzr-actions--visible" onSubmit={(e) => { e.preventDefault(); envoyer(); }} aria-label="Répondre à la mission">
      {question && <p className="mzr-secondaire" style={{ width: '100%', margin: 0 }}>{question}</p>}
      <input className="mzr-champ" inputMode={prix ? 'numeric' : 'text'} value={valeur} disabled={envoye}
        placeholder={prix ? 'ex. 7 500' : exemple ?? 'ex. démolition-reconstruction ; surélévation de 600 m² de SDP ; 40 logements'}
        aria-label={prix ? 'Prix de vente HT au m² habitable (logements neufs)' : libelleChamp ?? 'Précision du projet'}
        onChange={(e) => setValeur(e.target.value)} maxLength={300} />
      {prix && <span className="mzr-secondaire">€ HT/m²</span>}
      <button type="submit" className="mzr-bouton" disabled={envoye || !valeur.trim()}>{envoye ? 'Envoyé' : (action.libelle ?? 'Envoyer ma réponse')}</button>
      {erreur && <span className="mzr-secondaire" role="alert">{erreur}</span>}
    </form>
  );
}
