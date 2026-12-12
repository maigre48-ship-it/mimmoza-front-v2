/* eslint-disable @typescript-eslint/no-explicit-any -- test : lecture libre des sorties JSON et des lignes de studio_jobs */
// =============================================================================
// FILM-M15-QUALITE-1 (12/12/2026) — un film rendu en qualité APERÇU par réglage du worker (WORKER_QUALITE_FILM=apercu)
// n'est JAMAIS livré comme le film final de M15 ni débité ; la qualité réelle est dite dans le chat quand elle est connue.
// Doubles seulement : résultats RÉELS du worker (fixtures film-essai-1), worker simulé, base et facturation en mémoire.
// Aucun réseau, aucune base, aucun débit réel, aucun modèle d'IA.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/mission-file/filmM15Qualite1.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { jetonsDepuisEur, prixModuleHT } from '../billing/catalogue.ts';
import { grilleFilm } from '../billing/grille-film.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { Bloc } from '../conversation/blocs.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { saisieFilm, scenarioEssai, workerSimule } from './__outils__/filmFictif.ts';
import { identiteDeMission } from './identite.ts';
import { INTERRUPTEUR_FILM_QUALITE_EXIGEE, executeurFilm, filmFinalDuTravail, filmQualiteExigee, prealableFilm } from './filmMission.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint } from './tranche.ts';
import { definitionDeclaree, libelleDefinition, qualiteFilmPourLeChat, qualiteRenduDeclaree } from '../rendu/qualiteRenduFilm.ts';
import { executerOutilStudio, type DepotStudio, type EnvStudio } from '../../copilot-chat/agent/studio.ts';

globalThis.fetch = (() => { throw new Error('RÉSEAU INTERDIT EN TEST'); }) as typeof fetch;

const RACINE = new URL('../../../../', import.meta.url);
const lireFichier = (chemin: string) => readFileSync(new URL(chemin, RACINE), 'utf8');
const fixture = (nom: string) => JSON.parse(lireFichier(`src/lib/studio/__fixtures__/film-essai-1/${nom}`));
/** Résultat RÉEL du worker sur la commande de mission (FILM-ESSAI-1) : worker d'avant, sans `qualite_rendu`. */
const RES_MISSION: Record<string, unknown> = fixture('resultat-worker-mission.json').travail.resultat;
const RES_CHAT: Record<string, unknown> = fixture('resultat-worker-chat.json').travail.resultat;
/** Ce que le worker corrigé écrira en plus (FILM-M15-QUALITE-1-worker-PROPOSE.diff). */
const DECLARE_FINALE = { qualite_rendu: 'finale', video_largeur: 1920, video_hauteur: 1080, video_taille_mo: 38.4 };
const DECLARE_APERCU = { qualite_rendu: 'apercu', video_largeur: 1280, video_hauteur: 720, video_taille_mo: 6.2 };

const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a0f1';
const CONV = '00000000-0000-4000-8000-00000000c0f1';
const CONC = '00000000-0000-4000-8000-00000000ccf1';
const REF = `${A}/${CONC}/modele-v2.mstudio.json`;
const CLE = 'mc-film-qualite-1';
const ADRESSE = '1 rue FICTIVE, 00000 Essai (test FILM-M15-QUALITE-1)';
const T0 = Date.UTC(2026, 11, 12, 9, 0, 0);
const H = 3600_000;
const SEL: CodeModule[] = ['M01', 'M03', 'M05', 'M06', 'M07', 'M15'];
const SC = scenarioEssai();
const PRIX_M15 = jetonsDepuisEur(prixModuleHT(grilleFilm().modules.find((m) => m.code === 'M15')!));
const allume = (k: string) => (k === INTERRUPTEUR_FILM_QUALITE_EXIGEE ? 'actif' : undefined);
const eteint = (_k: string) => undefined;

