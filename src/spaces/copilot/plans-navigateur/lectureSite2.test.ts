// src/spaces/copilot/plans-navigateur/lectureSite2.test.ts
// LECTURE-SITE-2 : la lecture sur l'appareil (cœur du Worker) appelle le paquet importPlans avec `lectureRaster: false`,
// comme import-plans-v1 : le site n'a ni décodeur d'image ni OCR (la lecture des scans est celle du Studio, LECTURE-PLANS-24).
// Paquet FACTICE (options relevées) ; pdf.js factice ; aucun réseau.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { lirePlanCoeur } from './lecturePlanCoeur.ts';

const CHEMIN = '0a0a0a0a-0000-4000-8000-000000000001/0c0c0c0c-0000-4000-8000-000000000002/20261211-090000-scan-rdc.pdf';

test('cœur de la lecture navigateur : analyserPlan reçoit lectureRaster false (et les options habituelles)', async () => {
  const vues: Record<string, unknown>[] = [];
  const paquet = {
    analyserPlan: async (_f: readonly unknown[], o: Record<string, unknown>) => { vues.push(o); throw new Error('arrêt après relevé des options'); },
    poidsImagesPdf: () => ({ images: 0, octetsImages: 0 }),
  };
  const pdfjs = { getDocument: () => ({ promise: Promise.resolve({}), destroy: async () => undefined }) };
  await assert.rejects(lirePlanCoeur({ chemin: CHEMIN, octets: new Uint8Array(8), appareil: { memoireGo: 8, coeurs: 8, worker: true }, verifierCapacite: false }, { paquet, pdfjs }), /arrêt après relevé/);
  assert.equal(vues.length, 1);
  assert.equal(vues[0]!['lectureRaster'], false);
  assert.equal(vues[0]!['adresse'], null);
  assert.deepEqual(vues[0]!['reponses'], {});
});
