// src/spaces/copilot/plans-navigateur/reponsesPlan.test.ts
// LECTURE-REPONSES-1 : réponse à une question de la carte d'un plan lu sur cet appareil → relecture avec les réponses,
// dépôt remplacé, bloc ```mimmoza-plan-reponses``` (réponses exactes) relu tel quel par le serveur ; bulle sans bloc ;
// interrupteur du site éteint = comportement d'avant. Worker et stockage FACTICES ; aucun réseau.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { blocPlanReponses, lectureReponsesActiveSite, reponsesPrecedentes, reponseStructuree, sansBlocPlanReponses } from './blocReponsesPlan.ts';
import { cheminDuPlanDeLOnglet, memoriserPlanDeLOnglet, messageReponseAvecLecture, oublierPlansDeLOnglet, planDeLOnglet, relirePlanAvecReponses } from './reponsesPlan.ts';
import { lirePlanPourPiece } from './lecturePlanPiece.ts';
import type { IssueLecturePlan, OptionsLecturePlan } from './lecturePlanNavigateur.ts';
import { messageReponsePlan } from '../rendu/cartePlan.ts';
import { texteBulleUtilisateur } from '../rendu/extraction.ts';
import { cheminLectureNavigateur, FORMAT_LECTURE_NAVIGATEUR, type LectureNavigateur } from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';
import { lireBlocPlanReponses } from '../../../../supabase/functions/copilot-chat/agent/lecture-reponses.ts';

const UID = '0a0a0a0a-0000-4000-8000-000000000001';
const CHEMIN = `${UID}/0c0c0c0c-0000-4000-8000-000000000002/20261203-101500-planche-a0.pdf`;
const HSP = { id: 'q-hsp', priorite: 'importante', question: 'Quelle est la hauteur sous plafond ?', choix: ['2,50 m', '2,60 m', '2,70 m', 'Autre'], proposition: '2,5' };
const NIV = { id: 'q-nombre-niveaux', priorite: 'bloquante', question: 'Combien de niveaux ?', choix: ['1 (RDC seul)', '2 (R+1)', '3 (R+2)', '4 (R+3)', 'Autre'], proposition: null };
const PC = { memoireGo: 8, coeurs: 8, worker: true };

/** Lecteur factice : rend une lecture faite avec les réponses reçues (comme le Worker). */
function lecteur(issue?: (o: OptionsLecturePlan) => IssueLecturePlan) {
  const appels: OptionsLecturePlan[] = [];
  const lire = async (o: OptionsLecturePlan): Promise<IssueLecturePlan> => {
    appels.push(o);
    if (issue) return issue(o);
    const lecture: LectureNavigateur = { format: FORMAT_LECTURE_NAVIGATEUR, chemin: o.chemin, options: { reponses: { ...(o.reponses ?? {}) } }, plan: { resume: 'x' }, lecteur: { pdfjs: '6.2.108', dureeMs: 9000, memoireGo: 8, coeurs: 8 } };
    return { ok: true, lecture, essaiMs: 80 };
  };
  return { lire, appels };
}
function stockage() {
  const depots: { chemin: string; json: unknown }[] = []; const suppressions: string[] = [];
  return {
    depots, suppressions,
    deposer: async (c: string, b: Blob) => { depots.push({ chemin: c, json: JSON.parse(await b.text()) }); },
    supprimer: async (c: string) => { suppressions.push(c); },
  };
}

test('interrupteur du site : VITE_MPP_LECTURE_REPONSES=actif strict, éteint par défaut (et sous Node)', () => {
  assert.equal(lectureReponsesActiveSite(), false);
  assert.equal(lectureReponsesActiveSite(null), false);
  assert.equal(lectureReponsesActiveSite({ VITE_MPP_LECTURE_REPONSES: 'oui' }), false);
  assert.equal(lectureReponsesActiveSite({ VITE_MPP_LECTURE_REPONSES: 'actif' }), true);
});

