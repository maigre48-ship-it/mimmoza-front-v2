// supabase/functions/admin-tarifs-v1/logique.ts
// =============================================================================
// TARIFS-ADMIN (11/12/2026) — logique de la fonction admin-tarifs-v1, sans Deno ni Supabase (testée sous Node).
// Le « port » donne accès à la base (clé de service) ; index.ts vérifie d'abord que l'appelant est administrateur.
// =============================================================================

import {
  calculerNouvelleGrille, validerChangements, versionCompatible, versionSuivante,
  type DifferencePrix, type LigneServeur,
} from '../_shared/billing/grilleDynamique.ts';
import type { LigneCatalogue } from '../_shared/billing/catalogue.ts';
import {
  produitsChanges, produitsVendables, synchroniserStripe,
  type ClientStripe, type Declencheur, type LigneGrille, type ProduitVendable, type RapportSynchro,
} from '../_shared/billing/syncStripe.ts';

export class ErreurTarifs extends Error {
  constructor(readonly code: string, message: string, readonly statut = 400) { super(message); }
}

export interface PortTarifs {
  versionActive(): Promise<{ version: string; empreinte: string } | null>;
  versions(): Promise<{ version: string; empreinte: string }[]>;
  lignes(version: string): Promise<LigneServeur[]>;
  publier(p: { version: string; empreinte: string; lignes: LigneCatalogue[]; versionAttendue: string; auteur: string; changements: DifferencePrix[] }): Promise<void>;
  reactiver(p: { version: string; versionAttendue: string; auteur: string }): Promise<void>;
  /** STRIPE-TARIFS-1 : journal des synchronisations Stripe (table billing_stripe_synchro). Facultatif, jamais bloquant. */
  journaliserSynchro?(r: RapportSynchro & { auteur: string }): Promise<void>;
  derniereSynchro?(): Promise<RapportSynchro | null>;
}

export type Reponse =
  | { ok: true; action: 'publier'; version: string; version_precedente: string; differences: DifferencePrix[]; alertes: string[]; stripe: RapportSynchro }
  | { ok: true; action: 'reactiver'; version: string; version_precedente: string; stripe: RapportSynchro }
  | { ok: true; action: 'resynchroniser_stripe'; version: string; stripe: RapportSynchro }
  | { ok: true; action: 'etat_stripe'; version: string; configure: boolean; stripe: RapportSynchro | null };

/**
 * STRIPE-TARIFS-1 : synchronise Stripe APRÈS une écriture réussie. Ne lève jamais : un échec Stripe (ou une clé absente)
 * laisse la grille publiée et renvoie un état « a_resynchroniser » / « non_configure », journalisé si possible.
 * Les produits à vérifier : ceux dont le prix change, ou TOUS si la dernière synchronisation n'était pas « ok »
 * (rattrapage d'un échec précédent, première mise en service de Stripe).
 */
async function synchroniser(p: {
  port: PortTarifs; stripe: ClientStripe | null; version: string; declencheur: Declencheur; auteur: string;
  toutes: readonly LigneGrille[]; changes: readonly ProduitVendable[] | null; maintenant: Date;
}): Promise<RapportSynchro> {
  let produits: readonly ProduitVendable[] = p.changes ?? produitsVendables(p.toutes);
  if (p.changes && p.stripe) {
    let derniere: RapportSynchro | null = null;
    try { derniere = (await p.port.derniereSynchro?.()) ?? null; } catch { derniere = null; }
    if (derniere?.etat !== 'ok') produits = produitsVendables(p.toutes);
  }
  const r = await synchroniserStripe({ produits, client: p.stripe, versionGrille: p.version, declencheur: p.declencheur, maintenant: p.maintenant });
  try {
    await p.port.journaliserSynchro?.({ ...r, auteur: p.auteur });
  } catch (e) {
    console.warn(`[admin-tarifs-v1] synchronisation Stripe non journalisée (migration 20261211190000 appliquée ?) : ${(e as Error).message}`);
  }
  return r;
}

const texte = (v: unknown, max = 32): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Traite une requête déjà authentifiée (auteur = administrateur vérifié).
 * `stripe` : client Stripe (null : STRIPE_SECRET_KEY absente → synchronisation « non configurée », jamais bloquante).
 */
