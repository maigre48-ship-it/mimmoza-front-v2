// src/spaces/copilot/plans-navigateur/lecturePlanNavigateur.test.ts
// CALCULS-NAVIGATEUR-1 : pilote du Worker (progression, annulation, délai, erreurs), corps du Worker, branchement des
// pièces jointes. Worker FACTICE (le vrai ne tourne que dans un navigateur) ; paquet factice ; aucun réseau.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { lirePlanDansLeNavigateur, type WorkerLecture } from './lecturePlanNavigateur.ts';
import { traiterMessageLecteur, type MessageDuLecteurPlan } from './lecturePlanCoeur.ts';
import { corpsResultatSeul, lirePlanPourPiece } from './lecturePlanPiece.ts';
import { cheminLectureNavigateur, FORMAT_LECTURE_NAVIGATEUR, type LectureNavigateur } from '../../../../supabase/functions/_shared/plansNavigateur/contrat.ts';

const CHEMIN = '0a0a0a0a-0000-4000-8000-000000000001/0c0c0c0c-0000-4000-8000-000000000002/20261203-101500-planche.pdf';
const PC = { memoireGo: 8, coeurs: 8, worker: true };
const LECTURE: LectureNavigateur = { format: FORMAT_LECTURE_NAVIGATEUR, chemin: CHEMIN, options: { reponses: {} }, plan: { resume: 'x' }, lecteur: { pdfjs: '6.2.108', dureeMs: 12_000, memoireGo: 8, coeurs: 8 } };

/** Worker factice : `repondre` décide des messages renvoyés ; garde la trace de terminate et du transfert. */
function fauxWorker(repondre: (w: WorkerLecture & { transferts: number; termine: boolean }, m: unknown) => void) {
  const w = {
    onmessage: null, onerror: null, transferts: 0, termine: false,
    postMessage(m: unknown, t?: Transferable[]) { this.transferts = t?.length ?? 0; queueMicrotask(() => repondre(w, m)); },
    terminate() { this.termine = true; },
  } as WorkerLecture & { transferts: number; termine: boolean };
  return w;
}
const emettre = (w: WorkerLecture, data: MessageDuLecteurPlan) => w.onmessage?.({ data });

test('pilote : progression relayée, résultat rendu, Worker terminé, octets de l’appelant intacts', async () => {
  const octets = new Uint8Array([1, 2, 3]);
  const parts: number[] = [];
  const w = fauxWorker((x, m) => {
    assert.equal((m as { type: string }).type, 'lire');
    emettre(x, { type: 'progression', progression: { etape: 'dessin', part: 0.3, texte: 'page 1 / 1' } });
    emettre(x, { type: 'ok', lecture: LECTURE, essaiMs: 90, voie: { voie: 'navigateur', raison: 'ok', estimationS: 20, memoireEstimeeMo: 540 } });
  });
  const r = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets, appareil: PC, creerWorker: () => w, surProgression: (p) => parts.push(p) });
  assert.equal(r.ok, true);
  assert.deepEqual(parts, [0.3]);
  assert.equal(w.termine, true); assert.equal(w.transferts, 1);
  assert.deepEqual([...octets], [1, 2, 3]);
});

test('pilote : ANNULATION → Worker terminé, issue « annule »', async () => {
  const ctl = new AbortController();
  const w = fauxWorker((x) => { emettre(x, { type: 'progression', progression: { etape: 'dessin', part: 0.1, texte: '…' } }); ctl.abort(); });
  const r = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets: new Uint8Array(4), appareil: PC, creerWorker: () => w, signal: ctl.signal });
  assert.equal(r.ok, false); assert.equal(!r.ok && r.motif, 'annule'); assert.equal(w.termine, true);
});

test('pilote : délai dépassé, erreur du Worker, autre voie, Worker impossible', async () => {
  const muet = fauxWorker(() => undefined);
  const r1 = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets: new Uint8Array(1), appareil: PC, creerWorker: () => muet, delaiMaxMs: 30 });
  assert.equal(!r1.ok && r1.motif, 'delai'); assert.equal(muet.termine, true);
  const r2 = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets: new Uint8Array(1), appareil: PC, creerWorker: () => fauxWorker((x) => emettre(x, { type: 'erreur', message: 'boum' })) });
  assert.equal(!r2.ok && r2.motif, 'echec'); assert.match(!r2.ok ? r2.message : '', /boum/);
  const r3 = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets: new Uint8Array(1), appareil: PC, creerWorker: () => fauxWorker((x) => emettre(x, { type: 'autre-voie', essaiMs: 900, voie: { voie: 'service-moteur', raison: 'lecture estimée à 400 s sur cet appareil' } })) });
  assert.equal(!r3.ok && r3.motif, 'autre-voie');
  const r4 = await lirePlanDansLeNavigateur({ chemin: CHEMIN, octets: new Uint8Array(1), appareil: PC, creerWorker: () => { throw new Error('pas de Worker'); } });
  assert.equal(!r4.ok && r4.motif, 'indisponible');
});

