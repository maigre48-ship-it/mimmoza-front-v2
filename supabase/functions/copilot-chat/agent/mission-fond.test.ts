// PARCOURS-INTEGRATION-1 — raccordement de la mission de fond au chat, SÉCURITÉ comprise (D-PA-4) :
//   · interrupteur éteint : dépendances rendues telles quelles, route « éteinte », aucun accès base ;
//   · route : appel sans secret / mauvais secret → 403 sans lire la base ; bon secret → tranche ;
//   · identité : mission d'un autre utilisateur (identité forgée) → aucun exécutant construit ;
//   · outils, un par un : la liste blanche = les outils réellement appelés par les modules ouverts, chacun admis en mission ;
//     tout autre outil est refusé SANS être exécuté ; executeTool reçoit l'identité de mission (5e argument), jamais de JWT.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-fond.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { identiteDeMission } from '../../_shared/mission-file/identite.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import { nouveauPoint } from '../../_shared/mission-file/point.ts';
import { devisDeSelection } from '../../_shared/mission-carte/configurateur.ts';
import { outilChatAutoriseEnMission } from './outils.ts';
import {
  OUTILS_MISSION_CARTE_FOND, appelerEnMission, avecMissionDeFond, construireMissionDeFond, etatReelMissionsDeFond, ligneAvancementPoint,
  outilAutoriseEnMissionDeFond, routeMissionDeFond, type ExecuterEnMission,
} from './mission-fond.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const MA = '00000000-0000-4000-8000-00000000a001';
const CONV = '00000000-0000-4000-8000-00000000c001';
const SECRET = 'secret-de-test-0123456789-abcdefghijklmnop';
const T0 = Date.UTC(2026, 11, 9, 12, 0, 0);
const env = (o: Record<string, string>) => (k: string) => o[k];
const ALLUME = env({ COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_FOND_SECRET: SECRET });

function executerEspion() {
  const appels: Array<{ nom: string; ctx: Record<string, unknown>; uid: string }> = [];
  const ex: ExecuterEnMission = (nom, _i, ctx, uid) => { appels.push({ nom, ctx, uid }); return Promise.resolve({ status: 'ok', data: {} }); };
  return { appels, ex };
}

