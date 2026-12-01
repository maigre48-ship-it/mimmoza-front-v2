// src/spaces/copilot/rendu/actions.ts
// =============================================================================
// UI-2 — Actions contextuelles des blocs (module pur, testé par node --test).
// Deux familles :
//   · actions LOCALES (ouvrir dans le workspace, télécharger, commencer la visite, visualiser en 3D) : aucun
//     message, l'interface agit seule ;
//   · actions transmises à l'ORCHESTRATEUR : message lisible + bloc ```mimmoza-action``` (contrat), avec
//     projet, version et objet ; l'utilisateur ne recopie jamais d'identifiant.
// Sans projet connu, une action à transmettre est indisponible (bouton non affiché) : rien n'est deviné.
// =============================================================================
import {
  encoderAction, phraseAction, validerActionUtilisateur,
  type ActionProposee, type ActionUtilisateur, type Contexte, type NomAction, type ObjetCible,
} from '../../../../supabase/functions/_shared/conversation/blocs.ts';

export const ACTIONS_LOCALES: ReadonlySet<NomAction> = new Set<NomAction>(['ouvrir_livrable', 'telecharger', 'commencer_visite', 'visualiser_3d']);

export interface ContexteProjet { readonly projetId?: string; readonly versionProjet?: string }

/** Action complète pour l'orchestrateur, ou null si le projet n'est pas connu ou si l'action est invalide. */
export function construireAction(p: { action: NomAction; objet: ObjetCible; contexte?: Contexte }, ctx: ContexteProjet, versionObjet?: string): ActionUtilisateur | null {
  if (!ctx.projetId) return null;
  const brut = {
    action: p.action, projetId: ctx.projetId,
    ...(versionObjet ?? ctx.versionProjet ? { versionProjet: versionObjet ?? ctx.versionProjet } : {}),
    objet: p.objet,
    ...(p.contexte ? { contexte: p.contexte } : {}),
  };
  const r = validerActionUtilisateur(brut);
  return r.ok ? r.action : null;
}

/** Texte à envoyer dans le chat (libellé lisible + bloc d'action), ou null si l'action n'est pas transmissible. */
export function messageDAction(p: ActionProposee, ctx: ContexteProjet, nomObjet?: string, versionObjet?: string): string | null {
  if (ACTIONS_LOCALES.has(p.action)) return null;
  return messageVersOrchestrateur(p, ctx, nomObjet, versionObjet);
}

/** Même message, sans le filtre des actions locales : repli quand le workspace n'a pas pris la demande. */
export function messageVersOrchestrateur(p: ActionProposee, ctx: ContexteProjet, nomObjet?: string, versionObjet?: string): string | null {
  const a = construireAction(p, ctx, versionObjet);
  if (!a) return null;
  return encoderAction(a, p.libelle ? (nomObjet ? `${p.libelle} — ${nomObjet}` : p.libelle) : phraseAction(p.action, nomObjet));
}

/** Une action proposée est-elle affichable dans ce contexte ? (locale : toujours ; sinon : projet connu). */
export function actionDisponible(p: { action: NomAction }, ctx: ContexteProjet): boolean {
  return ACTIONS_LOCALES.has(p.action) || !!ctx.projetId;
}
