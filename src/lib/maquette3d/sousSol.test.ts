// src/lib/maquette3d/sousSol.test.ts — VISITE-NUIT-1 (12/12/2026)
// Sous-sols (niveau < 0) : le rez-de-chaussée reste le niveau 0 pour le jardin, la pose sur la parcelle, les balcons et
// le cadrage ; un sous-sol plus grand que la maison ne crée ni toit, ni terrasse, ni acrotère au rez-de-chaussée.
// node --import ./scripts/crochets-tests.mjs --test src/lib/maquette3d/sousSol.test.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { proposerBalcons } from "./architecture.ts";
import { CATALOGUE_INTEGRE } from "./catalogue.ts";
import { EXTERIEUR_DEFAUT, cadreNiveauxVisibles, cadresToit, toucheBatiment, zoneCadree } from "./exterieur.ts";
import { lireMaquette, niveauRez, type Maquette, type Pt } from "./modele.ts";
import { centreBatiment, partHorsParcelle } from "./parcelle.ts";
import { empriseRdc } from "./placementParcelle.ts";
import { accesTerrasses, etatPartiesBasses, toitsBas } from "./toitsNiveaux.ts";

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Cave de 16 × 14 m sous une maison R+1 de 12 × 10 m ; baie au rez-de-chaussée, porte-fenêtre à l'étage. */
function maisonSurSousSol(): Maquette {
  const r = lireMaquette({
    format: "mimmozia.maquette-3d", version: 1, titre: "Sous-sol",
    niveaux: [
      { niveau: -1, libelle: "Sous-sol", altitude_m: -2.8, hauteur_m: 2.5 },
      { niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.7 },
      { niveau: 1, libelle: "R+1", altitude_m: 2.95, hauteur_m: 2.6 },
    ],
    pieces: [
      { id: "cave", titre: "Cave", fonction: "cave", niveau: -1, polygone_m: rect(-2, -2, 14, 12) },
      { id: "sej", titre: "Séjour", fonction: "sejour", niveau: 0, polygone_m: rect(0, 0, 12, 10) },
      { id: "ch", titre: "Chambre", fonction: "chambre", niveau: 1, polygone_m: rect(0, 0, 12, 10) },
    ],
    ouvertures: [
      { niveau: 0, type: "baie", a: [2, 0], b: [4, 0] },
      { niveau: -1, type: "baie", a: [0, -2], b: [3, -2] },
      { niveau: 1, type: "baie", a: [6, 0], b: [8, 0] },
    ],
    escaliers: [], meubles: [],
  });
  assert.ok(r.ok);
  return r.maquette;
}

describe("sous-sols — VISITE-NUIT-1", () => {
  it("niveauRez : le plus bas des niveaux hors sol ; sans niveau hors sol, le plus bas", () => {
    assert.equal(niveauRez([{ niveau: -2 }, { niveau: -1 }, { niveau: 0 }, { niveau: 1 }]), 0);
    assert.equal(niveauRez([{ niveau: 1 }, { niveau: 2 }]), 1);
    assert.equal(niveauRez([{ niveau: -2 }, { niveau: -1 }]), -2);
    assert.equal(niveauRez([]), 0);
  });

  it("cave plus grande que la maison : ni terrasse, ni appentis, ni acrotère au rez-de-chaussée ; toit sur l'étage seul", () => {
    const m = maisonSurSousSol();
    for (const toit of ["plat", "2pans", "4pans"] as const) {
      for (const partiesBasses of ["auto", "terrasse", "appentis"] as const) {
        assert.deepEqual(toitsBas(m, { toit, pente_deg: 35, partiesBasses }), [], `${toit} / ${partiesBasses}`);
        assert.equal(etatPartiesBasses(m, { toit, pente_deg: 35, partiesBasses }).presentes, 0);
      }
    }
    const toits = cadresToit(m);
    assert.ok(toits.length >= 1 && toits.every((c) => c.niveau === 1), JSON.stringify(toits.map((c) => c.niveau)));
    assert.equal(accesTerrasses(m, toitsBas(m, { toit: "plat", pente_deg: 35 })).acces.length, 0);
  });

  it("jardin, pose sur la parcelle et balcons : le rez-de-chaussée est le niveau 0, pas la cave", () => {
    const m = maisonSurSousSol();
    assert.deepEqual(empriseRdc(m), rect(0, 0, 12, 10));
    assert.deepEqual(centreBatiment(m), [6, 5]);
    // Un élément de jardin peut se poser au-dessus de la cave, hors de la maison ; pas sur la maison.
    assert.equal(toucheBatiment(m, { x0: 12.5, y0: 10.5, x1: 13.5, y1: 11.5 }), false);
    assert.equal(toucheBatiment(m, { x0: 5, y0: 4, x1: 6, y1: 5 }), true);
    // Parcelle qui contient la maison mais pas toute la cave : rien hors parcelle.
    assert.equal(partHorsParcelle(m, rect(-0.5, -0.5, 12.5, 10.5)), 0);
    // Balcon devant la porte-fenêtre de l'étage seulement (ni au rez-de-chaussée, ni à la cave).
    const b = proposerBalcons(m, [], CATALOGUE_INTEGRE);
    assert.equal(b.poses, 1);
    assert.ok(b.meubles.every((x) => x.niveau === 1), JSON.stringify(b.meubles.map((x) => x.niveau)));
  });

  it("cadrage : vu du rez-de-chaussée ou de l'étage, la cave ne compte pas ; vue du sous-sol : la cave", () => {
    const m = maisonSurSousSol();
    assert.deepEqual(cadreNiveauxVisibles(m, 0), [0, 0, 12, 10]);
    assert.deepEqual(cadreNiveauxVisibles(m, 1), [0, 0, 12, 10]);
    assert.deepEqual(cadreNiveauxVisibles(m, -1), [-2, -2, 14, 12]);
    assert.deepEqual(zoneCadree(m, { ...EXTERIEUR_DEFAUT, parcelle: null, terrain: "aucun" }, 0, true), [0, 0, 12, 10]);
  });
});
