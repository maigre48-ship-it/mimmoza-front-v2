// FILM-MISSION-1 (L2) — dépôt SERVEUR d'un film dans studio_jobs (clé service_role, identité de mission) et validation des
// options CÔTÉ CODE (le déclencheur `_studio_jobs_proteger` laisse passer service_role sans rien contrôler).
// Aucune base, aucun réseau : faux client en mémoire (mission-file/__outils__/tablesFictives.ts).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/fileStudioServeur.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { clientFictif, type Tables } from '../../mission-file/__outils__/tablesFictives.ts';
import { scenarioEssai } from '../../mission-file/__outils__/filmFictif.ts';
import type { IdentiteMission } from '../../mission-file/identite.ts';
import { MESSAGE_PLAFOND_STUDIO, RefusStudio, portStudioServeur, type ClientStudioServeur } from '../fileStudioServeur.ts';
import { CLES_FILM_MISSION, validerOptionsFilmMission } from '../optionsFilmServeur.ts';
import { validerOptionsRendu } from '../../../copilot-chat/agent/studio.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const CONC = '00000000-0000-4000-8000-00000000cc01';
const CONC_B = '00000000-0000-4000-8000-00000000cc02';
const CONV = '00000000-0000-4000-8000-00000000c015';
const ID: IdentiteMission = { missionId: '00000000-0000-4000-8000-00000000a015', userId: A, cleMission: 'mc-film', conversationId: CONV, projetId: null, origine: 'base' };
const REF = `${A}/${CONC}/modele-v3.mstudio.json`;
const SC = scenarioEssai();
const OPTS = { duree_s: 60, ambiance: 'jour', format: '16:9', interieurs: true, musique: true, scenario: SC };

function monde() {
  const t: Tables = {
    agent_conceptions: [{ id: CONC, user_id: A }, { id: CONC_B, user_id: B }],
    agent_conception_versions: [{ user_id: A, conception_id: CONC, n: 3, modele_ref: REF }, { user_id: B, conception_id: CONC_B, n: 1, modele_ref: `${B}/${CONC_B}/modele-v1.mstudio.json` }],
    studio_jobs: [],
  };
  return { t, port: portStudioServeur(clientFictif(t) as unknown as ClientStudioServeur, ID) };
}
const demande = (o: Record<string, unknown> = {}) => ({ conception: { conception_id: CONC, n: 3, modele_ref: REF }, options: OPTS, cle: 'mission:mc-film:M15', ...o });

test('options : mêmes règles que la base et que le chat pour les clés communes (concordance avec validerOptionsRendu)', () => {
  const cas: Record<string, unknown>[] = [
    {}, { duree_s: 30 }, { duree_s: 90 }, { duree_s: 45 }, { duree_s: '60' }, { ambiance: 'fin_de_journee' }, { ambiance: 'crepuscule' },
    { format: '9:16' }, { format: '1:1' }, { interieurs: false }, { interieurs: 'oui' }, { musique: false }, { musique: 1 },
    { soleil: 'auto' }, { soleil: '2026-06-21T17:30' }, { soleil: '2026-02-30T10:00' }, { soleil: '2026-06-21T25:00' }, { soleil: 'midi' },
    { ambiance: 'nuit', soleil: 'auto' }, { qualite: 'finale' }, { inconnue: 1 },
  ];
  for (const c of cas) {
    const chat = validerOptionsRendu('film', c);
    const mission = validerOptionsFilmMission({ ...c, scenario: SC });
    assert.equal(mission.ok, chat.ok, `concordance ${JSON.stringify(c)}`);
    if (chat.ok && mission.ok) {
      const { scenario: _s, ...sans } = mission.valeur;
      assert.deepEqual(sans, chat.valeur, JSON.stringify(c));
    }
  }
});

