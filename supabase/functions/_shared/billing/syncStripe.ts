// supabase/functions/_shared/billing/syncStripe.ts
// =============================================================================
// STRIPE-TARIFS-1 (11/12/2026) — synchronisation des prix Stripe avec la grille tarifaire publiée.
// -----------------------------------------------------------------------------
// Problème : un Price Stripe est IMMUABLE (son montant ne se modifie pas). Quand l'administrateur change le prix d'un
// abonnement ou d'un pack de jetons (Administration › Tarifs), Stripe facturerait l'ancien prix.
//
// Principe :
//   · chaque produit vendable par Stripe a une clé de recherche (lookup_key) STABLE, par exemple
//     « mimmoza_abonnement_pro_mensuel » ou « mimmoza_pack_tokens_1000 » ;
//   · quand le prix change, on crée un NOUVEAU Price avec `transfer_lookup_key: true` (la clé passe au nouveau prix,
//     sans instant où elle n'existe pas), puis on archive l'ancien (`active: false`) ;
//   · le paiement (stripe-create-checkout) retrouve le prix par sa clé, et refuse proprement si le montant Stripe ne
//     correspond pas à la grille active (jamais d'ancien prix facturé en silence) ;
//   · les abonnés EN COURS gardent le prix de leur abonnement : Stripe ne les migre pas (décision volontaire : pas de
//     hausse imposée sans préavis ; à faire à la main dans Stripe si besoin).
//
// Vendus par Stripe : abonnements payants (mensuel, et annuel quand il existe) et packs de jetons (paiement unique).
// Les actes, modules et packs de mission se paient en jetons : ils ne sont pas dans Stripe.
//
// Module PUR : aucun accès réseau ; l'exécution passe par un client Stripe INJECTÉ (interface minimale ClientStripe ;
// implémentation HTTP réelle : clientStripeHttp.ts ; tests : client simulé en mémoire).
// Idempotent : avant de créer, on lit le prix courant de la clé ; s'il est déjà conforme, rien n'est créé. Relancer
// nettoie aussi les prix « orphelins » (créés mais restés actifs après une panne entre la création et l'archivage).
// =============================================================================

// ── Produits vendables ───────────────────────────────────────────────────────

export type Periodicite = 'mensuel' | 'annuel' | 'unique';
export type IntervalleStripe = 'month' | 'year';

/** Un produit vendable par Stripe, tel que la grille le décrit. */
export interface ProduitVendable {
  /** Clé de recherche Stripe stable (lookup_key). */
  lookupKey: string;
  /** Identifiant du Product Stripe (choisi par nous, stable). */
  produitId: string;
  /** Nom affiché dans Stripe (Checkout, factures). */
  nom: string;
  genre: 'abonnement' | 'pack_jetons';
  code: string;
  periodicite: Periodicite;
  /** Montant HT en centimes d'euro facturé par période (annuel : 12 × prix mensuel en engagement annuel). */
  montantCentimes: number;
  devise: 'eur';
  /** null : paiement unique (pack de jetons). */
  intervalle: IntervalleStripe | null;
  /** Packs : jetons crédités à l'achat (recopiés dans les métadonnées du prix, lus par le webhook). */
  jetons: number | null;
}

/** Ligne de grille minimale (LigneServeur de grilleDynamique.ts ou LigneCatalogue de catalogue.ts). */
export interface LigneGrille {
  genre: string;
  code: string;
  libelle?: string;
  prix_ht_eur: number | string;
  jetons_credites?: number | null;
  details?: Record<string, unknown> | null;
}

export const PREFIXE_CLE = 'mimmoza';

export function cleRecherche(genre: 'abonnement' | 'pack_jetons', code: string, periodicite: Periodicite): string {
  return genre === 'abonnement' ? `${PREFIXE_CLE}_abonnement_${code}_${periodicite}` : `${PREFIXE_CLE}_pack_${code}`;
}

const centimes = (eur: number): number => Math.round(eur * 100);
const NOM_FAMILLE: Record<string, string> = { plateforme: 'Mimmoza', studio: 'Mimmoza Studio 3D', api: 'Mimmoza API' };

/**
 * Produits vendables d'une grille (abonnements payants + packs de jetons). Un abonnement à 0 € (Découverte) n'est pas
 * vendu ; l'annuel n'existe que si un prix « mensuel en engagement annuel » est renseigné.
 */