export async function traiter(corps: unknown, auteur: string, port: PortTarifs, maintenant = new Date(), stripe: ClientStripe | null = null): Promise<Reponse> {
  const c = (corps ?? {}) as Record<string, unknown>;
  const action = texte(c['action']);
  const attendue = texte(c['version_attendue']);
  const active = await port.versionActive();
  if (!active) throw new ErreurTarifs('AUCUNE_GRILLE', 'Aucune grille active en base.', 409);

  // STRIPE-TARIFS-1 : ces deux actions ne changent pas la grille (pas de version attendue).
  if (action === 'etat_stripe') {
    let derniere: RapportSynchro | null = null;
    try { derniere = (await port.derniereSynchro?.()) ?? null; } catch { derniere = null; }
    return { ok: true, action: 'etat_stripe', version: active.version, configure: stripe != null, stripe: derniere };
  }
  if (action === 'resynchroniser_stripe') {
    const r = await synchroniser({
      port, stripe, version: active.version, declencheur: 'manuel', auteur,
      toutes: await port.lignes(active.version), changes: null, maintenant,
    });
    return { ok: true, action: 'resynchroniser_stripe', version: active.version, stripe: r };
  }

  if (!attendue || attendue !== active.version) {
    throw new ErreurTarifs('GRILLE_CHANGEE', `La grille active est désormais ${active.version} : rechargez la page avant de modifier les prix.`, 409);
  }

  if (action === 'publier') {
    let changements;
    try { changements = validerChangements(c['changements']); } catch (e) { throw new ErreurTarifs('SAISIE', (e as Error).message); }
    const lignesActives = await port.lignes(active.version);
    const existantes = (await port.versions()).map((v) => v.version);
    let nouvelle;
    try {
      nouvelle = calculerNouvelleGrille({ ...active, lignes: lignesActives }, changements, versionSuivante(existantes, maintenant));
    } catch (e) {
      throw new ErreurTarifs('GRILLE', (e as Error).message, 409);
    }
    await port.publier({
      version: nouvelle.version, empreinte: nouvelle.empreinte, lignes: nouvelle.lignes,
      versionAttendue: active.version, auteur, changements: nouvelle.differences,
    });
    const r = await synchroniser({
      port, stripe, version: nouvelle.version, declencheur: 'publication', auteur,
      toutes: nouvelle.lignes, changes: produitsChanges(lignesActives, nouvelle.lignes), maintenant,
    });
    return { ok: true, action: 'publier', version: nouvelle.version, version_precedente: active.version, differences: nouvelle.differences, alertes: nouvelle.alertes, stripe: r };
  }

  if (action === 'reactiver') {
    const cible = texte(c['version']);
    const v = (await port.versions()).find((x) => x.version === cible);
    if (!v) throw new ErreurTarifs('VERSION_INCONNUE', `Grille ${cible || '?'} introuvable.`, 404);
    if (v.version === active.version) throw new ErreurTarifs('DEJA_ACTIVE', `La grille ${cible} est déjà active.`);
    const r = versionCompatible(v.version, v.empreinte, await port.lignes(v.version));
    if (!r.ok) {
      throw new ErreurTarifs('INCOMPATIBLE', `La grille ${cible} ne correspond plus au code déployé (modules ou packs différents) : elle ne peut pas être réactivée.`, 409);
    }
    const lignesCible = await port.lignes(v.version);
    await port.reactiver({ version: v.version, versionAttendue: active.version, auteur });
    // Retour arrière = changement de prix aussi : Stripe doit suivre.
    const rs = await synchroniser({
      port, stripe, version: v.version, declencheur: 'reactivation', auteur,
      toutes: lignesCible, changes: produitsChanges(await port.lignes(active.version), lignesCible), maintenant,
    });
    return { ok: true, action: 'reactiver', version: v.version, version_precedente: active.version, stripe: rs };
  }

  throw new ErreurTarifs('ACTION', 'Action inconnue (publier, reactiver, etat_stripe ou resynchroniser_stripe).');
}
