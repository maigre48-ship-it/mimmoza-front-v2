// src/lib/maquette3d/modele.test.ts
// Maquette 3D « façon Bayut » : lecture du format, murs déduits des pièces, ouvertures,
// garde-corps, niveaux, meubles placés, catalogue de meubles.
// Lancement : npm test (ou node --test avec les crochets du dépôt).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  FORMAT_MAQUETTE, aire, arrondi, centre, cleAmenagement, dansPolygone, libelleCourtNiveau, libelleSurfaceTotale, lireMaquette, lireMeubles,
  maquetteDepuisPieces, normaliserAngle, pieceSous, surfaceHabitable, troncons, usageMaquette, type Maquette,
} from "./modele.ts";
import { CATALOGUE_INTEGRE, FORMAT_CATALOGUE, fusionnerCatalogues, lireCatalogue, rechercherArticles } from "./catalogue.ts";

const R = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function brut(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: FORMAT_MAQUETTE, version: 1, titre: "T2 test",
    pieces: [
      { id: "sejour", titre: "Séjour", fonction: "sejour", niveau: 0, polygone_m: R(0, 0, 5, 4) },
      { id: "chambre", titre: "Chambre", fonction: "chambre", niveau: 0, polygone_m: R(5, 0, 8, 4) },
      { id: "balcon", titre: "Balcon", fonction: "balcon", niveau: 0, polygone_m: R(1, -1.5, 4, 0) },
    ],
    ...extra,
  };
}

function lire(extra: Record<string, unknown> = {}): Maquette {
  const lu = lireMaquette(brut(extra));
  assert.ok(lu.ok, lu.ok ? "" : lu.erreur);
  return lu.maquette;
}

describe("lecture de maquette-3d.json", () => {
  it("refuse un format inconnu ou une maquette sans pièce", () => {
    assert.equal(lireMaquette({ format: "autre", version: 1 }).ok, false);
    assert.equal(lireMaquette({ format: FORMAT_MAQUETTE, version: 2 }).ok, false);
    assert.equal(lireMaquette({ format: FORMAT_MAQUETTE, version: 1, pieces: [] }).ok, false);
  });

  it("calcule les surfaces manquantes et crée les niveaux absents", () => {
    const m = lire();
    assert.equal(m.pieces[0].surface_m2, 20);
    assert.equal(m.niveaux.length, 1);
    assert.equal(m.niveaux[0].altitude_m, 0);
    assert.equal(surfaceHabitable(m), 32); // balcon exclu
  });

  it("écarte les pièces, ouvertures et escaliers invalides avec un avertissement", () => {
    const lu = lireMaquette(brut({
      pieces: [...(brut().pieces as unknown[]), { id: "x", polygone_m: [[0, 0], [1, 1]] }],
      ouvertures: [{ niveau: 0, type: "hublot", a: [0, 0], b: [1, 0] }, { niveau: 0, type: "porte", a: [0, 0], b: [0.1, 0] }],
      escaliers: [{ niveau: 0, polygone_m: R(0, 0, 1, 3), montee: [0, 0] }],
    }));
    assert.ok(lu.ok);
    assert.equal(lu.ok && lu.maquette.pieces.length, 3);
    assert.equal(lu.ok && lu.maquette.ouvertures.length, 0);
    assert.equal(lu.ok && lu.avertissements.length, 4);
  });

  it("garde les niveaux déclarés (maison à étage) et normalise la montée de l'escalier", () => {
    const m = lire({
      pieces: [
        { id: "a", titre: "Séjour", niveau: 0, polygone_m: R(0, 0, 6, 5) },
        { id: "b", titre: "Chambre", niveau: 1, polygone_m: R(0, 0, 6, 5) },
      ],
      niveaux: [{ niveau: 1, altitude_m: 2.9, hauteur_m: 2.6, libelle: "Étage" }],
      escaliers: [{ niveau: 0, polygone_m: R(0, 0, 1, 3), montee: [0, 4] }],
    });
    assert.deepEqual(m.niveaux.map((n) => [n.niveau, n.altitude_m, n.libelle]), [[0, 0, "Rez-de-chaussée"], [1, 2.9, "Étage"]]);
    assert.deepEqual(m.escaliers[0].montee, [0, 1]);
    assert.equal(libelleCourtNiveau(1), "R+1");
    assert.equal(libelleCourtNiveau(0), "RDC");
  });
});

