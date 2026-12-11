// STRIPE-SERVICE-1 (11/12/2026) — webhook Stripe : crédits uniques, familles séparées. Port de données simulé, aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/stripe-webhook/logique.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ABONNEMENTS } from '../_shared/billing/catalogue.ts';
import {
  familleDuPlan, jetonsInclusPeriode, traiterEvenement,
  type AbonnementEvt, type ChargeEvt, type EvenementStripe, type FactureEvt, type LigneAbonnementFamille, type MouvementJetons, type PortWebhook,
} from './logique.ts';

const UID = '11111111-1111-4111-8111-111111111111';
const CUS = 'cus_test';
const JETONS_PRO = ABONNEMENTS.find((a) => a.code === 'pro')!.jetonsMensuels!;

/** Base simulée : profils, abonnements studio/api, factures, solde et registre des mouvements (dédoublonnage par référence). */
function baseSimulee(profilInitial: Record<string, unknown> = { plan_code: 'basic', subscription_status: null, stripe_subscription_id: null }) {
  const profil: Record<string, unknown> = { user_id: UID, stripe_customer_id: CUS, ...profilInitial };
  const familles = new Map<string, LigneAbonnementFamille>();
  const factures = new Map<string, Record<string, unknown>>();
  const registre = new Map<string, MouvementJetons>();
  let solde = 0;
  const port: PortWebhook = {
    async utilisateurDuClient(c) { return c === profil.stripe_customer_id ? UID : null; },
    async lireProfil(u) { return u === UID ? { stripe_subscription_id: (profil.stripe_subscription_id as string | null) ?? null } : null; },
    async majProfil(u, champs) { if (u === UID) Object.assign(profil, champs); },
    async enregistrerAbonnementFamille(l) { familles.set(l.stripe_subscription_id, l); },
    async enregistrerFacture(l) { const id = l.stripe_invoice_id as string; factures.set(id, { ...factures.get(id), ...l }); },
    async majFacturesDuPaiement(pi, champs) { for (const f of factures.values()) if (f.stripe_payment_intent_id === pi) Object.assign(f, champs); },
    async factureDuPaiement(pi) { for (const [id, f] of factures) if (f.stripe_payment_intent_id === pi) return id; return null; },
    async mouvementUnique(m) {
      if (registre.has(m.sourceRef)) return 'deja_applique';
      if (m.direction === 'debit' && solde < m.montant) throw new Error(`solde insuffisant: ${solde} < ${m.montant}`);
      registre.set(m.sourceRef, m);
      solde += m.direction === 'credit' ? m.montant : -m.montant;
      return 'applique';
    },
    async mouvementApplique(ref) { const m = registre.get(ref); return m && m.direction === 'credit' ? { userId: m.userId, montant: m.montant } : null; },
  };
  return { port, profil, familles, factures, registre, solde: () => solde, depenser: (n: number) => { solde -= n; } };
}

const prixAbo = (code: string, periodicite: 'mensuel' | 'annuel' = 'mensuel') => ({
  id: `price_${code}_${periodicite}`, lookup_key: `mimmoza_abonnement_${code}_${periodicite}`,
  metadata: { mimmoza_genre: 'abonnement', mimmoza_code: code, mimmoza_periodicite: periodicite },
  recurring: { interval: periodicite === 'annuel' ? 'year' : 'month' },
});
const prixPack = (code: string, jetons: number) => ({
  id: `price_${code}`, lookup_key: `mimmoza_pack_${code}`,
  metadata: { mimmoza_genre: 'pack_jetons', mimmoza_code: code, mimmoza_periodicite: 'unique', mimmoza_jetons: String(jetons) },
});

let n = 0;
const evt = (type: string, object: unknown): EvenementStripe => ({ id: `evt_${++n}`, type, data: { object } });
const abonnement = (id: string, prix: ReturnType<typeof prixAbo>, status = 'active'): AbonnementEvt => ({
  id, customer: CUS, status, items: { data: [{ price: prix }] },
  current_period_start: 1_765_000_000, current_period_end: 1_767_600_000, canceled_at: null, trial_end: null,
});
const facture = (id: string, prix: unknown, billing_reason: string, sub: string | null = 'sub_1', pi = `pi_${id}`): FactureEvt => ({
  id, customer: CUS, billing_reason, subscription: sub, payment_intent: pi,
  lines: { data: [{ price: prix as FactureEvt['lines']['data'][number]['price'] }] },
  subtotal: 14900, tax: 0, total: 14900, currency: 'eur', period_start: 1_765_000_000, period_end: 1_767_600_000,
});

