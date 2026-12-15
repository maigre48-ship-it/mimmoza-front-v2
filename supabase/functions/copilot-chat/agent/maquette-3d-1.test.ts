// supabase/functions/copilot-chat/agent/maquette-3d-1.test.ts
// FACE-UNIQUE-1 — libellés 3D côté serveur (interrupteur COPILOT_MAQUETTE_3D, à allumer avec CONVERGENCE_3D_SITE_ACTIF du
// site) : la maquette 3D remplace le Studio comme espace 3D nommé ; carte `maquette_3d` que le site ouvre par
// l'événement « mimmoza:ouvrir-maquette-3d ». Chaque phrase remplacée est cherchée TELLE QUELLE dans le code source : si
// elle y change, le remplacement deviendrait muet, et ce test casse.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/maquette-3d-1.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CONSIGNE_MAQUETTE_3D, EVENEMENT_OUVRIR_MAQUETTE_3D, INTERRUPTEUR_MAQUETTE_3D, LIBELLE_OUVRIR_MAQUETTE_3D, OUVERTURE_AVANT, OUVERTURE_MAQUETTE,
  REMPLACEMENTS_CONCEPTION_FAITE, REMPLACEMENTS_CONSIGNE_CONSTRUIRE, REMPLACEMENTS_DESCRIPTION_PREPARATION, REMPLACEMENTS_MESSAGE_PREPARATION,
  avecMaquette3D, carteMaquette3D, maquette3dActive, outilsStudioChatMaquette, remplacer,
} from './maquette-3d.ts';
import { OUTILS_STUDIO_CHAT, OUTIL_STUDIO_PREPARER_3D } from './outils.ts';
import { consigneConstruire } from './capacite.ts';

const source = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const STUDIO = source('./studio.ts'), MISSION = source('./mission.ts');
const ALLUME = (k: string) => (k === INTERRUPTEUR_MAQUETTE_3D ? 'actif' : undefined);
const PREP = '11111111-2222-4333-8444-555555555555', CONC = '66666666-7777-4888-9999-aaaaaaaaaaaa';

test('contrat du site (branche convergence-3d-1, lu en lecture seule) : nom d’événement et libellé exacts', () => {
  assert.equal(EVENEMENT_OUVRIR_MAQUETTE_3D, 'mimmoza:ouvrir-maquette-3d');
  assert.equal(LIBELLE_OUVRIR_MAQUETTE_3D, 'Ouvrir la maquette 3D');
  assert.deepEqual(carteMaquette3D({ preparation_id: PREP, conception_id: CONC }),
    { type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: 'mimmoza:ouvrir-maquette-3d', preparation_id: PREP, conception_id: CONC });
  assert.deepEqual(carteMaquette3D({ conception_id: CONC, panneau: 'pro' }),
    { type: 'maquette_3d', libelle: 'Ouvrir la maquette 3D', evenement: 'mimmoza:ouvrir-maquette-3d', conception_id: CONC, panneau: 'pro' });
  assert.equal(carteMaquette3D({ preparation_id: 'pas-un-uuid' }), null, 'jamais d’identifiant inventé');
  assert.equal(carteMaquette3D({}), null);
});

test('interrupteur : « actif » seulement', () => {
  assert.equal(maquette3dActive(ALLUME), true);
  assert.equal(maquette3dActive(() => undefined), false);
  assert.equal(maquette3dActive((k) => (k === INTERRUPTEUR_MAQUETTE_3D ? 'oui' : undefined)), false);
});

test('chaque phrase remplacée existe telle quelle dans le code (studio.ts, outils.ts, capacite.ts, mission.ts)', () => {
  assert.ok(STUDIO.includes(`"${OUVERTURE_AVANT}"`), 'studio.ts : ouverture');
  for (const [avant] of REMPLACEMENTS_MESSAGE_PREPARATION) assert.ok(STUDIO.includes(avant), `studio.ts : ${avant}`);
  for (const [avant] of REMPLACEMENTS_DESCRIPTION_PREPARATION) assert.ok(OUTIL_STUDIO_PREPARER_3D.description.includes(avant), `outils.ts : ${avant}`);
  for (const [avant] of REMPLACEMENTS_CONSIGNE_CONSTRUIRE) assert.ok(consigneConstruire(true).includes(avant), `capacite.ts : ${avant}`);
  for (const [avant] of REMPLACEMENTS_CONCEPTION_FAITE) assert.ok(MISSION.includes(avant), `mission.ts : ${avant}`);
});

