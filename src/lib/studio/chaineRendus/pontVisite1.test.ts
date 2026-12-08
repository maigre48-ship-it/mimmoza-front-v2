// npm test   (ou : node --import ./scripts/crochets-tests.mjs --test src/lib/studio/chaineRendus/pontVisite1.test.ts)
// PONT-VISITE-1 (04/12/2026) — le plan de visite VALIDÉ dans le Studio arrive au site par le pont des commandes :
// commande « montrer-plan-visite » au catalogue du chat, fichier `plan-visite-valide.json` joint au compte rendu, relu sans
// confiance, gardé par conversation, rangé dans la conversation, puis joint à la visite 360° (interrupteur allumé).
// Plan d'essai : document SYNTHÉTIQUE (forme du format v1), aucune donnée d'un vrai projet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CATALOGUE_COMMANDES_CHAT, NOM_FICHIER_PLAN_VISITE, entreeCatalogue, lireCompteRendu, validerCommandeChat,
} from '../../../spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
import {
  COMMANDE_PLAN_VISITE, TYPE_TRACE_PLAN_VISITE, lignePlanVisite, noterPlanVisite, oublierPlansVisite, planVisiteDesTraces, planVisiteDuFichier,
  planVisiteMemorise, planVisiteRetenu, tracePlanVisite,
} from './memoirePlanVisite.ts';
import { CHAINE_RENDUS_OPTIONS_ACTIVES, type TraceLue } from './optionsChaine.ts';
import { optionsDuTravailChaine } from './travailChaine.ts';
import { recevoirCompteRendu } from '../../../spaces/copilot/studio3d/pontCommandesSite.ts';

const A = 'pd1-0123456789ab';
const B = 'pd1-ba9876543210';
const copie = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const point = (id: string, piece: string, fonction: string, x: number) => ({
  id, titre: `Point ${id}`, piece, fonction, niveau: 1, cap_initial: 90, position: [x, 2.5], solM: 3.1,
});
/** Plan validé SYNTHÉTIQUE (format v1 du Studio). */
const PLAN = {
  format: 'mimmozia.plan-visite-valide', version: 1, versionProjet: A, empreinte: 'essai-empreinte', logement: 'lgt-essai',
  depart: 'chambre-1', retires: ['cuisine-1'], ajouts: [], meubles: 'amenagement', meublesNombre: 12, repere: 'site-plan',
  points: [point('sejour-1', 'piece:sejour', 'sejour', 1), point('chambre-1', 'piece:chambre', 'chambre', 4)],
};
const octets = (texte: string): ArrayBuffer => { const u = new TextEncoder().encode(texte); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer; };
const fichierPlan = (contenu: unknown, nom = NOM_FICHIER_PLAN_VISITE) => {
  const o = octets(typeof contenu === 'string' ? contenu : JSON.stringify(contenu));
  return { nom, mime: 'application/json', format: 'json' as const, octets: o, taille: o.byteLength };
};
const charge = (requeteId: string, fichiers: unknown[], statut: 'fait' | 'echec' = 'fait', commandeId = COMMANDE_PLAN_VISITE, conv = 'conv-pv') => ({
  requeteId, projetId: `mzchat-${conv}`, statut, message: 'Plan de la visite : 2 points de vue.', commandeId, libelle: 'Montrer le plan de la visite',
  origine: { conversationId: conv, messageId: 'msg-1', appelId: null }, fichiers, surfaces: null, termineLe: Date.parse('2026-12-04T10:00:00Z'),
});

test('1. pont : « montrer-plan-visite » au catalogue du chat (lecture seule), avant les commandes BIM ; fichier du plan nommé', () => {
  const e = entreeCatalogue('montrer-plan-visite');
  assert.ok(e);
  assert.equal(e?.confirmation, false);
  assert.deepEqual(e?.params, {});
  assert.equal(e?.contrat, 'VISITE-3');
  const ids = CATALOGUE_COMMANDES_CHAT.map((x) => x.id);
  assert.ok(ids.indexOf('montrer-plan-visite') < ids.indexOf('bim-telecharger'));
  assert.equal(ids.indexOf('montrer-plan-visite'), ids.indexOf('lancer-visite') + 1);
  assert.deepEqual(validerCommandeChat('montrer-plan-visite', {}), { ok: true, id: 'montrer-plan-visite', params: {} });
  assert.equal(NOM_FICHIER_PLAN_VISITE, 'plan-visite-valide.json');
  const cat = JSON.parse(readFileSync(new URL('../../../spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json', import.meta.url), 'utf8')) as { commandes: { id: string; chat: boolean; effets: { nature: string } }[] };
  const j = cat.commandes.find((c) => c.id === 'montrer-plan-visite');
  assert.equal(j?.chat, true);
  assert.equal(j?.effets.nature, 'lecture');
  // Le fichier passe la lecture du canal (nom, format, octets).
  const lu = lireCompteRendu(charge('cmd-essai-0', [fichierPlan(PLAN)]));
  assert.ok(lu, 'compte rendu lu par le canal');
  assert.equal(lu?.fichiers[0]?.nom, NOM_FICHIER_PLAN_VISITE);
  assert.equal(lu?.fichiers[0]?.format, 'json');
});

