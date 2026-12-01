// supabase/functions/copilot-chat/registre-golden.test.ts
// T0.4 — GOLDEN TEST de ce que le modèle VOIT : tableau `tools` envoyé à Anthropic (nom, description, schéma, ORDRE),
// filtrage par mode (quick / advanced / report) et par formule (PLAN_POLICY), outils web du serveur, et prompt système
// (contexte fixe, sans partie dynamique). Le test compare des CHAÎNES : un caractère, un ordre de clés ou d'outils qui
// change le fait échouer. Un changement voulu se regénère explicitement, puis se relit dans le diff git :
//   PowerShell : $env:MAJ_GOLDEN='1'; node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-golden.test.ts; Remove-Item Env:MAJ_GOLDEN
//   Deno       : MAJ_GOLDEN=1 deno test --no-lock --no-check -A supabase/functions/copilot-chat/registre-golden.test.ts
// Lancement normal (sans MAJ_GOLDEN) : la référence n'est JAMAIS réécrite.
import * as na from 'node:assert/strict';
import { anthropicWebTools, WEB_LIMITS } from './webTools.ts';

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
  try { attendu = Deno.readTextFileSync(url); } catch {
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