describe("murs déduits des pièces", () => {
  it("une cloison unique entre deux pièces voisines, des façades ailleurs, un garde-corps au balcon", () => {
    const t = troncons(lire(), 0);
    const cloisons = t.filter((x) => !x.exterieur);
    assert.equal(cloisons.length, 1);
    assert.deepEqual([cloisons[0].a, cloisons[0].b].map((p) => p[0]), [5, 5]);
    const gc = t.filter((x) => x.type === "garde_corps");
    assert.equal(gc.length, 3); // les trois bords libres du balcon
    // Le bord du séjour au sud est découpé aux sommets du balcon : 0–1, 1–4 (façade sur balcon), 4–5.
    const sud = t.filter((x) => x.a[1] === 0 && x.b[1] === 0 && x.type === "plein").map((x) => [x.a[0], x.b[0]]);
    assert.deepEqual(sud.sort((u, v) => u[0] - v[0]), [[0, 1], [1, 4], [4, 5], [5, 8]]);
  });

  it("découpe les murs par les ouvertures (porte, fenêtre, baie)", () => {
    const m = lire({
      ouvertures: [
        { niveau: 0, type: "porte", a: [5, 1], b: [5, 2] },
        { niveau: 0, type: "baie", a: [1.5, 0], b: [3.5, 0] },
        { niveau: 0, type: "fenetre", a: [8, 1], b: [8, 3] },
        { niveau: 1, type: "porte", a: [0, 1], b: [0, 2] },
      ],
    });
    const t = troncons(m, 0);
    const types = (pred: (x: (typeof t)[number]) => boolean) => t.filter(pred).map((x) => x.type);
    assert.deepEqual(types((x) => x.a[0] === 5 && x.b[0] === 5), ["plein", "porte", "plein"]);
    assert.ok(types((x) => x.a[1] === 0 && x.b[1] === 0).includes("baie"));
    assert.deepEqual(types((x) => x.a[0] === 8 && x.b[0] === 8), ["plein", "fenetre", "plein"]);
    assert.ok(!types((x) => x.a[0] === 0 && x.b[0] === 0).includes("porte")); // porte d'un autre niveau ignorée
  });

  it("monte une maquette à partir des pièces de la visite interactive", () => {
    const m = maquetteDepuisPieces("T2", [
      { id: "a", titre: "Séjour", fonction: "sejour", niveau: 0, surface_m2: 20, polygone_m: R(0, 0, 5, 4) as [number, number][] },
      { id: "b", titre: "Chambre", fonction: "chambre", niveau: 1, surface_m2: 0, polygone_m: R(0, 0, 3, 4) as [number, number][] },
    ]);
    assert.ok(m);
    assert.equal(m?.source, "visite");
    assert.equal(m?.niveaux.length, 2);
    assert.equal(m?.pieces[1].surface_m2, 12);
    assert.ok((m?.niveaux[1].altitude_m ?? 0) > 2.5);
  });
});

describe("géométrie et meubles", () => {
  it("aire, centre, point dans un polygone, pièce sous un point", () => {
    assert.equal(aire(R(0, 0, 4, 3) as [number, number][]), 12);
    assert.deepEqual(centre(R(0, 0, 4, 2) as [number, number][]), [2, 1]);
    assert.ok(dansPolygone(1, 1, R(0, 0, 4, 2) as [number, number][]));
    assert.ok(!dansPolygone(5, 1, R(0, 0, 4, 2) as [number, number][]));
    assert.equal(pieceSous(lire(), 0, 6, 2)?.id, "chambre");
    assert.equal(pieceSous(lire(), 1, 6, 2), null);
  });

  it("lit une liste de meubles en écartant les doublons et les entrées invalides", () => {
    const l = lireMeubles([
      { id: "m1", catalogue: "lit-160", niveau: 1, x: 1.234, y: -0.001, rotation_deg: -90 },
      { id: "m1", catalogue: "lit-160", x: 0, y: 0 },
      { id: "m2", catalogue: "../hack", x: 0, y: 0 },
      { id: "m3", catalogue: "chaise", x: "1", y: 0 },
    ]);
    assert.equal(l.length, 1);
    assert.deepEqual(l[0], { id: "m1", catalogue: "lit-160", niveau: 1, x: 1.23, y: 0, rotation_deg: 270 });
    assert.equal(normaliserAngle(375), 15);
    assert.equal(arrondi(1.27, 0.05), 1.25);
    assert.equal(cleAmenagement("demo"), "mimmoza.maquette3d.v1.demo");
  });
});

