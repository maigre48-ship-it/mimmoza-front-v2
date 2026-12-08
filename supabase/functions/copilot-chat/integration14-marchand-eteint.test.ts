// INTÉGRATION 14 — calculer_bilan_marchand, interrupteur COPILOT_BILAN_MARCHAND ÉTEINT (absent : défaut de production).
// L'outil n'existe nulle part pour le modèle : ni dans TOOLS, ni dans le registre, ni dans le prompt système.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/integration14-marchand-eteint.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { exporterRegistre } from '../_shared/registre/mod.ts';
import { bilanMarchandActif, consigneBilanMarchand, outilsBilanMarchand } from './agent/bilan-marchand.ts';

Deno.env.delete('COPILOT_BILAN_MARCHAND');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

test('ÉTEINT — seule la valeur exacte « actif » allume', () => {
  for (const v of [undefined, '', 'oui', 'true', 'ACTIF', ' actif']) {
    assert.equal(bilanMarchandActif(() => v), false, String(v));
    assert.deepEqual(outilsBilanMarchand(() => v), []);
    assert.equal(consigneBilanMarchand(() => v), '');
  }
  assert.equal(bilanMarchandActif(() => 'actif'), true);
});

test('ÉTEINT — outil absent de TOOLS (3 modes), du registre envoyé au modèle et du prompt système', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    assert.ok(!index.toolsForMode(mode).some((t: { name: string }) => t.name === 'calculer_bilan_marchand'), mode);
    assert.ok(!String(index.buildSystemPrompt({ vertical: 'promoteur', route: '/mimmozia' }, mode)).includes('calculer_bilan_marchand'), mode);
  }
  assert.equal(index.REGISTRE.obtenir('calculer_bilan_marchand'), null);
  const r = exporterRegistre(index.REGISTRE) as { version: string; outils: { id: string }[] };
  assert.ok(!r.outils.some((o) => o.id === 'calculer_bilan_marchand'));
  assert.ok(!r.version.includes('calculer_bilan_marchand'));
});
