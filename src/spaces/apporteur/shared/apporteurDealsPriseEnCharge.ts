// src/spaces/apporteur/shared/apporteurDealsPriseEnCharge.ts
//
// SECU-APPORTEUR-1 (12/12/2026) — gestes du promoteur sur un deal apporteur qui ne lui
// appartient pas (rattacher une étude, qualifier, refuser). Ils passent par deux fonctions
// SQL SECURITY DEFINER (rattacher_etude_apporteur_deal, refuser_apporteur_deal) : la table
// n'est plus modifiable en direct par le promoteur. Ce module ne contient que la partie pure
// (paramètres d'appel, traduction des erreurs) pour être testable sans Supabase.

export const RPC_RATTACHER_ETUDE = "rattacher_etude_apporteur_deal";
export const RPC_REFUSER = "refuser_apporteur_deal";

export type PriseEnChargeErreur =
  | "NOT_AUTHENTICATED"
  | "DEAL_NOT_FOUND"
  | "PROPRE_DEAL"
  | "NON_PRIS_EN_CHARGE"
  | "STATUT_INCOMPATIBLE"
  | "ETUDE_INTROUVABLE"
  | "UNKNOWN";

export const PRISE_EN_CHARGE_MESSAGES: Record<PriseEnChargeErreur, string> = {
  NOT_AUTHENTICATED:   "Vous devez être connecté.",
  DEAL_NOT_FOUND:      "Cette opportunité n'existe plus.",
  PROPRE_DEAL:         "Vous ne pouvez pas refuser votre propre dépôt.",
  NON_PRIS_EN_CHARGE:  "Débloquez d'abord cette opportunité.",
  STATUT_INCOMPATIBLE: "Cette opportunité ne peut plus être modifiée.",
  ETUDE_INTROUVABLE:   "L'étude à rattacher est introuvable.",
  UNKNOWN:             "L'opération sur l'opportunité a échoué.",
};

export class PriseEnChargeError extends Error {
  readonly code: PriseEnChargeErreur;

  constructor(code: PriseEnChargeErreur) {
    super(PRISE_EN_CHARGE_MESSAGES[code]);
    this.name = "PriseEnChargeError";
    this.code = code;
  }
}

/** Code métier contenu dans le message d'erreur Postgres (RAISE EXCEPTION '<CODE>'). */
export function codePriseEnCharge(raw: string | null | undefined): PriseEnChargeErreur {
  const texte = raw ?? "";
  const codes = Object.keys(PRISE_EN_CHARGE_MESSAGES) as PriseEnChargeErreur[];
  return codes.find((c) => c !== "UNKNOWN" && texte.includes(c)) ?? "UNKNOWN";
}

/** Paramètres de rattacher_etude_apporteur_deal (noms SQL exacts). */
export function parametresRattacherEtude(
  dealId: string,
  studyId: string,
  qualifier: boolean,
): { p_deal_id: string; p_study_id: string; p_qualifier: boolean } {
  if (!dealId) throw new Error("dealId manquant");
  if (!studyId) throw new Error("studyId manquant");
  return { p_deal_id: dealId, p_study_id: studyId, p_qualifier: qualifier };
}

/** Paramètres de refuser_apporteur_deal. */
export function parametresRefuser(dealId: string): { p_deal_id: string } {
  if (!dealId) throw new Error("dealId manquant");
  return { p_deal_id: dealId };
}
