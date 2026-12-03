// src/spaces/copilot/plans-navigateur/capaciteAppareil.test.ts — CALCULS-NAVIGATEUR-1 : règles de choix de la voie.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { choisirVoie, dureeEstimeeS, ESSAI_REF_MS, essaiCalcul, estCandidatLecture, lireAppareil, memoireEstimeeMo, SEUIL_LOURD_PDF, TAILLE_MAX_PDF } from './capaciteAppareil.ts';

const MO = 1024 * 1024;
const PC = { memoireGo: 8, coeurs: 8, worker: true };

test('lireAppareil : ne devine rien (null si non exposé)', () => {
  assert.deepEqual(lireAppareil({ deviceMemory: 8, hardwareConcurrency: 12 }, true), { memoireGo: 8, coeurs: 12, worker: true });
  assert.deepEqual(lireAppareil({}, false), { memoireGo: null, coeurs: null, worker: false });
  assert.deepEqual(lireAppareil({ deviceMemory: 'x', hardwareConcurrency: -1 }, true), { memoireGo: null, coeurs: null, worker: true });
});

test('plan léger : le serveur le lit (rien à faire sur l’appareil)', () => {
  assert.equal(choisirVoie({ format: 'pdf', octets: 2 * MO, octetsDessin: 300 * 1024, appareil: PC }).voie, 'serveur');
  assert.equal(choisirVoie({ format: 'dxf', octets: 400 * 1024, appareil: PC }).voie, 'serveur');
  assert.equal(choisirVoie({ format: 'pdf', octets: 40 * MO, pages: 180, appareil: PC }).voie, 'serveur', 'document de 180 pages : pas une planche');
});

test('planche lourde (planche A0 de 35 Mo, 1,9 Mo de dessin) sur un PC : navigateur', () => {
  const v = choisirVoie({ format: 'pdf', octets: 35_111_725, octetsDessin: 1_992_312, appareil: PC, essaiMs: ESSAI_REF_MS });
  assert.equal(v.voie, 'navigateur');
  if (v.voie === 'navigateur') {
    assert.ok(v.estimationS >= 15 && v.estimationS <= 40, `estimation ${v.estimationS} s (mesuré : 15 à 29 s sur la VM)`);
    assert.ok(v.memoireEstimeeMo >= 500 && v.memoireEstimeeMo <= 600, `mémoire ${v.memoireEstimeeMo} Mo (mesuré : ~0,5 Go)`);
  }
});

test('repli vers le service moteur : sans Worker, mémoire faible, appareil trop lent', () => {
  const lourd = { format: 'pdf' as const, octets: 35 * MO, octetsDessin: 2 * MO };
  assert.match(JSON.stringify(choisirVoie({ ...lourd, appareil: { ...PC, worker: false } })), /service-moteur/);
  const faible = choisirVoie({ ...lourd, appareil: { memoireGo: 2, coeurs: 4, worker: true } });
  assert.equal(faible.voie, 'service-moteur'); assert.match(faible.raison, /mémoire/);
  assert.equal(choisirVoie({ ...lourd, appareil: PC, essaiMs: ESSAI_REF_MS * 8 }).voie, 'navigateur', '8 fois plus lent : encore moins de 3 min');
  const lent = choisirVoie({ ...lourd, octetsDessin: 10 * MO, appareil: PC, essaiMs: ESSAI_REF_MS * 8 });
  assert.equal(lent.voie, 'service-moteur'); assert.match(lent.raison, /estimée/);
  assert.equal(choisirVoie({ ...lourd, appareil: { memoireGo: null, coeurs: 2, worker: true } }).voie, 'service-moteur');
  assert.equal(choisirVoie({ ...lourd, appareil: { memoireGo: 4, coeurs: 4, worker: true }, essaiMs: 150 }).voie, 'navigateur', '4 Go, 4 cœurs : capable');
});

test('fichier hors limites : message clair', () => {
  const v = choisirVoie({ format: 'pdf', octets: TAILLE_MAX_PDF + 1, appareil: PC });
  assert.equal(v.voie, 'impossible'); assert.match(v.raison, /plan par niveau/);
});

test('estimations et essai', () => {
  assert.ok(memoireEstimeeMo(35 * MO) > memoireEstimeeMo(5 * MO));
  assert.ok(dureeEstimeeS(35 * MO, 2 * MO, ESSAI_REF_MS * 2, 8) > dureeEstimeeS(35 * MO, 2 * MO, ESSAI_REF_MS, 8));
  const ms = essaiCalcul();
  assert.ok(ms > 0 && ms < 5000);
});

test('candidats à la lecture sur l’appareil', () => {
  assert.equal(estCandidatLecture({ type: 'application/pdf', octets: SEUIL_LOURD_PDF + 1, pages: 1 }), 'pdf');
  assert.equal(estCandidatLecture({ type: 'application/pdf', octets: 300 * 1024, pages: 1 }), null);
  assert.equal(estCandidatLecture({ type: 'application/pdf', octets: 40 * MO, pages: 300 }), null, 'règlement de PLU');
  assert.equal(estCandidatLecture({ type: 'image/vnd.dxf', octets: 3 * MO }), 'dxf');
  assert.equal(estCandidatLecture({ type: 'image/png', octets: 3 * MO }), null);
});
