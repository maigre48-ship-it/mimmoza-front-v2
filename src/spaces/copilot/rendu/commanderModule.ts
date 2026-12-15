// src/spaces/copilot/rendu/commanderModule.ts
// MISSION-UX-1 (D-MF-2) — bouton « Ajouter ce module » sous un livrable de M07 retiré faute d'achat. L'action
// `commander_module` { module, adresse? } est émise par le serveur (livrablesM07.ts, `blocCommanderModule`) seulement
// interrupteur COPILOT_M07_LIVRABLES_ACHETES allumé et module « disponible » dans la grille lue. Le clic envoie l'action
// au chat ; le serveur (copilot-chat/agent/commande-module.ts) rouvre le configurateur avec le module coché. Aucun prix
// n'est lu ni écrit ici : le configurateur les calcule depuis la grille du bloc. Comme reponseMission.ts, un message sans
// projet connu utilise le projet de repli « mission-sans-projet » (le serveur ne s'en sert pas). Module pur.
import {
  encoderAction, validerActionUtilisateur, type ActionProposee,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { estCodeModule } from '../../../../supabase/functions/_shared/mission-carte/configurateur.ts';
import { PROJET_SANS_PROJET_REPONSE } from './reponseMission.ts';

/** = LIBELLE_AJOUTER_MODULE de _shared/mission-file/livrablesM07.ts (testé égal). */
export const LIBELLE_AJOUTER_MODULE = 'Ajouter ce module';

/** L'action proposée est-elle le bouton « Ajouter ce module » (module du catalogue) ? */
export function estCommanderModule(a: ActionProposee): boolean {
  return a.action === 'commander_module' && estCodeModule(a.contexte?.module);
}

/** Message envoyé au chat (libellé lisible + action), ou null si l'action n'est pas celle-ci. */
export function messageCommanderModule(a: ActionProposee, ctx: { projetId?: string; versionProjet?: string }): string | null {
  if (!estCommanderModule(a)) return null;
  const module = a.contexte!.module as string;
  const adresse = typeof a.contexte?.adresse === 'string' && a.contexte.adresse.trim() ? a.contexte.adresse.trim().slice(0, 200) : null;
  const r = validerActionUtilisateur({
    action: 'commander_module', projetId: ctx.projetId ?? PROJET_SANS_PROJET_REPONSE,
    ...(ctx.projetId && ctx.versionProjet ? { versionProjet: ctx.versionProjet } : {}),
    objet: a.objet, contexte: { module, ...(adresse ? { adresse } : {}) },
  });
  return r.ok ? encoderAction(r.action, `${a.libelle ?? LIBELLE_AJOUTER_MODULE} (${module})`) : null;
}
