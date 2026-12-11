// STRIPE-TARIFS-1 (11/12/2026) — synchronisation des prix Stripe : plan d'actions, exécution (client simulé), webhook.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/billing/syncStripe.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lignesCatalogue, type LigneCatalogue } from './catalogue.ts';
import {
  identifierPrix, planActions, prixConforme, produitsChanges, produitsVendables, synchroniserStripe,
  type EtatCle, type ProduitVendable,
} from './syncStripe.ts';
import { stripeSimule } from './stripeSimule.ts';
import { clientStripeHttp, encoderFormulaire } from './clientStripeHttp.ts';

const T = new Date('2026-12-11T18:00:00Z');
const grille = (): LigneCatalogue[] => JSON.parse(JSON.stringify(lignesCatalogue()));
function modifier(lignes: LigneCatalogue[], genre: string, code: string, f: (l: LigneCatalogue) => void): LigneCatalogue[] {
  const l = lignes.find((x) => x.genre === genre && x.code === code);
  assert.ok(l, `${genre} ${code}`);
  f(l);
  return lignes;
}

test('produits vendables : abonnements payants (mensuel + annuel si renseigné) et packs de jetons, clés stables', () => {
  const p = produitsVendables(lignesCatalogue());
  const cles = p.map((x) => x.lookupKey);
  assert.ok(!cles.some((k) => k.includes('basique')), 'Découverte (0 €) non vendue');
  assert.ok(cles.includes('mimmoza_abonnement_pro_mensuel'));
  assert.ok(cles.includes('mimmoza_abonnement_pro_annuel'));
  assert.ok(!cles.includes('mimmoza_abonnement_studio_pro_annuel'), 'Studio : pas d’annuel');
  assert.ok(cles.includes('mimmoza_pack_tokens_1000'));
  assert.equal(new Set(cles).size, cles.length, 'clés uniques');
  const pro = p.find((x) => x.lookupKey === 'mimmoza_abonnement_pro_mensuel')!;
  assert.deepEqual([pro.montantCentimes, pro.intervalle, pro.produitId], [14900, 'month', 'mimmoza_abonnement_pro']);
  assert.deepEqual([p.find((x) => x.lookupKey === 'mimmoza_abonnement_pro_annuel')!.montantCentimes, p.find((x) => x.lookupKey === 'mimmoza_abonnement_pro_annuel')!.intervalle], [129 * 12 * 100, 'year']);
  const pack = p.find((x) => x.lookupKey === 'mimmoza_pack_tokens_1000')!;
  assert.deepEqual([pack.montantCentimes, pack.intervalle, pack.jetons], [9500, null, 1000]);
  assert.equal(p.length, 13 + 4, '13 prix d’abonnement + 4 packs');
});

test('plan : rien changé → rien ; prix changé → ce produit seul ; libellé seul → rien', () => {
  assert.deepEqual(produitsChanges(lignesCatalogue(), lignesCatalogue()), []);
  const ch = produitsChanges(lignesCatalogue(), modifier(grille(), 'abonnement', 'pro', (l) => { l.prix_ht_eur = 159; }));
  assert.deepEqual(ch.map((x) => [x.lookupKey, x.montantCentimes]), [['mimmoza_abonnement_pro_mensuel', 15900]]);
  const annuel = produitsChanges(lignesCatalogue(), modifier(grille(), 'abonnement', 'avance', (l) => { l.details.prix_annuel_mensuel_ht = 35; }));
  assert.deepEqual(annuel.map((x) => x.lookupKey), ['mimmoza_abonnement_avance_annuel']);
  const jetons = produitsChanges(lignesCatalogue(), modifier(grille(), 'pack_jetons', 'tokens_200', (l) => { l.jetons_credites = 220; }));
  assert.deepEqual(jetons.map((x) => x.lookupKey), ['mimmoza_pack_tokens_200'], 'jetons crédités changés → nouveau prix');
  assert.deepEqual(produitsChanges(lignesCatalogue(), modifier(grille(), 'abonnement', 'pro', (l) => { l.libelle = 'Pro+'; })), []);
  assert.deepEqual(produitsChanges(lignesCatalogue(), modifier(grille(), 'acte_euros', 'film_60s', (l) => { l.prix_ht_eur = 199; })), [], 'actes : hors Stripe');
});

