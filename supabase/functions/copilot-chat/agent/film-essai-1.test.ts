/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON des outils et des lignes de studio_jobs */
// =============================================================================
// FILM-ESSAI-1 (12/12/2026) — PREMIER VRAI FILM DEPUIS LE CHAT : la chaîne entière, AVEC DOUBLES, côté SITE.
//
//   chat (studio_proposer_film → clic « Valider et lancer le film » → studio_lancer_rendu)
//     → ligne `studio_jobs` (type, statut, fiche, options)              ← contrat avec la BASE (_studio_job_options_valides)
//     → [worker du Studio : tests/worker/filmEssai1Contrat.test.ts, VRAI worker, faux Unreal, vrai ffmpeg]
//     → `studio_jobs.resultat` + fichiers déposés dans `studio-rendus`   ← contrat avec le WORKER (noms, chemins)
//     → lecture par le site : carte de suivi (lireTravail), outil `studio_etat_rendu` (URL signées), et, pour le film
//       PAYANT de la mission (M15), finaliser → bloc vidéo → rapport de mission (vueFilmMission).
//
// Les deux moitiés se parlent par des FIXTURES (src/lib/studio/__fixtures__/film-essai-1/, copie à l'identique dans le
// Studio tests/worker/fixtures/film-essai-1/) :
//   · commande-chat.json, commande-mission.json : lignes écrites par le CODE DU SITE (ce test, FILM_ESSAI_1_ECRIRE=1) ;
//   · resultat-worker-chat.json, resultat-worker-mission.json : résultats écrits par le VRAI WORKER sur ces lignes
//     (test du Studio, FILM_ESSAI_1_ECRIRE=1). Sans la variable, chaque test COMPARE sa sortie à la fixture (forme).
// Aucun réseau, aucune base, aucun débit réel, aucun modèle d'IA.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/agent/film-essai-1.test.ts
// =============================================================================
import * as na from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { executerOutilDessinerBatiment } from './dessin-batiment.ts';
import { executerOutilStudio, type ConceptionLue, type DepotStudio, type EnvStudio, type PreparationLue } from './studio.ts';
import { executerOutilProposerFilm, type DepotFilms } from './studio-films.ts';
import { empreinteModele, type ModeleBatiment } from '../../../../src/lib/studio/modeleBatiment.ts';
import { messageReproduireModele, referenceModeleDuMessage } from '../../../../src/lib/studio/modeleBatimentMessage.ts';
import { descriptionDuMessage } from '../../../../src/lib/studio/descriptionBatiment.ts';
import { empreinteScenario, type ScenarioFilm } from '../../../../src/lib/studio/scenarioFilm.ts';
import { lireBlocScenario, messageScenario } from '../../../../src/lib/studio/filmsChat.ts';
import { lireTravail } from '../../../../src/lib/studio/travauxLogique.ts';
import { vueFilmMission } from '../../../../src/spaces/copilot/agent/film/filmMissionLogique.ts';
import { CLES_FILM_MISSION, validerOptionsFilmMission } from '../../_shared/rendu/optionsFilmServeur.ts';
import { clientFictif, type Tables } from '../../_shared/mission-file/__outils__/tablesFictives.ts';
import { scenarioEssai } from '../../_shared/mission-file/__outils__/filmFictif.ts';
import { identiteDeMission } from '../../_shared/mission-file/identite.ts';
import { executeurFilm, filmFinalDuTravail, prealableFilm } from '../../_shared/mission-file/filmMission.ts';
import type { ClientMissionCarte } from '../../_shared/mission-carte/port-supabase.ts';
import type { ContexteExecution } from '../../_shared/mission-carte/execution.ts';

globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;

const RACINE = new URL('../../../../', import.meta.url);
const lire = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8');
const DOSSIER_FX = 'src/lib/studio/__fixtures__/film-essai-1/';
const ECRIRE = (globalThis as any).process?.env?.FILM_ESSAI_1_ECRIRE === '1';
const FX = JSON.parse(lire('src/lib/studio/__fixtures__/vis34-ascain-ai0002.json'));
const USER = '0d6f1a2b-0000-4000-8000-000000000001';
const CONV = '0113d281-835a-43af-9442-da7d4608c0a7';
/** Identifiant FIXE du travail du chat (la base le tire au hasard ; ici il sert de clé aux fixtures des deux dépôts). */
const JOB_CHAT = '0fe10000-0000-4000-8000-00000000c4a7';
const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);

