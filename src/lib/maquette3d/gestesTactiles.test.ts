// src/lib/maquette3d/gestesTactiles.test.ts — VISITE-MOBILE-1 (11/12/2026)
// node --import ./scripts/crochets-tests.mjs --test src/lib/maquette3d/gestesTactiles.test.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DELAI_DOUBLE_TAPE_MS, ECART_DOUBLE_TAPE_PX, GLISSE_MAX_TAPE_PX, estDoubleTape, estTape } from "./gestesTactiles.ts";

describe("tap et double-tap sur la maquette", () => {
  it("un appui relâché sur place est un tap ; un glissé (rotation) ou un appui long ne l'est pas", () => {
    assert.ok(estTape({ t: 0, x: 100, y: 100 }, { t: 120, x: 104, y: 98 }));
    assert.ok(!estTape({ t: 0, x: 100, y: 100 }, { t: 120, x: 100 + GLISSE_MAX_TAPE_PX + 1, y: 100 }));
    assert.ok(!estTape({ t: 0, x: 100, y: 100 }, { t: 900, x: 100, y: 100 }));
  });

  it("deux taps rapprochés : double-tap", () => {
    assert.ok(estDoubleTape({ t: 1000, x: 200, y: 300 }, { t: 1200, x: 210, y: 305 }));
  });

  it("trop lents, trop éloignés, sans tap précédent ou dans le désordre : pas de double-tap", () => {
    assert.ok(!estDoubleTape(null, { t: 1200, x: 200, y: 300 }));
    assert.ok(!estDoubleTape({ t: 1000, x: 200, y: 300 }, { t: 1000 + DELAI_DOUBLE_TAPE_MS + 1, x: 200, y: 300 }));
    assert.ok(!estDoubleTape({ t: 1000, x: 200, y: 300 }, { t: 1100, x: 200 + ECART_DOUBLE_TAPE_PX + 1, y: 300 }));
    assert.ok(!estDoubleTape({ t: 1000, x: 200, y: 300 }, { t: 1000, x: 200, y: 300 }));
    assert.ok(!estDoubleTape({ t: 1200, x: 200, y: 300 }, { t: 1000, x: 200, y: 300 }));
  });
});
