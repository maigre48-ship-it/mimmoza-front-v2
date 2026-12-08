// supabase/functions/_shared/finance/marchand/travaux/bareme.test.ts — BILAN-INDICES-2
// Lancement : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Barème rénovation unique recalé (valeur T3 2026) : totaux par niveau et par zone dans les fourchettes validées par
// Albé le 08/12/2026 (gamme standard, complexité 1, aléas compris, appartement 40–80 m², profil de référence).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAREME_TRAVAUX_DATE_VALEUR, COEFFICIENTS_REGIONAUX_TRAVAUX, MENTION_COEFFICIENT_REGIONAL, PROFILS_NIVEAU, fourchetteNiveau,
  coefficientRegionalTravaux, prixPoste, regionDepuisCodeCommune,
} from './bareme.ts';
import { computeDefaultBufferPct, computeTravauxSimulation } from './simulateur.ts';
import type { RenovationLevel, TravauxSimulationV1 } from './types.ts';

const NIVEAUX: RenovationLevel[] = ['refresh', 'standard', 'full', 'heavy'];
const COMMUNES = { province: '69123', idf: '92012', paris: '75111' } as const;
const simu = (niveau: RenovationLevel, surface: number, codeCommune?: string): TravauxSimulationV1 => ({
  version: 1, mode: 'simple', range: 'standard', renovationLevel: niveau, surfaceTotalM2: surface, complexity: 1,
  codeCommune, options: PROFILS_NIVEAU[niveau], pieces: [], updatedAt: '2026-12-08T00:00:00.000Z',
});

test('zone depuis le code commune : 75 Paris ; 77, 78, 91–95 Île-de-France ; le reste et l’absent : province', () => {
  assert.equal(regionDepuisCodeCommune('75056'), 'paris');
  assert.equal(regionDepuisCodeCommune('75116'), 'paris');
  for (const c of ['77288', '78646', '91228', '92012', '93066', '94028', '95127']) assert.equal(regionDepuisCodeCommune(c), 'idf', c);
  for (const c of ['69123', '13055', '2A004', '97411', '76540']) assert.equal(regionDepuisCodeCommune(c), 'province', c);
  for (const c of [undefined, null, '', '75', 'abcde']) assert.equal(regionDepuisCodeCommune(c), 'province');
  assert.deepEqual(coefficientRegionalTravaux('75111'), { region: 'paris', coef: COEFFICIENTS_REGIONAUX_TRAVAUX.paris });
  assert.equal(COEFFICIENTS_REGIONAUX_TRAVAUX.province, 1);
  assert.match(MENTION_COEFFICIENT_REGIONAL, /à confirmer \(non sourcé, validé par Albé le 08\/12\/2026\)/);
  assert.equal(BAREME_TRAVAUX_DATE_VALEUR, '2026-T3');
});

test('recalage : chaque niveau × zone × surface (40, 50, 60, 70, 80 m²) tombe dans la fourchette validée', () => {
  for (const niveau of NIVEAUX) for (const [zone, cc] of Object.entries(COMMUNES)) for (const s of [40, 50, 60, 70, 80]) {
    const r = computeTravauxSimulation(simu(niveau, s, cc));
    // BILAN-INDICES-4/5 : fourchette selon la surface (complète < 50 m² relevée, borne validée par Albé le 08/12/2026).
    const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof COMMUNES, s);
    assert.ok(r.costPerM2! >= lo && r.costPerM2! <= hi, `${niveau} ${zone} ${s} m² : ${r.costPerM2} hors [${lo}, ${hi}]`);
    assert.equal(r.region, zone);
  }
});

test('ordre des niveaux : rafraîchissement < partielle < complète < lourde ; lourde ≠ complète par ses postes', () => {
  const v = NIVEAUX.map((n) => computeTravauxSimulation(simu(n, 60)).totalWithBuffer);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], `${NIVEAUX[i]} ≤ ${NIVEAUX[i - 1]}`);
  const codes = (n: RenovationLevel, o = PROFILS_NIVEAU.heavy) => new Set<string>(computeTravauxSimulation({ ...simu(n, 60), options: o }).lots.flatMap((l) => l.lines.map((x) => x.code)));
  const lourde = codes('heavy'), complete = codes('full');
  for (const c of ['demol_depose_cloisons', 'macon_cloisons_placo', 'macon_doublage', 'mur_ratissage_complet']) {
    assert.ok(lourde.has(c), c); assert.ok(!complete.has(c), c);
  }
  assert.ok(computeDefaultBufferPct(simu('heavy', 60)) > computeDefaultBufferPct(simu('full', 60)));
});

test('rafraîchissement enrichi : sols, plinthes, reprises de supports, peinture de toutes les surfaces', () => {
  const r = computeTravauxSimulation(simu('refresh', 60));
  const lignes = new Map<string, { qty: number }>(r.lots.flatMap((l) => l.lines.map((x) => [x.code, x] as const)));
  for (const c of ['sol_stratifie', 'sol_plinthes', 'macon_reprises_supports', 'mur_peinture_simple']) assert.ok(lignes.has(c), c);
  assert.equal(lignes.get('mur_peinture_simple')!.qty, 156); // 60 × 2,6 (plus de facteur 0,6)
});

test('coefficient régional appliqué une fois, sur le total : Paris = province × 1,5 ; mode expert compris', () => {
  const p = computeTravauxSimulation(simu('full', 60, '69123')), pa = computeTravauxSimulation(simu('full', 60, '75111'));
  assert.ok(Math.abs(pa.totalWithBuffer - p.totalWithBuffer * 1.5) < 0.02);
  const expert: TravauxSimulationV1 = { ...simu('standard', 10), mode: 'expert', complexity: 0, bufferPct: 0.1,
    pieces: [{ id: 'p', type: 'sejour', name: 'S', surfaceM2: 10, items: [{ itemCode: 'sol_parquet', qty: 10 }] }] } as unknown as TravauxSimulationV1;
  const e1 = computeTravauxSimulation(expert), e2 = computeTravauxSimulation({ ...expert, codeCommune: '92012' });
  assert.ok(Math.abs(e2.totalWithBuffer - e1.totalWithBuffer * 1.18) < 0.02);
});

test('prix du barème figés par bilan.test.ts inchangés ; postes repris de couts-renovation-v1 présents', () => {
  assert.equal(prixPoste('sol_parquet')!.standard, 75);
  assert.equal(prixPoste('mur_peinture_simple')!.standard, 32);
  assert.equal(prixPoste('cuisine_pack')!.standard, 9500);
  for (const c of ['sdb_wc_complet', 'chauff_generateur', 'isol_th_combles', 'sol_stratifie', 'ext_cuve_fioul', 'ext_assainissement', 'ext_toiture', 'ext_ravalement', 'ext_piscine', 'ext_amenagements']) {
    const p = prixPoste(c); assert.ok(p && p.eco < p.standard && p.standard < p.premium, c);
  }
});