/** Chemins de la fixture réécrits dans le dossier du travail de CE test (le reste du résultat est celui du vrai worker). */
const dansLeTravail = (r: Record<string, unknown>, userId: string, jobId: string, plus: Record<string, unknown> = {}) => {
  const base = `${userId}/${jobId}`;
  return { ...r, video_path: `${base}/film.mp4`, poster_path: `${base}/poster.jpg`, ...plus };
};

function amont(): Executeurs {
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M05', 'M06', 'M07'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({ blocs: [{ type: 'texte', markdown: `Module fictif ${code} (test)` } as Bloc], artefacts: [`test:${code}`], donnees: { fictif: code } } satisfies ResultatModule);
  }
  return ex;
}
class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}

/** Mission M15 complète (même montage que filmMission.test.ts), exécutant RÉEL avec la lecture des interrupteurs donnée. */
function mission(lire: (k: string) => string | undefined) {
  const t: Tables = {
    agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: { mission_pont: { conceptionId: CONC } } }],
    agent_conceptions: [{ id: CONC, user_id: A }],
    agent_conception_versions: [{ user_id: A, conception_id: CONC, n: 2, modele_ref: REF }],
    studio_jobs: [],
  };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleFilm() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(100_000, horloge);
  const depot = new DepotMemoire();
  const commun = { port, depot, executeurs: amont(), longs: { M15: executeurFilm({ db, identite, lire }) }, prealables: { M15: prealableFilm }, horloge, budgetMs: 3_600_000 };
  const worker = workerSimule(t.studio_jobs, horloge);
  return {
    t, port,
    /** Le worker termine le film avec le résultat RÉEL de la fixture (+ `plus`). */
    terminer(plus: Record<string, unknown> = {}) {
      const j = worker.prendre();
      worker.terminer();
      j.resultat = dansLeTravail(RES_MISSION, String(j.user_id), String(j.id), plus);
    },
    avancer: (n: number) => { now = n; },
    lancer: () => avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0, saisies: saisieFilm(SC) }), lancement: { validation } }),
    reprendre: async () => avancerTranche({ ...commun, point: (await depot.lire())! }),
  };
}
const nb = (port: PortFacturationMemoire, op: string, code: CodeModule) => port.operations.filter((x) => x.op === op && x.code === code).length;
const ligne = (r: any, code: string) => r.rapport.bilan!.lignes.find((y: any) => y.code === code) as { jetonsDebites: number; jetonsRembourses: number; raison: string | null; statut: string };

async function jusquAuFilm(lire: (k: string) => string | undefined, plus: Record<string, unknown> = {}) {
  const x = mission(lire);
  await x.lancer();
  x.terminer(plus);
  x.avancer(T0 + H);
  const r = await x.reprendre();
  return { x, r };
}
function rembourseEnEntier(x: ReturnType<typeof mission>, r: any, motif: RegExp) {
  assert.equal(r.rapport.statut, 'terminee');
  const l = ligne(r, 'M15');
  assert.equal(nb(x.port, 'debiter', 'M15'), 0, 'rien n’est débité');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, PRIX_M15, 'remboursé EN ENTIER (149 € de la grille du devis)');
  assert.match(String(l.raison), motif);
  assert.equal(nb(x.port, 'marquerVisible', 'M15'), 0, 'panne AVANT le premier affichage');
  assert.equal(r.point.emissions.filter((e: any) => e.code === 'M15').length, 0, 'rien de montré');
}

/* ─── 1. Lecture pure ─── */

