// supabase/functions/stripe-webhook/logique.ts
// =============================================================================
// STRIPE-SERVICE-1 (11/12/2026) — traitement des événements Stripe, sans Deno, sans SDK, sans réseau (testé sous Node).
// index.ts vérifie la signature puis appelle traiterEvenement() avec un PORT d'accès aux données (Supabase en
// production, mémoire dans les tests).
//
// Règles :
//   · JETONS INCLUS d'une formule plateforme : crédités UNE fois par période de facturation, sur « invoice.paid »
//     (billing_reason subscription_create ou subscription_cycle), référence `stripe_invoice:<id>`. Les événements
//     customer.subscription.* ne créditent JAMAIS (ils ne font que tenir le statut à jour).
//   · PACK DE JETONS : crédité une fois par facture payée, même référence `stripe_invoice:<id>`.
//   · REMBOURSEMENT TOTAL (charge.refunded) : retire une fois ce qui a été crédité pour la facture,
//     référence `stripe_remboursement:<id facture>`. Remboursement partiel : aucun retrait automatique (alerte).
//   · La déduplication est faite par le port (mouvementUnique) : une référence déjà appliquée n'est jamais rejouée.
//   · FAMILLES : seul un abonnement « plateforme » (basique / avance / pro, et codes historiques) écrit plan_code et
//     le statut d'abonnement de billing_profiles. Un abonnement studio_* ou api_* est rangé à part
//     (billing_abonnements_famille) et ne touche pas à la formule plateforme.
// =============================================================================

import { ABONNEMENTS, PACKS_JETONS } from '../_shared/billing/catalogue.ts';
import { identifierPrix } from '../_shared/billing/syncStripe.ts';

// ── Formes minimales des objets Stripe (sous-ensemble utile, API 2024-06-20) ─────────────────────────────────────────

export interface PrixEvt {
  id?: string;
  lookup_key?: string | null;
  metadata?: Record<string, string> | null;
  recurring?: { interval?: string | null } | null;
}
type Ref = string | { id: string } | null | undefined;

export interface AbonnementEvt {
  id: string;
  customer: Ref;
  status: string;
  items: { data: { price?: PrixEvt | null }[] };
  current_period_start: number;
  current_period_end: number;
  canceled_at?: number | null;
  trial_end?: number | null;
  metadata?: Record<string, string> | null;
}

export interface FactureEvt {
  id: string;
  customer: Ref;
  billing_reason?: string | null;
  subscription?: Ref;
  payment_intent?: Ref;
  lines: { data: { price?: PrixEvt | null }[] };
  subtotal: number;
  tax?: number | null;
  total: number;
  currency: string;
  invoice_pdf?: string | null;
  hosted_invoice_url?: string | null;
  period_start?: number | null;
  period_end?: number | null;
  metadata?: Record<string, string> | null;
  subscription_details?: { metadata?: Record<string, string> | null } | null;
}

export interface ChargeEvt {
  id: string;
  amount: number;
  amount_refunded: number;
  payment_intent?: Ref;
  invoice?: Ref;
}

export interface EvenementStripe {
  id: string;
  type: string;
  data: { object: unknown };
}

// ── Port d'accès aux données ─────────────────────────────────────────────────────────────────────────────────────────

export type Famille = 'plateforme' | 'studio' | 'api';

export interface MouvementJetons {
  userId: string;
  direction: 'credit' | 'debit';
  montant: number;
  raison: 'subscription_grant' | 'pack_purchase' | 'stripe_refund';
  /** Référence de déduplication stable : stripe_invoice:<id> ou stripe_remboursement:<id facture>. */
  sourceRef: string;
  metadata: Record<string, unknown>;
}

export interface LigneAbonnementFamille {
  stripe_subscription_id: string;
  user_id: string;
  famille: 'studio' | 'api';
  plan_code: string;
  periodicite: string | null;
  statut: string;
  stripe_customer_id: string;
  stripe_price_id: string | null;
  periode_debut: string | null;
  periode_fin: string | null;
  annule_le: string | null;
}

