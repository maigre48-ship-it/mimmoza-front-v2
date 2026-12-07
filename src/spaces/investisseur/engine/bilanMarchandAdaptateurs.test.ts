// src/spaces/investisseur/engine/bilanMarchandAdaptateurs.test.ts — MARCHAND-BILAN-1
// Comparaison AVANT / APRÈS des écrans branchés sur le moteur unique du bilan marchand.
// Les formules « avant » sont recopiées ici telles qu'elles étaient dans les écrans (ebef6aaf).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  FRAIS_ACQUISITION_MARCHAND_PCT, fraisAcquisitionParDefaut, raisonTvaTravaux,
  referenceSortie, saisieDepuisInputs, scenarioRevente, scenarioSortie, type SaisieRevente,
} from "./bilanMarchandAdaptateurs";
import { prixReventeMarche, dvfDepuisEtude } from "./prixReventeMarche";
import { computeScenarioResults, generateDefaultScenarios } from "./strategyEngine";
import { resolveCanonicalFinancials } from "../../marchand/services/exportPdf";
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

// ADAPTÉ le 07/12/2026 (décision D-MB2 d'Albé : travaux TTC si la revente est exonérée) :
// AVANT avantDealCenter(f, rf, tf) ; APRÈS avantDealCenter(f, rf, tf × 1,2).
test("Deal Center / Pack : même formule qu'avant, travaux comptés TTC (revente exonérée, D-MB2)", () => {
  for (const f of CAS) for (const [rf, tf] of [[1, 1], [0.95, 1.1], [1.03, 0.95]]) {
    const avant = avantDealCenter(f, rf, tf * 1.2);
    const apres = scenarioRevente(f, rf, tf);
    proche(apres.coutTotal, avant.cout);
    proche(apres.margeBrute, avant.marge);
    proche(apres.margePct, avant.margePct);
    if (avant.tri === null) assert.equal(apres.triPct, null);
    else proche(apres.triPct, avant.tri);
  }
});

