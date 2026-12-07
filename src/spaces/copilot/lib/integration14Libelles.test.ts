// INTÉGRATION 14 — l'outil du bilan marchand de biens a un libellé français (aucun nom interne dans le chat).
import test from 'node:test';
import assert from 'node:assert/strict';
import { libelleOutil } from './libellesOutils.ts';

test('calculer_bilan_marchand : libellé français, jamais le nom interne', () => {
  assert.equal(libelleOutil('calculer_bilan_marchand'), 'Calcul du bilan marchand de biens');
  assert.doesNotMatch(libelleOutil('calculer_bilan_marchand'), /[a-z]+_[a-z_]+/);
});
