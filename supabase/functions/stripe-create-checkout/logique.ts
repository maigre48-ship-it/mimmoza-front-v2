// supabase/functions/stripe-create-checkout/logique.ts
// =============================================================================
// STRIPE-TARIFS-1 (11/12/2026) — choix du prix Stripe d'un paiement, sans Deno ni réseau (testé sous Node).
// Le client demande un PRODUIT de la grille (code d'abonnement + périodicité, ou code de pack de jetons), plus jamais
// un identifiant de prix Stripe : le prix est retrouvé par sa clé de recherche (lookup_key « mimmoza_… », voir
// _shared/billing/syncStripe.ts), et refusé s'il ne correspond pas à la grille ACTIVE — on ne facture jamais un ancien
// prix en silence.
// =============================================================================

import { produitsVendables, prixConforme, type ClientStripe, type LigneGrille, type Periodicite, type ProduitVendable } from '../_shared/billing/syncStripe.ts';

export class ErreurCheckout extends Error {
  constructor(readonly code: string, message: string, readonly statut = 400) { super(message); }
}

export interface PrixResolu {
  prixId: string;
  mode: 'subscription' | 'payment';
  produit: ProduitVendable;
}

const RESYNCHRONISER = 'Un administrateur doit cliquer « Resynchroniser Stripe » dans Administration › Tarifs.';

/** Lit la demande du client : { produit, periodicite? }. Un ancien `priceId` est refusé avec un message clair. */
export function lireDemande(corps: unknown): { produit: string; periodicite: Periodicite | null } {
  const c = (corps ?? {}) as Record<string, unknown>;
  const produit = typeof c.produit === 'string' ? c.produit.trim().slice(0, 64) : '';
  if (!produit) {
    if (c.priceId) throw new ErreurCheckout('PRICE_ID_REFUSE', 'Le paiement se demande désormais par produit ({ produit, periodicite }), plus par identifiant de prix Stripe.');
    throw new ErreurCheckout('PRODUIT_REQUIS', 'Produit requis (code de formule ou de pack de jetons).');
  }
  const p = c.periodicite;
  if (p != null && p !== 'mensuel' && p !== 'annuel') throw new ErreurCheckout('PERIODICITE', 'Périodicité : « mensuel » ou « annuel ».');
  return { produit, periodicite: (p as Periodicite | undefined) ?? null };
}

/**
 * Prix Stripe à facturer pour un produit de la grille active (`lignes`). Erreurs claires :
 *   · PRODUIT_INCONNU (400) : pas vendu par Stripe dans la grille active ;
 *   · PRIX_STRIPE_ABSENT (503) : aucun prix Stripe ne porte la clé ;
 *   · PRIX_STRIPE_DESYNCHRONISE (503) : le prix Stripe ne correspond pas à la grille (montant, période, jetons).
 */
export async function resoudrePrixCheckout(
  demande: { produit: string; periodicite: Periodicite | null },
  lignes: readonly LigneGrille[],
  client: ClientStripe,
): Promise<PrixResolu> {
  const candidats = produitsVendables(lignes).filter((p) => p.code === demande.produit);
  const produit = candidats.find((p) => p.genre === 'pack_jetons')
    ?? candidats.find((p) => p.periodicite === (demande.periodicite ?? 'mensuel'));
  if (!produit) {
    throw new ErreurCheckout('PRODUIT_INCONNU', `« ${demande.produit}${demande.periodicite ? ` (${demande.periodicite})` : ''} » n'est pas vendu en ligne dans la grille active.`);
  }
  const prix = await client.prixParCle(produit.lookupKey);
  if (!prix) {
    throw new ErreurCheckout('PRIX_STRIPE_ABSENT', `Paiement en ligne indisponible pour « ${produit.nom} » : aucun prix Stripe ${produit.lookupKey}. ${RESYNCHRONISER}`, 503);
  }
  if (!prixConforme(prix, produit)) {
    throw new ErreurCheckout('PRIX_STRIPE_DESYNCHRONISE', `Paiement en ligne suspendu pour « ${produit.nom} » : le prix Stripe (${prix.montantCentimes ?? '?'} c) ne correspond pas à la grille active (${produit.montantCentimes} c). ${RESYNCHRONISER}`, 503);
  }
  return { prixId: prix.id, mode: produit.intervalle ? 'subscription' : 'payment', produit };
}

// =============================================================================
// STRIPE-SERVICE-1 (11/12/2026) — traitement complet d'une demande de paiement, sans Deno ni réseau.
// L'IDENTITÉ vient du jeton de session (Authorization: Bearer <JWT>, vérifié auprès de GoTrue par `authentifier`),
// JAMAIS du corps : un `userId` envoyé par le navigateur est ignoré. Sans session valide : 401.
// Le client Stripe (customer) déjà enregistré sur le profil est réutilisé ; sinon il est créé puis enregistré.
// =============================================================================

