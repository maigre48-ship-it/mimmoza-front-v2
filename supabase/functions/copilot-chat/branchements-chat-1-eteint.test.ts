// BRANCHEMENTS-CHAT-1 — chaîne des rendus, interrupteur COPILOT_CHAINE_RENDUS ÉTEINT (absent : défaut de production).
// L'outil n'existe nulle part pour le modèle : ni dans TOOLS, ni dans le registre, ni dans le prompt système ; aucun
// lancement ne reçoit les clés de la chaîne (agent/branchements-chat-1-chaine.test.ts, tests « ÉTEINT »).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/branchements-chat-1-eteint.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { exporterRegistre } from '../_shared/registre/mod.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

Deno.env.delete('COPILOT_CHAINE_RENDUS');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
const eteint = new URL('./__golden__/', import.meta.url);
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

test('ÉTEINT — outil absent de TOOLS (3 modes) et du prompt système ; outils et prompt = goldens à l’octet', () => {
  for (const mode of ['quick', 'advanced', 'report']) {
    assert.ok(!index.toolsForMode(mode).some((t: { name: string }) => t.name === 'studio_etat_chaine'), mode);
    assert.deepEqual(charge(index.toolsForMode(mode)), JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint)))), mode);
    for (const vertical of ['promoteur', 'generique']) {
      const p = String(index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode));
      assert.ok(!p.includes('studio_etat_chaine') && !p.includes('DPGF de la maquette'), `${vertical} ${mode}`);
      assert.equal(p + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint))), `${vertical} ${mode}`);
    }
  }
});

test('ÉTEINT — registre : aucune entrée, version inchangée (= registre.json)', () => {
  assert.equal(index.REGISTRE.obtenir('studio_etat_chaine'), null);
  const r = exporterRegistre(index.REGISTRE) as { version: string; outils: { id: string }[] };
  const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL('../_shared/registre/registre.json', import.meta.url))));
  assert.ok(!r.outils.some((o) => o.id === 'studio_etat_chaine'));
  assert.equal(r.version, off.version);
  assert.deepEqual(JSON.parse(JSON.stringify(r.outils)), off.outils);
});
