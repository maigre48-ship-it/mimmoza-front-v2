// src/spaces/copilot/studio3d/bim/LivraisonMissionOnglet.tsx — PANNEAU-PLANS-1 (18/12/2026)
// Onglets « Maquette 3D et coût travaux » / « Plans de principe cotés » du panneau latéral (Espace 3D) quand une mission
// à la carte les a livrés : bloc « Livré dans la mission » (modules, bouton qui fait défiler le fil jusqu'au livrable,
// fichiers déjà listés dans la réponse), puis l'écran du Studio présenté comme un complément facultatif sur le PC.
// Sans livraison : l'écran du Studio seul, avec le même intertitre (jamais « bloquée »).
import { useState, type ReactNode } from 'react';
import { allerAuLivrableMission, TITRE_LIVRE_MISSION, type DocumentMission, type LivraisonOnglet } from '../missionLivree';
import { resoudreMediaSupabase } from '../../rendu/medias';
import './Bim.css';

function nomFichier(d: DocumentMission): string {
  const base = d.titre.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'livrable';
  return d.format ? `${base}.${d.format.toLowerCase()}` : base;
}

export function LivraisonMissionOnglet({ livraison, titreStudio, couleur, children }: {
  livraison: LivraisonOnglet | null;
  /** Intertitre de l'écran du Studio (« Dossier complet par le Studio (sur le PC) »…). */
  titreStudio: string;
  couleur: string;
  /** Écran du Studio (commande, suivi, livrables conservés), inchangé. */
  children: ReactNode;
}) {
  const [note, setNote] = useState<string | null>(null);
  const voir = () => setNote(livraison && allerAuLivrableMission(livraison) ? null : 'Le livrable est dans la réponse de la mission, plus haut dans la conversation.');
  const telecharger = async (d: DocumentMission) => {
    if (!d.media) return;
    const url = await resoudreMediaSupabase(d.media, nomFichier(d));
    if (!url) { setNote('Lien indisponible pour l’instant : réessayez dans un instant.'); return; }
    setNote(null);
    const a = document.createElement('a'); a.href = url; a.download = nomFichier(d); a.rel = 'noopener'; a.click();
  };
  return <>
    {livraison && <section className="mzbim mzbim--mission" style={{ ['--etape' as string]: couleur }} aria-label={TITRE_LIVRE_MISSION}>
      <p className="mzbim__titre">✓ {TITRE_LIVRE_MISSION}</p>
      <ul className="mzbim__mission-modules">{livraison.modules.map((m) => <li key={m.code}>{m.libelle} <span className="mzbim__sous">({m.code})</span></li>)}</ul>
      <div className="mzbim__actions">
        <button type="button" className="mzbim__btn is-primaire" onClick={voir}>Voir dans la conversation</button>
        {livraison.documents.filter((d) => d.media).map((d) => <button key={`${d.titre}|${d.format}`} type="button" className="mzbim__btn"
          onClick={() => void telecharger(d)} aria-label={`Télécharger ${d.titre} (${d.format})`}>Télécharger {d.format || 'le fichier'}<span className="mzbim__sous"> · {d.titre}</span></button>)}
      </div>
      {note && <p className="mzbim__note" role="status">{note}</p>}
    </section>}
    <p className="mzbim__section mzbim__section--studio">{titreStudio}</p>
    {livraison && <p className="mzbim__note">Facultatif : le Studio, ouvert sur votre PC, produit en plus le dossier détaillé à partir de sa propre maquette.</p>}
    {children}
  </>;
}
