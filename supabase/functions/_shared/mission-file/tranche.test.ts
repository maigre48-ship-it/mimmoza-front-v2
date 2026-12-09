// PARCOURS-ASYNC-1 — mission à la carte EN TÂCHE DE FOND, par tranches, avec exécutants SIMULÉS (aucun réseau, aucune
// donnée réelle : les résultats sont des textes de test). Port de facturation EN MÉMOIRE (mêmes règles que les RPC MC-0).
// Vérifie : états persistants par module, reprise après coupure, module long confié à la file du moteur (en attente
// du moteur visible), question au fil de l'eau, échec remboursé, JAMAIS de double débit ; sans `fond` : inchangé.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/tranche.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../billing/catalogue.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import {
  PanneModule, PortFacturationMemoire, SaisieRequise, TravailEnFile, executerMission,
  type ContexteExecution, type Executeurs, type Prealable, type ResultatModule,
} from '../mission-carte/execution.ts';
import { blocsDeLIssue } from './fond.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint, type EtatTravail, type ExecuteurLong } from './tranche.ts';

const T0 = Date.UTC(2026, 11, 9, 9, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M06'];
const devis = () => devisDeSelection(SEL, { maintenant: T0 });
const validation = (d = devis()): ValidationMission =>
  ({ missionId: 'mc-fond-test', selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: 'ADRESSE DE TEST' });
const resultat = (code: string, donnees: Record<string, unknown> = {}): ResultatModule =>
  ({ blocs: [{ type: 'texte', markdown: `Résultat de test ${code}` }], artefacts: [`test:${code}`], donnees: { code, ...donnees } });

/** Dépôt en mémoire : le point passe par JSON comme en base ; `couperApres(point)` = la fonction meurt juste après l'écriture. */
class DepotMemoire implements DepotPoint {
  json: string | null = null;
  ecritures = 0;
  couperApres: ((p: PointMission) => boolean) | null = null;
  lire(): Promise<PointMission | null> { return Promise.resolve(this.json ? lirePoint({ mission_file: JSON.parse(this.json) }) : null); }
  ecrire(json: string, p: PointMission): Promise<void> {
    this.ecritures += 1;
    this.json = json;
    if (this.couperApres?.(p)) { this.couperApres = null; return new Promise<never>(() => {}); } // coupure : plus rien ne s'exécute
    return Promise.resolve();
  }
}
const JAMAIS = new Promise<never>(() => {});
/** Lance une tranche ; si elle ne rend pas la main (coupure simulée), rend 'coupee'. */
async function tranche(t: Parameters<typeof avancerTranche>[0]) {
  return await Promise.race([avancerTranche(t), new Promise<'coupee'>((r) => setTimeout(() => r('coupee'), 30))]);
}
const debits = (port: PortFacturationMemoire) => port.operations.filter((o) => o.op === 'debiter');
const prix = (code: CodeModule) => devis().lignes.find((l) => l.code === code)!.prix_jetons;
function aucunDoubleDebit(port: PortFacturationMemoire) {
  const parCode = new Map<string, number>();
  for (const o of debits(port)) parCode.set(o.code!, (parCode.get(o.code!) ?? 0) + 1);
  for (const [c, n] of parCode) assert.equal(n, 1, `module ${c} débité ${n} fois`);
}

/** File du moteur simulée : l'état du travail est piloté par le test. */
function fileMoteur() {
  const f = { statut: 'en_attente' as EtatTravail['statut'], progression: null as number | null, enfiles: 0, finalises: 0, cles: [] as string[] };
  const long: ExecuteurLong = {
    enfiler: (_c, cle) => { f.enfiles += 1; f.cles.push(cle); return Promise.resolve({ travailId: 'travail-test-1' }); },
    lire: () => Promise.resolve({ statut: f.statut, progression: f.progression, resultat: f.statut === 'termine' ? { maquette: 'test' } : null }),
    finaliser: (r, c: ContexteExecution) => { f.finalises += 1; assert.ok(c.livres.has('M01')); return Promise.resolve(resultat('M03', { ...r })); },
  };
  return { f, long };
}

test('parcours complet : coupure, échec, module long (en attente du moteur), question, reprise — aucun double débit', async () => {
  let t = T0;
  const horloge = () => t;
  const d = devis();
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const appels: Record<string, number> = {};
  let couperM01 = true;
  const executeurs: Executeurs = {
    M01: () => { appels.M01 = (appels.M01 ?? 0) + 1; if (couperM01) { couperM01 = false; return JAMAIS; } return Promise.resolve(resultat('M01')); },
    M04: () => { appels.M04 = (appels.M04 ?? 0) + 1; return Promise.reject(new PanneModule('service de test indisponible')); },
    M06: (c) => { appels.M06 = (appels.M06 ?? 0) + 1; return Promise.resolve(resultat('M06', { prix: c.prealable?.prix })); },
  };
  const prealables: Partial<Record<CodeModule, Prealable>> = {
    M06: ({ saisies }) => typeof saisies.prix === 'number' ? Promise.resolve({ prix: saisies.prix })
      : Promise.reject(new SaisieRequise({ code: 'M06', champ: 'prix', question: 'Question de test : quel prix ?', explication: 'Donnée que seul l’utilisateur connaît (test).' })),
  };
  const { f, long } = fileMoteur();
  const base = { port, depot, executeurs, longs: { M03: long }, prealables, horloge, delaiModuleMs: 0 };

  // Tranche 1 (chat) : réservation, M01 démarre… et la fonction est COUPÉE pendant M01.
  const r1 = await tranche({ ...base, point: nouveauPoint({ cleMission: 'mc-fond-test', adresse: null, devis: d, maintenant: t }), lancement: { validation: validation(d) } });
  assert.equal(r1, 'coupee');
  assert.equal(port.etat('M01')!.statut, 'en_cours');
  assert.equal(debits(port).length, 0);
  const point = (await depot.lire())!;
  assert.equal(point.modules.M01!.tentatives, 1, 'tentative sauvée AVANT le calcul');

  // Tranche 2 (route de fond) : M01 relancé et livré ; M03 déposé dans la file ; M04 en panne (remboursé) ; M06 à suivre.
  t += 60_000;
  const r2 = await tranche({ ...base, point });
  if (r2 === 'coupee') return assert.fail('tranche 2 coupée');
  assert.equal(r2.rapport.statut, 'a_suivre');
  assert.equal(appels.M01, 2);
  assert.equal(port.etat('M01')!.statut, 'livre');
  assert.equal(port.etat('M03')!.statut, 'en_cours');
  assert.equal(port.etat('M04')!.statut, 'rembourse');
  assert.equal(port.etat('M04')!.jetonsDebites, 0);
  assert.equal(port.etat('M06')!.statut, 'en_attente');
  assert.deepEqual(f.cles, ['mission:mc-fond-test:M03'], 'clé d’idempotence du travail : mission + module');
  let etats = blocsDeLIssue(r2, port, 'mc-fond-test').etats;
  assert.deepEqual(etats.map((e) => `${e.code}:${e.etat}`), ['M01:fait', 'M03:en_cours', 'M04:echec', 'M06:en_attente']);

  // Tranche 3 : le moteur n'a pas pris le travail → « en attente du moteur », VISIBLE, rien de débité pour M03.
  t += 60_000;
  const r3 = await tranche({ ...base, point: (await depot.lire())! });
  if (r3 === 'coupee') return assert.fail('tranche 3 coupée');
  assert.equal(r3.rapport.statut, 'a_suivre');
  const i3 = blocsDeLIssue(r3, port, 'mc-fond-test');
  assert.equal(i3.etats.find((e) => e.code === 'M03')!.etat, 'attente_moteur');
  assert.match(i3.etats.find((e) => e.code === 'M03')!.detail!, /en attente du moteur/);
  assert.ok(i3.blocs.some((b) => b.type === 'texte' && /En attente du moteur/.test((b as { markdown: string }).markdown)));
  assert.equal(f.enfiles, 1, 'jamais déposé deux fois');
  assert.equal(port.etat('M03')!.jetonsDebites, 0);

  // Tranche 4 : travail en cours (40 %).
  t += 60_000;
  f.statut = 'en_cours'; f.progression = 40;
  const r4 = await tranche({ ...base, point: (await depot.lire())! });
  if (r4 === 'coupee') return assert.fail('tranche 4 coupée');
  etats = blocsDeLIssue(r4, port, 'mc-fond-test').etats;
  assert.deepEqual([etats[1].etat, etats[1].progression], ['en_cours', 40]);

  // Tranche 5 : travail terminé → M03 livré ; M06 a besoin d'une réponse → la mission s'arrête sur M06 (question).
  t += 60_000;
  f.statut = 'termine';
  const r5 = await tranche({ ...base, point: (await depot.lire())! });
  if (r5 === 'coupee') return assert.fail('tranche 5 coupée');
  assert.equal(r5.rapport.statut, 'en_attente_saisie');
  assert.equal(port.etat('M03')!.statut, 'livre');
  assert.equal(f.finalises, 1);
  assert.equal(port.attente!.demande.champ, 'prix');
  const i5 = blocsDeLIssue(r5, port, 'mc-fond-test');
  assert.equal(i5.etats.find((e) => e.code === 'M06')!.etat, 'question');
  assert.ok(i5.blocs.some((b) => b.type === 'action'), 'la question est posée avec son champ de réponse');
  assert.equal(appels.M06 ?? 0, 0, 'M06 non démarré tant que la réponse manque');
  assert.equal((await depot.lire())!.statut, 'question');

  // Tranche 6 : reprise avec la réponse → M06 livré, mission close.
  t += 3600_000;
  const r6 = await tranche({ ...base, point: (await depot.lire())!, saisies: { prix: 7500 } });
  if (r6 === 'coupee') return assert.fail('tranche 6 coupée');
  assert.equal(r6.rapport.statut, 'terminee');
  assert.equal(port.etat('M06')!.statut, 'livre');
  aucunDoubleDebit(port);
  const attendu = prix('M01') + prix('M03') + prix('M06');
  assert.equal(r6.rapport.bilan!.totalDebite, attendu);
  assert.equal(port.soldeRestant, 5000 - attendu, 'M04 remboursé, reste rendu à la clôture');
  const fin = blocsDeLIssue(r6, port, 'mc-fond-test');
  assert.deepEqual(fin.etats.map((e) => `${e.code}:${e.etat}`), ['M01:fait', 'M03:fait', 'M04:echec', 'M06:fait']);
  const textes = fin.blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');
  for (const c of ['M01', 'M03', 'M06']) assert.match(textes, new RegExp(`Résultat de test ${c}`), `résultat ${c} repris des tranches précédentes`);
  assert.equal((await depot.lire())!.statut, 'terminee');
});

test('coupure ENTRE le résultat sauvé et le débit : livré sans nouveau calcul, débité une seule fois', async () => {
  const t = T0;
  const d = devis();
  const port = new PortFacturationMemoire(5000, () => t);
  const depot = new DepotMemoire();
  let calculs = 0;
  depot.couperApres = (p) => !!p.modules.M01?.resultat;
  const executeurs: Executeurs = {
    M01: () => { calculs += 1; return Promise.resolve(resultat('M01')); },
    M03: () => Promise.resolve(resultat('M03')), M04: () => Promise.resolve(resultat('M04')), M06: () => Promise.resolve(resultat('M06')),
  };
  const base = { port, depot, executeurs, horloge: () => t, delaiModuleMs: 0 };
  const r1 = await tranche({ ...base, point: nouveauPoint({ cleMission: 'mc-c2', adresse: null, devis: d, maintenant: t }), lancement: { validation: validation(d) } });
  assert.equal(r1, 'coupee');
  assert.equal(port.etat('M01')!.statut, 'en_cours');
  assert.equal(port.etat('M01')!.resultatVisibleLe, null, 'sauvé AVANT d’être marqué visible');
  const r2 = await tranche({ ...base, point: (await depot.lire())! });
  if (r2 === 'coupee') return assert.fail('reprise coupée');
  assert.equal(r2.rapport.statut, 'terminee');
  assert.equal(calculs, 1, 'aucun nouveau calcul');
  aucunDoubleDebit(port);
  assert.equal(r2.rapport.bilan!.totalDebite, d.total_jetons);
});

test('coupures répétées : au-delà de 2 exécutions coupées, panne — remboursé si rien montré, dû (une fois) si une partie a été montrée', async () => {
  for (const montre of [false, true]) {
    const t = T0;
    const d = devis();
    const port = new PortFacturationMemoire(5000, () => t);
    const depot = new DepotMemoire();
    const executeurs: Executeurs = {
      M01: async (c) => { if (montre) await c.montrerPartiel([{ type: 'texte', markdown: 'Partie de test' }]); return await JAMAIS; },
    };
    const base = { port, depot, executeurs, horloge: () => t, delaiModuleMs: 0 };
    assert.equal(await tranche({ ...base, point: nouveauPoint({ cleMission: 'mc-c3', adresse: null, devis: d, maintenant: t }), lancement: { validation: validation(d) } }), 'coupee');
    assert.equal(await tranche({ ...base, point: (await depot.lire())! }), 'coupee');
    const r3 = await tranche({ ...base, point: (await depot.lire())! });
    if (r3 === 'coupee') return assert.fail('3e tranche coupée');
    assert.equal(r3.rapport.statut, 'terminee');
    assert.match(port.etat('M01')!.raison!, /interrompue 2 fois/);
    aucunDoubleDebit(port);
    if (montre) {
      assert.equal(port.etat('M01')!.jetonsDebites, prix('M01'), 'règle d’Albé : une partie a été vue → dû');
      assert.equal(r3.rapport.bilan!.totalDebite, prix('M01'));
    } else {
      assert.equal(port.etat('M01')!.statut, 'rembourse');
      assert.equal(r3.rapport.bilan!.totalDebite, 0);
      assert.equal(port.soldeRestant, 5000);
    }
    for (const c of ['M03', 'M04', 'M06'] as CodeModule[]) assert.equal(port.etat(c)!.statut, 'retire', `${c} dépend de M01 : retiré, remboursé`);
  }
});

test('moteur jamais allumé : au-delà de 24 h en file, le module long est arrêté (remboursé), jamais d’attente infinie', async () => {
  let t = T0;
  const d = devis();
  const port = new PortFacturationMemoire(5000, () => t);
  const depot = new DepotMemoire();
  const { long } = fileMoteur();
  const executeurs: Executeurs = { M01: () => Promise.resolve(resultat('M01')), M04: () => Promise.resolve(resultat('M04')), M06: () => Promise.resolve(resultat('M06')) };
  const base = { port, depot, executeurs, longs: { M03: long }, horloge: () => t, delaiModuleMs: 0 };
  const r1 = await tranche({ ...base, point: nouveauPoint({ cleMission: 'mc-c4', adresse: null, devis: d, maintenant: t }), lancement: { validation: validation(d) } });
  if (r1 === 'coupee') return assert.fail('coupée');
  assert.equal(r1.rapport.statut, 'a_suivre');
  t += 25 * 3600_000;
  const r2 = await tranche({ ...base, point: (await depot.lire())! });
  if (r2 === 'coupee') return assert.fail('coupée');
  assert.equal(r2.rapport.statut, 'terminee');
  assert.equal(port.etat('M03')!.statut, 'rembourse');
  assert.match(port.etat('M03')!.raison!, /n’a pas pris ce travail en 24 h/);
  assert.equal(port.etat('M06')!.statut, 'retire');
  aucunDoubleDebit(port);
  assert.equal(r2.rapport.bilan!.totalDebite, prix('M01') + prix('M04'));
});

test('tranche écoulée : les modules restants sont « à suivre » (ni démarrés, ni remboursés), puis repris', async () => {
  let t = T0;
  const d = devis();
  const port = new PortFacturationMemoire(5000, () => t);
  const depot = new DepotMemoire();
  const lent = (code: string): Executeurs[CodeModule] => () => { t += 30_000; return Promise.resolve(resultat(code)); };
  const executeurs: Executeurs = { M01: lent('M01'), M03: lent('M03'), M04: lent('M04'), M06: lent('M06') };
  const base = { port, depot, executeurs, horloge: () => t, delaiModuleMs: 0, budgetMs: 45_000 };
  const r1 = await tranche({ ...base, point: nouveauPoint({ cleMission: 'mc-c5', adresse: null, devis: d, maintenant: t }), lancement: { validation: validation(d) } });
  if (r1 === 'coupee') return assert.fail('coupée');
  assert.equal(r1.rapport.statut, 'a_suivre');
  assert.deepEqual(['M01', 'M03', 'M04', 'M06'].map((c) => port.etat(c as CodeModule)!.statut), ['livre', 'livre', 'en_attente', 'en_attente']);
  assert.equal(port.operations.filter((o) => o.op === 'rembourser').length, 0);
  const r2 = await tranche({ ...base, point: (await depot.lire())! });
  if (r2 === 'coupee') return assert.fail('coupée');
  assert.equal(r2.rapport.statut, 'terminee');
  aucunDoubleDebit(port);
  assert.equal(r2.rapport.bilan!.totalDebite, d.total_jetons);
});

test('SANS exécution de fond (interrupteur éteint) : comportement inchangé — échéance → non démarrés remboursés ; travail en file → panne', async () => {
  // a) échéance : comme MISSION-CARTE-2 (rien ne démarre après elle ; la clôture rembourse ce qui n'a pas démarré).
  let t = T0;
  const d = devis();
  const pa = new PortFacturationMemoire(5000, () => t);
  const lent = (code: string): Executeurs[CodeModule] => () => { t += 30_000; return Promise.resolve(resultat(code)); };
  const ra = await executerMission({ devis: d, validation: validation(d), executeurs: { M01: lent('M01'), M03: lent('M03'), M04: lent('M04'), M06: lent('M06') }, port: pa, maintenant: T0, horloge: () => t, echeance: T0 + 20_000 });
  assert.equal(ra.statut, 'terminee');
  assert.deepEqual(['M01', 'M03', 'M04', 'M06'].map((c) => pa.etat(c as CodeModule)!.statut), ['livre', 'rembourse', 'rembourse', 'retire']);
  assert.match(ra.journal.join('\n'), /M03 : non démarré \(temps de la mission écoulé\)/);
  assert.equal(pa.soldeRestant, 5000 - prix('M01'));
  // b) travail en file sans `fond` : panne ordinaire (remboursé, dépendants retirés), jamais « à suivre ».
  const pb = new PortFacturationMemoire(5000, () => T0);
  const rb = await executerMission({
    devis: d, validation: validation(d), port: pb, maintenant: T0,
    executeurs: { M01: () => Promise.resolve(resultat('M01')), M03: () => Promise.reject(new TravailEnFile({ code: 'M03', etat: 'en_file', libelle: 'en file (test)' })), M04: () => Promise.resolve(resultat('M04')), M06: () => Promise.resolve(resultat('M06')) },
  });
  assert.equal(rb.statut, 'terminee');
  assert.equal(pb.etat('M03')!.statut, 'rembourse');
  assert.equal(pb.etat('M06')!.statut, 'retire');
  assert.equal(rb.enFile, undefined);
});
