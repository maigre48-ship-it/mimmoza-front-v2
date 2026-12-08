/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts
// BRANCHEMENTS-CHAT-1 — chaîne des rendus pilotée par le chat (interrupteur COPILOT_CHAINE_RENDUS, lu par index.ts et passé
// à EnvStudio.chaineRendus) : version des plans, plan de visite, séquence du film, DPGF → bilan. Base en mémoire copiée
// d'integration9-habillage-defaut.test.ts (aucun réseau, aucune base).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/branchements-chat-1-chaine.test.ts
import * as na from 'node:assert/strict';
import { executerOutilDessinerBatiment } from './dessin-batiment.ts';
import { executerOutilStudio, type ConceptionLue, type DepotStudio, type EnvStudio, type PreparationLue } from './studio.ts';
import { executerOutilProposerFilm, type DepotFilms } from './studio-films.ts';
import {
  chainePertinente, chaineRendusActif, complementDpgf, consigneChaineRendus, executerEtatChaine, NOTE_CHAINE_NON_TRANSMISE,
  NOTE_SEQUENCE_SCENARIO_MODIFIE, outilsChaineRendus, planVisiteDesTraces, sequenceDuFilm, travauxDpgfDuContexte,
} from './chaine-rendus.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { empreinteModele, type ModeleBatiment } from '../../../../src/lib/studio/modeleBatiment.ts';
import { messageReproduireModele, referenceModeleDuMessage } from '../../../../src/lib/studio/modeleBatimentMessage.ts';
import { descriptionDuMessage } from '../../../../src/lib/studio/descriptionBatiment.ts';
import { empreinteScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { lireBlocScenario, messageScenario } from '../../../../src/lib/studio/filmsChat.ts';
import type { TraceLue } from '../../../../src/lib/studio/chaineRendus/optionsChaine.ts';

globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;
const ok = (v: unknown, m?: string) => na.ok(v, m);
const eq = (a: unknown, b: unknown, m?: string) => na.deepStrictEqual(a, b, m);

const FX = JSON.parse(Deno.readTextFileSync(new URL('../../../../src/lib/studio/__fixtures__/vis34-ascain-ai0002.json', import.meta.url)));
const USER = '0d6f1a2b-0000-4000-8000-000000000001';
const CONV = '0113d281-835a-43af-9442-da7d4608c0a7';
const A = 'pd1-0123456789ab';
const B = 'pd1-ba9876543210';
type Travail = { id: string; user_id: string; conversation_id: string; type: string; statut: string; fiche: Record<string, unknown>; options: Record<string, unknown>; cree_le: string };

const traceDossier = (version: string, minute: number): TraceLue => ({
  message: `Dossier de plans prêt (6 planches). Version des plans : ${version}.`,
  params: { origine: 'studio', type: 'compte-rendu', commande: 'plans-architecte', statut: 'fait' },
  createdAt: new Date(Date.UTC(2026, 11, 8, 9, minute)).toISOString(),
});
const point = (id: string, x: number) => ({ id, titre: `Point ${id}`, piece: `piece:${id}`, fonction: 'sejour', niveau: 1, cap_initial: 90, position: [x, 2.5], solM: 3.1 });
const PLAN = (version: string | null) => ({
  format: 'mimmozia.plan-visite-valide', version: 1, versionProjet: version, empreinte: 'essai', logement: 'lgt-1', depart: 'sejour-1',
  retires: [], ajouts: [], meubles: 'amenagement', meublesNombre: 4, repere: 'site-plan', points: [point('sejour-1', 1), point('chambre-1', 4)],
});
const tracesPlanVisite = (plan: unknown, minute: number): TraceLue[] => [
  { message: 'Plan de visite montré.', params: { origine: 'studio', type: 'compte-rendu', commande: 'montrer-plan-visite', statut: 'fait', requeteId: `rq-${minute}` }, createdAt: new Date(Date.UTC(2026, 11, 8, 10, minute)).toISOString() },
  ...(plan ? [{ message: 'Plan de visite validé reçu du Studio.', params: { origine: 'studio', type: 'plan-visite', commande: 'montrer-plan-visite', requeteId: `rq-${minute}`, planVisite: plan }, createdAt: new Date(Date.UTC(2026, 11, 8, 10, minute)).toISOString() }] : []),
];

function base(o: { traces?: boolean } = {}) {
  const lignes: (PreparationLue & { ordre: number })[] = [];
  const messages: { texte: string; cree_le: string }[] = [];
  const sortiesModele: unknown[] = [];
  const sortiesFilm: Record<string, unknown>[] = [];
  const travaux: Travail[] = [];
  const traces: TraceLue[] = [];
  const reglages = { autorise: true as boolean | null, refuseCles: false };
  let ordre = 0;
  const depot = {
    conception: () => Promise.resolve(structuredClone(FX.conception) as ConceptionLue),
    derniereVersion: () => Promise.resolve(null),
    enregistrerPreparation: (_u: string, l: PreparationLue) => {
      const deja = lignes.find((x) => x.empreinte === l.empreinte);
      if (deja) { deja.conversation_id = l.conversation_id; deja.ordre = ++ordre; return Promise.resolve(deja.id); }
      const id = `9b000000-0000-4000-8000-${String(lignes.length + 1).padStart(12, '0')}`;
      lignes.push({ ...structuredClone(l), id, ordre: ++ordre });
      return Promise.resolve(id);
    },
    preparation: (_u: string, q: { id?: string | null; conceptionId?: string | null; conversationId?: string | null }) => {
      const tri = [...lignes].sort((a, b) => b.ordre - a.ordre);
      return Promise.resolve((q.id ? tri.find((x) => x.id === q.id) : q.conceptionId ? tri.find((x) => x.conception_id === q.conceptionId) : tri.find((x) => x.conversation_id === q.conversationId)) ?? null);
    },
    briefsMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-brief'))),
    sortiesModele: () => Promise.resolve([...sortiesModele].reverse()),
    sortiesExtension: () => Promise.resolve([]), sortiesMaison: () => Promise.resolve([]), dernierParcours: () => Promise.resolve(null),
    typeRenduAutorise: (_t: string, opt: Record<string, unknown>) => Promise.resolve(['version_plans', 'plan_visite', 'sequence_film'].some((k) => k in opt) ? reglages.autorise : true),
    statsFile: () => Promise.resolve({ attente: 0, plusAncienneAttente: null, enCours: 0, derniereActivite: null }),
    travauxActifs: (u: string) => Promise.resolve(travaux.filter((t) => t.user_id === u && t.statut === 'en_attente').length),
    travailParDevis: (u: string, d: string) => Promise.resolve(travaux.find((t) => t.user_id === u && t.fiche.devis_id === d) ?? null),
    jetonsDevis: () => Promise.resolve([]),
    questionBriefPosee: () => Promise.resolve(true),
    insererTravail: (u: string, l: { conversation_id: string; type: string; fiche: Record<string, unknown>; options: Record<string, unknown> }) => {
      if (reglages.refuseCles && ['version_plans', 'plan_visite', 'sequence_film'].some((k) => k in l.options)) return Promise.reject(new Error('Options du travail invalides'));
      const t: Travail = { id: crypto.randomUUID(), user_id: u, statut: 'en_attente', cree_le: new Date().toISOString(), ...structuredClone(l) };
      travaux.push(t);
      return Promise.resolve({ ...t, progression: 0, etape: null, resultat: null, elements_omis: [], erreur: null, demarre_le: null, termine_le: null });
    },
    positionFile: () => Promise.resolve(0),
    urlSigneeRendu: () => Promise.resolve(null),
    habillageTraces: () => Promise.resolve([]),
    causeEchec: () => Promise.resolve(null),
    travail: () => Promise.resolve(null),
    ...(o.traces === false ? {} : {
      tracesCommandeStudio: (_u: string, _c: string, commande: string) => Promise.resolve(traces.filter((t) => t.params?.commande === commande).reverse()),
    }),
  } as unknown as DepotStudio;
  const depotFilms: DepotFilms = {
    sortiesFilm: () => Promise.resolve([...sortiesFilm].reverse()),
    scenariosMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-scenario'))),
  };
  const env = (plus: Partial<EnvStudio> = {}): EnvStudio => ({ userId: USER, depot, depotFilms, secret: 's', requete: crypto.randomUUID(), conversationId: CONV, origine: 'https://mimmoza.vercel.app', ...plus });
  const envFilms = () => ({ userId: USER, conversationId: CONV, depot, depotFilms });
  return { env, envFilms, depot, messages, sortiesModele, sortiesFilm, travaux, traces, reglages };
}
type Base = ReturnType<typeof base>;

async function maisonHexagonale(b: Base): Promise<ModeleBatiment> {
  const s = executerOutilDessinerBatiment(structuredClone(FX.dessin), { photoAuTour: false });
  na.equal(s.status, 'ok', s.message);
  b.sortiesModele.push(s);
  const m = (s.data as { modele: ModeleBatiment }).modele;
  const texte = messageReproduireModele(m, empreinteModele(m));
  b.messages.push({ texte, cree_le: new Date(Date.UTC(2026, 10, 25, 9, 0, b.messages.length)).toISOString() });
  const r = await executerOutilStudio('studio_preparer_3d', {}, b.env({ batimentCarte: descriptionDuMessage(texte), modeleCarte: referenceModeleDuMessage(texte) }));
  ok(r && r.status === 'ok', JSON.stringify(r?.message));
  return m;
}
async function clicFilm(b: Base, plus: Partial<EnvStudio> = {}) {
  const m = await maisonHexagonale(b);
  const r0 = await executerOutilProposerFilm({}, b.envFilms());
  if (r0.status === 'ok' && r0.data) b.sortiesFilm.push(r0.data);
  const s = r0.data!.propositions as ScenarioFilm[];
  const texte = messageScenario('lancer', s[0], 1);
  b.messages.push({ texte, cree_le: new Date(Date.UTC(2026, 10, 26, 23, 0, 0)).toISOString() });
  return { m, scenario: s[0], r: await executerOutilStudio('studio_lancer_rendu', {}, b.env({ scenarioCarte: lireBlocScenario(texte), ...plus })) };
}
async function visite(b: Base, plus: Partial<EnvStudio> = {}) {
  await maisonHexagonale(b);
  const d = await executerOutilStudio('studio_lancer_rendu', { type: 'visite360' }, b.env(plus));
  eq(d?.status, 'confirmation_requise', d?.message);
  return executerOutilStudio('studio_lancer_rendu', { confirmer: true, type: 'visite360', jeton_devis: (d!.data as any).jeton_devis }, b.env(plus));
}
const sansAlea = (o: Record<string, unknown>) => JSON.parse(JSON.stringify(o, (k, v) => (['id', 'job_id', 'devis_id', 'session_id', 'horodatage', 'cree_le', 'jeton_devis'].includes(k) ? '·' : v)));

/* ─── Interrupteur ─── */

Deno.test('INTERRUPTEUR — seule la valeur exacte « actif » allume (outil, consigne)', () => {
  for (const v of [undefined, '', 'oui', 'true', 'ACTIF', ' actif', 'actif ']) {
    eq(chaineRendusActif(() => v), false, String(v));
    eq(outilsChaineRendus(() => v), []);
    eq(consigneChaineRendus(() => v), '');
  }
  eq(chaineRendusActif(() => 'actif'), true);
  eq(outilsChaineRendus(() => 'actif').map((t) => t.name), ['studio_etat_chaine']);
  ok(chainePertinente(['Quelle version des plans part avec le film ?']));
  ok(chainePertinente(['Le plan de visite sera-t-il utilisé ?']));
  ok(chainePertinente(['mets la DPGF dans le bilan']));
  ok(!chainePertinente(['Quel est le prix du m² à Ascain ?']));
});

/* ─── ÉTEINT : lancements strictement identiques ─── */

Deno.test('ÉTEINT — film : options, fiche, données et message identiques avec ou sans traces de plans (aucune clé de la chaîne)', async () => {
  const b1 = base({ traces: false });
  const r1 = (await clicFilm(b1)).r;
  const b2 = base();
  b2.traces.push(traceDossier(A, 1));
  const r2 = (await clicFilm(b2)).r;
  eq(r1?.status, 'ok', r1?.message);
  eq(sansAlea(b2.travaux[0].options), sansAlea(b1.travaux[0].options));
  eq(sansAlea(b2.travaux[0].fiche), sansAlea(b1.travaux[0].fiche));
  eq(sansAlea(r2!.data as any), sansAlea(r1!.data as any));
  eq(r2!.message, r1!.message);
  for (const k of ['version_plans', 'version_maquette', 'sequence_film', 'plan_visite']) ok(!(k in b2.travaux[0].options), k);
  ok(!('chaine' in (r2!.data as any)));
});

Deno.test('ÉTEINT — visite 360° : un plan de visite rangé dans la conversation n’est PAS joint', async () => {
  const b = base();
  b.traces.push(traceDossier(A, 1), ...tracesPlanVisite(PLAN(A), 2));
  const r = await visite(b);
  eq(r?.status, 'ok', r?.message);
  ok(!('plan_visite' in b.travaux[0].options) && !('version_plans' in b.travaux[0].options));
});

/* ─── ALLUMÉ ─── */

Deno.test('ALLUMÉ — film : version des plans du DERNIER dossier jointe ; séquence jointe seulement si elle suit le scénario validé', async () => {
  const b = base();
  b.traces.push(traceDossier(B, 1), traceDossier(A, 2));
  const { r, m, scenario } = await clicFilm(b, { chaineRendus: true });
  eq(r?.status, 'ok', r?.message);
  const o = b.travaux[0].options;
  eq(o.version_plans, A);
  const s = sequenceDuFilm(m, b.travaux[0].fiche.scenario_film as ScenarioFilm, empreinteScenario(scenario));
  if (s.sequence) {
    eq((o.sequence_film as any).format, 'mimmoza.sequence-film');
    eq((o.sequence_film as any).scenario_empreinte, empreinteScenario(scenario));
    ok(/Séquence du film .* transmise/.test(r!.message!), r!.message);
  } else {
    ok(!('sequence_film' in o));
    ok(r!.message!.includes(s.note!), r!.message);
  }
  ok(!('plan_visite' in o), 'jamais de plan de visite sur un film');
  ok(r!.message!.includes(`Version des plans transmise (${A})`), r!.message);
  eq((r!.data as any).chaine.version_plans, A);
});

Deno.test('ALLUMÉ — séquence : jamais celle d’un autre scénario ; sans dessin, rien (dit)', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const r0 = await executerOutilProposerFilm({}, b.envFilms());
  const sc = (r0.data!.propositions as ScenarioFilm[])[0];
  eq(sequenceDuFilm(m, sc, 'autre-empreinte').sequence, null);
  const n = sequenceDuFilm(m, sc, 'autre-empreinte').note!;
  ok(n === NOTE_SEQUENCE_SCENARIO_MODIFIE || /non jointe/.test(n), n);
  ok(/aucun bâtiment dessiné/.test(sequenceDuFilm(null, sc, empreinteScenario(sc)).note!));
  eq(sequenceDuFilm(m, null, null), { sequence: null, note: null });
});

