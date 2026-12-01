// src/spaces/copilot/rendu/composants/BlocTexteRendu.tsx
// UI-2 — Bloc `texte` : Markdown rendu par le convertisseur ASSAINI existant du chat (markdownToSafeHtml).
import type { BlocTexte } from '@shared/conversation/blocs';
import { markdownToSafeHtml } from '../../utils/exportCopilotPdf';
import { BarreActions } from './communs';

export function BlocTexteRendu({ bloc }: { bloc: BlocTexte }) {
  return (
    <>
      <div className="copilot-message-markdown mzr-texte" dangerouslySetInnerHTML={{ __html: markdownToSafeHtml(bloc.markdown) }} />
      {bloc.actions && <BarreActions actions={bloc.actions} />}
    </>
  );
}
