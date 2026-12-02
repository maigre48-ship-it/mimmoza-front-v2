// supabase/functions/_shared/copilot-context/integration4-snapshot.test.ts
// INTEGRATION-4 — B4 (QUALITE-1 § 4) : la borne de taille de sanitizeContext doit garder en priorité vertical, route,
// user et les petites clés, et réduire d'abord les gros blocs. Jeux d'essai en « é » : une longue chaîne de 'y' a l'alphabet
// base64 et serait retirée par la règle « pas de base64 » avant même la borne de taille.
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { CLES_CONTEXTE_PRIORITAIRES, CONTEXT_SNAPSHOT_LIMITS, createContextSnapshot, sanitizeContext } from './snapshot.ts';

const MAX = CONTEXT_SNAPSHOT_LIMITS.maxSerializedBytes;
const taille = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
const gros = (n: number, prefixe = 'k') => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefixe}${i}`, 'é'.repeat(1000)]));

Deno.test('B4 — contexte trop lourd : vertical, route, user et les petites clés sont gardés ENTIERS', () => {
  const user = { id: 'u-1', plan: 'pro', email_verifie: true };
  const r = sanitizeContext({
    vertical: 'promoteur', route: '/promoteur/etude/42', user, version_id: 'v7', study: { id: 's1', commune: 'Bayonne' },
    zz_petit: 1, pageSnapshot: gros(250), predictive_snapshot: gros(150, 'p'),
  });
  assertEquals(CLES_CONTEXTE_PRIORITAIRES, ['vertical', 'route', 'user']);
  assertEquals([r.vertical, r.route, r.user, r.version_id, r.study, r.zz_petit], ['promoteur', '/promoteur/etude/42', user, 'v7', { id: 's1', commune: 'Bayonne' }, 1]);
  assert(taille(r) <= MAX, `taille ${taille(r)} > ${MAX}`);
});

Deno.test('B4 — le plus gros bloc est RÉDUIT d\'abord (ses petites sous-clés gardées), pas retiré d\'emblée', () => {
  const r = sanitizeContext({ route: '/a', parcel: { id: 'p1', surface: 300 }, pageSnapshot: { titre: 'Fiche', ...gros(200) } });
  assertEquals(r.parcel, { id: 'p1', surface: 300 });
  const page = r.pageSnapshot as Record<string, unknown>;
  assert(page && typeof page === 'object', 'pageSnapshot réduit, pas retiré');
  assertEquals(page.titre, 'Fiche', 'petite sous-clé gardée');
  assert(Object.keys(page).length > 10 && Object.keys(page).length < 201);
  assert(taille(r) <= MAX);
});

Deno.test('B4 — sous la borne : rien ne change ; hash stable', async () => {
  const ctx = { vertical: 'investisseur', route: '/x', parcel: { id: '1' }, liste: [1, 2, 3] };
  assertEquals(sanitizeContext(ctx), { liste: [1, 2, 3], parcel: { id: '1' }, route: '/x', vertical: 'investisseur' });
  const a = await createContextSnapshot(ctx, '2026-12-02T00:00:00Z');
  const b = await createContextSnapshot({ liste: [1, 2, 3], route: '/x', vertical: 'investisseur', parcel: { id: '1' } }, '2026-12-03T00:00:00Z');
  assertEquals(a.context_hash, b.context_hash);
});

Deno.test('B4 — cas extrême : seules des clés prioritaires énormes → réduites quand même, borne tenue', () => {
  const r = sanitizeContext({ user: gros(150), route: '/r' });
  assertEquals(r.route, '/r');
  assert(taille(r) <= MAX);
});
