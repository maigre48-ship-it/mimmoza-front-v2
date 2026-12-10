// src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts — MARCHE-EVOPOP-1
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/promoteur/etudes/marche/utils/marche-evopop.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ANNEES_EVOLUTION_POPULATION,
  evolutionAnnuelleDepuisTotal5ans,
  signalEvolutionPopulation,
} from "./evolutionPopulation5ans";

const proche = (a: number | null, b: number, eps = 1e-9) => {
  assert.notEqual(a, null);
  assert.ok(Math.abs((a as number) - b) < eps, `${a} ≠ ${b}`);
};

test("équivalent annuel composé d'une évolution totale sur 5 ans", () => {
  assert.equal(ANNEES_EVOLUTION_POPULATION, 5);
  proche(evolutionAnnuelleDepuisTotal5ans(0), 0);
  proche(evolutionAnnuelleDepuisTotal5ans(5.1010050100), 1, 1e-6);         // 1,01^5 = 1,0510100501
  proche(evolutionAnnuelleDepuisTotal5ans(-2.4751246878), -0.5, 1e-6);      // 0,995^5 = 0,9752487531
  proche(evolutionAnnuelleDepuisTotal5ans(10), (Math.pow(1.1, 0.2) - 1) * 100);
  // Aller-retour : composer 5 fois l'équivalent annuel redonne le total.
  for (const t of [-20, -3.3, -0.4, 0.7, 2.3, 8, 25]) {
    const a = evolutionAnnuelleDepuisTotal5ans(t) as number;
    proche((Math.pow(1 + a / 100, 5) - 1) * 100, t, 1e-9);
    assert.ok(Math.abs(a) < Math.abs(t), "l'équivalent annuel est plus petit en valeur absolue que le total");
  }
});

test("valeurs non calculables : null (aucun point, aucune note)", () => {
  for (const v of [null, undefined, Number.NaN, Infinity, -Infinity, -100, -150, "3" as unknown as number]) {
    assert.equal(evolutionAnnuelleDepuisTotal5ans(v), null, String(v));
    assert.equal(signalEvolutionPopulation(v), null, String(v));
  }
});

test("paliers annuels inchangés, appliqués à l'équivalent annuel", () => {
  // > +5,10 % sur 5 ans ⇔ > 1 %/an : +2 et une note qui dit les deux unités.
  assert.deepEqual(signalEvolutionPopulation(6), { points: 2, note: "pop. +1.2%/an (+6.0% sur 5 ans)" });
  assert.deepEqual(signalEvolutionPopulation(12.3), { points: 2, note: `pop. +${evolutionAnnuelleDepuisTotal5ans(12.3)!.toFixed(1)}%/an (+12.3% sur 5 ans)` });
  // Entre 0 et +5,10 % sur 5 ans : +1, pas de note.
  assert.deepEqual(signalEvolutionPopulation(5), { points: 1, note: null });
  assert.deepEqual(signalEvolutionPopulation(0.1), { points: 1, note: null });
  // 0 et entre −2,48 % et 0 : 0 point.
  assert.deepEqual(signalEvolutionPopulation(0), { points: 0, note: null });
  assert.deepEqual(signalEvolutionPopulation(-2.4), { points: 0, note: null });
  // < −2,48 % sur 5 ans ⇔ < −0,5 %/an : −2 et une note.
  assert.deepEqual(signalEvolutionPopulation(-2.5), { points: -2, note: "pop. -0.5%/an (-2.5% sur 5 ans)" });
  assert.deepEqual(signalEvolutionPopulation(-7), { points: -2, note: `pop. ${evolutionAnnuelleDepuisTotal5ans(-7)!.toFixed(1)}%/an (-7.0% sur 5 ans)` });
});

test("le défaut corrigé : +2,3 % sur 5 ans n'est plus lu « +2,3 %/an, dynamique »", () => {
  // Avant : evoPop > 1 → +2 points et la note « pop. +2.3%/an ». C'est +0,46 %/an.
  const s = signalEvolutionPopulation(2.3);
  assert.deepEqual(s, { points: 1, note: null });
  // −1,5 % sur 5 ans était « pop. -1.5%/an » (−2 points) ; c'est −0,3 %/an : modéré.
  assert.deepEqual(signalEvolutionPopulation(-1.5), { points: 0, note: null });
});

const page = readFileSync(new URL("../MarchePage.tsx", import.meta.url), "utf8");

test("MarchePage : getEconomicMomentumV2 passe par signalEvolutionPopulation", () => {
  assert.match(page, /import \{ signalEvolutionPopulation \} from "\.\/utils\/evolutionPopulation5ans";/);
  const debut = page.indexOf("function getEconomicMomentumV2(");
  const fin = page.indexOf("interface NarrativeParamsV2", debut);
  assert.ok(debut > 0 && fin > debut);
  const corps = page.slice(debut, fin);
  assert.match(corps, /const evoPop {2}= insee\.evolution_population_5y;/);
  assert.match(corps, /const signalPop = signalEvolutionPopulation\(evoPop\);/);
  assert.match(corps, /score \+= signalPop\.points;/);
  // Plus aucune comparaison directe de la valeur sur 5 ans à un seuil annuel.
  assert.doesNotMatch(corps, /evoPop\s*[<>]/);
  assert.doesNotMatch(corps, /evoPop\.toFixed/);
});

test("MarchePage : l'indicateur affiché reste le total sur 5 ans, sans conversion", () => {
  assert.match(page, /\{ label: "Évo\. pop\. 5 ans",\s+qv: qv\(insee\?\.evolution_population_5y, \(n\) => formatPercent\(n, true\)\) \},/);
  assert.equal((page.match(/evolution_population_5y/g) ?? []).length, 3, "déclaration, dynamique, indicateur");
});
