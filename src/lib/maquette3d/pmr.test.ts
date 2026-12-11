// src/lib/maquette3d/pmr.test.ts
// Repère PMR : cercle de 1,50 m libre dans les WC et salles de bains, lavabo suspendu toléré, pièce trop étroite dite.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cerclesPMR, estPiecePMR } from "./pmr.ts";
import { CATALOGUE_INTEGRE } from "./catalogue.ts";
import { amenagerAutomatiquement } from "./amenagementAuto.ts";
import { lireMaquette, type Maquette, type MeublePlace, type PieceMaquette } from "./modele.ts";

const R = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const piece = (id: string, titre: string, poly: [number, number][]): PieceMaquette => ({ id, titre, fonction: "", niveau: 0, surface_m2: 0, polygone_m: poly });
const m = (pieces: PieceMaquette[]): Pick<Maquette, "pieces" | "murs"> => ({ pieces, murs: [{ niveau: 0, a: [0, 0], b: [1, 0], epaisseur_m: 0.2, nature: "facade" }] });
const meuble = (id: string, catalogue: string, x: number, y: number, r = 0): MeublePlace => ({ id, catalogue, niveau: 0, x, y, rotation_deg: r });

describe("repère PMR (cercle de 1,50 m)", () => {
  it("ne concerne que les WC et salles de bains / d'eau", () => {
    assert.ok(estPiecePMR({ titre: "WC", fonction: "" }));
    assert.ok(estPiecePMR({ titre: "Salle d'eau", fonction: "" }));
    assert.ok(estPiecePMR({ titre: "SDB", fonction: "" }));
    assert.ok(!estPiecePMR({ titre: "Séjour", fonction: "" }));
  });

  it("salle de bains de 2 × 2,5 m vide : conforme ; WC de 1,40 m de large : trop étroit", () => {
    const c = cerclesPMR(m([piece("sdb", "Salle de bains", R(0, 0, 2, 2.5)), piece("wc", "WC", R(3, 0, 4.4, 3))]), [], CATALOGUE_INTEGRE);
    assert.equal(c.length, 2);
    assert.ok(c[0].ok);
    assert.ok(!c[1].ok);
    assert.match(c[1].raison ?? "", /trop étroite.*1,36 m/);
  });

  it("une baignoire au milieu gêne, une vasque suspendue non", () => {
    const pieces = [piece("sdb", "Salle de bains", R(0, 0, 2, 2.5))];
    const gene = cerclesPMR(m(pieces), [meuble("b", "baignoire", 1, 1.25)], CATALOGUE_INTEGRE);
    assert.ok(!gene[0].ok);
    assert.match(gene[0].raison ?? "", /équipements/);
    const vasque = cerclesPMR(m(pieces), [meuble("v", "vasque", 1, 0.25, 180)], CATALOGUE_INTEGRE);
    assert.ok(vasque[0].ok);
  });

  it("« Meubler » garde le cercle libre quand la pièce le permet, et pose un lave-mains au WC", () => {
    const brut = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8"));
    const lu = lireMaquette(brut);
    assert.ok(lu.ok);
    if (!lu.ok) return;
    // Salle de bains agrandie à 3 × 3 m pour l'essai.
    const maq: Maquette = { ...lu.maquette, pieces: [...lu.maquette.pieces.filter((p) => p.niveau === 0 && p.titre !== "Salle de bains"), piece("sdb3", "Salle de bains", R(20, 0, 23, 3))], niveaux: lu.maquette.niveaux.filter((n) => n.niveau === 0), escaliers: [] };
    const r = amenagerAutomatiquement(maq, [], CATALOGUE_INTEGRE);
    const sdb = cerclesPMR(maq, r.meubles, CATALOGUE_INTEGRE).find((c) => c.piece === "sdb3");
    assert.ok(sdb?.ok, sdb?.raison ?? "");
    const wc = maq.pieces.find((p) => p.titre === "WC")!;
    assert.ok(r.meubles.some((x) => x.catalogue === "lave-main" && x.x > wc.polygone_m[0][0] - 0.01 && x.x < 1.4 + 0.01));
  });
});
