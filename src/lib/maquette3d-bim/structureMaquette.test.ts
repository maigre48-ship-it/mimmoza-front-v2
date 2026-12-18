// M09-M11-BIM-1 — prédimensionnement indicatif (trame, épaisseurs, descente de charges) sur une maquette SYNTHÉTIQUE,
// valeurs recalculées à la main dans le test. Jamais une note de calcul : chaque hypothèse porte sa source.
import assert from "node:assert/strict";
import test from "node:test";
import { HYPOTHESES_PREDIM, MENTION_BET_STRUCTURE, PORTEE_DALLE_COURANTE_MAX_M, predimensionner } from "./structureMaquette.ts";
import { MAQUETTE_SYNTHETIQUE_BIM1 as M } from "./__fixtures__/maquetteSynthetiqueBim1.ts";

test("hypothèses : toutes sourcées (norme citée par son nom ou « dire d'expert »), mention bureau d'études structure", () => {
  for (const h of HYPOTHESES_PREDIM) assert.match(h.source, /Eurocode|NF |dire d.expert|hypothèse/, h.cle);
  assert.match(MENTION_BET_STRUCTURE, /bureau d'études structure/);
  assert.match(MENTION_BET_STRUCTURE, /pas une note de calcul/);
});

test("plot synthétique 18 × 12 m, deux refends : trame, portée déterminante, dalle L/25, appui intermédiaire conseillé", () => {
  const s = predimensionner(M);
  assert.equal(s.batiments.length, 1);
  const b = s.batiments[0];
  assert.equal(b.nom, "Bâtiment A");
  assert.equal(b.niveaux, 2);
  // Lignes porteuses (contour de dalle −0,15 → 18,15 ; refends à 6 et 9 m ; la cloison ne porte pas).
  assert.deepEqual(b.portees_m, { sens_long: [6.15, 3, 9.15], sens_court: [12.3] });
  assert.equal(b.portee_dalle_m, 9.15);
  assert.equal(b.dalle_m, 0.37); // 9,15 / 25 = 0,366 → 37 cm
  assert.ok(b.portee_dalle_m > PORTEE_DALLE_COURANTE_MAX_M);
  assert.deepEqual(b.appui_intermediaire, { conseille: true, dalle_avec_appui_m: 0.2 }); // 4,575 / 25 = 0,18 → minimum 20 cm
  assert.equal(b.longueur_voiles_rdc_m, 84); // 60 m de façades + 2 × 12 m de refends
});

test("descente de charges : recalcul à la main (G, Q, cumul ELS = G + Q, ELU = 1,35 G + 1,5 Q), semelle indicative", () => {
  const b = predimensionner(M).batiments[0];
  const S0 = 18.3 * 12.3, S1 = S0 - 2 * 4; // trémie de 2 × 4 m au R+1
  const voiles = (h: number) => (60 * 0.18 + 24 * 0.2) * h * 25;
  const g1 = S1 * (0.37 * 25 + 2) + voiles(2.5 + 0.37) + S1 * (0.37 * 25 + 2), q1 = S1 * 1.5 + S1 * 1;
  const g0 = S0 * (0.37 * 25 + 2) + voiles(2.7), q0 = S0 * 1.5;
  assert.deepEqual(b.charges.map((c) => [c.niveau, c.surface_m2, c.g_kn, c.q_kn]), [[0, Math.round(S0), Math.round(g0), Math.round(q0)], [1, Math.round(S1), Math.round(g1), Math.round(q1)]]);
  assert.equal(b.charges[1].cumul_els_kn, Math.round(g1 + q1));
  assert.equal(b.fondation.charge_els_kn, Math.round(g0 + g1 + q0 + q1));
  assert.equal(b.fondation.charge_elu_kn, Math.round(1.35 * (g0 + g1) + 1.5 * (q0 + q1)));
  const q = (g0 + g1 + q0 + q1) / 84;
  assert.equal(b.fondation.lineique_els_kn_m, Math.round(q));
  assert.equal(b.fondation.largeur_semelle_m, Math.max(0.5, Math.ceil((q / 200) * 20) / 20));
});

test("sans dalle au rez-de-chaussée : aucun bâtiment, raison dite ; sans niveau : rien", () => {
  assert.equal(predimensionner({ ...M, dalles: [] }).batiments.length, 0);
  assert.match(predimensionner({ ...M, dalles: [] }).constats[0], /aucune dalle/);
  assert.equal(predimensionner({ ...M, niveaux: [] }).batiments.length, 0);
});
