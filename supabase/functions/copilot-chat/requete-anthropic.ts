// supabase/functions/copilot-chat/requete-anthropic.ts
// T1.8 — corps de la requête /v1/messages (extrait de streamLLMTurn à l'identique) + PROMPT CACHING.
//
// Prompt caching (documentation : https://platform.claude.com/docs/en/build-with-claude/prompt-caching, relevée le
// 01/12/2026) : préfixe dans l'ordre tools → system → messages ; `cache_control: { type: 'ephemeral' }` (5 min) ;
// 4 points d'arrêt au plus ; pas d'en-tête bêta ; un préfixe sous le minimum du modèle (1 024 jetons Sonnet 4.6 et
// Opus 4.8, 4 096 Haiku 4.5) n'est pas caché, sans erreur. Deux points d'arrêt posés ici :
//   1. sur le DERNIER outil métier : le tableau `tools` (stable dans un tour, et par mode) ;
//   2. sur le prompt système, passé en UN bloc texte au contenu identique : tools + system ensemble.
// Les outils web du serveur restent après le point 1 (non marqués) et sont couverts par le point 2.
// Le TEXTE vu par le modèle ne change pas : golden test registre-golden.test.ts (corps de requête figé).
// Interrupteur : secret COPILOT_PROMPT_CACHE=desactive (retour exact à la requête d'avant T1.8).

import { valeurInterrupteur } from "../_shared/config/interrupteurs.ts";
export interface OutilModele { name: string; description: string; input_schema: unknown }
export interface ParamsCorps {
  model: string;
  maxTokens: number;
  system: string;
  messages: unknown[];
  tools: OutilModele[];
  outilsWeb: Record<string, unknown>[];
  webActif: boolean;
  toolChoice?: { type: 'tool'; name: string };
  /** BIM-17 : configuration de réflexion décidée par index.ts (ex. { type: 'adaptive' }). */
  thinking?: { type: 'adaptive' };
}

export const CACHE_EPHEMERE = { type: 'ephemeral' } as const;
export const promptCacheActif = (lire: (k: string) => string | undefined): boolean => valeurInterrupteur(lire, 'COPILOT_PROMPT_CACHE') !== 'desactive';

export function construireCorpsAnthropic(p: ParamsCorps, o: { cache: boolean }): Record<string, unknown> {
  const outils = p.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  if (o.cache && outils.length > 0) Object.assign(outils[outils.length - 1], { cache_control: CACHE_EPHEMERE });
  // Un bloc texte vide ne peut pas porter cache_control : système vide → chaîne inchangée.
  const system = o.cache && p.system.trim().length > 0 ? [{ type: 'text', text: p.system, cache_control: CACHE_EPHEMERE }] : p.system;
  return {
    model: p.model,
    max_tokens: p.maxTokens,
    system,
    messages: p.messages,
    stream: true,
    ...(p.tools.length > 0 || p.webActif ? { tools: [...outils, ...p.outilsWeb] } : {}),
    ...(p.toolChoice && p.tools.some((t) => t.name === p.toolChoice?.name) ? { tool_choice: p.toolChoice } : {}),
    // BIM-17 : réflexion adaptative, jamais avec un outil imposé (combinaison refusée par l'API).
    ...(p.thinking && !p.toolChoice ? { thinking: p.thinking } : {}),
  };
}

/** Taille de la partie cachée d'un corps (caractères exacts du JSON envoyé ; jetons = ESTIMATION, voir journal). */
export function mesurerPartieCachee(corps: Record<string, unknown>, caracteresParJeton = 3.5): { caracteresOutils: number; caracteresSysteme: number; caracteresCaches: number; jetonsEstimes: number } {
  const outils = (corps.tools as unknown[] | undefined) ?? [];
  const systeme = corps.system;
  const caracteresOutils = JSON.stringify(outils).length;
  const caracteresSysteme = typeof systeme === 'string' ? JSON.stringify(systeme).length : JSON.stringify(systeme ?? '').length;
  const marque = Array.isArray(systeme) || outils.some((t) => (t as Record<string, unknown>).cache_control);
  const caracteresCaches = marque ? caracteresOutils + (Array.isArray(systeme) ? caracteresSysteme : 0) : 0;
  return { caracteresOutils, caracteresSysteme, caracteresCaches, jetonsEstimes: Math.round(caracteresCaches / caracteresParJeton) };
}
