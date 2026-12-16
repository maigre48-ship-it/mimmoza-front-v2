// LECTURE-M02-1 — M02 « Lecture du plan déposé » dans la mission à la carte (interrupteur COPILOT_MISSION_M02_LECTURE,
// éteint par défaut). Bout en bout SANS réseau ni base : plans DXF du corpus FICTIF du Studio (fixture C11, déjà dans le
// dépôt) → Edge import-plans-v1 (handler, paquet du Studio) → outil analyser_plan (fetch injecté) → exécutant M02 →
// mission exécutée par `executerMission` (règles de débit réelles, port en mémoire, grille d'ESSAI où M02 est ouvert).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/mission-m02.test.ts
/* eslint-disable @typescript-eslint/no-explicit-any -- lecture libre des sorties dans les assertions */
// deno-lint-ignore-file no-explicit-any
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as paquet from '../../_shared/importPlans/importPlans.mjs';
import { traiterImportPlans, type ModuleImportPlans } from '../../import-plans-v1/handler.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { jetonsDepuisEur, moduleMission } from '../../_shared/billing/catalogue.ts';
import { grilleM07 } from '../../_shared/billing/grille-m07.ts';
import { validerMessageBlocs, type Bloc } from '../../_shared/conversation/blocs.ts';
import { devisDeSelection, type ValidationMission } from '../../_shared/mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, executerMission, type Executeur, type Executeurs } from '../../_shared/mission-carte/execution.ts';
import { executerAnalyserPlanDistant, notePlansJoints, OUTIL_ANALYSER_PLAN } from './outil-analyser-plan.ts';
import type { DependancesMissionCarte } from './mission-carte.ts';
import type { AppelerOutil } from './mission-carte-reels.ts';
import {
  CODE_M02, INTERRUPTEUR_MISSION_M02_LECTURE, OUTIL_LECTURE_PLAN, RAISON_SANS_PLAN, avecMissionM02, confiance, depotPlansDesTextes,
  executeurM02, lectureDeLaCarte, m02LectureActive, sourcePlansConversation, type DepotPlans,
} from './mission-m02.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const AUTRE = '0a0a0a0a-0000-4000-8000-000000000099';
const CONV = '0c0c0c0c-0000-4000-8000-000000000002';
const BROUILLON = 'brouillon-0d0d0d0d-0000-4000-8000-000000000003';
const RDC = `${UID}/${CONV}/20261201-101500-plan-rdc.dxf`;
const R1 = `${UID}/${CONV}/20261201-101501-plan-r1.dxf`;
const PDF = `${UID}/${BROUILLON}/20261201-101502-plans.pdf`;
const DOSSIER = new URL('../../import-plans-v1/tests/fixtures/corpus-studio/C11-maison-r1-projet-dxf-plans/', import.meta.url);
const FICHIERS = new Map<string, Uint8Array>([
  [RDC, readFileSync(new URL('plans-maison-r-1-plan-rdc.dxf', DOSSIER))],
  [R1, readFileSync(new URL('plans-maison-r-1-plan-r1.dxf', DOSSIER))],
  [PDF, readFileSync(new URL('../C07-immeuble-r2-pdf-plans-50-A1/plans-residence-dessinee-plans.pdf', DOSSIER))],
]);
const ACTIF = (k: string) => (k === INTERRUPTEUR_MISSION_M02_LECTURE ? 'actif' : undefined);
const texteDe = (blocs: readonly Bloc[]) => blocs.map((b) => (b as { markdown?: string }).markdown ?? '').join('\n');

