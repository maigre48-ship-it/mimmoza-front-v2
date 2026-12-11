// supabase/functions/_shared/mission-file/pi6VersionM07.test.ts
// =============================================================================
// PARCOURS-INTEGRATION-6 — EXÉCUTION de « Maquette produite par M07 (à venir) » : M14 et M15 attendent M07, puis rendent
// la version de l'Atelier 3D que M07 a écrite (etat.mission_pont.versionAtelier, PONT-M07-ATELIER-1) — la MÊME pour les
// deux (D-FPA-3) ; refus d'écriture de la version → M14 / M15 remboursés avec la raison ; attente bornée (AttenteAmont).
// Données : chaîne Ascain AP0350 et moteur SIMULÉ de pontM07Atelier.test.ts (sorties réelles figées, texte Studio SIMULÉ) ;
// file du Studio (worker de rendu) SIMULÉE en mémoire. Aucun réseau, base ni modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test supabase/functions/_shared/mission-file/pi6VersionM07.test.ts
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { grilleActive, grilleH } from '../billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PanneModule, PortFacturationMemoire, type ContexteExecution, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import type { Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import type { PortStudioServeur, TravailStudioLu } from '../rendu/fileStudioServeur.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Journal, type Tables } from './__outils__/tablesFictives.ts';
import { scenarioEssai } from './__outils__/filmFictif.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet } from './dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { lirePont } from './pontProjet.ts';
import { AttenteAmont, avancerTranche, type DepotPoint, type ExecuteurLong } from './tranche.ts';
import { INTERRUPTEUR_M07_VERSION_ATELIER } from './pontAtelier.ts';
import { ATTENTE_M07_FILM_MS, CLE_SAISIE_FILM, DELAIS_FILM, executeurFilm, lireChoixFilm, prealableFilm } from './filmMission.ts';
import { ATTENTE_M07_IMAGES_MS, executeurImages, lireChoixImages, prealableImages, saisieDesVues } from './imagesMission.ts';
import { VERSION_N_M07, versionDeM07PourRendu } from './versionM07.ts';
import { empreinteScenario } from '../../../../src/lib/studio/scenarioFilm.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const STUDIO_REEL = (JSON.parse(readFileSync(new URL('./__fixtures__/pont-m07-atelier-1/studio-ascain-sans-texte.json', import.meta.url), 'utf8')) as { studio: Record<string, unknown> }).studio;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a7a7';
const CONV = '00000000-0000-4000-8000-00000000c7a7';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b7a7a';
const CLE = 'mc-ascain-pi6-version-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 11, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const BASE: Record<string, string> = {
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
};
const lireAvec = (pont: string | undefined) => (k: string) => (k === INTERRUPTEUR_M07_VERSION_ATELIER ? pont : BASE[k]);
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex');

/** Petit projet Studio SIMULÉ (racine `app` du format) ; le vrai texte du moteur pèse 2,16 Mo. */
const TEXTE_SIMULE = JSON.stringify({ app: 'mimmozia-studio', version: 5, nom: 'Immeuble — 16 logements R+1 (projet SIMULÉ pour le test)' });
/** Résultat du moteur en contrat v2 : sortie figée v1 + `studio` réel (texte simulé, empreinte et taille recalculées). */
function resultatV2(o: { texte?: string; sha256?: string } = {}): Record<string, unknown> {
  const r = JSON.parse(JSON.stringify(MOTEUR_FIGE)) as { donnees: { dossierProjet: Record<string, unknown> } };
  const texte = o.texte ?? TEXTE_SIMULE;
  r.donnees.dossierProjet = { ...r.donnees.dossierProjet, version: 2, studio: { ...STUDIO_REEL, texte, octets: Buffer.byteLength(texte, 'utf8'), sha256: o.sha256 ?? sha(texte) } };
  return r as unknown as Record<string, unknown>;
}