export function produitsVendables(lignes: readonly LigneGrille[]): ProduitVendable[] {
  const produits: ProduitVendable[] = [];
  for (const l of lignes) {
    const prix = Number(l.prix_ht_eur);
    const details = (l.details ?? {}) as Record<string, unknown>;
    if (l.genre === 'abonnement') {
      if (!(prix > 0)) continue;
      const famille = String(details.famille ?? 'plateforme');
      const nom = `${NOM_FAMILLE[famille] ?? 'Mimmoza'} — ${l.libelle ?? l.code}`;
      const produitId = `${PREFIXE_CLE}_abonnement_${l.code}`;
      produits.push({
        lookupKey: cleRecherche('abonnement', l.code, 'mensuel'), produitId, nom, genre: 'abonnement', code: l.code,
        periodicite: 'mensuel', montantCentimes: centimes(prix), devise: 'eur', intervalle: 'month', jetons: null,
      });
      const annuel = details.prix_annuel_mensuel_ht;
      if (annuel != null && Number(annuel) > 0) {
        produits.push({
          lookupKey: cleRecherche('abonnement', l.code, 'annuel'), produitId, nom, genre: 'abonnement', code: l.code,
          periodicite: 'annuel', montantCentimes: centimes(Number(annuel) * 12), devise: 'eur', intervalle: 'year', jetons: null,
        });
      }
    } else if (l.genre === 'pack_jetons') {
      if (!(prix > 0)) continue;
      produits.push({
        lookupKey: cleRecherche('pack_jetons', l.code, 'unique'), produitId: `${PREFIXE_CLE}_pack_${l.code}`,
        nom: `Mimmoza — ${l.libelle ?? l.code}`, genre: 'pack_jetons', code: l.code, periodicite: 'unique',
        montantCentimes: centimes(prix), devise: 'eur', intervalle: null, jetons: l.jetons_credites ?? null,
      });
    }
  }
  return produits;
}

/** Ce qui doit être identique entre la grille et le prix Stripe (sinon : nouveau prix). */
const signature = (p: { montantCentimes: number; devise: string; intervalle: IntervalleStripe | null; jetons: number | null }): string =>
  `${p.montantCentimes}|${p.devise}|${p.intervalle ?? 'unique'}|${p.jetons ?? ''}`;

/**
 * Produits dont le prix facturé change entre deux grilles (nouveaux produits compris). Rien de changé → [].
 * Un changement de libellé seul ne crée pas de prix (le montant facturé est le même).
 */
export function produitsChanges(anciennes: readonly LigneGrille[], nouvelles: readonly LigneGrille[]): ProduitVendable[] {
  const avant = new Map(produitsVendables(anciennes).map((p) => [p.lookupKey, signature(p)]));
  return produitsVendables(nouvelles).filter((p) => avant.get(p.lookupKey) !== signature(p));
}

// ── Client Stripe minimal (injecté) ──────────────────────────────────────────

/** Un Price Stripe, réduit à ce dont on a besoin. */
export interface PrixStripe {
  id: string;
  produitId: string;
  lookupKey: string | null;
  montantCentimes: number | null;
  devise: string;
  intervalle: IntervalleStripe | null;
  actif: boolean;
  metadata: Record<string, string>;
}

export interface CreationPrix {
  produit: ProduitVendable;
  versionGrille: string;
}

export interface ClientStripe {
  /** Prix ACTIF portant cette clé de recherche (null : aucun). */
  prixParCle(lookupKey: string): Promise<PrixStripe | null>;
  /** Prix actifs d'un produit (pour retrouver les orphelins). */
  prixActifsDuProduit(produitId: string): Promise<PrixStripe[]>;
  /** Crée le produit s'il n'existe pas (et le réactive / renomme au besoin). */
  assurerProduit(p: { id: string; nom: string; metadata: Record<string, string> }): Promise<void>;
  /** Crée un prix avec la clé de recherche, transfer_lookup_key = true. */
  creerPrix(p: CreationPrix): Promise<PrixStripe>;
  /** Archive un prix (active = false). */
  archiverPrix(id: string): Promise<void>;
}

/** Métadonnées posées sur chaque prix créé : le webhook identifie l'achat par elles, sans table de correspondance. */
export function metadonneesPrix(p: ProduitVendable, versionGrille: string): Record<string, string> {
  const m: Record<string, string> = {
    mimmoza_lookup_key: p.lookupKey,
    mimmoza_genre: p.genre,
    mimmoza_code: p.code,
    mimmoza_periodicite: p.periodicite,
    mimmoza_version_grille: versionGrille,
  };
  if (p.jetons != null) m.mimmoza_jetons = String(p.jetons);
  return m;
}

