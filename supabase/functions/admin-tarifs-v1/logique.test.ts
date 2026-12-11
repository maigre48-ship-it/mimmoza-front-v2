// TARIFS-ADMIN (11/12/2026) — fonction admin-tarifs-v1 : publication et réactivation, base simulée en mémoire.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/admin-tarifs-v1/logique.test.ts
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { empreinteCatalogue, lignesCatalogue } from '../_shared/billing/catalogue.ts';
import { grilleB } from '../_shared/billing/grille-2026-12-b.ts';
import { appliquerGrilleServeur, revenirAuCatalogueDuCode, type LigneServeur } from '../_shared/billing/grilleDynamique.ts';
import { ErreurTarifs, traiter, type PortTarifs } from './logique.ts';
import { stripeSimule } from '../_shared/billing/stripeSimule.ts';
import type { RapportSynchro } from '../_shared/billing/syncStripe.ts';

afterEach(() => revenirAuCatalogueDuCode());

const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const T = new Date('2026-12-11T10:00:00Z');

function baseSimulee() {
  const versions = new Map<string, { empreinte: string; lignes: LigneServeur[] }>();
  // 2026-12-b : publiée avant TARIFS-ADMIN (sans abonnements) ; 2026-12-c : la grille du code.
  versions.set('2026-12-b', { empreinte: '99a1fa79', lignes: lignesCatalogue(grilleB()).map((l) => ({ ...l, prix_ht_eur: String(l.prix_ht_eur) })) });
  versions.set('2026-12-c', { empreinte: empreinteCatalogue(), lignes: lignesCatalogue().map((l) => ({ ...l, prix_ht_eur: String(l.prix_ht_eur) })) });
  let active = '2026-12-c';
  const journal: unknown[] = [];
  const synchros: RapportSynchro[] = [];
  const port: PortTarifs = {
    async journaliserSynchro(r) { synchros.push(r); },
    async derniereSynchro() { return synchros.at(-1) ?? null; },
    async versionActive() { return { version: active, empreinte: versions.get(active)!.empreinte }; },
    async versions() { return [...versions].map(([version, v]) => ({ version, empreinte: v.empreinte })); },
    async lignes(v) { return versions.get(v)?.lignes ?? []; },
    async publier(p) {
      assert.equal(p.versionAttendue, active);
      versions.set(p.version, { empreinte: p.empreinte, lignes: p.lignes.map((l) => ({ ...l, prix_ht_eur: String(l.prix_ht_eur) })) });
      active = p.version;
      journal.push({ action: 'publication', ...p });
    },
    async reactiver(p) { assert.equal(p.versionAttendue, active); active = p.version; journal.push({ action: 'reactivation', ...p }); },
  };
  return { port, journal, synchros, active: () => active, versions };
}

test('publier : nouvelle version 2026-12-d (lettre suivante), activée, journalisée avec l’auteur et les différences', async () => {
  const b = baseSimulee();
  const r = await traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'acte_euros', code: 'film_60s', champ: 'prix', valeur: 199 }, { genre: 'abonnement', code: 'pro', champ: 'libelle', valeur: 'Pro+' }] }, ADMIN, b.port, T);
  assert.equal(r.ok && r.action === 'publier' && r.version, '2026-12-d');
  assert.equal(b.active(), '2026-12-d');
  assert.deepEqual((b.journal[0] as { changements: { code: string; avant: unknown; apres: unknown }[] }).changements.map((d) => [d.code, d.avant, d.apres]), [['film_60s', 149, 199], ['pro', 'Pro', 'Pro+']]);
  // La grille publiée se relit et s'applique (même empreinte) : c'est ce que feront les fonctions serveur.
  const v = b.versions.get('2026-12-d')!;
  assert.equal(appliquerGrilleServeur('2026-12-d', v.empreinte, v.lignes).ok, true);
});