/** Base en mémoire : tables (faux client du dossier), Project Core, stockage, trigger des versions (migration 20261031). */
function monde(o: { couperPontApresVersion?: boolean } = {}) {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [], agent_conception_versions: [] };
  const journal: Journal = { appels: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t, journal);
  const fc = fauxClient(base, A);
  const objets = new Map<string, string>();
  let coupure = o.couperPontApresVersion === true;
  const refus = (error: { code: string; message: string }) => {
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'single', 'maybeSingle', 'eq', 'limit']) q[k] = () => q;
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: null, error }).then(ok);
    return q;
  };
  const db = {
    rpc: tf.rpc,
    from: (n: string) => {
      if (['projects', 'projet_versions', 'projet_jalons'].includes(n)) return fc.from(n);
      const q = tf.from(n) as Record<string, unknown>;
      if (n === 'agent_conception_versions') {
        const inserer = q.insert as (v: Record<string, unknown>) => unknown;
        q.insert = (v: Record<string, unknown>) => {
          // Trigger _agent_conception_versions_proteger / _apres : propriétaire, n = dernier + 1, version_courante.
          const c = t.agent_conceptions.find((x) => x.id === v.conception_id);
          if (!c || c.user_id !== v.user_id) return refus({ code: '42501', message: 'Conception introuvable.' });
          const dernier = Math.max(0, ...t.agent_conception_versions.filter((x) => x.conception_id === v.conception_id).map((x) => Number(x.n)));
          if (v.n !== dernier + 1) return refus({ code: '23505', message: `Numéro de version attendu : ${dernier + 1}` });
          const ref = String(v.modele_ref);
          assert.match(ref, new RegExp(`^${A}/${String(v.conception_id)}/modele-v${String(v.n)}(-[a-f0-9]{8})?\\.mstudio\\.json$`), 'contrainte modele_ref_check');
          assert.ok(['generation', 'modification_clic', 'modification_texte', 'plan_relu'].includes(String(v.origine)), 'contrainte origine');
          c.version_courante = Math.max(Number(c.version_courante ?? 0), Number(v.n));
          return inserer({ ...v, cree_le: new Date(T0 + Number(v.n)).toISOString() });
        };
      }
      if (n === 'agent_missions' && coupure && t.agent_conception_versions.length > 0) {
        // Coupure SIMULÉE entre l'insertion de la version et l'écriture du pont (une fois).
        const maj = q.update as (v: Record<string, unknown>) => unknown;
        q.update = (v: Record<string, unknown>) => { if (JSON.stringify(v).includes('versionAtelier')) { coupure = false; throw new Error('coupure simulée du serveur'); } return maj(v); };
      }
      return q;
    },
    storage: {
      from: (seau: string) => ({
        upload: async (chemin: string, corps: Blob, opt: { upsert: boolean }) => {
          journal.appels.push(`storage.${seau}.upload`);
          const cle = `${seau}/${chemin}`;
          if (objets.has(cle) && !opt.upsert) return { error: { statusCode: '409', message: 'The resource already exists' } };
          objets.set(cle, await corps.text());
          return { error: null };
        },
      }),
    },
  } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, db, identite, objets, journal };
}

function rejeu(): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : (d[code] ?? {}),
    } satisfies ResultatModule);
  }
  return ex;
}

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string): Promise<void> { this.json = json; return Promise.resolve(); }
}


type Obj = Record<string, unknown>;
/** File du Studio SIMULÉE (worker de rendu) : dépôts idempotents par clé, versions relues dans les tables en mémoire. */
function studio(t: Tables) {
  const jobs: (TravailStudioLu & { type: string; cle: string; conception: Obj; user_id: string })[] = [];
  const derniere: string[] = [];
  const deposer = (type: string) => (d: { conception: { conception_id: string; n: number; modele_ref: string }; options: unknown; cle: string }) => {
    const deja = jobs.find((j) => j.cle === d.cle);
    if (deja) return Promise.resolve({ deja: true, job: deja });
    const job = { id: `00000000-0000-4000-8000-0000000006${String(jobs.length + 10).padStart(2, '0')}`, type, cle: d.cle, user_id: A, statut: 'en_attente' as const, conception: { ...d.conception }, options: d.options as Obj, maj_le: null };
    jobs.push(job as never);
    return Promise.resolve({ deja: false, job: job as never });
  };
  const port: PortStudioServeur = {
    derniereVersion: (c) => { derniere.push(c); return Promise.resolve(null); },
    versionEnregistree: (c, n) => {
      const v = t.agent_conception_versions.find((x) => x.conception_id === c && Number(x.n) === n && x.user_id === A);
      return Promise.resolve(v ? { conception_id: c, n, modele_ref: String(v.modele_ref) } : null);
    },
    deposerFilm: deposer('film'),
    deposerImages: deposer('image'),
    lire: (id) => Promise.resolve((jobs.find((j) => j.id === id) as TravailStudioLu | undefined) ?? null),
    annuler: () => Promise.resolve(false),
  };
  /** Le worker SIMULÉ finit tous les travaux en définition finale. */
  const finir = () => {
    for (const j of jobs as unknown as Obj[]) {
      const base = `${A}/${String(j.id)}`;
      j.statut = 'termine';
      j.resultat = j.type === 'film'
        ? { video_path: `${base}/film.mp4`, poster_path: `${base}/poster.jpg`, duree_s: 60, avertissements: [] }
        : { qualite: 'finale', images: [{ vue: 'trois_quarts_gauche', jpeg_path: `${base}/trois_quarts_gauche.jpg` }] };
    }
  };
  return { jobs, port, finir, derniere };
}