test('abonnement plateforme : création → 1 crédit de jetons inclus (sur invoice.paid), statut tenu par subscription.*', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('customer.subscription.created', abonnement('sub_1', prixAbo('pro'), 'incomplete')), b.port);
  await traiterEvenement(evt('invoice.paid', facture('in_1', prixAbo('pro'), 'subscription_create')), b.port);
  const cr = await traiterEvenement(evt('customer.subscription.updated', abonnement('sub_1', prixAbo('pro'))), b.port);
  assert.equal(b.solde(), JETONS_PRO);
  assert.equal(b.registre.size, 1);
  assert.ok(b.registre.has('stripe_invoice:in_1'));
  assert.deepEqual(cr.mouvements, []);
  assert.deepEqual([b.profil.plan_code, b.profil.subscription_status, b.profil.stripe_subscription_id], ['pro', 'active', 'sub_1']);
});

test('customer.subscription.updated répété (actif) → 0 crédit en plus', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('invoice.paid', facture('in_1', prixAbo('pro'), 'subscription_create')), b.port);
  for (let i = 0; i < 5; i++) await traiterEvenement(evt('customer.subscription.updated', abonnement('sub_1', prixAbo('pro'))), b.port);
  assert.equal(b.solde(), JETONS_PRO);
});

test('renouvellement (nouvelle facture subscription_cycle) → 1 crédit ; même facture rejouée → 0', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('invoice.paid', facture('in_1', prixAbo('pro'), 'subscription_create')), b.port);
  const cycle = facture('in_2', prixAbo('pro'), 'subscription_cycle');
  const r1 = await traiterEvenement(evt('invoice.paid', cycle), b.port);
  assert.equal(b.solde(), 2 * JETONS_PRO);
  assert.deepEqual(r1.mouvements.map((m) => m.resultat), ['applique']);
  // Même facture, nouvel identifiant d'événement (Stripe peut renvoyer) : 0.
  const r2 = await traiterEvenement(evt('invoice.paid', cycle), b.port);
  assert.deepEqual(r2.mouvements.map((m) => m.resultat), ['deja_applique']);
  assert.equal(b.solde(), 2 * JETONS_PRO);
});

test('changement de formule en cours de période (subscription_update, prorata) → aucun jeton', async () => {
  const b = baseSimulee();
  const r = await traiterEvenement(evt('invoice.paid', facture('in_3', prixAbo('pro'), 'subscription_update')), b.port);
  assert.equal(b.solde(), 0);
  assert.equal(r.mouvements.length, 0);
});

test('formule annuelle : 12 mois de jetons versés une seule fois à la facture annuelle', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('invoice.paid', facture('in_a', prixAbo('pro', 'annuel'), 'subscription_create')), b.port);
  await traiterEvenement(evt('invoice.paid', facture('in_a', prixAbo('pro', 'annuel'), 'subscription_create')), b.port);
  assert.equal(b.solde(), 12 * JETONS_PRO);
  assert.equal(jetonsInclusPeriode('studio_pro', 'mensuel'), 0);
});

test('pack payé rejoué → 1 seul crédit ; remboursement total rejoué → 1 seul retrait', async () => {
  const b = baseSimulee();
  const inv = facture('in_pack', prixPack('tokens_1000', 1000), 'manual', null, 'pi_pack');
  for (let i = 0; i < 3; i++) await traiterEvenement(evt('invoice.paid', inv), b.port);
  assert.equal(b.solde(), 1000);
  assert.equal(b.factures.get('in_pack')!.invoice_type, 'token_pack');

  const charge: ChargeEvt = { id: 'ch_1', amount: 9000, amount_refunded: 9000, payment_intent: 'pi_pack', invoice: null };
  for (let i = 0; i < 3; i++) await traiterEvenement(evt('charge.refunded', charge), b.port);
  assert.equal(b.solde(), 0);
  assert.ok(b.registre.has('stripe_remboursement:in_pack'));
  assert.equal(b.factures.get('in_pack')!.status, 'refunded');
});

