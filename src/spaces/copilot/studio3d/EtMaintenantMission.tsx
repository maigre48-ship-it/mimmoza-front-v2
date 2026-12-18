// src/spaces/copilot/studio3d/EtMaintenantMission.tsx
// =============================================================================
// MISSION-PARCOURS-1 (18/12/2026) — bloc court « Et maintenant ? » en tête de la réponse d'une mission à la carte
// (« je ne sais pas où aller », Albé). 2 à 4 boutons selon l'état de la mission (missionLivree.ts : actionsEtMaintenant),
// chacun réutilisant un geste EXISTANT : la carte « Ouvrir la maquette 3D » de M07 (événement mimmoza:ouvrir-maquette-3d,
// avec « Images & film pro » et les bons des rendus commandés), les boutons « Dossier banque » et « Compléter la
// brochure » sous la dernière réponse (DocumentsProjet). Rien n'est envoyé à Mimmo, aucun jeton n'est engagé ici.
// =============================================================================
import { useState } from 'react';
import { COPILOT_THEME as T } from '../components/copilotTheme';
import { demanderOuvertureMaquette } from './carteMaquette3D';
import { MESSAGE_SANS_ECOUTEUR } from './BoutonMaquette3D';
import { carteMaquetteMission, demanderDocumentsProjet, type ActionEtMaintenant, type MissionLivree } from './missionLivree';

export const TITRE_ET_MAINTENANT = 'Et maintenant ?';
export const MESSAGE_DOCUMENTS_ABSENTS = 'Les boutons « Dossier banque » et « Brochure » sont sous la dernière réponse de Mimmo.';

export function EtMaintenantMission({ mission, actions }: { mission: MissionLivree; actions: readonly ActionEtMaintenant[] }) {
  const [notice, setNotice] = useState<string | null>(null);
  if (actions.length < 2) return null;
  const faire = (a: ActionEtMaintenant) => {
    setNotice(null);
    if (a.id === 'maquette' || a.id === 'rendus') {
      const carte = carteMaquetteMission(mission, a.id === 'rendus');
      if (!carte) return;
      if (!demanderOuvertureMaquette(carte, setNotice)) setNotice(MESSAGE_SANS_ECOUTEUR);
      return;
    }
    if (!demanderDocumentsProjet(a.id === 'dossier-banque' ? 'dossier-banque' : 'completer-brochure')) setNotice(MESSAGE_DOCUMENTS_ABSENTS);
  };
  return (
    <aside className="mz-et-maintenant" aria-label={TITRE_ET_MAINTENANT}
      style={{ margin: '0 0 10px', padding: '10px 12px', border: `1px solid ${T.border}`, borderRadius: 12, background: '#f8fafc' }}>
      <strong style={{ display: 'block', fontSize: 14, color: T.text, marginBottom: 6 }}>{TITRE_ET_MAINTENANT}</strong>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {actions.map((a, i) => (
          <button key={a.id} type="button" onClick={() => faire(a)}
            style={{ padding: '6px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: 'pointer',
              border: i === 0 ? 'none' : `1px solid ${T.border}`, background: i === 0 ? T.accent : 'transparent', color: i === 0 ? '#fff' : T.text }}>
            {a.libelle}
          </button>
        ))}
      </div>
      {notice && <p role="status" style={{ margin: '6px 0 0', color: '#9a3412', fontSize: 13 }}>{notice}</p>}
    </aside>
  );
}