Deno.test('ALLUMÉ — aucun dossier de plans : rien de joint, « Version non vérifiée » DIT', async () => {
  const b = base();
  const r = await visite(b, { chaineRendus: true });
  eq(r?.status, 'ok', r?.message);
  ok(!('version_plans' in b.travaux[0].options));
  ok(/Version non vérifiée : aucun dossier de plans/.test(r!.message!), r!.message);
});

Deno.test('ALLUMÉ — visite 360° : plan de visite validé (même version que les plans) joint ; autre version : RIEN N’EST LANCÉ', async () => {
  const b = base();
  b.traces.push(traceDossier(A, 1), ...tracesPlanVisite(PLAN(A), 2));
  const r = await visite(b, { chaineRendus: true });
  eq(r?.status, 'ok', r?.message);
  const o = b.travaux[0].options as any;
  eq(o.version_plans, A);
  eq(o.plan_visite.points.length, 2);
  ok(/Plan de visite validé dans le Studio transmis/.test(r!.message!), r!.message);

  const b2 = base();
  b2.traces.push(traceDossier(A, 1), ...tracesPlanVisite(PLAN(B), 2));
  const r2 = await visite(b2, { chaineRendus: true });
  eq(r2?.status, 'error', r2?.message);
  ok(/RIEN N’A ÉTÉ LANCÉ/.test(r2!.message!), r2!.message);
  eq(b2.travaux.length, 0);
});