const SEL_RENDU: CodeModule[] = [...SEL, 'M14', 'M15'];
const SCENARIO = scenarioEssai();
const SAISIES_M07 = {
  [CLE_SAISIE_FILM]: { empreinte: empreinteScenario(SCENARIO), scenario: SCENARIO, version_n: VERSION_N_M07 },
  ...saisieDesVues(['trois_quarts_gauche'], null, VERSION_N_M07),
};

/** Mission NEUVE M07 + M14 + M15 (grille 2026-12-h, celle qui vend les trois ensemble) avec le choix « M07 (à venir) ». */
async function chaineRendu(o: { resultat: Record<string, unknown>; pont?: string }) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL_RENDU, { maintenant: T0, grille: grilleH(), quantites: { M14: 1 } });
  assert.deepEqual(devis.erreurs, []);
  assert.deepEqual(devis.lignes.map((l) => l.code).filter((c) => ['M07', 'M14', 'M15'].includes(c)), ['M07', 'M14', 'M15']);
  const validation: ValidationMission = { missionId: CLE, selection: devis.lignes.map((l) => l.code), totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(50_000, horloge);
  const depot = new DepotMemoire();
  const s = studio(w.t);
  const longs = {
    M07: executeurDossierProjet({ db: w.db, identite: w.identite, lire: lireAvec(o.pont ?? 'actif'), horloge, nouvelUuid: () => PROJET }),
    M14: executeurImages({ db: w.db, identite: w.identite, port: s.port }),
    M15: executeurFilm({ db: w.db, identite: w.identite, port: s.port }),
  };
  const commun = { port, depot, executeurs: rejeu(), longs, prealables: { M07: prealableM07, M14: prealableImages, M15: prealableFilm }, horloge, budgetMs: 3_600_000 };
  const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation }, saisies: SAISIES_M07 });
  const job = w.t.moteur_jobs[0];
  const avantM07 = { statut: r1.rapport.statut, journal: r1.point.journal.join('\n'), jobsStudio: s.jobs.length };
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(o.resultat));
  now = T0 + 120_000;
  const r2 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  const apresM07 = { statut: r2.rapport.statut, journal: r2.point.journal.join('\n'), depots: s.jobs.map((j) => ({ type: j.type, conception: j.conception })) };
  s.finir();
  now = T0 + 240_000;
  const r3 = await avancerTranche({ ...commun, point: (await depot.lire())! });
  return { w, port, s, avantM07, apresM07, r3, pont: await lirePont(w.db, w.identite) };
}

test('choix « M07 » lu dans la saisie : explicite (version_n « m07 »), sans conception ; préalables le transmettent', async () => {
  const f = lireChoixFilm(SAISIES_M07);
  assert.ok(f.ok && f.choix.versionM07 === true && f.choix.conceptionId === null && f.choix.versionN === null);
  const i = lireChoixImages(SAISIES_M07);
  assert.ok(i.ok && i.choix.versionM07 === true);
  assert.deepEqual((SAISIES_M07 as Record<string, unknown>).images_vues, { vues: ['trois_quarts_gauche'], version_n: 'm07' });
  // « m07 » avec une conception, ou une autre chaîne : refusés (jamais interprétés).
  assert.equal(lireChoixFilm({ film_scenario: { ...SAISIES_M07.film_scenario, conception_id: PROJET } }).ok, false);
  assert.equal(lireChoixImages({ images_vues: { vues: ['trois_quarts_gauche'], version_n: 'M07' } }).ok, false);
  const pf = await prealableFilm({ ligne: {} as never, livres: new Map(), saisies: SAISIES_M07 });
  assert.equal((pf as { film: Obj }).film.version_n, 'm07');
  const pi = await prealableImages({ ligne: { quantite: 1 } as never, livres: new Map(), saisies: SAISIES_M07 });
  assert.equal((pi as { images: Obj }).images.version_n, 'm07');
});

