// supabase/functions/copilot-chat/face-unique-1-golden.test.ts
// FACE-UNIQUE-1 — ce que voit le modèle, interrupteurs ALLUMÉS (COPILOT_MISSION_CARTE=actif, COPILOT_MISSION_FACE_UNIQUE=actif).
// Les goldens ÉTEINTS (__golden__/outils-*.json, registre.json, prompts) ne sont NI régénérés NI modifiés : chaque
// différence allumé / éteint est justifiée ici par une assertion, sans nouveau fichier de référence :
//   · proposer_mission : énumération `type` = prospection seulement, description de prospection, sans `refaire` ;
//   · mission_carte ajouté en fin de liste dans les TROIS modes (quick compris), description « seule porte » ;
//   · registre : mission_carte aussi en mode quick, rien d'autre ;
//   · rien d'autre (même ordre, mêmes objets) ; prompt système inchangé.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/face-unique-1-golden.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { OUTIL_PROPOSER_MISSION_FACE_UNIQUE } from './agent/face-unique.ts';
import { DESCRIPTION_MISSION_CARTE_FACE_UNIQUE } from './agent/mission-carte.ts';
import { exporterRegistre } from '../_shared/registre/mod.ts';
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Mode = 'quick' | 'advanced' | 'report';
const MODES: Mode[] = ['quick', 'advanced', 'report'];
const eteint = new URL('./__golden__/', import.meta.url);

// Interrupteurs ALLUMÉS avant l'import (TOOLS est construit à l'import, comme au démarrage de la fonction).
Deno.env.set('COPILOT_MISSION_CARTE', 'actif');
Deno.env.set('COPILOT_MISSION_FACE_UNIQUE', 'actif');
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('./index.ts'); } finally { D.serve = servir; }

// deno-lint-ignore no-explicit-any
const charge = (outils: any[]) => outils.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));

for (const mode of MODES) {
  Deno.test(`FACE-UNIQUE-1 ALLUMÉ — outils du mode ${mode} = golden éteint, proposer_mission restreint, + mission_carte en fin de liste`, () => {
    const on = charge(index.toolsForMode(mode));
    const off = JSON.parse(sansCR(Deno.readTextFileSync(new URL(`outils-${mode}.json`, eteint)))) as { name: string }[];
    const carte = index.TOOLS.find((t: { name: string }) => t.name === 'mission_carte');
    na.deepEqual(carte.available_in_modes, ['quick', 'advanced', 'report']);
    na.equal(carte.description, DESCRIPTION_MISSION_CARTE_FACE_UNIQUE);
    const attendu = [
      ...off.map((t) => (t.name === 'proposer_mission' ? charge([OUTIL_PROPOSER_MISSION_FACE_UNIQUE])[0] : t)),
      charge([carte])[0],
    ];
    na.ok(off.some((t) => t.name === 'proposer_mission'), 'proposer_mission présent dans le golden éteint');
    na.deepEqual(on, attendu, 'seules différences admises : proposer_mission (prospection) et mission_carte ajouté');
    const pm = on.find((t: { name: string }) => t.name === 'proposer_mission');
    na.deepEqual(pm.input_schema.properties.type.enum, ['prospection_fonciere']);
  });
  for (const vertical of ['promoteur', 'generique']) {
    Deno.test(`FACE-UNIQUE-1 ALLUMÉ — prompt système INCHANGÉ (${vertical}, ${mode}) : la consigne unique est ajoutée au TOUR`, () => {
      na.equal(index.buildSystemPrompt({ vertical, route: '/mimmozia' }, mode) + '\n', sansCR(Deno.readTextFileSync(new URL(`prompt-systeme-${vertical}-${mode}.txt`, eteint))));
    });
  }
}

Deno.test('FACE-UNIQUE-1 ALLUMÉ — registre = registre « mission_carte allumé », seule différence : mission_carte aussi en mode quick', () => {
  const on = JSON.parse(JSON.stringify(exporterRegistre(index.REGISTRE)));
  const ref = JSON.parse(sansCR(Deno.readTextFileSync(new URL('./__golden__/mission-carte/registre.json', import.meta.url))));
  const carte = ref.outils.find((o: { id: string }) => o.id === 'mission_carte');
  na.deepEqual(carte.modes, ['advanced', 'report']);
  carte.modes = ['quick', 'advanced', 'report'];
  na.deepEqual(on, ref);
});
