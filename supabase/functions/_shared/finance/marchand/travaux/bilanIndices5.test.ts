// supabase/functions/_shared/finance/marchand/travaux/bilanIndices5.test.ts — BILAN-INDICES-5
// Lancement : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Décision d'Albé du 08/12/2026 : le seuil « petit logement » de la rénovation complète passe à 50 m² (plafonds
// 1 300 / 1 550 / 2 000 € HT/m² sous 50 m², planchers inchangés) ; le palier cuisine NE CHANGE PAS (7 500 € sous 45 m²,
// 8 500 € de 45 à 80 m², 9 500 € au-delà).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, FOURCHETTES_NIVEAU_HT_M2, PROFILS_NIVEAU, SEUIL_PETIT_LOGEMENT_M2,
  fourchetteNiveau, prixPackCuisine,
} from './bareme.ts';
import { computeTravauxSimulation } from './simulateur.ts';
import type { RenovationLevel, TravauxSimulationV1 } from './types.ts';

const NIVEAUX: RenovationLevel[] = ['refresh', 'standard', 'full', 'heavy'];
const COMMUNES = { province: '69123', idf: '92012', paris: '75111' } as const;
const simu = (niveau: RenovationLevel, surface: number, codeCommune?: string): TravauxSimulationV1 => ({
  version: 1, mode: 'simple', range: 'standard', renovationLevel: niveau, surfaceTotalM2: surface, complexity: 1,
  codeCommune, options: PROFILS_NIVEAU[niveau], pieces: [], updatedAt: '2026-12-08T00:00:00.000Z',
});

test('seuil « petit logement » de la complète : < 50 m² (borne validée par Albé le 08/12/2026)', () => {
  assert.equal(SEUIL_PETIT_LOGEMENT_M2, 50);
  assert.deepEqual(FOURCHETTES_COMPLETE_PETIT_LOGEMENT_HT_M2, { province: [700, 1300], idf: [800, 1550], paris: [1000, 2000] });
  for (const s of [40, 45, 47, 49, 49.9]) assert.deepEqual(fourchetteNiveau('full', 'idf', s), [800, 1550], String(s));
  for (const s of [50, 60, 80]) assert.deepEqual(fourchetteNiveau('full', 'idf', s), [800, 1400], String(s));
  // Les autres niveaux ne dépendent pas de la surface ; surface inconnue → fourchette générale.
  for (const n of ['refresh', 'standard', 'heavy'] as const) assert.deepEqual(fourchetteNiveau(n, 'paris', 40), FOURCHETTES_NIVEAU_HT_M2[n].paris);
  assert.deepEqual(fourchetteNiveau('full', 'province'), [700, 1200]);
  assert.deepEqual(fourchetteNiveau('full', 'province', 0), [700, 1200]);
});

test('palier cuisine INCHANGÉ : 7 500 € < 45 m² ; 8 500 € de 45 à 80 m² ; 9 500 € au-delà', () => {
  assert.equal(prixPackCuisine(44.9).standard, 7500);
  assert.equal(prixPackCuisine(45).standard, 8500);
  assert.equal(prixPackCuisine(49).standard, 8500);
  assert.equal(prixPackCuisine(80).standard, 8500);
  assert.equal(prixPackCuisine(81).standard, 9500);
});

test('balayage 40 → 80 m² (pas de 1 m²) : 4 niveaux × 3 zones, tous les totaux dans les fourchettes', () => {
  let n = 0;
  const hors: string[] = [];
  for (let s = 40; s <= 80; s++) for (const niveau of NIVEAUX) for (const [zone, cc] of Object.entries(COMMUNES)) {
    const r = computeTravauxSimulation(simu(niveau, s, cc));
    assert.equal(r.region, zone);
    const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof COMMUNES, s);
    if (!(r.costPerM2! >= lo && r.costPerM2! <= hi)) hors.push(`${niveau} ${zone} ${s} m² : ${r.costPerM2} hors [${lo}, ${hi}]`);
    n++;
  }
  assert.equal(n, 41 * 12);
  assert.deepEqual(hors, []);
});

test('les 36 totaux (40, 60, 80 m²) sont dans les fourchettes', () => {
  const lignes: string[] = [];
  for (const niveau of NIVEAUX) for (const [zone, cc] of Object.entries(COMMUNES)) {
    const v = [40, 60, 80].map((s) => computeTravauxSimulation(simu(niveau, s, cc)).costPerM2!);
    [40, 60, 80].forEach((s, i) => {
      const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof COMMUNES, s);
      assert.ok(v[i] >= lo && v[i] <= hi, `${niveau} ${zone} ${s} : ${v[i]}`);
    });
    lignes.push(`${niveau} ${zone} ${v.join(' ')}`);
  }
  if (process.env.AFFICHER_TOTAUX) console.log(lignes.join('\n'));
  assert.equal(lignes.length, 12);
});