test('options : plus strictes pour une mission — jamais d’aperçu, scénario obligatoire et inchangé, clés de chaîne refusées', () => {
  assert.equal(validerOptionsFilmMission({ ...OPTS, qualite: 'apercu' }).ok, false, 'aperçu refusé (le chat l’accepte)');
  assert.equal(validerOptionsRendu('film', { qualite: 'apercu' }).ok, true);
  const sans = validerOptionsFilmMission({ duree_s: 60 });
  assert.ok(!sans.ok && /scénario du film absent/.test(sans.erreur));
  for (const k of ['sequence_film', 'version_plans', 'version_maquette', 'conception']) {
    const r = validerOptionsFilmMission({ ...OPTS, [k]: 'x' });
    assert.ok(!r.ok && r.erreur.includes(k), k);
  }
  const corrige = validerOptionsFilmMission({ ...OPTS, scenario: { ...SC, duree_s: 50 } });
  assert.ok(!corrige.ok && /différent de celui du devis/.test(corrige.erreur));
  const deuxPlans = validerOptionsFilmMission({ ...OPTS, scenario: { ...SC, plans: SC.plans.slice(0, 2) } });
  assert.ok(!deuxPlans.ok && /scénario refusé/.test(deuxPlans.erreur));
  assert.ok(!validerOptionsFilmMission(null).ok);
  assert.deepEqual([...CLES_FILM_MISSION].sort(), ['ambiance', 'duree_s', 'format', 'interieurs', 'musique', 'qualite', 'scenario', 'soleil']);
  const ok = validerOptionsFilmMission({ ...OPTS, qualite: 'finale' });
  assert.ok(ok.ok && !('qualite' in ok.valeur), '« finale » n’est jamais recopiée');
});

test('dépôt : ligne insérée au nom du propriétaire, champs de suivi posés, fiche « conception » lue par le worker, scénario dans options ET fiche', async () => {
  const w = monde();
  const r = await w.port.deposerFilm(demande());
  assert.equal(r.deja, false);
  assert.equal(w.t.studio_jobs.length, 1);
  const l = w.t.studio_jobs[0] as Record<string, any>;
  assert.equal(l.user_id, A);
  assert.equal(l.type, 'film');
  assert.equal(l.statut, 'en_attente');
  assert.equal(l.progression, 0);
  assert.equal(l.conversation_id, CONV);
  assert.deepEqual(l.fiche.conception, { conception_id: CONC, n: 3, modele_ref: REF });
  assert.equal(l.fiche.cle_mission, 'mission:mc-film:M15');
  assert.equal(l.fiche.origine, 'mission');
  assert.deepEqual(l.fiche.scenario_film, SC);
  assert.deepEqual(l.options.scenario, SC);
  assert.equal(l.options.qualite, undefined, 'jamais d’aperçu commandé');
  for (const k of ['resultat', 'erreur', 'worker_id', 'demarre_le', 'termine_le']) assert.equal(l[k], undefined, `${k} non posé`);
  // Lecture : propriétaire seulement.
  assert.equal((await w.port.lire(r.job.id))?.id, r.job.id);
  const autre = portStudioServeur(clientFictif(w.t) as unknown as ClientStudioServeur, { ...ID, userId: B });
  assert.equal(await autre.lire(r.job.id), null);
  assert.equal(await w.port.lire('pas-un-uuid'), null);
});

test('dépôt : idempotent par clé (même travail rendu, aucun second dépôt) ; nouvelle clé après un échec', async () => {
  const w = monde();
  const r1 = await w.port.deposerFilm(demande());
  const r2 = await w.port.deposerFilm(demande());
  assert.equal(r2.deja, true);
  assert.equal(r2.job.id, r1.job.id);
  assert.equal(w.t.studio_jobs.length, 1);
  (w.t.studio_jobs[0] as Record<string, unknown>).statut = 'echec';
  const r3 = await w.port.deposerFilm(demande());
  assert.equal(r3.deja, false, 'un travail échoué ne bloque pas un nouveau dépôt');
  assert.equal(w.t.studio_jobs.length, 2);
});

