// IMAGES-MISSION-1 — dépôt SERVEUR des vues de M14 dans studio_jobs (clé service_role, identité de mission) et validation
// des options CÔTÉ CODE (le déclencheur `_studio_jobs_proteger` laisse passer service_role sans rien contrôler).
// Aucune base, aucun réseau : faux client en mémoire (mission-file/__outils__/tablesFictives.ts).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/rendu/tests/fileStudioServeurImages.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { clientFictif, type Tables } from '../../mission-file/__outils__/tablesFictives.ts';
import type { IdentiteMission } from '../../mission-file/identite.ts';
import { MESSAGE_PLAFOND_STUDIO, RefusStudio, portStudioServeur, type ClientStudioServeur } from '../fileStudioServeur.ts';
import { LEGENDE_IMAGES_MISSION, optionsImagesMission, validerOptionsImagesMission } from '../optionsImagesServeur.ts';
import { validerOptions } from '../../../../../src/lib/studio/travauxLogique.ts';
import { validerOptionsRendu } from '../../../copilot-chat/agent/studio.ts';
import { VUES_CATALOGUE, vuesDisponibles } from '../../../../../src/lib/studio/catalogueVues.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const CONC = '00000000-0000-4000-8000-00000000cc01';
const CONC_B = '00000000-0000-4000-8000-00000000cc02';
const CONV = '00000000-0000-4000-8000-00000000c014';
const ID: IdentiteMission = { missionId: '00000000-0000-4000-8000-00000000a014', userId: A, cleMission: 'mc-images', conversationId: CONV, projetId: null, origine: 'base' };
const REF = `${A}/${CONC}/modele-v3.mstudio.json`;
const OPTS = optionsImagesMission(['face', 'aerienne']);
const LIV = { active: true, mention: LEGENDE_IMAGES_MISSION };

function monde(o: { actifs?: number } = {}) {
  const t: Tables = {
    agent_conceptions: [{ id: CONC, user_id: A }, { id: CONC_B, user_id: B }],
    agent_conception_versions: [{ user_id: A, conception_id: CONC, n: 3, modele_ref: REF }, { user_id: B, conception_id: CONC_B, n: 1, modele_ref: `${B}/${CONC_B}/modele-v1.mstudio.json` }],
    studio_jobs: Array.from({ length: o.actifs ?? 0 }, (_, i) => ({ id: `00000000-0000-4000-8000-00000000f00${i}`, user_id: A, type: 'film', statut: 'en_cours', fiche: {}, options: {} })),
  };
  return { t, port: portStudioServeur(clientFictif(t) as unknown as ClientStudioServeur, ID) };
}
const demande = (o: Record<string, unknown> = {}) => ({ conception: { conception_id: CONC, n: 3, modele_ref: REF }, options: OPTS, cle: 'mission:mc-images:M14', ...o });

test('options : toute option ACCEPTÉE pour une mission l’est aussi par le site (validerOptions) et le chat (validerOptionsRendu), à l’identique', () => {
  const dispo = vuesDisponibles();
  const cas: unknown[] = [
    ...dispo.map((v) => optionsImagesMission([v])), optionsImagesMission(dispo.slice(0, 6)), optionsImagesMission(['face', 'trois_quarts_gauche']),
  ];
  for (const c of cas) {
    const m = validerOptionsImagesMission(c);
    assert.ok(m.ok, JSON.stringify(c));
    const site = validerOptions('image', c);
    const chat = validerOptionsRendu('image', c);
    assert.ok(site.ok, `site : ${JSON.stringify(c)}`);
    assert.ok(chat.ok, `chat : ${JSON.stringify(c)}`);
    if (m.ok && site.ok) assert.deepEqual({ vues: m.valeur.vues, qualite: m.valeur.qualite }, { vues: (site.valeur as { vues: string[] }).vues, qualite: (site.valeur as { qualite: string }).qualite });
  }
});