test('mission neuve M07 + M14 + M15 : M14 et M15 ATTENDENT M07, puis rendent la version écrite par M07 — la même pour les deux', async () => {
  const x = await chaineRendu({ resultat: resultatV2() });
  // Tranche 1 : M07 dans la file du moteur ; M14 / M15 attendent (rien de déposé, rien de débité).
  assert.equal(x.avantM07.statut, 'a_suivre');
  assert.match(x.avantM07.journal, /M14 : à suivre \(dépend de M07\)/);
  assert.match(x.avantM07.journal, /M15 : à suivre \(dépend de M07\)/);
  assert.equal(x.avantM07.jobsStudio, 0, 'aucun travail de rendu avant la version de M07');
  // Tranche 2 : M07 livré, version écrite (pont) ; M14 et M15 déposés sur CETTE version.
  assert.equal(x.port.etat('M07')?.statut, 'livre');
  const v = x.pont.versionAtelier!;
  assert.ok(v, 'pont.versionAtelier écrit par M07');
  const attendu = { conception_id: v.conceptionId, n: v.n, modele_ref: v.modeleRef };
  assert.deepEqual(x.apresM07.depots, [{ type: 'image', conception: attendu }, { type: 'film', conception: attendu }]);
  assert.deepEqual(x.s.derniere, [], 'jamais « dernière version » : la version de M07, et elle seule');
  // Tranche 3 : livrés et débités.
  assert.equal(x.r3.rapport.statut, 'terminee', x.r3.point.journal.join('\n'));
  assert.equal(x.port.etat('M14')?.statut, 'livre');
  assert.equal(x.port.etat('M15')?.statut, 'livre');
  assert.equal(x.w.t.agent_conception_versions.length, 1, 'une seule version de l’Atelier');
});

test('échec de la version (empreinte fausse → version_atelier_refus) : M07 livré, M14 et M15 REMBOURSÉS avec la raison, rien déposé', async () => {
  const x = await chaineRendu({ resultat: resultatV2({ sha256: 'f'.repeat(64) }) });
  assert.equal(x.port.etat('M07')?.statut, 'livre');
  assert.ok(x.pont.versionAtelierRefus, 'refus noté au pont');
  assert.equal(x.s.jobs.length, 0, 'aucun travail de rendu');
  for (const c of ['M14', 'M15'] as const) {
    const e = x.port.etat(c)!;
    assert.equal(e.jetonsDebites, 0, `${c} : rien débité`);
    assert.ok(e.jetonsRembourses > 0, `${c} : remboursé`);
    assert.match(String(e.raison), /maquette produite par M07 n’a pas pu être enregistrée comme version de l’Atelier 3D/);
    assert.ok(String(e.raison).includes(String(x.pont.versionAtelierRefus).slice(0, 40)), `${c} : raison du refus reprise`);
  }
  assert.equal(x.r3.rapport.statut, 'terminee');
});

test('M07 livré SANS version (moteur v1 ou interrupteur éteint à sa finalisation) : M14 / M15 remboursés, raison dite', async () => {
  for (const o of [{ resultat: MOTEUR_FIGE }, { resultat: resultatV2(), pont: undefined as string | undefined, eteint: true }]) {
    const x = await chaineRendu('eteint' in o ? { resultat: o.resultat, pont: 'non' } : { resultat: o.resultat });
    assert.equal(x.port.etat('M07')?.statut, 'livre');
    assert.equal(x.s.jobs.length, 0);
    for (const c of ['M14', 'M15'] as const) {
      assert.equal(x.port.etat(c)?.jetonsDebites, 0);
      assert.match(String(x.port.etat(c)?.raison), /M07 a été livré sans version de l’Atelier 3D/);
    }
  }
});

