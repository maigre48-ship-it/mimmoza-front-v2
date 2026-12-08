// src/spaces/investisseur/engine/bilanMarchandAdaptateurs.ts
// =============================================================================
// MARCHAND-BILAN-1 — ADAPTATEURS des écrans vers le moteur unique du bilan
// marchand de biens (supabase/functions/_shared/finance/marchand/bilan.ts).
//
// Une seule formule de coût de revient, de marge et de TRI pour le Deal Center,
// le Pack investissement, le panneau Rentabilité, la page Sortie, l'export PDF
// et la qualification Sourcing — mêmes entrées, mêmes chiffres.
// Décisions d'Albé du 07/12/2026 appliquées ici :
//   · D-MB1 : frais d'acquisition par défaut SELON LE PROFIL (marchand qui
//     s'engage à revendre : TPF 0,715 % + émoluments 1 % [H] ; sinon ≈ 8 %
//     droit commun [H]) — toujours modifiables, affichés comme hypothèse ;
//   · D-MB2 : travaux comptés TTC quand la revente n'est pas soumise à TVA
//     (TVA non récupérable), HT quand elle l'est — raison affichée.
// =============================================================================
import { calculerBilanMarchand, type EntreesMarchand } from "../../../../supabase/functions/_shared/finance/marchand/bilan.ts";
import { REGLES_MARCHAND, type RegimeTvaRevente } from "../../../../supabase/functions/_shared/finance/marchand/regles.ts";
import { DEFAULT_FRAIS_NOTAIRE_PCT } from "../types/rentabilite.types";

export type ProfilAcquereur = "marchand" | "investisseur";

export interface FraisAcquisitionDefaut {
  /** Taux retenu, en % du prix d'achat. */
  pct: number;
  source: "saisi" | "defaut";
  regime: "marchand" | "droit_commun";
  profil: ProfilAcquereur;
  engagementRevente: boolean;
  /** Texte d'hypothèse à afficher à côté du taux. */
  libelle: string;
}

/** Taux du régime marchand : TPF 0,715 % (CGI 1115 / 1020, BOFiP) + émoluments, CSI et débours 1 % [H] = 1,715 %. */
export const FRAIS_ACQUISITION_MARCHAND_PCT =
  Math.round((REGLES_MARCHAND.tpfMarchandPct.valeur + REGLES_MARCHAND.fraisNotairePct.valeur) * 1000) / 1000;

/**
 * D-MB1 — frais d'acquisition par défaut selon le profil. Saisie de l'écran
 * (`fraisNotairePct`) prioritaire. Profil : `profilAcquereur` saisi, sinon
 * déduit de la stratégie (revente → marchand, location → investisseur).
 * Engagement de revendre : `engagementRevente` saisi, sinon oui pour un marchand.
 */
export function fraisAcquisitionParDefaut(raw: Record<string, unknown> = {}): FraisAcquisitionDefaut {
  const profil: ProfilAcquereur =
    raw.profilAcquereur === "marchand" || raw.profilAcquereur === "investisseur"
      ? raw.profilAcquereur
      : raw.strategy === "location" ? "investisseur" : "marchand";
  const engagementRevente = typeof raw.engagementRevente === "boolean" ? raw.engagementRevente : profil === "marchand";
  const regime = profil === "marchand" && engagementRevente ? "marchand" : "droit_commun";
  const saisi = typeof raw.fraisNotairePct === "number" && Number.isFinite(raw.fraisNotairePct);
  const pct = saisi ? (raw.fraisNotairePct as number) : regime === "marchand" ? FRAIS_ACQUISITION_MARCHAND_PCT : DEFAULT_FRAIS_NOTAIRE_PCT;
  const libelle = saisi
    ? `Frais d'acquisition saisis : ${pct.toLocaleString("fr-FR")} % du prix.`
    : regime === "marchand"
      ? `Hypothèse : marchand de biens qui s'engage à revendre (5 ans, 2 ans pour une vente par lots) — taxe de publicité foncière 0,715 % (CGI art. 1115 et 1020, BOI-ENR-DMTOI-10-50) + émoluments, CSI et débours ≈ 1 % [H] = ${FRAIS_ACQUISITION_MARCHAND_PCT.toLocaleString("fr-FR")} %. Modifiable.`
      : `Hypothèse : droit commun (${profil === "marchand" ? "sans engagement de revendre" : "investisseur"}) — droits de mutation et frais ≈ ${DEFAULT_FRAIS_NOTAIRE_PCT.toLocaleString("fr-FR")} % [H]. Modifiable.`;
  return { pct, source: saisi ? "saisi" : "defaut", regime, profil, engagementRevente, libelle };
}

