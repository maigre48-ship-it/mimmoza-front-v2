// BILAN-DUREES-1 — interrupteur COPILOT_BILAN_DUREES ÉTEINT (absent : défaut de production).
// Le schéma de calculer_bilan_financier est CHAT_BILAN_SCHEMA d'avant (même objet) et les outils = goldens éteints.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/bilan-durees-eteint.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CHAT_BILAN_SCHEMA, CHAT_BILAN_SCHEMA_DUREES } from '../_shared/finance/chatBilan.ts';
import { bilanDureesActif, schemaBilanFinancier } from './agent/bilan-durees.ts';

Deno.env.delete('COPILOT_BILAN_DUREES');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
const golden = new URL('./__golden__/', import.meta.url);
const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

test('ÉTEINT — seule la valeur exacte « actif » allume', () => {
  for (const v of [undefined, '', 'oui', 'true', 'ACTIF', ' actif']) {
    assert.equal(bilanDureesActif(() => v), false, String(v));
    assert.equal(schemaBilanFinancier(() => v), CHAT_BILAN_SCHEMA);
  }
  assert.equal(bilanDureesActif(() => 'actif'), true);
  assert.equal(schemaBilanFinancier(() => 'actif'), CHAT_BILAN_SCHEMA_DUREES);
});

test('ÉTEINT — outils des 3 modes = goldens, schéma du bilan = CHAT_BILAN_SCHEMA (même objet), sans champ de durée', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    const outils = index.toolsForMode(mode);
    assert.deepEqual(charge(outils), JSON.parse(Deno.readTextFileSync(new URL(`outils-${mode}.json`, golden))), mode);
    const bilan = outils.find((t: { name: string }) => t.name === 'calculer_bilan_financier');
    assert.equal(bilan.input_schema, CHAT_BILAN_SCHEMA, mode);
    assert.ok(!('duree_permis_mois' in bilan.input_schema.properties), mode);
  }
});

test('ÉTEINT — chemins d’exécution d’avant intacts ; le nouveau chemin est gardé par l’interrupteur', () => {
  assert.equal((source.match(/case 'calculer_bilan_financier': return calculateChatBilan\(input\);/g) ?? []).length, 1);
  assert.match(source, /if \(name === 'calculer_bilan_financier' && bilanDureesActif\(\(k\) => Deno\.env\.get\(k\)\)\) \{/);
  assert.equal((source.match(/\{ durees: true \}/g) ?? []).length, 1);
});
