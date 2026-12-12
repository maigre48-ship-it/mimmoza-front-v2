// src/spaces/copilot/accueil/multiParcellesLogique.test.ts
// MULTI-PARCELLES-1 — saisie de plusieurs parcelles (pur) + branchement sur l'accueil derrière l'interrupteur.
//   node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/accueil/multiParcellesLogique.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { MAX_PARCELLES_SAISIE, analyserSaisie, demandeMissionParcelles, libelleParcelle, messagesSaisie, multiParcellesFrontActif } from './multiParcellesLogique.ts';

test('interrupteur : éteint par défaut, allumé seulement par « actif »', () => {
  assert.equal(multiParcellesFrontActif(undefined), false);
  assert.equal(multiParcellesFrontActif({}), false);
  assert.equal(multiParcellesFrontActif({ VITE_MISSION_MULTI_PARCELLES: 'true' }), false);
  assert.equal(multiParcellesFrontActif({ VITE_MISSION_MULTI_PARCELLES: 'actif' }), true);
});

test('saisie : une référence par ligne, virgules, « et », espaces et minuscules admis ; doublons retirés', () => {
  const a = analyserSaisie('64065000AI0002\n64065 000 ai 0003, 64065000AI0002 et 64065000AP0350');
  assert.deepEqual(a.parcelles.map((p) => p.idu), ['64065000AI0002', '64065000AI0003', '64065000AP0350']);
  assert.equal(a.doublons, 1);
  assert.deepEqual(a.illisibles, []);
  assert.deepEqual(a.communes, ['64065']);
  assert.equal(a.pret, true);
  assert.equal(libelleParcelle(a.parcelles[0]), 'section AI n° 2 (INSEE 64065)');
});

test('saisie : référence illisible signalée, la demande ne part pas', () => {
  const a = analyserSaisie('64065000AI0002\nAI 3 Ascain\n12345678901234');
  assert.deepEqual(a.parcelles.map((p) => p.idu), ['64065000AI0002']);
  assert.deepEqual(a.illisibles, ['AI 3 Ascain', '12345678901234']);
  assert.equal(a.pret, false);
  assert.equal(demandeMissionParcelles(a), '');
  assert.match(messagesSaisie(a).join(' '), /Référence illisible/);
});

test('saisie : une seule parcelle, plus de 8, plusieurs communes', () => {
  const une = analyserSaisie('64065000AI0002');
  assert.equal(une.pret, false);
  assert.match(messagesSaisie(une).join(' '), /Une seule parcelle/);
  const neuf = analyserSaisie(Array.from({ length: MAX_PARCELLES_SAISIE + 1 }, (_, i) => `64065000AI${String(i + 1).padStart(4, '0')}`).join('\n'));
  assert.equal(neuf.parcelles.length, MAX_PARCELLES_SAISIE);
  assert.equal(neuf.enTrop, 1);
  assert.equal(neuf.pret, false);
  const deux = analyserSaisie('64065000AI0002, 2A004000AB0012');
  assert.deepEqual(deux.communes, ['64065', '2A004']);
  assert.equal(deux.pret, true);
  assert.match(messagesSaisie(deux).join(' '), /2 communes/);
  assert.deepEqual(analyserSaisie(null).parcelles, []);
});

test('demande : toutes les références, dans l’ordre, avec « mission » et « dossier complet » (mots lus par le serveur)', () => {
  const d = demandeMissionParcelles(analyserSaisie('64065000AI0002\n64065000AI0003'));
  assert.match(d, /mission à la carte \(dossier complet\)/);
  assert.match(d, /ces 2 parcelles : 64065000AI0002, 64065000AI0003\./);
  assert.ok(d.length < 400);
});

test('branchement : la saisie n’est rendue que derrière l’interrupteur, et pré-remplit la demande', () => {
  const page = readFileSync(new URL('../MimmozIAPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /const MULTI_PARCELLES_ACTIF = multiParcellesFrontActif\(import\.meta\.env as unknown as Record<string, unknown>\);/);
  assert.match(page, /\{MULTI_PARCELLES_ACTIF && <SaisieMultiParcelles onPreparer=\{preRemplirDepuisAccueil\} \/>\}/);
  assert.equal((page.match(/<SaisieMultiParcelles/g) ?? []).length, 1);
});
