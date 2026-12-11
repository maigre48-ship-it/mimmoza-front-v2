// FILM-MISSION-1 (L3 + L4) — module M15 « Film 60 s » d'une mission à la carte EN TÂCHE DE FOND, sans réseau ni modèle :
//   modules amont (M01 … M07) : exécutants FICTIFS (la chaîne M07 réelle est couverte par missionM07.test.ts) ;
//   M15 : VRAI exécutant long (filmMission.ts) + VRAI dépôt serveur (rendu/fileStudioServeur.ts) sur un faux client en
//   mémoire ; WORKER SIMULÉ (__outils__/filmFictif.ts) qui joue les transitions du vrai worker sur `studio_jobs` ;
//   facturation : port en mémoire (mêmes règles que les RPC MC-0). Grille candidate 2026-12-f (prix inchangés).
// Vérifié : chaîne complète, débit UNIQUE au MP4 final, l'aperçu ne compte jamais, 7 jours → remboursé (travail retiré),
// « en cours » sans nouvelles 24 h → remboursé, échec du worker → remboursé avec la raison, préalables manquants →
// remboursé sans rien déposer.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/filmMission.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../billing/catalogue.ts';
import { VERSION_GRILLE_FILM, grilleFilm } from '../billing/grille-film.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { saisieFilm, scenarioEssai, workerSimule } from './__outils__/filmFictif.ts';
import { identiteDeMission } from './identite.ts';
import { DELAIS_FILM, cheminDuClientFilm, executeurFilm, filmFinalDuTravail, lireChoixFilm, prealableFilm } from './filmMission.ts';
import { cheminDuClient } from '../rendu/executeurs.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint, type ExecuteurLong } from './tranche.ts';
import { blocsDeLIssue } from './fond.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a015';
const CONV = '00000000-0000-4000-8000-00000000c015';
const CONC = '00000000-0000-4000-8000-00000000cc15';
const REF = `${A}/${CONC}/modele-v2.mstudio.json`;
const CLE = 'mc-film-essai';
const ADRESSE = '1 rue FICTIVE, 00000 Essai (test FILM-MISSION-1)';
const T0 = Date.UTC(2026, 11, 10, 9, 0, 0);
const H = 3600_000, J = 24 * H;
const SEL: CodeModule[] = ['M01', 'M03', 'M05', 'M06', 'M07', 'M15'];
const SC = scenarioEssai();
// DÉCISION ALBÉ 11/12 : film 149 € (PARCOURS-INTEGRATION-7) — la grille active (production 2026-12-c) vend M15 à 149 € ;
// la grille 2026-12-f, FIGÉE sur 2026-12-b, le garde à 1 490 € (ses devis déjà émis se relisent à l'identique). Le prix
// débité par cette chaîne est celui de la grille du devis (2026-12-f) ; en production, le film se vendra dans 2026-12-h
// (149 €) : COPILOT_MISSION_FILM ne s'allume qu'avec 2026-12-h active (PARCOURS-INTEGRATION-7-journal.md, D-PI7-2).
const PRIX_M15 = jetonsDepuisEur(prixModuleHT(grilleFilm().modules.find((m) => m.code === 'M15')!));
const PRIX_M15_PRODUCTION = jetonsDepuisEur(prixModuleHT(moduleMission('M15')!));

/** Modules amont FICTIFS (texte + données minimales) : la mission ne dépend que de leur livraison. */
function amont(): Executeurs {
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M05', 'M06', 'M07'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({ blocs: [{ type: 'texte', markdown: `Module fictif ${code} (test)` } as Bloc], artefacts: [`test:${code}`], donnees: { fictif: code } } satisfies ResultatModule);
  }
  return ex;
}

class DepotMemoire implements DepotPoint {
  json: string | null = null;
  couperApres: ((p: PointMission) => boolean) | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string, p: PointMission): Promise<void> {
    this.json = json;
    if (this.couperApres?.(p)) { this.couperApres = null; return new Promise<never>(() => {}); }
    return Promise.resolve();
  }
}