describe("catalogue de meubles", () => {
  it("lit le catalogue du Studio et refuse les modèles hors du dossier de la visite", () => {
    const c = lireCatalogue({
      format: FORMAT_CATALOGUE, version: 1,
      articles: [
        { id: "canape-3p", nom: "Canapé Studio", categorie: "Séjour", forme: "canape", dimensions_m: [2.3, 1, 0.8], glb: "canape.glb", teinte: "#445566" },
        { id: "evier", nom: "Évier", forme: "inconnue", dimensions_m: [1, 1, 1] },
        { id: "lampe", nom: "Lampe", forme: "lampadaire", dimensions_m: [0.4, 0.4, 1.7], glb: "../../secret.glb" },
      ],
    });
    assert.equal(c.length, 2);
    assert.equal(c[0].glb, "canape.glb");
    assert.equal(c[1].glb, undefined);
    assert.equal(c[1].categorie, "Décoration");
    const tout = fusionnerCatalogues(CATALOGUE_INTEGRE, c);
    assert.equal(tout.filter((a) => a.id === "canape-3p").length, 1);
    assert.equal(tout[0].source, "studio");
  });

  it("recherche sans tenir compte des accents ni de la casse", () => {
    assert.ok(rechercherArticles(CATALOGUE_INTEGRE, "refrigerateur", null).length === 1);
    assert.ok(rechercherArticles(CATALOGUE_INTEGRE, "", "Salle de bains").every((a) => a.categorie === "Salle de bains"));
    assert.equal(lireCatalogue({ format: "x" }).length, 0);
  });
});

describe("placement d'un nouveau meuble", () => {
  it("évite les meubles déjà posés et reste dans la pièce", async () => {
    const { emplacementLibre, emprise } = await import("./modele.ts");
    const m = lire();
    const lit = emprise(6.5, 2.4, 1.4, 1.9, 0);
    const [x, y] = emplacementLibre(m.pieces, 0, [lit], 0.85, 0.85, 6.5, 2.4);
    const moi = emprise(x, y, 0.85, 0.85, 0);
    assert.ok(Math.abs(moi.x - lit.x) >= moi.hx + lit.hx || Math.abs(moi.y - lit.y) >= moi.hy + lit.hy);
    assert.equal(pieceSous(m, 0, x, y)?.id, "chambre");
    assert.ok(x - 0.425 >= 5.12 && x + 0.425 <= 7.88 && y - 0.425 >= 0.12 && y + 0.425 <= 3.88);
    // Pièce pleine : on passe à une pièce voisine plutôt que de superposer.
    const plein = emprise(6.5, 2, 2.9, 3.9, 0);
    const [x2, y2] = emplacementLibre(m.pieces, 0, [plein], 0.85, 0.85, 6.5, 2);
    assert.equal(pieceSous(m, 0, x2, y2)?.id, "sejour");
  });
});

describe("libellé du total des surfaces (VISITE-RESTES-1)", () => {
  const p = (titre: string, fonction: string) => ({ titre, fonction });
  it("logement : « habitables », même avec une pièce « bureau »", () => {
    const m = lire();
    assert.equal(usageMaquette(m), "logement");
    assert.equal(libelleSurfaceTotale(m), "habitables");
    assert.equal(libelleSurfaceTotale({ pieces: [p("Séjour", "sejour"), p("Bureau", "bureau")].map((x, i) => ({ ...x, id: `p${i}`, niveau: 0, surface_m2: 10, polygone_m: [] })) }), "habitables");
  });
  it("bureaux : « de surface utile »", () => {
    const pieces = [p("Bureau 1", "bureau"), p("Salle de réunion", ""), p("WC", "wc"), p("Accueil", "")]
      .map((x, i) => ({ ...x, id: `p${i}`, niveau: 0, surface_m2: 20, polygone_m: [] }));
    assert.equal(usageMaquette({ pieces }), "tertiaire");
    assert.equal(libelleSurfaceTotale({ pieces }), "de surface utile");
  });
  it("pièces sans nom reconnu : logement (comportement d'avant)", () => {
    const pieces = [p("Pièce 1", ""), p("Pièce 2", "")].map((x, i) => ({ ...x, id: `p${i}`, niveau: 0, surface_m2: 12, polygone_m: [] }));
    assert.equal(libelleSurfaceTotale({ pieces }), "habitables");
  });
});
