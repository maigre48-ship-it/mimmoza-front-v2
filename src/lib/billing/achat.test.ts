// STRIPE-SERVICE-1 (11/12/2026) — requête d'achat en ligne : node --import ./scripts/crochets-tests.mjs --test src/lib/billing/achat.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { construireRequeteAchat, messageErreurAchat, messageRetourPaiement } from './achat.ts';

test('requête d’achat : { produit, periodicite } + adresses de retour, JAMAIS de userId', () => {
  const r = construireRequeteAchat({ produit: ' pro ', periodicite: 'annuel', origine: 'https://mimmoza.fr', cheminRetour: '/abonnement' });
  assert.deepEqual(r, {
    produit: 'pro',
    periodicite: 'annuel',
    successUrl: 'https://mimmoza.fr/abonnement?paiement=ok',
    cancelUrl: 'https://mimmoza.fr/abonnement?paiement=annule',
  });
  assert.ok(!('userId' in r));
  const pack = construireRequeteAchat({ produit: 'tokens_1000', origine: 'http://localhost:5173', cheminRetour: 'jetons' });
  assert.deepEqual(Object.keys(pack).sort(), ['cancelUrl', 'produit', 'successUrl']);
  assert.equal(pack.successUrl, 'http://localhost:5173/jetons?paiement=ok');
  assert.throws(() => construireRequeteAchat({ produit: ' ', origine: 'https://mimmoza.fr', cheminRetour: '/' }));
});

test('erreurs d’achat : 401, 503 (Stripe non configuré / prix non synchronisé) et autres → messages clairs', () => {
  assert.match(messageErreurAchat(401, { code: 'UNAUTHORIZED' }), /reconnectez-vous/);
  for (const code of ['STRIPE_NON_CONFIGURE', 'PRIX_STRIPE_ABSENT', 'PRIX_STRIPE_DESYNCHRONISE']) {
    const m = messageErreurAchat(503, { code, error: 'Un administrateur doit cliquer « Resynchroniser Stripe »' });
    assert.match(m, /pas encore disponible/);
    assert.doesNotMatch(m, /administrateur/); // le message interne n'est pas montré au client
  }
  assert.equal(messageErreurAchat(400, { code: 'PRODUIT_INCONNU', error: '« x » n’est pas vendu en ligne.' }), '« x » n’est pas vendu en ligne.');
  assert.match(messageErreurAchat(500, null), /n'a pas pu démarrer/);
  assert.match(messageErreurAchat(null, null), /n'a pas pu démarrer/);
});

test('retour de Stripe : ok / annule / rien', () => {
  assert.equal(messageRetourPaiement('ok')!.ton, 'succes');
  assert.equal(messageRetourPaiement('annule')!.ton, 'info');
  assert.equal(messageRetourPaiement(null), null);
});
