// CONFIG-1 — câblage de l'interrupteur COPILOT_MISSION_CARTE dans index.ts (test statique, le serveur n'est pas démarré),
// puis import d'index.ts interrupteur ÉTEINT : mission_carte absent de TOOLS et du registre.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-carte-interrupteur.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const source = sansCR(readFileSync(new URL('../index.ts', import.meta.url), 'utf8'));

Deno.test('Interrupteur CONFIG-1 — comparaison stricte à « actif » (configurateur.ts)', () => {
  const c = sansCR(readFileSync(new URL('../../_shared/mission-carte/configurateur.ts', import.meta.url), 'utf8'));
  na.match(c, /export function missionCarteActive\(lire[\s\S]{0,80}?\): boolean \{\s*return lire\(INTERRUPTEUR_MISSION_CARTE\) === 'actif';\s*\}/);
  na.match(c, /export const INTERRUPTEUR_MISSION_CARTE = 'COPILOT_MISSION_CARTE';/);
});

Deno.test('Interrupteur CONFIG-1 — les 5 points de câblage d’index.ts passent tous par l’interrupteur', () => {
  na.match(source, /\.\.\.outilsMissionCarte\(\(k\) => Deno\.env\.get\(k\)\),\n\];/);
  na.match(source, /if \(name === OUTIL_MISSION_CARTE && missionCarteActive\(\(k\) => Deno\.env\.get\(k\)\)\) return await executerOutilMissionCarte\(/);
  na.match(source, /\.mission_carte_action = missionCarteActive\(\(k\) => Deno\.env\.get\(k\)\) \? actionMissionDuMessage\(payload\.message\) : null;/);
  na.match(source, /\.\.\.\(missionCartePertinente\(\[userText, texteAssistantPrecedent\], \(k\) => Deno\.env\.get\(k\)\) \? \[OUTIL_MISSION_CARTE\] : \[\]\),/);
  na.match(source, /const consigneMission = consigneMissionCarte\(/);
  // L'aiguillage d'executeToolBrut n'a AUCUN `case` nouveau (complétude du registre éteint inchangée).
  na.doesNotMatch(source, /case OUTIL_MISSION_CARTE|case 'mission_carte'/);
  // Lignes de CODE d'index.ts qui citent la mission à la carte : 8 au plus (modifications minimales et localisées).
  const lignes = source.split('\n').filter((l) => !/^\s*\/\//.test(l) && /MissionCarte|MISSION_CARTE|mission_carte|missionCarte/.test(l));
  na.ok(lignes.length <= 8, `${lignes.length} lignes`);
});

Deno.test('Interrupteur CONFIG-1 ÉTEINT — mission_carte absent de TOOLS, des modes et du registre', async () => {
  Deno.env.delete('COPILOT_MISSION_CARTE');
  const D = Deno as any;
  const servir = D.serve;
  D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
  let index: any;
  try { index = await import('../index.ts'); } finally { D.serve = servir; }
  na.equal(index.TOOLS.some((t: { name: string }) => t.name === 'mission_carte'), false);
  for (const m of ['quick', 'advanced', 'report']) na.equal(index.toolsForMode(m).some((t: { name: string }) => t.name === 'mission_carte'), false);
  na.equal(index.REGISTRE.obtenir('mission_carte'), null);
});
