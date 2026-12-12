// IMAGES-MISSION-1 — interrupteur COPILOT_MISSION_IMAGES ÉTEINT : la mission est IDENTIQUE À L'OCTET PRÈS à celle d'avant.
// L'instantané `__fixtures__/film-mission-1/eteint-avant.json` (FILM-MISSION-1, écrit AVANT le film, commit « GOLDEN À
// VALIDER PAR ALBÉ ») est rejoué ici avec les enveloppes du film ET des images ÉTEINTES (variable absente, « Actif », « 1 »,
// « oui », « true », vide), puis comparé octet par octet. Il couvre la chaîne M07, M07 en cours 30 jours, M07 jamais pris,
// l'outil mission_carte (dont « devis pack visuels » avec M14) et la construction d'une mission de fond.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/imagesMissionEteint.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { CHEMIN_ETEINT_AVANT, ENV_ETEINT, instantaneEteint } from './__outils__/instantaneFilmEteint.ts';
import { avecMissionFilm } from '../../copilot-chat/agent/mission-film.ts';
import { avecMissionImages } from '../../copilot-chat/agent/mission-images.ts';
import type { DependancesMissionCarte } from '../../copilot-chat/agent/mission-carte.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const AVANT = sansCR(readFileSync(CHEMIN_ETEINT_AVANT, 'utf8'));
const envelopper = (d: DependancesMissionCarte, lire: (k: string) => string | undefined) => avecMissionImages(avecMissionFilm(d, lire), lire);

test('éteint (variable absente) : instantané identique à l’octet près à eteint-avant.json', async () => {
  const apres = JSON.stringify(await instantaneEteint({ envelopper }), null, 1) + '\n';
  assert.equal(apres.length, AVANT.length);
  assert.ok(apres === AVANT, 'sortie différente de eteint-avant.json');
});

test('éteint (valeurs autres que « actif ») : instantané identique à l’octet près', async () => {
  for (const v of ['Actif', '1', 'oui', 'true', '']) {
    const lire = (k: string) => (k === 'COPILOT_MISSION_IMAGES' ? v : ENV_ETEINT[k]);
    const apres = JSON.stringify(await instantaneEteint({ envelopper, lire }), null, 1) + '\n';
    assert.ok(apres === AVANT, `COPILOT_MISSION_IMAGES=${JSON.stringify(v)} : sortie différente`);
  }
});

test('allumé : l’instantané CHANGE (le test d’égalité ci-dessus n’est pas aveugle)', async () => {
  const lire = (k: string) => (k === 'COPILOT_MISSION_IMAGES' ? 'actif' : ENV_ETEINT[k]);
  const apres = JSON.stringify(await instantaneEteint({ envelopper, lire }), null, 1) + '\n';
  assert.notEqual(apres, AVANT);
});