test('publier : refus si la grille a changé, saisie invalide, rien ne change', async () => {
  const b = baseSimulee();
  await assert.rejects(traiter({ action: 'publier', version_attendue: '2026-12-b', changements: [{ genre: 'acte_euros', code: 'film_60s', prix: 1 }] }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'GRILLE_CHANGEE');
  await assert.rejects(traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'formule', code: 'pro', prix: 1 }] }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'SAISIE');
  await assert.rejects(traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'acte_euros', code: 'film_60s', prix: 149 }] }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'GRILLE');
  await assert.rejects(traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'module_mission', code: 'M08', champ: 'statut', valeur: 'disponible' }] }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'GRILLE' && /exige M07/.test(e.message));
  assert.equal(b.active(), '2026-12-c');
  assert.equal(b.journal.length, 0);
});

test('réactiver : version précédente compatible ; version d’une autre structure refusée ; action inconnue', async () => {
  const b = baseSimulee();
  await traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'module_mission', code: 'M01', prix: 12 }] }, ADMIN, b.port, T);
  const r = await traiter({ action: 'reactiver', version_attendue: '2026-12-d', version: '2026-12-c' }, ADMIN, b.port, T);
  assert.deepEqual({ ...r, stripe: undefined }, { ok: true, action: 'reactiver', version: '2026-12-c', version_precedente: '2026-12-d', stripe: undefined });
  assert.equal(r.ok && r.action === 'reactiver' && r.stripe.etat, 'non_configure', 'sans clé Stripe : non configuré, jamais bloquant');
  await assert.rejects(traiter({ action: 'reactiver', version_attendue: '2026-12-c', version: '2026-12-b' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'INCOMPATIBLE');
  await assert.rejects(traiter({ action: 'reactiver', version_attendue: '2026-12-c', version: '2026-12-c' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'DEJA_ACTIVE');
  await assert.rejects(traiter({ action: 'supprimer', version_attendue: '2026-12-c' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'ACTION');
});

// ── STRIPE-TARIFS-1 : synchronisation Stripe après publication (client Stripe simulé, aucun réseau) ────────────────

test('Stripe : publication d’un prix d’abonnement → nouveau prix créé (clé transférée), ancien archivé, journalisé', async () => {
  const b = baseSimulee();
  const s = stripeSimule();
  const init = await traiter({ action: 'resynchroniser_stripe' }, ADMIN, b.port, T, s);
  assert.equal(init.ok && init.stripe.etat, 'ok');
  assert.equal(init.ok && init.action === 'resynchroniser_stripe' && init.stripe.crees.length, 17);
  const ancien = (await s.prixParCle('mimmoza_abonnement_pro_mensuel'))!.id;

  const r = await traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'abonnement', code: 'pro', champ: 'prix', valeur: 159 }] }, ADMIN, b.port, T, s);
  assert.ok(r.ok && r.action === 'publier');
  assert.equal(r.stripe.etat, 'ok');
  assert.equal(r.stripe.verifies, 1, 'seul le produit changé est vérifié (dernière synchro ok)');
  assert.deepEqual(r.stripe.crees.map((c) => [c.lookupKey, c.montantCentimes]), [['mimmoza_abonnement_pro_mensuel', 15900]]);
  assert.deepEqual(r.stripe.archives.map((a) => a.prixId), [ancien]);
  assert.equal((await s.prixParCle('mimmoza_abonnement_pro_mensuel'))!.metadata.mimmoza_version_grille, '2026-12-d');
  assert.deepEqual(b.synchros.map((x) => [x.declencheur, x.etat, x.version]), [['manuel', 'ok', '2026-12-c'], ['publication', 'ok', '2026-12-d']]);

  // Un changement hors Stripe (module) : rien à faire chez Stripe.
  const m = await traiter({ action: 'publier', version_attendue: '2026-12-d', changements: [{ genre: 'module_mission', code: 'M01', prix: 12 }] }, ADMIN, b.port, T, s);
  assert.deepEqual(m.ok && m.action === 'publier' && [m.stripe.etat, m.stripe.verifies, m.stripe.crees.length], ['ok', 0, 0]);

  // Retour arrière vers 2026-12-c : Stripe revient à 149 €.
  const rv = await traiter({ action: 'reactiver', version_attendue: '2026-12-e', version: '2026-12-c' }, ADMIN, b.port, T, s);
  assert.deepEqual(rv.ok && rv.action === 'reactiver' && rv.stripe.crees.map((c) => c.montantCentimes), [14900]);
  assert.equal((await s.prixParCle('mimmoza_abonnement_pro_mensuel'))!.montantCentimes, 14900);
});

