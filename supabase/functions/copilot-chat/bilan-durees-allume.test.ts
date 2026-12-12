// BILAN-DUREES-1 — interrupteur COPILOT_BILAN_DUREES ALLUMÉ (« actif »). Seule différence avec les goldens éteints :
// le schéma de calculer_bilan_financier (+ champs de durée, taux du crédit, date de début). Rien d'autre.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/bilan-durees-allume.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CHAMPS_DUREES, CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES } from '../_shared/finance/chatBilan.ts';

Deno.env.set('COPILOT_BILAN_DUREES', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
const golden = new URL('./__golden__/', import.meta.url);
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

test('ALLUMÉ — outils des 3 modes = goldens éteints, sauf le schéma de calculer_bilan_financier (+ champs de durée)', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(Deno.readTextFileSync(new URL(`outils-${mode}.json`, golden)));
    const i = on.findIndex((t: { name: string }) => t.name === 'calculer_bilan_financier');
    assert.ok(i >= 0, mode);
    assert.equal(on[i].input_schema, CHAT_BILAN_SCHEMA_DUREES, mode);
    assert.deepEqual({ ...on[i], input_schema: JSON.parse(JSON.stringify(CHAT_BILAN_SCHEMA)) }, off[i], mode);
    assert.deepEqual(on.filter((_: unknown, k: number) => k !== i), off.filter((_: unknown, k: number) => k !== i), mode);
  }
  assert.deepEqual(Object.keys(CHAT_BILAN_SCHEMA_DUREES.properties).filter((k) => !(k in CHAT_BILAN_SCHEMA.properties)), Object.keys(CHAMPS_DUREES));
});