test('corps du Worker : appareil trop lent → « autre-voie » sans lecture ; erreur du paquet → « erreur »', async () => {
  const recus: MessageDuLecteurPlan[] = [];
  let lu = 0;
  const paquet = { analyserPlan: async () => { lu += 1; return {}; }, poidsImagesPdf: () => ({ images: 0, octetsImages: 0 }) };
  const lourd = new Uint8Array(12 * 1024 * 1024);
  await traiterMessageLecteur({ type: 'lire', chemin: CHEMIN, octets: lourd, appareil: { memoireGo: 1, coeurs: 2, worker: true } }, { paquet, pdfjs: { getDocument: () => { throw new Error('non'); } }, poster: (m) => recus.push(m) });
  assert.equal(lu, 0); assert.equal(recus.at(-1)?.type, 'autre-voie');
  recus.length = 0;
  const casse = { analyserPlan: async () => { throw new Error('paquet en panne'); }, poidsImagesPdf: () => ({ images: 0, octetsImages: 0 }) };
  await traiterMessageLecteur({ type: 'lire', chemin: CHEMIN, octets: lourd, appareil: PC }, { paquet: casse, pdfjs: { getDocument: () => { throw new Error('non'); } }, poster: (m) => recus.push(m) });
  assert.equal(recus.at(-1)?.type, 'erreur');
});

test('pièce jointe : planche lourde lue → résultat SEUL déposé à côté ; annulation ou échec → voie habituelle, dite', async () => {
  const depots: { chemin: string; octets: number }[] = [];
  const fichier = new Blob([new Uint8Array(12 * 1024 * 1024)], { type: 'application/pdf' });
  const deposer = async (chemin: string, b: Blob) => { depots.push({ chemin, octets: b.size }); };
  const ok = await lirePlanPourPiece({ fichier, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer, lire: async () => ({ ok: true, lecture: LECTURE, essaiMs: 80 }) });
  assert.equal(ok.lecturePath, cheminLectureNavigateur(CHEMIN));
  assert.deepEqual(depots.map((d) => d.chemin), [cheminLectureNavigateur(CHEMIN)]);
  assert.ok(depots[0]!.octets < 1024, 'seul le résultat part (pas les 12 Mo)');
  assert.match(ok.detail ?? '', /Plan lu sur cet appareil en 12 s/);
  const an = await lirePlanPourPiece({ fichier, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer, lire: async () => ({ ok: false, motif: 'annule', message: 'x' }) });
  assert.equal(an.lecturePath, null); assert.match(an.detail ?? '', /annulée : le plan sera lu par le service de calcul de Mimmoza/);
  const sans = await lirePlanPourPiece({ fichier, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: { ...PC, worker: false }, deposer, lire: async () => { throw new Error('ne doit pas être appelé'); } });
  assert.match(sans.detail ?? '', /Planche lourde : le plan sera lu par le service de calcul de Mimmoza/);
  const leger = await lirePlanPourPiece({ fichier: new Blob([new Uint8Array(1000)]), type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer, lire: async () => { throw new Error('ne doit pas être appelé'); } });
  assert.deepEqual(leger, { lecturePath: null, detail: null });
  const casse = await lirePlanPourPiece({ fichier, type: 'application/pdf', chemin: CHEMIN, pages: 1, appareil: PC, deposer: async () => { throw new Error('réseau'); }, lire: async () => ({ ok: true, lecture: LECTURE, essaiMs: 80 }) });
  assert.equal(casse.lecturePath, null); assert.match(casse.detail ?? '', /résultat non envoyé/);
});

test('voie « résultat seul » : corps de l’appel sans PDF', () => {
  const c = corpsResultatSeul(LECTURE, { conversationId: '0c0c0c0c-0000-4000-8000-000000000002', adresse: '1 rue FICTIVE' });
  assert.deepEqual(c['pieces_jointes'], [CHEMIN]);
  assert.equal(c['adresse'], '1 rue FICTIVE');
  assert.equal((c['lecture_navigateur'] as LectureNavigateur).format, FORMAT_LECTURE_NAVIGATEUR);
  assert.equal(c['reponses'], undefined);
});
