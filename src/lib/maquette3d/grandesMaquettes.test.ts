// src/lib/maquette3d/grandesMaquettes.test.ts
// GRANDES-MAQUETTES-1 : grand plan de bureaux (fixture lue du vrai PDF A0 par le paquet importPlans : 1 niveau,
// 114 pièces, 2 494 m²) — libellés, tri des pastilles, filtre de la liste ; acrotères d'un bâtiment à cour.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  choisirPastilles, developperAbreviations, dimensions, estSansNom, filtrePiece, largeurPastille, libellesPieces, prioritePastille,
  SEUIL_GRANDE_MAQUETTE,
  occlusionAmbianteConseillee, SEUIL_GTAO_EMPRISE_M2, SEUIL_GTAO_PIECES,
} from "./grandesMaquettes.ts";
import { centre, FORMAT_MAQUETTE, lireMaquette, normaleDehors, type Maquette, type PieceMaquette, type Pt } from "./modele.ts";

// Le grand plan vient d'un document client (plan d'un promoteur) : la fixture est gardée HORS du dépôt GitHub
// (.gitignore) ; sans elle, les tests qui la lisent sont sautés.
const FIXTURE = new URL("./__fixtures__/grand-plan-bureaux.maquette.json", import.meta.url);
const itPlan = existsSync(FIXTURE) ? it : it.skip;

function grandPlan(): Maquette {
  const brut = JSON.parse(readFileSync(FIXTURE, "utf8"));
  const lu = lireMaquette({ ...brut, format: FORMAT_MAQUETTE, version: 1 });
  assert.ok(lu.ok, lu.ok ? "" : lu.erreur);
  return lu.ok ? lu.maquette : (null as never);
}

describe("grand plan de bureaux : fixture", () => {
  itPlan("est relue telle que la page /maquette-3d l'a montrée (1 niveau, 114 pièces, 29 sans nom)", () => {
    const m = grandPlan();
    assert.equal(m.niveaux.length, 1);
    assert.equal(m.pieces.length, 114);
    assert.ok(Math.abs(m.pieces.reduce((s, p) => s + p.surface_m2, 0) - 2493.9) < 1);
    assert.equal(m.pieces.filter((p) => estSansNom(p.titre)).length, 29);
    assert.ok(m.pieces.length > SEUIL_GRANDE_MAQUETTE);
  });
});

