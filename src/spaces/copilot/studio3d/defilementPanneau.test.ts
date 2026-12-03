// UX-IMAGES-1 — défaut n° 7 : le panneau de droite ne remonte plus tout seul pendant le suivi du rendu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commandeLanceType, demandeDeDefilementFraiche } from './defilementPanneau.ts';

test('clic sur une étape (jeton nouveau, émis à l’instant) : on fait défiler', () => {
  assert.equal(demandeDeDefilementFraiche({ jeton: 3, dejaTraite: 2, emiseLe: 10_000, maintenant: 10_150 }), true);
});

test('remontage du panneau pendant le suivi : même vieux jeton, mémoire repartie de 0 → pas de défilement', () => {
  // ancien code : `jeton !== dernier` (dernier = 0 après remontage) suffisait → saut en haut du panneau
  assert.equal(demandeDeDefilementFraiche({ jeton: 3, dejaTraite: 0, emiseLe: 10_000, maintenant: 70_000 }), false);
});

test('jeton déjà traité ou nul : jamais', () => {
  assert.equal(demandeDeDefilementFraiche({ jeton: 3, dejaTraite: 3, emiseLe: 10_000, maintenant: 10_001 }), false);
  assert.equal(demandeDeDefilementFraiche({ jeton: 0, dejaTraite: 0, emiseLe: 10_000, maintenant: 10_001 }), false);
});

test('sans date d’émission : comportement d’avant (le jeton seul décide)', () => {
  assert.equal(demandeDeDefilementFraiche({ jeton: 1, dejaTraite: 0, maintenant: 5 }), true);
});

test('défaut n° 4 : « Lancer » de l’étape du chat lance une fois, jamais au remontage ni sans date', () => {
  const c = { lancer: true, feuille: 'image' as const, emiseLe: 1 };
  assert.equal(commandeLanceType(c, true, true), 'image');
  assert.equal(commandeLanceType(c, false, true), null, 'remontage : rien n’est relancé');
  assert.equal(commandeLanceType({ ...c, emiseLe: undefined }, true, true), null);
  assert.equal(commandeLanceType({ ...c, lancer: false }, true, true), null, 'simple ouverture de feuille');
  assert.equal(commandeLanceType({ ...c, feuille: 'film' as const }, true, true), null, 'film : la carte de scénario du chat lance');
  assert.equal(commandeLanceType({ ...c, feuille: 'visite360' as const }, true, false), 'visite360');
});