test('options : PLUS STRICTES pour une mission — jamais d’aperçu, vues obligatoires (1 à 6, catalogue, sans doublon), ni photo ni pack, livraison légendée obligatoire', () => {
  const refus: [unknown, RegExp][] = [
    [{ ...OPTS, qualite: 'apercu' }, /définition finale/],
    [{ vues: OPTS.vues, livraison: LIV }, /définition finale/],
    [{ ...OPTS, vues: [] }, /de 1 à 6 vues/],
    [{ ...OPTS, vues: VUES_CATALOGUE.slice(0, 7) }, /de 1 à 6 vues/],
    [{ ...OPTS, vues: ['face', 'face'] }, /deux fois/],
    [{ ...OPTS, vues: ['hall'] }, /pas encore produite/],
    [{ ...OPTS, vues: ['piscine'] }, /pas encore produite/],
    [{ ...OPTS, fond: 'photo_rue' }, /option « fond »/],
    [{ ...OPTS, pack: 'pack_plaquette' }, /option « pack »/],
    [{ ...OPTS, ambiance: 'jour' }, /option « ambiance »/],
    [{ ...OPTS, livraison: { active: true } }, /livraison/],
    [{ ...OPTS, livraison: { active: true, mention: 'Autre' } }, /livraison/],
    [{ ...OPTS, livraison: { active: true, mention: LEGENDE_IMAGES_MISSION, sans_mention: true } }, /livraison/],
    [{ vues: OPTS.vues, qualite: 'finale' }, /livraison/],
    [null, /illisibles/],
  ];
  for (const [o, re] of refus) {
    const r = validerOptionsImagesMission(o);
    assert.ok(!r.ok && re.test(r.erreur), `${JSON.stringify(o)} → ${JSON.stringify(r)}`);
  }
  assert.equal(validerOptions('image', { ...OPTS, qualite: 'apercu' }).ok, true, 'le site accepte l’aperçu, pas la mission');
  assert.deepEqual(optionsImagesMission(['aerienne', 'face']).vues, ['face', 'aerienne'], 'ordre du catalogue');
});

test('dépôt : ligne insérée au nom du propriétaire (type image, suivi à zéro, fiche.conception, clé de mission) ; idempotent', async () => {
  const { t, port } = monde();
  const r = await port.deposerImages!(demande());
  assert.equal(r.deja, false);
  assert.equal(t.studio_jobs.length, 1);
  const j = t.studio_jobs[0] as unknown as { user_id: string; type: string; statut: string; progression: number; conversation_id: string; fiche: { conception: unknown; cle_mission: string; origine: string }; options: unknown };
  assert.equal(j.user_id, A);
  assert.equal(j.type, 'image');
  assert.equal(j.statut, 'en_attente');
  assert.equal(j.progression, 0);
  assert.equal(j.conversation_id, CONV);
  assert.deepEqual(j.fiche.conception, { conception_id: CONC, n: 3, modele_ref: REF });
  assert.equal(j.fiche.cle_mission, 'mission:mc-images:M14');
  assert.equal(j.fiche.origine, 'mission');
  assert.deepEqual(j.options, OPTS);
  const r2 = await port.deposerImages!(demande());
  assert.equal(r2.deja, true);
  assert.equal(r2.job.id, r.job.id);
  assert.equal(t.studio_jobs.length, 1, 'aucun second dépôt');
  // Un FILM de même clé n'est pas confondu avec l'image (idempotence par type).
  assert.equal((await port.lire(r.job.id))?.id, r.job.id);
});

test('dépôt : refus AVANT insertion — options, maquette d’autrui, version modifiée, chemin hors dossier, identité, plafond 2', async () => {
  const cas: [Record<string, unknown>, RegExp][] = [
    [{ options: { ...OPTS, qualite: 'apercu' } }, /Options des images refusées/],
    [{ options: { ...OPTS, vues: ['hall'] } }, /Options des images refusées/],
    [{ conception: { conception_id: CONC_B, n: 1, modele_ref: `${B}/${CONC_B}/modele-v1.mstudio.json` } }, /Maquette à rendre introuvable/],
    [{ conception: { conception_id: CONC, n: 3, modele_ref: `${A}/${CONC}/modele-v9.mstudio.json` } }, /Maquette à rendre introuvable/],
    [{ conception: { conception_id: CONC, n: 3, modele_ref: `${A}/../${CONC}/x.json` } }, /Maquette à rendre introuvable/],
    [{ cle: 'x' }, /Clé d’idempotence invalide/],
  ];
  for (const [o, re] of cas) {
    const { t, port } = monde();
    await assert.rejects(port.deposerImages!(demande(o)), (e: unknown) => e instanceof RefusStudio && re.test(e.message), JSON.stringify(o));
    assert.equal(t.studio_jobs.length, 0);
  }
  const p = monde({ actifs: 2 });
  await assert.rejects(p.port.deposerImages!(demande()), (e: unknown) => e instanceof RefusStudio && e.message === MESSAGE_PLAFOND_STUDIO);
  const autre = portStudioServeur(clientFictif({ studio_jobs: [] }) as unknown as ClientStudioServeur, { ...ID, origine: 'chat' as never });
  await assert.rejects(autre.deposerImages!(demande()), /Identité de mission invalide/);
});
