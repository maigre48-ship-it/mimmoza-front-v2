// src/spaces/copilot/studio3d/styleFacadeStudio.ts
// =============================================================================
// FACADE-PMR-2 (décision d'Albé du 07/12/2026) — le site envoie au Studio, À CÔTÉ DU DESSIN, le style de façade du brief
// (`styleFacadeBrief`), pour que la vue 3D du Studio prenne le MÊME style que les images, le film et la visite.
//
// Source : la même règle que le serveur (copilot-chat/agent/studio.ts › styleFacadeDuProjet) — le plus RÉCENT de la carte
// « Habiller le projet », thème Matières (traces copilot_action_runs, relues dans le magasin du chat), et d'une phrase du
// chat (« passe la façade en … », messages de l'utilisateur). Aucun style (« Laisser Mimmo choisir ») : rien n'est envoyé,
// le Studio garde le style du dessin.
// Valeur envoyée : l'IDENTIFIANT du kit (« contemporain_bois_zinc »), celui que le worker reçoit dans
// `fiche.habillage_batiments.details.style_facade`. Le Studio le relit sans confiance (mimmozia-studio ›
// src/core/kitFacade/langage.ts › styleFacadeDuMessage, champ `styleFacadeBrief`) ; un style qu'il ne sait pas produire
// est remplacé par celui du dessin, et c'est DIT (« style « X » non disponible en 3D, rendu en « Y » »).
// Module PUR, front seulement (n'entre pas dans copilot-chat).
// =============================================================================
import { habillageDesTraces } from '../../../lib/studio/habillageProjet';
import { styleDuChat, styleFacadeRetenu } from '../../../lib/studio/styleFacade';

/** Nom du champ lu par le Studio à côté du dessin (FACADE-PMR-1, D6). */
export const CHAMP_STYLE_FACADE_BRIEF = 'styleFacadeBrief';

/** Identifiant du style de façade retenu pour la conversation, ou null (aucun style choisi). Pur. */
export function styleFacadeBriefDuChat(
  actionRuns: readonly { readonly params: unknown }[],
  messages: readonly { readonly role: string; readonly text: string; readonly createdAt?: string | null }[],
): string | null {
  const carte = habillageDesTraces(actionRuns.map((r) => r.params)).styleFacade ?? null;
  const chat = styleDuChat(messages
    .filter((m) => m.role === 'user' && typeof m.text === 'string' && typeof m.createdAt === 'string')
    .map((m) => ({ texte: m.text, cree_le: m.createdAt as string })));
  return styleFacadeRetenu(carte, chat)?.id ?? null;
}

/** Complément du message vers le Studio : `{ styleFacadeBrief }`, ou rien. Pur. */
export function complementStyleFacade(id: string | null): { readonly styleFacadeBrief?: string } {
  return id ? { [CHAMP_STYLE_FACADE_BRIEF]: id } : {};
}