test('outils, un par un : liste blanche = outils appelés par les modules ouverts ; chacun admis en mission', () => {
  const sources = ['./mission-carte-reels.ts', './mission-carte-saisie.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
  const appeles = new Set([...sources.matchAll(/appeler\('([a-z_]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...appeles].sort(), [...OUTILS_MISSION_CARTE_FOND].sort(), 'un outil appelé par un module manque à la liste blanche (ou l’inverse)');
  for (const nom of OUTILS_MISSION_CARTE_FOND) {
    assert.equal(outilChatAutoriseEnMission(nom), true, `${nom} doit être admis en mission`);
    assert.equal(outilAutoriseEnMissionDeFond(nom), true, nom);
  }
  for (const nom of ['creer_projet', 'modifier_projet', 'action_ouvrir', 'studio_lancer_rendu', 'rediger_action_externe', 'memoriser', 'mission_carte', 'proposer_mission', 'get_bilan_promoteur', 'proposer_suivi_projet']) {
    assert.equal(outilAutoriseEnMissionDeFond(nom), false, nom);
  }
});

test('appel d’outil en mission : refus sans exécution hors liste ; identité de mission en 5e argument, jamais de JWT', async () => {
  const id = identiteDeMission({ id: MA, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: 'mc-a' } as never });
  const e = executerEspion();
  const appeler = appelerEnMission(e.ex, id);
  const refus = await appeler('studio_lancer_rendu', { type: 'film' });
  assert.equal(refus.status, 'error');
  assert.equal(e.appels.length, 0, 'outil refusé : jamais exécuté');
  await appeler('get_dvf_comparables', { parcel_id: '64065000AP0350' });
  assert.equal(e.appels.length, 1);
  assert.equal(e.appels[0].uid, A);
  assert.equal(e.appels[0].ctx.mission_user_id, A);
  assert.equal(e.appels[0].ctx.conversation_id, CONV);
});

test('route interne : éteinte sans lecture ; sans secret / mauvais secret → 403 sans lecture ; bon secret → tranche', async () => {
  const journal = { appels: [] as string[] };
  const db = clientFictif({ agent_missions: [] }, journal) as unknown as ClientMissionCarte;
  const e = executerEspion();
  const eteinte = await routeMissionDeFond(SECRET, { db, lire: env({}), executer: e.ex });
  assert.deepEqual(eteinte, { statut: 200, corps: { ok: true, eteint: true } });
  assert.equal((await routeMissionDeFond(null, { db, lire: ALLUME, executer: e.ex })).statut, 403);
  assert.equal((await routeMissionDeFond('mauvais-secret-mauvais-secret-mauvais', { db, lire: ALLUME, executer: e.ex })).statut, 403);
  assert.equal((await routeMissionDeFond(SECRET, { db, lire: env({ COPILOT_MISSION_ASYNC: 'actif' }), executer: e.ex })).statut, 403, 'secret non configuré : refus');
  assert.deepEqual(journal.appels, [], 'aucune lecture de la base avant le contrôle du secret');
  const ok = await routeMissionDeFond(SECRET, { db, lire: ALLUME, executer: e.ex, horloge: () => T0 });
  assert.equal(ok.statut, 200);
  assert.deepEqual(ok.corps.avancees, []);
});

test('attaque : mission d’un autre utilisateur (identité forgée) → aucun exécutant construit, aucun outil appelé', async () => {
  const t: Tables = { agent_missions: [{ id: MA, user_id: B, type: 'mission_carte', criteres: { cle_mission: 'mc-a' } }] };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const e = executerEspion();
  const d = devisDeSelection(['M01'], { maintenant: T0 });
  const forgee = { id: MA, user_id: A, worker: null, bail_jusqu_a: null, conversation_id: null, projet_id: null, criteres: null, point: nouveauPoint({ cleMission: 'mc-a', adresse: null, devis: d, maintenant: T0 }) };
  await assert.rejects(construireMissionDeFond(forgee, { db, lire: ALLUME, executer: e.ex }), /IDENTITE_MISSION_REFUSEE/);
  assert.equal(e.appels.length, 0);
  // Propriétaire réel : construit.
  const vraie = { ...forgee, user_id: B };
  const c = await construireMissionDeFond(vraie, { db, lire: ALLUME, executer: e.ex });
  assert.ok(c.executeurs.M01);
  assert.equal(c.longs, undefined, 'exécutant moteur absent : interrupteur COPILOT_MISSION_MOTEUR_DOSSIER éteint');
});

test('interrupteur éteint : dépendances du chat inchangées (même objet), ÉTAT RÉEL inchangé sans lecture', async () => {
  const deps = { reel: { userId: A } } as unknown as DependancesMissionCarte;
  assert.equal(avecMissionDeFond(deps, { admin: () => { throw new Error('jamais appelé'); }, lire: env({}) }), deps);
  const journal = { appels: [] as string[] };
  const db = clientFictif({ agent_missions: [] }, journal) as unknown as ClientMissionCarte;
  assert.equal(await etatReelMissionsDeFond(db, A, CONV, env({})), '');
  assert.deepEqual(journal.appels, []);
  const allume = avecMissionDeFond(deps, { admin: () => db, lire: ALLUME });
  assert.notEqual(allume, deps);
  assert.ok(allume.reel?.fond);
});

test('ÉTAT RÉEL : avancement lu dans le point de reprise, propriétaire et conversation filtrés', async () => {
  const d = devisDeSelection(['M01', 'M03'], { maintenant: T0 });
  const p = nouveauPoint({ cleMission: 'mc-a', adresse: null, devis: d, maintenant: T0 });
  p.modules.M01 = { tentatives: 1, resultat: { blocs: [], artefacts: [] } };
  p.statut = 'a_suivre'; p.tranches = 2;
  const t: Tables = { agent_missions: [
    { id: MA, user_id: A, conversation_id: CONV, type: 'mission_carte', statut: 'en_cours', etat: { mission_file: p } },
    { id: '00000000-0000-4000-8000-00000000b001', user_id: B, conversation_id: CONV, type: 'mission_carte', statut: 'en_cours', etat: { mission_file: p } },
  ] };
  const bloc = await etatReelMissionsDeFond(clientFictif(t) as unknown as ClientMissionCarte, A, CONV, ALLUME);
  assert.match(bloc, /M01 fait, M03 à venir/);
  assert.equal(bloc.split('\n').filter((l) => l.startsWith('- mission')).length, 1, 'la mission de B n’apparaît pas');
  assert.match(ligneAvancementPoint(MA, p), /en cours en tâche de fond \(2 tranche/);
});
