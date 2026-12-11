// IMAGES-MISSION-1 — module M14 « Perspective photoréaliste » d'une mission à la carte EN TÂCHE DE FOND, sans réseau ni modèle :
//   modules amont (M01 … M07) : exécutants FICTIFS (la chaîne M07 réelle est couverte par missionM07.test.ts) ;
//   M14 : VRAI exécutant long (imagesMission.ts) + VRAI dépôt serveur (rendu/fileStudioServeur.ts) sur un faux client en
//   mémoire ; WORKER SIMULÉ (__outils__/imagesFictif.ts) qui joue les transitions du vrai worker sur `studio_jobs` ;
//   facturation : port en mémoire (mêmes règles que les RPC MC-0 + `mission_module_terminer_vues`). Grille 2026-12-g.
// Vérifié : chaîne complète, débit PAR VUE livrée (paliers et devis), vue en échec remboursée avec sa raison, 7 jours →
// remboursé, aperçu non compté, vues non choisies jamais comptées, règlement à l'unité absent ou en échec → rien montré,
// coupure avant le débit → un seul débit, préalables.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/imagesMission.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { jetonsDepuisEur, moduleMission, prixModuleHT } from '../billing/catalogue.ts';
import { VERSION_GRILLE_IMAGES, grilleImages } from '../billing/grille-images.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import { cheminDuClient } from '../rendu/executeurs.ts';
import { LEGENDE_RENDU } from '../rendu/commandeImage.ts';
import { LEGENDE_IMAGES_MISSION } from '../rendu/optionsImagesServeur.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { workerImagesSimule } from './__outils__/imagesFictif.ts';
import { identiteDeMission } from './identite.ts';
import {
  DELAIS_IMAGES, cheminDuClientImages, executeurImages, jetonsPourVuesLivrees, lireChoixImages, prealableImages, saisieDesVues, vuesFinalesDuTravail,
} from './imagesMission.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint, type ExecuteurLong } from './tranche.ts';
import { blocsDeLIssue } from './fond.ts';

const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a014';
const CONV = '00000000-0000-4000-8000-00000000c014';
const CONC = '00000000-0000-4000-8000-00000000cc14';
const REF = `${A}/${CONC}/modele-v3.mstudio.json`;
const CLE = 'mc-images-essai';
const ADRESSE = '1 rue FICTIVE, 00000 Essai (test IMAGES-MISSION-1)';
const T0 = Date.UTC(2026, 11, 11, 9, 0, 0);
const H = 3600_000, J = 24 * H;
const SEL: CodeModule[] = ['M01', 'M03', 'M05', 'M06', 'M07', 'M14'];
const prixVues = (n: number) => jetonsDepuisEur(prixModuleHT(moduleMission('M14')!, n));
const V3 = ['trois_quarts_gauche', 'face', 'aerienne'];
const V4 = ['trois_quarts_gauche', 'trois_quarts_droite', 'face', 'aerienne'];
const V5 = ['trois_quarts_gauche', 'trois_quarts_droite', 'face', 'aerienne', 'coeur_ilot'];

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

