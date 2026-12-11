// MISSION-M06-1 — fige la sortie du code d'AVANT (racine passée en argument : extraction de 7b779372) dans
// eteint-avant.json. Lancer (Node 22) :
//   node --experimental-transform-types --no-warnings --import <racine>/supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        supabase/functions/copilot-chat/agent/__fixtures__/mission-m06-1/figer-avant.ts <racine-avant>
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CAS, ICI, rejouer } from './harnais.ts';
const racine = process.argv[2];
const sortie: Record<string, unknown> = {};
for (const c of CAS()) sortie[c.cle] = (await rejouer(racine, c)).premier;
writeFileSync(join(ICI, 'eteint-avant.json'), JSON.stringify({ code: '7b779372 (mission-m07-1, AVANT MISSION-M06-1)', selection: 'M01, M03, M04, M06, M13', missions: sortie }, null, 1) + '\n');
console.log('figé :', Object.keys(sortie).length, 'cas');