export interface PortWebhook {
  utilisateurDuClient(customerId: string): Promise<string | null>;
  lireProfil(userId: string): Promise<{ stripe_subscription_id: string | null } | null>;
  majProfil(userId: string, champs: Record<string, unknown>): Promise<void>;
  enregistrerAbonnementFamille(l: LigneAbonnementFamille): Promise<void>;
  enregistrerFacture(ligne: Record<string, unknown>): Promise<void>;
  majFacturesDuPaiement(paymentIntentId: string, champs: Record<string, unknown>): Promise<void>;
  /** Facture Stripe liée à un paiement (billing_invoices), null si inconnue. */
  factureDuPaiement(paymentIntentId: string): Promise<string | null>;
  /** Applique le mouvement SAUF si sa référence l'a déjà été (atomique côté base quand la migration est appliquée). */
  mouvementUnique(m: MouvementJetons): Promise<'applique' | 'deja_applique'>;
  /** Mouvement déjà appliqué sous cette référence (pour retirer ce qui a été crédité), null sinon. */
  mouvementApplique(sourceRef: string): Promise<{ userId: string; montant: number } | null>;
}

export interface CompteRendu {
  actions: string[];
  mouvements: { sourceRef: string; direction: 'credit' | 'debit'; montant: number; resultat: 'applique' | 'deja_applique' }[];
  alertes: string[];
}

// ── Catalogue : familles, jetons inclus ──────────────────────────────────────────────────────────────────────────────

// Codes historiques (identifiants de prix en dur « _REPLACE », repli seulement).
const PLAN_PRICE_MAP: Record<string, string> = {
  price_starter_monthly_REPLACE: 'starter', price_starter_annual_REPLACE: 'starter',
  price_pro_monthly_REPLACE: 'pro', price_pro_annual_REPLACE: 'pro',
  price_promo_starter_monthly_REPLACE: 'promoteur_starter', price_promo_starter_annual_REPLACE: 'promoteur_starter',
  price_promo_pro_monthly_REPLACE: 'promoteur_pro', price_promo_pro_annual_REPLACE: 'promoteur_pro',
  price_financeur_pro_monthly_REPLACE: 'financeur_pro', price_financeur_pro_annual_REPLACE: 'financeur_pro',
};
const TOKEN_PACK_MAP: Record<string, { code: string; tokens: number }> = {
  price_tokens_100_REPLACE: { code: 'tokens_100', tokens: 100 },
  price_tokens_500_REPLACE: { code: 'tokens_500', tokens: 500 },
  price_tokens_2000_REPLACE: { code: 'tokens_2000', tokens: 2000 },
};
// Jetons inclus des codes historiques (les formules vendues lisent la grille active : ABONNEMENTS).
const PLAN_INCLUDED_TOKENS: Record<string, number> = {
  basique: 0, avance: 200, pro: 800, proplus: 2500,
  starter: 200, promoteur_starter: 200,
  promoteur_pro: 2500, financeur_pro: 2500, enterprise: 2500,
};

export function planDepuisPrix(prix: PrixEvt | null | undefined): string | null {
  const p = identifierPrix(prix);
  if (p?.genre === 'abonnement') return p.code;
  return PLAN_PRICE_MAP[prix?.id ?? ''] ?? null;
}

export function packDepuisPrix(prix: PrixEvt | null | undefined): { code: string; tokens: number } | null {
  const p = identifierPrix(prix);
  if (p?.genre === 'pack_jetons') {
    const tokens = p.jetons ?? PACKS_JETONS.find((x) => x.code === p.code)?.jetons ?? 0;
    return tokens > 0 ? { code: p.code, tokens } : null;
  }
  return TOKEN_PACK_MAP[prix?.id ?? ''] ?? null;
}

export function periodiciteDuPrix(prix: PrixEvt | null | undefined): 'mensuel' | 'annuel' {
  const p = identifierPrix(prix);
  if (p?.periodicite === 'annuel') return 'annuel';
  return prix?.recurring?.interval === 'year' ? 'annuel' : 'mensuel';
}

