// src/spaces/copilot/rendu/composants/FicheRelectureResume.tsx
// FICHE-DOCUMENT-1 — fiche de relecture (M03) dans le fil : RÉSUMÉ court + boutons de téléchargement de la fiche
// complète (PDF / Word, générée dans le navigateur à partir du texte reçu, sans appel réseau). Affiché seulement pour un
// bloc de texte marqué ID_BLOC_FICHE_DOCUMENT (interrupteur serveur COPILOT_FICHE_RELECTURE_DOCUMENT) dont le texte se
// relit ; sinon BlocTexteRendu affiche la fiche entière, comme avant.
import { useState } from 'react';
import type { BlocTexte } from '@shared/conversation/blocs';
import { markdownToSafeHtml } from '../../utils/exportCopilotPdf';
import { markdownResume, resumerFiche, type FicheLue } from '../export/ficheRelectureDocument';
import { BarreActions } from './communs';

export function FicheRelectureResume({ bloc, fiche }: { bloc: BlocTexte; fiche: FicheLue }) {
  const [enCours, setEnCours] = useState<'pdf' | 'docx' | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const exporter = async (format: 'pdf' | 'docx') => {
    setEnCours(format); setErreur(null);
    try {
      const { exporterFicheRelecture } = await import('../export/exporterFicheRelecture');
      await exporterFicheRelecture(format, fiche);
    } catch { setErreur('Le document n’a pas pu être généré. Réessayez.'); } finally { setEnCours(null); }
  };
  return (
    <>
      <div className="copilot-message-markdown mzr-texte" dangerouslySetInnerHTML={{ __html: markdownToSafeHtml(markdownResume(resumerFiche(fiche))) }} />
      <div className="mzr-actions" role="group" aria-label="Télécharger la fiche de relecture complète">
        <button type="button" className="mzr-bouton mzr-bouton--discret" disabled={enCours !== null} onClick={() => { void exporter('pdf'); }}>{enCours === 'pdf' ? 'Génération…' : 'Télécharger la fiche de relecture (PDF)'}</button>
        <button type="button" className="mzr-bouton mzr-bouton--discret" disabled={enCours !== null} onClick={() => { void exporter('docx'); }}>{enCours === 'docx' ? 'Génération…' : 'Télécharger la fiche de relecture (Word)'}</button>
        {erreur && <span role="alert" className="mzr-secondaire">{erreur}</span>}
      </div>
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </>
  );
}
