// MISSION-M07-1 — chaîne complète d'une mission à la carte avec M07 « Conception 3D, plans, IFC et DPGF par le moteur »
// (grille candidate 2026-12-c, interrupteur COPILOT_MISSION_M07), EN TÂCHE DE FOND, sans réseau ni modèle :
//   M01 → M03 → M04 → M05 → M06 → M13 : SORTIES RÉELLES FIGÉES de l'essai PARCOURS-COMPLET-1 (Ascain AP0350, repli ECLN ;
//     `chiffres` RÉELS du rejeu d'Ascain de PARCOURS-INTEGRATION-2) rejouées telles quelles ;
//   M07 : VRAI exécutant long (dossierMoteur.ts) + pont (version de projet SANS bâtiment, projet-core v2) + file du moteur
//     sur un faux client ; le MOTEUR est SIMULÉ : le test pose dans `moteur_jobs` la SORTIE RÉELLE FIGÉE de
//     PARCOURS-MOTEUR-1 (__fixtures__/mission-m07-1, valeurs du journal seulement ; détail par lot NON conservé → absent) ;
//   puis second bilan, alertes de gabarit, facturation (port en mémoire, mêmes règles que les RPC MC-0) : jamais de
//   double débit ; moteur absent 24 h, échec du moteur, préalable manquant → M07 remboursé (rien de montré).
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/mission-file/missionM07.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { CodeModule } from '../billing/catalogue.ts';
import { VERSION_GRILLE, prixModuleHT, moduleMission, jetonsDepuisEur } from '../billing/catalogue.ts';
import { VERSION_GRILLE_M07, grilleM07 } from '../billing/grille-m07.ts';
import { devisDeSelection, type ValidationMission } from '../mission-carte/configurateur.ts';
import { PortFacturationMemoire, executerMission, type Executeurs, type ResultatModule } from '../mission-carte/execution.ts';
import type { ClientMissionCarte } from '../mission-carte/port-supabase.ts';
import { validerMessageBlocs, type Bloc } from '../conversation/blocs.ts';
import type { SortiesMission } from '../projet/pontMission.ts';
import { fauxClient, nouvelleBase } from '../../projet-core-v1/tests/faux-client.ts';
import { clientFictif, type Tables } from './__outils__/tablesFictives.ts';
import { identiteDeMission } from './identite.ts';
import { executeurDossierProjet } from './dossierMoteur.ts';
import { lirePoint, nouveauPoint, type PointMission } from './point.ts';
import { avancerTranche, type DepotPoint, type ExecuteurLong } from './tranche.ts';
import { blocsDeLIssue } from './fond.ts';
import { prealableM07 } from '../../copilot-chat/agent/mission-m07.ts';