/** Le prix Stripe facture-t-il exactement ce que dit la grille ? */
export function prixConforme(prix: PrixStripe | null, p: ProduitVendable): boolean {
  if (!prix || !prix.actif || prix.lookupKey !== p.lookupKey) return false;
  const jetons = prix.metadata.mimmoza_jetons != null ? Number(prix.metadata.mimmoza_jetons) : null;
  return signature({ montantCentimes: prix.montantCentimes ?? -1, devise: prix.devise, intervalle: prix.intervalle, jetons: p.jetons == null ? null : jetons })
    === signature(p);
}

// ── Plan d'actions (pur) ─────────────────────────────────────────────────────

export type Action =
  | { type: 'creer'; produit: ProduitVendable; remplace: string | null }
  | { type: 'archiver'; prixId: string; lookupKey: string; raison: 'remplace' | 'orphelin' };

/** État Stripe d'une clé : son prix courant et les autres prix actifs du produit marqués pour cette clé. */
export interface EtatCle {
  courant: PrixStripe | null;
  autresActifs: PrixStripe[];
}

/**
 * Plan d'actions pour une liste de produits, d'après l'état Stripe lu. Prix courant conforme → rien (idempotence) ;
 * sinon créer le nouveau prix (la clé lui est transférée) PUIS archiver l'ancien. Les orphelins (même clé dans les
 * métadonnées, actifs, mais qui ne portent plus la clé) sont archivés.
 */
export function planActions(produits: readonly ProduitVendable[], etat: ReadonlyMap<string, EtatCle>): Action[] {
  const actions: Action[] = [];
  for (const p of produits) {
    const e = etat.get(p.lookupKey) ?? { courant: null, autresActifs: [] };
    const conforme = prixConforme(e.courant, p);
    if (!conforme) actions.push({ type: 'creer', produit: p, remplace: e.courant?.id ?? null });
    if (!conforme && e.courant) actions.push({ type: 'archiver', prixId: e.courant.id, lookupKey: p.lookupKey, raison: 'remplace' });
    for (const o of e.autresActifs) {
      if (o.id !== e.courant?.id) actions.push({ type: 'archiver', prixId: o.id, lookupKey: p.lookupKey, raison: 'orphelin' });
    }
  }
  return actions;
}

// ── Exécution ────────────────────────────────────────────────────────────────

export type EtatSynchro = 'ok' | 'a_resynchroniser' | 'non_configure';
export type Declencheur = 'publication' | 'reactivation' | 'manuel';

export interface RapportSynchro {
  etat: EtatSynchro;
  version: string;
  declencheur: Declencheur;
  /** Nombre de produits vérifiés dans Stripe. */
  verifies: number;
  crees: { lookupKey: string; prixId: string; montantCentimes: number }[];
  archives: { lookupKey: string; prixId: string; raison: 'remplace' | 'orphelin' }[];
  erreurs: { lookupKey: string; message: string }[];
  message: string;
  le: string;
}

const messageErreur = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300);

function rediger(r: Omit<RapportSynchro, 'message'>): string {
  if (r.etat === 'non_configure') return 'Stripe non configuré (STRIPE_SECRET_KEY absente) : prix Stripe à resynchroniser une fois la clé posée.';
  if (r.erreurs.length) return `Stripe : ${r.erreurs.length} produit(s) non synchronisé(s) — la grille est bien publiée ; cliquez « Resynchroniser Stripe ».`;
  if (!r.crees.length && !r.archives.length) return r.verifies ? `Stripe déjà à jour (${r.verifies} produit(s) vérifié(s)).` : 'Aucun prix Stripe concerné.';
  return `Stripe à jour : ${r.crees.length} prix créé(s), ${r.archives.length} ancien(s) prix archivé(s).`;
}

export function rapportNonConfigure(version: string, declencheur: Declencheur, maintenant = new Date()): RapportSynchro {
  const base = { etat: 'non_configure' as const, version, declencheur, verifies: 0, crees: [], archives: [], erreurs: [], le: maintenant.toISOString() };
  return { ...base, message: rediger(base) };
}

/**
 * Synchronise les produits donnés : lit l'état Stripe, calcule le plan, l'exécute. Ne lève JAMAIS : une erreur Stripe
 * sur un produit est notée (état « a_resynchroniser ») et les autres produits continuent.
 */
