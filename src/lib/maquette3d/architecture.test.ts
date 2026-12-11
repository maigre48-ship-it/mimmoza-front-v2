// src/lib/maquette3d/architecture.test.ts
// Éléments d'architecture : adossés aux façades, balcons devant les portes-fenêtres des étages.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adosser, facadesNiveau, proposerBalcons, rotationVers } from "./architecture.ts";
import { CATALOGUE_INTEGRE } from "./catalogue.ts";
import { lireMaquette, pieceSous, type Maquette } from "./modele.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

describe("architecture", () => {
  it("rotation : face vers le sud = 0, est = 90, nord = 180, ouest = 270", () => {
    assert.equal(rotationVers([0, -1]), 0);
    assert.equal(rotationVers([1, 0]), 90);
    assert.equal(rotationVers([0, 1]), 180);
    assert.equal(rotationVers([-1, 0]), 270);
  });

  it("façades d'un niveau : normales vers le dehors", () => {
    const m = demo();
    const f = facadesNiveau(m, 1);
    assert.ok(f.length >= 4);
    for (const x of f) {
      const mx = (x.a[0] + x.b[0]) / 2 + x.n[0] * (x.demi + 0.3);
      const my = (x.a[1] + x.b[1]) / 2 + x.n[1] * (x.demi + 0.3);
      const p = pieceSous(m, 1, mx, my);
      assert.ok(!p || /terrasse|balcon/i.test(p.titre), "dehors");
    }
  });

  it("adosser : dos sur le nu extérieur de la façade la plus proche, face vers l'extérieur", () => {
    const m = demo();
    // Point au nord de la maison (y > 8) : élément contre la façade nord, tourné vers le nord.
    const a = adosser(m, 0, 5, 10, 1);
    assert.ok(a);
    assert.equal(a.rotation_deg, 180);
    assert.ok(Math.abs(a.y - (8 + 0.11 + 0.5)) < 0.02, `y = ${a.y}`);
    // Point à l'ouest (x < 0).
    const o = adosser(m, 1, -3, 4, 1.2);
    assert.ok(o);
    assert.equal(o.rotation_deg, 270);
    assert.ok(o.x < 0);
  });

  it("balcons proposés devant les baies des étages, pas deux fois", () => {
    const m = demo();
    const r = proposerBalcons(m, m.meubles, CATALOGUE_INTEGRE);
    const balcons = r.meubles.filter((x) => /^balcon/.test(x.catalogue));
    assert.equal(balcons.length, r.poses);
    for (const b of balcons) {
      assert.notEqual(b.niveau, 0, "pas de balcon au rez-de-chaussée");
      assert.equal(pieceSous(m, b.niveau, b.x, b.y), null, "le balcon est dehors");
    }
    const r2 = proposerBalcons(m, r.meubles, CATALOGUE_INTEGRE);
    assert.equal(r2.poses, 0);
  });

  it("sans le balcon du plan, la baie nord de l'étage reçoit un balcon filant tourné vers le nord", () => {
    const d = demo();
    const m: Maquette = { ...d, pieces: d.pieces.filter((p) => !(p.niveau === 1 && /balcon|terrasse/i.test(p.titre))) };
    const r = proposerBalcons(m, [], CATALOGUE_INTEGRE);
    assert.equal(r.poses, 1);
    const b = r.meubles[0];
    assert.equal(b.catalogue, "balcon-filant");
    assert.equal(b.rotation_deg, 180);
    assert.ok(Math.abs(b.x - 7.75) < 0.01 && b.y > 8.5, `${b.x}, ${b.y}`);
  });
});
