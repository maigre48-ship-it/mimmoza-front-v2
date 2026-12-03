// UX-IMAGES-1 — défaut n° 3 : « Étude seule » confirme le choix, et l'étape 6 se valide à côté des tuiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblerSourcesEcran } from './parcoursEcran.ts';
import { calculerParcours } from '../../../lib/studio/parcours.ts';
import { confirmationFond, fondDuChoix, libelleValiderEtapeVues, vuesAValider } from './reglagesParcoursLogique.ts';

test('« Étude seule » choisie : confirmation en clair (avant : rien)', () => {
  assert.equal(confirmationFond(fondDuChoix('etude')), 'Fond retenu : « Étude seule ».');
  assert.equal(confirmationFond(fondDuChoix('photo_rue')), 'Fond retenu : « Photo de la rue (Panoramax / IGN) ».');
  assert.equal(confirmationFond(null), null);
});

test('vues validées : celles déjà choisies, sinon celles proposées par l’étape (pack plaquette), 6 au plus', () => {
  assert.deepEqual(vuesAValider(['trois_quarts_gauche']), ['trois_quarts_gauche']);
  assert.equal(vuesAValider(null).length, 6);
  assert.match(libelleValiderEtapeVues(['trois_quarts_gauche']), /^Valider l’étape : 1 vue \(3\/4 gauche\)$/);
});

test('sans étude rattachée : les vues validées dans l’étape 6 la font passer à « Fait » (avant : jamais)', () => {
  const base = { messages: [], conversationId: 'c1', typeChoisi: 'image' as const, missions: [], travaux: [], parcelle: 'AB 12', brief: null, film: null, visite: null };
  const avant = calculerParcours(assemblerSourcesEcran(base));
  assert.equal(avant.etapes.find((e) => e.cle === 'vues')?.statut, 'a_faire');
  const apres = calculerParcours(assemblerSourcesEcran({ ...base, vues: ['trois_quarts_gauche', 'face'], fond: {} }));
  const vues = apres.etapes.find((e) => e.cle === 'vues')!;
  assert.equal(vues.statut, 'fait');
  assert.equal(vues.action.libelle, 'Modifier');
});
