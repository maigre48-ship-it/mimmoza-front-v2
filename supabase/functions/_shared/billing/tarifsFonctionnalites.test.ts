// supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts
// CORRECTIFS-PROD (02/12/2026) — façade IA débitée au prix AFFICHÉ selon la qualité ; tarifs serveur = catalogue unique.
// Node : node --experimental-transform-types --no-warnings --test supabase/functions/_shared/billing/tarifsFonctionnalites.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ACTES_JETONS } from './catalogue.ts';
import { TARIFS, tarifFacade } from './tarifsFonctionnalites.ts';
import { ACTION_COSTS, facadeCost } from '../../../../src/lib/billing/actionCosts.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const lire = (p: string) => sansCR(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('façade : débit = prix affiché pour chaque qualité (10 / 20 / 40)', () => {
  for (const q of ['low', 'medium', 'high'] as const) {
    assert.equal(tarifFacade(q), facadeCost(q), `qualité ${q} : serveur = affichage`);
    assert.equal(tarifFacade(q), ACTES_JETONS[`facade_${q}`]);
  }
  assert.deepEqual([tarifFacade('low'), tarifFacade('medium'), tarifFacade('high')], [10, 20, 40]);
});

test('façade : qualité inconnue, « auto » ou absente → tarif le plus élevé (jamais moins cher)', () => {
  for (const q of ['auto', undefined, null, '', 'LOW', 'ultra', 5]) assert.equal(tarifFacade(q), 40, String(q));
});

test('serveur : chaque tarif nommé = catalogue = affichage front (ACTION_COSTS)', () => {
  for (const [k, v] of Object.entries(TARIFS)) {
    assert.equal(v, (ACTES_JETONS as Record<string, number>)[k], `${k} : catalogue`);
    assert.equal(v, (ACTION_COSTS as Record<string, number>)[k], `${k} : affichage`);
  }
  assert.equal('facade_ia' in TARIFS, false);
  assert.equal(Object.keys(TARIFS).some((k) => k.startsWith('rehab_')), false);
});

test('facade-ai-render : débit par tarifFacade (catalogue), plus de table locale', () => {
  const src = lire('../../facade-ai-render/index.ts');
  assert.ok(src.includes('  tarifFacade,\n  verifierSolde,\n} from "../_shared/billing/featureBilling.ts";'), 'import de tarifFacade');
  assert.match(src, /const coutJetons = tarifFacade\(quality\);/);
  assert.doesNotMatch(src, /const TARIF_FACADE/);
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /\{ low: 10, medium: 20, high: 40 \}/);
  // Le débit et la vérification du solde utilisent le MÊME montant.
  assert.match(src, /montant: coutJetons,/);
  assert.match(src, /await verifierSolde\(user\.id, coutJetons\);/);
});
