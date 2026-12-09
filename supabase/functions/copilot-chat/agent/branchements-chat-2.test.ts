/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils (assertions sur des champs imbriqués) */
// supabase/functions/copilot-chat/agent/branchements-chat-2.test.ts
// BRANCHEMENTS-CHAT-2 (décisions d'Albé du 08/12) — D2 : scénarios de film PRÉPARÉS par FILM-1 avant la carte, séquence
// validée jointe au film ; D1 : « montrer-plan-visite » au catalogue du chat (seulement si COPILOT_CHAINE_RENDUS=actif) ;
// D3 : DPGF envoyée par la page (forme de src/lib/bim/dpgfContexteChat.ts) acceptée par le serveur. Base en mémoire copiée
// de branchements-chat-1-chaine.test.ts (aucun réseau, aucune base).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/branchements-chat-2.test.ts
import * as na from 'node:assert/strict';
import { executerOutilDessinerBatiment } from './dessin-batiment.ts';
import { executerOutilStudio, type ConceptionLue, type DepotStudio, type EnvStudio, type PreparationLue } from './studio.ts';
import { executerOutilProposerFilm, type DepotFilms } from './studio-films.ts';
import {
  chainePertinente, chaineRendusActif, complementDpgf, consigneChaineRendus, executerEtatChaine, NOTE_CHAINE_NON_TRANSMISE,
  NOTE_SEQUENCE_SCENARIO_MODIFIE, outilsChaineRendus, planVisiteDesTraces, sequenceDuFilm, travauxDpgfDuContexte,
} from './chaine-rendus.ts';
import { calculateChatBilan } from '../../_shared/finance/chatBilan.ts';
import { preparerScenariosCarte } from './studio-films.ts';
import { executerOutilStudioCommander, outilStudioCommander, OUTIL_STUDIO_COMMANDER_DEF, OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF } from './studio-commandes.ts';
import { proposerScenarios, capacitesDepuisModele } from '../../../../src/lib/studio/filmsChat.ts';
import { preparerFilm } from '../../../../src/lib/studio/film/filmDepuisChat.ts';
import { construireDpgf } from '../../../../src/lib/bim/dpgf.ts';
import { travauxDpgfPourChat } from '../../../../src/lib/bim/dpgfContexteChat.ts';
import { chiffrageEssai } from '../../../../src/lib/bim/__fixtures__/chiffrageEssai.ts';
import { CATALOGUE_COMMANDES_CHAT } from '../../../../src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts';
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
  const r0 = await executerOutilProposerFilm({}, { ...b.envFilms(), ...(plus.chaineRendus ? { chaineRendus: true } : {}) });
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

/* ─── D2 : film préparé avant la carte ─── */

Deno.test('D2 ÉTEINT — la carte montre les propositions d’avant, à l’octet (aucune préparation)', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const r = await executerOutilProposerFilm({}, b.envFilms());
  eq(r.status, 'ok', r.message);
  eq(r.data!.propositions, proposerScenarios(capacitesDepuisModele(m, { empreinte: empreinteModele(m) })));
  ok(!('preparation_film' in r.data!));
  ok(!/PRÉPARATION DU FILM/.test(r.message!));
});

Deno.test('D2 ALLUMÉ — la carte montre les scénarios PRÉPARÉS (tels qu’ils seront rendus), changements dits ; préparation idempotente', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const r = await executerOutilProposerFilm({}, { ...b.envFilms(), chaineRendus: true });
  eq(r.status, 'ok', r.message);
  const props = r.data!.propositions as ScenarioFilm[];
  const avant = proposerScenarios(capacitesDepuisModele(m, { empreinte: empreinteModele(m) }));
  eq(props.length, avant.length);
  for (const p of props) {
    const f = preparerFilm({ modele: m, scenario: p });
    ok(f.ok && empreinteScenario(f.scenario) === empreinteScenario(p), `${p.titre} : déjà préparé`);
  }
  eq((r.data as any).preparation_film.prepares, 3);
  ok(/PRÉPARATION DU FILM/.test(r.message!), r.message);
  ok((r.data as any).empreintes.every((e: string, i: number) => e === empreinteScenario(props[i])), 'empreintes de la carte = scénarios préparés');
});