test('choix de la carte → réponse exacte (valeurs sûres seulement ; « Autre » reste une réponse libre)', () => {
  assert.deepEqual(reponseStructuree(HSP, '2,60 m'), { cle: 'hauteurSousPlafondM', valeur: 2.6 });
  assert.equal(reponseStructuree(HSP, 'Autre'), null);
  assert.deepEqual(reponseStructuree(NIV, '2 (R+1)'), { cle: 'nombreNiveaux', valeur: 2 });
  assert.deepEqual(reponseStructuree({ id: 'q-nombre-niveaux', proposition: '3' }, 'Oui'), { cle: 'nombreNiveaux', valeur: 3 });
  assert.equal(reponseStructuree({ id: 'q-nombre-niveaux', proposition: '3' }, 'Non, je précise'), null);
  assert.deepEqual(reponseStructuree({ id: 'q-dalle', proposition: '0,20' }, '0,23 m'), { cle: 'epaisseurDalleM', valeur: 0.23 });
  assert.deepEqual(reponseStructuree({ id: 'q-toit', proposition: null }, 'Deux pans'), { cle: 'formeToit', valeur: 'deux_pans' });
  assert.deepEqual(reponseStructuree({ id: 'q-toit', proposition: null }, 'Toit-terrasse'), { cle: 'formeToit', valeur: 'terrasse' });
  assert.deepEqual(reponseStructuree({ id: 'q-niveau-n1', proposition: 'R+2' }, 'Rez-de-chaussée'), { cle: 'indexNiveauPlan', valeur: 0 });
  assert.deepEqual(reponseStructuree({ id: 'q-niveau-n1', proposition: 'R+2' }, 'R+2'), { cle: 'indexNiveauPlan', valeur: 2 });
  assert.deepEqual(reponseStructuree({ id: 'q-niveau-n1', proposition: null }, 'Sous-sol'), { cle: 'indexNiveauPlan', valeur: -1 });
  assert.equal(reponseStructuree({ id: 'q-niveau-n1', proposition: null }, 'Étage courant'), null);
  assert.equal(reponseStructuree({ id: 'q-rue', proposition: null }, 'En haut'), null, 'pas une réponse de l’analyse');
  assert.equal(reponseStructuree({ id: 'q-echelle', proposition: null }, 'Oui'), null);
  assert.deepEqual(reponsesPrecedentes({ nombreNiveaux: 2, adresse: 'x', formeToit: 'plat', bizarre: {} }), { nombreNiveaux: 2, formeToit: 'plat' });
  assert.deepEqual(reponsesPrecedentes('x'), {});
});

test('bloc : relu tel quel par le serveur, masqué dans la bulle de l’utilisateur', () => {
  const texte = `${messageReponsePlan(HSP, '2,60 m', 'planche-a0.pdf')}\n\n${blocPlanReponses({ chemin: CHEMIN, reponses: { nombreNiveaux: 2, hauteurSousPlafondM: 2.6 }, lecture: 'relue' })}`;
  assert.deepEqual(lireBlocPlanReponses(texte), { chemin: CHEMIN, reponses: { nombreNiveaux: 2, hauteurSousPlafondM: 2.6 }, lecture: 'relue' });
  assert.deepEqual(sansBlocPlanReponses(texte), { visible: messageReponsePlan(HSP, '2,60 m', 'planche-a0.pdf'), bloc: true });
  assert.deepEqual(texteBulleUtilisateur(texte), { visible: messageReponsePlan(HSP, '2,60 m', 'planche-a0.pdf'), action: false });
  assert.deepEqual(sansBlocPlanReponses('Bonjour'), { visible: 'Bonjour', bloc: false });
});

