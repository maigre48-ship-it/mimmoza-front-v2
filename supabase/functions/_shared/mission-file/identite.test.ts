// PARCOURS-INTEGRATION-1 — SÉCURITÉ des tranches planifiées (D-PA-4) : secret interne, identité de mission lue en base,
// revérification du propriétaire. Faux client en mémoire (aucune base, aucun réseau).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/identite.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { contexteDeMission, egalTempsConstant, identiteDeMission, secretInterneValide, verifierRattachement, SECRET_MISSION_FOND } from './identite.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';

const SECRET = 'secret-de-test-0123456789-abcdefghijklmnop';
const lire = (v: string | undefined) => (k: string) => (k === SECRET_MISSION_FOND ? v : undefined);
const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const MA = '00000000-0000-4000-8000-00000000a001';
const MB = '00000000-0000-4000-8000-00000000b001';
const mission = (id: string, user: string, cle: string) => ({ id, user_id: user, conversation_id: null, projet_id: null, point: { cle_mission: cle } as never });

test('secret interne : refus par défaut (absent, trop court), mauvais secret refusé, bon secret accepté', () => {
  assert.equal(secretInterneValide(SECRET, lire(undefined)), false, 'secret non configuré : refus');
  assert.equal(secretInterneValide('court', lire('court')), false, 'secret trop court : refus même s’il est égal');
  assert.equal(secretInterneValide(null, lire(SECRET)), false, 'appel externe sans secret : refus');
  assert.equal(secretInterneValide('', lire(SECRET)), false);
  assert.equal(secretInterneValide(`${SECRET}x`, lire(SECRET)), false);
  assert.equal(secretInterneValide(SECRET.replace(/.$/, 'Z'), lire(SECRET)), false);
  assert.equal(secretInterneValide(SECRET, lire(SECRET)), true);
  assert.equal(egalTempsConstant('abc', 'abd'), false);
  assert.equal(egalTempsConstant('abc', 'abc'), true);
});

test('identité : construite seulement depuis une mission lue en base (uuid, clé), contexte avec mission_user_id', () => {
  assert.throws(() => identiteDeMission(mission('pas-un-uuid', A, 'mc-1')), /IDENTITE_MISSION_INVALIDE/);
  assert.throws(() => identiteDeMission(mission(MA, 'x', 'mc-1')), /IDENTITE_MISSION_INVALIDE/);
  assert.throws(() => identiteDeMission(mission(MA, A, '')), /IDENTITE_MISSION_INVALIDE/);
  const id = identiteDeMission(mission(MA, A, 'mc-1'));
  assert.deepEqual([id.missionId, id.userId, id.cleMission, id.origine], [MA, A, 'mc-1', 'base']);
  const ctx = contexteDeMission(id);
  assert.equal(ctx.mission_user_id, A);
  assert.equal('user_id' in ctx, false);
});

test('rattachement revérifié en base : la mission d’un autre utilisateur, une clé changée ou un autre type sont refusés', async () => {
  const t: Tables = {
    agent_missions: [
      { id: MA, user_id: A, type: 'mission_carte', criteres: { cle_mission: 'mc-a' } },
      { id: MB, user_id: B, type: 'mission_carte', criteres: { cle_mission: 'mc-b' } },
    ],
  };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  assert.equal(await verifierRattachement(db, identiteDeMission(mission(MA, A, 'mc-a'))), true);
  // Attaque : identité forgée « mission de B au nom de A » → refus.
  assert.equal(await verifierRattachement(db, identiteDeMission(mission(MB, A, 'mc-b'))), false);
  assert.equal(await verifierRattachement(db, identiteDeMission(mission(MA, A, 'mc-autre'))), false);
  assert.equal(await verifierRattachement(db, { ...identiteDeMission(mission(MA, A, 'mc-a')), origine: 'requete' as never }), false);
  t.agent_missions[0].type = 'conception';
  assert.equal(await verifierRattachement(db, identiteDeMission(mission(MA, A, 'mc-a'))), false);
});
