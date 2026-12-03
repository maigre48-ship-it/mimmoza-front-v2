// UX-IMAGES-1 — défaut n° 8 : le chat ne reprend jamais le défilement à l'utilisateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { changementFil, doitSuivreLeBas, estEnBas, signatureFil } from './defilementChat.ts';

test('estEnBas : en bas à 80 px près ; à mi-hauteur : non', () => {
  assert.equal(estEnBas({ scrollTop: 900, scrollHeight: 1500, clientHeight: 600 }), true);
  assert.equal(estEnBas({ scrollTop: 830, scrollHeight: 1500, clientHeight: 600 }), true);
  assert.equal(estEnBas({ scrollTop: 400, scrollHeight: 1500, clientHeight: 600 }), false);
  assert.equal(estEnBas({ scrollTop: 0, scrollHeight: 500, clientHeight: 600 }), true, 'fil plus court que la fenêtre');
});

const m = (id: string, role: string, status = 'complete') => ({ id, role, status });

test('nouveau message vs mise à jour en place de la carte de progression', () => {
  const a = signatureFil('c1', [m('1', 'user'), m('2', 'assistant')]);
  assert.equal(changementFil(a, signatureFil('c1', [m('1', 'user'), m('2', 'assistant')])), 'mise-a-jour');
  assert.equal(changementFil(a, signatureFil('c1', [m('1', 'user'), m('2', 'assistant'), m('3', 'user')])), 'nouveau-message');
  assert.equal(changementFil(a, signatureFil('c2', [m('9', 'user')])), 'reinitialisation');
  assert.equal(changementFil(signatureFil('c1', []), a), 'reinitialisation', 'chargement de la conversation');
  assert.equal(changementFil(null, a), 'reinitialisation');
  // remplacement de l'identifiant local par l'identifiant en base (même nombre) : nouveau dernier message
  assert.equal(changementFil(a, signatureFil('c1', [m('1', 'user'), m('2b', 'assistant')])), 'nouveau-message');
});

test('défaut du 02/12 : utilisateur à mi-hauteur, la carte de progression se met à jour → on ne bouge pas', () => {
  const avant = signatureFil('c1', [m('1', 'user'), m('2', 'assistant')]);
  const apres = signatureFil('c1', [m('1', 'user'), m('2', 'assistant')]);
  assert.equal(doitSuivreLeBas(changementFil(avant, apres), false, apres), false);
  // même en bas : une mise à jour de carte (réponse terminée) ne fait pas défiler
  assert.equal(doitSuivreLeBas('mise-a-jour', true, apres), false);
});

test('nouveau message : suivi seulement si l’utilisateur est en bas, ou si c’est son propre envoi', () => {
  const deMimmo = signatureFil('c1', [m('1', 'user'), m('2', 'assistant', 'streaming')]);
  assert.equal(doitSuivreLeBas('nouveau-message', true, deMimmo), true);
  assert.equal(doitSuivreLeBas('nouveau-message', false, deMimmo), false);
  const envoi = signatureFil('c1', [m('1', 'user'), m('2', 'assistant'), m('3', 'user')]);
  assert.equal(doitSuivreLeBas('nouveau-message', false, envoi), true);
});

test('réponse de Mimmo en cours d’écriture : suivie si l’utilisateur est en bas, jamais s’il lit plus haut', () => {
  const s = signatureFil('c1', [m('1', 'user'), m('2', 'assistant', 'streaming')]);
  assert.equal(doitSuivreLeBas('mise-a-jour', true, s), true);
  assert.equal(doitSuivreLeBas('mise-a-jour', false, s), false);
  assert.equal(doitSuivreLeBas('reinitialisation', false, s), true);
  assert.equal(doitSuivreLeBas('aucun', true, s), false);
});
