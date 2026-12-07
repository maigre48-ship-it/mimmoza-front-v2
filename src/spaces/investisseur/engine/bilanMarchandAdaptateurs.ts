// src/spaces/investisseur/engine/bilanMarchandAdaptateurs.ts
// =============================================================================
// MARCHAND-BILAN-1 — ADAPTATEURS des écrans vers le moteur unique du bilan
// marchand de biens (supabase/functions/_shared/finance/marchand/bilan.ts).
//
// Les écrans gardent leurs saisies et leurs défauts (8 % de frais de notaire,
// montants de travaux pris comme coût définitif, frais financiers au forfait) :
// ces choix sont des DÉCISIONS en attente d'Albé (journal MARCHAND-BILAN-1).
// Ce qui change : une seule formule de coût de revient, de marge et de TRI pour
// le Deal Center, le Pack investissement, le panneau Rentabilité, la page
// Sortie et la qualification Sourcing — mêmes entrées, mêmes chiffres.
// =============================================================================
import { calculerBilanMarchand, type EntreesMarchand } from "../../../../supabase/functions/_shared/finance/marchand/bilan.ts";
import { DEFAULT_FRAIS_NOTAIRE_PCT } from "../types/rentabilite.types";

/** Données d'un scénario de revente telles que les écrans les saisissent. */
export interface SaisieRevente {
  prixAchat: number;
  /** Frais de notaire en euros (déjà calculés par l'écran). */
  fraisNotaire: number;
  fraisDivers: number;
  travauxBase: number;
  /** Intérêts, assurance et frais bancaires déjà chiffrés. */
  fraisFinanciers: number;
  reventeBase: number;
  apport: number;
  /** Durée en années (≥ 0,5 côté écrans). */
  dureeAnnees: number;
}

export interface ScenarioRevente {
  fraisNotaire: number;
  coutTotal: number;
  margeBrute: number;
  margePct: number;
  roiPct: number;
  /** TRI annualisé des fonds propres (apport au mois 0, apport + marge à la revente) ; null si non défini. */
  triPct: number | null;
}

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Entrées du moteur pour un scénario saisi à l'écran (montants pris tels quels, revente exonérée). */
export function entreesDepuisSaisie(f: SaisieRevente, reventeFactor = 1, travauxFactor = 1): EntreesMarchand {
  const mois = Math.max(6, Math.round(num(f.dureeAnnees) * 12));
  return {
    prixAchatEur: num(f.prixAchat),
    fraisAcquisitionEur: num(f.fraisNotaire),
    autresCoutsEur: num(f.fraisDivers),
    // tvaPct 0 : le montant saisi est pris comme coût définitif (décision D-MB2 en attente).
    travaux: { montantHT: num(f.travauxBase) * travauxFactor, tvaPct: 0 },
    ventes: [{ prixEur: num(f.reventeBase) * reventeFactor }],
    regimeTvaRevente: "exoneree",
    dureeTravauxMois: mois,
    dureeCommercialisationMois: 0,
    financement: { mode: "forfait", fraisFinanciersEur: num(f.fraisFinanciers), fondsPropresEur: num(f.apport) },
  };
}

/** Scénario de revente calculé par le moteur unique (remplace les computeLocalScenario des onglets). */
export function scenarioRevente(f: SaisieRevente, reventeFactor = 1, travauxFactor = 1): ScenarioRevente {
  const b = calculerBilanMarchand(entreesDepuisSaisie(f, reventeFactor, travauxFactor));
  const i = b.indicateurs;
  return {
    fraisNotaire: i.fraisAcquisition,
    coutTotal: i.coutRevient,
    margeBrute: i.margeNette,
    margePct: i.margePctCout ?? 0,
    roiPct: f.apport > 0 ? (i.margeNette / f.apport) * 100 : 0,
    triPct: b.tri.fondsPropres.annuelPct,
  };
}

/**
 * Lecture des saisies persistées par le panneau Rentabilité — MÊMES défauts que le
 * Deal Center depuis toujours (8 % de notaire, 24 mois, taux 3,5 %, assurance 0,34 %).
 */
