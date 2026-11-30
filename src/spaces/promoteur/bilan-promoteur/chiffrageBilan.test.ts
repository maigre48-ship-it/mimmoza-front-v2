// BIM-04 — coût des travaux du bilan promoteur tiré du chiffrage du modèle : conversion, priorité chiffrage > ratio,
// moteur unique (computeProForma via calculerSyntheseBilan), mise à jour par empreinte, retour au ratio.
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculerSyntheseBilan } from './metreStudio.ts';
import {
  assumptionsAvecChiffrage, coutTravauxDepuisChiffrage, lignesTravauxBilan, MENTION_ESTIMATION, neutralisations, notesTravauxModele, sourceTravaux,
} from '../../../lib/bim/chiffrageVersBilan.ts';
import { doitRemplacerChiffrage } from '../../../lib/bim/lectureChiffrage.ts';
import { chiffrageEssai } from '../../../lib/bim/__fixtures__/chiffrageEssai.ts';

const ASS = {
  salePriceEurM2Hab: 5200, commercialisationPct: 100, coefVendable: 1, landPriceEur: 900000, notaryFeesPct: 7.5, acquisitionTaxesPct: 0,
  worksCostEurM2Sdp: 1850, vrdPct: 6, extPct: 3, contingencyPct: 3, surveyorEur: 6000, geotechEur: 12000, moePct: 10, betPct: 3,
  spsCtOpcEur: 15000, insuranceDoPct: 2, miscEur: 8000, marketingPctCa: 2, marketingFixedEur: 0, financingRatePct: 4, financingFeesEur: 8000,
  taxeAmenagementEurM2Sdp: 120, terrassementEur: 25000, structureCostEurM2Sdp: 1100, facadeCostEurM2: 180, roofTerrasseCostEurM2: 180,
  roofPenteCostEurM2: 220, balconyCostEurM2: 600, windowUnitCostEur: 650, foundationCostEurM2Emprise: 290, soilType: 'normal' as const,
  parkingType: 'surface' as const, parkingCostPerPlace: 3000, autoCosts: true, travauxRehabTotal: 0, rehabMode: false, surfaceRehabM2: 0,
  targetMarginPct: 18, nbAscenseurs: 1, ascenseurBaseCostEur: 60000, nbSousSols: 0, surfaceSousSolM2: 0, coutSousSolEurM2: 1100,
  dureeAcquisitionMois: 3, dureePermisMois: 6, dureePurgeMois: 3, dureeTravauxMois: 18, dureeCommercialisationMois: 24, margeSecuriteFoncierPct: 15,
};
const synthese = (ass: typeof ASS) => calculerSyntheseBilan({ ass, sdpM2: 400, surfaceVendableM2: 330, massing: null, regionFactor: 1.1, levelsCount: 4, parkingCost: 0 });

test('conversion : postes par lot, aléas dits à part, TVA, ratios, provenance et mention', () => {
  const c = coutTravauxDepuisChiffrage(chiffrageEssai());
  assert.deepEqual(c.lots.map((l) => [l.code, l.montantHT]), [['01', 80_000], ['03', 400_000], ['06', 120_000]]);
  assert.equal(Math.round(c.lots[1]!.part * 100), 67);
  assert.equal(c.aleas.montantHT, 18_000);
  assert.equal(c.montantTVA, 123_600);
  assert.equal(c.precisionTexte, '±8 %');
  assert.equal(c.parM2SDP, 1500);
  assert.equal(Math.round(c.partMesuree * 1000) / 1000, Math.round(((80_000 + 300_000 + 120_000) / 600_000) * 1000) / 1000);
  assert.equal(c.provenance.prix.utilisateur, 80_000);
  assert.equal(c.provenance.prix['grille-mimmoza'], 520_000);
  assert.equal(c.mention, MENTION_ESTIMATION);
  const lignes = lignesTravauxBilan(c);
  assert.equal(lignes.at(-1)!.valueEur, 600_000);
  assert.match(lignes.at(-1)!.hint!, /DPGF détaillée.*±8 %.*Estimation — à confronter aux prix de vos entreprises/);
  assert.ok(notesTravauxModele(c).some((n) => /VRD et terrassement \(lot 01\)/.test(n)));
});

test('priorité : chiffrage du modèle > ratio ; « revenir au ratio » et réhabilitation gardent le ratio ; sans chiffrage, ratio', () => {
  const c = coutTravauxDepuisChiffrage(chiffrageEssai());
  assert.equal(sourceTravaux({ cout: c, choix: 'modele', rehabMode: false }), 'modele');
  assert.equal(sourceTravaux({ cout: c, choix: 'ratio', rehabMode: false }), 'ratio');
  assert.equal(sourceTravaux({ cout: c, choix: 'modele', rehabMode: true }), 'ratio');
  assert.equal(sourceTravaux({ cout: null, choix: 'modele', rehabMode: false }), 'ratio');
});

test('moteur unique : travaux = total HT du chiffrage, aléas du chiffrage, VRD/terrassement neutralisés (lot 01 chiffré), honoraires recalculés', () => {
  const c = coutTravauxDepuisChiffrage(chiffrageEssai());
  const s = synthese(assumptionsAvecChiffrage(ASS, c));
  assert.equal(s.pf.travauxBase, 600_000);
  assert.equal(Math.round(s.pf.aleas), 18_000);
  assert.equal(s.pf.vrd, 0);
  assert.equal(Math.round(s.pf.ext), 18_000, 'lot 18 non chiffré : aménagements extérieurs ratio conservés (3 %)');
  assert.ok(s.pf.ascenseursCost > 0, 'lot 17 non chiffré : ascenseurs ratio conservés');
  assert.equal(Math.round(s.pf.moe), 60_000);
  assert.equal(s.totalTravaux, s.pf.totalTravaux, 'terrassement saisi neutralisé (lot 01 chiffré)');
  assert.deepEqual(neutralisations(c), { vrd: true, exterieurs: false, ascenseurs: false, terrassement: true });
});

test('ancien comportement intact sans chiffrage (ratio × SDP × coefficient régional)', () => {
  const s = synthese(ASS);
  assert.equal(Math.round(s.pf.travauxBase), Math.round(400 * 1850 * 1.1));
  assert.equal(s.totalTravaux, s.pf.totalTravaux + 25000);
});

test('mise à jour par empreinte : nouveau chiffrage → nouveau bilan ; même empreinte → aucun remplacement', () => {
  const a = chiffrageEssai();
  const b = chiffrageEssai({
    empreinte: 'fnv1a32:11111111', emisLe: '2026-11-29T12:00:00.000Z', totalHT: 660_000, totalAvecAleasHT: 679_800, totalTTC: 815_760,
    aleas: { taux: 0.03, montantHT: 19_800 }, lignes: [],
    lots: [{ lot: '03', libelle: 'Gros œuvre – Maçonnerie', montantHT: 660_000, partMesuree: 0.5, lignes: 0 }], niveau: 'lot', precision: 0.15,
  });
  assert.equal(doitRemplacerChiffrage(a, b), true);
  assert.equal(doitRemplacerChiffrage(b, { ...b }), false);
  const sb = synthese(assumptionsAvecChiffrage(ASS, coutTravauxDepuisChiffrage(b)));
  assert.equal(sb.pf.travauxBase, 660_000);
  assert.ok(sb.pf.vrd > 0, 'lot 01 absent de ce chiffrage : VRD ratio de retour');
});
