// src/spaces/copilot/studio3d/bim/MaquetteBim.tsx — BIM-04 (29/11/2026)
// =============================================================================
// POINT D'ENTRÉE de la visionneuse IFC (lot BIM-05) depuis le BIM du site. Seul endroit où BIM-04 l'appelle :
//   <MaquetteBim urlIfc chiffrage lotsInitiaux onFermer onProduire />
//   · `chiffrage`    : le chiffrage COURANT (même objet que le bilan et la carte du chat) — toujours passé ;
//   · `lotsInitiaux` : lots déjà sélectionnés à l'ouverture (clic sur un lot du tableau, « montre-moi le gros œuvre ») ;
//                      [] : ouverture sans sélection (« Ouvrir la maquette BIM ») ; prop de `VisionneuseIfcProps` (BIM-05).
//   · sans IFC reçu du Studio : on propose de la produire (commande bim-maquette-ifc) au lieu d'une erreur.
// =============================================================================
import { Suspense } from 'react';
import { VisionneuseIfcParesseuse as Visionneuse } from '../visionneuseIfc';
import type { Chiffrage, CodeLot } from '../../../../lib/bim/contratChiffrage';

export function MaquetteBim({ urlIfc, nomIfc, chiffrage, lotsInitiaux, isoler, onFermer, onProduire, note }: {
  urlIfc: string | null;
  nomIfc?: string | null;
  chiffrage: Chiffrage | null;
  lotsInitiaux: readonly CodeLot[];
  /** BIM-16 : seuls ces lots visibles (« montre-moi seulement l'électricité »). */
  isoler?: boolean;
  onFermer: () => void;
  onProduire: () => void;
  note?: string | null;
}) {
  if (!urlIfc) {
    return <div className="mzbim__maquette-vide" role="status">
      <p>La maquette BIM (IFC) n’a pas encore été produite par le Studio pour ce projet.</p>
      <div className="mzbim__actions">
        <button type="button" className="mzbim__btn is-primaire" onClick={onProduire}>Produire la maquette BIM (IFC)</button>
        <button type="button" className="mzbim__btn" onClick={onFermer}>Fermer</button>
      </div>
      {note && <p className="mzbim__note">{note}</p>}
    </div>;
  }
  return <Suspense fallback={<p className="mzbim__note" role="status">Ouverture de la maquette…</p>}>
    <Visionneuse source={{ url: urlIfc, ...(nomIfc ? { nom: nomIfc } : {}) }} chiffrage={chiffrage} lotsInitiaux={lotsInitiaux} isolerInitial={isoler === true} onFermer={onFermer} titre="Maquette BIM du projet" />
  </Suspense>;
}