/** Formes lues dans les tests (ligne de studio_jobs, données livrées de M14). */
interface JobLu { id: string; type: string; user_id: string; fiche: { conception: unknown; cle_mission: string }; options: unknown }
interface DonneesImages { qualite: string; livrees: { vue: string }[]; non_livrees: unknown[]; ignorees: string[] }
type Unite = 'memoire' | 'absent' | 'rpc_absente';
function mission(o: { vues?: string[]; saisies?: Record<string, unknown> | null; sansVersion?: boolean; unite?: Unite } = {}) {
  const vues = o.vues ?? V3;
  const t: Tables = {
    agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: { mission_pont: { conceptionId: CONC } } }],
    agent_conceptions: [{ id: CONC, user_id: A }],
    agent_conception_versions: o.sansVersion ? [] : [{ user_id: A, conception_id: CONC, n: 3, modele_ref: REF }],
    studio_jobs: [],
  };
  const db = clientFictif(t) as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleImages(), quantites: { M14: vues.length } });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE, vuesImages: vues };
  const port = new PortFacturationMemoire(100_000, horloge);
  if (o.unite === 'absent') (port as unknown as Record<string, unknown>).terminerPartiel = undefined;
  if (o.unite === 'rpc_absente') (port as unknown as Record<string, unknown>).terminerPartiel = () => Promise.reject(new Error('mission_module_terminer_vues : fonction absente (migration non appliquée)'));
  const depot = new DepotMemoire();
  const vrai = executeurImages({ db, identite });
  const compte = { enfiler: 0, finaliser: 0, abandonner: 0 };
  const long: ExecuteurLong = {
    delais: vrai.delais, reglementPartiel: vrai.reglementPartiel,
    enfiler: (c, k) => { compte.enfiler += 1; return vrai.enfiler(c, k); },
    lire: (id) => vrai.lire(id),
    finaliser: (r, c) => { compte.finaliser += 1; return vrai.finaliser(r, c); },
    abandonner: (id, r) => { compte.abandonner += 1; return vrai.abandonner!(id, r); },
  };
  const commun = { port, depot, executeurs: amont(), longs: { M14: long }, prealables: { M14: prealableImages }, horloge, budgetMs: 3_600_000 };
  const saisies = o.saisies === null ? {} : o.saisies ?? saisieDesVues(vues);
  return {
    t, devis, port, depot, compte, worker: workerImagesSimule(t.studio_jobs, horloge),
    avancer: (n: number) => { now = n; },
    lancer: () => avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0, saisies }), lancement: { validation } }),
    reprendre: async () => avancerTranche({ ...commun, point: (await depot.lire())! }),
  };
}
const nb = (port: PortFacturationMemoire, op: string, code?: CodeModule) => port.operations.filter((x) => x.op === op && (code === undefined || x.code === code)).length;
const debitM14 = (port: PortFacturationMemoire) => port.operations.filter((x) => x.op === 'debiter' && x.code === 'M14').reduce((s, x) => s + (x.jetons ?? 0), 0);
const ligne = (r: { rapport: { bilan: { lignes: readonly { code: string }[] } | null } }, code: string) => r.rapport.bilan!.lignes.find((y) => y.code === code) as unknown as { jetonsDebites: number; jetonsRembourses: number; raison: string | null; statut: string; prixJetons: number };
function aucunDoubleDebit(port: PortFacturationMemoire) {
  for (const c of SEL) assert.ok(nb(port, 'debiter', c) <= 1, `module ${c} débité ${nb(port, 'debiter', c)} fois`);
}

test('devis 2026-12-g : M14 PAR VUE au prix de la grille active (149 € HT la vue, 590 € les 5), M07 obligatoire', () => {
  for (const [n, attendu] of [[1, 1490], [3, 4470], [4, 5960], [5, 5900], [6, 7390]] as const) {
    const d = devisDeSelection(['M14'], { maintenant: T0, grille: grilleImages(), quantites: { M14: n } });
    assert.equal(d.version_grille, VERSION_GRILLE_IMAGES);
    assert.deepEqual(d.indisponibles, []);
    const l = d.lignes.find((x) => x.code === 'M14')!;
    assert.equal(l.quantite, n);
    assert.equal(l.prix_jetons, attendu, `${n} vue(s)`);
    assert.ok(d.lignes.some((x) => x.code === 'M07'), 'M07 ajouté (dépendance obligatoire)');
  }
  // Sans quantités : appel d'avant (quantité 1), identique.
  assert.deepEqual(devisDeSelection(['M14'], { maintenant: T0, grille: grilleImages() }), devisDeSelection(['M14'], { maintenant: T0, grille: grilleImages(), quantites: { M14: 1 } }));
  assert.ok(lireChoixImages(saisieDesVues(V3)).ok);
  assert.ok(!lireChoixImages({}).ok);
});

