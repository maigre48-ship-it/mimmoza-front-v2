// INTÉGRATION 14 — libellé du budget travaux du contexte, cas par cas selon D-MB2 (jamais « HT » sur un montant avec TVA).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/copilot-chat/integration14-budget-travaux.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lignesBudgetTravaux } from './agent/budget-travaux.ts';

/** Une ligne qui affiche un montant TTC ne doit pas se dire « HT » pour ce montant. */
const sansHtSurTtc = (l: string) => !(/TTC/.test(l) && /retenu au bilan.*HT/.test(l.replace(/travaux TTC/, '')));

test('revente EXONÉRÉE : montant saisi HT, puis montant retenu au bilan TTC (× 1,20 [H]) dit « travaux TTC, revente exonérée »', () => {
  const l = lignesBudgetTravaux(40_000, 'exoneree');
  assert.deepEqual(l.length, 2);
  assert.match(l[0], /^- Budget travaux saisi HT : 40\s000 €$/);
  assert.match(l[1], /^- Budget travaux retenu au bilan \(travaux TTC, revente exonérée\) : 48\s000 €/);
  assert.match(l[1], /non récupérable/);
  assert.ok(l.every(sansHtSurTtc));
});

test('revente soumise à TVA SUR LA MARGE : budget HT, retenu HT (TVA sur travaux récupérable)', () => {
  const [l] = lignesBudgetTravaux(40_000, 'marge');
  assert.match(l, /^- Budget travaux HT : 40\s000 € — retenu HT au bilan \(revente soumise à TVA sur la marge, TVA sur travaux récupérable\)$/);
  assert.ok(!/TTC/.test(l));
});

test('revente soumise à TVA SUR LE PRIX TOTAL : budget HT, retenu HT', () => {
  const [l] = lignesBudgetTravaux(40_000, 'prix_total');
  assert.match(l, /^- Budget travaux HT : 40\s000 € — retenu HT au bilan \(revente soumise à TVA sur le prix total/);
  assert.ok(!/TTC/.test(l));
});

test('régime inconnu : montant dit « saisi HT » et règle des deux cas, sans choisir', () => {
  for (const r of [undefined, null, 'autre']) {
    const l = lignesBudgetTravaux(12_345.6, r);
    assert.equal(l.length, 1);
    assert.match(l[0], /^- Budget travaux saisi HT : 12\s346 € — régime de TVA de la revente non renseigné : compté TTC .* si la revente est exonérée, HT si elle est soumise à TVA$/);
  }
});

test('copilot-chat et le site : plus de « Budget total TTC » ni « Budget total HT » ; le régime est transmis par le snapshot', () => {
  const idx = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  assert.ok(!idx.includes('Budget total TTC') && !idx.includes('Budget total HT'));
  assert.match(idx, /lines\.push\(\.\.\.lignesBudgetTravaux\(ps\.travaux_budget, ps\.travaux_regime_tva_revente\)\)/);
  const site = readFileSync(new URL('../../../src/spaces/copilot/utils/buildPredictiveSnapshotForCopilot.ts', import.meta.url), 'utf8');
  assert.match(site, /travaux_regime_tva_revente:/);
});
