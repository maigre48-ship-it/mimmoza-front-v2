// STRIPE-TARIFS-1 (11/12/2026) — paiement : prix Stripe résolu par lookup_key et vérifié contre la grille active.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/stripe-create-checkout/logique.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lignesCatalogue, type LigneCatalogue } from '../_shared/billing/catalogue.ts';
import { produitsChanges, produitsVendables, synchroniserStripe } from '../_shared/billing/syncStripe.ts';
import { stripeSimule } from '../_shared/billing/stripeSimule.ts';
import { ErreurCheckout, lireDemande, resoudrePrixCheckout, traiterCheckout, urlRetourValide, type DependancesCheckout, type ParametresSession } from './logique.ts';
import { utilisateurDuJwt } from '../_shared/auth/appelant.ts';

const T = new Date('2026-12-11T18:00:00Z');
const grille = (): LigneCatalogue[] => JSON.parse(JSON.stringify(lignesCatalogue()));

async function stripeAJour() {
  const s = stripeSimule();
  await synchroniserStripe({ produits: produitsVendables(lignesCatalogue()), client: s, versionGrille: '2026-12-c', declencheur: 'manuel', maintenant: T });
  return s;
}

test('checkout : abonnement mensuel / annuel et pack de jetons résolus par lookup_key ; mode déduit du produit', async () => {
  const s = await stripeAJour();
  const pro = await resoudrePrixCheckout({ produit: 'pro', periodicite: null }, lignesCatalogue(), s);
  assert.equal(pro.prixId, (await s.prixParCle('mimmoza_abonnement_pro_mensuel'))!.id);
  assert.equal(pro.mode, 'subscription');
  const annuel = await resoudrePrixCheckout({ produit: 'pro', periodicite: 'annuel' }, lignesCatalogue(), s);
  assert.deepEqual([annuel.produit.lookupKey, annuel.produit.montantCentimes], ['mimmoza_abonnement_pro_annuel', 154800]);
  const pack = await resoudrePrixCheckout({ produit: 'tokens_1000', periodicite: null }, lignesCatalogue(), s);
  assert.deepEqual([pack.mode, pack.produit.lookupKey], ['payment', 'mimmoza_pack_tokens_1000']);
});

test('checkout après changement de prix : le NOUVEAU prix est facturé une fois Stripe synchronisé ; avant, refus clair', async () => {
  const s = await stripeAJour();
  const nouvelle = grille();
  nouvelle.find((l) => l.genre === 'abonnement' && l.code === 'pro')!.prix_ht_eur = 159;
  // Grille publiée mais Stripe pas encore synchronisé : on refuse plutôt que facturer 149 €.
  await assert.rejects(resoudrePrixCheckout({ produit: 'pro', periodicite: 'mensuel' }, nouvelle, s),
    (e: ErreurCheckout) => e.code === 'PRIX_STRIPE_DESYNCHRONISE' && e.statut === 503 && /Resynchroniser Stripe/.test(e.message));
  await synchroniserStripe({ produits: produitsChanges(lignesCatalogue(), nouvelle), client: s, versionGrille: '2026-12-d', declencheur: 'publication', maintenant: T });
  const r = await resoudrePrixCheckout({ produit: 'pro', periodicite: 'mensuel' }, nouvelle, s);
  assert.equal(r.produit.montantCentimes, 15900);
  assert.equal(s.prix.find((p) => p.id === r.prixId)!.montantCentimes, 15900);
});

test('checkout : produit inconnu, gratuit, annuel inexistant, prix Stripe absent → erreurs claires', async () => {
  const vide = stripeSimule();
  await assert.rejects(resoudrePrixCheckout({ produit: 'pro', periodicite: null }, lignesCatalogue(), vide),
    (e: ErreurCheckout) => e.code === 'PRIX_STRIPE_ABSENT' && e.statut === 503 && /mimmoza_abonnement_pro_mensuel/.test(e.message));
  const s = await stripeAJour();
  for (const d of [{ produit: 'basique', periodicite: null }, { produit: 'studio_pro', periodicite: 'annuel' as const }, { produit: 'film_60s', periodicite: null }, { produit: 'inconnu', periodicite: null }]) {
    await assert.rejects(resoudrePrixCheckout(d, lignesCatalogue(), s), (e: ErreurCheckout) => e.code === 'PRODUIT_INCONNU' && e.statut === 400);
  }
});

test('checkout : lecture de la demande — priceId refusé (le client ne choisit plus un prix Stripe), périodicité contrôlée', () => {
  assert.deepEqual(lireDemande({ produit: ' pro ', periodicite: 'annuel' }), { produit: 'pro', periodicite: 'annuel' });
  assert.deepEqual(lireDemande({ produit: 'tokens_200' }), { produit: 'tokens_200', periodicite: null });
  assert.throws(() => lireDemande({ priceId: 'price_123' }), (e: ErreurCheckout) => e.code === 'PRICE_ID_REFUSE');
  assert.throws(() => lireDemande({}), (e: ErreurCheckout) => e.code === 'PRODUIT_REQUIS');
  assert.throws(() => lireDemande({ produit: 'pro', periodicite: 'hebdo' }), (e: ErreurCheckout) => e.code === 'PERIODICITE');
});

