// UX-IMAGES-1 — défaut n° 2 : une demande écrite d'image / film / visite part à Mimmo (elle n'est plus prise pour
// « ouvrir la 3D » par la page, ce qui empêchait tout rendu d'être créé).
import test from 'node:test';
import assert from 'node:assert/strict';
import { demandePrevisualisation } from './intentionPrevisualisation.ts';

test('demandes de rendu écrites dans le chat : jamais interceptées', () => {
  for (const t of ['Lance l’image finale 3/4 gauche de la 3D', "Lance l'image finale 3/4 gauche du projet en 3D", 'Lance un film de la maquette 3D',
    'fais une visite 360 de la 3D', 'Lance l’aperçu de la 3D', 'génère une perspective photoréaliste en 3D'])
    assert.equal(demandePrevisualisation(t), false, t);
});

test('« génère la 3D » ouvre toujours la préparation (inchangé)', () => {
  for (const t of ['Génère la 3D', 'Je veux voir en 3D', 'ouvre studio']) assert.equal(demandePrevisualisation(t), true, t);
});