export function saisieDepuisInputs(
  raw: Record<string, unknown>,
  surcharges: { prixAchat?: number; reventeBase?: number } = {},
): SaisieRevente {
  const prixAchat = surcharges.prixAchat ?? num(raw.prixAchat);
  const fraisNotairePct = num(raw.fraisNotairePct, DEFAULT_FRAIS_NOTAIRE_PCT);
  const dureeMois = num(raw.dureeMois, 24);
  const montantPret = num(raw.montantPret);
  const tauxNominal = num(raw.tauxNominalAnnuelPct, 3.5);
  const tauxAssurance = num(raw.tauxAssuranceAnnuelPct, 0.34);
  const interets = montantPret > 0 ? montantPret * (tauxNominal / 100) * (dureeMois / 12) : 0;
  const assurance = montantPret > 0 ? montantPret * (tauxAssurance / 100) * (dureeMois / 12) : 0;
  const fraisBancaires = num(raw.fraisDossierEur) + num(raw.fraisGarantieEur) + num(raw.fraisCourtierEur);
  return {
    prixAchat,
    fraisNotaire: prixAchat * (fraisNotairePct / 100),
    fraisDivers: num(raw.fraisDivers),
    travauxBase: num(raw.travauxUtilises, num(raw.travauxEstimes)),
    fraisFinanciers: interets + assurance + fraisBancaires,
    reventeBase: surcharges.reventeBase ?? num(raw.prixReventeCible, num(raw.prixReventeEstime, prixAchat)),
    apport: num(raw.apportPersonnel),
    dureeAnnees: Math.max(0.5, dureeMois / 12),
  };
}

/**
 * Page Sortie : le panneau Rentabilité persiste `coutProjet` / `margeBrute` et la
 * durée dans `inputs.dureeMois`, alors que la page lisait `computed.coutTotal`,
 * `computed.marge` et `computed.dureeMois` (clés de l'ancienne page Rentabilité
 * marchand, plus routée) : elle retombait sur 0. Lecture des deux formats.
 */
export function referenceSortie(
  computed: Record<string, unknown> | undefined,
  inputs: Record<string, unknown> | undefined,
): { coutTotal: number | null; marge: number | null; dureeMois: number | null } {
  const c = computed ?? {};
  const i = inputs ?? {};
  const premier = (...v: unknown[]) => { for (const x of v) if (typeof x === "number" && Number.isFinite(x)) return x; return null; };
  return {
    coutTotal: premier(c.coutTotal, c.coutProjet),
    marge: premier(c.marge, c.margeBrute),
    dureeMois: premier(c.dureeMois, i.dureeMois),
  };
}

/** Scénario de sortie (page Sortie) : coût de référence + portage, TRI projet sur la durée totale. */
export function scenarioSortie(p: {
  coutTotalProjet: number; dureeReferenceMois: number; holdingMensuel: number; prixRevente: number; delaiMois: number;
}): { holding: number; marge: number; tri: number } {
  const holding = p.delaiMois * p.holdingMensuel;
  const duree = Math.round(p.dureeReferenceMois + p.delaiMois);
  if (!(p.coutTotalProjet > 0) || !(duree > 0)) return { holding, marge: p.prixRevente - p.coutTotalProjet - holding, tri: 0 };
  const b = calculerBilanMarchand({
    prixAchatEur: p.coutTotalProjet,
    fraisAcquisitionEur: 0,
    autresCoutsEur: holding,
    ventes: [{ prixEur: p.prixRevente }],
    regimeTvaRevente: "exoneree",
    dureeTravauxMois: duree,
    dureeCommercialisationMois: 0,
    financement: { mode: "forfait", fraisFinanciersEur: 0, fondsPropresEur: p.coutTotalProjet },
  });
  return { holding, marge: b.indicateurs.margeNette, tri: b.tri.fondsPropres.annuelPct ?? -100 };
}
