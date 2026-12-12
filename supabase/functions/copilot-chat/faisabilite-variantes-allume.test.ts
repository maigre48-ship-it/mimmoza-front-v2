// supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
// FAISABILITE-VARIANTES-1 — interrupteur ALLUMÉ (COPILOT_VARIANTES_PROGRAMME=actif). Les goldens T0.4 et registre.json
// restent ceux du mode ÉTEINT, sans régénération ; ici chaque différence allumé / éteint est justifiée par une assertion
// (même patron que mission-carte-golden.test.ts), sans nouveau fichier de référence.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/faisabilite-variantes-allume.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { exporterRegistre } from '../_shared/registre/mod.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Mode = 'quick' | 'advanced' | 'report';
const eteint = new URL('./__golden__/', import.meta.url);
Deno.env.set('COPILOT_VARIANTES_PROGRAMME', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }
// deno-lint-ignore no-explicit-any
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

for (const mode of ['quick', 'advanced', 'report'] as Mode[]) {
  Deno.test(`FV1 ALLUMÉ — outils du mode ${mode} = golden éteint + comparer_trois_programmes, rien d’autre`, () => {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint))));
    const outil = on.find((t: { name: string }) => t.name === 'comparer_trois_programmes');
    na.ok(outil);
    na.deepEqual(on.filter((t: { name: string }) => t !== outil), off);
  });
  for (const vertical of ['promoteur', 'generique']) {
    Deno.test(`FV1 ALLUMÉ — prompt système INCHANGÉ (${vertical}, ${mode}) : la consigne n’est ajoutée qu’au tour qui la demande`, () => {
      na.equal(index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint))));
    });
  }
}

Deno.test('FV1 ALLUMÉ — registre = registre éteint + une entrée (gratuite, lecture, risque faible), version suffixée', () => {
  const on = exporterRegistre(index.REGISTRE) as { version: string; nombre: number; outils: any[] };
  const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL('../_shared/registre/registre.json', import.meta.url))));
  na.equal(on.version, `${off.version}+comparer_trois_programmes`);
  na.equal(on.nombre, off.nombre + 1);
  na.deepEqual(JSON.parse(JSON.stringify(on.outils.filter((o) => o.id !== 'comparer_trois_programmes'))), off.outils);
  const d = index.REGISTRE.obtenir('comparer_trois_programmes');
  na.equal(d.effet, 'lecture'); na.equal(d.risque, 'faible'); na.equal(d.confirmation, 'jamais'); na.equal(d.cout.jetonsMimmoza, 0);
});
