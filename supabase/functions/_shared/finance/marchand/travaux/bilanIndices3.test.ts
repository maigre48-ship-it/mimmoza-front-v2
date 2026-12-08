// supabase/functions/_shared/finance/marchand/travaux/bilanIndices3.test.ts — BILAN-INDICES-3
// Lancement : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// Décisions d'Albé du 08/12/2026 : forfait cuisine selon la surface ; code commune transmis partout (sinon « zone
// inconnue : tarif province ») ; fourchette ± 15 % validée ; actualisation IPEA Insee (résidentiel, idbank 011779962).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BAREME_TRAVAUX_DATE_VALEUR, DERNIER_TRIMESTRE_IPEA, IPEA_RESIDENTIEL, MENTION_ZONE_INCONNUE, PROFILS_NIVEAU,
  actualisationIpea, fourchetteNiveau, mentionZoneTravaux, prixPackCuisine, prixPoste,
} from './bareme.ts';
import { computeTravauxSimulation } from './simulateur.ts';
import { entreesDepuisTchat, executerBilanMarchandTchat } from '../chat.ts';
import { compute, MENTION_FOURCHETTE } from '../../../../couts-renovation-v1/calcul.ts';
import type { RenovationLevel, TravauxSimulationV1 } from './types.ts';

const simu = (niveau: RenovationLevel, surface: number, codeCommune?: string): TravauxSimulationV1 => ({
  version: 1, mode: 'simple', range: 'standard', renovationLevel: niveau, surfaceTotalM2: surface, complexity: 1,
  codeCommune, options: PROFILS_NIVEAU[niveau], pieces: [], updatedAt: '2026-12-08T00:00:00.000Z',
});

test('forfait cuisine neuve selon la surface : < 45 → 7 500 ; 45–80 → 8 500 ; > 80 → 9 500 (standard, € HT)', () => {
  assert.equal(prixPackCuisine(40).standard, 7500);
  assert.equal(prixPackCuisine(44.9).standard, 7500);
  assert.equal(prixPackCuisine(45).standard, 8500);
  assert.equal(prixPackCuisine(80).standard, 8500);
  assert.equal(prixPackCuisine(80.1).standard, 9500);
  assert.equal(prixPackCuisine(0).standard, prixPoste('cuisine_pack')!.standard); // surface inconnue : catalogue
  for (const s of [40, 60]) { const p = prixPackCuisine(s); assert.ok(p.eco < p.standard && p.standard < p.premium); }
  const ligne = (s: number) => computeTravauxSimulation({ ...simu('heavy', s) }).lots.flatMap((l) => l.lines).find((l) => l.code === 'cuisine_pack')!;
  assert.equal(ligne(40).unitPrice, 7500); assert.equal(ligne(60).unitPrice, 8500); assert.equal(ligne(100).unitPrice, 9500);
});

test('36 totaux (4 niveaux × 3 zones × 40/60/80 m²) dans les fourchettes validées', () => {
  const C = { province: '69123', idf: '92012', paris: '75111' } as const;
  let n = 0;
  for (const niveau of ['refresh', 'standard', 'full', 'heavy'] as const) for (const [zone, cc] of Object.entries(C)) for (const s of [40, 60, 80]) {
    const v = computeTravauxSimulation(simu(niveau, s, cc)).costPerM2!;
    const [lo, hi] = fourchetteNiveau(niveau, zone as keyof typeof C, s); // BILAN-INDICES-4/5 : complète < 50 m² relevée
    assert.ok(v >= lo && v <= hi, `${niveau} ${zone} ${s} : ${v}`); n++;
  }
  assert.equal(n, 36);
});

