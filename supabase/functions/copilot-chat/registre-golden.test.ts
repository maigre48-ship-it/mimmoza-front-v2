// supabase/functions/copilot-chat/registre-golden.test.ts
// T0.4 — GOLDEN TEST de ce que le modèle VOIT : tableau `tools` envoyé à Anthropic (nom, description, schéma, ORDRE),
// filtrage par mode (quick / advanced / report) et par formule (PLAN_POLICY), outils web du serveur, et prompt système
// (contexte fixe, sans partie dynamique). Le test compare des CHAÎNES : un caractère, un ordre de clés ou d'outils qui
// change le fait échouer. Un changement voulu se regénère explicitement, puis se relit dans le diff git :
//   PowerShell : $env:MAJ_GOLDEN='1'; node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts; Remove-Item Env:MAJ_GOLDEN
//   Deno       : MAJ_GOLDEN=1 deno test --no-lock --no-check -A supabase/functions/copilot-chat/registre-golden.test.ts
// Lancement normal (sans MAJ_GOLDEN) : la référence n'est JAMAIS réécrite.
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { anthropicWebTools, WEB_LIMITS } from './webTools.ts';
import { construireCorpsAnthropic } from './requete-anthropic.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Mode = 'quick' | 'advanced' | 'report';
const MODES: Mode[] = ['quick', 'advanced', 'report'];
const MAJ = Deno.env.get('MAJ_GOLDEN') === '1';
const dossier = new URL('./__golden__/', import.meta.url);

// index.ts appelle Deno.serve à l'import : on le neutralise le temps de l'import (Deno comme Node).
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

/** Forme EXACTE envoyée à Anthropic par streamLLMTurn (même projection, même ordre de clés). */
// deno-lint-ignore no-explicit-any
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

function comparer(fichier: string, actuel: string): void {
  const url = new URL(fichier, dossier);
  if (MAJ) {
    // deno-lint-ignore no-explicit-any
    (Deno as any).writeTextFileSync(url, actuel);
    console.log(`[golden] référence regénérée : __golden__/${fichier}`);
    return;
  }
  let attendu: string;
  try { attendu = sansCR(Deno.readTextFileSync(url)); } catch {
    throw new Error(`référence absente : __golden__/${fichier} — la créer avec MAJ_GOLDEN=1 (changement volontaire, à relire)`);
  }
  if (attendu === actuel) return;
  const a = attendu.split('\n'), b = actuel.split('\n');
  const i = a.findIndex((l, k) => l !== b[k]);
  throw new Error(`__golden__/${fichier} : ce que voit le modèle a changé (première différence ligne ${i + 1}).\n`
    + `  attendu : ${(a[i] ?? '<fin>').slice(0, 300)}\n  obtenu  : ${(b[i] ?? '<fin>').slice(0, 300)}\n`
    + 'Si le changement est VOULU : regénérer avec MAJ_GOLDEN=1, relire le diff git et le noter dans le journal.');
}
const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

/** Contexte FIXE pour le prompt système (aucune parcelle, aucun instantané) : seule la partie stable est figée. */
const CONTEXTE_FIXE = (vertical: string) => ({ vertical, route: '/mimmozia' });

for (const mode of MODES) {
  Deno.test(`T0.4 golden — outils déclarés au modèle, mode ${mode}`, () => {
    comparer(`outils-${mode}.json`, json(charge(index.toolsForMode(mode))));
  });
  Deno.test(`T0.4 golden — outils web du serveur Anthropic, mode ${mode}`, () => {
    comparer(`outils-web-${mode}.json`, json(anthropicWebTools((WEB_LIMITS as Record<Mode, { search: number; fetch: number }>)[mode])));
  });
  for (const vertical of ['promoteur', 'generique']) {
    Deno.test(`T0.4 golden — prompt système (contexte fixe ${vertical}), mode ${mode}`, () => {
      comparer(`prompt-systeme-${vertical}-${mode}.txt`, index.buildSystemPrompt(CONTEXTE_FIXE(vertical), mode) + '\n');
    });
  }
}

Deno.test('T0.4 golden — filtrage par formule (PLAN_POLICY → mode → outils)', () => {
  const formules: Record<string, unknown> = {};
  for (const [plan, p] of Object.entries(index.PLAN_POLICY as Record<string, { mode: Mode; tiers: string[]; defaultTier: string; unlockAllTabs: boolean }>)) {
    formules[plan] = { ...p, outils: index.toolsForMode(p.mode).map((t: { name: string }) => t.name) };
  }
  comparer('formules.json', json(formules));
});

Deno.test('T0.4 golden — invariants : noms uniques, schéma objet, aucun outil sans mode', () => {
  const noms = index.TOOLS.map((t: { name: string }) => t.name);
  na.equal(new Set(noms).size, noms.length, 'nom d’outil en double');
  for (const t of index.TOOLS) {
    na.equal(t.input_schema?.type, 'object', `${t.name} : input_schema.type`);
    na.ok(Array.isArray(t.available_in_modes), `${t.name} : available_in_modes`);
  }
});

// T1.8 — golden test ADAPTÉ au seul ajout des marqueurs de prompt caching : le corps réel de la requête (construit par
// requete-anthropic.ts, comme streamLLMTurn) est figé par mode ; une fois les marqueurs retirés, il redonne EXACTEMENT
// les références T0.4 ci-dessus (outils et prompt système) : le texte vu par le modèle n'a pas changé.
// deno-lint-ignore no-explicit-any
const sansMarqueurs = (v: any): any => Array.isArray(v) ? v.map(sansMarqueurs)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'cache_control').map(([k, x]) => [k, sansMarqueurs(x)])) : v;
for (const mode of MODES) {
  Deno.test(`T1.8 golden — corps de requête avec marqueurs de cache, mode ${mode}`, () => {
    const web = (WEB_LIMITS as Record<Mode, { search: number; fetch: number }>)[mode];
    const systeme = index.buildSystemPrompt(CONTEXTE_FIXE('promoteur'), mode);
    const corps = construireCorpsAnthropic({
      model: 'claude-sonnet-4-6', maxTokens: 4096, system: systeme, messages: [{ role: 'user', content: 'Bonjour' }],
      tools: index.toolsForMode(mode), outilsWeb: anthropicWebTools(web), webActif: web.search > 0 || web.fetch > 0,
    }, { cache: true });
    comparer(`corps-requete-${mode}.json`, json(corps));
    // deno-lint-ignore no-explicit-any
    const nu = sansMarqueurs(corps) as any;
    const nOutils = index.toolsForMode(mode).length;
    na.equal(json(nu.tools.slice(0, nOutils)), sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, dossier))), 'outils ≠ référence T0.4');
    na.equal(json(nu.tools.slice(nOutils)), sansCR(Deno.readTextFileSync(new URL(`outils-web-${mode}.json`, dossier))), 'outils web ≠ référence T0.4');
    na.equal(nu.system[0].text + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-promoteur-${mode}.txt`, dossier))), 'système ≠ référence T0.4');
  });
}
