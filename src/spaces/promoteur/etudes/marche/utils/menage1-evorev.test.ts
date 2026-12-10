// src/spaces/promoteur/etudes/marche/utils/menage1-evorev.test.ts — MENAGE-1
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/etudes/marche/utils/menage1-evorev.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evolutionAnnuelleDepuisTotal5ans } from "./evolutionPopulation5ans";
import { signalEvolutionRevenu } from "./evolutionRevenu5ans";

test("revenu : valeurs non calculables → null (aucun point, aucune note)", () => {
  for (const v of [null, undefined, Number.NaN, Infinity, -Infinity, -100, -150, "3" as unknown as number]) {
    assert.equal(signalEvolutionRevenu(v), null, String(v));
  }
});

test("revenu : paliers annuels inchangés (> 2 %/an, > 0, < 0), appliqués à l'équivalent annuel composé", () => {
  // Seuil haut : 1,02^5 − 1 = +10,40808 % sur 5 ans.
  const seuil = (Math.pow(1.02, 5) - 1) * 100;
  assert.ok(Math.abs((evolutionAnnuelleDepuisTotal5ans(seuil) as number) - 2) < 1e-9);
  assert.deepEqual(signalEvolutionRevenu(12), { points: 2, note: `revenus +${evolutionAnnuelleDepuisTotal5ans(12)!.toFixed(1)}%/an (+12.0% sur 5 ans)` });
  assert.deepEqual(signalEvolutionRevenu(10.5), { points: 2, note: "revenus +2.0%/an (+10.5% sur 5 ans)" });
  assert.deepEqual(signalEvolutionRevenu(10.4), { points: 1, note: null });
  assert.deepEqual(signalEvolutionRevenu(0.1), { points: 1, note: null });
  assert.deepEqual(signalEvolutionRevenu(0), { points: 0, note: null });
  // Le signe ne change pas avec la conversion : toute baisse reste « revenus en baisse », −1.
  assert.deepEqual(signalEvolutionRevenu(-0.1), { points: -1, note: "revenus en baisse" });
  assert.deepEqual(signalEvolutionRevenu(-12), { points: -1, note: "revenus en baisse" });
});

test("le défaut corrigé : +6 % de revenu sur 5 ans n'est plus lu « +6 %/an, forte hausse »", () => {
  // Avant : evoRev > 2 → +2 points et « revenus +6.0%/an ». C'est ≈ +1,17 %/an : hausse modérée.
  assert.deepEqual(signalEvolutionRevenu(6), { points: 1, note: null });
  assert.deepEqual(signalEvolutionRevenu(2.5), { points: 1, note: null });
});

const page = readFileSync(new URL("../MarchePage.tsx", import.meta.url), "utf8");

test("MarchePage : getEconomicMomentumV2 passe par signalEvolutionRevenu, plus de comparaison directe de evoRev", () => {
  assert.match(page, /import \{ signalEvolutionRevenu \} from "\.\/utils\/evolutionRevenu5ans";/);
  const debut = page.indexOf("function getEconomicMomentumV2(");
  const fin = page.indexOf("interface NarrativeParamsV2", debut);
  assert.ok(debut > 0 && fin > debut);
  const corps = page.slice(debut, fin);
  assert.match(corps, /const evoRev  = insee\.evolution_revenu_5y;/);
  assert.match(corps, /const signalRev = signalEvolutionRevenu\(evoRev\);/);
  assert.match(corps, /score \+= signalRev\.points;/);
  assert.doesNotMatch(corps, /evoRev\s*[<>]/);
  assert.doesNotMatch(corps, /evoRev\.toFixed/);
  // hasData garde evoRev (une commune avec le seul revenu reste calculable).
  assert.match(corps, /const hasData = evoPop != null \|\| evoRev != null \|\| evoChom != null;/);
  assert.equal((page.match(/evolution_revenu_5y/g) ?? []).length, 2, "déclaration, dynamique");
});