test('plan d’actions : conforme → rien ; prix changé → créer PUIS archiver l’ancien ; absent → créer ; orphelin → archiver', () => {
  const [pro] = produitsVendables(lignesCatalogue()).filter((x) => x.lookupKey === 'mimmoza_abonnement_pro_mensuel');
  const prix = (id: string, montant: number, cle: string | null = pro.lookupKey) => ({
    id, produitId: pro.produitId, lookupKey: cle, montantCentimes: montant, devise: 'eur', intervalle: 'month' as const, actif: true,
    metadata: { mimmoza_lookup_key: pro.lookupKey },
  });
  const etat = (e: EtatCle) => new Map([[pro.lookupKey, e]]);
  assert.deepEqual(planActions([pro], etat({ courant: prix('p1', 14900), autresActifs: [] })), []);
  const nouveau: ProduitVendable = { ...pro, montantCentimes: 15900 };
  assert.deepEqual(planActions([nouveau], etat({ courant: prix('p1', 14900), autresActifs: [] })), [
    { type: 'creer', produit: nouveau, remplace: 'p1' },
    { type: 'archiver', prixId: 'p1', lookupKey: pro.lookupKey, raison: 'remplace' },
  ]);
  assert.deepEqual(planActions([pro], etat({ courant: null, autresActifs: [] })), [{ type: 'creer', produit: pro, remplace: null }]);
  assert.deepEqual(planActions([pro], etat({ courant: prix('p2', 14900), autresActifs: [prix('p0', 13900, null)] })), [
    { type: 'archiver', prixId: 'p0', lookupKey: pro.lookupKey, raison: 'orphelin' },
  ]);
  // Mauvaise période / prix archivé : non conforme.
  assert.equal(prixConforme({ ...prix('p3', 14900), intervalle: 'year' }, pro), false);
  assert.equal(prixConforme({ ...prix('p3', 14900), actif: false }, pro), false);
});

test('exécution (Stripe simulé) : 1re synchro crée tout ; relance → rien ; prix changé → 1 créé + 1 archivé ; relance → rien', async () => {
  const s = stripeSimule();
  const tous = produitsVendables(lignesCatalogue());
  const r1 = await synchroniserStripe({ produits: tous, client: s, versionGrille: '2026-12-c', declencheur: 'manuel', maintenant: T });
  assert.equal(r1.etat, 'ok');
  assert.equal(r1.crees.length, 17);
  assert.equal(r1.archives.length, 0);
  assert.equal(s.produits.size, 12, '8 abonnements payants + 4 packs : un produit par code (mensuel et annuel partagés)');

  const r2 = await synchroniserStripe({ produits: tous, client: s, versionGrille: '2026-12-c', declencheur: 'manuel', maintenant: T });
  assert.deepEqual([r2.etat, r2.crees.length, r2.archives.length], ['ok', 0, 0]);
  assert.match(r2.message, /déjà à jour/);

  const ancien = s.prix.find((x) => x.lookupKey === 'mimmoza_abonnement_pro_mensuel')!.id;
  const nouvelle = modifier(grille(), 'abonnement', 'pro', (l) => { l.prix_ht_eur = 159; });
  const r3 = await synchroniserStripe({ produits: produitsChanges(lignesCatalogue(), nouvelle), client: s, versionGrille: '2026-12-d', declencheur: 'publication', maintenant: T });
  assert.deepEqual([r3.etat, r3.crees.map((c) => [c.lookupKey, c.montantCentimes]), r3.archives.map((a) => [a.prixId, a.raison])],
    ['ok', [['mimmoza_abonnement_pro_mensuel', 15900]], [[ancien, 'remplace']]]);
  const courant = await s.prixParCle('mimmoza_abonnement_pro_mensuel');
  assert.equal(courant!.montantCentimes, 15900);
  assert.equal(courant!.metadata.mimmoza_version_grille, '2026-12-d');
  assert.equal(s.prix.find((x) => x.id === ancien)!.actif, false, 'ancien prix archivé');
  assert.equal(s.prix.find((x) => x.id === ancien)!.lookupKey, null, 'clé transférée');

  const r4 = await synchroniserStripe({ produits: produitsVendables(nouvelle), client: s, versionGrille: '2026-12-d', declencheur: 'manuel', maintenant: T });
  assert.deepEqual([r4.etat, r4.crees.length, r4.archives.length], ['ok', 0, 0], 'relance : aucun doublon');
});

