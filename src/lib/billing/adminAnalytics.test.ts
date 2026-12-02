// src/lib/billing/adminAnalytics.test.ts
// INTEGRATION-4 — B3 (QUALITE-1 § 4) : adminAnalytics.ts appelait require("./catalog") dans du code navigateur (module
// ESM servi par Vite) → « ReferenceError: require is not defined » dès qu'un abonnement actif non admin existait (MRR).
// Correctif : import statique de getPlanEntry. adminAnalytics.ts importe le client Supabase (alias Vite « @/ ») : le test
// lit le source et vérifie la fonction utilisée par le calcul du MRR.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { getPlanEntry } from './catalog.ts';

const source = readFileSync(new URL('./adminAnalytics.ts', import.meta.url), 'utf8');

test('B3 — plus aucun require() dans adminAnalytics.ts ; getPlanEntry importé statiquement', () => {
  assert.doesNotMatch(source, /^(?!\s*\/\/).*\brequire\s*\(/m, "aucun require() hors commentaire");
  assert.match(source, /^import \{ getPlanEntry \} from "\.\/catalog";\r?$/m);
  assert.match(source, /activeSubs\.reduce\(\(sum, p\) => sum \+ getPlanEntry\(p\.plan_code\)\.monthly_price_cents, 0\)/);
});

test('B3 — getPlanEntry rend un prix mensuel numérique pour chaque formule (et free pour un code inconnu)', () => {
  for (const code of ['free', 'basique', 'avance', 'pro', null, undefined, 'inconnu']) {
    const e = getPlanEntry(code as never);
    assert.equal(typeof e.monthly_price_cents, 'number', String(code));
  }
  assert.equal(getPlanEntry(null).code, 'free');
});