test("Panneau Rentabilité : sa marge persistée = celle du Deal Center (AVANT : revente − prix − travaux, sans frais)", () => {
  // ADAPTÉ le 07/12/2026 (D-MB1 / D-MB2) : AVANT 8 % de notaire et travaux HT → 36 700 € ;
  // APRÈS investisseur explicite (8 %) et travaux TTC (+7 000 €) → 29 700 €.
  const inputs = { profilAcquereur: "investisseur", prixAchat: 180_000, travauxUtilises: 35_000, prixReventeCible: 280_000, dureeMois: 24, apportPersonnel: 50_000, montantPret: 150_000, tauxNominalAnnuelPct: 4, tauxAssuranceAnnuelPct: 0.3, fraisDossierEur: 1_000 };
  const avantPanneau = 280_000 - 180_000 - 35_000; // 65 000
  const dealCenter = avantDealCenter(saisieDepuisInputs(inputs), 1, 1.2).marge;
  // 8 % de notaire (14 400) + travaux TTC 42 000 + intérêts 12 000 + assurance 900 + dossier 1 000.
  proche(dealCenter, 29_700);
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

test("Qualification Sourcing : marge par le moteur unique, libellé « rendement annuel simple » (D-MB4)", () => {
  const r = computeQualification({ prixAchat: 180_000, fraisNotairePct: 8, budgetTravaux: 35_000, fraisDivers: 2_000, prixReventeEstime: 280_000, dureeMois: 12, apport: 50_000 } as Parameters<typeof computeQualification>[0]);
  // ADAPTÉ le 07/12/2026 (D-MB2) : AVANT coût 231 400, marge 48 600 ; APRÈS travaux TTC (+7 000).
  assert.equal(r.coutTotalOperation, 238_400);
  assert.equal(r.margeBrute, 41_600);
  assert.equal(r.fraisNotaire, 14_400);
  proche(r.margePct, 17.45);
  proche(r.tri, 17.45); // rendement annuel simple (D-MB4)
  // D-MB4 : le libellé ne dit plus « TRI ».
  assert.ok(r.raisons.length > 0 && r.raisons.every((x) => !/\bTRI\b/.test(x)), r.raisons.join(" | "));
  assert.ok(r.raisons.some((x) => x.startsWith("Rendement annuel simple")));
});

test("Simulateur de travaux : le site et le serveur lisent le MÊME barème et le MÊME calcul (échoue sur l'ancien code)", () => {
  assert.equal(computeTravauxSimulation, simulateurPartage);
  assert.equal(TRAVAUX_PRICING_V1, baremePartage);
});

// ─────────────── Décisions d'Albé du 07/12/2026 (chacune échoue sur le code d'avant) ───────────────

test("D-MB1 — frais d'acquisition par défaut selon le profil, saisie prioritaire", () => {
  assert.equal(FRAIS_ACQUISITION_MARCHAND_PCT, 1.715); // TPF 0,715 % (BOFiP) + 1 % [H]
  assert.equal(fraisAcquisitionParDefaut({}).pct, 1.715); // revente → marchand qui s'engage à revendre
  assert.equal(fraisAcquisitionParDefaut({}).regime, "marchand");
  assert.equal(fraisAcquisitionParDefaut({ strategy: "location" }).pct, 8);
  assert.equal(fraisAcquisitionParDefaut({ profilAcquereur: "investisseur" }).pct, 8);
  assert.equal(fraisAcquisitionParDefaut({ profilAcquereur: "marchand", engagementRevente: false }).pct, 8);
  const saisi = fraisAcquisitionParDefaut({ fraisNotairePct: 3 });
  assert.deepEqual([saisi.pct, saisi.source], [3, "saisi"]);
  assert.match(fraisAcquisitionParDefaut({}).libelle, /Hypothèse.*0,715 %.*Modifiable/);
  // Les écrans (Deal Center, Pack, Rentabilité) lisent ce défaut : AVANT 8 % = 16 000 €.
  proche(saisieDepuisInputs({ prixAchat: 200_000 }).fraisNotaire, 3_430);
  proche(saisieDepuisInputs({ prixAchat: 200_000, strategy: "location" }).fraisNotaire, 16_000);
});

test("D-MB1 — l'export PDF suit la même règle (AVANT : 7,5 % codé en dur)", () => {
  const snap = { activeDealId: "d1", deals: [{ id: "d1", prixAchat: 200_000, prixReventeCible: 300_000 }], rentabiliteByDeal: {}, executionByDeal: {} };
  proche(resolveCanonicalFinancials(snap as never).fraisNotaire, 3_430, 0.5);
  const invest = { ...snap, rentabiliteByDeal: { d1: { inputs: { profilAcquereur: "investisseur" } } } };
  proche(resolveCanonicalFinancials(invest as never).fraisNotaire, 16_000, 0.5);
});

test("D-MB2 — travaux TTC si la revente est exonérée, HT si elle est taxée ; raison affichée", () => {
  const f: SaisieRevente = { prixAchat: 200_000, fraisNotaire: 3_430, fraisDivers: 0, travauxBase: 40_000, fraisFinanciers: 0, reventeBase: 300_000, apport: 0, dureeAnnees: 1 };
  const exo = scenarioRevente(f);
  assert.equal(exo.travauxRetenus, 48_000);
  assert.match(exo.raisonTravaux, /TTC.*exonérée.*pas récupérable/);
  const marge = scenarioRevente({ ...f, regimeTvaRevente: "marge" });
  assert.equal(marge.travauxRetenus, 40_000);
  assert.match(marge.raisonTravaux, /HT.*récupérable/);
  assert.equal(raisonTvaTravaux("prix_total"), marge.raisonTravaux);
  assert.equal(saisieDepuisInputs({ regimeTvaRevente: "marge" }).regimeTvaRevente, "marge");
});

test("D-MB3 — prix de revente de marché DVF dans la tranche de surface, sinon « non disponible »", () => {
  const dvf = { prix_m2_median: 4_000, nb_transactions: 12, transactions: [{ surface_reelle_bati: 40 }, { surface_reelle_bati: 85 }] };
  const ok = prixReventeMarche(60, dvf);
  assert.equal(ok.prixEur, 240_000);
  assert.deepEqual(ok.tranche, { min: 40, max: 85 });
  assert.match(ok.libelle, /4\s000\s€\/m².*40 à 85 m².*12 ventes/);
  assert.equal(prixReventeMarche(150, dvf).prixEur, null);                       // hors tranche
  assert.equal(prixReventeMarche(60, { nb_transactions: 3 }).prixEur, null);      // prix manquant
  assert.equal(prixReventeMarche(60, { prix_m2_median: 4_000 }).prixEur, null);   // tranche inconnue
  assert.equal(prixReventeMarche(null, dvf).prixEur, null);
  assert.ok(prixReventeMarche(60, { prix_m2_median: 4_000, surfaceMin: 30, surfaceMax: 90 }).prixEur === 240_000);
  assert.deepEqual(dvfDepuisEtude({ core: { dvf } }), dvf);
});

test("D-MB3 — strategyEngine : plus de « + 30 % des travaux », et revente sans prix = non disponible", () => {
  const sc = { ...generateDefaultScenarios("revente", "nu_micro")[0], dureeAnnees: 1, inflationMarche: 0, inflationTravaux: 0,
    financement: { apportPct: 100, tauxNominal: 3.5, dureeMois: 120, assurancePct: 0, differeMois: 0 } };
  const deal = { prixAchat: 200_000, fraisNotaire: 0, fraisAgence: 0, montantTravaux: 40_000, loyerMensuelBrut: 0, chargesAnnuelles: 0, vacanceLocativePct: 0, prixReventeEstime: 300_000 };
  const r = computeScenarioResults(deal as never, sc, 3);
  assert.deepEqual(r.fluxEquity, [-240_000, 300_000]); // AVANT : 300 000 + 0,3 × 40 000 = 312 000
  const nd = computeScenarioResults({ ...deal, prixReventeEstime: 0 } as never, sc, 3);
  assert.equal(nd.triEquity, null);
  assert.equal(nd.prixReventeIndisponible, true);     // AVANT : prix d'achat utilisé comme prix de revente
  // La location garde son repli (valeur de sortie après détention).
  const loc = computeScenarioResults({ ...deal, prixReventeEstime: 0 } as never, { ...sc, strategy: "location" }, 3);
  assert.notEqual(loc.prixReventeIndisponible, true);
});

test("D-MB5 — pages et moteur non routés supprimés", () => {
  for (const f of [
    "src/spaces/marchand/pages/MarchandRentabilite.tsx",
    "src/spaces/marchand/pages/MarchandSortie.tsx",
    "src/spaces/investisseur/engine/rentabilite.engine.ts",
  ]) assert.equal(existsSync(f), false, f);
});