Deno.test('ALLUMÉ — le DERNIER « montrer-plan-visite » décide : sans plan joint, l’ancien plan est oublié', () => {
  eq(planVisiteDesTraces([]), undefined);
  eq(planVisiteDesTraces(tracesPlanVisite(PLAN(A), 1))!.points.length, 2);
  eq(planVisiteDesTraces([...tracesPlanVisite(PLAN(A), 1), ...tracesPlanVisite(null, 2)]), null);
  eq(planVisiteDesTraces(tracesPlanVisite({ ...PLAN(A), version: 2 }, 1)), null, 'plan illisible : jamais envoyé');
});

Deno.test('ALLUMÉ — base qui refuse les clés : contrôle → rien de joint, DIT ; insertion refusée → un seul nouvel essai sans elles, DIT', async () => {
  const b = base();
  b.traces.push(traceDossier(A, 1));
  b.reglages.autorise = false;
  const r = await visite(b, { chaineRendus: true });
  eq(r?.status, 'ok', r?.message);
  ok(!('version_plans' in b.travaux[0].options));
  ok(r!.message!.includes(NOTE_CHAINE_NON_TRANSMISE), r!.message);

  const b2 = base();
  b2.traces.push(traceDossier(A, 1));
  b2.reglages.autorise = null;
  b2.reglages.refuseCles = true;
  const r2 = await visite(b2, { chaineRendus: true });
  eq(r2?.status, 'ok', r2?.message);
  eq(b2.travaux.length, 1);
  ok(!('version_plans' in b2.travaux[0].options));
  ok(r2!.message!.includes(NOTE_CHAINE_NON_TRANSMISE), r2!.message);
});

