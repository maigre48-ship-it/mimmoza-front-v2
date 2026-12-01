// supabase/functions/copilot-chat/requete-anthropic.test.ts
// T1.8 — prompt caching : structure de la requête (marqueurs, nombre de points d'arrêt, interrupteur), équivalence
// exacte avec l'ancien littéral de streamLLMTurn, et MESURE de la partie cachée sur un appel simulé (mode report).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/requete-anthropic.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { construireCorpsAnthropic, mesurerPartieCachee, promptCacheActif, type ParamsCorps } from './requete-anthropic.ts';
import { anthropicWebTools, WEB_LIMITS } from './webTools.ts';
import { tarifDe } from '../_shared/registre/tarifs.ts';

const OUTILS = [
  { name: 'a', description: 'outil a', input_schema: { type: 'object', properties: {} } },
  { name: 'b', description: 'outil b', input_schema: { type: 'object', properties: { x: { type: 'string' } } } },
];
const P = (p: Partial<ParamsCorps> = {}): ParamsCorps => ({
  model: 'claude-sonnet-4-6', maxTokens: 1000, system: 'Tu es Mimmo.', messages: [{ role: 'user', content: 'Bonjour' }],
  tools: OUTILS, outilsWeb: anthropicWebTools(WEB_LIMITS.report), webActif: true, ...p,
});
const compterMarqueurs = (v: unknown): number => JSON.stringify(v).split('"cache_control"').length - 1;

/** L'ANCIEN littéral de streamLLMTurn (bim-chat 0c639e02), recopié pour prouver l'équivalence sans cache. */
// deno-lint-ignore no-explicit-any
function ancienCorps(params: any, web: Record<string, unknown>[]) {
  return {
    model: params.model, max_tokens: params.maxTokens, system: params.system, messages: params.messages, stream: true,
    ...(params.tools.length > 0 || params.webBudget.search > 0 || params.webBudget.fetch > 0
      // deno-lint-ignore no-explicit-any
      ? { tools: [...params.tools.map((t: any) => ({ name: t.name, description: t.description, input_schema: t.input_schema })), ...web] } : {}),
    // deno-lint-ignore no-explicit-any
    ...(params.toolChoice && params.tools.some((t: any) => t.name === params.toolChoice?.name) ? { tool_choice: params.toolChoice } : {}),
    ...(params.thinking && !params.toolChoice ? { thinking: { type: 'adaptive' } } : {}),
  };
}

Deno.test('T1.8 cache — marqueurs : dernier outil métier + prompt système (bloc unique, texte identique) ; outils web non marqués', () => {
  // deno-lint-ignore no-explicit-any
  const c = construireCorpsAnthropic(P(), { cache: true }) as any;
  na.deepEqual(c.system, [{ type: 'text', text: 'Tu es Mimmo.', cache_control: { type: 'ephemeral' } }]);
  na.equal(c.tools[0].cache_control, undefined);
  na.deepEqual(c.tools[1].cache_control, { type: 'ephemeral' });
  for (const w of c.tools.slice(2)) na.equal(w.cache_control, undefined);
  na.ok(compterMarqueurs(c) <= 4, 'au plus 4 points d’arrêt (documentation)');
  na.equal(compterMarqueurs(c), 2);
  na.equal(compterMarqueurs(c.messages), 0, 'messages non marqués');
  na.equal('cache_control' in OUTILS[1], false, 'les ToolDef d’origine ne sont pas modifiés');
});

Deno.test('T1.8 cache — désactivé : corps identique, octet pour octet, à l’ancien littéral de streamLLMTurn', () => {
  for (const cas of [
    { tools: OUTILS, webBudget: WEB_LIMITS.report },
    { tools: [], webBudget: { search: 0, fetch: 0 } },
    { tools: [], webBudget: WEB_LIMITS.report },
    { tools: OUTILS, webBudget: WEB_LIMITS.quick, toolChoice: { type: 'tool' as const, name: 'b' } },
    { tools: OUTILS, webBudget: WEB_LIMITS.quick, thinking: true },
    { tools: OUTILS, webBudget: WEB_LIMITS.quick, toolChoice: { type: 'tool' as const, name: 'absent' }, thinking: true },
  ]) {
    const web = anthropicWebTools(cas.webBudget);
    const params = { model: 'm', maxTokens: 10, system: 'S', messages: [{ role: 'user', content: 'x' }], ...cas };
    const nouveau = construireCorpsAnthropic({ ...params, thinking: 'thinking' in cas && cas.thinking ? { type: 'adaptive' as const } : undefined, outilsWeb: web, webActif: cas.webBudget.search > 0 || cas.webBudget.fetch > 0 }, { cache: false });
    na.equal(JSON.stringify(nouveau), JSON.stringify(ancienCorps(params, web)));
  }
});

Deno.test('T1.8 cache — cas limites : système vide non marqué, aucun outil métier, interrupteur', () => {
  // deno-lint-ignore no-explicit-any
  const vide = construireCorpsAnthropic(P({ system: '   ' }), { cache: true }) as any;
  na.equal(vide.system, '   ', 'un bloc texte vide ne peut pas être caché');
  // deno-lint-ignore no-explicit-any
  const sansOutil = construireCorpsAnthropic(P({ tools: [] }), { cache: true }) as any;
  na.equal(compterMarqueurs(sansOutil.tools), 0);
  na.equal(compterMarqueurs(sansOutil), 1);
  na.equal(promptCacheActif(() => undefined), true, 'actif par défaut');
  na.equal(promptCacheActif((k) => (k === 'COPILOT_PROMPT_CACHE' ? 'desactive' : undefined)), false);
});

Deno.test('T1.8 cache — MESURE de la partie cachée sur un appel simulé (outils et prompt réels, mode report)', async () => {
  // deno-lint-ignore no-explicit-any
  const D = Deno as any;
  const servir = D.serve;
  D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {} });
  // deno-lint-ignore no-explicit-any
  let index: any;
  try { index = await import('./index.ts'); } finally { D.serve = servir; }
  const lignes: string[] = [];
  for (const mode of ['quick', 'advanced', 'report'] as const) {
    const systeme = index.buildSystemPrompt({ vertical: 'promoteur', route: '/mimmozia' }, mode);
    const corps = construireCorpsAnthropic({
      model: 'claude-sonnet-4-6', maxTokens: 4096, system: systeme, messages: [{ role: 'user', content: 'Bonjour' }],
      tools: index.toolsForMode(mode), outilsWeb: anthropicWebTools(WEB_LIMITS[mode]), webActif: true,
    }, { cache: true });
    const m = mesurerPartieCachee(corps);
    na.ok(m.caracteresCaches > 0);
    for (const modele of ['claude-haiku-4-5', 'claude-sonnet-4-6', 'claude-opus-4-8']) {
      na.ok(m.jetonsEstimes > tarifDe(modele)!.minimumCache, `${mode} : préfixe sous le minimum de cache de ${modele}`);
    }
    lignes.push(`${mode}: outils ${m.caracteresOutils} car., système ${m.caracteresSysteme} car., caché ${m.caracteresCaches} car. ≈ ${m.jetonsEstimes} jetons (estimation 3,5 car./jeton)`);
  }
  console.log('[mesure cache]\n' + lignes.join('\n'));
});
