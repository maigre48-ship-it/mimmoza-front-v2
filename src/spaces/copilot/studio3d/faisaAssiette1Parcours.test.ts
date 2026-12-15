// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/faisaAssiette1Parcours.test.ts
// FAISA-ASSIETTE-1 (15/12/2026, copilot-chat v389) — « Fais-moi une faisabilité sur un terrain à Ascain » : sous le devis
// de la mission de FAISABILITÉ apparaissait « Votre parcours · Images — 0 sur 8 étapes ». CHAT-COHERENCE-1 comptait tout
// appel `proposer_mission` comme une réponse du parcours visuel, quel que soit le type de mission.
import test from 'node:test';
import assert from 'node:assert/strict';
import { affichageCarteParcours, ancreCarteParcours, appelTouchantLeParcours, assemblerSourcesEcran, type EntreeEcran } from './parcoursEcran.ts';

const CONV = 'c0c0c0c0-0000-4000-8000-000000000002';
type M = EntreeEcran['messages'][number];
const msg = (id: string, role: 'user' | 'assistant', text: string, toolCalls: M['toolCalls'] = []): M => ({ id, role, text, toolCalls, status: 'complete' });
const sources = (messages: M[], missions: EntreeEcran['missions'] = []) => assemblerSourcesEcran({
  messages, conversationId: CONV, typeChoisi: null, missions, travaux: [], parcelle: null, brief: null, film: null, visite: null,
});
const devis = (type: string | null, ou: 'output' | 'input' = 'output') => ({
  name: 'proposer_mission', status: 'success',
  ...(ou === 'output' ? { output: { status: 'ok', data: type ? { mission_id: 'm1', type, statut: 'devis' } : { mission_id: 'm1' } } } : { input: { type, objectif: 'x' } }),
});

const filAscain = (outil: M['toolCalls']): M[] => [
  msg('u1', 'user', 'Fais-moi une faisabilité sur un terrain à Ascain'),
  msg('a1', 'assistant', 'Deux possibilités : AI0002 seule ou l’assiette AI0001 + AI0002 (2 349 m²).'),
  msg('u2', 'user', 'L’assiette, garde 12 logements R+2 (7 LLS + 5 libres), prix foncier 100 000 €'),
  msg('a2', 'assistant', 'Voici le devis de la mission de faisabilité.', outil),
];

test('cas du 15/12 : devis d’une mission de FAISABILITÉ → ni carte ni bouton « Votre parcours »', () => {
  const fil = filAscain([devis('faisabilite')]);
  assert.equal(affichageCarteParcours(fil, sources(fil)), null);
  assert.equal(ancreCarteParcours(fil, sources(fil)), null);
});

test('le type lu dans l’entrée de l’outil (sortie pas encore reçue) suffit', () => {
  const fil = filAscain([devis('prospection_fonciere', 'input')]);
  assert.equal(affichageCarteParcours(fil, sources(fil)), null);
});

test('devis d’une mission de CONCEPTION : la carte reste (le parcours visuel commence là)', () => {
  const fil = filAscain([devis('conception')]);
  assert.equal(affichageCarteParcours(fil, sources(fil)), 'carte');
});

test('type illisible (ancien fil) : comportement d’avant, l’appel compte', () => {
  const fil = filAscain([devis(null)]);
  assert.equal(affichageCarteParcours(fil, sources(fil)), 'carte');
});

test('faisabilité après une conception terminée : bouton seulement, jamais la carte', () => {
  const fil = filAscain([devis('faisabilite')]);
  assert.equal(affichageCarteParcours(fil, sources(fil, [{ id: 'k1', type: 'conception', statut: 'terminee', conversation_id: CONV }])), 'bouton');
});

test('appelTouchantLeParcours : outils Studio toujours ; etat_mission selon le type ; autres outils jamais', () => {
  assert.equal(appelTouchantLeParcours({ name: 'studio_preparer_3d' }), true);
  assert.equal(appelTouchantLeParcours({ name: 'etat_mission', output: { status: 'ok', data: { type: 'faisabilite' } } }), false);
  assert.equal(appelTouchantLeParcours({ name: 'etat_mission', output: { status: 'ok', data: { type: 'conception' } } }), true);
  assert.equal(appelTouchantLeParcours({ name: 'get_etude_parcelle' }), false);
});
