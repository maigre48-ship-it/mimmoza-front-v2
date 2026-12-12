// FILM-MISSION-1 — interrupteur COPILOT_MISSION_FILM ÉTEINT : la mission est IDENTIQUE À L'OCTET PRÈS à celle d'avant.
// L'instantané `__fixtures__/film-mission-1/eteint-avant.json` a été écrit sur d1affe6c (parcours-integration-3) AVANT
// tout changement (commit « GOLDEN À VALIDER PAR ALBÉ ») ; il est rejoué ici avec l'enveloppe du film ÉTEINTE (absente,
// « Actif », « 1 », « oui »), puis comparé octet par octet.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/filmMissionEteint.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { CHEMIN_ETEINT_AVANT, ENV_ETEINT, instantaneEteint } from './__outils__/instantaneFilmEteint.ts';
import { avecMissionFilm } from '../../copilot-chat/agent/mission-film.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const AVANT = sansCR(readFileSync(CHEMIN_ETEINT_AVANT, 'utf8'));

test('éteint (variable absente) : instantané identique à l’octet près à eteint-avant.json', async () => {
  const apres = JSON.stringify(await instantaneEteint({ envelopper: avecMissionFilm }), null, 1) + '\n';
  assert.equal(apres.length, AVANT.length);
  assert.ok(apres === AVANT, 'sortie différente de eteint-avant.json');
});

test('éteint (valeurs autres que « actif ») : instantané identique à l’octet près', async () => {
  for (const v of ['Actif', '1', 'oui', 'true', '']) {
    const lire = (k: string) => (k === 'COPILOT_MISSION_FILM' ? v : ENV_ETEINT[k]);
    const apres = JSON.stringify(await instantaneEteint({ envelopper: avecMissionFilm, lire }), null, 1) + '\n';
    assert.ok(apres === AVANT, `COPILOT_MISSION_FILM=${JSON.stringify(v)} : sortie différente`);
  }
});