Deno.test('ALLUMÉ — studio_etat_chaine : version, vérification, plan de visite, DPGF ; lecture seule', async () => {
  const b = base();
  b.traces.push(traceDossier(A, 1), ...tracesPlanVisite(PLAN(A), 2));
  const r = await executerEtatChaine({}, { userId: USER, conversationId: CONV, depot: b.depot, travauxDpgf: null });
  eq(r.status, 'ok');
  eq((r.data as any).version_plans, A);
  eq((r.data as any).plan_visite, { points: 2, depart: 'sejour-1' });
  ok(/Plan de visite validé dans le Studio : 2 points de vue, départ : Point sejour-1/.test(r.message!), r.message);
  ok(/Aucune DPGF de la maquette transmise/.test(r.message!));
  const v = await executerEtatChaine({ type: 'image' }, { userId: USER, conversationId: CONV, depot: base({ traces: false }).depot, travauxDpgf: null });
  ok(/Aucun dossier de plans d’architecte/.test(v.message!), v.message);
  eq(b.travaux.length, 0);
});

/* ─── DPGF → bilan ─── */

const DPGF = {
  lots: [{ code: '02', libelle: 'Fondations', montantHT: 120000, origine: 'DPGF c1 · 4 ligne(s)' }, { code: '03', libelle: 'Gros œuvre', montantHT: 480000 }],
  totalLotsHT: 600000, source: 'DPGF de la maquette 3D (chiffrage c1, modèle m1, valeur 2026-12) — estimation', aleasTaux: 0.05, lignesARenseigner: 2, complet: false,
};
const PROGRAMME = { sdp_m2: 1000, prix_vente_m2_eur: 5000, foncier_eur: 400000, base_prix_vente: 'TTC' };