const ECLN: SortiesMission = JSON.parse(readFileSync(new URL('../projet/__fixtures__/parcours-complet-1/mission-ascain-AP0350-repli-ecln.json', import.meta.url), 'utf8'));
const URBA = JSON.parse(readFileSync(new URL('../urbanisme/fixtures/parcours-integration-2/synthese-ascain-AP0350.json', import.meta.url), 'utf8')) as { synthese: Record<string, unknown>; bloc: Record<string, unknown> };
const MOTEUR_FIGE = JSON.parse(readFileSync(new URL('./__fixtures__/mission-m07-1/moteur-ascain-parcours-moteur-1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const A = '00000000-0000-4000-8000-0000000000aa';
const M = '00000000-0000-4000-8000-00000000a007';
const CONV = '00000000-0000-4000-8000-00000000c007';
const PROJET = '3f0b1c2d-4e5f-4a6b-8c7d-9e0f1a2b3c07';
const CLE = 'mc-ascain-m07';
const ADRESSE = 'Parcelle 64065000AP0350, Ascain (essai PARCOURS-COMPLET-1)';
const T0 = Date.UTC(2026, 11, 9, 14, 0, 0);
const SEL: CodeModule[] = ['M01', 'M03', 'M04', 'M05', 'M06', 'M07', 'M13'];
const ALLUME = (k: string) => ({
  COPILOT_MISSION_M07: 'actif', COPILOT_MISSION_ASYNC: 'actif', COPILOT_MISSION_MOTEUR_DOSSIER: 'actif', PROJET_CORE_ACCEPTER_V2: '1',
  COPILOT_URBA_CHIFFRES: 'actif', COPILOT_MISSION_FOND_SECRET: 'x'.repeat(40),
} as Record<string, string>)[k];
const RE_CONFORME = /\bconformes?\b/i;

/** Modules rejoués : sorties réelles figées (M03 avec ses `chiffres` lus et son bloc de contraintes réel). */
function rejeu(o: { m06?: Record<string, unknown> } = {}): Executeurs {
  const d = ECLN.donnees as Record<string, Record<string, unknown>>;
  const ex: Executeurs = {};
  for (const code of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) {
    ex[code] = () => Promise.resolve({
      blocs: code === 'M03' ? [URBA.bloc as unknown as Bloc] : [{ type: 'texte', markdown: `Sortie réelle figée de l’essai PARCOURS-COMPLET-1 — ${code}` } as Bloc],
      artefacts: [`fixture:parcours-complet-1:${code}`],
      donnees: code === 'M03' ? { ...d.M03, chiffres: URBA.synthese.chiffres } : code === 'M06' && o.m06 ? o.m06 : (d[code] ?? {}),
    } satisfies ResultatModule);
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

function monde() {
  const t: Tables = { agent_missions: [{ id: M, user_id: A, type: 'mission_carte', statut: 'en_cours', conversation_id: CONV, criteres: { cle_mission: CLE }, etat: {} }], moteur_jobs: [], agent_conceptions: [] };
  const base = nouvelleBase();
  const tf = clientFictif(t);
  const fc = fauxClient(base, A);
  const db = { rpc: tf.rpc, from: (n: string) => (['projects', 'projet_versions', 'projet_jalons'].includes(n) ? fc.from(n) : tf.from(n)) } as unknown as ClientMissionCarte;
  const identite = identiteDeMission({ id: M, user_id: A, conversation_id: CONV, projet_id: null, point: { cle_mission: CLE } as never });
  return { t, base, db, identite };
}

/** Une mission complète prête à tourner : devis 2026-12-c, validation, port, dépôt, exécutant long compté. */
function mission(o: { m06?: Record<string, unknown> } = {}) {
  const w = monde();
  let now = T0;
  const horloge = () => now;
  const devis = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const validation: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: devis.total_jetons, versionGrille: devis.version_grille, empreinteCatalogue: devis.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, horloge);
  const depot = new DepotMemoire();
  const vrai = executeurDossierProjet({ db: w.db, identite: w.identite, lire: ALLUME, horloge, nouvelUuid: () => PROJET });
  const compte = { enfiler: 0, finaliser: 0 };
  const long: ExecuteurLong = {
    enfiler: (c, k) => { compte.enfiler += 1; return vrai.enfiler(c, k); },
    lire: (id) => vrai.lire(id),
    finaliser: (r, c) => { compte.finaliser += 1; return vrai.finaliser(r, c); },
  };
  const commun = { port, depot, executeurs: rejeu(o), longs: { M07: long }, prealables: { M07: prealableM07 }, horloge, budgetMs: 3_600_000 };
  return {
    w, devis, validation, port, depot, compte, commun,
    avancer: (n: number) => { now = n; },
    lancer: () => avancerTranche({ ...commun, point: nouveauPoint({ cleMission: CLE, adresse: ADRESSE, devis, maintenant: T0 }), lancement: { validation } }),
    reprendre: async () => avancerTranche({ ...commun, point: (await depot.lire())! }),
  };
}
const nb = (port: PortFacturationMemoire, op: string, code?: CodeModule) => port.operations.filter((x) => x.op === op && (code === undefined || x.code === code)).length;
function aucunDoubleDebit(port: PortFacturationMemoire) {
  for (const c of SEL) assert.ok(nb(port, 'debiter', c) <= 1, `module ${c} débité ${nb(port, 'debiter', c)} fois`);
}

test('devis 2026-12-c : pack Faisabilité + M07 au prix de la grille active (49 € HT = 490 jetons) ; version et empreinte de la grille candidate', () => {
  const d = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  assert.equal(d.version_grille, VERSION_GRILLE_M07);
  assert.deepEqual(d.erreurs, []);
  assert.deepEqual(d.indisponibles, []);
  const m07 = d.lignes.find((l) => l.code === 'M07')!;
  assert.equal(m07.prix_base_jetons, jetonsDepuisEur(prixModuleHT(moduleMission('M07')!)));
  assert.equal(m07.prix_jetons, 490);
  assert.equal(m07.libelle, 'Conception 3D, plans, IFC et DPGF par le moteur');
  assert.deepEqual(m07.depend_de.sort(), ['M03', 'M06']);
  assert.equal(d.total_jetons, 1190 + 490, 'pack Faisabilité (1 190 jetons) + M07 (490 jetons)');
  // Sans la grille candidate (interrupteur éteint) : M07 « bientôt », hors devis.
  const actif = devisDeSelection(SEL, { maintenant: T0 });
  assert.equal(actif.version_grille, VERSION_GRILLE);
  assert.deepEqual(actif.indisponibles, [{ code: 'M07', raison: 'bientôt disponible' }]);
  assert.equal(actif.total_jetons, 1190);
});

test('chaîne complète Ascain : M01 → M03 → M05 → M06 → M07 (en attente du moteur, puis dossier) → second bilan → alertes de gabarit ; un débit par module', async () => {
  const x = mission();
  // Tranche 1 (chat) : réservation, modules edge livrés, M07 déposé dans la file (version de projet SANS bâtiment).
  const r1 = await x.lancer();
  assert.equal(r1.rapport.statut, 'a_suivre');
  for (const c of ['M01', 'M03', 'M04', 'M05', 'M06', 'M13'] as CodeModule[]) assert.equal(x.port.etat(c)?.statut, 'livre', c);
  assert.equal(x.port.etat('M07')?.statut, 'en_cours');
  assert.equal(nb(x.port, 'debiter', 'M07'), 0);
  assert.equal(nb(x.port, 'marquerVisible', 'M07'), 0);
  assert.equal(x.w.t.moteur_jobs.length, 1);
  const job = x.w.t.moteur_jobs[0];
  assert.equal(job.operation, 'dossier-projet');
  assert.equal(job.user_id, A);
  assert.equal(x.w.base.projects.length, 1);
  assert.equal(x.w.base.projet_versions.length, 1, 'une version de projet, écrite par le pont depuis la mission (sans bâtiment)');
  const entree = (job.params as { entree: { programme: Record<string, unknown>; urbanisme: Record<string, unknown>; parcelle: Record<string, unknown> } }).entree;
  assert.deepEqual(entree.programme, { sdp_m2: 1190, shab_m2: 1011.5, logements: 16 });
  assert.equal(entree.parcelle.idu, '64065000AP0350');
  assert.equal(entree.urbanisme.hauteur_max_m, 7, 'hauteur LUE (UC 10, p. 28) transmise au moteur');
  assert.equal(JSON.stringify(entree).includes('longueur'), false, 'aucun gabarit calculé côté site');

  // Tranche 2 (route planifiée, 1 min plus tard) : le moteur n'a pas pris le travail → « en attente du moteur », rien de débité.
  x.avancer(T0 + 60_000);
  const r2 = await x.reprendre();
  assert.equal(r2.rapport.statut, 'a_suivre');
  assert.equal(r2.point.modules.M07?.travail?.etat, 'attente_moteur');
  assert.match(String(r2.point.modules.M07?.travail?.libelle), /en attente du moteur/);
  const av = blocsDeLIssue(r2, x.port, CLE);
  assert.ok(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(av.blocs)) }).ok);
  assert.match(JSON.stringify(av.blocs), /en attente du moteur/);
  assert.equal(x.w.t.moteur_jobs.length, 1, 'aucun second dépôt');
  assert.equal(nb(x.port, 'debiter', 'M07'), 0);

  // Le moteur SIMULÉ rend la sortie réelle figée de PARCOURS-MOTEUR-1.
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  x.avancer(T0 + 120_000);
  const r3 = await x.reprendre();
  assert.equal(r3.rapport.statut, 'terminee');
  assert.equal(x.port.etat('M07')?.statut, 'livre');
  assert.equal(x.compte.enfiler, 1);
  assert.equal(x.compte.finaliser, 1);
  const bilan = r3.rapport.bilan!;
  assert.equal(bilan.totalDebite, x.devis.total_jetons, 'tout est dû : 1 680 jetons');
  assert.equal(bilan.totalRembourse, 0);
  assert.equal(nb(x.port, 'debiter', 'M07'), 1);
  aucunDoubleDebit(x.port);

  // Résultat de M07 : dossier projet + second bilan (bouton « Retenir ce bilan ») + contrôle du gabarit (3 dépassements).
  const em = r3.point.emissions.filter((e) => e.code === 'M07' && !e.partiel);
  assert.equal(em.length, 1);
  const blocs = em[0].blocs as Bloc[];
  assert.deepEqual(blocs.map((b) => b.type), ['synthese_financiere', 'texte', 'action', 'contraintes_reglementaires']);
  const v = validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(blocs)) });
  assert.ok(v.ok && v.message!.blocs.every((b) => b.type !== 'bloc_invalide'), JSON.stringify(v.erreurs));
  const s = blocs[0] as unknown as { avertissements: string[] };
  assert.ok(s.avertissements.some((a) => /Gabarit du moteur : 3 dépassement\(s\) à vérifier par un professionnel/.test(a)));
  assert.ok(s.avertissements.some((a) => /Détail par lot non transmis par le moteur : total HT 2 048 570 € repris en un seul poste/.test(a)));
  const md = (blocs[1] as { markdown: string }).markdown;
  assert.match(md, /R\+1 « collectif » 42,5 × 14 m/);
  assert.match(md, /DPGF 18 lots \(2 048 570 € HT hors aléas \+ 102 429 € d'aléas/);
  assert.match(md, /7,44 m mesurés > 7 m/);
  assert.match(md, /Aucun remplacement automatique/);
  assert.ok(!RE_CONFORME.test(JSON.stringify(blocs)));
  const donnees = r3.point.modules.M07!.resultat!.donnees as { dossier_projet: Record<string, unknown>; second_bilan: { retenu: boolean }; controle_gabarit: { depassements: number } };
  assert.equal(donnees.dossier_projet.total_ht, 2048570);
  assert.equal(donnees.dossier_projet.aleas_ht, 102429);
  assert.equal(donnees.dossier_projet.lots, 0, 'détail par lot non conservé par PARCOURS-MOTEUR-1 : jamais reconstitué');
  assert.equal(donnees.second_bilan.retenu, false, 'le bilan de M13 n’est pas remplacé');
  assert.equal(donnees.controle_gabarit.depassements, 3);
  const recap = blocsDeLIssue(r3, x.port, CLE).blocs;
  assert.ok(validerMessageBlocs({ version: 1, blocs: JSON.parse(JSON.stringify(recap)) }).ok);
});