describe("libellés d'affichage", () => {
  it("développe les abréviations des plans, sans toucher aux codes ni aux mots entiers", () => {
    assert.equal(developperAbreviations("Circ."), "Circulation");
    assert.equal(developperAbreviations("Asc."), "Ascenseur");
    assert.equal(developperAbreviations("Esc. 1"), "Escalier 1");
    assert.equal(developperAbreviations("Esc.2"), "Escalier 2");
    assert.equal(developperAbreviations("Escalier"), "Escalier");
    assert.equal(developperAbreviations("Ascenseur"), "Ascenseur");
    assert.equal(developperAbreviations("B2.5"), "B2.5");
    assert.equal(developperAbreviations("Local rgt"), "Local rangement");
  });

  it("reconnaît les noms génériques", () => {
    for (const t of ["Pièce", "Piece", "pièce 3", "", "  "]) assert.equal(estSansNom(t), true, t);
    for (const t of ["Pièce d'eau", "Séjour", "B2.5"]) assert.equal(estSansNom(t), false, t);
  });

  it("mesure longueur et largeur le long du plus long côté (pièce tournée comprise)", () => {
    const c = Math.cos(0.5), s = Math.sin(0.5);
    const rect: Pt[] = [[0, 0], [10, 0], [10, 1.2], [0, 1.2]].map(([x, y]) => [x * c - y * s, x * s + y * c] as Pt);
    const d = dimensions(rect);
    assert.ok(Math.abs(d.longueur - 10) < 1e-6 && Math.abs(d.largeur - 1.2) < 1e-6);
  });

  itPlan("plus aucune « Pièce » sur le grand plan : surface, forme étroite, pièce nommée voisine ; rien d'inventé", () => {
    const m = grandPlan();
    const l = libellesPieces(m.pieces);
    const titres = m.pieces.map((p) => l.get(p.id)!.titre);
    assert.equal(titres.filter((t) => estSansNom(t)).length, 0);
    const sansNom = m.pieces.filter((p) => l.get(p.id)!.sansNom);
    assert.equal(sansNom.length, 29);
    for (const p of sansNom) {
      const x = l.get(p.id)!;
      assert.match(x.titre, /^Local( étroit)? [\d,]+ m²$/);
      assert.match(x.detail ?? "", /^Sans nom sur le plan/);
    }
    assert.ok(sansNom.some((p) => l.get(p.id)!.titre.startsWith("Local étroit")), "les bandes de 1 m de large sont dites étroites");
    assert.ok(sansNom.filter((p) => /près de « /.test(l.get(p.id)!.detail ?? "")).length >= 15, "la plupart ont une voisine nommée");
    // Les pièces nommées gardent leur nom (abréviations développées seulement).
    const circ = m.pieces.filter((p) => p.titre === "Circ.");
    assert.ok(circ.length > 0 && circ.every((p) => l.get(p.id)!.titre === "Circulation"));
    assert.equal(l.get(m.pieces.find((p) => p.titre.startsWith("B1.1"))!.id)!.titre, m.pieces.find((p) => p.titre.startsWith("B1.1"))!.titre);
  });
});

describe("pastilles d'une grande maquette", () => {
  it("garde la plus prioritaire de deux pastilles qui se chevauchent, et la pièce choisie toujours", () => {
    const g = choisirPastilles([
      { id: "petite", x: 100, y: 100, largeur: 28, priorite: 5 },
      { id: "grande", x: 110, y: 104, largeur: 28, priorite: 50 },
      { id: "loin", x: 300, y: 100, largeur: 28, priorite: 1 },
    ]);
    assert.deepEqual([...g].sort(), ["grande", "loin"]);
    const g2 = choisirPastilles([
      { id: "petite", x: 100, y: 100, largeur: 28, priorite: prioritePastille({ surface_m2: 2 }, false, true) },
      { id: "grande", x: 110, y: 104, largeur: 28, priorite: prioritePastille({ surface_m2: 90 }, false, false) },
    ]);
    assert.deepEqual([...g2], ["petite"]);
    assert.ok(prioritePastille({ surface_m2: 40 }, true, false) < prioritePastille({ surface_m2: 30 }, false, false), "un local sans nom passe après une pièce nommée");
  });

  it("une étiquette nommée occupe sa largeur : deux noms côte à côte ne se recouvrent pas", () => {
    const L = largeurPastille("B1.4 open space animation et conception", true);
    assert.ok(L > 200 && L <= 300);
    const g = choisirPastilles([
      { id: "a", x: 100, y: 100, largeur: L, priorite: 2 },
      { id: "b", x: 100 + L - 40, y: 100, largeur: 28, priorite: 1 },
    ]);
    assert.deepEqual([...g], ["a"]);
  });

  itPlan("vue de dessus du grand plan (6 px/m) : aucune pastille gardée n'en chevauche une autre, les grandes pièces d'abord", () => {
    const m = grandPlan();
    const l = libellesPieces(m.pieces);
    const cands = m.pieces.map((p) => {
      const [x, y] = centre(p.polygone_m);
      return { id: p.id, x: x * 6, y: -y * 6, largeur: 28, priorite: prioritePastille(p, l.get(p.id)!.sansNom, false) };
    });
    const g = choisirPastilles(cands);
    assert.ok(g.size >= 25 && g.size < 114, `${g.size} pastilles gardées`);
    const gardees = cands.filter((c) => g.has(c.id));
    for (let i = 0; i < gardees.length; i++) for (let j = i + 1; j < gardees.length; j++) {
      const a = gardees[i], b = gardees[j];
      assert.ok(Math.abs(a.x - b.x) >= 28 || Math.abs(a.y - b.y) >= 28, `${a.id} / ${b.id}`);
    }
    const plusGrande = m.pieces.reduce((a, b) => (a.surface_m2 > b.surface_m2 ? a : b));
    assert.ok(g.has(plusGrande.id));
  });
});

