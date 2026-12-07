// src/spaces/copilot/studio3d/bim/EcranPlansArchitecte.tsx — BIM-10 : ÉCRAN DÉDIÉ « Plans d'architecte » de l'Espace 3D :
// dossier de plans (PDF / DXF) tiré de la MÊME maquette que le BIM (commande `plans-architecte` du Studio), livrables
// conservés et re-téléchargeables. Le clic sur « Produire » vaut confirmation (aucune question redemandée).
import { useState } from 'react';
import { commanderPlans } from './commandePlans';
import { COULEUR_ETAPE_PLANS } from './parcoursBim';
import { ListeLivrablesBim } from './ListeLivrablesBim';
import { SuiviBim } from './SuiviBim';
// SITE-CHAINE-1 : version du dernier dossier de plans (« Version des plans : pd1-… »).
import { LigneVersionPlans } from '../LigneVersionPlans';
import './Bim.css';

export function EcranPlansArchitecte({ conversationId }: { conversationId: string | null }) {
  const [envois, setEnvois] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [format, setFormat] = useState<'A3' | 'A1'>('A3');
  const produire = () => { const r = commanderPlans(conversationId, format); if (r.ok) { setEnvois((e) => [...e.slice(-3), r.appelId]); setNote(null); } else setNote(`Rien n’a été envoyé : ${r.erreur}.`); };
  return <section className="mzbim" style={{ ['--etape' as string]: COULEUR_ETAPE_PLANS }} aria-label="Plans d’architecte">
    <p className="mzbim__note">Masse, niveaux, coupes, façades, toiture, structure, fluides par lot et nomenclatures, en PDF et DXF, tirés de la même maquette que la maquette BIM et le chiffrage.</p>
    <div className="mzbim__actions">
      <label className="mzbim__sous">Format <select value={format} onChange={(e) => setFormat(e.target.value === 'A1' ? 'A1' : 'A3')}><option value="A3">A3</option><option value="A1">A1</option></select></label>
      <button type="button" className="mzbim__btn is-primaire" disabled={!conversationId} onClick={produire}>Produire le dossier de plans</button>
    </div>
    {note && <p className="mzbim__alerte" role="status">{note}</p>}
    <SuiviBim appelIds={envois} />
    <LigneVersionPlans conversationId={conversationId} className="mzbim__note" />
    <ListeLivrablesBim conversationId={conversationId} sortes={['plan-pdf', 'plan-dxf', 'plan-autre']} titre="Dossiers de plans conservés" />
  </section>;
}
