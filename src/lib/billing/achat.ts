// src/lib/billing/achat.ts
// =============================================================================
// STRIPE-SERVICE-1 (11/12/2026) — achat en ligne (formule ou pack de jetons) : fonctions PURES, testées sous Node.
// La requête n'emporte que { produit, periodicite, successUrl, cancelUrl } : l'utilisateur est identifié par le
// serveur grâce au jeton de session (en-tête Authorization), jamais par le corps.
// =============================================================================

export type PeriodiciteAchat = "mensuel" | "annuel";

export interface RequeteAchat {
  produit: string;
  periodicite?: PeriodiciteAchat;
  successUrl: string;
  cancelUrl: string;
}

/**
 * Corps envoyé à stripe-create-checkout. `origine` : window.location.origin ; `cheminRetour` : page où revenir
 * (ex. « /abonnement »), complétée par ?paiement=ok ou ?paiement=annule.
 */
export function construireRequeteAchat(p: {
  produit: string;
  periodicite?: PeriodiciteAchat | null;
  origine: string;
  cheminRetour: string;
}): RequeteAchat {
  const produit = p.produit.trim();
  if (!produit) throw new Error("Produit à acheter manquant.");
  const base = new URL(p.cheminRetour.startsWith("/") ? p.cheminRetour : `/${p.cheminRetour}`, p.origine);
  const retour = (etat: "ok" | "annule") => {
    const u = new URL(base.toString());
    u.searchParams.set("paiement", etat);
    return u.toString();
  };
  return {
    produit,
    ...(p.periodicite ? { periodicite: p.periodicite } : {}),
    successUrl: retour("ok"),
    cancelUrl: retour("annule"),
  };
}

export const CONTACT_PAIEMENT = "contact@mimmoza.fr";

/** Erreur d'achat affichable telle quelle à l'utilisateur. */
export class ErreurAchat extends Error {
  readonly statut: number | null;
  readonly code: string | null;
  constructor(message: string, statut: number | null = null, code: string | null = null) {
    super(message);
    this.name = "ErreurAchat";
    this.statut = statut;
    this.code = code;
  }
}

/** Message clair pour l'utilisateur à partir de la réponse de stripe-create-checkout. */
export function messageErreurAchat(statut: number | null, corps: { code?: string; error?: string } | null): string {
  const code = corps?.code ?? "";
  if (statut === 401) return "Votre session a expiré : reconnectez-vous pour finaliser l'achat.";
  if (statut === 503 || code === "STRIPE_NON_CONFIGURE" || code.startsWith("PRIX_STRIPE_")) {
    return `Le paiement en ligne n'est pas encore disponible pour cette offre. Réessayez un peu plus tard ou écrivez à ${CONTACT_PAIEMENT}.`;
  }
  if (statut === 400 && corps?.error) return corps.error;
  return `Le paiement n'a pas pu démarrer. Réessayez dans un instant ou écrivez à ${CONTACT_PAIEMENT}.`;
}

/** Message affiché au retour de Stripe (?paiement=ok | annule), null sinon. */
export function messageRetourPaiement(valeur: string | null): { ton: "succes" | "info"; texte: string } | null {
  if (valeur === "ok") {
    return { ton: "succes", texte: "Paiement reçu, merci ! Votre formule ou vos jetons seront visibles d'ici quelques instants." };
  }
  if (valeur === "annule") return { ton: "info", texte: "Paiement annulé : rien n'a été débité." };
  return null;
}