test('FILM-M15-QUALITE-1 · 1. qualité et définition déclarées, lues sans confiance', () => {
  assert.equal(qualiteRenduDeclaree(RES_MISSION), 'non_indiquee', 'le worker d’aujourd’hui ne déclare rien');
  assert.equal(qualiteRenduDeclaree({ qualite_rendu: 'finale' }), 'finale');
  assert.equal(qualiteRenduDeclaree({ qualite_rendu: 'apercu' }), 'apercu');
  for (const v of ['FINALE', '4k', 1, null, true]) assert.equal(qualiteRenduDeclaree({ qualite_rendu: v }), 'non_indiquee', String(v));
  assert.equal(qualiteRenduDeclaree(null), 'non_indiquee');
  assert.deepEqual(definitionDeclaree(DECLARE_FINALE), { largeur: 1920, hauteur: 1080, tailleMo: 38.4 });
  assert.deepEqual(definitionDeclaree({ video_largeur: 1080, video_hauteur: 1920 }), { largeur: 1080, hauteur: 1920, tailleMo: null });
  assert.equal(definitionDeclaree({ video_largeur: 1920.5, video_hauteur: 1080 }), null);
  assert.equal(definitionDeclaree({ video_largeur: '1920', video_hauteur: 1080 }), null);
  assert.equal(definitionDeclaree(RES_MISSION), null);
  assert.equal(libelleDefinition({ largeur: 1920, hauteur: 1080, tailleMo: 38.4 }), '1920 × 1080 px, 1080p, 38,4 Mo');
  assert.equal(libelleDefinition({ largeur: 2160, hauteur: 3840, tailleMo: null }), '2160 × 3840 px, 4K');
  assert.equal(libelleDefinition({ largeur: 1280, hauteur: 720, tailleMo: 6.2 }), '1280 × 720 px, 720p, 6,2 Mo');
});

test('FILM-M15-QUALITE-1 · 2. interrupteur COPILOT_FILM_QUALITE_EXIGEE : seule la valeur exacte « actif » l’allume', () => {
  assert.equal(INTERRUPTEUR_FILM_QUALITE_EXIGEE, 'COPILOT_FILM_QUALITE_EXIGEE');
  assert.equal(filmQualiteExigee(eteint), false);
  assert.equal(filmQualiteExigee(allume), true);
  for (const v of ['Actif', 'actif ', '1', 'true', 'oui']) assert.equal(filmQualiteExigee(() => v), false, v);
});

test('FILM-M15-QUALITE-1 · 3. filmFinalDuTravail : « apercu » déclaré toujours refusé ; non déclarée refusée seulement allumé', () => {
  const U = '0d6f1a2b-0000-4000-8000-000000000001', J = '00000000-0000-4000-8000-000000000001';
  // Résultat RÉEL du worker (fixture film-essai-1), tel quel : livré éteint, comme aujourd'hui.
  const tel = filmFinalDuTravail(RES_MISSION, U, J);
  assert.ok(tel.ok && tel.qualiteRendu === 'non_indiquee' && tel.definition === null);
  assert.equal(filmFinalDuTravail(RES_MISSION, U, J, { exigerQualite: false }).ok, true);
  const exige = filmFinalDuTravail(RES_MISSION, U, J, { exigerQualite: true });
  assert.ok(!exige.ok);
  assert.match(exige.raison, /n’a pas indiqué la qualité du film rendu/);
  for (const exigerQualite of [false, true]) {
    const ap = filmFinalDuTravail({ ...RES_MISSION, ...DECLARE_APERCU }, U, J, { exigerQualite });
    assert.ok(!ap.ok, `apercu refusé (exigerQualite=${exigerQualite})`);
    assert.match(ap.raison, /qualité APERÇU \(basse définition, réglage de la machine\), pas le film final/);
    const fin = filmFinalDuTravail({ ...RES_MISSION, ...DECLARE_FINALE }, U, J, { exigerQualite });
    assert.ok(fin.ok && fin.qualiteRendu === 'finale');
    assert.deepEqual(fin.definition, { largeur: 1920, hauteur: 1080, tailleMo: 38.4 });
  }
  // Valeur inconnue : « non indiquée » — livrée éteint, refusée allumé.
  assert.ok(filmFinalDuTravail({ ...RES_MISSION, qualite_rendu: 'brouillon' }, U, J).ok);
  assert.ok(!filmFinalDuTravail({ ...RES_MISSION, qualite_rendu: 'brouillon' }, U, J, { exigerQualite: true }).ok);
  // L'aperçu DEMANDÉ (`qualite: 'apercu'`) reste refusé avec la phrase d'avant.
  const dem = filmFinalDuTravail({ ...RES_MISSION, qualite: 'apercu', qualite_rendu: 'apercu' }, U, J);
  assert.ok(!dem.ok && /APERÇU, pas le film final/.test(dem.raison));
});