test('chaîne complète, worker SIMULÉ : dépôt → en attente → en cours → 3 vues finales → galerie ; M14 débité UNE fois, au forfait du devis', async () => {
  const x = mission();
  const r1 = await x.lancer();
  assert.equal(r1.rapport.statut, 'a_suivre');
  for (const c of ['M01', 'M03', 'M05', 'M06', 'M07'] as CodeModule[]) assert.equal(x.port.etat(c)?.statut, 'livre', c);
  assert.equal(x.port.etat('M14')?.statut, 'en_cours');
  assert.equal(x.t.studio_jobs.length, 1);
  const job = x.t.studio_jobs[0] as unknown as JobLu;
  assert.equal(job.type, 'image');
  assert.equal(job.user_id, A);
  assert.deepEqual(job.fiche.conception, { conception_id: CONC, n: 3, modele_ref: REF });
  assert.deepEqual(job.options, { vues: ['trois_quarts_gauche', 'face', 'aerienne'], qualite: 'finale', livraison: { active: true, mention: 'Rendu du projet — non contractuel' } });
  assert.equal(job.fiche.cle_mission, `mission:${CLE}:M14`);
  assert.equal(nb(x.port, 'debiter', 'M14'), 0);

  x.avancer(T0 + H);
  const r2 = await x.reprendre();
  assert.equal(r2.point.modules.M14?.travail?.etat, 'attente_moteur');
  assert.match(String(r2.point.modules.M14?.travail?.libelle), /en attente de la machine de rendu — .*chaque vue non livrée sous 7 jours est remboursée/);
  assert.ok(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocsDeLIssue(r2, x.port, CLE).blocs)) }).ok);

  x.avancer(T0 + 2 * J);
  x.worker.prendre();
  x.worker.avancer(40, 'Rendu de l’image 2/3');
  x.avancer(T0 + 2 * J + H);
  const r3 = await x.reprendre();
  assert.equal(r3.point.modules.M14?.travail?.etat, 'en_cours');
  assert.equal(nb(x.port, 'marquerVisible', 'M14'), 0, 'rien de montré pendant le rendu');

  x.worker.terminer({ avertissements: ['Image « Face » livrée en 2400 × 1350 (définition inférieure à 2880 × 1620).'] });
  x.avancer(T0 + 2 * J + 2 * H);
  const r4 = await x.reprendre();
  assert.equal(r4.rapport.statut, 'terminee');
  const l = ligne(r4, 'M14');
  assert.equal(l.statut, 'livre');
  assert.equal(l.jetonsDebites, prixVues(3));
  assert.equal(nb(x.port, 'debiter', 'M14'), 1);
  assert.equal(r4.rapport.bilan!.totalDebite, x.devis.total_jetons);
  aucunDoubleDebit(x.port);
  const em = r4.point.emissions.filter((e) => e.code === 'M14');
  assert.equal(em.length, 1);
  const blocs = em[0].blocs as Bloc[];
  assert.deepEqual(blocs.map((b) => b.type), ['galerie_images', 'texte']);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  const g = blocs[0] as unknown as { images: { media: { chemin: string }; nature: string; legende: string; origine: { id: string } }[] };
  assert.equal(g.images.length, 3);
  assert.ok(g.images.every((i) => i.nature === 'rendu_fidele' && i.legende.endsWith('Rendu du projet — non contractuel') && i.origine.id === job.id));
  assert.equal(g.images[0].media.chemin, `${A}/${job.id}/image-trois_quarts_gauche.jpg`);
  assert.match((blocs[1] as { markdown: string }).markdown, /définition inférieure à 2880/);
  const d = r4.point.modules.M14!.resultat!.donnees as unknown as { images: DonneesImages };
  assert.equal(d.images.qualite, 'finale');
  assert.equal(d.images.livrees.length, 3);
  assert.deepEqual(d.images.non_livrees, []);
  // Une tranche de plus : rien n'est relivré ni redébité.
  x.avancer(T0 + 3 * J);
  await x.reprendre();
  assert.equal(nb(x.port, 'debiter', 'M14'), 1);
  assert.equal(x.compte.finaliser, 1);
});