/** Outil analyser_plan RÉEL (outil du chat → handler import-plans-v1 → paquet), sans réseau ni base. */
function appelerReel(vus: unknown[] = []): AppelerOutil {
  const fetchVersHandler = (async (_url: string, init: RequestInit) => traiterImportPlans(new Request('https://local/import-plans-v1', { method: 'POST', body: init.body as string }), {
    userId: UID, db: fauxClient(nouvelleBase(), UID),
    telecharger: async (c: string) => (c.startsWith(`${UID}/`) ? FICHIERS.get(c) ?? null : null),
    compterPagesPdf: async () => 1, module: paquet as unknown as ModuleImportPlans,
    projetDeConversation: async () => null, accepterV2: false, maintenant: () => new Date('2026-12-16T10:00:00Z'),
  } as any)) as unknown as typeof fetch;
  return async (nom, input) => {
    vus.push({ nom, input });
    assert.equal(nom, OUTIL_ANALYSER_PLAN);
    return await executerAnalyserPlanDistant(input, { url: 'https://local', apikey: 'cle-publique', authHeader: 'Bearer a.b.c', conversationId: CONV, fetch: fetchVersHandler }) as any;
  };
}
const depotDxf: DepotPlans = { chemins: [RDC, R1], noms: ['plan-rdc.dxf', 'plan-r1.dxf'] };

/** Mission en mémoire : M01 (double) + M02, grille d'ESSAI (2026-12-c-m07, M02 ouvert au prix donné). */
async function mission(m02: Executeur, prixHT = 0) {
  const g = grilleM07();
  const grille = { ...g, version: 'essai-lecture-m02-1', modules: g.modules.map((m) => (m.code === CODE_M02 ? { ...m, statutOffre: 'disponible' as const, prixHT } : m)) };
  const selection = ['M01', CODE_M02] as any;
  const T0 = Date.UTC(2026, 11, 16, 10, 0, 0);
  const devis = devisDeSelection(selection, { maintenant: T0, grille });
  const validation: ValidationMission = { missionId: 'mc-essai-m02', selection, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue };
  const port = new PortFacturationMemoire(100_000, () => T0);
  const executeurs: Executeurs = { M01: async () => ({ blocs: [{ type: 'texte', markdown: 'Double de test — M01' }], artefacts: ['double:M01'], donnees: { idu: '64065000AP0350' } }), M02: m02 };
  const rapport = await executerMission({ devis, validation, executeurs, port, maintenant: T0 });
  return { devis, port, rapport, blocsDe: (c: string) => rapport.emissions.filter((x) => x.code === c).flatMap((x) => x.blocs) };
}

// ── Interrupteur ─────────────────────────────────────────────────────────────

test('interrupteur : seule la valeur exacte « actif » allume (secret individuel ou liste COPILOT_INTERRUPTEURS)', () => {
  assert.equal(INTERRUPTEUR_MISSION_M02_LECTURE, 'COPILOT_MISSION_M02_LECTURE');
  assert.equal(m02LectureActive(() => undefined), false);
  for (const v of ['Actif', 'oui', 'true', '1', ' actif']) assert.equal(m02LectureActive((k) => (k === INTERRUPTEUR_MISSION_M02_LECTURE ? v : undefined)), false, v);
  assert.equal(m02LectureActive(ACTIF), true);
  assert.equal(m02LectureActive((k) => (k === 'COPILOT_INTERRUPTEURS' ? 'COPILOT_MISSION_M02_LECTURE=actif' : undefined)), true);
  assert.equal(OUTIL_LECTURE_PLAN, OUTIL_ANALYSER_PLAN, 'même outil que le chat');
});

test('éteint : dépendances rendues telles quelles (même objet), rien n’est lu ni appelé', async () => {
  let lu = 0, appele = 0;
  const deps: DependancesMissionCarte = { reel: { userId: UID, impossibles: [], executeurs: () => ({}), lireSolde: async () => 0, creerPort: () => { throw new Error('non'); } } as any };
  const o = { appeler: async () => { appele++; return { status: 'ok' }; }, plans: async () => { lu++; return depotDxf; } };
  assert.equal(await avecMissionM02(deps, () => undefined, o), deps);
  assert.equal(await avecMissionM02(deps, (k) => (k === INTERRUPTEUR_MISSION_M02_LECTURE ? 'Actif' : undefined), o), deps);
  const sim: DependancesMissionCarte = {};
  assert.equal(await avecMissionM02(sim, ACTIF, o), sim, 'simulation (sans mode réel) : inchangée');
  assert.equal(lu + appele, 0);
});

