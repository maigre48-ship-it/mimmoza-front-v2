// src/spaces/copilot/studio3d/CarteMaquette3D.tsx
// =============================================================================
// TOUT-EN-LIGNE-1 — bouton « Ouvrir la maquette 3D » sous la réponse de Mimmo (carte `maquette_3d` d'un outil : 3D
// préparée, ou maquette proposée par M07 de la mission à la carte). Un clic : événement mimmoza:ouvrir-maquette-3d,
// MimmozIAPage dessine la maquette et ouvre /maquette-3d/<id>. Rendu seulement si CONVERGENCE_3D_SITE_ACTIF (CopilotMessage).
// =============================================================================
import { useState } from 'react';
import { ArrowUpRight, Box } from 'lucide-react';
import { COPILOT_THEME as T } from '../components/copilotTheme';
import { demanderOuvertureMaquette, type CarteMaquette3D as Carte } from './carteMaquette3D';

export const MESSAGE_SANS_ECOUTEUR = 'La maquette 3D ne s’ouvre pas depuis cette page : ouvrez la conversation dans MimmozIA puis cliquez de nouveau.';

export function CarteMaquette3D({ carte }: { carte: Carte }) {
  const [etat, setEtat] = useState<{ attente: boolean; notice: string }>({ attente: false, notice: '' });
  const ouvrir = () => {
    if (etat.attente) return;
    setEtat({ attente: true, notice: '' });
    const prise = demanderOuvertureMaquette(carte, (m) => setEtat({ attente: false, notice: m ?? '' }));
    if (!prise) setEtat({ attente: false, notice: MESSAGE_SANS_ECOUTEUR });
  };
  const p = carte.proposition;
  return (
    <div className="carte-maquette-3d" style={{ margin: '8px 0', padding: 12, border: `1px solid ${T.border}`, borderRadius: 12, background: '#f8fafc' }}>
      <button type="button" onClick={ouvrir} disabled={etat.attente} aria-busy={etat.attente}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 10, border: 'none', background: T.accent, color: '#fff', fontWeight: 600, fontSize: 14, cursor: etat.attente ? 'wait' : 'pointer' }}>
        <Box size={16} aria-hidden="true" /> {etat.attente ? 'Ouverture de la maquette…' : carte.libelle} <ArrowUpRight size={16} aria-hidden="true" />
      </button>
      {p && <p style={{ margin: '8px 0 0', color: T.textMuted, fontSize: 12 }}>
        Proposition indicative Mimmoza — {p.parcelles.length > 1 ? `${p.parcelles.length} parcelles` : `parcelle ${p.parcelles[0]}`}{p.programme.nb_logements !== null ? `, ${p.programme.nb_logements} logement(s) au programme` : ''} ; à faire vérifier par un professionnel.
      </p>}
      {carte.bons?.length ? <p style={{ margin: '6px 0 0', color: T.textMuted, fontSize: 12 }}>
        {carte.bons.map((b) => b.libelle).join(' et ')} : déjà commandé{carte.bons.length > 1 ? 's' : ''} dans la mission — à lancer dans « Images &amp; film pro » ; débité{carte.bons.length > 1 ? 's' : ''} seulement à la livraison.
      </p> : null}
      {etat.notice && <p role="status" style={{ margin: '8px 0 0', color: '#9a3412', fontSize: 13 }}>{etat.notice}</p>}
    </div>
  );
}
