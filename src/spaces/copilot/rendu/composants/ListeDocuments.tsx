// src/spaces/copilot/rendu/composants/ListeDocuments.tsx
// UI-2 — Liste de documents (ex. dossier banque) : titre, format, taille, statut réel ; téléchargement du fichier
// signé quand il existe ; ouverture dans le workspace au clic sur la ligne.
import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, type LucideIcon } from 'lucide-react';
import type { BlocListeDocuments, DocumentProjet } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { LIBELLES_STATUT, tailleTexte } from '../format';
import { ouvrirDansWorkspace } from '../workspace';
import { BarreActions, TitreBloc } from './communs';

const ICONE: Partial<Record<DocumentProjet['format'], LucideIcon>> = { XLSX: FileSpreadsheet, CSV: FileSpreadsheet };

function LigneDocument({ d }: { d: DocumentProjet }) {
  const ctx = useRendu();
  const [erreur, setErreur] = useState(false);
  const Icone = ICONE[d.format] ?? FileText;
  const pret = d.statut === 'pret';
  const nom = `${d.titre}.${d.format.toLowerCase()}`;
  return (
    <li className="mzr-document">
      <button type="button" className="mzr-document__corps" disabled={!pret}
        onClick={() => ouvrirDansWorkspace({ genre: 'document', id: d.id, titre: d.titre, projetId: ctx.projetId, versionProjet: d.versionSource ?? ctx.versionProjet, media: d.media ?? null })}
        aria-label={`${d.titre}, ${d.format}${pret ? ' — ouvrir' : ` — ${LIBELLES_STATUT[d.statut]}`}`}>
        <Icone size={20} aria-hidden className="mzr-document__icone" />
        <span className="mzr-document__titre">{d.titre}</span>
        <span className="mzr-secondaire">{[d.format, tailleTexte(d.tailleOctets)].filter(Boolean).join(' · ')}</span>
        {!pret && <span className={`mzr-statut mzr-statut--${d.statut}`}>{LIBELLES_STATUT[d.statut]}</span>}
      </button>
      {pret && d.media && (
        <button type="button" className="mzr-bouton mzr-bouton--discret" aria-label={`Télécharger ${d.titre}`} onClick={async () => {
          const url = await ctx.resoudreMedia(d.media!, nom);
          if (!url) { setErreur(true); return; }
          const a = document.createElement('a'); a.href = url; a.download = nom; a.rel = 'noopener'; a.click();
        }}><Download size={16} aria-hidden />{erreur ? ' Inaccessible' : ''}</button>
      )}
    </li>
  );
}

export function ListeDocuments({ bloc }: { bloc: BlocListeDocuments }) {
  return (
    <section className="mzr-bloc" aria-label={bloc.titre ?? 'Documents'}>
      {bloc.titre && <TitreBloc>{bloc.titre}</TitreBloc>}
      <ul className="mzr-documents">{bloc.documents.map((d) => <LigneDocument key={d.id} d={d} />)}</ul>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </section>
  );
}