function mission(o: { saisies?: Record<string, unknown> | null; sansVersion?: boolean; sansConception?: boolean } = {}) {
  const t: Tables = {
    agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: o.sansConception ? {} : { mission_pont: { conceptionId: CONC } } }],
    agent_conceptions: [{ id: CONC, user_id: A }],
    agent_conception_versions: o.sansVersion ? [] : [{ user_id: A, conception_id: CONC, n: 2, modele_ref: REF }],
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
  const vrai = executeurFilm({ db, identite });
  const compte = { enfiler: 0, finaliser: 0, abandonner: 0 };
  const long: ExecuteurLong = {
    delais: vrai.delais,
    enfiler: (c, k) => { compte.enfiler += 1; return vrai.enfiler(c, k); },
    lire: (id) => vrai.lire(id),
    finaliser: (r, c) => { compte.finaliser += 1; return vrai.finaliser(r, c); },
    abandonner: (id, r) => { compte.abandonner += 1; return vrai.abandonner!(id, r); },
  };
  const commun = { port, depot, executeurs: amont(), longs: { M15: long }, prealables: { M15: prealableFilm }, horloge, budgetMs: 3_600_000 };
  const saisies = o.saisies === null ? {} : o.saisies ?? saisieFilm(SC);
  return {
    t, devis, port, depot, compte, worker: workerSimule(t.studio_jobs, horloge),
    avancer: (n: number) => { now = n; },
    lancer: () => avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0, saisies }), lancement: { validation } }),
    reprendre: async () => avancerTranche({ ...commun, point: (await depot.lire())! }),
  };
}
const nb = (port: PortFacturationMemoire, op: string, code?: CodeModule) => port.operations.filter((x) => x.op === op && (code === undefined || x.code === code)).length;
const ligne = (r: { rapport: { bilan: { lignes: readonly { code: string }[] } | null } }, code: string) => r.rapport.bilan!.lignes.find((y) => y.code === code) as unknown as { jetonsDebites: number; jetonsRembourses: number; raison: string | null; statut: string };
function aucunDoubleDebit(port: PortFacturationMemoire) {
  for (const c of SEL) assert.ok(nb(port, 'debiter', c) <= 1, `module ${c} débité ${nb(port, 'debiter', c)} fois`);
}
const partiels = (p: PointMission) => p.emissions.filter((e) => e.code === 'M15' && e.partiel).length;

test('devis 2026-12-f : M15 au prix de la grille 2026-12-f figée (1 490 € HT ; production : 149 €), M07 obligatoire ; scénario du devis lu sans confiance', () => {
  const d = devisDeSelection(['M15'], { maintenant: T0, grille: grilleFilm() });
  assert.equal(d.version_grille, VERSION_GRILLE_FILM);
  assert.deepEqual(d.indisponibles, []);
  const l = d.lignes.find((x) => x.code === 'M15')!;
  assert.equal(l.prix_jetons, PRIX_M15);
  assert.equal(PRIX_M15, 14_900);
  assert.equal(PRIX_M15_PRODUCTION, 1_490, 'DÉCISION ALBÉ 11/12 : film 149 € dans la grille de production');
  assert.ok(d.lignes.some((x) => x.code === 'M07'), 'M07 ajouté (dépendance obligatoire)');
  assert.ok(lireChoixFilm(saisieFilm(SC)).ok);
  assert.ok(!lireChoixFilm({}).ok);
  const autre = { film_scenario: { ...saisieFilm(SC).film_scenario, empreinte: 'sf1-00000000' } };
  assert.match((lireChoixFilm(autre) as { raison: string }).raison, /empreinte différente/);
});