test('débit PAR VUE : 3 vues livrées sur 4 → 3 vues débitées, la 4e remboursée avec la raison du worker ; 4 sur 5 (palier) → jamais plus que le devis au prorata', async () => {
  const x = mission({ vues: V4 });
  assert.equal(x.devis.lignes.find((l) => l.code === 'M14')!.prix_jetons, prixVues(4));
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer({ livrer: ['trois_quarts_gauche', 'face', 'aerienne'], refus: { trois_quarts_droite: 'caméra dans un bâtiment voisin : vue impossible sur ce terrain' } });
  x.avancer(T0 + H);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  const l = ligne(r, 'M14');
  assert.equal(l.statut, 'livre');
  assert.equal(l.jetonsDebites, prixVues(3), '3 vues au prix du catalogue (= 3/4 du forfait)');
  assert.equal(l.jetonsDebites, 4470);
  assert.equal(debitM14(x.port), 4470);
  assert.equal(nb(x.port, 'debiter', 'M14'), 1);
  assert.match(String(l.raison), /3 vue\(s\) livrée\(s\) en définition finale et débitée\(s\) \(4470 jetons sur 5960\)/);
  assert.match(String(l.raison), /« 3\/4 droite » non livrée, remboursée : caméra dans un bâtiment voisin/);
  assert.equal(r.rapport.bilan!.totalDebite, x.devis.total_jetons - 1490, 'la vue non livrée n’est pas débitée');
  assert.equal(r.rapport.bilan!.rendu, 1490, 'la vue non livrée revient au client avec le reste de la réservation, à la clôture');
  aucunDoubleDebit(x.port);
  const md = (r.point.emissions.find((e) => e.code === 'M14')!.blocs[1] as { markdown: string }).markdown;
  assert.match(md, /3 vue\(s\) sur 4 livrée\(s\)/);
  assert.match(md, /Vues non livrées — remboursées\*\*\n- 3\/4 droite : caméra dans un bâtiment voisin/);

  // Palier : 5 vues au devis (590 € = 5 900 jetons) ; 4 livrées → min(prix de 4 vues 5 960, 5 900 × 4/5 = 4 720) = 4 720.
  const y = mission({ vues: V5 });
  assert.equal(y.devis.lignes.find((l) => l.code === 'M14')!.prix_jetons, 5900);
  await y.lancer();
  y.worker.prendre();
  y.worker.terminer({ livrer: V5.slice(0, 4) });
  y.avancer(T0 + H);
  const ry = await y.reprendre();
  assert.equal(ligne(ry, 'M14').jetonsDebites, 4720);
  assert.match(String(ligne(ry, 'M14').raison), /« Cœur d’îlot » non livrée, remboursée : vue non livrée par la machine de rendu/);
  // Règle pure.
  assert.equal(jetonsPourVuesLivrees(4, 4, 5960), 5960);
  assert.equal(jetonsPourVuesLivrees(0, 4, 5960), 0);
  assert.equal(jetonsPourVuesLivrees(5, 6, 7390), 5900, '5 vues sur 6 : palier de 5 (590 €) plus bas que le prorata');
  assert.equal(jetonsPourVuesLivrees(1, 3, 3000), 1000, 'devis réduit (pack) : prorata plus bas que le catalogue');
});

test('vue en échec : travail du worker en échec → M14 REMBOURSÉ en entier avec la raison du worker, rien de montré', async () => {
  const x = mission();
  await x.lancer();
  x.worker.prendre();
  x.worker.echouer('Le rendu de l’image « Face » a échoué : Unreal ne répond plus. Vous pouvez relancer la demande.');
  x.avancer(T0 + H);
  const r = await x.reprendre();
  const l = ligne(r, 'M14');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, prixVues(3));
  assert.match(String(l.raison), /la machine de rendu n’a pas pu faire ce travail : Le rendu de l’image « Face » a échoué/);
  assert.equal(nb(x.port, 'marquerVisible', 'M14'), 0);
  // Toutes les vues refusées par le worker (travail « terminé » sans image) : remboursé, chaque raison dite.
  const y = mission({ vues: ['balcon', 'terrasse'] });
  await y.lancer();
  y.worker.prendre();
  y.worker.terminer({ livrer: [], refus: { balcon: 'le projet n’a ni balcon ni loggia', terrasse: 'aucune terrasse d’attique' } });
  y.avancer(T0 + H);
  const ry = await y.reprendre();
  assert.equal(ligne(ry, 'M14').jetonsRembourses, prixVues(2));
  assert.match(String(ligne(ry, 'M14').raison), /aucune vue livrée en définition finale \(« Terrasse » : aucune terrasse d’attique ; « Balcon » : le projet n’a ni balcon ni loggia\)/);
});

