// UX-IMAGES-1 — défaut n° 1 : un thème d'habillage non choisi = « Mimmo choisit » par défaut, jamais bloquant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { habillageAvecDefauts, habillageComplet, habillageVide, phraseHabillageParDefaut, ficheHabillage } from './habillageProjet.ts';

test('rien de choisi : les 3 thèmes sont délégués par défaut et l’habillage devient complet', () => {
  const r = habillageAvecDefauts(habillageVide(), '2026-12-03T10:00:00Z');
  assert.deepEqual(r.parDefaut, ['matieres', 'deco', 'exterieur']);
  assert.equal(habillageComplet(r.habillage), true);
  assert.equal(r.habillage.themes.deco?.mode, 'delegue');
  assert.deepEqual(Object.keys(ficheHabillage(r.habillage).themes as object), ['matieres', 'deco', 'exterieur']);
});

test('un thème choisi par l’utilisateur est gardé tel quel ; seuls les autres passent à « Mimmo choisit »', () => {
  const h = { themes: { matieres: { mode: 'choisi' as const, resume: 'brique', le: '2026-12-01T00:00:00Z' } }, amenagement: null };
  const r = habillageAvecDefauts(h, '2026-12-03T10:00:00Z');
  assert.deepEqual(r.parDefaut, ['deco', 'exterieur']);
  assert.equal(r.habillage.themes.matieres?.mode, 'choisi');
  assert.equal(r.habillage.themes.matieres?.resume, 'brique');
  assert.equal(h.themes.hasOwnProperty('deco'), false, 'l’entrée n’est pas modifiée');
});

test('phrase près du bouton : dit ce que Mimmo choisit, vide si tout est choisi', () => {
  assert.equal(phraseHabillageParDefaut([]), '');
  assert.match(phraseHabillageParDefaut(['deco', 'exterieur']), /Mimmo choisit par défaut : « Déco des pièces » et « Extérieurs et végétation »/);
});
