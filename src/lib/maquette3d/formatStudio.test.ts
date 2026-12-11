// src/lib/maquette3d/formatStudio.test.ts
// Compléments du format exportés par le Studio (branche c2-maquette-3d-export-1) : escalier hélicoïdal, volées avec
// départ/arrivée, trémies des dalles, gaines d'ascenseur, avertissements, nord supposé.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lireMaquette } from "./modele.ts";

const base = {
  format: "mimmozia.maquette-3d", version: 1, titre: "Maison hexagonale",
  repere: { x: "est", y: "nord", altitudes: "sol fini RDC", nord: "supposé (parcelle non géoréférencée)" },
  niveaux: [{ niveau: 0, libelle: "Rez-de-chaussée", altitude_m: 0, hauteur_m: 2.6 }, { niveau: 1, libelle: "R+1", altitude_m: 2.8, hauteur_m: 2.6 }],
  pieces: [
    { id: "a", titre: "Séjour", fonction: "sejour", niveau: 0, surface_m2: 40, polygone_m: [[0, 0], [8, 0], [8, 5], [0, 5]] },
    { id: "b", titre: "Chambre", fonction: "chambre", niveau: 1, surface_m2: 40, polygone_m: [[0, 0], [8, 0], [8, 5], [0, 5]] },
  ],
  dalles: [{ niveau: 1, polygone_m: [[0, 0], [8, 0], [8, 5], [0, 5]], trous_m: [[[5, 1], [7, 1], [7, 3], [5, 3]]] }, { niveau: 1, polygone_m: [[0, 5], [8, 5], [8, 6.2], [0, 6.2]], nature: "balcon" }],
  ouvertures: [],
  escaliers: [
    { niveau: 0, polygone_m: [[5, 1], [7, 1], [7, 3], [5, 3]], montee: [0.92, -0.39], id: "tourelle/v0", forme: "helicoidal", marches: 15, depart_m: 0, arrivee_m: 2.8, centre_m: [6, 2], rayon_m: 0.8 },
    { niveau: 0, polygone_m: [[1, 1], [2, 1], [2, 3], [1, 3]], montee: [0, 1], forme: "droit", marches: 8, depart_m: 0, arrivee_m: 1.482 },
  ],
  gaines: [{ niveau: 0, polygone_m: [[3, 1], [4.6, 1], [4.6, 2.6], [3, 2.6]] }, { niveau: 1, polygone_m: [[3, 1], [4.6, 1], [4.6, 2.6], [3, 2.6]], reservee: true }],
  meubles: [],
  avertissements: ["2 ouverture(s) de moins de 0,30 m écartées", "meubles sans forme : ceiling-light × 7"],
};

describe("format du Studio : compléments", () => {
  it("lit l'hélice, les volées avec palier, les trémies, les gaines, les avertissements et le nord supposé", () => {
    const r = lireMaquette(base);
    assert.ok(r.ok);
    const m = r.maquette;
    const [helice, volee] = m.escaliers;
    assert.equal(helice.forme, "helicoidal");
    assert.deepEqual(helice.centre_m, [6, 2]);
    assert.equal(helice.rayon_m, 0.8);
    assert.equal(helice.marches, 15);
    assert.equal(helice.arrivee_m, 2.8);
    assert.equal(volee.forme, "droit");
    assert.equal(volee.arrivee_m, 1.482);
    assert.equal(m.dalles?.[0].trous_m?.length, 1);
    assert.equal(m.dalles?.[1].nature, "balcon");
    assert.equal(m.gaines?.length, 2);
    assert.equal(m.gaines?.[1].reservee, true);
    assert.equal(m.avertissementsSource?.length, 2);
    assert.match(m.nordSource ?? "", /suppos/);
  });

  it("valeurs aberrantes écartées : rayon nul, arrivée sous le départ, marches hors bornes", () => {
    const r = lireMaquette({
      ...base,
      escaliers: [{ niveau: 0, polygone_m: [[5, 1], [7, 1], [7, 3], [5, 3]], montee: [1, 0], forme: "helicoidal", centre_m: [6, 2], rayon_m: 0, marches: 200, depart_m: 1.5, arrivee_m: 1 }],
    });
    assert.ok(r.ok);
    const e = r.maquette.escaliers[0];
    assert.equal(e.forme, undefined);
    assert.equal(e.marches, undefined);
    assert.equal(e.arrivee_m, undefined);
    assert.equal(e.depart_m, 1.5);
  });

  it("un fichier sans compléments reste lu comme avant", () => {
    const { repere: _r, gaines: _g, avertissements: _a, ...simple } = base;
    const r = lireMaquette({ ...simple, escaliers: [{ niveau: 0, polygone_m: [[1, 1], [2, 1], [2, 3], [1, 3]], montee: [0, 1] }] });
    assert.ok(r.ok);
    assert.equal(r.maquette.gaines, undefined);
    assert.equal(r.maquette.escaliers[0].forme, undefined);
  });
});
