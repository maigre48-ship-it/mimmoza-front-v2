// src/lib/maquette3d/finitions.test.ts
// Finitions (sols et murs) : catalogue, lecture défensive, application pièce / étage / logement, retour d'origine.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MURS, SOLS, appliquerFinition, cleFinitions, lireFinitions, murParId, parFamille, solParId } from "./finitions.ts";
import { FORMAT_MAQUETTE, lireMaquette } from "./modele.ts";

describe("finitions des sols et des murs", () => {
  it("catalogue : identifiants uniques, teintes valides, modules positifs", () => {
    for (const liste of [SOLS, MURS]) {
      const ids = liste.map((x) => x.id);
      assert.equal(new Set(ids).size, ids.length);
      for (const x of liste) {
        assert.match(x.teinte, /^#[0-9a-f]{6}$/i);
        assert.ok(x.module_m > 0);
      }
    }
    assert.ok(SOLS.length >= 12 && MURS.length >= 12);
    assert.deepEqual(parFamille(SOLS).map(([f]) => f), ["Parquet", "Carrelage", "Pierre et béton", "Moquette"]);
    assert.equal(solParId("beton-cire")?.nom, "Béton ciré");
    assert.equal(murParId("inconnu"), undefined);
  });

  it("lecture : ne garde que les finitions connues, rien d'autre", () => {
    const f = lireFinitions({
      sejour: { sol: "parquet-chene", murs: "sauge" },
      chambre: { sol: "rien", murs: "bleu-nuit" },
      wc: { sol: 3 },
      __proto__: { sol: "parquet-chene" },
    });
    assert.deepEqual(f, { sejour: { sol: "parquet-chene", murs: "sauge" }, chambre: { murs: "bleu-nuit" } });
    assert.deepEqual(lireFinitions(null), {});
    assert.deepEqual(lireFinitions([1, 2]), {});
  });

  it("application à plusieurs pièces et retour d'origine", () => {
    let f = appliquerFinition({}, ["a", "b"], "sol", "beton-cire");
    f = appliquerFinition(f, ["a"], "murs", "anthracite");
    assert.deepEqual(f, { a: { sol: "beton-cire", murs: "anthracite" }, b: { sol: "beton-cire" } });
    f = appliquerFinition(f, ["b"], "sol", null);
    assert.deepEqual(f, { a: { sol: "beton-cire", murs: "anthracite" } });
    f = appliquerFinition(f, ["a"], "murs", null);
    assert.deepEqual(f, { a: { sol: "beton-cire" } });
    assert.equal(cleFinitions("demo"), "mimmoza.maquette3d.finitions.v1.demo");
  });

  it("une maquette publiée peut porter ses finitions", () => {
    const lu = lireMaquette({
      format: FORMAT_MAQUETTE, version: 1,
      pieces: [{ id: "s", titre: "Séjour", niveau: 0, polygone_m: [[0, 0], [4, 0], [4, 3], [0, 3]] }],
      finitions: { s: { sol: "marbre-blanc", murs: "brique" }, x: { sol: "faux" } },
    });
    assert.ok(lu.ok);
    assert.deepEqual(lu.ok && lu.maquette.finitions, { s: { sol: "marbre-blanc", murs: "brique" } });
  });
});
