// TARIFS-ADMIN (11/12/2026) — fonction admin-tarifs-v1 : publication et réactivation, base simulée en mémoire.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/admin-tarifs-v1/logique.test.ts
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { empreinteCatalogue, lignesCatalogue } from '../_shared/billing/catalogue.ts';
import { grilleB } from '../_shared/billing/grille-2026-12-b.ts';
import { appliquerGrilleServeur, revenirAuCatalogueDuCode, type LigneServeur } from '../_shared/billing/grilleDynamique.ts';
import { ErreurTarifs, traiter, type PortTarifs } from './logique.ts';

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
  const port: PortTarifs = {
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
  return { port, journal, active: () => active, versions };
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
  assert.deepEqual(r, { ok: true, action: 'reactiver', version: '2026-12-c', version_precedente: '2026-12-d' });
  await assert.rejects(traiter({ action: 'reactiver', version_attendue: '2026-12-c', version: '2026-12-b' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'INCOMPATIBLE');
  await assert.rejects(traiter({ action: 'reactiver', version_attendue: '2026-12-c', version: '2026-12-c' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'DEJA_ACTIVE');
  await assert.rejects(traiter({ action: 'supprimer', version_attendue: '2026-12-c' }, ADMIN, b.port, T), (e: ErreurTarifs) => e.code === 'ACTION');
});