test('remboursement partiel → aucun retrait automatique (alerte) ; solde déjà dépensé → alerte, pas d’échec', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('invoice.paid', facture('in_p', prixPack('tokens_1000', 1000), 'manual', null, 'pi_p')), b.port);
  const partiel = await traiterEvenement(evt('charge.refunded', { id: 'ch_p', amount: 9000, amount_refunded: 3000, payment_intent: 'pi_p', invoice: 'in_p' }), b.port);
  assert.equal(b.solde(), 1000);
  assert.match(partiel.alertes.join(), /PARTIEL/);
  b.depenser(800);
  const total = await traiterEvenement(evt('charge.refunded', { id: 'ch_p', amount: 9000, amount_refunded: 9000, payment_intent: 'pi_p', invoice: 'in_p' }), b.port);
  assert.match(total.alertes.join(), /solde insuffisant/);
  assert.equal(b.solde(), 200);
});

test('abonnement studio_* → formule plateforme inchangée, rangé à part, aucun jeton', async () => {
  const b = baseSimulee({ plan_code: 'pro', subscription_status: 'active', stripe_subscription_id: 'sub_pf', stripe_price_id: 'price_pro_mensuel' });
  const avant = { ...b.profil };
  await traiterEvenement(evt('customer.subscription.created', abonnement('sub_st', prixAbo('studio_pro'))), b.port);
  await traiterEvenement(evt('invoice.paid', facture('in_st', prixAbo('studio_pro'), 'subscription_create', 'sub_st')), b.port);
  await traiterEvenement(evt('invoice.payment_failed', facture('in_st2', prixAbo('studio_pro'), 'subscription_cycle', 'sub_st')), b.port);
  await traiterEvenement(evt('customer.subscription.deleted', abonnement('sub_st', prixAbo('studio_pro'), 'canceled')), b.port);
  assert.deepEqual(b.profil, avant);
  assert.equal(b.solde(), 0);
  const l = b.familles.get('sub_st')!;
  assert.deepEqual([l.famille, l.plan_code, l.statut, l.user_id], ['studio', 'studio_pro', 'canceled', UID]);
  // API idem
  await traiterEvenement(evt('customer.subscription.updated', abonnement('sub_api', prixAbo('api_growth', 'annuel'))), b.port);
  assert.deepEqual([b.familles.get('sub_api')!.famille, b.familles.get('sub_api')!.periodicite], ['api', 'annuel']);
  assert.deepEqual(b.profil, avant);
  assert.deepEqual([familleDuPlan('pro'), familleDuPlan('starter'), familleDuPlan('studio_essentiel'), familleDuPlan('api_scale')], ['plateforme', 'plateforme', 'studio', 'api']);
});

test('formule plateforme : résiliation → free ; un ANCIEN abonnement supprimé n’écrase pas le nouveau', async () => {
  const b = baseSimulee();
  await traiterEvenement(evt('customer.subscription.updated', abonnement('sub_2', prixAbo('pro'))), b.port);
  await traiterEvenement(evt('customer.subscription.deleted', abonnement('sub_ancien', prixAbo('avance'), 'canceled')), b.port);
  assert.deepEqual([b.profil.plan_code, b.profil.subscription_status], ['pro', 'active']);
  await traiterEvenement(evt('invoice.payment_failed', facture('in_x', prixAbo('pro'), 'subscription_cycle', 'sub_2')), b.port);
  assert.equal(b.profil.subscription_status, 'past_due');
  await traiterEvenement(evt('customer.subscription.deleted', abonnement('sub_2', prixAbo('pro'), 'canceled')), b.port);
  assert.deepEqual([b.profil.plan_code, b.profil.subscription_status], ['free', 'canceled']);
});

test('compte retrouvé par les métadonnées si le client Stripe n’est pas encore lié au profil ; prix inconnu → rien', async () => {
  const b = baseSimulee();
  b.profil.stripe_customer_id = null;
  const inv = { ...facture('in_m', prixPack('tokens_200', 200), 'manual', null), metadata: { supabase_user_id: UID } };
  await traiterEvenement(evt('invoice.paid', inv), b.port);
  assert.equal(b.solde(), 200);
  await assert.rejects(traiterEvenement(evt('invoice.paid', facture('in_sans', prixPack('tokens_200', 200), 'manual', null)), b.port), /user introuvable/);
  b.profil.stripe_customer_id = CUS;
  const r = await traiterEvenement(evt('customer.subscription.updated', { ...abonnement('sub_z', prixAbo('pro')), items: { data: [{ price: { id: 'price_inconnu' } }] } }), b.port);
  assert.match(r.alertes.join(), /prix non reconnu/);
  assert.equal(b.profil.plan_code, 'basic');
});
