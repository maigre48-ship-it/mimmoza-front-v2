// src/spaces/copilot/rendu/composants/BlocActions.tsx
// UI-2 — Bloc `action` : actions contextuelles proposées par l'orchestrateur, toujours visibles.
// Les actions locales (ouvrir, visualiser…) passent par le workspace, sinon par l'orchestrateur.
import type { ActionProposee, BlocAction } from '@shared/conversation/blocs';
import { LIBELLES_ACTION } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { messageVersOrchestrateur } from '../actions';
import { ouvrirDansWorkspace } from '../workspace';
import { BarreActions } from './communs';

export function BlocActions({ bloc }: { bloc: BlocAction }) {
  const ctx = useRendu();
  const surLocale = (a: ActionProposee) => {
    const titre = a.libelle ?? LIBELLES_ACTION[a.action];
    if (ouvrirDansWorkspace({ genre: a.action === 'visualiser_3d' ? 'bim' : 'livrable', id: a.objet.id, titre, projetId: ctx.projetId, versionProjet: ctx.versionProjet })) return;
    const t = messageVersOrchestrateur(a, ctx);
    if (t) ctx.envoyer?.(t);
  };
  return <BarreActions classe="mzr-actions--visible" actions={bloc.actions} surLocale={surLocale} />;
}
