// supabase/functions/copilot-chat/maquette-3d-allume.test.ts
// FACE-UNIQUE-1 — ce que voit le modèle avec COPILOT_MAQUETTE_3D=actif : golden éteint (__golden__/outils-*.json) à
// l'identique, SAUF la description de studio_preparer_3d (« Ouvrir la maquette 3D », plus de Studio). Aucun golden régénéré.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/maquette-3d-allume.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { REMPLACEMENTS_DESCRIPTION_PREPARATION, remplacer } from './agent/maquette-3d.ts';
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

Deno.env.set('COPILOT_MAQUETTE_3D', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
// deno-lint-ignore no-explicit-any
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

for (const mode of ['quick', 'advanced', 'report'] as const) {
  Deno.test(`MAQUETTE-3D ALLUMÉ — outils du mode ${mode} = golden éteint, seule la description de studio_preparer_3d change`, () => {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`./__golden__/outils-${mode}.json`, import.meta.url)))) as { name: string; description: string }[];
    na.ok(off.some((t) => t.name === 'studio_preparer_3d'));
    na.deepEqual(on, off.map((t) => (t.name === 'studio_preparer_3d' ? { ...t, description: remplacer(t.description, REMPLACEMENTS_DESCRIPTION_PREPARATION) } : t)));
    na.doesNotMatch(on.find((t: { name: string }) => t.name === 'studio_preparer_3d').description, /Studio|3D préparée/);
  });
  Deno.test(`MAQUETTE-3D ALLUMÉ — prompt système INCHANGÉ (promoteur, ${mode})`, () => {
    na.equal(index.buildSystemPrompt({ vertical: 'promoteur', route: '/mimmozia' }, mode) + '\n', sansCR(Deno.readTextFileSync(new URL(`./__golden__/prompt-systeme-promoteur-${mode}.txt`, import.meta.url))));
  });
}