test('relecture : lecture avec les réponses, ancien résultat retiré puis remplacé ; échecs sans dépôt', async () => {
  oublierPlansDeLOnglet();
  const s = stockage();
  assert.equal(await relirePlanAvecReponses(CHEMIN, { nombreNiveaux: 2 }, { lire: lecteur().lire, supprimer: s.supprimer }), 'absente', 'fichier plus dans la page');
  memoriserPlanDeLOnglet(CHEMIN, { fichier: new Blob([new Uint8Array([1, 2, 3])]), deposer: s.deposer });
  const l = lecteur();
  const etapes: string[] = [];
  assert.equal(await relirePlanAvecReponses(CHEMIN, { nombreNiveaux: 2 }, { lire: l.lire, supprimer: s.supprimer, appareil: PC, surEtape: (t) => etapes.push(t) }), 'relue');
  assert.deepEqual(l.appels[0]!.reponses, { nombreNiveaux: 2 });
  assert.deepEqual([...l.appels[0]!.octets], [1, 2, 3]);
  assert.deepEqual(s.suppressions, [cheminLectureNavigateur(CHEMIN)]);
  assert.equal(s.depots.length, 1);
  assert.equal(s.depots[0]!.chemin, cheminLectureNavigateur(CHEMIN));
  assert.deepEqual((s.depots[0]!.json as LectureNavigateur).options.reponses, { nombreNiveaux: 2 });
  assert.match(etapes[0]!, /^Relecture du plan « planche-a0\.pdf » sur cet appareil/);
  assert.equal(await relirePlanAvecReponses(CHEMIN, { nombreNiveaux: 3 }, { lire: lecteur(() => ({ ok: false, motif: 'annule', message: 'annulée' })).lire, supprimer: s.supprimer }), 'echec');
  assert.equal(s.depots.length, 1, 'lecture ratée : rien de retiré ni déposé');
  assert.equal(s.suppressions.length, 1);
  memoriserPlanDeLOnglet(CHEMIN, { fichier: new Blob([new Uint8Array([1])]), deposer: async () => { throw new Error('refus'); } });
  assert.equal(await relirePlanAvecReponses(CHEMIN, { nombreNiveaux: 3 }, { lire: lecteur().lire, supprimer: s.supprimer }), 'echec');
});

test('message de réponse : relecture puis bloc des réponses CUMULÉES ; sans fichier, bloc « absente » ; réponse libre inchangée', async () => {
  oublierPlansDeLOnglet();
  const s = stockage();
  // Réponse libre : message d'avant, rien relu.
  const l0 = lecteur();
  assert.equal(await messageReponseAvecLecture({ question: HSP, choix: 'Autre', fichier: 'planche-a0.pdf', source: { chemin: CHEMIN } }, { lire: l0.lire }), messageReponsePlan(HSP, 'Autre', 'planche-a0.pdf'));
  // Plan inconnu (ni dans la page, ni dans la carte) : message d'avant.
  assert.equal(await messageReponseAvecLecture({ question: HSP, choix: '2,60 m', fichier: 'planche-a0.pdf' }, { lire: l0.lire }), messageReponsePlan(HSP, '2,60 m', 'planche-a0.pdf'));
  // Plan connu par la carte seulement (page rechargée) : bloc « absente », aucune lecture.
  const m0 = await messageReponseAvecLecture({ question: HSP, choix: '2,60 m', fichier: 'planche-a0.pdf', source: { chemin: CHEMIN, entree: { reponses: { nombreNiveaux: 2 } } } }, { lire: l0.lire });
  assert.deepEqual(lireBlocPlanReponses(m0), { chemin: CHEMIN, reponses: { nombreNiveaux: 2, hauteurSousPlafondM: 2.6 }, lecture: 'absente' });
  assert.equal(l0.appels.length, 0);
  // Plan dans la page : relu avec les réponses de l'appel précédent + la nouvelle.
  memoriserPlanDeLOnglet(CHEMIN, { fichier: new Blob([new Uint8Array([7])]), deposer: s.deposer });
  assert.equal(cheminDuPlanDeLOnglet('planche-a0.pdf'), CHEMIN);
  const l = lecteur();
  const annulation = new AbortController();
  const m1 = await messageReponseAvecLecture({ question: NIV, choix: '2 (R+1)', fichier: 'planche-a0.pdf', source: { chemin: CHEMIN, entree: { reponses: { formeToit: 'plat' } } }, signal: annulation.signal }, { lire: l.lire, supprimer: s.supprimer });
  assert.ok(m1.startsWith(`${messageReponsePlan(NIV, '2 (R+1)', 'planche-a0.pdf')}\n\n\`\`\`mimmoza-plan-reponses\n`));
  assert.deepEqual(lireBlocPlanReponses(m1), { chemin: CHEMIN, reponses: { formeToit: 'plat', nombreNiveaux: 2 }, lecture: 'relue' });
  assert.equal(l.appels[0]!.signal, annulation.signal, 'annulable depuis la carte');
  assert.deepEqual((s.depots.at(-1)!.json as LectureNavigateur).options.reponses, { formeToit: 'plat', nombreNiveaux: 2 }, 'dépôt = réponses du bloc');
  // Réponse suivante (autre question de la même carte) : toutes les réponses données jusque-là.
  const m2 = await messageReponseAvecLecture({ question: HSP, choix: '2,70 m', fichier: 'planche-a0.pdf', source: { chemin: CHEMIN, entree: { reponses: {} } } }, { lire: l.lire, supprimer: s.supprimer });
  assert.deepEqual(lireBlocPlanReponses(m2)!.reponses, { formeToit: 'plat', nombreNiveaux: 2, hauteurSousPlafondM: 2.7 });
  // Relecture ratée : la réponse part quand même, bloc « echec », et elle compte pour la suivante.
  const m3 = await messageReponseAvecLecture({ question: { id: 'q-dalle', question: 'Dalle ?', proposition: null }, choix: '0,25 m', fichier: 'planche-a0.pdf' }, { lire: lecteur(() => ({ ok: false, motif: 'echec', message: 'x' })).lire, supprimer: s.supprimer });
  assert.equal(lireBlocPlanReponses(m3)!.lecture, 'echec');
  assert.deepEqual(planDeLOnglet(CHEMIN)!.reponses, { formeToit: 'plat', nombreNiveaux: 2, hauteurSousPlafondM: 2.7, epaisseurDalleM: 0.25 });
  oublierPlansDeLOnglet();
});