Deno.test('DPGF — lecture sans confiance du contexte ; liste tronquée (somme ≠ total) refusée', () => {
  const d = travauxDpgfDuContexte(DPGF)!;
  eq(d.lots.length, 2); eq(d.aleasTaux, 0.05); eq(d.complet, false); eq(d.lignesARenseigner, 2);
  eq(travauxDpgfDuContexte({ ...DPGF, lots: DPGF.lots.slice(0, 1) }), null, 'tronquée');
  eq(travauxDpgfDuContexte({ ...DPGF, totalLotsHT: undefined }), null);
  eq(travauxDpgfDuContexte({ ...DPGF, lots: [{ libelle: 'X', montantHT: -1 }], totalLotsHT: -1 }), null);
  eq(travauxDpgfDuContexte(null), null);
  eq(travauxDpgfDuContexte({ ...DPGF, aleasTaux: 3 })!.aleasTaux, null, 'taux hors bornes ignoré');
});

Deno.test('DPGF — bilan programme : travaux par corps d’état de la DPGF (provenance outil), aléas de la DPGF, partiel DIT ; sans complément : identique', () => {
  const sans = calculateChatBilan({ ...PROGRAMME }) as any;
  eq(calculateChatBilan({ ...PROGRAMME }, null), sans);
  ok(!('travaux_dpgf' in sans.data));
  const avec = calculateChatBilan({ ...PROGRAMME }, complementDpgf(travauxDpgfDuContexte(DPGF)!)) as any;
  eq(avec.status, 'ok', avec.message);
  const h = avec.data.hypotheses_detail.find((x: any) => x.cle === 'travauxParLot');
  eq(h.provenance, 'outil'); ok(h.source.startsWith('DPGF de la maquette 3D'));
  eq(avec.data.hypotheses_detail.find((x: any) => x.cle === 'taux.aleasPct').valeur, 5);
  eq(avec.data.travaux_dpgf.corps_etat, 2);
  ok(avec.data.travaux_dpgf.notes.some((n: string) => /2 ligne\(s\) de la DPGF à renseigner : le coût des travaux est PARTIEL/.test(n)));
  ok(avec.data.cout_total_eur !== sans.data.cout_total_eur, 'le poste travaux vient bien de la DPGF');
  // Aléas donnés par l'utilisateur : gardés.
  const a = calculateChatBilan({ ...PROGRAMME, aleas_pct: 3 }, complementDpgf(travauxDpgfDuContexte(DPGF)!)) as any;
  eq(a.data.hypotheses_detail.find((x: any) => x.cle === 'taux.aleasPct').provenance, 'utilisateur');
});