export async function synchroniserStripe(p: {
  produits: readonly ProduitVendable[];
  client: ClientStripe | null;
  versionGrille: string;
  declencheur: Declencheur;
  maintenant?: Date;
}): Promise<RapportSynchro> {
  const maintenant = p.maintenant ?? new Date();
  if (!p.client) return rapportNonConfigure(p.versionGrille, p.declencheur, maintenant);
  const client = p.client;
  const crees: RapportSynchro['crees'] = [];
  const archives: RapportSynchro['archives'] = [];
  const erreurs: RapportSynchro['erreurs'] = [];
  const actifsParProduit = new Map<string, Promise<PrixStripe[]>>();

  for (const produit of p.produits) {
    try {
      const courant = await client.prixParCle(produit.lookupKey);
      if (!actifsParProduit.has(produit.produitId)) actifsParProduit.set(produit.produitId, client.prixActifsDuProduit(produit.produitId));
      const actifs = await actifsParProduit.get(produit.produitId)!;
      const autresActifs = actifs.filter((x) => x.metadata.mimmoza_lookup_key === produit.lookupKey && x.id !== courant?.id && x.lookupKey !== produit.lookupKey);
      const actions = planActions([produit], new Map([[produit.lookupKey, { courant, autresActifs }]]));
      for (const a of actions) {
        if (a.type === 'creer') {
          await client.assurerProduit({ id: a.produit.produitId, nom: a.produit.nom, metadata: { mimmoza_genre: a.produit.genre, mimmoza_code: a.produit.code } });
          const nouveau = await client.creerPrix({ produit: a.produit, versionGrille: p.versionGrille });
          crees.push({ lookupKey: a.produit.lookupKey, prixId: nouveau.id, montantCentimes: a.produit.montantCentimes });
        } else {
          await client.archiverPrix(a.prixId);
          archives.push({ lookupKey: a.lookupKey, prixId: a.prixId, raison: a.raison });
        }
      }
    } catch (e) {
      erreurs.push({ lookupKey: produit.lookupKey, message: messageErreur(e) });
    }
  }
  const base = {
    etat: (erreurs.length ? 'a_resynchroniser' : 'ok') as EtatSynchro,
    version: p.versionGrille, declencheur: p.declencheur, verifies: p.produits.length, crees, archives, erreurs, le: maintenant.toISOString(),
  };
  return { ...base, message: rediger(base) };
}

// ── Identification d'un prix (webhook) ───────────────────────────────────────

export interface ProduitIdentifie {
  genre: 'abonnement' | 'pack_jetons';
  code: string;
  periodicite: Periodicite;
  /** Packs : jetons crédités au moment de l'achat (métadonnée du prix). */
  jetons: number | null;
}

/**
 * Retrouve le produit Mimmoza d'un prix Stripe (webhook) : métadonnées posées à la création, sinon la clé de
 * recherche. null : prix étranger à la synchronisation (anciens identifiants en dur, création manuelle…).
 */
export function identifierPrix(prix: { lookup_key?: string | null; metadata?: Record<string, string> | null } | null | undefined): ProduitIdentifie | null {
  if (!prix) return null;
  const m = prix.metadata ?? {};
  if ((m.mimmoza_genre === 'abonnement' || m.mimmoza_genre === 'pack_jetons') && m.mimmoza_code) {
    const jetons = m.mimmoza_jetons != null && Number.isFinite(Number(m.mimmoza_jetons)) ? Number(m.mimmoza_jetons) : null;
    const periodicite = (['mensuel', 'annuel', 'unique'] as const).find((x) => x === m.mimmoza_periodicite)
      ?? (m.mimmoza_genre === 'pack_jetons' ? 'unique' : 'mensuel');
    return { genre: m.mimmoza_genre, code: m.mimmoza_code, periodicite, jetons };
  }
  const k = prix.lookup_key ?? '';
  const abo = new RegExp(`^${PREFIXE_CLE}_abonnement_(.+)_(mensuel|annuel)$`).exec(k);
  if (abo) return { genre: 'abonnement', code: abo[1], periodicite: abo[2] as Periodicite, jetons: null };
  const pack = new RegExp(`^${PREFIXE_CLE}_pack_(.+)$`).exec(k);
  if (pack) return { genre: 'pack_jetons', code: pack[1], periodicite: 'unique', jetons: null };
  return null;
}
