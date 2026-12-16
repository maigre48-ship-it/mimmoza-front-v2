// supabase/functions/couts-construction-v1/zone.test.ts — CHIFFRAGE-2 : clé de zone ABC insensible à la casse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLES_ZONE_ABC, cleZoneAbc } from './zone.ts';

test('A bis : toutes les écritures donnent la clé « Abis » de la table (coefficient 1,30 enfin trouvé)', () => {
  for (const z of ['Abis', 'ABIS', 'abis', 'A bis', 'a bis', 'A_bis', 'a-bis', '  A  BIS ']) assert.equal(cleZoneAbc(z), 'Abis', z);
});

test('A, B1, B2, C : même clé qu’avant (majuscules) — aucun autre montant ne change', () => {
  for (const [z, attendu] of [['A', 'A'], ['a', 'A'], ['b1', 'B1'], ['B1', 'B1'], ['b2', 'B2'], ['c', 'C'], [' C ', 'C']] as const) {
    assert.equal(cleZoneAbc(z), attendu, z);
    assert.equal(cleZoneAbc(z), z.trim().toUpperCase(), `${z} : identique à l’ancien toUpperCase()`);
  }
});

test('inconnue ou vide : comportement d’avant (majuscules / absente)', () => {
  assert.equal(cleZoneAbc('Z'), 'Z');
  assert.equal(cleZoneAbc('b3'), 'B3');
  for (const v of [undefined, null, '', '   ', 3, {}]) assert.equal(cleZoneAbc(v), undefined);
});

test('clés figées sur la table couts_zone_coefficient (lecture seule du 16/12/2026)', () => {
  assert.deepEqual([...CLES_ZONE_ABC].sort(), ['A', 'Abis', 'B1', 'B2', 'C']);
});