export interface ProfilFacturation {
  stripe_customer_id: string | null;
  email: string | null;
}

export interface DependancesCheckout {
  /** Identifiant du compte connecté porteur du JWT, null si absent / invalide / anon. */
  authentifier(req: Request): Promise<string | null>;
  /** Client des prix Stripe ; null si STRIPE_SECRET_KEY absente. */
  clientPrix: ClientStripe | null;
  /** Lignes de la grille ACTIVE. */
  lignes(): Promise<readonly LigneGrille[]>;
  profils: {
    lire(userId: string): Promise<ProfilFacturation | null>;
    enregistrerClientStripe(userId: string, customerId: string): Promise<void>;
  };
  stripe: {
    creerClient(p: { email: string | null; userId: string }): Promise<string>;
    creerSession(p: ParametresSession): Promise<{ url: string | null }>;
  };
  /** Stripe Tax (STRIPE_TAXE_AUTO=1). */
  taxeAuto?: boolean;
  /** Origines autorisées pour successUrl / cancelUrl (vide : toute URL https, ou http://localhost). */
  originesAutorisees?: readonly string[];
}

export interface ParametresSession {
  customer: string;
  mode: 'subscription' | 'payment';
  prixId: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
  taxeAuto: boolean;
}

export interface ReponseCheckout {
  statut: number;
  corps: { ok: boolean; url?: string; code?: string; error?: string };
}

/** URL de retour acceptable : https (ou http://localhost en développement), et origine autorisée si une liste est posée. */
export function urlRetourValide(brut: unknown, origines: readonly string[] = []): string | null {
  if (typeof brut !== 'string' || !brut) return null;
  let u: URL;
  try { u = new URL(brut); } catch { return null; }
  const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  if (u.protocol !== 'https:' && !local) return null;
  if (origines.length > 0 && !origines.includes(u.origin)) return null;
  return u.toString();
}

export async function traiterCheckout(req: Request, d: DependancesCheckout): Promise<ReponseCheckout> {
  const erreur = (statut: number, code: string, error: string): ReponseCheckout => ({ statut, corps: { ok: false, code, error } });
  try {
    // 1. Identité : jeton de session uniquement (le corps n'est même pas lu avant).
    const userId = await d.authentifier(req);
    if (!userId) return erreur(401, 'UNAUTHORIZED', 'Session requise : reconnectez-vous pour payer.');

    // 2. Demande : { produit, periodicite?, successUrl, cancelUrl } ; un éventuel `userId` du corps est ignoré.
    const corps = await req.json().catch(() => null) as Record<string, unknown> | null;
    const successUrl = urlRetourValide(corps?.successUrl, d.originesAutorisees);
    const cancelUrl = urlRetourValide(corps?.cancelUrl, d.originesAutorisees);
    if (!successUrl || !cancelUrl) return erreur(400, 'SAISIE', 'successUrl et cancelUrl (adresses du site) requis.');
    const demande = lireDemande(corps);

    // 3. Prix Stripe de la grille active.
    if (!d.clientPrix) {
      throw new ErreurCheckout('STRIPE_NON_CONFIGURE', "Paiement en ligne indisponible : Stripe n'est pas configuré (STRIPE_SECRET_KEY).", 503);
    }
    const resolu = await resoudrePrixCheckout(demande, await d.lignes(), d.clientPrix);

    // 4. Client Stripe : celui du profil s'il existe, sinon créé et enregistré.
    const profil = await d.profils.lire(userId);
    let customerId = profil?.stripe_customer_id ?? null;
    if (!customerId) {
      customerId = await d.stripe.creerClient({ email: profil?.email ?? null, userId });
      await d.profils.enregistrerClientStripe(userId, customerId);
    }

    // 5. Session de paiement.
    const metadata = {
      supabase_user_id: userId,
      mimmoza_genre: resolu.produit.genre,
      mimmoza_code: resolu.produit.code,
      mimmoza_periodicite: resolu.produit.periodicite,
    };
    const session = await d.stripe.creerSession({
      customer: customerId, mode: resolu.mode, prixId: resolu.prixId, successUrl, cancelUrl, metadata, taxeAuto: d.taxeAuto === true,
    });
    if (!session.url) return erreur(502, 'STRIPE_SANS_URL', 'Stripe n’a pas renvoyé d’adresse de paiement.');
    return { statut: 200, corps: { ok: true, url: session.url } };
  } catch (e) {
    if (e instanceof ErreurCheckout) return erreur(e.statut, e.code, e.message);
    console.error('[stripe-create-checkout]', e);
    return erreur(500, 'ERREUR', 'Création du paiement impossible.');
  }
}
