// MISSION-CARTE-2 — le tick des missions longues (agent-missions-tick) ne fait JAMAIS tourner le moteur LLM sur une
// mission à la carte : prise après expiration de son bail (= abandonnée, fonction coupée), elle est close et réglée
// par la base (mission_carte_cloturer), sans réservation ni appel au modèle. Dépôt FICTIF en mémoire.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-carte-tick.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { tickMissions } from './mission.ts';
import type { DepotMission, MissionRow, MoteurDeps } from './types.ts';

const ligne = (id: string, statut: string, type = 'mission_carte'): MissionRow => ({
  id, user_id: '00000000-0000-4000-8000-00000000cccc', projet_id: null, conversation_id: null, origine: 'chat', type, objectif: 'FICTIF',
  criteres: {}, statut, devis: { jetons_max: 1190 }, reservation_id: 'r', jetons_reserves: 1190, jetons_consommes: 0, etapes_faites: 0, etapes_max: 40, etat: {},
} as unknown as MissionRow);

function depot(missions: MissionRow[], avecCloture = true) {
  const appels: string[] = [];
  const interdit = (n: string) => () => { appels.push(n); throw new Error(`appel interdit : ${n}`); };
  const d = {
    prendreMissions: async () => missions,
    reserver: interdit('reserver'), chargerMission: interdit('chargerMission'), sauverEtat: interdit('sauverEtat'), debiter: interdit('debiter'),
    cloturer: interdit('cloturer'), regler: interdit('regler'), journal: interdit('journal'),
    libererBail: async (id: string) => { appels.push(`libererBail:${id}`); },
    ...(avecCloture ? { cloturerMissionCarte: async (id: string) => { appels.push(`cloturerMissionCarte:${id}`); } } : {}),
  } as unknown as DepotMission;
  return { d, appels };
}
const deps = { now: () => 0, streamLLMTurn: () => { throw new Error('aucun appel au modèle'); } } as unknown as MoteurDeps;

test('mission à la carte abandonnée (en_cours, en_attente, close non réglée) : close par la base, jamais le moteur LLM', async () => {
  const { d, appels } = depot([ligne('a', 'en_cours'), ligne('b', 'en_attente'), ligne('c', 'echec')]);
  const b = await tickMissions(deps, d, { worker: 'w' });
  assert.deepEqual(appels.sort(), ['cloturerMissionCarte:a', 'cloturerMissionCarte:b', 'cloturerMissionCarte:c']);
  assert.deepEqual(b.reglees.sort(), ['a', 'b', 'c']);
  assert.deepEqual(b.erreurs, []);
  assert.deepEqual(b.travaillees, []);
});

test('dépôt sans clôture de mission à la carte : la mission est seulement relâchée', async () => {
  const { d, appels } = depot([ligne('a', 'en_cours')], false);
  await tickMissions(deps, d, { worker: 'w' });
  assert.deepEqual(appels, ['libererBail:a']);
});
