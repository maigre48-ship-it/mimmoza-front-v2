// Tests Deno de _shared/projet/graphe.ts (données synthétiques).
// Deno :  deno test --no-lock --no-check -A supabase/functions/_shared/projet/graphe.test.ts
// Node :  node --import ./supabase/functions/_shared/projet/outils/deno-test-shim.mjs --test supabase/functions/_shared/projet/graphe.test.ts
import assert from 'node:assert/strict';
import {
  empreinteContenu, empreinteGraphe, grapheInitial, identifiantsEntites, jsonCanonique, lireSchemaVersion, rebaserGraphe, validerGraphe,
} from './graphe.ts';

const P = '11111111-1111-4111-8111-111111111111';
const T = '2026-12-01T00:00:00Z';

Deno.test('empreinte identique à graphSha256 du Studio (vecteur calculé avec src/core/projectGraph/hash.ts)', async () => {
  const doc = {
    schemaVersion: '1.0', format: 'mimmozia.project-graph',
    project: { name: 'Vecteur é', id: P, createdAt: T },
    revision: { previousNumber: null, number: 1, createdAt: T, note: undefined },
    extensions: { z: [3, { b: 1, a: 2 }], a: 'x' },
  };
  assert.equal(jsonCanonique(doc),
    '{"extensions":{"a":"x","z":[3,{"a":2,"b":1}]},"format":"mimmozia.project-graph","project":{"createdAt":"2026-12-01T00:00:00Z","id":"11111111-1111-4111-8111-111111111111","name":"Vecteur é"},"revision":{"createdAt":"2026-12-01T00:00:00Z","number":1,"previousNumber":null},"schemaVersion":"1.0"}');
  assert.equal(await empreinteGraphe(doc), '6dda8070610e439712adf99f5677d60e79434b07c1adb3f3774ded1050e3c1a0');
});

Deno.test('v1 minimale acceptée ; invariants signalés non vérifiés sans le paquet du Studio', () => {
  const r = validerGraphe(grapheInitial(P, 'Projet synthétique', T));
  assert.equal(r.ok, true);
  assert.equal(r.majeure, 1);
  assert.equal(r.invariants, 'non_verifies');
});

Deno.test('enveloppe : format, version, clés, project, revision (R6, R13)', () => {
  const base = grapheInitial(P, 'X', T);
  const motif = (doc: unknown) => validerGraphe(doc).erreurs.map((e) => e.regle).join(',');
  assert.equal(validerGraphe(null).ok, false);
  assert.match(motif({ ...base, format: 'autre' }), /FORMAT/);
  assert.match(motif({ ...base, schemaVersion: '1' }), /VERSION/);
  assert.match(motif({ ...base, schemaVersion: '1.1' }), /VERSION/);
  assert.match(motif({ ...base, schemaVersion: '3.0' }), /VERSION/);
  assert.match(motif({ ...base, pirate: 1 }), /SCHÉMA/);
  assert.match(motif({ ...base, buildings: {} }), /SCHÉMA/);
  assert.match(motif({ ...base, regulation: [] }), /SCHÉMA/);
  assert.match(motif({ ...base, project: { ...(base.project as Record<string, unknown>), id: 'pas-un-uuid' } }), /SCHÉMA/);
  assert.match(motif({ ...base, revision: { number: 2, previousNumber: 5, createdAt: T } }), /R6/);
  assert.match(motif({ ...base, revision: { number: 1, previousNumber: 1, createdAt: T } }), /R6/);
  assert.match(motif({ ...base, revision: { number: 2, previousNumber: 1, createdAt: T, removedIds: ['a', 'a'] } }), /SCHÉMA/);
  assert.match(motif({ ...base, revision: { number: 1, previousNumber: null, createdAt: '2020-01-01T00:00:00Z' } }), /R13/);
  assert.equal(validerGraphe({ ...base, buildings: [], regulation: {}, extensions: {} }).ok, true);
});

Deno.test('v2 préparée : refusée par défaut, acceptée (clés additives) quand elle est activée', () => {
  const v2 = { ...grapheInitial(P, 'X', T), schemaVersion: '2.0', levels: [], units: [], rooms: [] };
  const refus = validerGraphe(v2);
  assert.equal(refus.ok, false);
  assert.equal(refus.majeure, 2);
  assert.match(refus.erreurs[0].message, /v2/);
  assert.equal(validerGraphe(v2, { accepterV2: true }).ok, true);
  assert.equal(validerGraphe({ ...v2, schemaVersion: 2 }, { accepterV2: true }).ok, true);
  assert.equal(validerGraphe({ ...grapheInitial(P, 'X', T), levels: [] }).ok, false, 'une clé v2 dans un document v1 est refusée');
  assert.deepEqual(lireSchemaVersion('1.0'), { majeure: 1, mineure: 0 });
  assert.equal(lireSchemaVersion('1'), null);
});

Deno.test('validateur complet branché : son verdict est appliqué et annoncé', () => {
  const doc = grapheInitial(P, 'X', T);
  assert.equal(validerGraphe(doc, { validateurComplet: () => [] }).invariants, 'ok');
  const r = validerGraphe(doc, { validateurComplet: () => [{ regle: 'R2', message: 'référence orpheline' }] });
  assert.equal(r.ok, false);
  assert.equal(r.erreurs[0].regle, 'R2');
});

Deno.test('rebaserGraphe : nouvelle révision, removedIds = entités disparues, contenu inchangé', async () => {
  const v1 = { ...grapheInitial(P, 'X', T), buildings: [{ id: 'bld_a' }] };
  const v2 = { ...v1, revision: { number: 2, previousNumber: 1, createdAt: T }, buildings: [{ id: 'bld_a' }, { id: 'bld_b', parts: [{ id: 'xx_interne' }] }] };
  const r = rebaserGraphe(v1, v2, 2, '2026-12-02T00:00:00Z', 'Restauration de la version 1');
  assert.deepEqual(r['revision'], { number: 3, previousNumber: 2, createdAt: '2026-12-02T00:00:00Z', note: 'Restauration de la version 1', removedIds: ['bld_b', 'xx_interne'] });
  assert.equal(await empreinteContenu(r), await empreinteContenu(v1));
  assert.notEqual(await empreinteGraphe(r), await empreinteGraphe(v1));
  assert.deepEqual([...identifiantsEntites(v2)].sort(), ['bld_a', 'bld_b', 'xx_interne']);
  assert.equal(validerGraphe(r).ok, true);
});