test('chaîne complète, worker SIMULÉ : dépôt → en attente → en cours → MP4 final → bloc vidéo ; M15 débité UNE fois, au livrable', async () => {
  const x = mission();
  const r1 = await x.lancer();
  assert.equal(r1.rapport.statut, 'a_suivre');
  for (const c of ['M01', 'M03', 'M05', 'M06', 'M07'] as CodeModule[]) assert.equal(x.port.etat(c)?.statut, 'livre', c);
  assert.equal(x.port.etat('M15')?.statut, 'en_cours');
  assert.equal(x.t.studio_jobs.length, 1);
  const job = x.t.studio_jobs[0] as Record<string, any>;
  assert.equal(job.user_id, A);
  assert.deepEqual(job.fiche.conception, { conception_id: CONC, n: 2, modele_ref: REF });
  assert.deepEqual(job.options, { duree_s: 60, ambiance: 'jour', format: '16:9', interieurs: true, musique: true, scenario: SC });
  assert.equal(job.fiche.cle_mission, `mission:${CLE}:M15`);
  assert.equal(nb(x.port, 'debiter', 'M15'), 0);

  // PC éteint : rien pris → « en attente de la machine de rendu », aucun second dépôt, rien débité.
  x.avancer(T0 + H);
  const r2 = await x.reprendre();
  assert.equal(r2.point.modules.M15?.travail?.etat, 'attente_moteur');
  assert.match(String(r2.point.modules.M15?.travail?.libelle), /en attente de la machine de rendu — .*remboursement automatique s’il n’est pas livré sous 7 jours/);
  assert.ok(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocsDeLIssue(r2, x.port, CLE).blocs)) }).ok);

  // Le worker prend le travail (le PC s'allume 2 jours plus tard) et avance : progression affichée, RIEN de montré.
  x.avancer(T0 + 2 * J);
  x.worker.prendre();
  x.avancer(T0 + 2 * J + H);
  x.worker.avancer(55, 'Rendu Unreal (plan 2 / 4)');
  const r3 = await x.reprendre();
  assert.equal(r3.point.modules.M15?.travail?.etat, 'en_cours');
  assert.match(String(r3.point.modules.M15?.travail?.libelle), /en cours sur la machine de rendu \(55 % — Rendu Unreal \(plan 2 \/ 4\)\)/);
  assert.equal(nb(x.port, 'marquerVisible', 'M15'), 0);
  assert.equal(partiels(r3.point), 0, 'aucun aperçu ni partie montrée');

  // MP4 final déposé : livré, débité une fois.
  x.avancer(T0 + 2 * J + 3 * H);
  x.worker.terminer({ avertissements: ['Les intérieurs n’ont pas pu être filmés pour ce projet : le film montre l’extérieur uniquement.'] });
  x.avancer(T0 + 2 * J + 3 * H + 60_000);
  const r4 = await x.reprendre();
  assert.equal(r4.rapport.statut, 'terminee');
  assert.equal(x.port.etat('M15')?.statut, 'livre');
  assert.equal(nb(x.port, 'debiter', 'M15'), 1);
  assert.equal(ligne(r4, 'M15').jetonsDebites, PRIX_M15);
  assert.equal(r4.rapport.bilan!.totalDebite, x.devis.total_jetons);
  assert.equal(r4.rapport.bilan!.totalRembourse, 0);
  assert.equal(x.compte.enfiler, 1);
  assert.equal(x.compte.finaliser, 1);
  aucunDoubleDebit(x.port);
  const em = r4.point.emissions.filter((e) => e.code === 'M15');
  assert.equal(em.length, 1);
  assert.equal(em[0].partiel, false);
  const blocs = em[0].blocs as Bloc[];
  assert.deepEqual(blocs.map((b) => b.type), ['video', 'texte']);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  const video = blocs[0] as unknown as { statut: string; media: { seau: string; chemin: string }; affiche: { chemin: string }; origine: { type: string; id: string }; dureeS: number };
  assert.equal(video.statut, 'pret');
  assert.deepEqual(video.media, { seau: 'studio-rendus', chemin: `${A}/${job.id}/film.mp4` });
  assert.equal(video.affiche.chemin, `${A}/${job.id}/poster.jpg`);
  assert.deepEqual(video.origine, { type: 'studio_job', id: job.id });
  assert.equal(video.dureeS, 60);
  assert.match((blocs[1] as { markdown: string }).markdown, /les intérieurs n’ont pas pu être filmés/i);
  const d = r4.point.modules.M15!.resultat!.donnees as { film: Record<string, unknown> };
  assert.equal(d.film.qualite, 'finale');
  assert.equal(d.film.empreinte_scenario, saisieFilm(SC).film_scenario.empreinte);
  assert.ok(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocsDeLIssue(r4, x.port, CLE).blocs)) }).ok);

  // Une tranche de plus (route planifiée) : rien n'est relivré ni redébité.
  x.avancer(T0 + 3 * J);
  const r5 = await x.reprendre();
  assert.equal(nb(x.port, 'debiter', 'M15'), 1);
  assert.equal(x.compte.finaliser, 1);
  assert.equal(r5.rapport.bilan?.totalDebite ?? x.devis.total_jetons, x.devis.total_jetons);
});