/** Famille d'un code d'abonnement. Tout code inconnu (historique) est « plateforme », comme avant. */
export function familleDuPlan(code: string): Famille {
  const f = ABONNEMENTS.find((a) => a.code === code)?.famille;
  if (f === 'studio' || f === 'api') return f;
  if (code.startsWith('studio_')) return 'studio';
  if (code.startsWith('api_')) return 'api';
  return 'plateforme';
}

/** Jetons inclus pour UNE période facturée : mensuel = jetons du mois ; annuel = 12 mois versés à la facture annuelle. */
export function jetonsInclusPeriode(code: string, periodicite: 'mensuel' | 'annuel'): number {
  if (familleDuPlan(code) !== 'plateforme') return 0;
  const vendue = ABONNEMENTS.find((a) => a.famille === 'plateforme' && a.code === code);
  const mois = vendue ? (vendue.jetonsMensuels ?? 0) : (PLAN_INCLUDED_TOKENS[code] ?? 0);
  return periodicite === 'annuel' ? mois * 12 : mois;
}

// ── Utilitaires ──────────────────────────────────────────────────────────────────────────────────────────────────────

const idDe = (r: Ref): string | null => (typeof r === 'string' ? r : r?.id ?? null);
const iso = (s: number | null | undefined): string | null => (s ? new Date(s * 1000).toISOString() : null);
const RAISONS_PERIODE = new Set(['subscription_create', 'subscription_cycle']);
export const refFacture = (id: string) => `stripe_invoice:${id}`;
export const refRemboursement = (idFacture: string) => `stripe_remboursement:${idFacture}`;

async function utilisateur(port: PortWebhook, customer: Ref, ...metadonnees: (Record<string, string> | null | undefined)[]): Promise<string | null> {
  const c = idDe(customer);
  const parClient = c ? await port.utilisateurDuClient(c) : null;
  if (parClient) return parClient;
  // Repli : le checkout pose supabase_user_id sur l'abonnement, la facture et la session.
  for (const m of metadonnees) if (m?.supabase_user_id) return m.supabase_user_id;
  return null;
}

async function appliquer(port: PortWebhook, cr: CompteRendu, m: MouvementJetons): Promise<void> {
  const resultat = await port.mouvementUnique(m);
  cr.mouvements.push({ sourceRef: m.sourceRef, direction: m.direction, montant: m.montant, resultat });
}

// ── Gestionnaires ────────────────────────────────────────────────────────────────────────────────────────────────────

async function abonnementMisAJour(sub: AbonnementEvt, port: PortWebhook, cr: CompteRendu, supprime: boolean): Promise<void> {
  const customerId = idDe(sub.customer) ?? '';
  const userId = await utilisateur(port, sub.customer, sub.metadata);
  if (!userId) {
    if (supprime) { cr.alertes.push(`abonnement ${sub.id} supprimé : compte introuvable`); return; }
    throw new Error(`user introuvable pour customer ${customerId}`);
  }
  const prix = sub.items.data[0]?.price ?? null;
  const planCode = planDepuisPrix(prix);
  if (!planCode) { cr.alertes.push(`abonnement ${sub.id} : prix non reconnu (${prix?.id ?? '?'}), rien n'est modifié`); return; }
  const famille = familleDuPlan(planCode);
  const statut = supprime ? 'canceled' : sub.status;

  if (famille !== 'plateforme') {
    await port.enregistrerAbonnementFamille({
      stripe_subscription_id: sub.id, user_id: userId, famille, plan_code: planCode, periodicite: periodiciteDuPrix(prix),
      statut, stripe_customer_id: customerId, stripe_price_id: prix?.id ?? null,
      periode_debut: iso(sub.current_period_start), periode_fin: iso(sub.current_period_end),
      annule_le: supprime ? new Date().toISOString() : iso(sub.canceled_at),
    });
    cr.actions.push(`abonnement ${famille} ${planCode} → ${statut} (formule plateforme inchangée)`);
    return;
  }

  // Plateforme : un ANCIEN abonnement (remplacé par un autre) ne doit pas écraser le profil.
  const profil = await port.lireProfil(userId);
  const autre = profil?.stripe_subscription_id && profil.stripe_subscription_id !== sub.id;
  if (autre && (supprime || ['canceled', 'incomplete_expired', 'unpaid'].includes(sub.status))) {
    cr.actions.push(`abonnement ${sub.id} ignoré : le profil suit ${profil!.stripe_subscription_id}`);
    return;
  }
  if (supprime) {
    await port.majProfil(userId, {
      subscription_status: 'canceled', subscription_canceled_at: new Date().toISOString(), plan_code: 'free',
      updated_at: new Date().toISOString(),
    });
    cr.actions.push(`formule plateforme ${planCode} résiliée → free`);
    return;
  }
  await port.majProfil(userId, {
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    stripe_price_id: prix?.id ?? null,
    plan_code: planCode,
    subscription_status: sub.status,
    subscription_current_period_start: iso(sub.current_period_start),
    subscription_current_period_end: iso(sub.current_period_end),
    subscription_canceled_at: iso(sub.canceled_at),
    trial_end: iso(sub.trial_end),
    updated_at: new Date().toISOString(),
  });
  // Plus AUCUN crédit ici : les jetons inclus sont versés par invoice.paid (une fois par période).
  cr.actions.push(`formule plateforme ${planCode} → ${sub.status}`);
}

