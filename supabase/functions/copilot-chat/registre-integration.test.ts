// supabase/functions/copilot-chat/registre-integration.test.ts
// T1.4 — le registre posé sur copilot-chat : complétude (chaque `case` d'executeToolBrut ⇄ une entrée), descriptions
// et schémas identiques à TOOLS (le modèle ne voit rien de nouveau), instantané versionné `registre.json`.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/registre-integration.test.ts
//   Regénérer l'instantané (changement VOULU des métadonnées) : MAJ_GOLDEN=1 (voir registre-golden.test.ts).
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { META_COPILOT } from '../_shared/registre/meta-copilot.ts';
import { exporterRegistre } from '../_shared/registre/mod.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

const source = sansCR(Deno.readTextFileSync(new URL('./index.ts', import.meta.url)));
const debut = source.indexOf('async function executeToolBrut(');
const fin = source.indexOf("default:\n      return { status: 'error', source: 'copilot', message: `Tool inconnu", debut);
const aiguillage = source.slice(debut, fin);
const cases = [...aiguillage.matchAll(/^\s*case ([^:]+):/gm)].map((m) => m[1].trim());

Deno.test('T1.4 — complétude : chaque outil de TOOLS et chaque case d’executeToolBrut a ses métadonnées, et réciproquement', () => {
  na.ok(debut > 0 && fin > debut, 'executeToolBrut introuvable');
  const noms: string[] = index.TOOLS.map((t: { name: string }) => t.name);
  const meta = Object.keys(META_COPILOT);
  na.deepEqual([...noms].sort(), [...meta].sort(), 'TOOLS ⇄ META_COPILOT');
  na.equal(cases.length, meta.length, 'nombre de case ⇄ nombre d’entrées');
  for (const c of cases.filter((x) => x.startsWith("'"))) na.ok(META_COPILOT[c.slice(1, -1)], `case ${c} sans métadonnées`);
});

Deno.test('T1.4 — le registre ne change pas ce que voit le modèle : description, schéma et modes recopiés à l’identique', () => {
  na.equal(index.REGISTRE.taille, index.TOOLS.length + 176); // INTEGRATION-11 (D2) : catalogue du Studio à 176 commandes
  for (const t of index.TOOLS) {
    const d = index.REGISTRE.obtenir(t.name);
    na.equal(d.description, t.description, t.name);
    na.equal(JSON.stringify(d.schemaEntree), JSON.stringify(t.input_schema), t.name);
    na.deepEqual(d.modes, t.available_in_modes, t.name);
    na.equal(d.visibleDuModele, true);
  }
});

Deno.test('T1.4 — studio_commande : le risque est celui de la commande du catalogue', () => {
  const d = index.REGISTRE.obtenir('studio_commande');
  const destruction = index.REGISTRE.liste().find((x: { origine: string; effet: string }) => x.origine === 'catalogue-studio' && x.effet === 'destruction');
  na.ok(destruction);
  na.equal(d.risqueDe({ commande: destruction.id.slice('studio:'.length) }), 'eleve');
  na.equal(d.risqueDe({ commande: 'inexistante' }), 'moyen');
});

Deno.test('T1.4 — instantané versionné du registre (registre.json)', () => {
  const url = new URL('../_shared/registre/registre.json', import.meta.url);
  const actuel = JSON.stringify(exporterRegistre(index.REGISTRE), null, 2) + '\n';
  if (Deno.env.get('MAJ_GOLDEN') === '1') { D.writeTextFileSync(url, actuel); return; }
  const attendu = sansCR(Deno.readTextFileSync(url));
  na.ok(attendu === actuel, 'les métadonnées du registre ont changé : incrémenter VERSION_REGISTRE, regénérer (MAJ_GOLDEN=1) et relire le diff');
});