/* ─── Contrat avec la BASE : dernière définition de _studio_job_options_valides (branche film) ─── */

interface ContratSqlFilm { fichier: string; cles: string[]; duree: string[]; ambiance: string[]; format: string[]; qualite: string[] }
function contratSqlFilm(): ContratSqlFilm {
  const dossier = new URL('supabase/migrations/', RACINE);
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith('.sql') && !/rollback/i.test(f)).sort()
    .filter((f) => /create or replace function public\._studio_job_options_valides/i.test(readFileSync(new URL(f, dossier), 'utf8')));
  const fichier = fichiers[fichiers.length - 1];
  const sql = readFileSync(new URL(fichier, dossier), 'utf8').replace(/--[^\n]*/g, '');
  const corps = /when p_type = 'film' then([\s\S]*?)when p_type = 'visite360'/.exec(sql)?.[1] ?? '';
  const liste = (re: RegExp) => [...(re.exec(corps)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return {
    fichier,
    cles: liste(/bool_and\(k in \(([^)]*)\)\)/),
    duree: liste(/p_options->>'duree_s', '60'\) in \(([^)]*)\)/),
    ambiance: liste(/p_options->>'ambiance', 'jour'\) in \(([^)]*)\)/),
    format: liste(/p_options->>'format', '16:9'\) in \(([^)]*)\)/),
    qualite: liste(/p_options->>'qualite', 'finale'\) in \(([^)]*)\)/),
  };
}
/** Écarts d'options de film au contrat de la base ([] : la base les accepte). */
function ecartsSql(c: ContratSqlFilm, o: Record<string, unknown>): string[] {
  const e: string[] = [];
  for (const k of Object.keys(o)) if (!c.cles.includes(k)) e.push(`clé « ${k} » refusée par la base`);
  if (o.duree_s !== undefined && !c.duree.includes(String(o.duree_s))) e.push(`duree_s ${String(o.duree_s)}`);
  if (o.ambiance !== undefined && !c.ambiance.includes(String(o.ambiance))) e.push(`ambiance ${String(o.ambiance)}`);
  if (o.format !== undefined && !c.format.includes(String(o.format))) e.push(`format ${String(o.format)}`);
  if (o.qualite !== undefined && !c.qualite.includes(String(o.qualite))) e.push(`qualite ${String(o.qualite)}`);
  for (const k of ['interieurs', 'musique']) if (o[k] !== undefined && typeof o[k] !== 'boolean') e.push(`${k} non booléen`);
  return e;
}

/** Forme d'une valeur JSON (clés et types, récursif sur 2 niveaux) : ce qui fait contrat, pas les valeurs. */
function forme(v: unknown, prof = 0): unknown {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  if (typeof v !== 'object') return typeof v;
  if (prof >= 2) return 'object';
  return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, forme((v as any)[k], prof + 1)]));
}
function fixture(nom: string, valeur: unknown): void {
  const url = new URL(DOSSIER_FX + nom, RACINE);
  if (ECRIRE) { writeFileSync(url, JSON.stringify(valeur, null, 2) + '\n'); return; }
  na.ok(existsSync(url), `fixture ${nom} absente : FILM_ESSAI_1_ECRIRE=1 pour l'écrire`);
  na.deepStrictEqual(forme(valeur), forme(JSON.parse(readFileSync(url, 'utf8'))), `${nom} : la forme de la commande a changé — régénérer les fixtures ET relancer le test du worker (Studio)`);
}
function lireFixture(nom: string): any | null {
  const url = new URL(DOSSIER_FX + nom, RACINE);
  return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null;
}

/* ─── Base en mémoire du chat (même double que vis46-films-chat.test.ts) ─── */

