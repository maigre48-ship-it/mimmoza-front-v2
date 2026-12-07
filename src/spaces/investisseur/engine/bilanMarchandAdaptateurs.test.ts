// src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts — MARCHAND-BILAN-1
// Comparaison AVANT / APRÈS des écrans branchés sur le moteur unique du bilan marchand.
// Les formules « avant » sont recopiées ici telles qu'elles étaient dans les écrans (ebef6aaf).
import test from "node:test";
import assert from "node:assert/strict";
import { referenceSortie, saisieDepuisInputs, scenarioRevente, scenarioSortie, type SaisieRevente } from "./bilanMarchandAdaptateurs";
import { triAnnualisePct } from "./conventionsFinancieres";
import { computeNetAfterTaxes, getDefaultTaxConfig } from "../../marchand/services/taxEngine";
import { computeQualification } from "../../sourcing/qualification/qualification.engine";
import { computeTravauxSimulation } from "../services/travauxCalculator.service";
import { TRAVAUX_PRICING_V1 } from "../services/travauxPricing.config";
import { computeTravauxSimulation as simulateurPartage } from "../../../../supabase/functions/_shared/finance/marchand/travaux/simulateur.ts";
import { TRAVAUX_PRICING_V1 as baremePartage } from "../../../../supabase/functions/_shared/finance/marchand/travaux/bareme.ts";

const proche = (a: number | null | undefined, b: number, tol = 0.011) =>
  assert.ok(a != null && Math.abs(a - b) <= tol, `obtenu ${a}, attendu ${b} (± ${tol})`);

/** AVANT : computeLocalScenario de FinancialEngineTab / InvestmentPackTab (identiques). */
function avantDealCenter(f: SaisieRevente, rf: number, tf: number) {
  const cout = f.prixAchat + f.fraisNotaire + f.fraisDivers + f.travauxBase * tf + f.fraisFinanciers;
  const marge = f.reventeBase * rf - cout;
  return { cout, marge, margePct: cout > 0 ? (marge / cout) * 100 : 0, tri: triAnnualisePct(f.apport, marge, f.dureeAnnees) };
}

const CAS: SaisieRevente[] = [
  { prixAchat: 180_000, fraisNotaire: 14_400, fraisDivers: 2_000, travauxBase: 35_000, fraisFinanciers: 6_300, reventeBase: 280_000, apport: 50_000, dureeAnnees: 2 },
  { prixAchat: 320_000, fraisNotaire: 25_600, fraisDivers: 0, travauxBase: 0, fraisFinanciers: 0, reventeBase: 330_000, apport: 80_000, dureeAnnees: 1 },
  { prixAchat: 95_000, fraisNotaire: 7_600, fraisDivers: 1_500, travauxBase: 60_000, fraisFinanciers: 4_100, reventeBase: 150_000, apport: 0, dureeAnnees: 1.5 },
  { prixAchat: 250_000, fraisNotaire: 20_000, fraisDivers: 0, travauxBase: 40_000, fraisFinanciers: 9_000, reventeBase: 260_000, apport: 30_000, dureeAnnees: 2 },
];

test("Deal Center / Pack : le moteur unique redonne les chiffres d'avant (mêmes saisies, mêmes défauts)", () => {
  for (const f of CAS) for (const [rf, tf] of [[1, 1], [0.95, 1.1], [1.03, 0.95]]) {
    const avant = avantDealCenter(f, rf, tf);
    const apres = scenarioRevente(f, rf, tf);
    proche(apres.coutTotal, avant.cout);
    proche(apres.margeBrute, avant.marge);
    proche(apres.margePct, avant.margePct);
    if (avant.tri === null) assert.equal(apres.triPct, null);
    else proche(apres.triPct, avant.tri);
  }
});