test('exécution : panne Stripe sur un produit → les autres continuent, état « à resynchroniser » ; la relance rattrape (orphelin archivé)', async () => {
  const s = stripeSimule();
  const tous = produitsVendables(lignesCatalogue());
  await synchroniserStripe({ produits: tous, client: s, versionGrille: '2026-12-c', declencheur: 'manuel', maintenant: T });
  const nouvelle = modifier(modifier(grille(), 'pack_jetons', 'tokens_200', (l) => { l.prix_ht_eur = 22; }), 'pack_jetons', 'tokens_1000', (l) => { l.prix_ht_eur = 99; });
  const ancien200 = s.prix.find((x) => x.lookupKey === 'mimmoza_pack_tokens_200')!.id;
  s.panne(`archiverPrix:${ancien200}`); // nouveau prix créé, ancien pas archivé (panne entre les deux)
  s.panne('creerPrix:mimmoza_pack_tokens_1000');
  const r = await synchroniserStripe({ produits: produitsChanges(lignesCatalogue(), nouvelle), client: s, versionGrille: '2026-12-d', declencheur: 'publication', maintenant: T });
  assert.equal(r.etat, 'a_resynchroniser');
  assert.deepEqual(r.erreurs.map((e) => e.lookupKey).sort(), ['mimmoza_pack_tokens_1000', 'mimmoza_pack_tokens_200']);
  assert.match(r.message, /Resynchroniser Stripe/);
  assert.equal(s.prix.find((x) => x.id === ancien200)!.actif, true, 'orphelin encore actif');

  const r2 = await synchroniserStripe({ produits: produitsVendables(nouvelle), client: s, versionGrille: '2026-12-d', declencheur: 'manuel', maintenant: T });
  assert.equal(r2.etat, 'ok');
  assert.deepEqual(r2.crees.map((c) => c.lookupKey), ['mimmoza_pack_tokens_1000']);
  assert.deepEqual(r2.archives.map((a) => [a.prixId, a.raison]).find((a) => a[0] === ancien200), [ancien200, 'orphelin']);
  assert.equal(s.prix.filter((x) => x.actif && x.produitId === 'mimmoza_pack_tokens_200').length, 1, 'un seul prix actif par clé');
  assert.equal(s.prix.filter((x) => x.actif && x.produitId === 'mimmoza_pack_tokens_1000').length, 1);
});

test('exécution sans client (STRIPE_SECRET_KEY absente) : « non configuré », rien n’est tenté', async () => {
  const r = await synchroniserStripe({ produits: produitsVendables(lignesCatalogue()), client: null, versionGrille: '2026-12-c', declencheur: 'publication', maintenant: T });
  assert.deepEqual([r.etat, r.verifies, r.crees.length], ['non_configure', 0, 0]);
  assert.match(r.message, /STRIPE_SECRET_KEY/);
});

