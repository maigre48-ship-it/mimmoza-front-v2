import test from 'node:test';
import assert from 'node:assert/strict';
import {
  affichageApresOuverture, classeAffichage, etapeDuDossier, largeurPreferee, montreParLeDossier, normaliserDemande,
  LIBELLES_WORKSPACE, TYPES_WORKSPACE,
} from './workspaceLogique.ts';

test('workspace : fermé → ouvert à droite ; un affichage demandé est respecté ; large devient plein sur petit écran', () => {
  assert.equal(affichageApresOuverture('ferme', undefined, false), 'cote');
  assert.equal(affichageApresOuverture('large', undefined, false), 'large', 'déjà ouvert : on garde la largeur');
  assert.equal(affichageApresOuverture('ferme', 'plein', false), 'plein');
  assert.equal(affichageApresOuverture('ferme', 'large', true), 'plein');
  assert.equal(affichageApresOuverture('cote', undefined, true), 'cote');
});

test('workspace : demande validée (type connu, identifiants courts), sinon refusée', () => {
  assert.deepEqual(normaliserDemande({ type: 'bilan', projetId: ' p1 ', livrableId: 'v2' }), { type: 'bilan', projetId: 'p1', livrableId: 'v2', conversationId: null });
  assert.equal(normaliserDemande({ type: 'tableur-inconnu' }), null);
  assert.equal(normaliserDemande(null), null);
  assert.equal(normaliserDemande({ type: 'plan', livrableId: 'x'.repeat(500) })?.livrableId, null);
  assert.equal(normaliserDemande({ type: 'plan', affichage: 'n-importe' })?.affichage, undefined);
  assert.equal(normaliserDemande({ type: 'plan', affichage: 'plein' })?.affichage, 'plein');
});

test('workspace : le dossier de projet existant montre 3D, terrain, BIM, plans et rendus ; le reste passe par une vue', () => {
  assert.equal(etapeDuDossier('bim', 'bim-etape'), 'bim-etape');
  assert.equal(etapeDuDossier('plan', 'b'), 'plans');
  assert.equal(etapeDuDossier('film', 'b'), 'final');
  assert.equal(etapeDuDossier('bilan', 'b'), null);
  assert.equal(montreParLeDossier('projet3d'), true);
  assert.equal(montreParLeDossier('suivi'), false);
  for (const t of TYPES_WORKSPACE) assert.ok(LIBELLES_WORKSPACE[t], `libellé de ${t}`);
});

test('workspace : classes CSS historiques et préférence de largeur (jamais d’ouverture imposée)', () => {
  assert.equal(classeAffichage('cote'), 'is-3d-ouvert');
  assert.equal(classeAffichage('plein'), 'is-3d-plein');
  assert.equal(largeurPreferee('large'), 'large');
  assert.equal(largeurPreferee('ouvert'), 'cote');
  assert.equal(largeurPreferee(null), 'cote');
});
