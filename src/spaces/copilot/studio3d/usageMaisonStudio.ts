// src/spaces/copilot/studio3d/usageMaisonStudio.ts
// =============================================================================
// FACADE-PMR-3 (décision d'Albé du 07/12/2026) — USAGE de la maison, choisi dans le brief du projet (carte « Habiller le
// projet », à côté du style de façade) et envoyé au Studio À CÔTÉ DU DESSIN (`usageMaison`, comme `styleFacadeBrief`).
// Le Studio s'en sert pour le contrôle d'accessibilité des maisons individuelles (MI-4 : unité de vie au niveau d'accès,
// arrêté du 24/12/2015, art. 13 I ; CCH R.162-5) :
//   - « vente-location » : exigence évaluée ; - « propre-usage » : exemptée ; - inconnu (rien envoyé) : « à vérifier ».
// L'usage ne change pas la géométrie : il n'entre pas dans la version « pd1 » du projet dessiné (Studio).
//
// Mémoire : une trace `copilot_action_runs` (aucun jeton, aucun message du chat), origine « mimmoza-usage-maison » ; le
// serveur (copilot-chat) ne lit que ses propres origines : il l'ignore. Rechargement : la trace revient avec la conversation.
// Par défaut, un projet de PROMOTEUR (étude promoteur rattachée à la conversation, ou étude promoteur active) propose
// « vente ou location » ; sinon : inconnu.
// Module PUR, front seulement (n'entre pas dans copilot-chat).
// =============================================================================

export type UsageMaison = 'vente-location' | 'propre-usage';

/** Nom du champ lu par le Studio à côté du dessin (mimmozia-studio › src/core/accessibilite/usageMaison.ts). */
export const CHAMP_USAGE_MAISON = 'usageMaison';
/** Origine des traces de ce choix (copilot_action_runs.params.origine). */
export const ORIGINE_TRACE_USAGE_MAISON = 'mimmoza-usage-maison';

export const USAGES_MAISON: readonly { readonly id: UsageMaison; readonly libelle: string; readonly description: string }[] = [
  { id: 'vente-location', libelle: 'Vente ou location', description: 'Maison construite pour être vendue, louée ou mise à disposition : l’unité de vie au niveau d’accès est exigée (accessibilité).' },
  { id: 'propre-usage', libelle: 'Usage propre', description: 'Maison construite par son propriétaire pour son propre usage : exemptée de cette exigence.' },
];

const estUsage = (v: unknown): v is UsageMaison => v === 'vente-location' || v === 'propre-usage';

/** Paramètres de la trace du choix (pur). */
export function paramsTraceUsageMaison(usage: UsageMaison, le: string): Record<string, unknown> {
  return { origine: ORIGINE_TRACE_USAGE_MAISON, usage, le };
}

/** Dernier usage CHOISI dans la conversation (traces relues), ou null. Pur. */
export function usageChoisiDesTraces(actionRuns: readonly { readonly params: unknown; readonly createdAt?: string | null }[]): UsageMaison | null {
  let best: { usage: UsageMaison; le: string } | null = null;
  for (const r of actionRuns) {
    const p = r.params && typeof r.params === 'object' ? r.params as Record<string, unknown> : null;
    if (!p || p['origine'] !== ORIGINE_TRACE_USAGE_MAISON || !estUsage(p['usage'])) continue;
    const le = typeof p['le'] === 'string' ? p['le'] : (r.createdAt ?? '');
    if (!best || le >= best.le) best = { usage: p['usage'], le };
  }
  return best?.usage ?? null;
}

/**
 * Projet de PROMOTEUR ? Étude promoteur rattachée à la conversation (clé de `etudeDuChat`, projetChat.ts :
 * « mzia.studio.etude.<conversation> »), ou étude promoteur active. Lecture seule (rien n'est rattaché ici). Pur.
 */
export function estProjetPromoteur(conversationId: string | null, etudeActive: string | null, stockage: { getItem(k: string): string | null } | null): boolean {
  const ok = (v: string | null | undefined): boolean => !!v && /^[\w-]{1,128}$/.test(v);
  if (conversationId) {
    try { if (ok(stockage?.getItem(`mzia.studio.etude.${conversationId}`))) return true; } catch { /* stockage indisponible */ }
  }
  return ok(etudeActive);
}

export type SourceUsageMaison = 'choisi' | 'defaut-promoteur' | 'inconnu';

/** Usage retenu : choisi > défaut « vente ou location » d'un projet de promoteur > inconnu (null). Pur. */
export function usageMaisonRetenu(choisi: UsageMaison | null, projetPromoteur: boolean): { readonly usage: UsageMaison | null; readonly source: SourceUsageMaison } {
  if (choisi) return { usage: choisi, source: 'choisi' };
  if (projetPromoteur) return { usage: 'vente-location', source: 'defaut-promoteur' };
  return { usage: null, source: 'inconnu' };
}

/** Complément du message vers le Studio : `{ usageMaison }`, ou rien (inconnu : le Studio dira « à vérifier »). Pur. */
export function complementUsageMaison(usage: UsageMaison | null): { readonly usageMaison?: UsageMaison } {
  return usage ? { [CHAMP_USAGE_MAISON]: usage } : {};
}

// -----------------------------------------------------------------------------
// FACADE-PMR-4 (décision d'Albé du 07/12/2026) — le choix « Usage de la maison » ne vaut que pour une MAISON.
// Règle retenue : le dessin en vigueur de la conversation (celui que `voirEn3D` envoie au Studio, relu par
// `projetDeLaConversation`) est une maison si son modèle VALIDÉ dit `type: 'maison'` (contrat ModeleBatiment v1,
// TYPES_BATIMENT = maison | collectif | autre). Collectif, « autre », ou aucun dessin connu : ce n'est pas (ou on ne
// sait pas si c'est) une maison → le choix est MASQUÉ dans la carte et `usageMaison` n'est PAS envoyé.
// -----------------------------------------------------------------------------

/** Type de bâtiment du dessin qui rend le choix de l'usage pertinent (ModeleBatiment.type). */
export const TYPE_BATIMENT_MAISON = 'maison';

/** Le dessin est-il une maison ? Vrai seulement si un modèle est connu ET que son type est « maison ». Pur. */
export function estDessinMaison(modele: { readonly type?: unknown } | null | undefined): boolean {
  return !!modele && typeof modele === 'object' && modele.type === TYPE_BATIMENT_MAISON;
}

/** Usage à envoyer avec le dessin : l'usage retenu pour une maison, sinon rien (null). Pur. */
export function usageMaisonPourDessin(modele: { readonly type?: unknown } | null | undefined, usage: UsageMaison | null): UsageMaison | null {
  return estDessinMaison(modele) ? usage : null;
}