describe("liste des pièces : filtre", () => {
  it("par mots (accents et casse ignorés), par surface arrondie ou par numéro", () => {
    const f = filtrePiece("salle REUNION");
    assert.equal(f("B2.2 salle de réunion 10 places", 20.2, 8), true);
    assert.equal(f("B2.1 salle de gestion de crise", 12.2, 13), false);
    assert.equal(filtrePiece("b2.6")("B2.6 cabine 4 personnes", 8.7, 20), true);
    assert.equal(filtrePiece("16")("Local 16 m²", 15.8, 40), true);
    assert.equal(filtrePiece("40")("Local 16 m²", 15.8, 40), true);
    assert.equal(filtrePiece("")("n'importe quoi", 1, 1), true);
  });

  itPlan("sur le grand plan, « open space » ramène les 8 plateaux", () => {
    const m = grandPlan();
    const f = filtrePiece("open space");
    assert.equal(m.pieces.filter((p, i) => f(p.titre, p.surface_m2, i + 1)).length, 8);
  });
});

describe("acrotères : côté dehors d'un mur de façade", () => {
  /** Bâtiment en U autour d'une cour ouverte au sud : ailes ouest, est et nord (rectangles de 6 m d'épaisseur). */
  const rect = (id: string, x0: number, y0: number, x1: number, y1: number): PieceMaquette => ({
    id, titre: id, fonction: "bureau", niveau: 0, surface_m2: (x1 - x0) * (y1 - y0), polygone_m: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]],
  });
  const u = { pieces: [rect("ouest", 0, 0, 6, 30), rect("est", 24, 0, 30, 30), rect("nord", 6, 24, 24, 30)] };

  it("mur de l'aile nord côté cour : dehors = la cour (au sud), là où « à l'opposé du centre » visait l'intérieur", () => {
    const a: Pt = [6, 24], b: Pt = [24, 24];
    const n = normaleDehors(u, 0, a, b, 0.2);
    assert.ok(n && Math.abs(n[0]) < 1e-9 && n[1] < 0, JSON.stringify(n));
    // Ancienne règle : normale à l'opposé du centre des pièces, qui est sous ce mur → vers le nord, dans l'aile.
    const [cx, cy] = centre(u.pieces.flatMap((p) => p.polygone_m));
    assert.ok(cy < 24, "le centre du niveau est au sud du mur : l'ancienne règle se trompait");
    void cx;
  });

  it("mur de cour sans pièce contre lui : la dalle (contour du bâtiment) tranche", () => {
    // Plan dont l'aile ouest n'a pas de pièce fermée (lue sans contour) : seule la dalle en U dit où est le bâtiment.
    const dalle = { niveau: 0, polygone_m: [[0, 0], [6, 0], [6, 24], [24, 24], [24, 0], [30, 0], [30, 30], [0, 30]] as Pt[] };
    assert.equal(normaleDehors({ pieces: [] }, 0, [6, 4], [6, 20], 0.2), null);
    assert.deepEqual(normaleDehors({ pieces: [], dalles: [dalle] }, 0, [6, 4], [6, 20], 0.2)?.map((v) => Math.round(v) + 0), [1, 0]);
    assert.deepEqual(normaleDehors({ pieces: [], dalles: [dalle] }, 0, [6, 24], [24, 24], 0.2)?.map((v) => Math.round(v) + 0), [0, -1]);
  });

  it("façade extérieure et mur sans pièce de part et d'autre", () => {
    assert.deepEqual(normaleDehors(u, 0, [0, 0], [0, 30], 0.2)?.map((v) => Math.round(v) + 0), [-1, 0]);
    assert.deepEqual(normaleDehors(u, 0, [30, 30], [30, 0], 0.2)?.map((v) => Math.round(v) + 0), [1, 0]);
    assert.equal(normaleDehors(u, 0, [40, 0], [40, 10], 0.2), null);
    assert.equal(normaleDehors(u, 1, [0, 0], [0, 30], 0.2), null, "autre niveau");
  });

  it("une terrasse compte comme dehors", () => {
    const m = { pieces: [rect("bureau", 0, 0, 10, 10), { ...rect("terrasse", 10, 0, 14, 10), titre: "Terrasse", fonction: "terrasse" }] };
    assert.deepEqual(normaleDehors(m, 0, [10, 0], [10, 10], 0.2)?.map((v) => Math.round(v) + 0), [1, 0]);
  });

  itPlan("grand plan : les sondes tranchent pour la plupart des façades, et corrigent celles que le centre plaçait mal", () => {
    const m = grandPlan();
    const facades = (m.murs ?? []).filter((w) => w.nature === "facade");
    const [cx, cy] = centre(m.pieces.flatMap((p) => p.polygone_m));
    let tranche = 0, total = 0, corrige = 0, longueurCorrigee = 0;
    for (const w of facades) {
      const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
      total += L;
      const n = normaleDehors(m, w.niveau, w.a, w.b, w.epaisseur_m);
      if (!n) continue;
      tranche += L;
      const mx = (w.a[0] + w.b[0]) / 2, my = (w.a[1] + w.b[1]) / 2;
      if (n[0] * (mx - cx) + n[1] * (my - cy) < 0) { corrige++; longueurCorrigee += L; }
    }
    // Mesuré le 11/12/2026 : 725 m sur 1 061 m tranchés ; 12 murs (303 m) tournés vers l'intérieur par l'ancienne règle.
    assert.ok(tranche >= total * 0.6, `${tranche.toFixed(0)} m / ${total.toFixed(0)} m`);
    assert.ok(corrige >= 5 && longueurCorrigee > 200, `${corrige} murs, ${longueurCorrigee.toFixed(0)} m`);
  });
});

