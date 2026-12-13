// supabase/functions/copilot-chat/marche-etude-neuf-golden.test.ts
// MARCHE-ETUDE-NEUF-1 — golden EN MODE ALLUMÉ (COPILOT_ETUDE_MARCHE_SEGMENTS=actif). Le golden T0.4 (registre-golden.test.ts)
// reste celui du mode ÉTEINT, sans régénération. Seule différence admise : get_etude_marche reçoit le paramètre facultatif
// `typeProjet` et une phrase de description (prix de sortie du neuf), dans les trois modes ; prompt système inchangé.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/marche-etude-neuf-golden.test.ts
//   Regénérer les références ALLUMÉES (changement voulu) : MAJ_GOLDEN=1 (même commande).
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { DESCRIPTION_TYPE_PROJET_ETUDE, PHRASE_DESCRIPTION_SEGMENTS } from '../_shared/marche/etudeMarcheSegments.ts';
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Mode = 'quick' | 'advanced' | 'report';
const MODES: Mode[] = ['quick', 'advanced', 'report'];
const MAJ = Deno.env.get('MAJ_GOLDEN') === '1';
const eteint = new URL('./__golden__/', import.meta.url);
const allume = new URL('./__golden__/marche-etude-neuf/', import.meta.url);

// Interrupteur ALLUMÉ avant l'import (TOOLS est construit à l'import, comme au démarrage de la fonction).
Deno.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif');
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
  na.equal(actuel, sansCR(Deno.readTextFileSync(url)), `__golden__/marche-etude-neuf/${fichier} : ce que voit le modèle (interrupteur allumé) a changé`);
}

for (const mode of MODES) {
  Deno.test(`MARCHE-ETUDE-NEUF-1 golden ALLUMÉ — outils du mode ${mode} = golden éteint + typeProjet de get_etude_marche seulement`, () => {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint))));
    const attendu = off.map((t: any) => (t.name !== 'get_etude_marche' ? t : {
      ...t, description: t.description + PHRASE_DESCRIPTION_SEGMENTS,
      input_schema: { ...t.input_schema, properties: { ...t.input_schema.properties, typeProjet: { type: 'string', enum: ['collectif', 'individuel', 'mixte'], description: DESCRIPTION_TYPE_PROJET_ETUDE } } },
    }));
    na.deepEqual(on, attendu, 'seule différence admise : typeProjet + phrase de description sur get_etude_marche');
    comparer(`outils-${mode}.json`, json(on));
  });
  for (const vertical of ['promoteur', 'generique']) {
    Deno.test(`MARCHE-ETUDE-NEUF-1 golden ALLUMÉ — prompt système INCHANGÉ (${vertical}, ${mode})`, () => {
      na.equal(index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint))));
    });
  }
}
