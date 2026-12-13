// supabase/functions/copilot-chat/agent/finitions-affichage-1-milliers.test.ts
// FINITIONS-AFFICHAGE-1, décision n° 18 (partie 1) — espace des milliers dans les lignes « Règles qui limitent » de M06.
// Mise en forme seulement : aucun nombre ne change de valeur. Aucun réseau, aucun modèle.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { milliersM2 } from './mission-carte-reels.ts';

test('milliersM2 : entiers de 4 chiffres ou plus suivis de « m² »', () => {
  assert.equal(milliersM2("L'emprise bâtie est plafonnée à 4662 m² par la règle « Reculs »"), "L'emprise bâtie est plafonnée à 4 662 m² par la règle « Reculs »");
  assert.equal(milliersM2('→ 913 m² ; → 1484 m² ; 1234567 m²'), '→ 913 m² ; → 1 484 m² ; 1 234 567 m²');
  assert.equal(milliersM2('déjà écrit 4 662 m²'), 'déjà écrit 4 662 m²');
});

test('milliersM2 : rien d’autre ne change (décimales, pourcentages, années, autres unités)', () => {
  for (const t of ['0,1234 m²', '12.3456 m²', '1234,5 m²', 'Emprise au sol 40 % (Article UC 9, p. 28)', 'PLU de 2024', '12000 €', '4662 m', '4662m²', '']) {
    assert.equal(milliersM2(t), t, t);
  }
});