test('description de studio_preparer_3d : plus de Studio ni de « 3D préparée » ; éteint : même liste (mêmes objets)', () => {
  assert.strictEqual(outilsStudioChatMaquette(OUTILS_STUDIO_CHAT, () => undefined), OUTILS_STUDIO_CHAT);
  const on = outilsStudioChatMaquette(OUTILS_STUDIO_CHAT, ALLUME);
  const prep = on.find((o) => o.name === 'studio_preparer_3d')!;
  assert.doesNotMatch(prep.description, /Studio|3D préparée|Dossier 3D/);
  assert.match(prep.description, /« Ouvrir la maquette 3D »/);
  assert.deepEqual(prep.input_schema, OUTIL_STUDIO_PREPARER_3D.input_schema);
  for (const o of on.filter((x) => x.name !== 'studio_preparer_3d')) assert.ok(OUTILS_STUDIO_CHAT.includes(o));
  assert.ok(OUTIL_STUDIO_PREPARER_3D.description.includes('Ouvrir la 3D préparée'), 'définition d’avant intacte (missions de conception)');
});

test('consigne ORCH-3 (variantes) et conception déjà faite : plus de renvoi au Studio', () => {
  const c = remplacer(consigneConstruire(true), REMPLACEMENTS_CONSIGNE_CONSTRUIRE);
  assert.doesNotMatch(c, /Ouvrir la 3D préparée/);
  assert.match(c, /Ouvrir la maquette 3D/);
  assert.equal(remplacer(consigneConstruire(false), REMPLACEMENTS_CONSIGNE_CONSTRUIRE), consigneConstruire(false), 'sans variantes : rien à remplacer');
  assert.match(remplacer('Sa carte est affichée avec « Ouvrir mon projet en 3D » : propose à l’utilisateur de l’ouvrir. ', REMPLACEMENTS_CONCEPTION_FAITE), /la maquette 3D du projet s’ouvre/);
  assert.match(CONSIGNE_MAQUETTE_3D, /Ne renvoie jamais l’utilisateur vers le Studio/);
});

test('sortie de studio_preparer_3d (chat) : ouverture, message et carte maquette_3d ; erreur et extension inchangées', () => {
  const message = 'Volume d’étude INDICATIF. n’écris jamais « conforme ». Rien n’a été envoyé au Studio : l’utilisateur ouvre la 3D d’un clic. ' +
    'Le parcours, le Studio et les images partent de ce dessin. Les formes à ailes (L, U, cour, redans) partent au Studio aile par aile.';
  const r = { status: 'ok' as const, source: 'studio', data: { preparation_id: PREP, conception_id: CONC, ouverture: OUVERTURE_AVANT, volume: { n: 1 } }, message };
  const on = avecMaquette3D(r);
  const d = on.data as Record<string, unknown>;
  assert.equal(d.ouverture, OUVERTURE_MAQUETTE);
  assert.deepEqual(d.maquette_3d, carteMaquette3D({ preparation_id: PREP, conception_id: CONC }));
  assert.deepEqual(d.volume, { n: 1 });
  assert.doesNotMatch(on.message!, /Studio/);
  assert.match(on.message!, /« Ouvrir la maquette 3D »/);
  assert.equal(on.source, 'studio');
  // Rien d'autre ne bouge.
  const err = { status: 'error' as const, source: 'studio', message: 'Rien n’a été envoyé au Studio : l’utilisateur ouvre la 3D d’un clic. ' };
  assert.strictEqual(avecMaquette3D(err), err);
  const ext = { status: 'ok' as const, source: 'studio', data: { preparation_id: PREP, support_extension: true }, message: 'x' };
  assert.strictEqual(avecMaquette3D(ext), ext);
  const sansId = { status: 'ok' as const, source: 'studio', data: { ouverture: OUVERTURE_AVANT }, message: 'x' };
  assert.strictEqual(avecMaquette3D(sansId), sansId);
});