test('coupure juste après le résultat de M07 (avant son débit) : relivré sans nouveau calcul, débité UNE fois', async () => {
  const x = mission();
  await x.lancer();
  const job = x.w.t.moteur_jobs[0];
  job.statut = 'termine';
  job.resultat = JSON.parse(JSON.stringify(MOTEUR_FIGE));
  x.avancer(T0 + 60_000);
  x.depot.couperApres = (p) => !!p.modules.M07?.resultat;
  const coupee = await Promise.race([x.reprendre(), new Promise<'coupee'>((r) => setTimeout(() => r('coupee'), 50))]);
  assert.equal(coupee, 'coupee');
  assert.equal(nb(x.port, 'debiter', 'M07'), 0);
  x.avancer(T0 + 120_000);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  assert.equal(x.compte.finaliser, 1, 'pas de nouveau calcul');
  assert.equal(nb(x.port, 'debiter', 'M07'), 1);
  aucunDoubleDebit(x.port);
  assert.equal(r.rapport.bilan!.totalDebite, x.devis.total_jetons);
});

test('moteur absent 24 h : M07 arrêté et REMBOURSÉ (rien de montré), le reste dû ; jamais d’échec silencieux', async () => {
  const x = mission();
  await x.lancer();
  x.avancer(T0 + 25 * 3600_000);
  const r = await x.reprendre();
  assert.equal(r.rapport.statut, 'terminee');
  const l = r.rapport.bilan!.lignes.find((y) => y.code === 'M07')!;
  assert.equal(l.jetonsDebites, 0);
  assert.equal(l.jetonsRembourses, 490);
  assert.match(String(l.raison), /n’a pas pris ce travail en 24 h/);
  assert.equal(nb(x.port, 'marquerVisible', 'M07'), 0);
  assert.equal(r.rapport.bilan!.totalDebite, x.devis.total_jetons - 490);
  aucunDoubleDebit(x.port);
});