test('débit unique : coupure juste après le MP4 (avant le débit) → relivré sans nouveau calcul, débité UNE fois', async () => {
  const x = mission();
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer();
  x.avancer(T0 + H);
  x.depot.couperApres = (p) => !!p.modules.M15?.resultat;
  const coupee = await Promise.race([x.reprendre(), new Promise<'coupee'>((r) => setTimeout(() => r('coupee'), 50))]);
  assert.equal(coupee, 'coupee');
  assert.equal(nb(x.port, 'debiter', 'M15'), 0);
  x.avancer(T0 + 2 * H);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  assert.equal(x.compte.finaliser, 1, 'pas de nouveau calcul');
  assert.equal(nb(x.port, 'debiter', 'M15'), 1);
  aucunDoubleDebit(x.port);
});

test('l’aperçu ne compte jamais : un résultat « apercu » n’est pas livré → M15 remboursé, rien de montré', async () => {
  const x = mission();
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer({ apercu: true });
  x.avancer(T0 + H);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  const l = ligne(r, 'M15');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, PRIX_M15);
  assert.match(String(l.raison), /APERÇU, pas le film final/);
  assert.equal(nb(x.port, 'marquerVisible', 'M15'), 0);
  assert.equal(r.point.emissions.filter((e) => e.code === 'M15').length, 0);
  // Contrôle pur : un film d'un AUTRE travail ou d'un autre client n'est jamais livré.
  assert.equal(filmFinalDuTravail({ video_path: `${A}/autre-job/film.mp4` }, A, 'job-1').ok, false);
  assert.equal(filmFinalDuTravail({ video_path: `00000000-0000-4000-8000-0000000000bb/job-1/film.mp4` }, A, 'job-1').ok, false);
  assert.equal(filmFinalDuTravail({ video_path: `${A}/job-1/../x/film.mp4` }, A, 'job-1').ok, false);
  assert.equal(filmFinalDuTravail({ video_path: `${A}/job-1/film.mp4` }, A, 'job-1').ok, true);
});

test('7 jours écoulés sans film (PC jamais allumé) : M15 arrêté et REMBOURSÉ avec la raison, travail retiré de la file ; 6 j 23 h : on attend encore', async () => {
  const x = mission();
  await x.lancer();
  x.avancer(T0 + 7 * J - H);
  const avant = await x.reprendre();
  assert.equal(avant.rapport.statut, 'a_suivre', '6 j 23 h : toujours en attente');
  assert.equal(x.port.etat('M15')?.statut, 'en_cours');
  x.avancer(T0 + 7 * J + 60_000);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  const l = ligne(r, 'M15');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, PRIX_M15);
  assert.match(String(l.raison), /non livré en 7 jours \(jamais pris par la machine de rendu\) ; travail retiré de la file/);
  assert.equal((x.t.studio_jobs[0] as Record<string, unknown>).statut, 'annule', 'le worker ne le prendra plus');
  assert.equal(r.rapport.bilan!.totalDebite, x.devis.total_jetons - PRIX_M15, 'le reste est dû');
  assert.equal(nb(x.port, 'marquerVisible', 'M15'), 0);
});