test('IPEA : série trimestrielle 011779962, valeurs sourcées ; barème T3 2026 = dernier publié → × 1', () => {
  assert.equal(IPEA_RESIDENTIEL.idbank, '011779962');
  assert.equal(IPEA_RESIDENTIEL.frequence, 'trimestrielle');
  assert.equal(IPEA_RESIDENTIEL.valeurs['2026-T3'].valeur, 121.4);
  assert.equal(IPEA_RESIDENTIEL.valeurs['2026-T3'].statut, 'provisoire');
  assert.equal(DERNIER_TRIMESTRE_IPEA, BAREME_TRAVAUX_DATE_VALEUR);
  const a = actualisationIpea();
  assert.equal(a.coef, 1); assert.match(a.mention, /idbank 011779962/);
  assert.equal(actualisationIpea('2025-T3').coef, Math.round((118.5 / 121.4) * 10000) / 10000);
  const absent = actualisationIpea('2027-T1');
  assert.equal(absent.coef, 1); assert.match(absent.mention, /non publié/);
  assert.equal(computeTravauxSimulation(simu('full', 60)).actualisationIpea!.coef, 1);
});

test('zone : sans code commune → « zone inconnue : tarif province » (simulateur, bilan marchand, couts-renovation-v1)', () => {
  assert.equal(MENTION_ZONE_INCONNUE, 'zone inconnue : tarif province');
  assert.equal(mentionZoneTravaux(undefined), MENTION_ZONE_INCONNUE);
  assert.equal(mentionZoneTravaux('75'), MENTION_ZONE_INCONNUE);
  assert.match(mentionZoneTravaux('92012'), /Île-de-France/);
  const r = computeTravauxSimulation(simu('standard', 60));
  assert.equal(r.zoneConnue, false); assert.equal(r.mentionZone, MENTION_ZONE_INCONNUE); assert.equal(r.region, 'province');
  const tb = { surface_m2: 60, gamme: 'standard', niveau: 'standard', sdbRefaire: 'full' };
  assert.equal(entreesDepuisTchat({ travaux_bareme: { ...tb, code_commune: '75111' } }).travaux!.simulation!.codeCommune, '75111');
  const sans = executerBilanMarchandTchat({ prix_achat_eur: 200_000, travaux_bareme: tb, lots: [{ prix_eur: 300_000 }] });
  const avec = executerBilanMarchandTchat({ prix_achat_eur: 200_000, travaux_bareme: { ...tb, code_commune: '75111' }, lots: [{ prix_eur: 300_000 }] });
  const poste = (x: typeof sans) => (x.data.bilan as unknown as { postes: Array<{ cle: string; valeur: number; formule: string }> }).postes.find((p) => p.cle === 'travaux.bareme')!;
  assert.match(poste(sans).formule, /zone inconnue : tarif province/);
  assert.match(poste(avec).formule, /zone Paris/);
  assert.ok(Math.abs(poste(avec).valeur - poste(sans).valeur * 1.5) < 0.05);
  const c = compute({ surface_habitable_m2: 60, postes: [{ poste: 'peinture', quantite: 100 }] }) as any;
  assert.match(c.summary, /Zone inconnue : tarif province/);
  assert.equal(c.stats.zone, MENTION_ZONE_INCONNUE);
  assert.match(c.stats.avertissement, /zone inconnue : tarif province/i);
  const p = compute({ surface_habitable_m2: 60, postes: [{ poste: 'peinture', quantite: 100 }], code_commune: '75111' }) as any;
  assert.doesNotMatch(p.summary, /zone inconnue/i); assert.equal(p.stats.region, 'paris');
});

test('couts-renovation-v1 : ± 15 % validée par Albé (plus de [H]) ; cuisine au forfait de la surface ; IPEA en sortie', () => {
  assert.equal(MENTION_FOURCHETTE, '± 15 % (validée par Albé le 08/12/2026)');
  const r = compute({ surface_habitable_m2: 40, postes: [{ poste: 'cuisine' }] }) as any;
  assert.equal(r.stats.bareme.fourchette, MENTION_FOURCHETTE);
  assert.doesNotMatch(JSON.stringify(r.stats.bareme), /\[H\]/);
  const p = 7500 + prixPoste('cuisine_pose')!.standard;
  assert.deepEqual([r.stats.postes[0].cout_bas, r.stats.postes[0].cout_haut], [Math.round(p * 0.85 / 100) * 100, Math.round(p * 1.15 / 100) * 100]);
  assert.equal(r.stats.bareme.actualisation_ipea.coef, 1);
  assert.equal(r.stats.bareme.actualisation_ipea.indice_vers, 121.4);
});