type Travail = Record<string, any>;
function base() {
  const lignes: (PreparationLue & { ordre: number })[] = [];
  const messages: { texte: string; cree_le: string }[] = [];
  const sortiesModele: unknown[] = [];
  const sortiesFilm: Record<string, unknown>[] = [];
  const travaux: Travail[] = [];
  const urlsDemandees: string[] = [];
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
    typeRenduAutorise: () => Promise.resolve(true),
    statsFile: () => Promise.resolve({ attente: 0, plusAncienneAttente: null, enCours: 0, derniereActivite: null }),
    travauxActifs: (u: string) => Promise.resolve(travaux.filter((t) => t.user_id === u && (t.statut === 'en_attente' || t.statut === 'en_cours')).length),
    travailParDevis: (u: string, d: string) => Promise.resolve(travaux.find((t) => t.user_id === u && t.fiche.devis_id === d) ?? null),
    travail: (u: string, q: { id?: string | null; conversationId?: string | null }) =>
      Promise.resolve(travaux.find((t) => t.user_id === u && (q.id ? t.id === q.id : t.conversation_id === q.conversationId)) ?? null),
    jetonsDevis: () => Promise.resolve([]),
    questionBriefPosee: () => Promise.resolve(true),
    // La base tire l'identifiant ; ici il est FIXE (clé des fixtures). Le serveur force statut et suivi (comme la base).
    insererTravail: (u: string, l: { conversation_id: string; type: string; fiche: Record<string, unknown>; options: Record<string, unknown> }) => {
      const t: Travail = { id: travaux.length ? crypto.randomUUID() : JOB_CHAT, user_id: u, statut: 'en_attente', progression: 0, etape: null, resultat: null, elements_omis: [], erreur: null,
        cree_le: new Date(T0).toISOString(), demarre_le: null, termine_le: null, ...structuredClone(l) };
      travaux.push(t);
      return Promise.resolve(structuredClone(t));
    },
    positionFile: () => Promise.resolve(0),
    urlSigneeRendu: (chemin: string) => { urlsDemandees.push(chemin); return Promise.resolve(`https://signee.invalid/${chemin}`); },
  } as unknown as DepotStudio;
  const depotFilms: DepotFilms = {
    sortiesFilm: () => Promise.resolve([...sortiesFilm].reverse()),
    scenariosMessages: () => Promise.resolve([...messages].reverse().filter((m) => m.texte.includes('```mimmoza-scenario'))),
  };
  const env = (plus: Partial<EnvStudio> = {}): EnvStudio => ({ userId: USER, depot, depotFilms, secret: 's', requete: crypto.randomUUID(), conversationId: CONV, origine: 'https://mimmoza.vercel.app', maintenant: () => T0, ...plus });
  return { depot, depotFilms, env, lignes, messages, sortiesModele, sortiesFilm, travaux, urlsDemandees };
}

/** Parcours du chat jusqu'au clic « Valider et lancer le film » (cas réel VIS-34 : maison hexagonale d'Ascain). */
async function commandeDuChat() {
  const b = base();
  const s = executerOutilDessinerBatiment(structuredClone(FX.dessin), { photoAuTour: false });
  na.equal(s.status, 'ok', s.message);
  b.sortiesModele.push(s);
  const m = (s.data as { modele: ModeleBatiment }).modele;
  const texteModele = messageReproduireModele(m, empreinteModele(m));
  b.messages.push({ texte: texteModele, cree_le: new Date(T0).toISOString() });
  const prep = await executerOutilStudio('studio_preparer_3d', {}, b.env({ batimentCarte: descriptionDuMessage(texteModele), modeleCarte: referenceModeleDuMessage(texteModele) }));
  na.ok(prep && prep.status === 'ok', JSON.stringify(prep?.message));
  const carte = await executerOutilProposerFilm({}, { userId: USER, conversationId: CONV, depot: b.depot, depotFilms: b.depotFilms });
  na.equal(carte.status, 'ok', carte.message);
  b.sortiesFilm.push(carte.data!);
  const scenario = (carte.data!.propositions as ScenarioFilm[])[0];
  const texte = messageScenario('lancer', scenario, 1);
  b.messages.push({ texte, cree_le: new Date(T0 + 60_000).toISOString() });
  const lance = await executerOutilStudio('studio_lancer_rendu', {}, b.env({ scenarioCarte: lireBlocScenario(texte) }));
  return { b, scenario, lance };
}

/* ─── 1. Chat → file ─── */