test('7 jours écoulés EN COURS (rendu relancé sans fin, nouvelles fraîches) : remboursé aussi — le délai compte depuis le dépôt', async () => {
  const x = mission();
  await x.lancer();
  x.avancer(T0 + 6 * J);
  x.worker.prendre();
  x.avancer(T0 + 7 * J + H);
  x.worker.avancer(80, 'Rendu Unreal');
  const r = await x.reprendre();
  const l = ligne(r, 'M15');
  assert.equal(l.jetonsRembourses, PRIX_M15);
  assert.match(String(l.raison), /non livré en 7 jours \(toujours en cours par la machine de rendu\)/);
});

test('PC coupé en plein rendu et jamais redémarré : « en cours » sans nouvelles plus de 24 h → remboursé ; 23 h : on attend', async () => {
  const x = mission();
  await x.lancer();
  x.avancer(T0 + H);
  x.worker.prendre(); // maj_le = T0 + 1 h, puis plus rien
  x.avancer(T0 + 24 * H);
  const r1 = await x.reprendre();
  assert.equal(r1.rapport.statut, 'a_suivre', '23 h sans nouvelles : encore en cours');
  x.avancer(T0 + 25 * H + 60_000);
  const r = await x.reprendre();
  const l = ligne(r, 'M15');
  assert.equal(l.jetonsRembourses, PRIX_M15);
  assert.match(String(l.raison), /en cours sans nouvelles de la machine de rendu depuis plus de 24 h \(poste coupé et non redémarré \?\) ; travail retiré de la file/);
  assert.equal(x.compte.abandonner, 1);
});

test('échec du worker : M15 remboursé avec la raison du worker (motivé), rien de montré', async () => {
  const x = mission();
  await x.lancer();
  x.worker.prendre();
  x.worker.echouer('Contrôle visuel de l’essai : plans refusés (cadre sans intérêt).');
  x.avancer(T0 + H);
  const r = await x.reprendre();
  const l = ligne(r, 'M15');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, PRIX_M15);
  assert.match(String(l.raison), /la machine de rendu n’a pas pu faire ce travail : Contrôle visuel de l’essai : plans refusés/);
  assert.equal(x.compte.abandonner, 0, 'un travail en échec n’est pas « retiré »');
});

test('préalables : scénario non choisi au devis, ou aucune maquette enregistrée → remboursé, RIEN déposé dans la file', async () => {
  for (const [o, re] of [
    [{ saisies: null }, /préalable de M15 : scénario du film non choisi au devis/],
    [{ sansVersion: true }, /aucune maquette à filmer : la conception n’a aucune version enregistrée/],
    [{ sansConception: true }, /aucune maquette à filmer : pas de conception rattachée/],
  ] as const) {
    const x = mission(o);
    const r = await x.lancer();
    assert.equal(r.rapport.statut, 'terminee', JSON.stringify(o));
    const l = ligne(r, 'M15');
    assert.equal(l.jetonsRembourses, PRIX_M15);
    assert.match(String(l.raison), re);
    assert.equal(x.t.studio_jobs.length, 0, 'rien déposé');
  }
});

test('chemin du client : même règle que cheminDuClient des exécutants de rendu (copie testée)', () => {
  for (const c of [`${A}/j/film.mp4`, `${A}/../x`, 'autre/j/film.mp4', `${A}/${'x'.repeat(400)}`, 12, null, `${A}/`]) assert.equal(cheminDuClientFilm(c, A), cheminDuClient(c, A), String(c));
});

test('délais du film : 7 jours au total et 24 h sans nouvelles (décision D-F3)', () => {
  assert.equal(DELAIS_FILM.livraisonMaxMs, 7 * J);
  assert.equal(DELAIS_FILM.silenceMaxMs, J);
});