test('dépôt refusé AVANT insertion : options invalides, maquette d’autrui ou inconnue, version modifiée, identité invalide, plafond de 2', async () => {
  const w = monde();
  const refus = async (d: ReturnType<typeof demande>, re: RegExp, port = w.port) => {
    await assert.rejects(port.deposerFilm(d), (e: unknown) => e instanceof RefusStudio && re.test(e.message));
  };
  await refus(demande({ options: { ...OPTS, qualite: 'apercu' } }), /Options du film refusées/);
  await refus(demande({ options: { ...OPTS, duree_s: 45 } }), /Options du film refusées/);
  await refus(demande({ conception: { conception_id: CONC_B, n: 1, modele_ref: `${B}/${CONC_B}/modele-v1.mstudio.json` } }), /Maquette à filmer introuvable/);
  await refus(demande({ conception: { conception_id: CONC, n: 3, modele_ref: `${A}/${CONC}/autre.mstudio.json` } }), /Maquette à filmer introuvable/);
  await refus(demande({ conception: { conception_id: CONC, n: 2, modele_ref: REF } }), /Maquette à filmer introuvable/);
  await refus(demande({ conception: { conception_id: CONC, n: 3, modele_ref: `${A}/../x.json` } }), /Maquette à filmer introuvable/);
  await refus(demande({ cle: 'court' }), /Clé d’idempotence/);
  await refus(demande(), /Identité de mission invalide/, portStudioServeur(clientFictif(w.t) as unknown as ClientStudioServeur, { ...ID, origine: 'jwt' as 'base' }));
  assert.equal(w.t.studio_jobs.length, 0, 'rien inséré');
  w.t.studio_jobs.push({ id: 'x1', user_id: A, type: 'visite360', statut: 'en_cours', fiche: {} }, { id: 'x2', user_id: A, type: 'image', statut: 'en_attente', fiche: {} });
  await refus(demande(), new RegExp(MESSAGE_PLAFOND_STUDIO.slice(0, 30)));
  assert.equal(w.t.studio_jobs.length, 2);
});

test('dernière version d’une conception : propriétaire seulement ; retrait d’un travail actif seulement', async () => {
  const w = monde();
  assert.deepEqual(await w.port.derniereVersion(CONC), { conception_id: CONC, n: 3, modele_ref: REF });
  assert.equal(await w.port.derniereVersion(CONC_B), null, 'conception d’autrui');
  assert.equal(await w.port.derniereVersion('00000000-0000-4000-8000-00000000cc09'), null);
  const r = await w.port.deposerFilm(demande());
  assert.equal(await w.port.annuler(r.job.id, 'non livré en 7 jours'), true);
  const l = w.t.studio_jobs[0] as Record<string, unknown>;
  assert.equal(l.statut, 'annule');
  assert.match(String(l.etape), /Annulé par la mission : non livré en 7 jours/);
  assert.equal(await w.port.annuler(r.job.id, 'encore'), false, 'déjà annulé : rien');
});

test('course concurrente (index unique proposé, 23505) : le travail inséré par l’autre tranche est relu, pas de doublon', async () => {
  const w = monde();
  const tf = clientFictif(w.t);
  const db = {
    from(table: string) {
      const q = tf.from(table) as Record<string, unknown>;
      if (table !== 'studio_jobs') return q;
      return {
        ...q,
        insert: (v: Record<string, unknown>) => {
          w.t.studio_jobs.push({ ...v, id: '00000000-0000-4000-8000-00000000d0d0' }); // l'autre tranche a gagné
          return { select: () => ({ single: () => Promise.resolve({ data: null, error: { code: '23505', message: 'duplicate key studio_jobs_cle_mission_uidx' } }) }) };
        },
      };
    },
  };
  const r = await portStudioServeur(db as unknown as ClientStudioServeur, ID).deposerFilm(demande());
  assert.equal(r.deja, true);
  assert.equal(r.job.id, '00000000-0000-4000-8000-00000000d0d0');
  assert.equal(w.t.studio_jobs.length, 1);
});