test("Panneau Rentabilité : sa marge persistée = celle du Deal Center (AVANT : revente − prix − travaux, sans frais)", () => {
  const inputs = { prixAchat: 180_000, travauxUtilises: 35_000, prixReventeCible: 280_000, dureeMois: 24, apportPersonnel: 50_000, montantPret: 150_000, tauxNominalAnnuelPct: 4, tauxAssuranceAnnuelPct: 0.3, fraisDossierEur: 1_000 };
  const avantPanneau = 280_000 - 180_000 - 35_000; // 65 000
  const dealCenter = avantDealCenter(saisieDepuisInputs(inputs), 1, 1).marge;
  // 8 % de notaire (14 400) + intérêts 12 000 + assurance 900 + dossier 1 000 = 28 300 de plus.
  proche(dealCenter, 36_700);
  assert.notEqual(avantPanneau, dealCenter);
  proche(scenarioRevente(saisieDepuisInputs(inputs)).margeBrute, dealCenter);
});

test("Page Sortie : lit le format persisté par le panneau Rentabilité (AVANT : coût 0, marge 0, durée 0)", () => {
  const ref = referenceSortie({ coutProjet: 243_300, margeBrute: 36_700 }, { dureeMois: 24 });
  assert.deepEqual(ref, { coutTotal: 243_300, marge: 36_700, dureeMois: 24 });
  assert.deepEqual(referenceSortie({ coutTotal: 1, marge: 2, dureeMois: 3 }, {}), { coutTotal: 1, marge: 2, dureeMois: 3 });
  // Formule de scénario inchangée quand le coût est connu.
  const s = scenarioSortie({ coutTotalProjet: 200_000, dureeReferenceMois: 8, holdingMensuel: 1_200, prixRevente: 250_000, delaiMois: 4 });
  assert.equal(s.holding, 4_800);
  proche(s.marge, 45_200);
  proche(s.tri, (Math.pow(1 + 45_200 / 200_000, 12 / 12) - 1) * 100);
});

test("Fiscalité marchand (taxEngine) : TVA sur marge selon CGI art. 268 / BOFiP — échoue sur l'ancien code", () => {
  const cfg = { ...getDefaultTaxConfig("marchand"), dmtoEnabled: false };
  // Exemple BOI-TVA-IMM-10-20-10 § 450 : achat 50 000, revente 80 000 → 5 000 € de TVA ;
  // les travaux NE réduisent PAS la marge (l'ancien code : (80 000 − 50 000 − 10 000) × 20 % = 4 000).
  const r = computeNetAfterTaxes({ prixAchat: 50_000, travaux: 10_000, autresFrais: 0, fraisNotairePct: 0, fraisAgencePct: 0, prixRevente: 80_000, fraisVentePct: 0 }, cfg);
  proche(r.vatDue, 5_000, 1e-6);
  const total = computeNetAfterTaxes({ prixAchat: 50_000, travaux: 0, autresFrais: 0, fraisNotairePct: 0, fraisAgencePct: 0, prixRevente: 120_000, fraisVentePct: 0 }, { ...cfg, vatMode: "total" });
  proche(total.vatDue, 20_000, 1e-6); // 120 000 TTC × 20/120 (ancien code : 24 000)
});

test("Qualification Sourcing : même marge qu'avant, calculée par le moteur unique", () => {
  const r = computeQualification({ prixAchat: 180_000, fraisNotairePct: 8, budgetTravaux: 35_000, fraisDivers: 2_000, prixReventeEstime: 280_000, dureeMois: 12, apport: 50_000 } as Parameters<typeof computeQualification>[0]);
  assert.equal(r.coutTotalOperation, 231_400);
  assert.equal(r.margeBrute, 48_600);
  assert.equal(r.fraisNotaire, 14_400);
  proche(r.margePct, 21);
  proche(r.tri, 21); // TRI « linéaire » de l'écran conservé (décision D-MB4)
});

test("Simulateur de travaux : le site et le serveur lisent le MÊME barème et le MÊME calcul (échoue sur l'ancien code)", () => {
  assert.equal(computeTravauxSimulation, simulateurPartage);
  assert.equal(TRAVAUX_PRICING_V1, baremePartage);
});