test('2. fichier du plan relu sans confiance : autre fichier ignoré, vide / illisible / autre format refusés', () => {
  assert.equal(planVisiteDuFichier({ nom: 'plans.pdf', octets: octets('x') }), null);
  assert.deepEqual(planVisiteDuFichier({ nom: NOM_FICHIER_PLAN_VISITE, octets: null }), { ok: false, raison: 'Plan de visite transmis refusé : fichier vide.' });
  assert.deepEqual(planVisiteDuFichier({ nom: NOM_FICHIER_PLAN_VISITE, octets: octets('{pas du json') }), { ok: false, raison: 'Plan de visite transmis refusé : document illisible.' });
  assert.deepEqual(planVisiteDuFichier(fichierPlan({ ...copie(PLAN), repere: 'dessin' })), { ok: false, raison: 'Plan de visite transmis refusé : repère inconnu.' });
  assert.equal(planVisiteDuFichier({ nom: NOM_FICHIER_PLAN_VISITE, octets: new ArrayBuffer(200_000) })?.ok, false);
  const ok = planVisiteDuFichier(fichierPlan({ ...copie(PLAN), inconnu: 'x' }));
  assert.ok(ok?.ok);
  if (ok?.ok) { assert.equal('inconnu' in ok.plan, false); assert.equal(ok.plan.points.length, 2); }
});

test('3. compte rendu reçu : plan gardé pour SA conversation, non déposé comme document, rangé dans la conversation ; le dernier décide', async () => {
  oublierPlansVisite();
  const ranges: { trace: { params: Record<string, unknown>; message: string; createdAt: string }; conv: string }[] = [];
  const deposes: string[] = [];
  const deps = {
    ranger: (trace: never, conv: string) => { ranges.push({ trace, conv }); },
    deposer: async (f: { nom: string }) => { deposes.push(f.nom); return { nom: f.nom, format: 'pdf', url: null, chemin: 'x', note: null }; },
    messages: () => [], conversationCourante: () => 'conv-pv', stockage: null,
  };
  const vus = new Set<string>();
  const pdf = { nom: 'plan.pdf', mime: 'application/pdf', format: 'pdf' as const, octets: octets('%PDF'), taille: 4 };
  const s1 = await recevoirCompteRendu(charge('r1', [fichierPlan(PLAN), pdf]) as never, deps as never, vus);
  assert.deepEqual(deposes, ['plan.pdf'], 'le JSON du plan est un transport, pas un document');
  assert.equal(planVisiteMemorise('conv-pv')?.points.length, 2);
  assert.equal(planVisiteMemorise('conv-autre'), undefined);
  assert.deepEqual(s1?.fichiers.map((f) => f.nom), ['plan.pdf']);
  const tracePlan = ranges.find((r) => r.trace.params['type'] === TYPE_TRACE_PLAN_VISITE);
  assert.ok(tracePlan, 'trace « plan-visite » rangée');
  assert.equal(tracePlan?.conv, 'conv-pv');
  assert.equal(tracePlan?.trace.params['requeteId'], 'r1');
  // Relu au rechargement : mêmes traces → même plan.
  const traces: TraceLue[] = ranges.map((r) => ({ message: r.trace.message, params: r.trace.params, createdAt: r.trace.createdAt }));
  assert.deepEqual(planVisiteDesTraces(traces), planVisiteMemorise('conv-pv'));
  // Échec, autre commande : rien ne change.
  await recevoirCompteRendu(charge('r2', [fichierPlan({ ...copie(PLAN), depart: null })], 'echec') as never, deps as never, vus);
  await recevoirCompteRendu(charge('r3', [fichierPlan({ ...copie(PLAN), depart: null })], 'fait', 'ouvrir-panneau') as never, deps as never, vus);
  assert.equal(planVisiteMemorise('conv-pv')?.depart, 'chambre-1');
  // Plan illisible : dit sur la carte, plan oublié (jamais un ancien plan envoyé en silence).
  const s4 = await recevoirCompteRendu(charge('r4', [fichierPlan({ ...copie(PLAN), version: 2 })]) as never, deps as never, vus);
  assert.match(s4?.message ?? '', /Plan de visite transmis refusé : format « mimmozia\.plan-visite-valide » v2 inconnu\. La visite calculera ses points de vue elle-même\.$/);
  assert.equal(planVisiteMemorise('conv-pv'), null);
  // Nouveau plan, puis compte rendu SANS plan (aucun plan validé dans le Studio) : oublié.
  await recevoirCompteRendu(charge('r5', [fichierPlan(PLAN)]) as never, deps as never, vus);
  assert.ok(planVisiteMemorise('conv-pv'));
  await recevoirCompteRendu(charge('r6', []) as never, deps as never, vus);
  assert.equal(planVisiteMemorise('conv-pv'), null);
  // Une même requête n'est traitée qu'une fois.
  assert.equal(await recevoirCompteRendu(charge('r5', [fichierPlan(PLAN)]) as never, deps as never, vus), null);
  assert.equal(planVisiteMemorise('conv-pv'), null);
  oublierPlansVisite();
});

