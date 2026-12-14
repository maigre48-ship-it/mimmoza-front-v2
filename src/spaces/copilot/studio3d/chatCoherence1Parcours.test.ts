// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/chatCoherence1Parcours.test.ts
// CHAT-COHERENCE-1 (14/12/2026) — la carte « Votre parcours » ne suit plus les réponses hors sujet.
// Essai d'Albé : « Quel est le marché immobilier à Ascain ? » faisait apparaître la carte (8 étapes images) sous la réponse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { affichageCarteParcours, assemblerSourcesEcran, type EntreeEcran } from './parcoursEcran.ts';

const CONV = 'c0c0c0c0-0000-4000-8000-000000000001';
type M = EntreeEcran['messages'][number];
const msg = (id: string, role: 'user' | 'assistant', text: string, toolCalls: M['toolCalls'] = []): M => ({ id, role, text, toolCalls, status: 'complete' });
const conceptionTerminee = [{ id: 'm1', type: 'conception', statut: 'terminee', conversation_id: CONV }];
const sources = (messages: M[], missions = conceptionTerminee) => assemblerSourcesEcran({
  messages, conversationId: CONV, typeChoisi: null, missions, travaux: [], parcelle: null, brief: null, film: null, visite: null,
});

const faisabilite = [
  msg('u1', 'user', 'Je veux étudier la faisabilité d’un projet de logements sur la parcelle AP0350 à Ascain (64310)'),
  msg('a1', 'assistant', 'Voici l’étude de la parcelle.', [{ name: 'get_etude_parcelle', status: 'success', output: { status: 'ok' } }]),
];

test('conversation sans parcours : aucune carte, aucun bouton', () => {
  assert.equal(affichageCarteParcours(faisabilite, sources(faisabilite, [])), null);
  const marche = [...faisabilite, msg('u2', 'user', 'Quel est le marché immobilier à Ascain ?'), msg('a2', 'assistant', 'Prix médian…')];
  assert.equal(affichageCarteParcours(marche, sources(marche, [])), null);
});

test('question hors sujet après une conception terminée : bouton seulement (la carte s’ouvre à la demande)', () => {
  const marche = [...faisabilite, msg('u2', 'user', 'Quel est le marché immobilier à Ascain ?'), msg('a2', 'assistant', 'Prix médian…')];
  assert.equal(affichageCarteParcours(marche, sources(marche)), 'bouton');
});

test('question hors sujet après une réponse du parcours : bouton, plus de carte', () => {
  const fil = [
    msg('u1', 'user', 'Prépare les images de commercialisation'),
    msg('a1', 'assistant', 'La 3D est préparée.', [{ name: 'studio_preparer_3d', status: 'success', output: { status: 'ok' } }]),
    msg('u2', 'user', 'Quel est le prix moyen au m² à Ascain ?'), msg('a2', 'assistant', 'Environ 5 000 €/m².'),
  ];
  assert.equal(affichageCarteParcours(fil, sources(fil, [])), 'bouton');
});

test('réponse qui touche au parcours visuel : carte (images, film, visite, 3D, outil Studio / mission)', () => {
  for (const q of ['Je veux faire les images', 'Et un film de 30 secondes ?', 'Une visite virtuelle 360 ?', 'Prépare la 3D du projet', 'Ouvre la maquette']) {
    const fil = [...faisabilite, msg('u2', 'user', q), msg('a2', 'assistant', 'D’accord.')];
    assert.equal(affichageCarteParcours(fil, sources(fil, [])), 'carte', q);
  }
  const outil = [...faisabilite, msg('u2', 'user', 'Lance une conception'), msg('a2', 'assistant', 'Devis.', [{ name: 'proposer_mission', status: 'success', output: { status: 'ok' } }])];
  assert.equal(affichageCarteParcours(outil, sources(outil, [])), 'carte');
});

test('jamais sous un message utilisateur (réponse en attente)', () => {
  const fil = [...faisabilite, msg('u2', 'user', 'Je veux faire les images')];
  assert.equal(affichageCarteParcours(fil, sources(fil)), null);
});
