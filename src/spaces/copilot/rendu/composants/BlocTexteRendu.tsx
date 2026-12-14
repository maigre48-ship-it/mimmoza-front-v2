// src/spaces/copilot/rendu/composants/BlocTexteRendu.tsx
// UI-2 — Bloc `texte` : Markdown rendu par le convertisseur ASSAINI existant du chat (markdownToSafeHtml).
import type { BlocTexte } from '@shared/conversation/blocs';
import { markdownToSafeHtml } from '../../utils/exportCopilotPdf';
// Décision n° 17 (14/12) : « [H] » écrit « hypothèse » en toutes lettres à l'affichage.
import { hypotheseEnToutesLettres } from '../../utils/hypotheseLisible';
import { BarreActions } from './communs';
import { ficheDuBloc } from '../export/ficheRelectureDocument';
import { FicheRelectureResume } from './FicheRelectureResume';

export function BlocTexteRendu({ bloc }: { bloc: BlocTexte }) {
  // FICHE-DOCUMENT-1 : fiche de relecture marquée par le serveur (COPILOT_FICHE_RELECTURE_DOCUMENT) → résumé + téléchargement.
  const fiche = ficheDuBloc(bloc);
  if (fiche) return <FicheRelectureResume bloc={bloc} fiche={fiche} />;
  return (
    <>
      <div className="copilot-message-markdown mzr-texte" dangerouslySetInnerHTML={{ __html: markdownToSafeHtml(hypotheseEnToutesLettres(bloc.markdown)) }} />
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </>
  );
}