/* ─── 2. Mission M15 complète (avancerTranche, facturation en mémoire) ─── */

test('FILM-M15-QUALITE-1 · 4. M15, worker réglé « apercu » (qualite_rendu déclaré) : panne motivée → remboursé en entier, rien de montré (éteint ET allumé)', async () => {
  for (const lire of [eteint, allume]) {
    const { x, r } = await jusquAuFilm(lire, DECLARE_APERCU);
    rembourseEnEntier(x, r, /qualité APERÇU \(basse définition, réglage de la machine\), pas le film final/);
  }
});

test('FILM-M15-QUALITE-1 · 5. M15, interrupteur ÉTEINT, worker d’aujourd’hui (fixture réelle) : livré et débité comme avant ; qualité réelle « non_indiquee »', async () => {
  const { x, r } = await jusquAuFilm(eteint);
  assert.equal(r.rapport.statut, 'terminee');
  assert.equal(x.port.etat('M15')?.statut, 'livre');
  assert.equal(nb(x.port, 'debiter', 'M15'), 1);
  assert.equal(ligne(r, 'M15').jetonsDebites, PRIX_M15);
  const film = (r.point.modules.M15!.resultat!.donnees as any).film;
  assert.equal(film.qualite, 'finale', 'qualité COMMANDÉE (inchangée, lue par le site)');
  assert.equal(film.qualite_rendu, 'non_indiquee', 'la qualité réelle n’est plus présentée comme « finale » d’office');
  assert.ok(!('video_largeur' in film) && !('video_hauteur' in film) && !('video_taille_mo' in film));
});

test('FILM-M15-QUALITE-1 · 6. M15, interrupteur ALLUMÉ, worker d’aujourd’hui (sans qualite_rendu) : refusé → remboursé en entier', async () => {
  const { x, r } = await jusquAuFilm(allume);
  rembourseEnEntier(x, r, /n’a pas indiqué la qualité du film rendu \(machine de rendu à mettre à jour\)/);
});

test('FILM-M15-QUALITE-1 · 7. M15, worker corrigé (qualite_rendu « finale ») : livré, débité une fois, qualité et définition reprises (éteint ET allumé)', async () => {
  for (const lire of [eteint, allume]) {
    const { x, r } = await jusquAuFilm(lire, DECLARE_FINALE);
    assert.equal(x.port.etat('M15')?.statut, 'livre');
    assert.equal(nb(x.port, 'debiter', 'M15'), 1);
    assert.equal(ligne(r, 'M15').jetonsDebites, PRIX_M15, 'prix inchangé');
    const film = (r.point.modules.M15!.resultat!.donnees as any).film;
    assert.equal(film.qualite, 'finale');
    assert.equal(film.qualite_rendu, 'finale');
    assert.deepEqual([film.video_largeur, film.video_hauteur, film.video_taille_mo], [1920, 1080, 38.4]);
  }
});

test('FILM-M15-QUALITE-1 · 8. branchement : les deux chemins de mission-fond.ts passent la lecture des interrupteurs à l’exécutant du film', () => {
  const src = lireFichier('supabase/functions/copilot-chat/agent/mission-fond.ts');
  assert.equal((src.match(/executeurFilm\(\{[^}]*\}\)/g) ?? []).length, 2);
  assert.ok(src.includes('executeurFilm({ db: d.db, identite: id, lire: d.lire })'), 'route planifiée');
  assert.ok(src.includes('executeurFilm({ db: o.admin(), identite, lire: o.lire })'), 'reprise dans le chat');
});