test('échec du moteur : M07 remboursé avec la raison du moteur ; préalable manquant : remboursé, rien déposé dans la file', async () => {
  const x = mission();
  await x.lancer();
  const job = x.w.t.moteur_jobs[0];
  job.statut = 'echec';
  job.erreur = 'maquette déjà présente sur la version (essai)';
  const r = await x.reprendre();
  const l = r.rapport.bilan!.lignes.find((y) => y.code === 'M07')!;
  assert.equal(l.jetonsRembourses, 490);
  assert.match(String(l.raison), /maquette déjà présente/);

  // M06 livré sans programme exploitable : le préalable refuse M07 avant tout dépôt.
  const y = mission({ m06: { terrain_bati: false } });
  const r2 = await y.lancer();
  assert.equal(r2.rapport.statut, 'terminee');
  const l2 = r2.rapport.bilan!.lignes.find((z) => z.code === 'M07')!;
  assert.equal(l2.jetonsRembourses, 490);
  assert.match(String(l2.raison), /préalable de M07/);
  assert.equal(y.w.t.moteur_jobs.length, 0);
  assert.equal(y.compte.enfiler, 0);
});

test('interrupteur éteint : une validation 2026-12-c est refusée (grille active), rien n’est réservé', async () => {
  const d = devisDeSelection(SEL, { maintenant: T0, grille: grilleM07() });
  const v: ValidationMission = { missionId: CLE, selection: SEL, totalJetons: d.total_jetons, versionGrille: d.version_grille, empreinteCatalogue: d.empreinte_catalogue, adresse: ADRESSE };
  const port = new PortFacturationMemoire(5000, () => T0);
  const r = await executerMission({ devis: devisDeSelection(SEL, { maintenant: T0 }), validation: v, executeurs: rejeu(), port, maintenant: T0 });
  assert.equal(r.statut, 'refusee');
  assert.match(String(r.raison), /grille de prix a changé/);
  assert.equal(port.operations.length, 0);
});
