// src/spaces/copilot/lib/codeInseeDeal.ts — BILAN-INDICES-5
// Code commune INSEE du deal envoyé au tchat (décision d'Albé du 08/12/2026), SEULEMENT sur la page d'un deal :
// `pageContext.code_insee` + `pageContext.code_insee_origine = 'deal'`. Le serveur (copilot-chat,
// agent/code-commune-deal.ts) ne s'en sert que pour le barème rénovation, et jamais quand l'utilisateur demande un autre
// lieu. Rien n'est ajouté au stockage des deals : le code est lu dans le deal (codeCommuneAJour, BILAN-INDICES-4).
// Module PUR (aucun store importé : testable sous node --test).
import { codeCommuneAJour, type ChampsAdresseDeal } from "../../marchand/services/codeCommuneDeal";

export const ORIGINE_CODE_DEAL = "deal" as const;

/** Pages d'un deal (marchand de biens) : écrans qui portent sur le deal actif. Pas le pipeline, ni le sourcing, ni le
 *  marché, ni les risques ou l'estimation (on peut y chercher un autre lieu). */
export const PAGES_DU_DEAL: readonly string[] = [
  "/marchand-de-bien/deal-center",
  "/marchand-de-bien/analyse",
  "/marchand-de-bien/execution",
  "/marchand-de-bien/execution/simulation",
  "/marchand-de-bien/planning",
  "/marchand-de-bien/sortie",
  "/marchand-de-bien/exports",
];

const normaliser = (p: string | null | undefined) => (p ?? "").split(/[?#]/)[0].replace(/\/+$/, "") || "/";

export function estPageDuDeal(pathname: string | null | undefined): boolean {
  return PAGES_DU_DEAL.includes(normaliser(pathname));
}

export interface ChampsCodeInseeDeal { code_insee?: string; code_insee_origine?: typeof ORIGINE_CODE_DEAL }

/** Champs à ajouter au contexte de page : le code du deal (à jour de son adresse) sur la page d'un deal, sinon rien. */
export function champsCodeInseeDuDeal(deal: ChampsAdresseDeal | null | undefined, pathname: string): ChampsCodeInseeDeal {
  if (!deal || !estPageDuDeal(pathname)) return {};
  const code = codeCommuneAJour(deal);
  return code ? { code_insee: code, code_insee_origine: ORIGINE_CODE_DEAL } : {};
}

/**
 * Contexte de page à ENVOYER : le code du deal n'est gardé que si la page qui l'a posé est la page ouverte au moment de
 * l'envoi (le contexte actif est un état global qui peut survivre à la navigation, MimmozIA compris) et si c'est une
 * page de deal. Ne modifie pas l'objet reçu.
 */
export function pageContextPourEnvoi<T extends { pathname?: string } & ChampsCodeInseeDeal>(pageContext: T, pathnameCourant: string): T {
  if (pageContext.code_insee === undefined && pageContext.code_insee_origine === undefined) return pageContext;
  const valable = pageContext.code_insee_origine === ORIGINE_CODE_DEAL && estPageDuDeal(pathnameCourant)
    && normaliser(pageContext.pathname) === normaliser(pathnameCourant);
  if (valable) return pageContext;
  const { code_insee: _c, code_insee_origine: _o, ...reste } = pageContext;
  return reste as T;
}
