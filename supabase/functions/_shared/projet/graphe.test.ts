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
  // Intégration (schéma v2 du Studio branché) : schemaVersion est une CHAÎNE « 2.N » ; le nombre 2 est refusé par le schéma.
  const v2Nombre = validerGraphe({ ...v2, schemaVersion: 2 }, { accepterV2: true });
  assert.equal(v2Nombre.ok, false);
  assert.ok(v2Nombre.erreurs.some((e) => e.regle === 'SCHÉMA-v2'));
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

// Intégration T0.6 / T1.3 — schéma JSON v2 du Studio (copie identique dans ./projectGraph/) branché sur la v2.
const ext = { origin: 'user-input' };
const m = (v: number) => ({ state: 'known', value: v, unit: 'm', provenance: ext });
const m2 = (v: number) => ({ state: 'known', value: v, unit: 'm2', provenance: ext });
function grapheV2Complet(): Record<string, unknown> {
  return {
    format: 'mimmozia.project-graph', schemaVersion: '2.0',
    project: { id: P, name: 'Résidence des Tilleuls', createdAt: T, owner: 'SCCV Les Tilleuls', location: { communeInsee: '64065' } },
    revision: { number: 1, previousNumber: null, createdAt: T, label: 'esquisse' },
    buildings: [{
      id: 'bld_A', rev: 1, scenarioId: 'scn_1', name: 'Bâtiment A', origin: 'generated', authorityRefId: null, naturalKey: 'bat:uid-A',
      model: { kind: 'architectural-project', key: 'uid-A' }, footprint: { state: 'unknown', reason: 'modèle détaillé' },
      levelsAboveGround: { state: 'known', value: 1, unit: 'level', provenance: ext }, height: m(3),
    }],
    levels: [{ id: 'lvl_0', rev: 1, buildingId: 'bld_A', index: 0, naturalKey: 'bat:uid-A/niv:0', name: 'RDC', elevation: m(0), height: m(3) }],
    units: [{ id: 'unt_a', rev: 1, buildingId: 'bld_A', levelId: 'lvl_0', kind: 'dwelling', typology: 'T2', naturalKey: 'bat:uid-A/niv:0/cage:1/pos:1',
      surfaces: { shab: m2(45) }, outline: { frame: 'building-local', points: [[0, 0], [6, 0], [6, 8], [0, 8]] } }],
    scenarios: [{ id: 'scn_1', rev: 1, name: 'Architecture Studio', status: 'candidate', parcelIds: [], ruleSetIds: [] }],
    idMap: { levels: { 'bat:uid-A/niv:0': 'lvl_0' }, units: { 'bat:uid-A/niv:0/cage:1/pos:1': 'unt_a' }, rooms: {} },
    milestones: [{ id: 'mst_esq', rev: 1, kind: 'schedule', label: 'Dépôt du permis', date: '2027-03-01' }],
  };
}

Deno.test('v2 activée : validée contre le schéma JSON v2 du Studio (invariants signalés « schema_seul »)', () => {
  const ok = validerGraphe(grapheV2Complet(), { accepterV2: true });
  assert.deepEqual(ok.erreurs, []);
  assert.equal(ok.ok, true);
  assert.equal(ok.invariants, 'schema_seul');
  // Exemple i09 du Studio : un local qui référence une pièce comme niveau → refus du schéma (motif d'identifiant).
  const g = grapheV2Complet();
  (g['units'] as Record<string, unknown>[])[0]['levelId'] = 'rom_a1';
  const refus = validerGraphe(g, { accepterV2: true });
  assert.equal(refus.ok, false);
  assert.ok(refus.erreurs.every((e) => e.regle === 'SCHÉMA-v2'), JSON.stringify(refus.erreurs));
  // Clés v2 lues dans le schéma : constructionElements, programmes, deliverables, validations… et non « planning ».
  assert.equal(validerGraphe({ ...grapheV2Complet(), planning: [] }, { accepterV2: true }).ok, false);
  assert.equal(validerGraphe({ ...grapheV2Complet(), constructionElements: [] }, { accepterV2: true }).ok, true);
  // Une entité v2 sans champ obligatoire est refusée.
  const sansIndex = grapheV2Complet();
  delete (sansIndex['levels'] as Record<string, unknown>[])[0]['index'];
  assert.equal(validerGraphe(sansIndex, { accepterV2: true }).ok, false);
  // Sans l'option, la v2 reste refusée ; la v1 n'est pas touchée par le schéma v2.
  assert.equal(validerGraphe(grapheV2Complet()).ok, false);
  assert.equal(validerGraphe(grapheInitial(P, 'v1', T), { accepterV2: true }).invariants, 'non_verifies');
});
