// src/spaces/copilot/studio3d/bim/ListeLivrablesBim.tsx — BIM-10 : liste « Livrables BIM » (écran BIM, écran Plans,
// carte du chat) : sorte, fichier, date, taille, version / empreinte ; re-téléchargement par lien signé demandé au clic.
import { useState } from 'react';
import { dateTexte, tailleTexte, type SorteLivrable } from '../../../../lib/bim/livrablesBim';
import { lienLivrable, useLivrablesBim } from './useLivrablesBim';

export function ListeLivrablesBim({ conversationId, empreinte = null, sortes, max = 12, titre = 'Livrables BIM' }: {
  conversationId: string | null; empreinte?: string | null; sortes?: readonly SorteLivrable[]; max?: number; titre?: string;
}) {
  const l = useLivrablesBim(conversationId, empreinte);
  const [note, setNote] = useState<string | null>(null);
  const liste = l.liste.filter((x) => !sortes || sortes.includes(x.sorte));
  const ouvrir = async (chemin: string) => {
    const url = await lienLivrable(chemin);
    if (!url) { setNote('Lien indisponible pour l’instant : réessayez dans un instant.'); return; }
    setNote(null);
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.click();
  };
  if (!conversationId) return null;
  return <div className="mzbim__livrables" aria-label={titre}>
    <p className="mzbim__section">{titre} <button type="button" className="mzbim__lien" onClick={l.rafraichir} title="Relire la liste">↻</button></p>
    {liste.length === 0
      ? <p className="mzbim__note">{l.charge ? 'Aucun livrable conservé pour ce projet pour l’instant : ils s’ajoutent ici dès que le Studio les produit.' : 'Lecture des livrables…'}</p>
      : <table className="mzbim__table">
        <thead><tr><th>Livrable</th><th>Date</th><th className="n">Taille</th><th>Version</th><th /></tr></thead>
        <tbody>{liste.slice(0, max).map((x) => <tr key={x.chemin}>
          <td title={x.nom}>{x.libelleSorte}<span className="mzbim__sous"> · {x.nom}</span></td>
          <td>{dateTexte(x.date)}</td><td className="n">{tailleTexte(x.taille)}</td>
          <td className="mzbim__sous">{x.empreinte ?? '—'}</td>
          <td><button type="button" className="mzbim__btn" onClick={() => void ouvrir(x.chemin)}>Télécharger</button></td>
        </tr>)}</tbody>
      </table>}
    {liste.length > max && <p className="mzbim__sous">… et {liste.length - max} plus ancien(s).</p>}
    {(note ?? l.note) && <p className="mzbim__note" role="status">{note ?? l.note}</p>}
  </div>;
}