test('FILM-ESSAI-1 · 1. chat → file : le clic dépose UN travail film en attente, options acceptées par la BASE, scénario transmis', async () => {
  const c = contratSqlFilm();
  na.ok(c.cles.length >= 7 && c.duree.length === 3, `contrat SQL illisible dans ${c.fichier}`);
  const { b, scenario, lance } = await commandeDuChat();
  na.equal(lance?.status, 'ok', lance?.message);
  na.equal(b.travaux.length, 1, 'un seul travail');
  const t = b.travaux[0];
  na.equal(t.type, 'film'); na.equal(t.statut, 'en_attente'); na.equal(t.user_id, USER); na.equal(t.conversation_id, CONV);
  na.deepStrictEqual(ecartsSql(c, t.options), [], `options du chat refusées par ${c.fichier}`);
  na.ok(!('qualite' in t.options) || t.options.qualite === 'finale', 'le clic commande le film FINAL (jamais un aperçu)');
  na.equal(empreinteScenario(t.options.scenario as ScenarioFilm), empreinteScenario(scenario), 'options.scenario = le scénario de la carte');
  na.equal(empreinteScenario(t.fiche.scenario_film as ScenarioFilm), empreinteScenario(scenario), 'fiche.scenario_film = le même (repli VIS-47)');
  // Bornes SQL du scénario (_studio_scenario_film_valide) : mêmes règles que le dépôt serveur des missions.
  const v = validerOptionsFilmMission(t.options);
  na.ok(v.ok, v.ok ? '' : v.erreur);
  fixture('commande-chat.json', { id: t.id, user_id: t.user_id, conversation_id: t.conversation_id, type: t.type, statut: t.statut, fiche: t.fiche, options: t.options });
});

test('FILM-ESSAI-1 · 1b. contrat des options de MISSION ⊂ contrat de la base (aucune clé que la base refuserait)', () => {
  const c = contratSqlFilm();
  na.deepStrictEqual(CLES_FILM_MISSION.filter((k) => !c.cles.includes(k)), [], `CLES_FILM_MISSION hors de ${c.fichier}`);
});

/* ─── 2. Worker → site (chat) ─── */

test('FILM-ESSAI-1 · 2. résultat du VRAI worker (fixture du Studio) : chemins déposés, lus par la carte de suivi et par studio_etat_rendu', async () => {
  const w = lireFixture('resultat-worker-chat.json');
  na.ok(w, 'resultat-worker-chat.json absente : lancer le test du Studio tests/worker/filmEssai1Contrat.test.ts avec FILM_ESSAI_1_ECRIRE=1 et recopier');
  const cmd = lireFixture('commande-chat.json');
  na.equal(w.job.id, cmd.id, 'le worker a traité LA commande du site'); na.equal(w.job.user_id, cmd.user_id);
  na.equal(w.issue, 'termine'); na.equal(w.travail.statut, 'termine');
  na.equal(w.options_lues.scenarioSource, 'options', 'le worker a lu le scénario dans options.scenario');
  na.equal(w.options_lues.empreinte, empreinteScenario(cmd.options.scenario), 'le worker filme le scénario de la carte');
  const r = w.travail.resultat;
  const dossier = `${cmd.user_id}/${cmd.id}/`;
  na.equal(r.video_path, `${dossier}film.mp4`);
  // Politique studio_rendus_select_proprietaire : 1er dossier = auth.uid() ; tout chemin du résultat a été DÉPOSÉ.
  for (const k of ['video_path', 'poster_path', 'video_4k_path']) {
    if (typeof r[k] !== 'string') continue;
    na.equal(r[k].split('/')[0], cmd.user_id, `${k} hors du dossier du propriétaire`);
    na.ok(w.depots.some((d: any) => d.bucket === 'studio-rendus' && d.chemin === r[k]), `${k} = ${r[k]} jamais déposé`);
  }
  for (const d of w.depots) na.ok(['video/mp4', 'image/jpeg'].includes(d.type), `type ${d.type} refusé par le seau studio-rendus`);
  // Carte de suivi du chat (navigateur, temps réel) : lecture du résultat.
  const lu = lireTravail({ ...cmd, ...w.travail, id: cmd.id, type: 'film' });
  na.ok(lu && lu.resultat && 'video_path' in lu.resultat, 'carte de suivi : résultat illisible');
  na.equal((lu!.resultat as any).video_path, r.video_path);
  // Outil studio_etat_rendu (« où en est mon film ? ») : URL signées des chemins déposés.
  const b = base();
  b.travaux.push({ ...cmd, ...w.travail, id: cmd.id, user_id: cmd.user_id, conversation_id: cmd.conversation_id, type: 'film', cree_le: new Date(T0).toISOString() });
  const e = await executerOutilStudio('studio_etat_rendu', { job_id: cmd.id }, b.env());
  na.equal(e?.status, 'ok', e?.message);
  na.ok(b.urlsDemandees.includes(r.video_path), 'URL signée de la vidéo demandée');
  if (typeof r.poster_path === 'string') na.ok(b.urlsDemandees.includes(r.poster_path), 'URL signée de l’affiche demandée');
});

