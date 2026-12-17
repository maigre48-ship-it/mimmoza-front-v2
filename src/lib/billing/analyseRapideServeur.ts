// src/lib/billing/analyseRapideServeur.ts
// =============================================================================
// ANALYSE-RAPIDE-SERVEUR-1 (18/12/2026) — le remboursement de l'analyse rapide est décidé par le SERVEUR.
//
// Interrupteur site : VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR (seule la valeur « actif » allume ; éteint par défaut).
//   · éteint : parcours historique (le navigateur appelle refund_quick_analysis / confirm_quick_analysis) ;
//   · allumé : l'adresse est géocodée AVANT la réservation (une adresse introuvable ne coûte rien), le ticket est
//     envoyé à valuation-engine (`ticketAnalyseRapide`) qui clôt ou rembourse lui-même ; le navigateur n'appelle plus
//     ni refund_quick_analysis ni confirm_quick_analysis.
// À allumer APRÈS le déploiement de valuation-engine avec ANALYSE_RAPIDE_CLOTURE_SERVEUR = actif, et AVANT la
// migration 20261218110100 (qui ferme refund_quick_analysis au navigateur).
// =============================================================================

// `?.` : sous Node (tests), import.meta.env n'existe pas → éteint.
export const REMBOURSEMENT_SERVEUR_ACTIF: boolean =
  import.meta.env?.VITE_ANALYSE_RAPIDE_REMBOURSEMENT_SERVEUR === "actif";

/** Clôture du ticket telle que la renvoie valuation-engine (champ `analyseRapide`). */
export interface ClotureServeur {
  statut: string | null;
  rembourse: boolean;
  raison: string | null;
}

/** Lit le champ `analyseRapide` d'une réponse (succès ou erreur) de valuation-engine ; null s'il est absent. */
export function lireClotureServeur(corps: unknown): ClotureServeur | null {
  if (!corps || typeof corps !== "object") return null;
  const c = (corps as { analyseRapide?: unknown }).analyseRapide;
  if (!c || typeof c !== "object") return null;
  const o = c as { statut?: unknown; rembourse?: unknown; raison?: unknown };
  return {
    statut: typeof o.statut === "string" ? o.statut : null,
    rembourse: o.rembourse === true,
    raison: typeof o.raison === "string" ? o.raison : null,
  };
}

/** Corps d'erreur d'un appel `supabase.functions.invoke` (FunctionsHttpError : la Response est dans `context`). */
export async function corpsErreurFonction(error: unknown): Promise<unknown> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!ctx || typeof (ctx as Response).json !== "function") return null;
  try {
    return await (ctx as Response).clone().json();
  } catch {
    return null;
  }
}