test('allumé, M02 « bientôt » (grille active 2026-12-i) : exécutant ajouté, mais aucun plan lu et aucun module « impossible » ajouté', async () => {
  assert.equal(moduleMission(CODE_M02)?.statutOffre, 'bientot');
  let lu = 0;
  const reprise = { port: {} as any, reprise: {}, executeurs: { M01: (() => 0) as any } };
  const deps: DependancesMissionCarte = { reel: { userId: UID, impossibles: [{ code: 'M04', raison: 'x' }], executeurs: () => ({ M01: (() => 0) as any }), rattacher: async () => reprise, lireSolde: async () => 0, creerPort: () => { throw new Error('non'); } } as any };
  const d = await avecMissionM02(deps, ACTIF, { appeler: async () => ({ status: 'ok' }), plans: async () => { lu++; return null; } });
  assert.notEqual(d, deps);
  assert.deepEqual(d.reel!.impossibles, [{ code: 'M04', raison: 'x' }]);
  assert.deepEqual(Object.keys(d.reel!.executeurs({} as any)).sort(), ['M01', 'M02']);
  assert.deepEqual(Object.keys((await d.reel!.rattacher!())!.executeurs).sort(), ['M01', 'M02'], 'reprise : M02 branché aussi');
  assert.equal(lu, 0, 'pas de lecture de la conversation tant que M02 n’est pas vendable');
});

test('allumé, M02 « disponible » : sans plan dans la conversation → « impossible ici » avec la raison ; avec plan → vendable', async () => {
  const m = moduleMission(CODE_M02) as any;
  const avant = m.statutOffre;
  m.statutOffre = 'disponible';
  try {
    const base = (): DependancesMissionCarte => ({ reel: { userId: UID, impossibles: [], executeurs: () => ({}), lireSolde: async () => 0, creerPort: () => { throw new Error('non'); } } as any });
    const sans = await avecMissionM02(base(), ACTIF, { appeler: async () => ({ status: 'ok' }), plans: async () => null });
    assert.deepEqual(sans.reel!.impossibles, [{ code: CODE_M02, raison: RAISON_SANS_PLAN }]);
    let lu = 0;
    const avec = await avecMissionM02(base(), ACTIF, { appeler: async () => ({ status: 'ok' }), plans: async () => { lu++; return depotDxf; } });
    assert.deepEqual(avec.reel!.impossibles, []);
    const panne = await avecMissionM02(base(), ACTIF, { appeler: async () => ({ status: 'ok' }), plans: () => Promise.reject(new Error('base')) });
    assert.deepEqual(panne.reel!.impossibles.map((x) => x.code), [CODE_M02], 'lecture en panne : jamais vendu à l’aveugle');
    await avec.reel!.executeurs({} as any).M02!({} as any).catch(() => null);
    assert.equal(lu, 1, 'une seule lecture de la conversation par appel (devis puis exécution)');
  } finally { m.statutOffre = avant; }
});

// ── Dépôt de plans retrouvé dans la conversation ─────────────────────────────

test('dépôt : chemins notés par copilot-chat (notePlansJoints), dossier de l’utilisateur seulement, dernier dépôt d’abord', () => {
  const note = notePlansJoints([
    { storagePath: RDC, mediaType: 'image/vnd.dxf', name: 'plan-rdc.dxf' },
    { storagePath: R1, mediaType: 'image/vnd.dxf', name: 'plan-r1.dxf' },
  ], true);
  assert.deepEqual(depotPlansDesTextes([`Voici mes plans${note}`], UID), depotDxf);
  const notePdf = notePlansJoints([{ storagePath: PDF, mediaType: 'application/pdf', name: 'plans.pdf' }], true);
  // Le plus récent d'abord : le PDF (brouillon) déposé ensuite l'emporte ; un message sans plan est ignoré.
  assert.deepEqual(depotPlansDesTextes(['Valider la mission', `Plan${notePdf}`, `Avant${note}`], UID), { chemins: [PDF], noms: ['plans.pdf'] });
  assert.equal(depotPlansDesTextes([`Plan${note}`], AUTRE), null, 'chemins d’un autre utilisateur : ignorés');
  assert.equal(depotPlansDesTextes([`${UID}/${CONV}/20261201-101500-plan.pdf.lecture-plan.json et ${UID}/${CONV}/20261201-101500-photo.png`], UID), null, 'ni lecture déposée ni image');
  assert.equal(depotPlansDesTextes([`${UID}/${CONV}/20261201-101500-plan.pdf ; ${UID}/${CONV}/20261201-101500-plan.pdf.`], UID)!.chemins.length, 1, 'sans doublon');
  assert.equal(depotPlansDesTextes([], UID), null);
});