describe("occlusion ambiante (GTAO) sur les grandes maquettes", () => {
  const carre = (x: number, c: number): Pt[] => [[x, 0], [x + c, 0], [x + c, c], [x, c]];
  const piece = (i: number, c: number, niveau = 0, fonction = "") => ({ niveau, fonction, titre: `P${i}`, polygone_m: carre(i * 100, c) });
  it("gardée pour une maison, coupée au-delà de 1 500 m² d'emprise ou de 60 pièces", () => {
    assert.equal(SEUIL_GTAO_EMPRISE_M2, 1500);
    assert.equal(SEUIL_GTAO_PIECES, 60);
    assert.equal(occlusionAmbianteConseillee(Array.from({ length: 8 }, (_, i) => piece(i, 5))), true);
    // 2 niveaux de 1 000 m² : l'emprise (plus grand niveau) reste sous le seuil.
    assert.equal(occlusionAmbianteConseillee([piece(0, 31.6), piece(1, 31.6, 1)]), true);
    assert.equal(occlusionAmbianteConseillee([piece(0, 31.6), piece(1, 31.6)]), false);
    // Terrasse extérieure : hors emprise.
    assert.equal(occlusionAmbianteConseillee([piece(0, 31.6), piece(1, 31.6, 0, "terrasse")]), true);
    assert.equal(occlusionAmbianteConseillee(Array.from({ length: 61 }, (_, i) => piece(i, 2))), false);
    assert.equal(occlusionAmbianteConseillee(Array.from({ length: 60 }, (_, i) => piece(i, 2))), true);
  });
});