Deno.test('D2 ALLUMÉ — « Valider et lancer le film » : la séquence VALIDÉE part avec le film (même scénario, même empreinte)', async () => {
  const b = base();
  b.traces.push(traceDossier(A, 1));
  const { r, scenario } = await clicFilm(b, { chaineRendus: true });
  eq(r?.status, 'ok', r?.message);
  const o = b.travaux[0].options as any;
  eq(o.sequence_film.format, 'mimmoza.sequence-film');
  eq(o.sequence_film.scenario_empreinte, empreinteScenario(scenario));
  eq(o.version_plans, A);
  ok(/Séquence du film .* transmise/.test(r!.message!), r!.message);
  eq((r!.data as any).chaine.sequence_film, true);
});

Deno.test('D2 — préparation : un scénario refusé par FILM-1 reste tel quel (dit) ; pur', async () => {
  const b = base();
  const m = await maisonHexagonale(b);
  const sc = proposerScenarios(capacitesDepuisModele(m, { empreinte: empreinteModele(m) }))[0];
  const r = preparerScenariosCarte([sc], { illisible: true });
  eq(r.propositions[0], sc);
  eq(r.prepares, 0);
  ok(/Scénario gardé tel quel/.test(r.notes[0]), r.notes[0]);
});

/* ─── D1 : « montrer-plan-visite » au catalogue du chat ─── */

Deno.test('D1 — studio_commander : éteint = déclaration et refus d’avant ; allumé = « montrer-plan-visite » admise (lecture, sans accord)', () => {
  ok(CATALOGUE_COMMANDES_CHAT.some((e) => e.id === 'montrer-plan-visite'), 'copie du pont du Studio');
  const off = OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF as any;
  ok(!off.input_schema.properties.commande.enum.includes('montrer-plan-visite'));
  ok(!off.description.includes('montrer-plan-visite'));
  eq(outilStudioCommander(() => undefined), OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF);
  eq(outilStudioCommander(() => 'oui'), OUTIL_STUDIO_COMMANDER_HORS_CHAINE_DEF);
  eq(outilStudioCommander(() => 'actif'), OUTIL_STUDIO_COMMANDER_DEF);
  const refus = executerOutilStudioCommander({ commande: 'montrer-plan-visite' }, { texteRecu: 'montre le plan de la visite' });
  eq(refus.status, 'error');
  ok(/commande « montrer-plan-visite » inconnue \(commandes : /.test(refus.message!) && !/montrer-plan-visite,|, montrer-plan-visite/.test(refus.message!), refus.message);
  const autre = executerOutilStudioCommander({ commande: 'xyz' }, { texteRecu: '' });
  ok(!autre.message!.includes('montrer-plan-visite'), 'liste d’avant dans tout refus « inconnue »');
  const admise = executerOutilStudioCommander({ commande: 'montrer-plan-visite' }, { texteRecu: 'montre le plan de la visite', chaineRendus: true });
  eq(admise.status, 'ok', admise.message);
  eq((admise.data as any).commande?.id ?? (admise.data as any).commande, 'montrer-plan-visite');
});

/* ─── D3 : DPGF envoyée par la page ─── */

Deno.test('D3 — la DPGF envoyée par la page (dpgfContexteChat) est acceptée telle quelle par le serveur et fait le poste travaux', () => {
  const page = travauxDpgfPourChat(construireDpgf(chiffrageEssai()))!;
  const lu = travauxDpgfDuContexte(JSON.parse(JSON.stringify(page)))!;
  ok(lu, 'forme acceptée');
  eq(lu.lots.map((l) => l.montantHT), page.lots.map((l) => l.montantHT));
  eq(lu.complet, false);
  const r = calculateChatBilan({ sdp_m2: 400, prix_vente_m2_eur: 5500, foncier_eur: 300000, base_prix_vente: 'TTC' }, complementDpgf(lu)) as any;
  eq(r.status, 'ok', r.message);
  eq(r.data.hypotheses_detail.find((x: any) => x.cle === 'travauxParLot').provenance, 'outil');
  ok(r.data.travaux_dpgf.notes.some((n: string) => /PARTIEL/.test(n)));
});