test('source réelle : message du tour puis messages de l’utilisateur de la conversation (filtres posés), panne → message du tour seul', async () => {
  const filtres: unknown[][] = [];
  const requete: any = {
    select: (...a: unknown[]) => { filtres.push(['select', ...a]); return requete; },
    eq: (...a: unknown[]) => { filtres.push(['eq', ...a]); return requete; },
    order: (...a: unknown[]) => { filtres.push(['order', ...a]); return requete; },
    limit: async (n: number) => { filtres.push(['limit', n]); return { data: [{ content: [{ type: 'text', text: `Plans ${RDC} ${R1}` }] }], error: null }; },
  };
  const admin = () => ({ from: (t: string) => { filtres.push(['from', t]); return requete; }, rpc: () => requete });
  assert.deepEqual(await sourcePlansConversation(admin, { userId: UID, conversationId: CONV, texteDuTour: 'Valider' })(), depotDxf);
  assert.deepEqual(filtres, [['from', 'copilot_messages'], ['select', 'content'], ['eq', 'conversation_id', CONV], ['eq', 'user_id', UID], ['eq', 'role', 'user'], ['order', 'created_at', { ascending: false }], ['limit', 30]]);
  const enPanne = () => ({ from: () => { throw new Error('base'); }, rpc: () => null });
  assert.deepEqual(await sourcePlansConversation(enPanne, { userId: UID, conversationId: CONV, texteDuTour: `Plan ${PDF}` })(), { chemins: [PDF], noms: ['plans.pdf'] });
  assert.equal(await sourcePlansConversation(admin, { userId: null, conversationId: CONV })(), null, 'sans identité : rien');
});

// ── Lecture réelle (corpus FICTIF du Studio) ─────────────────────────────────