// ── STRIPE-SERVICE-1 : identité issue du jeton de session ───────────────────────────────────────────────────────────
const UID = '11111111-1111-4111-8111-111111111111';
const AUTRE = '22222222-2222-4222-8222-222222222222';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.signature-factice-utilisateur';
const ENV: Record<string, string> = { SUPABASE_URL: 'https://projet-test.supabase.co', SUPABASE_ANON_KEY: 'cle-publique-factice-assez-longue' };
/** Faux GoTrue : seul JWT est une session valide (compte UID). */
const fauxGoTrue = (async (_url: string, init: { headers: Record<string, string> }) =>
  init.headers.Authorization === `Bearer ${JWT}`
    ? new Response(JSON.stringify({ id: UID, role: 'authenticated' }), { status: 200 })
    : new Response('{}', { status: 401 })) as unknown as typeof fetch;

function requete(corps: unknown, entetes: Record<string, string> = {}) {
  return new Request('https://x/functions/v1/stripe-create-checkout', { method: 'POST', headers: { 'content-type': 'application/json', ...entetes }, body: JSON.stringify(corps) });
}

async function deps(profil: { stripe_customer_id: string | null; email: string | null } | null = null) {
  const s = await stripeAJour();
  const journal = { lus: [] as string[], clientsCrees: [] as string[], enregistres: [] as [string, string][], sessions: [] as ParametresSession[] };
  const d: DependancesCheckout = {
    authentifier: (req) => utilisateurDuJwt(req, { env: (k) => ENV[k], fetch: fauxGoTrue }),
    clientPrix: s,
    lignes: async () => lignesCatalogue(),
    profils: {
      async lire(u) { journal.lus.push(u); return profil; },
      async enregistrerClientStripe(u, c) { journal.enregistres.push([u, c]); },
    },
    stripe: {
      async creerClient({ userId }) { journal.clientsCrees.push(userId); return 'cus_nouveau'; },
      async creerSession(p) { journal.sessions.push(p); return { url: 'https://checkout.stripe.com/c/pay/cs_test' }; },
    },
  };
  return { d, journal };
}
const corpsValide = { produit: 'pro', periodicite: 'mensuel', successUrl: 'https://mimmoza.fr/abonnement?paiement=ok', cancelUrl: 'https://mimmoza.fr/abonnement?paiement=annule' };

test('checkout : sans jeton de session → 401, rien n’est créé chez Stripe', async () => {
  const { d, journal } = await deps();
  for (const entetes of [{}, { Authorization: 'Bearer sb_publishable_factice' }, { Authorization: 'Bearer eyJ.faux.jwt' }]) {
    const r = await traiterCheckout(requete({ ...corpsValide, userId: UID }, entetes), d);
    assert.equal(r.statut, 401);
    assert.equal(r.corps.code, 'UNAUTHORIZED');
  }
  assert.deepEqual([journal.lus, journal.clientsCrees, journal.sessions], [[], [], []]);
});

test('checkout : jeton valide → userId issu du jeton ; le userId du corps est ignoré', async () => {
  const { d, journal } = await deps();
  const r = await traiterCheckout(requete({ ...corpsValide, userId: AUTRE }, { Authorization: `Bearer ${JWT}` }), d);
  assert.equal(r.statut, 200);
  assert.equal(r.corps.url, 'https://checkout.stripe.com/c/pay/cs_test');
  assert.deepEqual(journal.lus, [UID]);
  assert.deepEqual(journal.clientsCrees, [UID]);
  assert.deepEqual(journal.enregistres, [[UID, 'cus_nouveau']]);
  assert.equal(journal.sessions[0].metadata.supabase_user_id, UID);
  assert.equal(journal.sessions[0].customer, 'cus_nouveau');
  assert.equal(journal.sessions[0].mode, 'subscription');
  assert.ok(!JSON.stringify(journal).includes(AUTRE));
});

test('checkout : le client Stripe du profil est réutilisé (aucune création) ; pack → paiement unique', async () => {
  const { d, journal } = await deps({ stripe_customer_id: 'cus_existant', email: 'a@b.fr' });
  const r = await traiterCheckout(requete({ ...corpsValide, produit: 'tokens_1000', periodicite: undefined }, { Authorization: `Bearer ${JWT}` }), d);
  assert.equal(r.statut, 200);
  assert.deepEqual([journal.clientsCrees, journal.enregistres], [[], []]);
  assert.deepEqual([journal.sessions[0].customer, journal.sessions[0].mode], ['cus_existant', 'payment']);
});

test('checkout : Stripe non configuré → 503 clair ; adresses de retour contrôlées', async () => {
  const { d } = await deps();
  const r = await traiterCheckout(requete(corpsValide, { Authorization: `Bearer ${JWT}` }), { ...d, clientPrix: null });
  assert.deepEqual([r.statut, r.corps.code], [503, 'STRIPE_NON_CONFIGURE']);
  const r2 = await traiterCheckout(requete({ ...corpsValide, successUrl: 'javascript:alert(1)' }, { Authorization: `Bearer ${JWT}` }), d);
  assert.deepEqual([r2.statut, r2.corps.code], [400, 'SAISIE']);
  assert.equal(urlRetourValide('http://localhost:5173/abonnement'), 'http://localhost:5173/abonnement');
  assert.equal(urlRetourValide('http://mimmoza.fr/x'), null);
  assert.equal(urlRetourValide('https://autre.fr/x', ['https://mimmoza.fr']), null);
  assert.equal(urlRetourValide('https://mimmoza.fr/x', ['https://mimmoza.fr']), 'https://mimmoza.fr/x');
});
