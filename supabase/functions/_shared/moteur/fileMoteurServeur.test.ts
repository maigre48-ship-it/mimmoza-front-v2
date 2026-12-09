// PARCOURS-INTEGRATION-1 (D-PA-5) — dépôt SERVEUR dans la file du moteur au nom de l'identité de mission : mêmes contrôles
// que la RPC moteur_job_demander (projet du propriétaire, version du projet, idempotence, plafond), lecture bornée.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/moteur/fileMoteurServeur.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { clientFictif, type Tables } from '../mission-file/__outils__/tablesFictives.ts';
import { identiteDeMission } from '../mission-file/identite.ts';
import { PLAFOND_TRAVAUX_ACTIFS, RefusMoteur, portMoteurServeur, type ClientMoteurServeur } from './fileMoteurServeur.ts';
import { OPERATION_DOSSIER_PROJET, cleIdempotenceMoteur, intituleTravail } from './fileMoteur.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const PA = '00000000-0000-4000-8000-0000000000a1';
const PB = '00000000-0000-4000-8000-0000000000b1';
const VA = '00000000-0000-4000-8000-0000000000a2';
const VB = '00000000-0000-4000-8000-0000000000b2';
const M = '00000000-0000-4000-8000-0000000000a9';
const idA = identiteDeMission({ id: M, user_id: A, conversation_id: null, projet_id: null, point: { cle_mission: 'mc-a' } as never });
const base = (): Tables => ({
  projects: [{ id: PA, user_id: A }, { id: PB, user_id: B }],
  projet_versions: [{ id: VA, projet_id: PA }, { id: VB, projet_id: PB }],
  moteur_jobs: [],
});
const params = { contrat: 'mimmoza.moteur.dossier-projet', version: 1, entree: { programme: { sdp_m2: 1190 } } };

test('dépôt : user_id = propriétaire de la mission ; idempotent par clé ; libellé « dossier projet »', async () => {
  const t = base();
  const port = portMoteurServeur(clientFictif(t) as unknown as ClientMoteurServeur, idA);
  const cle = await cleIdempotenceMoteur(VA, OPERATION_DOSSIER_PROJET, params, {});
  const r1 = await port.demander({ projetId: PA, versionId: VA, operation: OPERATION_DOSSIER_PROJET, params, cle });
  assert.equal(r1.deja, false);
  assert.equal(t.moteur_jobs.length, 1);
  assert.equal(t.moteur_jobs[0].user_id, A);
  const r2 = await port.demander({ projetId: PA, versionId: VA, operation: OPERATION_DOSSIER_PROJET, params, cle });
  assert.equal(r2.deja, true);
  assert.equal(r2.job.id, r1.job.id);
  assert.equal(t.moteur_jobs.length, 1);
  assert.equal(intituleTravail({ operation: OPERATION_DOSSIER_PROJET, params }), 'dossier projet (maquette, plans, IFC, DPGF)');
  assert.equal((await port.lire(r1.job.id))?.id, r1.job.id);
});

test('attaques : projet d’un autre utilisateur, version d’un autre projet, lecture du travail d’un autre → refus', async () => {
  const t = base();
  t.moteur_jobs.push({ id: '00000000-0000-4000-8000-00000000bbbb', user_id: B, cle_idempotence: 'moteur:b', statut: 'en_attente' });
  const port = portMoteurServeur(clientFictif(t) as unknown as ClientMoteurServeur, idA);
  await assert.rejects(port.demander({ projetId: PB, versionId: VB, operation: OPERATION_DOSSIER_PROJET, params, cle: 'moteur:xxxxxxxx' }), RefusMoteur);
  await assert.rejects(port.demander({ projetId: PA, versionId: VB, operation: OPERATION_DOSSIER_PROJET, params, cle: 'moteur:xxxxxxxx' }), RefusMoteur);
  await assert.rejects(port.demander({ projetId: PA, versionId: VA, operation: 'DROP TABLE', params, cle: 'moteur:xxxxxxxx' }), RefusMoteur);
  assert.equal(t.moteur_jobs.length, 1, 'rien n’est inséré');
  assert.equal(await port.lire('00000000-0000-4000-8000-00000000bbbb'), null, 'travail d’un autre utilisateur invisible');
  await assert.rejects(portMoteurServeur(clientFictif(t) as unknown as ClientMoteurServeur, { ...idA, origine: 'requete' as never })
    .demander({ projetId: PA, versionId: VA, operation: OPERATION_DOSSIER_PROJET, params, cle: 'moteur:xxxxxxxx' }), RefusMoteur);
});

test('plafond : 5 travaux actifs du propriétaire → refus avec le message de la RPC', async () => {
  const t = base();
  for (let i = 0; i < PLAFOND_TRAVAUX_ACTIFS; i++) t.moteur_jobs.push({ id: `j${i}`, user_id: A, cle_idempotence: `moteur:${i}xxxxxxx`, statut: i % 2 ? 'en_cours' : 'en_attente' });
  const port = portMoteurServeur(clientFictif(t) as unknown as ClientMoteurServeur, idA);
  await assert.rejects(port.demander({ projetId: PA, versionId: VA, operation: OPERATION_DOSSIER_PROJET, params, cle: 'moteur:nouveau1' }), /Trop de calculs en attente/);
});