test('7 jours écoulés sans images : M14 arrêté et REMBOURSÉ, travail retiré ; 6 j 23 h : on attend ; 24 h sans nouvelles en cours : remboursé', async () => {
  const x = mission();
  await x.lancer();
  x.avancer(T0 + 7 * J - H);
  assert.equal((await x.reprendre()).rapport.statut, 'a_suivre');
  x.avancer(T0 + 7 * J + 60_000);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  const l = ligne(r, 'M14');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, prixVues(3));
  assert.match(String(l.raison), /non livré en 7 jours \(jamais pris par la machine de rendu\) ; travail retiré de la file/);
  assert.equal((x.t.studio_jobs[0] as Record<string, unknown>).statut, 'annule');
  assert.equal(DELAIS_IMAGES.livraisonMaxMs, 7 * J);
  assert.equal(DELAIS_IMAGES.silenceMaxMs, J);
  const y = mission();
  await y.lancer();
  y.avancer(T0 + H);
  y.worker.prendre();
  y.avancer(T0 + 25 * H + 60_000);
  const ry = await y.reprendre();
  assert.match(String(ligne(ry, 'M14').raison), /en cours sans nouvelles de la machine de rendu depuis plus de 24 h/);
  assert.equal(y.compte.abandonner, 1);
});

test('l’aperçu ne compte jamais : résultat « apercu » → aucune vue comptée, M14 remboursé, rien de montré', async () => {
  const x = mission();
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer({ apercu: true });
  x.avancer(T0 + H);
  const r = await x.reprendre();
  const l = ligne(r, 'M14');
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, prixVues(3));
  assert.match(String(l.raison), /APERÇU, pas la définition finale : non comptée/);
  assert.equal(nb(x.port, 'marquerVisible', 'M14'), 0);
  assert.equal(r.point.emissions.filter((e) => e.code === 'M14').length, 0);
  const f = vuesFinalesDuTravail({ qualite: 'apercu', images: [{ vue: 'face', jpeg_path: `${A}/j/image-face.jpg` }] }, A, 'j', ['face']);
  assert.equal(f.livrees.length, 0);
  assert.equal(f.apercu, true);
  assert.equal(vuesFinalesDuTravail({ images: [{ vue: 'face', jpeg_path: `${A}/j/image-face.jpg` }] }, A, 'j', ['face']).livrees.length, 0, 'qualité absente : non finale');
});

test('vues non choisies : jamais comptées (vue ajoutée par le worker, fichiers d’un autre travail) ; dépôt d’une vue hors catalogue refusé', async () => {
  const x = mission({ vues: ['face', 'aerienne'] });
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer({ livrer: ['face', 'trois_quarts_gauche', 'coeur_ilot'] });
  x.avancer(T0 + H);
  const r = await x.reprendre();
  const l = ligne(r, 'M14');
  assert.equal(l.jetonsDebites, jetonsPourVuesLivrees(1, 2, prixVues(2)), 'seule « face » (choisie) est comptée');
  assert.equal(l.jetonsDebites, 1490);
  const d = r.point.modules.M14!.resultat!.donnees as unknown as { images: DonneesImages };
  assert.deepEqual(d.images.livrees.map((v) => v.vue), ['face']);
  assert.equal(d.images.ignorees.length, 2);
  assert.match(d.images.ignorees.join(' '), /trois_quarts_gauche \(vue non choisie au devis : non comptée\)/);
  const g = r.point.emissions.find((e) => e.code === 'M14')!.blocs[0] as unknown as { images: unknown[] };
  assert.equal(g.images.length, 1, 'une vue non choisie n’est pas montrée');
  // Fichiers d'un autre travail : aucune vue comptée → remboursé.
  const y = mission();
  await y.lancer();
  y.worker.prendre();
  y.worker.terminer({ horsDossier: true });
  y.avancer(T0 + H);
  assert.equal(ligne(await y.reprendre(), 'M14').jetonsDebites, 0);
  // Dépôt : vue « bientôt » (hall) ou inconnue → refus AVANT insertion (préalable : remboursé, rien déposé).
  for (const vues of [['hall'], ['piscine'], []]) {
    const z = mission({ vues: ['face'], saisies: { images_vues: { vues } } });
    const rz = await z.lancer();
    assert.equal(ligne(rz, 'M14').jetonsRembourses, 1490, JSON.stringify(vues));
    assert.equal(z.t.studio_jobs.length, 0, 'rien déposé');
  }
});