test('Stripe en panne : la grille est QUAND MÊME publiée, état « à resynchroniser » ; « Resynchroniser Stripe » rattrape', async () => {
  const b = baseSimulee();
  const s = stripeSimule();
  await traiter({ action: 'resynchroniser_stripe' }, ADMIN, b.port, T, s);
  s.panne('creerPrix:mimmoza_pack_tokens_1000', 2); // publication + publication suivante
  const r = await traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'pack_jetons', code: 'tokens_1000', prix: 99 }] }, ADMIN, b.port, T, s);
  assert.ok(r.ok && r.action === 'publier');
  assert.equal(b.active(), '2026-12-d', 'publiée malgré Stripe');
  assert.equal(r.stripe.etat, 'a_resynchroniser');
  assert.match(r.stripe.erreurs[0].message, /panne/);
  assert.equal((await s.prixParCle('mimmoza_pack_tokens_1000'))!.montantCentimes, 9500, 'Stripe garde l’ancien prix…');

  const e = await traiter({ action: 'etat_stripe' }, ADMIN, b.port, T, s);
  assert.deepEqual(e.ok && e.action === 'etat_stripe' && [e.configure, e.stripe?.etat], [true, 'a_resynchroniser']);

  // Publication suivante : la dernière synchro n'était pas ok → TOUT est revérifié (rattrapage) — ici la panne dure encore.
  const r2 = await traiter({ action: 'publier', version_attendue: '2026-12-d', changements: [{ genre: 'module_mission', code: 'M01', prix: 12 }] }, ADMIN, b.port, T, s);
  assert.equal(r2.ok && r2.stripe.verifies, 17);

  const rs = await traiter({ action: 'resynchroniser_stripe' }, ADMIN, b.port, T, s);
  assert.deepEqual(rs.ok && [rs.stripe.etat, rs.stripe.crees.map((c) => c.lookupKey)], ['ok', ['mimmoza_pack_tokens_1000']]);
  assert.equal((await s.prixParCle('mimmoza_pack_tokens_1000'))!.montantCentimes, 9900, '… jusqu’à la resynchronisation');
});

test('Stripe : clé absente ou journal indisponible → jamais bloquant', async () => {
  const b = baseSimulee();
  const sansJournal: PortTarifs = { ...b.port, async journaliserSynchro() { throw new Error('relation billing_stripe_synchro does not exist'); }, async derniereSynchro() { throw new Error('absente'); } };
  const r = await traiter({ action: 'publier', version_attendue: '2026-12-c', changements: [{ genre: 'abonnement', code: 'pro', champ: 'prix', valeur: 159 }] }, ADMIN, sansJournal, T, null);
  assert.equal(r.ok && r.stripe.etat, 'non_configure');
  assert.equal(b.active(), '2026-12-d');
  const s = stripeSimule();
  const r2 = await traiter({ action: 'resynchroniser_stripe' }, ADMIN, sansJournal, T, s);
  assert.equal(r2.ok && r2.stripe.etat, 'ok', 'journal absent : synchro faite quand même');
  const e = await traiter({ action: 'etat_stripe' }, ADMIN, sansJournal, T, null);
  assert.deepEqual(e.ok && e.action === 'etat_stripe' && [e.configure, e.stripe], [false, null]);
});