/** D-MB2 — raison affichée du traitement de la TVA sur les travaux. */
export function raisonTvaTravaux(regime: RegimeTvaRevente): string {
  return regime === "exoneree"
    ? `Travaux comptés TTC (+${REGLES_MARCHAND.tvaTravauxPct.valeur} % [H]) : la revente est exonérée de TVA, la TVA sur travaux n'est pas récupérable (BOI-TVA-DED-10-10).`
    : "Travaux comptés HT : la revente est soumise à TVA, la TVA sur travaux est récupérable (BOI-TVA-DED-10-10).";
}

const REGIMES_TVA: readonly RegimeTvaRevente[] = ["exoneree", "marge", "prix_total"];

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
  /** TVA de la revente ; défaut « exoneree » (bien ancien > 5 ans sans option). */
  regimeTvaRevente?: RegimeTvaRevente;
}

export interface ScenarioRevente {
  fraisNotaire: number;
  coutTotal: number;
  margeBrute: number;
  margePct: number;
  roiPct: number;
  /** TRI annualisé des fonds propres (apport au mois 0, apport + marge à la revente) ; null si non défini. */
  triPct: number | null;
  /** Travaux retenus dans le coût (TTC si revente exonérée, HT sinon). */
  travauxRetenus: number;
  tvaDue: number;
  regimeTvaRevente: RegimeTvaRevente;
  raisonTravaux: string;
}

const num = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Entrées du moteur pour un scénario saisi à l'écran (travaux saisis HT, TVA selon le régime de revente). */
export function entreesDepuisSaisie(f: SaisieRevente, reventeFactor = 1, travauxFactor = 1): EntreesMarchand {
  const mois = Math.max(6, Math.round(num(f.dureeAnnees) * 12));
  return {
    prixAchatEur: num(f.prixAchat),
    fraisAcquisitionEur: num(f.fraisNotaire),
    autresCoutsEur: num(f.fraisDivers),
    // D-MB2 : montant saisi HT ; le moteur le compte TTC si la revente est exonérée.
    travaux: { montantHT: num(f.travauxBase) * travauxFactor },
    ventes: [{ prixEur: num(f.reventeBase) * reventeFactor }],
    regimeTvaRevente: f.regimeTvaRevente ?? "exoneree",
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
    travauxRetenus: i.travauxRetenus,
    tvaDue: i.tvaDue,
    regimeTvaRevente: b.regimeTva,
    raisonTravaux: raisonTvaTravaux(b.regimeTva),
  };
}

/**
 * Lecture des saisies persistées par le panneau Rentabilité — mêmes défauts pour tous
 * les écrans (frais d'acquisition selon le profil, D-MB1 ; 24 mois, taux 3,5 %, assurance 0,34 %).
 */
export function saisieDepuisInputs(
  raw: Record<string, unknown>,
  surcharges: { prixAchat?: number; reventeBase?: number } = {},
): SaisieRevente {
  const prixAchat = surcharges.prixAchat ?? num(raw.prixAchat);
  const fraisNotairePct = fraisAcquisitionParDefaut(raw).pct;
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
    regimeTvaRevente: REGIMES_TVA.find((r) => r === raw.regimeTvaRevente) ?? "exoneree",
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
