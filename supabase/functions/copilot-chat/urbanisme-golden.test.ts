// supabase/functions/copilot-chat/urbanisme-golden.test.ts
// URBA-1 — golden et registre EN MODE ALLUMÉ (COPILOT_SYNTHESE_URBANISME=actif). Le golden T0.4 (registre-golden.test.ts)
// et registre.json restent ceux du mode ÉTEINT, sans régénération. Chaque différence allumé / éteint est JUSTIFIÉE ici :
// un seul outil ajouté (synthese_urbanisme), en fin de liste, dans les modes advanced et report ; une seule entrée de
// registre ajoutée ; version de registre suffixée ; prompt système inchangé.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/urbanisme-golden.test.ts
//   Regénérer les références ALLUMÉES (changement voulu) : MAJ_GOLDEN=1 (même commande).
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { META_COPILOT } from '../_shared/registre/meta-copilot.ts';
import { exporterRegistre } from '../_shared/registre/mod.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Mode = 'quick' | 'advanced' | 'report';
const MODES: Mode[] = ['quick', 'advanced', 'report'];
const MAJ = Deno.env.get('MAJ_GOLDEN') === '1';
const eteint = new URL('./__golden__/', import.meta.url);
const allume = new URL('./__golden__/urbanisme/', import.meta.url);

// Interrupteur ALLUMÉ avant l'import (TOOLS est construit à l'import, comme au démarrage de la fonction).
Deno.env.set('COPILOT_SYNTHESE_URBANISME', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

// deno-lint-ignore no-explicit-any
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
function comparer(fichier: string, actuel: string): void {
  const url = new URL(fichier, allume);
  if (MAJ) { D.writeTextFileSync(url, actuel); return; }
  na.equal(actuel, sansCR(Deno.readTextFileSync(url)), `__golden__/urbanisme/${fichier} : ce que voit le modèle (interrupteur allumé) a changé`);
}

for (const mode of MODES) {
  Deno.test(`URBA-1 golden ALLUMÉ — outils du mode ${mode} = golden éteint + synthese_urbanisme seulement`, () => {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint))));
    const attendu = mode === 'quick' ? off : [...off, charge([index.TOOLS.find((t: { name: string }) => t.name === 'synthese_urbanisme')])[0]];
    na.deepEqual(on, attendu, 'seule différence admise : synthese_urbanisme ajouté en fin de liste (advanced, report)');
    comparer(`outils-${mode}.json`, json(on));
  });
  for (const vertical of ['promoteur', 'generique']) {
    Deno.test(`URBA-1 golden ALLUMÉ — prompt système INCHANGÉ (${vertical}, ${mode})`, () => {
      na.equal(index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint))));
    });
  }
}

Deno.test('URBA-1 registre ALLUMÉ — complétude et métadonnées de synthese_urbanisme (lecture, urbanisme)', () => {
  const noms: string[] = index.TOOLS.map((t: { name: string }) => t.name);
  na.deepEqual([...noms].sort(), [...Object.keys(META_COPILOT), 'synthese_urbanisme'].sort());
  const d = index.REGISTRE.obtenir('synthese_urbanisme');
  na.equal(d.famille, 'urbanisme'); na.equal(d.effet, 'lecture'); na.equal(d.confirmation, 'jamais');
});

Deno.test('URBA-1 registre ALLUMÉ — instantané = registre éteint + synthese_urbanisme, version suffixée, rien d’autre', () => {
  const on = exporterRegistre(index.REGISTRE) as { version: string; nombre: number; outils: { id: string }[] };
  const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL('../_shared/registre/registre.json', import.meta.url))));
  na.equal(on.version, `${off.version}+synthese_urbanisme`);
  na.equal(on.nombre, off.nombre + 1);
  const sans = JSON.parse(JSON.stringify(on.outils.filter((o) => o.id !== 'synthese_urbanisme')));
  na.deepEqual(sans, off.outils, 'toutes les autres entrées sont identiques');
  comparer('registre.json', json(on));
});