test('bout en bout : plans DXF R+1 → analyser_plan (lecture seule) → M02 livré, chaque chiffre vient de la carte du plan', async () => {
  const vus: any[] = [];
  const x = await mission(executeurM02(appelerReel(vus), async () => depotDxf));
  assert.equal(x.rapport.statut, 'terminee');
  assert.equal(x.port.etat(CODE_M02)!.statut, 'livre');
  assert.equal(x.devis.lignes.find((l) => l.code === CODE_M02)!.tarif, 'inclus', 'M02 à 0 € (grille actuelle) : inclus');
  assert.deepEqual(vus.map((v) => v.input), [{ pieces_jointes: [RDC, R1], enregistrer: false }], 'la mission n’enregistre aucune version du projet');
  const blocs = x.blocsDe(CODE_M02);
  assert.equal(validerMessageBlocs({ version: 1, blocs }).ok, true);
  const md = texteDe(blocs);
  assert.match(md, /### Lecture du plan déposé/);
  assert.match(md, /`plan-rdc\.dxf`, `plan-r1\.dxf`/);
  assert.match(md, /Lecture \*\*partielle\*\*/);
  assert.match(md, /\| Rez-de-chaussée \| 108 m² \(mesurée\) \| 279,09 m² \(lue\) \| 69,85 m² \(supposée\) \|/);
  assert.match(md, /\| R\+1 \|/);
  assert.match(md, /\| Séjour \| 27,7 m² \| élevée — lue sur le plan \|/);
  assert.match(md, /\| Cuisine \| 13,71 m² \| élevée — lue sur le plan \|/);
  assert.match(md, /espace\(s\) sans nom lu/);
  assert.match(md, /\*\*Logements\*\* : non lus/, 'maison sans étiquette de logement : rien d’inventé');
  assert.match(md, /Indice seulement : 1 séjour\(s\) nommé\(s\) ; ce n’est pas un comptage de logements/);
  assert.match(md, /Rez-de-chaussée : surfaces écrites 279,09 m², contours mesurés 69,85 m²/, 'écart signalé, aucune valeur retenue d’office');
  assert.match(md, /hauteur sous plafond|Hauteur sous plafond/);
  assert.match(md, /3,3 m \(lue\)/);
  // Aucun chiffre inventé : toute surface des tableaux de pièces est une surface de la carte.
  const carte = lectureDeLaCarte((await appelerReel()(OUTIL_ANALYSER_PLAN, { pieces_jointes: [RDC, R1], enregistrer: false })).data!.plan)!;
  const surfaces = new Set(carte.niveaux.flatMap((n) => n.pieces.map((p) => p.surface_m2)).filter((v) => v !== null).map((v) => String(v).replace('.', ',')));
  const lignes = [...md.matchAll(/^\| [^|]+ \| ([\d ,]+) m² \| (?:élevée|bonne|moyenne|faible)/gm)];
  assert.equal(lignes.length, 16, 'les 16 pièces nommées des deux niveaux');
  for (const m of lignes) assert.ok(surfaces.has(m[1]!.replace(/ /g, '')), m[0]);
  assert.equal(x.port.etat(CODE_M02)!.jetonsDebites, 0);
});

test('données transmises : niveaux, pièces avec nature et confiance, logements non lus (null), fichiers', async () => {
  const r = await executeurM02(appelerReel(), async () => depotDxf)({} as any);
  const p = (r.donnees as any).plan_lu;
  assert.deepEqual(p.fichiers, ['plan-rdc.dxf', 'plan-r1.dxf']);
  assert.equal(p.niveaux.length, 2);
  assert.deepEqual(p.niveaux.map((n: any) => n.libelle), ['Rez-de-chaussée', 'R+1']);
  assert.deepEqual(p.nombre_niveaux, { valeur: 2, nature: 'deduit', source: '2 plans de niveau déposés' });
  assert.ok(p.niveaux[0].pieces.every((x: any) => typeof x.confiance === 'string' && 'nature' in x));
  assert.equal(p.logements.nombre_lu, null);
  assert.deepEqual(r.artefacts, ['plan_lu:plan-rdc.dxf+plan-r1.dxf']);
});

test('logements : étiquettes lues sur le plan comptées comme lues (confiance de l’étiquette), sinon jamais', () => {
  const l = lectureDeLaCarte({
    fichier: 'r1.pdf', statut: 'exploitable', nombreNiveaux: { valeur: 1, nature: 'lu', source: 'cartouche' },
    niveaux: [{ libelle: 'R+1', pieces: [{ nom: 'Logement A01', surface: 45.2, nature: 'lu' }, { nom: 'T3', surface: 64, nature: 'lu' }, { nom: 'Lgt 12', surface: null, nature: 'hypothese' }, { nom: 'Palier', surface: 9, nature: 'mesure' }] }],
  })!;
  assert.deepEqual(l.logements.etiquettes_lues, ['Logement A01', 'T3', 'Lgt 12']);
  assert.equal(confiance('mesure'), 'bonne — mesurée sur le dessin');
  assert.equal(confiance('hypothese'), 'faible — supposée');
  assert.equal(confiance(undefined), 'inconnue');
  assert.equal(lectureDeLaCarte(null), null);
});

// ── Pannes : jamais rien de montré ni de débité ──────────────────────────────

test('pannes : sans plan, outil en erreur, PDF non lu, service moteur en file → M02 remboursé, rien montré ni débité', async () => {
  const cas: [string, Executeur, RegExp][] = [
    ['sans plan', executeurM02(appelerReel(), async () => null), /aucun plan \(PDF vectoriel ou DXF\) joint/],
    ['outil en erreur', executeurM02(async () => ({ status: 'error', message: 'Plan non lu : HTTP 500' }), async () => depotDxf), /HTTP 500/],
    ['PDF non lu (pdf.js absent du double)', executeurM02(appelerReel(), async () => ({ chemins: [PDF], noms: ['plans.pdf'] })), /rien d’exploitable n’a été lu — Plan « plans\.pdf » non lu/],
    ['service moteur en file', executeurM02(async () => ({ status: 'partial', message: 'EN FILE', data: { enregistre: false, service_moteur: { etat: 'en_file', job_id: 'j' } } }), async () => depotDxf), /service moteur \(état : en_file\)/],
    ['dossier : pages à choisir', executeurM02(async () => ({ status: 'partial', message: 'Dossier de 40 pages : choisissez les pages', data: { pages_pdf: {} } }), async () => depotDxf), /choisissez les pages/],
  ];
  for (const [nom, ex, motif] of cas) {
    await assert.rejects(ex({} as any), (e: unknown) => e instanceof PanneModule && motif.test(e.message), nom);
    const x = await mission(ex, 29);
    const e = x.port.etat(CODE_M02)!;
    assert.equal(e.statut, 'rembourse', nom);
    assert.equal(e.jetonsDebites, 0, nom);
    assert.equal(e.jetonsRembourses, jetonsDepuisEur(29), nom);
    assert.deepEqual(x.blocsDe(CODE_M02), [], nom);
  }
});

test('payant (grille d’essai à 29 €) : livré, débité une fois de son prix', async () => {
  const x = await mission(executeurM02(appelerReel(), async () => depotDxf), 29);
  const e = x.port.etat(CODE_M02)!;
  assert.equal(e.statut, 'livre');
  assert.equal(e.jetonsDebites, jetonsDepuisEur(29));
  assert.equal(x.port.operations.filter((o) => o.op === 'debiter' && o.code === CODE_M02).length, 1);
});

test('service moteur TERMINÉ (résultat avec la carte) : lu comme une lecture faite en ligne', async () => {
  const brut = await appelerReel()(OUTIL_ANALYSER_PLAN, { pieces_jointes: [RDC, R1], enregistrer: false });
  const r = await executeurM02(async () => ({ ...brut, data: { ...brut.data, service_moteur: { etat: 'termine', job_id: 'j' } } }), async () => depotDxf)({} as any);
  assert.match(texteDe(r.blocs), /\| Rez-de-chaussée \|/);
});

test('branchement index.ts : executeTool reçu par référence, appelé avec QUATRE arguments (contexte du tour, identité JWT)', async () => {
  const m = moduleMission(CODE_M02) as any;
  const avant = m.statutOffre;
  m.statutOffre = 'disponible';
  try {
    const appels: unknown[][] = [];
    const ctx = { conversation_id: CONV }, auth = { userId: UID, authHeader: 'Bearer a.b.c' };
    const executer = (...a: unknown[]) => { appels.push(a); return Promise.resolve({ status: 'error', message: 'Plan non lu : test' }); };
    const deps: DependancesMissionCarte = { reel: { userId: UID, impossibles: [], executeurs: () => ({}), lireSolde: async () => 0, creerPort: () => { throw new Error('non'); } } as any };
    const d = await avecMissionM02(deps, ACTIF, { executer, ctx, auth, plans: async () => depotDxf });
    await assert.rejects(d.reel!.executeurs({} as any).M02!({} as any), /Plan non lu : test/);
    assert.deepEqual(appels, [[OUTIL_ANALYSER_PLAN, { pieces_jointes: [RDC, R1], enregistrer: false }, ctx, auth]]);
  } finally { m.statutOffre = avant; }
  // Câblage : M02 enveloppe la mission de fond (texte d'index.ts), sans nouvel appel direct à executeTool.
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  assert.match(index, /avecMissionM07\(await avecMissionM02\(avecMissionDeFond\(dependancesReelles\(\{/);
  assert.match(index, /\n {4}executer: executeTool, ctx, auth,\n {4}plans: sourcePlansConversation\(getAdmin, \{/);
});