test('webhook : identification du prix par métadonnées, sinon par lookup_key ; prix étranger → null', async () => {
  const s = stripeSimule();
  await synchroniserStripe({ produits: produitsVendables(lignesCatalogue()), client: s, versionGrille: '2026-12-c', declencheur: 'manuel', maintenant: T });
  const pack = await s.prixParCle('mimmoza_pack_tokens_2500');
  assert.deepEqual(identifierPrix({ lookup_key: pack!.lookupKey, metadata: pack!.metadata }), { genre: 'pack_jetons', code: 'tokens_2500', periodicite: 'unique', jetons: 2500 });
  const annuel = await s.prixParCle('mimmoza_abonnement_api_growth_annuel');
  assert.deepEqual(identifierPrix({ lookup_key: null, metadata: annuel!.metadata }), { genre: 'abonnement', code: 'api_growth', periodicite: 'annuel', jetons: null });
  assert.deepEqual(identifierPrix({ lookup_key: 'mimmoza_abonnement_pro_mensuel', metadata: {} }), { genre: 'abonnement', code: 'pro', periodicite: 'mensuel', jetons: null });
  assert.equal(identifierPrix({ lookup_key: null, metadata: {} }), null);
  assert.equal(identifierPrix(null), null);
});

test('client HTTP réel (fetch simulé, aucun réseau) : encodage Stripe, transfer_lookup_key, produit créé si 404', async () => {
  assert.deepEqual(encoderFormulaire({ a: 1, recurring: { interval: 'month' }, lookup_keys: ['k'], vide: undefined }),
    ['a=1', 'recurring%5Binterval%5D=month', 'lookup_keys%5B0%5D=k']);
  const requetes: { methode: string; url: string; corps: string }[] = [];
  const fetchSimule = (async (url: string, init: RequestInit) => {
    requetes.push({ methode: String(init.method), url, corps: String(init.body ?? '') });
    const rep = (statut: number, json: unknown) => new Response(JSON.stringify(json), { status: statut });
    if (url.includes('/products/')) return rep(404, { error: { message: 'No such product' } });
    if (url.endsWith('/products')) return rep(200, { id: 'mimmoza_pack_tokens_200' });
    if (url.endsWith('/v1/prices') && init.method === 'POST') {
      return rep(200, { id: 'price_1', product: 'mimmoza_pack_tokens_200', lookup_key: 'mimmoza_pack_tokens_200', unit_amount: 2000, currency: 'eur', recurring: null, active: true, metadata: { mimmoza_jetons: '200' } });
    }
    if (url.includes('/v1/prices?')) return rep(200, { data: [] });
    return rep(200, {});
  }) as unknown as typeof fetch;
  const c = clientStripeHttp('sk_test_simule', fetchSimule);
  assert.equal(await c.prixParCle('mimmoza_pack_tokens_200'), null);
  assert.match(requetes[0].url, /\/v1\/prices\?lookup_keys%5B0%5D=mimmoza_pack_tokens_200&active=true&limit=1$/);
  const [pack] = produitsVendables(lignesCatalogue()).filter((p) => p.lookupKey === 'mimmoza_pack_tokens_200');
  await c.assurerProduit({ id: pack.produitId, nom: pack.nom, metadata: {} });
  assert.deepEqual(requetes.slice(1).map((r) => [r.methode, r.url.replace('https://api.stripe.com', '')]), [['GET', '/v1/products/mimmoza_pack_tokens_200'], ['POST', '/v1/products']]);
  const p = await c.creerPrix({ produit: pack, versionGrille: '2026-12-c' });
  assert.deepEqual([p.id, p.montantCentimes, p.intervalle], ['price_1', 2000, null]);
  const corps = new URLSearchParams(requetes.at(-1)!.corps);
  assert.equal(corps.get('transfer_lookup_key'), 'true');
  assert.equal(corps.get('lookup_key'), 'mimmoza_pack_tokens_200');
  assert.equal(corps.get('unit_amount'), '2000');
  assert.equal(corps.get('tax_behavior'), 'exclusive');
  assert.equal(corps.get('recurring[interval]'), null, 'pack : paiement unique');
  assert.equal(corps.get('metadata[mimmoza_jetons]'), '200');
  await c.archiverPrix('price_0');
  assert.deepEqual([requetes.at(-1)!.url.replace('https://api.stripe.com', ''), requetes.at(-1)!.corps], ['/v1/prices/price_0', 'active=false']);
});
