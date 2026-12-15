// src/spaces/copilot/rendu/composants/BlocActions.tsx
// UI-2 — Bloc `action` : actions contextuelles proposées par l'orchestrateur, toujours visibles.
// Les actions locales (ouvrir, visualiser…) passent par le workspace, sinon par l'orchestrateur.
import type { ActionProposee, BlocAction } from '@shared/conversation/blocs';
import { LIBELLES_ACTION } from '@shared/conversation/blocs';
import { useRendu } from '../contexte';
import { messageVersOrchestrateur } from '../actions';
import { ouvrirDansWorkspace } from '../workspace';
import { BarreActions } from './communs';
import { ReponseMission } from './ReponseMission';
import { RetenirBilan } from './RetenirBilan';
import { estRetenirBilan } from '../retenirBilan';
import { AjouterModule } from './AjouterModule';
import { estCommanderModule } from '../commanderModule';

export function BlocActions({ bloc }: { bloc: BlocAction }) {
  const ctx = useRendu();
  const surLocale = (a: ActionProposee) => {
    const titre = a.libelle ?? LIBELLES_ACTION[a.action];
    if (ouvrirDansWorkspace({ genre: a.action === 'visualiser_3d' ? 'bim' : 'livrable', id: a.objet.id, titre, projetId: ctx.projetId, versionProjet: ctx.versionProjet })) return;
    const t = messageVersOrchestrateur(a, ctx);
    if (t) ctx.envoyer?.(t);
  };
  // BANQUE-DECLENCHEMENT-1 : la réponse à une mission en attente est un champ de saisie, pas un bouton.
  const reponses = bloc.actions.filter((a) => a.action === 'repondre_mission');
  // PARCOURS-AFFICHAGE-1 : « Retenir ce bilan » (second bilan du moteur) a son propre bouton, avec l'état « retenu ».
  const retenir = bloc.actions.filter((a) => a.action !== 'repondre_mission' && estRetenirBilan(a));
  // MISSION-UX-1 (D-MF-2) : « Ajouter ce module » a son propre bouton (visible sans projet, état « demande envoyée »).
  const ajouter = bloc.actions.filter((a) => estCommanderModule(a));
  const autres = bloc.actions.filter((a) => a.action !== 'repondre_mission' && !estRetenirBilan(a) && !estCommanderModule(a));
  return (
    <>
      {reponses.map((a) => <ReponseMission key={`${a.objet.id}:${String(a.contexte?.champ ?? '')}`} action={a} />)}
      {retenir.map((a) => <RetenirBilan key={`retenir:${a.objet.id}`} action={a} />)}
      {ajouter.map((a) => <AjouterModule key={`ajouter:${a.objet.id}:${String(a.contexte?.module ?? '')}`} action={a} />)}
      {autres.length > 0 && <BarreActions classe="mzr-actions--visible" actions={autres} surLocale={surLocale} />}
    </>
  );
}