test('règlement à l’unité absent (port sans terminerPartiel) ou en échec (migration non appliquée) : livraison partielle → RIEN montré, remboursé en entier ; livraison complète : forfait, voie ordinaire', async () => {
  for (const unite of ['absent', 'rpc_absente'] as const) {
    const x = mission({ vues: V4, unite });
    await x.lancer();
    x.worker.prendre();
    x.worker.terminer({ livrer: V4.slice(0, 3) });
    x.avancer(T0 + H);
    const r = await x.reprendre();
    const l = ligne(r, 'M14');
    assert.equal(l.jetonsDebites, 0, unite);
    assert.equal(l.jetonsRembourses, prixVues(4), unite);
    assert.equal(nb(x.port, 'marquerVisible', 'M14'), 0, `${unite} : rien de visible`);
    assert.match(String(l.raison), unite === 'absent' ? /règlement à l’unité indisponible sur ce serveur : rien n’est montré/ : /fonction absente/);
    const complet = mission({ vues: V3, unite });
    await complet.lancer();
    complet.worker.prendre();
    complet.worker.terminer();
    complet.avancer(T0 + H);
    assert.equal(ligne(await complet.reprendre(), 'M14').jetonsDebites, prixVues(3), `${unite} : livraison complète débitée au forfait`);
  }
});

test('débit unique : coupure juste après les images (avant le débit) → relivré sans nouveau calcul, débité UNE fois au montant des vues', async () => {
  const x = mission({ vues: V4 });
  await x.lancer();
  x.worker.prendre();
  x.worker.terminer({ livrer: V4.slice(0, 2) });
  x.avancer(T0 + H);
  x.depot.couperApres = (p) => !!p.modules.M14?.resultat;
  const coupee = await Promise.race([x.reprendre(), new Promise<'coupee'>((r) => setTimeout(() => r('coupee'), 50))]);
  assert.equal(coupee, 'coupee');
  assert.equal(nb(x.port, 'debiter', 'M14'), 0);
  x.avancer(T0 + 2 * H);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  assert.equal(x.compte.finaliser, 1, 'pas de nouveau calcul');
  assert.equal(nb(x.port, 'debiter', 'M14'), 1);
  assert.equal(debitM14(x.port), prixVues(2));
  aucunDoubleDebit(x.port);
});

test('préalables : vues non choisies au devis, nombre de vues ≠ quantité du devis, aucune maquette → remboursé, RIEN déposé', async () => {
  for (const [o, re] of [
    [{ saisies: null }, /préalable de M14 : vues non choisies au devis/],
    [{ vues: V3, saisies: saisieDesVues(['face']) }, /préalable de M14 : 1 vue\(s\) choisie\(s\) pour 3 vue\(s\) au devis/],
    [{ sansVersion: true }, /aucune maquette à rendre : la conception n’a aucune version enregistrée/],
  ] as const) {
    const x = mission(o);
    const r = await x.lancer();
    assert.equal(r.rapport.statut, 'terminee', JSON.stringify(o));
    assert.match(String(ligne(r, 'M14').raison), re);
    assert.equal(ligne(r, 'M14').jetonsDebites, 0);
    assert.equal(x.t.studio_jobs.length, 0, 'rien déposé');
  }
});

test('copies testées : chemin du client (cheminDuClient) et légende (LEGENDE_RENDU de commande-image)', () => {
  for (const c of [`${A}/j/image-face.jpg`, `${A}/../x`, 'autre/j/x.jpg', `${A}/${'x'.repeat(400)}`, 12, null, `${A}/`]) assert.equal(cheminDuClientImages(c, A), cheminDuClient(c, A), String(c));
  assert.equal(LEGENDE_IMAGES_MISSION, LEGENDE_RENDU);
});
