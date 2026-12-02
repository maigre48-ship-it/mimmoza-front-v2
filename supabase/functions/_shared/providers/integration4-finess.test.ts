// supabase/functions/_shared/providers/integration4-finess.test.ts
// INTEGRATION-4 — B5 (QUALITE-1 § 4) : finess.ts importait FinessResult et FinessEhpad de ./types.ts, qui ne les
// exportait pas (import de type effacé à l'exécution : aucun effet au fonctionnement, objets non typés). Correctif :
// les deux types sont déclarés dans types.ts. Le contrôle de types lui-même est fait par tsc (journal INTEGRATION-4 § 5) ;
// ce test vérifie la déclaration et la forme réelle d'un résultat.
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { FinessEhpad, FinessResult } from './types.ts';
import { finessEhpadNearby } from './finess.ts';

const lire = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

Deno.test('INTEGRATION-4 B5 — types.ts exporte FinessResult et FinessEhpad, importés par finess.ts', () => {
  const types = lire('./types.ts');
  na.match(types, /export interface FinessEhpad \{/);
  na.match(types, /export interface FinessResult \{/);
  na.match(lire('./finess.ts'), /import type \{ FinessResult, FinessEhpad \} from "\.\/types\.ts";/);
});

Deno.test('INTEGRATION-4 B5 — un résultat réel a la forme déclarée (paramètres invalides : aucun réseau, aucun cache)', async () => {
  const r: FinessResult = await finessEhpadNearby(null as unknown as Parameters<typeof finessEhpadNearby>[0], { lat: Number.NaN, lon: 2, radius_m: 1000 });
  const attendu: FinessResult = { provider: 'finess', source: 'api', coverage: 'error', reason: 'Paramètres invalides (lat/lon/radius_m)', radius_m: 1000, count: 0, nearest: null, items: [] };
  na.deepEqual(r, attendu);
  const e: FinessEhpad = { name: 'EHPAD', lat: 43.4, lon: -1.5, address: '1 rue, Bayonne', distance_m: 120 };
  na.equal(e.finess, undefined);
});