test('4. traces de la conversation : dernier compte rendu réussi décide, plan relu sans confiance', () => {
  const cr = (requeteId: string, createdAt: string, statut = 'fait'): TraceLue => ({ message: '', createdAt, params: { origine: 'studio', type: 'compte-rendu', commande: COMMANDE_PLAN_VISITE, statut, requeteId } });
  const tp = (requeteId: string, plan: unknown): TraceLue => ({ ...tracePlanVisite(plan as never, 'm', requeteId, '2026-12-04T10:00:00Z') });
  assert.equal(planVisiteDesTraces([]), undefined);
  const t1 = [cr('a', '2026-12-04T09:00:00Z'), tp('a', PLAN)];
  assert.equal(planVisiteDesTraces(t1)?.depart, 'chambre-1');
  assert.equal(planVisiteDesTraces([...t1, cr('b', '2026-12-04T11:00:00Z')]), null, 'plus récent sans plan : aucun');
  assert.equal(planVisiteDesTraces([...t1, cr('b', '2026-12-04T11:00:00Z', 'echec')])?.depart, 'chambre-1', 'échec : ne décide pas');
  assert.equal(planVisiteDesTraces([cr('c', '2026-12-04T09:00:00Z'), tp('c', { ...copie(PLAN), points: [] })]), null, 'trace altérée : refusée');
  assert.equal(planVisiteRetenu(undefined, undefined), null);
  assert.equal(planVisiteRetenu(undefined, PLAN as never), PLAN);
  assert.equal(planVisiteRetenu(null, PLAN as never), null, 'la session a reçu plus récent : aucun plan');
});

test('5. création de la visite 360° : interrupteur allumé EXPLICITEMENT, plan gardé joint ; autre version refusée ; jamais au film ; éteint : rien', () => {
  // BRANCHEMENTS-CHAT-2 (décision d'Albé du 08/12) : la constante reste ÉTEINTE (allumage d'essai local de FILM-VISITE-2 seulement).
  assert.equal(CHAINE_RENDUS_OPTIONS_ACTIVES, false);
  oublierPlansVisite();
  const lu = planVisiteDuFichier(fichierPlan(PLAN));
  noterPlanVisite('conv-v', lu?.ok ? lu.plan : null);
  const options = { ambiance: 'jour', qualite: 'finale' };
  const v = optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: A }, true);
  assert.ok(v.ok);
  if (v.ok) {
    assert.deepEqual(Object.keys(v.options).sort(), ['ambiance', 'plan_visite', 'qualite', 'version_plans']);
    assert.deepEqual(v.repli, options, 'repli sans les clés si la base refusait encore (22023)');
  }
  const perime = optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: B }, true);
  assert.equal(perime.ok, false);
  if (!perime.ok) assert.match(perime.message, /refaites le plan de visite sur le projet actuel/);
  const film = optionsDuTravailChaine('film', 'conv-v', options, { versionPlans: A }, true);
  assert.ok(film.ok && !('plan_visite' in film.options));
  const sans = optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: null, versionPlans: A }, true);
  assert.ok(sans.ok && !('plan_visite' in sans.options));
  const eteint = optionsDuTravailChaine('visite360', 'conv-v', options, { planVisite: planVisiteMemorise('conv-v'), versionPlans: A }, false);
  assert.ok(eteint.ok && eteint.options === options && eteint.repli === null, 'éteint : options d’avant, même objet');
  oublierPlansVisite();
});

test('6. écran : la feuille Visite 360° dit quel plan partira, et le passe à la création ; textes sans « conforme » ni nom d’outil', () => {
  const p = readFileSync(new URL('../../../spaces/copilot/studio3d/FilmVisitePanel.tsx', import.meta.url), 'utf8');
  assert.match(p, /type === 'visite360' \? \{ planVisite: planVisiteRetenu\(planVisiteMemorise\(conversationId\), planVisite\) \} : \{\}/);
  assert.match(p, /\{feuille === 'visite360' && <p className="mzia-rendu__estimation" role="note">\{lignePlanVisite\(planVisite\)\}<\/p>\}/);
  const avec = lignePlanVisite(PLAN as never);
  assert.equal(avec, 'Plan de visite validé dans le Studio : 2 points de vue, départ : Point chambre-1 ; la visite l’utilisera.');
  const sans = lignePlanVisite(null);
  assert.equal(sans, 'Aucun plan de visite validé reçu du Studio : la visite calculera ses points de vue elle-même.');
  const trace = tracePlanVisite(PLAN as never, 'm', 'r', '2026-12-04T10:00:00Z').message;
  for (const t of [avec, sans, trace]) { assert.ok(!/conforme/i.test(t)); assert.ok(!/Unreal|worker|Supabase|studio_jobs|json/i.test(t)); }
});
