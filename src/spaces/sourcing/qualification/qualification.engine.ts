import type {
  QualificationDecision,
  QualificationInput,
  QualificationResult,
} from "./qualification.types";
import { scenarioRevente } from "../../investisseur/engine/bilanMarchandAdaptateurs";

export function computeQualification(
  input: QualificationInput
): QualificationResult {
  const {
    prixAchat,
    fraisNotairePct,
    budgetTravaux,
    fraisDivers,
    prixReventeEstime,
    dureeMois,
    apport,
  } = input;

  // MARCHAND-BILAN-1 : coût de revient et marge par le moteur unique du bilan marchand
  // (même calcul que le Deal Center ; aucun frais financier saisi ici).
  const sc = scenarioRevente({
    prixAchat,
    fraisNotaire: prixAchat * (fraisNotairePct / 100),
    fraisDivers,
    travauxBase: budgetTravaux,
    fraisFinanciers: 0,
    reventeBase: prixReventeEstime,
    apport,
    dureeAnnees: Math.max(0.5, dureeMois / 12),
  });
  const coutTotalOperation = sc.coutTotal;
  const margeBrute = sc.margeBrute;
  const margePct = sc.margePct;
  const roi = sc.roiPct;

  // D-MB4 (07/12/2026) : ce n'est PAS un TRI (pas d'actualisation des flux) : rendement annuel
  // simple = marge / coût × 12 / durée. Champ `tri` conservé (données persistées), libellés renommés.
  const tri =
    coutTotalOperation > 0 && dureeMois > 0
      ? (margeBrute / coutTotalOperation) * (12 / dureeMois) * 100
      : 0;

  const raisons: string[] = [];
  let decision: QualificationDecision;

  const margeOk = margePct >= 15;
  const margeBruteOk = margeBrute >= 30_000;
  const triOk = tri >= 20;

  const margeReserve = margePct >= 10 && margePct < 15;
  const triReserve = tri >= 15 && tri < 20;

  if (margeOk && margeBruteOk && triOk) {
    decision = "GO";
    raisons.push(`Marge ${margePct.toFixed(1)}% ≥ 15%`);
    raisons.push(`Marge brute ${fmtN(margeBrute)} € ≥ 30 000 €`);
    raisons.push(`Rendement annuel simple ${tri.toFixed(1)}% ≥ 20%`);
  } else if (margeReserve || triReserve) {
    decision = "GO_AVEC_RESERVES";
    if (margeReserve) {
      raisons.push(`Marge ${margePct.toFixed(1)}% entre 10% et 15%`);
    }
    if (triReserve) {
      raisons.push(`Rendement annuel simple ${tri.toFixed(1)}% entre 15% et 20%`);
    }
    if (!margeBruteOk) {
      raisons.push(`Marge brute ${fmtN(margeBrute)} € < 30 000 €`);
    }
    if (!margeOk && !margeReserve) {
      raisons.push(`Marge ${margePct.toFixed(1)}% < 10%`);
    }
    if (!triOk && !triReserve) {
      raisons.push(`Rendement annuel simple ${tri.toFixed(1)}% < 15%`);
    }
  } else {
    decision = "NO_GO";
    if (margePct < 10) {
      raisons.push(`Marge ${margePct.toFixed(1)}% < 10%`);
    }
    if (margeBrute < 30_000) {
      raisons.push(`Marge brute ${fmtN(margeBrute)} € < 30 000 €`);
    }
    if (tri < 15) {
      raisons.push(`Rendement annuel simple ${tri.toFixed(1)}% < 15%`);
    }
    if (margeBrute <= 0) {
      raisons.push("Opération déficitaire");
    }
  }

  return {
    coutTotalOperation: r2(coutTotalOperation),
    fraisNotaire: r2(sc.fraisNotaire),
    margeBrute: r2(margeBrute),
    margePct: r2(margePct),
    roi: r2(roi),
    tri: r2(tri),
    decision,
    raisons,
    computedAt: new Date().toISOString(),
  };
}

function r2(v: number): number {
  return Math.round(v * 100) / 100;
}

function fmtN(v: number): string {
  return Math.round(v).toLocaleString("fr-FR");
}