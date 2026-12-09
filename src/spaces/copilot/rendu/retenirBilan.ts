// src/spaces/copilot/rendu/retenirBilan.ts
// PARCOURS-AFFICHAGE-1 — bouton « Retenir ce bilan » du SECOND bilan (DPGF du service moteur, M07 ;
// _shared/mission-file/dossierMoteur.ts, `blocsSecondBilan`). L'action `afficher_bilan` porte
// `contexte { retenir_bilan: 'dpgf_moteur', mission }` ; le serveur la lit (`retenirBilanDuMessage`, jamais le modèle)
// et ne se sert pas du projet. Comme pour la réponse à une mission (reponseMission.ts), un message sans projet connu
// utilise le projet de repli « mission-sans-projet » : AVANT ce lot, le bouton était masqué faute de projet. Module pur.
import {
  encoderAction, validerActionUtilisateur, type ActionProposee,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';
import { PROJET_SANS_PROJET_REPONSE } from './reponseMission.ts';

/** = RETENIR_BILAN de _shared/mission-file/dossierMoteur.ts. */
export const CONTEXTE_RETENIR_BILAN = 'dpgf_moteur';
export const LIBELLE_RETENIR = 'Retenir ce bilan';

/** L'action proposée est-elle le bouton « Retenir ce bilan » du second bilan ? */
export function estRetenirBilan(a: ActionProposee): boolean {
  const m = a.contexte?.mission;
  return a.action === 'afficher_bilan' && a.contexte?.retenir_bilan === CONTEXTE_RETENIR_BILAN && typeof m === 'string' && m.length > 0;
}

/** Message envoyé au chat (libellé lisible + action), ou null si l'action n'est pas celle du second bilan. */
export function messageRetenirBilan(a: ActionProposee, ctx: { projetId?: string; versionProjet?: string }): string | null {
  if (!estRetenirBilan(a)) return null;
  const r = validerActionUtilisateur({
    action: 'afficher_bilan', projetId: ctx.projetId ?? PROJET_SANS_PROJET_REPONSE,
    ...(ctx.projetId && ctx.versionProjet ? { versionProjet: ctx.versionProjet } : {}),
    objet: a.objet, contexte: { retenir_bilan: CONTEXTE_RETENIR_BILAN, mission: a.contexte!.mission as string },
  });
  return r.ok ? encoderAction(r.action, a.libelle ?? LIBELLE_RETENIR) : null;
}
