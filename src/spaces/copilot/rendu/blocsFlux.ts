// src/spaces/copilot/rendu/blocsFlux.ts
// =============================================================================
// Intégration MPP 2 — raccord demandé par l'agent B (COORDINATION-UI, section « Agent B ») : pendant le flux, un message
// ne reçoit ses composants QUE depuis l'événement SSE final `{ type: 'blocs', final: true }`. Les événements
// intermédiaires (`final: false`, progression du tour) sont ignorés ; les jetons ne portent jamais de composant affiché
// (extraction.ts ignore les ```mimmoza-blocs``` du texte tant que le message est en cours). Module pur (node --test).
// =============================================================================

export interface EvenementBlocs { readonly type: 'blocs'; readonly blocs: unknown; readonly final: boolean }

/** Messages après un événement `blocs` : seul le message en cours de flux reçoit `blocs`, et seulement si `final`. */
export function appliquerEvenementBlocs<M extends { readonly id: string; readonly blocs?: unknown }>(
  messages: readonly M[], streamingId: string | null, e: EvenementBlocs,
): readonly M[] {
  if (e.final !== true || !streamingId || e.blocs === undefined || e.blocs === null) return messages;
  let change = false;
  const suite = messages.map((m) => {
    if (m.id !== streamingId) return m;
    change = true;
    return { ...m, blocs: e.blocs };
  });
  return change ? suite : messages;
}
