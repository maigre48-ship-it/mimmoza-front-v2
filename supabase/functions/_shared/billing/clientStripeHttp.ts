// supabase/functions/_shared/billing/clientStripeHttp.ts
// =============================================================================
// STRIPE-TARIFS-1 (11/12/2026) — implémentation RÉELLE du ClientStripe de syncStripe.ts, par l'API HTTP de Stripe
// (fetch, formulaire urlencodé), sans SDK : utilisable dans toute fonction Deno, et testable sous Node avec un fetch
// simulé (aucun appel réseau dans les tests).
// Version d'API figée : 2024-06-20 (celle des fonctions stripe-create-checkout et stripe-webhook).
// =============================================================================

import { metadonneesPrix, type ClientStripe, type IntervalleStripe, type PrixStripe } from './syncStripe.ts';

export const STRIPE_API = 'https://api.stripe.com/v1';
export const STRIPE_VERSION = '2024-06-20';
export const DELAI_STRIPE_MS = 8_000;

type Parametres = Record<string, unknown>;

/** Encodage « formulaire » de Stripe : metadata[cle]=v, recurring[interval]=month, lookup_keys[0]=k. */
export function encoderFormulaire(params: Parametres, prefixe = ''): string[] {
  const paires: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const cle = prefixe ? `${prefixe}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => paires.push(`${encodeURIComponent(`${cle}[${i}]`)}=${encodeURIComponent(String(x))}`));
    else if (typeof v === 'object') paires.push(...encoderFormulaire(v as Parametres, cle));
    else paires.push(`${encodeURIComponent(cle)}=${encodeURIComponent(String(v))}`);
  }
  return paires;
}

interface PrixBrut {
  id: string;
  product: string | { id: string };
  lookup_key: string | null;
  unit_amount: number | null;
  currency: string;
  recurring: { interval: string } | null;
  active: boolean;
  metadata: Record<string, string> | null;
}

export function convertirPrix(p: PrixBrut): PrixStripe {
  const intervalle = p.recurring?.interval === 'month' || p.recurring?.interval === 'year' ? p.recurring.interval as IntervalleStripe : null;
  return {
    id: p.id,
    produitId: typeof p.product === 'string' ? p.product : p.product.id,
    lookupKey: p.lookup_key ?? null,
    montantCentimes: p.unit_amount,
    devise: p.currency,
    intervalle,
    actif: p.active,
    metadata: p.metadata ?? {},
  };
}

export class ErreurStripe extends Error {
  constructor(readonly statut: number, message: string) { super(message); }
}

export function clientStripeHttp(cleSecrete: string, fetchFn: typeof fetch = fetch): ClientStripe {
  async function appel<T>(methode: 'GET' | 'POST', chemin: string, params: Parametres = {}): Promise<T> {
    const corps = encoderFormulaire(params).join('&');
    const url = methode === 'GET' && corps ? `${STRIPE_API}${chemin}?${corps}` : `${STRIPE_API}${chemin}`;
    const r = await fetchFn(url, {
      method: methode,
      headers: {
        Authorization: `Bearer ${cleSecrete}`,
        'Stripe-Version': STRIPE_VERSION,
        ...(methode === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      },
      ...(methode === 'POST' ? { body: corps } : {}),
      signal: AbortSignal.timeout(DELAI_STRIPE_MS),
    });
    const json = await r.json().catch(() => ({})) as { error?: { message?: string } };
    if (!r.ok) throw new ErreurStripe(r.status, `Stripe ${r.status} : ${json.error?.message ?? 'erreur inconnue'}`);
    return json as T;
  }

  return {
    async prixParCle(lookupKey) {
      const r = await appel<{ data: PrixBrut[] }>('GET', '/prices', { lookup_keys: [lookupKey], active: true, limit: 1 });
      return r.data[0] ? convertirPrix(r.data[0]) : null;
    },
    async prixActifsDuProduit(produitId) {
      const r = await appel<{ data: PrixBrut[] }>('GET', '/prices', { product: produitId, active: true, limit: 100 });
      return r.data.map(convertirPrix);
    },
    async assurerProduit(p) {
      let existant: { name: string; active: boolean } | null = null;
      try {
        existant = await appel<{ name: string; active: boolean }>('GET', `/products/${encodeURIComponent(p.id)}`);
      } catch (e) {
        if (!(e instanceof ErreurStripe && e.statut === 404)) throw e;
      }
      if (!existant) {
        await appel('POST', '/products', { id: p.id, name: p.nom, metadata: p.metadata });
      } else if (existant.name !== p.nom || !existant.active) {
        await appel('POST', `/products/${encodeURIComponent(p.id)}`, { name: p.nom, active: true });
      }
    },
    async creerPrix({ produit, versionGrille }) {
      const brut = await appel<PrixBrut>('POST', '/prices', {
        product: produit.produitId,
        currency: produit.devise,
        unit_amount: produit.montantCentimes,
        // Montants de la grille HORS TAXES : la TVA s'ajoute (Stripe Tax ou taux de TVA configurés dans Stripe).
        tax_behavior: 'exclusive',
        recurring: produit.intervalle ? { interval: produit.intervalle } : undefined,
        lookup_key: produit.lookupKey,
        transfer_lookup_key: true,
        nickname: `${produit.nom} — ${produit.periodicite} (grille ${versionGrille})`,
        metadata: metadonneesPrix(produit, versionGrille),
      });
      return convertirPrix(brut);
    },
    async archiverPrix(id) {
      await appel('POST', `/prices/${encodeURIComponent(id)}`, { active: false });
    },
  };
}

/** Client réel si STRIPE_SECRET_KEY est posée, sinon null (synchronisation « non configurée », jamais bloquante). */
export function clientStripeDepuisEnvironnement(fetchFn?: typeof fetch): ClientStripe | null {
  const env = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
  const cle = env?.get('STRIPE_SECRET_KEY')?.trim();
  return cle ? clientStripeHttp(cle, fetchFn) : null;
}
