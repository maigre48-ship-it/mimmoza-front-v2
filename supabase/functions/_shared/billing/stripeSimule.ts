// supabase/functions/_shared/billing/stripeSimule.ts
// =============================================================================
// STRIPE-TARIFS-1 (11/12/2026) — client Stripe SIMULÉ en mémoire, pour les tests (aucun appel réseau).
// Reproduit ce qui compte : un prix est immuable ; une lookup_key n'est portée que par un prix à la fois
// (transfer_lookup_key la déplace) ; un prix archivé n'est plus trouvé par prixParCle. Pannes injectables.
// Réservé aux tests : n'est importé par aucune fonction déployée.
// =============================================================================

import { metadonneesPrix, type ClientStripe, type PrixStripe } from './syncStripe.ts';

export interface StripeSimule extends ClientStripe {
  prix: PrixStripe[];
  produits: Map<string, string>;
  appels: string[];
  /** Fait échouer la prochaine opération dont le nom (ex. « creerPrix:mimmoza_pack_tokens_200 ») commence par ce texte. */
  panne: (prefixe: string, fois?: number) => void;
}

export function stripeSimule(): StripeSimule {
  const prix: PrixStripe[] = [];
  const produits = new Map<string, string>();
  const appels: string[] = [];
  const pannes: { prefixe: string; reste: number }[] = [];
  let n = 0;
  const noter = (nom: string) => {
    appels.push(nom);
    const p = pannes.find((x) => x.reste > 0 && nom.startsWith(x.prefixe));
    if (p) { p.reste--; throw new Error(`Stripe simulé : panne sur ${nom}`); }
  };
  return {
    prix, produits, appels,
    panne(prefixe, fois = 1) { pannes.push({ prefixe, reste: fois }); },
    async prixParCle(k) {
      noter(`prixParCle:${k}`);
      const p = prix.find((x) => x.actif && x.lookupKey === k);
      return p ? { ...p, metadata: { ...p.metadata } } : null;
    },
    async prixActifsDuProduit(id) {
      noter(`prixActifsDuProduit:${id}`);
      return prix.filter((x) => x.actif && x.produitId === id).map((x) => ({ ...x, metadata: { ...x.metadata } }));
    },
    async assurerProduit(p) {
      noter(`assurerProduit:${p.id}`);
      produits.set(p.id, p.nom);
    },
    async creerPrix({ produit, versionGrille }) {
      noter(`creerPrix:${produit.lookupKey}`);
      for (const x of prix) if (x.lookupKey === produit.lookupKey) x.lookupKey = null; // transfer_lookup_key
      const nouveau: PrixStripe = {
        id: `price_simule_${++n}`, produitId: produit.produitId, lookupKey: produit.lookupKey,
        montantCentimes: produit.montantCentimes, devise: produit.devise, intervalle: produit.intervalle, actif: true,
        metadata: metadonneesPrix(produit, versionGrille),
      };
      prix.push(nouveau);
      return { ...nouveau };
    },
    async archiverPrix(id) {
      noter(`archiverPrix:${id}`);
      const p = prix.find((x) => x.id === id);
      if (!p) throw new Error(`prix inconnu ${id}`);
      p.actif = false;
    },
  };
}
