// supabase/functions/_shared/billing/grilleServeur.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — charge la grille de prix ACTIVE (table billing_catalogue, lecture publique) et l'applique
// au catalogue en mémoire (grilleDynamique.ts). À appeler en tête de chaque requête d'une fonction qui calcule un prix :
//   await assurerGrilleServeur();
// · cache de 60 s par instance : au plus une lecture (deux petites requêtes REST) par minute ;
// · jamais bloquant : en cas de panne ou de délai (> 2 s), les prix déjà en mémoire restent (ceux du code au
//   démarrage) ; un devis calculé sur une grille périmée est refusé par la base (CATALOGUE_DESYNCHRONISE), rien n'est
//   débité ;
// · après une publication depuis l'administration, une instance déjà chaude prend les nouveaux prix en 60 s au plus.
// =============================================================================

import { appliquerGrilleServeur, type LigneServeur, type ResultatApplication } from './grilleDynamique.ts';

export const DUREE_CACHE_MS = 60_000;
export const DELAI_MAX_MS = 2_000;

export interface SourceGrille {
  url: string;
  cle: string;
  fetchFn?: typeof fetch;
}

/** Lit la version active et ses lignes par l'API REST (PostgREST). null : aucune version active. */
export async function lireGrilleActive(s: SourceGrille): Promise<{ version: string; empreinte: string; lignes: LigneServeur[] } | null> {
  const f = s.fetchFn ?? fetch;
  const entetes = { apikey: s.cle, Authorization: `Bearer ${s.cle}`, Accept: 'application/json' };
  const signal = AbortSignal.timeout(DELAI_MAX_MS);
  const rv = await f(`${s.url}/rest/v1/billing_catalogue_versions?active=eq.true&select=version_grille,empreinte`, { headers: entetes, signal });
  if (!rv.ok) throw new Error(`billing_catalogue_versions : HTTP ${rv.status}`);
  const versions = await rv.json() as { version_grille: string; empreinte: string }[];
  const v = versions[0];
  if (!v) return null;
  const rl = await f(
    `${s.url}/rest/v1/billing_catalogue?version_grille=eq.${encodeURIComponent(v.version_grille)}&select=genre,code,libelle,prix_ht_eur,prix_jetons,jetons_credites,statut_offre,details`,
    { headers: entetes, signal },
  );
  if (!rl.ok) throw new Error(`billing_catalogue : HTTP ${rl.status}`);
  return { version: v.version_grille, empreinte: v.empreinte, lignes: await rl.json() as LigneServeur[] };
}

let derniereLecture = 0;
let enCours: Promise<ResultatApplication | null> | null = null;
let dernierResultat: ResultatApplication | null = null;

function sourceDepuisEnvironnement(): SourceGrille | null {
  const env = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
  if (!env) return null;
  const premiere = (brut: string | undefined): string | null => {
    if (!brut) return null;
    try {
      const v: unknown = JSON.parse(brut);
      if (v && typeof v === 'object') return Object.values(v).find((x): x is string => typeof x === 'string' && !!x) ?? null;
    } catch { /* variable ordinaire */ }
    return null;
  };
  const url = env.get('SUPABASE_URL') ?? '';
  const cle = premiere(env.get('SUPABASE_PUBLISHABLE_KEYS')) ?? env.get('SUPABASE_ANON_KEY') ?? env.get('SUPABASE_PUBLISHABLE_KEY')
    ?? premiere(env.get('SUPABASE_SECRET_KEYS')) ?? env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return url && cle ? { url, cle } : null;
}

/**
 * Charge et applique la grille active si le cache a expiré. Ne lève jamais. Renvoie le dernier résultat (null : rien
 * à faire, hors Supabase — tests Node — ou aucune version active).
 */
export async function assurerGrilleServeur(options: { source?: SourceGrille; maintenant?: number; forcer?: boolean } = {}): Promise<ResultatApplication | null> {
  const maintenant = options.maintenant ?? Date.now();
  if (!options.forcer && maintenant - derniereLecture < DUREE_CACHE_MS) return dernierResultat;
  if (enCours) return enCours;
  const source = options.source ?? sourceDepuisEnvironnement();
  if (!source) return null;
  enCours = (async () => {
    try {
      const g = await lireGrilleActive(source);
      derniereLecture = maintenant;
      if (!g) return (dernierResultat = null);
      const r = appliquerGrilleServeur(g.version, g.empreinte, g.lignes);
      if (!r.ok) console.warn(`[grille] prix du code conservés : ${r.detail}`);
      return (dernierResultat = r);
    } catch (e) {
      // Panne : on réessaiera dans 10 s, pas à chaque requête.
      derniereLecture = maintenant - DUREE_CACHE_MS + 10_000;
      console.warn(`[grille] lecture impossible, prix en mémoire conservés : ${e instanceof Error ? e.message : String(e)}`);
      return dernierResultat;
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}

/** Tests : oublie le cache. */
export function oublierCacheGrille(): void {
  derniereLecture = 0;
  dernierResultat = null;
  enCours = null;
}