test('attente bornée (AttenteAmont) : M07 pas encore livré → attente DITE dans la file ; délai propre au module ; puis tournage ou remboursement', async () => {
  // 1) versionDeM07PourRendu : pont vide et M07 non livré → AttenteAmont au délai du module ; M07 livré sans rien → panne.
  const w = monde();
  const s = studio(w.t);
  const c0 = { livres: new Map() } as unknown as ContexteExecution;
  await assert.rejects(versionDeM07PourRendu({ db: w.db, identite: w.identite, port: s.port, c: c0, module: 'M15', attenteMaxMs: ATTENTE_M07_FILM_MS }),
    (e: unknown) => e instanceof AttenteAmont && e.attenteMaxMs === ATTENTE_M07_FILM_MS && /en attente de la maquette produite par M07/.test(e.message));
  await assert.rejects(versionDeM07PourRendu({ db: w.db, identite: w.identite, port: s.port, c: c0, module: 'M14', attenteMaxMs: ATTENTE_M07_IMAGES_MS }),
    (e: unknown) => e instanceof AttenteAmont && e.attenteMaxMs === ATTENTE_M07_IMAGES_MS);
  const c1 = { livres: new Map([['M07', { blocs: [], artefacts: [], donnees: {} }]]) } as unknown as ContexteExecution;
  await assert.rejects(versionDeM07PourRendu({ db: w.db, identite: w.identite, port: s.port, c: c1, module: 'M15', attenteMaxMs: 1 }), PanneModule);
  // 2) Tranche : module long qui attend son amont (exécutant d'essai, délais du film), puis dépose ; ou dépasse le délai.
  for (const pret of [true, false]) {
    let now = T0;
    let disponible = false;
    const deposes: string[] = [];
    const long: ExecuteurLong = {
      delais: DELAIS_FILM,
      enfiler: (_c, cle) => { if (!disponible) return Promise.reject(new AttenteAmont('en attente de la maquette produite par M07 (essai)', ATTENTE_M07_FILM_MS)); deposes.push(cle); return Promise.resolve({ travailId: 'travail-essai' }); },
      lire: () => Promise.resolve({ statut: 'en_attente' }),
      finaliser: () => Promise.reject(new Error('non appelé')),
    };
    const devis = devisDeSelection(['M01'], { maintenant: T0, grille: grilleActive() });
    const validation: ValidationMission = { missionId: 'mc-pi6-attente', selection: ['M01'], totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
    const port = new PortFacturationMemoire(5000, () => now);
    const depot = new DepotMemoire();
    const commun = { port, depot, executeurs: {}, longs: { M01: long }, horloge: () => now, budgetMs: 3_600_000 };
    const r1 = await avancerTranche({ ...commun, point: nouveauPoint({ cleMission: 'mc-pi6-attente', adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } });
    assert.equal(r1.rapport.statut, 'a_suivre');
    assert.match(r1.point.journal.join('\n'), /M01 : en attente de la maquette produite par M07 \(essai\)/);
    assert.deepEqual(r1.point.modules.M01!.attenteAmont, { depuis: new Date(T0).toISOString(), libelle: 'en attente de la maquette produite par M07 (essai)' });
    assert.equal(port.etat('M01')?.jetonsDebites, 0);
    now = T0 + 3600_000;
    const r2 = await avancerTranche({ ...commun, point: (await depot.lire())! });
    assert.equal(r2.rapport.statut, 'a_suivre');
    assert.equal(r2.point.modules.M01!.attenteAmont!.depuis, new Date(T0).toISOString(), 'début d’attente conservé');
    if (pret) {
      disponible = true;
      now = T0 + 2 * 3600_000;
      const r3 = await avancerTranche({ ...commun, point: (await depot.lire())! });
      assert.equal(r3.rapport.statut, 'a_suivre');
      assert.deepEqual(deposes, ['mission:mc-pi6-attente:M01'], 'dépôt dès que l’amont est prêt');
      assert.equal(r3.point.modules.M01!.travail?.id, 'travail-essai');
    } else {
      now = T0 + ATTENTE_M07_FILM_MS + 60_000;
      const r3 = await avancerTranche({ ...commun, point: (await depot.lire())! });
      assert.equal(r3.rapport.statut, 'terminee');
      const e = port.etat('M01')!;
      assert.equal(e.jetonsDebites, 0);
      assert.match(String(e.raison), /toujours rien après 7 jours, module arrêté et remboursé/);
      assert.deepEqual(deposes, []);
    }
  }
});

test('interrupteur COPILOT_M07_VERSION_ATELIER : seule « actif » écrit la version (rappel), saisie sans « m07 » = règle d’avant', () => {
  assert.equal(lireAvec('actif')(INTERRUPTEUR_M07_VERSION_ATELIER), 'actif');
  const avant = lireChoixFilm({ film_scenario: { empreinte: empreinteScenario(SCENARIO), scenario: SCENARIO } });
  assert.ok(avant.ok);
  assert.equal('versionM07' in avant.choix, false, 'choix d’avant inchangé (aucune clé ajoutée)');
  const avantI = lireChoixImages({ images_vues: { vues: ['trois_quarts_gauche'] } });
  assert.ok(avantI.ok);
  assert.equal('versionM07' in avantI.choix, false);
});
