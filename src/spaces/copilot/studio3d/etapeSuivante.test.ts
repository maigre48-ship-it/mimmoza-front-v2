// UX-IMAGES-1 — défaut n° 5 : l'étape suivante est toujours visible après une validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculerParcours, sourcesVides } from '../../../lib/studio/parcours.ts';
import { etapeSuivante, etapesToutJusteFaites, phraseValidation, statutsDe } from './etapeSuivante.ts';

const base = () => {
  const s = sourcesVides('image');
  return { ...s, terrain: 'Parcelle AB 12', volume: { pret: true, resume: '3D' }, habillage: { resume: 'brique', attenduParMimmo: false } };
};

test('étape suivante = la courante du parcours, avec un texte clair', () => {
  const p = calculerParcours(base() as never);
  const e = etapeSuivante(p);
  assert.ok(e);
  assert.equal(e!.cle, p.courante);
  assert.match(e!.texte, /^Étape suivante : \d+\. /);
});

test('après la validation des vues (étape 6), on annonce la validation ET l’étape suivante (aperçu)', () => {
  const avant = calculerParcours(base() as never);
  const s = base();
  const apres = calculerParcours({ ...s, rendu: { ...s.rendu, vues: ['trois_quarts_gauche'], vuesChoisies: true } } as never);
  const faites = etapesToutJusteFaites(statutsDe(avant), apres);
  assert.deepEqual(faites.map((e) => e.cle), ['vues']);
  const phrase = phraseValidation(faites, apres)!;
  assert.match(phrase, /Étape 6 « Vues & ambiance » validée\. Étape suivante : 7\. Aperçu\./);
});

test('premier affichage : rien d’annoncé', () => {
  const p = calculerParcours(base() as never);
  assert.deepEqual(etapesToutJusteFaites(null, p), []);
  assert.equal(phraseValidation([], p), null);
});
