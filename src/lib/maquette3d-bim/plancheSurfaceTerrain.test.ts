// SURFACE-TERRAIN-1 — plan de masse : option `terrainReference` (interrupteur COPILOT_SURFACE_TERRAIN_UNIQUE, éteint :
// l'appelant ne passe rien). node --test. Bout-en-bout (M19, PDF) : supabase/functions/copilot-chat/agent/surface-terrain-1.test.ts.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planMasseSvg } from "./plancheSvg.ts";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";

describe("SURFACE-TERRAIN-1 — cartouche du plan de masse", () => {
  const r = proposerPlan(ENTREE_ASCAIN);
  if (!r.ok) throw new Error(r.erreur);
  const m = r.maquette;

  it("option absente : planche d'avant (« Terrain » mesuré sur le contour, % sur lui)", () => {
    const svg = planMasseSvg(m, { titre: "Essai", date: "2026-12-28" }).svg;
    assert.match(svg, /Terrain [\d,]+ m² ; emprise des bâtiments [\d,]+ m² \([\d,]+ %\)/);
    assert.ok(!svg.includes("contenance cadastrale"));
  });

  it("option : surface de référence et % sur elle ; note d'écart sur sa propre ligne, seulement si donnée", () => {
    const sans = planMasseSvg(m, { titre: "Essai", date: "2026-12-28", terrainReference: { m2: 2000, libelle: "contenance cadastrale", note: null } }).svg;
    const emprise = Number(/emprise des bâtiments ([\d,]+) m²/.exec(sans)![1].replace(",", "."));
    const pct = (Math.round((emprise / 2000) * 1000) / 10).toFixed(1).replace(".", ",");
    assert.ok(sans.includes(`Terrain 2000,0 m² (contenance cadastrale) ; emprise des bâtiments ${/emprise des bâtiments ([\d,]+ m²)/.exec(sans)![1]} (${pct} % du terrain)`));
    assert.ok(!sans.includes("mesurée sur le plan"));
    const avec = planMasseSvg(m, { titre: "Essai", date: "2026-12-28", terrainReference: { m2: 2000, libelle: "contenance cadastrale", note: "surface mesurée sur le plan : 2 349 m², écart de 17,5 % avec la contenance cadastrale" } }).svg;
    assert.ok(avec.includes("Surface mesurée sur le plan : 2 349 m², écart de 17,5 % avec la contenance cadastrale"));
  });
});