/* ─── 3. Chemin direct du chat (studio_etat_rendu, sans débit) : jamais de refus, qualité dite si connue ─── */

const USER = '0d6f1a2b-0000-4000-8000-000000000001';
const JOB_CHAT = '0fe10000-0000-4000-8000-00000000c4a7';
async function etatDuChat(resultat: Record<string, unknown>) {
  const travail = { id: JOB_CHAT, user_id: USER, conversation_id: CONV, type: 'film', statut: 'termine', progression: 100, etape: 'Envoi du film', resultat,
    elements_omis: [], erreur: null, cree_le: new Date(T0).toISOString(), demarre_le: new Date(T0).toISOString(), termine_le: new Date(T0 + H).toISOString() };
  const depot = {
    travail: (u: string) => Promise.resolve(u === USER ? structuredClone(travail) : null),
    urlSigneeRendu: (c: string) => Promise.resolve(`https://signee.invalid/${c}`),
    statsFile: () => Promise.resolve({ attente: 0, plusAncienneAttente: null, enCours: 0, derniereActivite: null }),
    positionFile: () => Promise.resolve(0),
  } as unknown as DepotStudio;
  const env: EnvStudio = { userId: USER, depot, secret: 's', requete: 'r', conversationId: CONV, origine: 'https://mimmoza.vercel.app', maintenant: () => T0 + 2 * H } as EnvStudio;
  return (await executerOutilStudio('studio_etat_rendu', {}, env)) as any;
}

test('FILM-M15-QUALITE-1 · 9. chat, worker d’aujourd’hui (fixture réelle) : sortie sans aucune clé ni phrase de plus', async () => {
  const r = await etatDuChat(RES_CHAT);
  assert.equal(r.status, 'ok');
  assert.ok(!('qualite_rendu' in r.data) && !('definition' in r.data));
  assert.doesNotMatch(r.message, /Qualité du rendu|APERÇU/);
  assert.equal(r.data.liens.video, `https://signee.invalid/${RES_CHAT.video_path}`);
  assert.equal(qualiteFilmPourLeChat(RES_CHAT), null);
});

test('FILM-M15-QUALITE-1 · 10. chat, worker réglé « apercu » : PAS de refus (sans débit), film montré, qualité APERÇU dite clairement', async () => {
  const r = await etatDuChat({ ...RES_CHAT, ...DECLARE_APERCU });
  assert.equal(r.status, 'ok');
  assert.ok(r.data.liens.video, 'le film reste montré dans le chat');
  assert.equal(r.data.qualite_rendu, 'apercu');
  assert.equal(r.data.definition, '1280 × 720 px, 720p, 6,2 Mo');
  assert.match(r.message, /ATTENTION : la machine de rendu déclare avoir rendu ce film en qualité APERÇU \(1280 × 720 px, 720p, 6,2 Mo\) alors que le film final était demandé/);
  assert.match(r.message, /Ce n’est PAS le film final/);
});

test('FILM-M15-QUALITE-1 · 11. chat : film final déclaré → qualité et définition dites ; aperçu DEMANDÉ → dit comme tel', async () => {
  const f = await etatDuChat({ ...RES_CHAT, ...DECLARE_FINALE });
  assert.equal(f.data.qualite_rendu, 'finale');
  assert.match(f.message, /Qualité du rendu déclarée par la machine de rendu : finale \(1920 × 1080 px, 1080p, 38,4 Mo\)\./);
  const d = await etatDuChat({ ...RES_CHAT, qualite: 'apercu', qualite_rendu: 'apercu' });
  assert.equal(d.data.qualite_rendu, 'apercu');
  assert.match(d.message, /aperçu demandé — court, basse définition : ce n’est pas le film final\./);
  assert.doesNotMatch(d.message, /ATTENTION/);
});