/* ─── 3. Film PAYANT de la mission (M15) : dépôt serveur → worker → livraison ─── */

const A = USER;
const M = '00000000-0000-4000-8000-0000000fe115';
const CONC = '00000000-0000-4000-8000-0000000fecc1';
const REF = `${A}/${CONC}/modele-v3.mstudio.json`;
const CLE = 'mc-film-essai-1';

function mission() {
  const t: Tables = {
    agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: { mission_pont: { conceptionId: CONC } } }],
    agent_conceptions: [{ id: CONC, user_id: A }],
    agent_conception_versions: [{ user_id: A, conception_id: CONC, n: 3, modele_ref: REF }],
    studio_jobs: [],
  };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, ex: executeurFilm({ db, identite }) };
}
async function contexteFilm(sc: ScenarioFilm, n?: number): Promise<ContexteExecution> {
  const prealable = await prealableFilm({ saisies: { film_scenario: { empreinte: empreinteScenario(sc), scenario: sc, conception_id: CONC, ...(n ? { version_n: n } : {}) } } } as never);
  return { ligne: { code: 'M15' } as never, livres: new Map(), montrerPartiel: () => Promise.reject(new Error('jamais de partiel pour le film')), prealable } as ContexteExecution;
}

test('FILM-ESSAI-1 · 3a. mission M15 : le dépôt serveur écrit une ligne que la BASE accepte et que le worker sait lire (conception + scénario)', async () => {
  const c = contratSqlFilm();
  const sc = scenarioEssai();
  const { t, ex } = mission();
  const { travailId } = await ex.enfiler(await contexteFilm(sc, 3), 'cle-essai-film-1');
  na.equal(t.studio_jobs.length, 1);
  const j = t.studio_jobs[0] as Travail;
  na.equal(j.id, travailId); na.equal(j.type, 'film'); na.equal(j.statut, 'en_attente');
  na.deepStrictEqual(ecartsSql(c, j.options), [], `options de mission refusées par ${c.fichier}`);
  na.deepStrictEqual(j.fiche.conception, { conception_id: CONC, n: 3, modele_ref: REF }, 'maquette à filmer = version choisie au devis');
  na.equal(empreinteScenario(j.options.scenario as ScenarioFilm), empreinteScenario(sc));
  fixture('commande-mission.json', { id: j.id, user_id: j.user_id, conversation_id: j.conversation_id, type: j.type, statut: j.statut, fiche: j.fiche, options: j.options });
});

test('FILM-ESSAI-1 · 3b. mission M15 : le résultat du VRAI worker est livré (MP4 final, affiche) et affiché dans le rapport de mission', async () => {
  const w = lireFixture('resultat-worker-mission.json');
  na.ok(w, 'resultat-worker-mission.json absente : lancer le test du Studio avec FILM_ESSAI_1_ECRIRE=1 et recopier');
  const cmd = lireFixture('commande-mission.json');
  na.equal(w.job.id, cmd.id); na.equal(w.issue, 'termine');
  const f = filmFinalDuTravail(w.travail.resultat, cmd.user_id, cmd.id);
  na.ok(f.ok, f.ok ? '' : f.raison);
  // Exécutant réel : lire (le travail du worker) puis finaliser → bloc vidéo + données lues par le rapport.
  const { t, ex } = mission();
  t.studio_jobs.push({ ...cmd, ...w.travail, id: cmd.id, user_id: cmd.user_id, type: 'film', options: cmd.options, maj_le: new Date(T0).toISOString() });
  const etat = await ex.lire(cmd.id);
  na.equal(etat?.statut, 'termine');
  const res = await ex.finaliser(etat!.resultat ?? {}, await contexteFilm(scenarioEssai(), 3));
  const video = res.blocs.find((x: any) => x.type === 'video') as any;
  na.equal(video.media.seau, 'studio-rendus'); na.equal(video.media.chemin, w.travail.resultat.video_path);
  na.ok(w.depots.some((d: any) => d.chemin === video.media.chemin), 'le MP4 livré a bien été déposé par le worker');
  const vue = vueFilmMission({ statut: 'livre', raison: null, jetons_rembourses: 0 }, { resultat: { donnees: res.donnees } });
  na.equal(vue.etat, 'livre');
  na.equal((vue as any).video, w.travail.resultat.video_path);
});