function lignePrix(inv: FactureEvt): PrixEvt | null {
  const lignes = inv.lines?.data ?? [];
  return lignes.find((l) => packDepuisPrix(l.price) || planDepuisPrix(l.price))?.price ?? lignes[0]?.price ?? null;
}

async function facturePayee(inv: FactureEvt, port: PortWebhook, cr: CompteRendu): Promise<void> {
  const customerId = idDe(inv.customer) ?? '';
  const userId = await utilisateur(port, inv.customer, inv.metadata, inv.subscription_details?.metadata);
  if (!userId) throw new Error(`user introuvable pour customer ${customerId}`);

  const prix = lignePrix(inv);
  const pack = packDepuisPrix(prix);
  const planCode = pack ? null : planDepuisPrix(prix);
  const paymentIntent = idDe(inv.payment_intent);

  await port.enregistrerFacture({
    user_id: userId,
    stripe_invoice_id: inv.id,
    stripe_payment_intent_id: paymentIntent,
    stripe_customer_id: customerId,
    invoice_type: pack ? 'token_pack' : 'subscription',
    plan_code: planCode,
    token_pack_code: pack?.code ?? null,
    amount_cents: inv.subtotal,
    tax_cents: inv.tax ?? 0,
    total_cents: inv.total,
    currency: inv.currency,
    status: 'succeeded',
    invoice_pdf_url: inv.invoice_pdf ?? null,
    invoice_hosted_url: inv.hosted_invoice_url ?? null,
    period_start: iso(inv.period_start),
    period_end: iso(inv.period_end),
    paid_at: new Date().toISOString(),
  });

  if (pack) {
    await appliquer(port, cr, {
      userId, direction: 'credit', montant: pack.tokens, raison: 'pack_purchase', sourceRef: refFacture(inv.id),
      metadata: { pack_code: pack.code, invoice_id: inv.id, payment_intent: paymentIntent },
    });
    return;
  }
  if (!planCode) { cr.alertes.push(`facture ${inv.id} : produit non reconnu, aucun jeton crédité`); return; }
  if (!RAISONS_PERIODE.has(inv.billing_reason ?? '')) {
    // subscription_update (changement de formule en cours de période, prorata), manual… : pas de nouvelle période.
    cr.actions.push(`facture ${inv.id} (${inv.billing_reason ?? '?'}) : pas de jetons inclus (pas une nouvelle période)`);
    return;
  }
  const periodicite = periodiciteDuPrix(prix);
  const jetons = jetonsInclusPeriode(planCode, periodicite);
  if (jetons <= 0) { cr.actions.push(`facture ${inv.id} : ${planCode} n'inclut pas de jetons`); return; }
  await appliquer(port, cr, {
    userId, direction: 'credit', montant: jetons, raison: 'subscription_grant', sourceRef: refFacture(inv.id),
    metadata: {
      plan_code: planCode, periodicite, invoice_id: inv.id, subscription_id: idDe(inv.subscription),
      billing_reason: inv.billing_reason, period_start: iso(inv.period_start), period_end: iso(inv.period_end),
    },
  });
}