test('dépôt d’une pièce : fichier gardé dans la page seulement si demandé (interrupteur éteint : comme avant)', async () => {
  oublierPlansDeLOnglet();
  const s = stockage();
  const lire = lecteur().lire;
  const base = { fichier: new Blob([new Uint8Array(12 * 1024 * 1024)]), type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer: s.deposer, lire };
  const r0 = await lirePlanPourPiece(base);
  assert.ok(r0.lecturePath, 'plan lourd lu sur l’appareil');
  assert.equal(planDeLOnglet(CHEMIN), null, 'interrupteur éteint : rien gardé');
  await lirePlanPourPiece({ ...base, memoriser: true });
  assert.ok(planDeLOnglet(CHEMIN));
  oublierPlansDeLOnglet();
});

test('règle de dépôt du bucket : le résultat d’une lecture du navigateur est accepté (il était refusé), rien d’autre ne change', async () => {
  const { readFileSync } = await import('node:fs');
  const motif = (f: string) => new RegExp(/storage\.filename\(name\) ~ '([^']+)'/.exec(readFileSync(new URL(`../../../../supabase/${f}`, import.meta.url), 'utf8'))![1]!);
  const avant = motif('migrations/20261201120500_import_plans_pieces_jointes.sql');
  const apres = motif('migrations/20261203141500_lecture_plan_navigateur_depot.sql');
  const retour = motif('migrations_rollback/20261203141500_lecture_plan_navigateur_depot_rollback.sql');
  const nom = (c: string) => c.split('/').pop()!;
  for (const c of [cheminLectureNavigateur(CHEMIN), cheminLectureNavigateur(CHEMIN.replace(/\.pdf$/, '.dxf'))]) {
    assert.equal(avant.test(nom(c)), false, 'refusé avant cette migration');
    assert.equal(apres.test(nom(c)), true);
    assert.equal(retour.test(nom(c)), false);
  }
  for (const n of ['20261203-101500-a.pdf', '20261203-101500-a.pdf.texte.json', '20261203-101500-a.dxf', '20261203-101500-a.png', '20261203-101500-a.png.lecture-plan.json', 'a.pdf.lecture-plan.json', '20261203-101500-a.json']) {
    assert.equal(apres.test(n), avant.test(n), `inchangé : ${n}`);
  }
  assert.equal(retour.source, avant.source, 'retour arrière = règle d’avant');
});