async function factureImpayee(inv: FactureEvt, port: PortWebhook, cr: CompteRendu): Promise<void> {
  const userId = await utilisateur(port, inv.customer, inv.metadata, inv.subscription_details?.metadata);
  await port.enregistrerFacture({
    ...(userId ? { user_id: userId } : {}),
    stripe_invoice_id: inv.id, status: 'failed', failed_at: new Date().toISOString(),
  });
  if (!userId) return;
  const planCode = planDepuisPrix(lignePrix(inv));
  if (!planCode || familleDuPlan(planCode) !== 'plateforme') {
    // Studio / API / pack : le statut de l'abonnement concerné arrive par customer.subscription.updated.
    cr.actions.push(`facture ${inv.id} impayée (hors formule plateforme) : profil inchangé`);
    return;
  }
  const profil = await port.lireProfil(userId);
  const sub = idDe(inv.subscription);
  if (profil?.stripe_subscription_id && sub && profil.stripe_subscription_id !== sub) {
    cr.actions.push(`facture ${inv.id} impayée sur un ancien abonnement : profil inchangé`);
    return;
  }
  await port.majProfil(userId, { subscription_status: 'past_due', updated_at: new Date().toISOString() });
  cr.actions.push(`formule plateforme ${planCode} → past_due`);
}

async function paiementRembourse(ch: ChargeEvt, port: PortWebhook, cr: CompteRendu): Promise<void> {
  if (!ch.amount_refunded) return;
  const pi = idDe(ch.payment_intent);
  const total = ch.amount_refunded >= ch.amount;
  if (pi) {
    await port.majFacturesDuPaiement(pi, {
      status: total ? 'refunded' : 'partially_refunded',
      refund_amount_cents: ch.amount_refunded,
      refunded_at: new Date().toISOString(),
    });
  }
  const facture = idDe(ch.invoice) ?? (pi ? await port.factureDuPaiement(pi) : null);
  if (!facture) { cr.alertes.push(`remboursement ${ch.id} : facture introuvable, jetons non retirés`); return; }
  if (!total) {
    cr.alertes.push(`remboursement PARTIEL ${ch.id} (facture ${facture}) : jetons non retirés, à régulariser à la main si besoin`);
    return;
  }
  const credit = await port.mouvementApplique(refFacture(facture));
  if (!credit || credit.montant <= 0) { cr.actions.push(`remboursement ${ch.id} : aucun jeton crédité pour ${facture}`); return; }
  try {
    await appliquer(port, cr, {
      userId: credit.userId, direction: 'debit', montant: credit.montant, raison: 'stripe_refund',
      sourceRef: refRemboursement(facture), metadata: { invoice_id: facture, charge_id: ch.id },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!/solde insuffisant/i.test(message)) throw e;
    // Jetons déjà consommés : on ne bloque pas le webhook (Stripe le rejouerait sans fin) ; régularisation manuelle.
    cr.alertes.push(`remboursement ${ch.id} : solde insuffisant pour retirer ${credit.montant} jetons (facture ${facture}), à régulariser`);
  }
}

// ── Point d'entrée ───────────────────────────────────────────────────────────────────────────────────────────────────

export async function traiterEvenement(evt: EvenementStripe, port: PortWebhook): Promise<CompteRendu> {
  const cr: CompteRendu = { actions: [], mouvements: [], alertes: [] };
  const o = evt.data.object;
  switch (evt.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      await abonnementMisAJour(o as AbonnementEvt, port, cr, false);
      break;
    case 'customer.subscription.deleted':
      await abonnementMisAJour(o as AbonnementEvt, port, cr, true);
      break;
    case 'invoice.paid':
      await facturePayee(o as FactureEvt, port, cr);
      break;
    case 'invoice.payment_failed':
      await factureImpayee(o as FactureEvt, port, cr);
      break;
    case 'charge.refunded':
      await paiementRembourse(o as ChargeEvt, port, cr);
      break;
    default:
      cr.actions.push(`événement non géré : ${evt.type}`);
  }
  return cr;
}
