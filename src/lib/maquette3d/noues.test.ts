// src/lib/maquette3d/noues.test.ts — NOUE-TOIT-1 (11/12/2026)
// Toiture continue des plans à ailes : couverture sans trou ni recouvrement, hauteurs = enveloppe des ailes,
// faîtages qui se raccordent, aile étroite arrêtée contre le pan de l'aile large, rectangle simple inchangé.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { EXTERIEUR_DEFAUT, cadresToit, type CadreToit, type ReglagesExterieur } from "./exterieur.ts";
import { hauteurAile, hauteurToiture, toitureAiles, type RectUV, type ToitureAiles } from "./noues.ts";
import { construireToit, construireToits } from "./exterieur3d.ts";
import type { Materiaux } from "./materiaux.ts";
import type { Pt } from "./modele.ts";

const niveaux = [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.5 }];
type P = [number, number];
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const piece = (id: string, polygone_m: P[]) => ({ id, titre: id, fonction: "", niveau: 0, surface_m2: 0, polygone_m });
const deuxPans: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, toit: "2pans", pente_deg: 35 };
const quatrePans: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, toit: "4pans", pente_deg: 35 };

function dansConvexe(u: number, v: number, p: readonly Pt[]): boolean {
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    if ((x2 - x1) * (v - y1) - (y2 - y1) * (u - x1) < -1e-9) return false;
  }
  return true;
}

function aire(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) s += p[i][0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * p[i][1];
  return s / 2;
}

/** Aire exacte de l'union de rectangles (compression des coordonnées). */
function aireUnion(rs: readonly RectUV[]): number {
  const us = [...new Set(rs.flatMap((r) => [r.u0, r.u1]))].sort((a, b) => a - b);
  const vs = [...new Set(rs.flatMap((r) => [r.v0, r.v1]))].sort((a, b) => a - b);
  let s = 0;
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
    const u = (us[i] + us[i + 1]) / 2;
    const v = (vs[j] + vs[j + 1]) / 2;
    if (rs.some((r) => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1)) s += (us[i + 1] - us[i]) * (vs[j + 1] - vs[j]);
  }
  return s;
}

/** Contrôles communs : aires, couverture exacte (un seul pan par point), hauteur = enveloppe, pans orientés vers le haut. */
function verifier(T: ToitureAiles): void {
  const total = T.morceaux.reduce((s, m) => s + aire(m.poly), 0);
  for (const m of T.morceaux) assert.ok(aire(m.poly) > 0, "pan orienté dans le sens trigonométrique");
  const union = aireUnion(T.ailes.map((a) => a.domaine));
  assert.ok(Math.abs(total - union) < 1e-4 * union, `aire des pans ${total.toFixed(3)} ≠ aire couverte ${union.toFixed(3)} (trou ou recouvrement)`);
  const u0 = Math.min(...T.ailes.map((a) => a.domaine.u0)) - 1;
  const u1 = Math.max(...T.ailes.map((a) => a.domaine.u1)) + 1;
  const v0 = Math.min(...T.ailes.map((a) => a.domaine.v0)) - 1;
  const v1 = Math.max(...T.ailes.map((a) => a.domaine.v1)) + 1;
  const pas = Math.max(0.2, (u1 - u0) / 160);
  let n = 0;
  for (let u = u0 + 0.0123457; u < u1; u += pas * 1.0001317) for (let v = v0 + 0.0471113; v < v1; v += pas * 0.9713) {
    const sous = T.morceaux.filter((m) => dansConvexe(u, v, m.poly));
    const h = hauteurToiture(T, u, v);
    if (h === null) { assert.equal(sous.length, 0, `pan hors des ailes en (${u}, ${v})`); continue; }
    assert.equal(sous.length, 1, `${sous.length} pan(s) en (${u.toFixed(2)}, ${v.toFixed(2)})`);
    const { a, b, c } = sous[0].plan;
    assert.ok(Math.abs(a * u + b * v + c - h) < 1e-6, `hauteur ${a * u + b * v + c} ≠ enveloppe ${h} en (${u.toFixed(2)}, ${v.toFixed(2)})`);
    n++;
  }
  assert.ok(n > 100);
}

const sommets = (T: ToitureAiles, aile: number): [number, number, number][] =>
  T.morceaux.filter((m) => m.aile === aile).flatMap((m) => m.poly.map(([u, v]): [number, number, number] => [u, v, m.plan.a * u + m.plan.b * v + m.plan.c]));

describe("toiture continue des plans à ailes (noues, arêtiers)", () => {
  const L = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 20, 6)), piece("b", rect(14, 6, 20, 15))] });
  const t = Math.tan((35 * Math.PI) / 180);

  it("plan en L, 2 pans : couverture continue, l'aile en retour s'arrête au faîtage, faîtages au même niveau et raccordés", () => {
    assert.equal(L.length, 2);
    const T = toitureAiles(L, deuxPans);
    verifier(T);
    assert.ok(T.ailes[1].arretMin || T.ailes[1].arretMax, "aile en retour arrêtée");
    // Pignons : 3 bouts libres (l'arrêt n'a pas de pignon enfermé).
    assert.equal(T.pignons.length, 3);
    const hA = Math.max(...sommets(T, 0).map((p) => p[2]));
    const hB = Math.max(...sommets(T, 1).map((p) => p[2]));
    assert.ok(Math.abs(hA - hB) < 1e-6, `faîtages ${hA} / ${hB}`);
    // Raccord : le bout du faîtage de l'aile en retour est un sommet des pans de l'aile traversante, à la même hauteur.
    const bout = sommets(T, 1).filter((p) => Math.abs(p[2] - hB) < 1e-6);
    const croise = bout.some(([u, v, z]) => sommets(T, 0).some((q) => Math.hypot(q[0] - u, q[1] - v) < 1e-6 && Math.abs(q[2] - z) < 1e-6));
    assert.ok(croise, "le faîtage de l'aile en retour rejoint celui de l'aile traversante");
  });

  it("plan en L, 4 pans : enveloppe = toit à croupes (arêtier sur l'angle saillant, noue dans l'angle rentrant)", () => {
    const T = toitureAiles(L, quatrePans);
    verifier(T);
    assert.equal(T.pignons.length, 0);
    // Repère commun aligné sur les axes (θ ≡ 0 modulo π/2) : on vérifie les deux lignes à 45° en coordonnées du plan.
    const c = Math.cos(T.theta);
    const s = Math.sin(T.theta);
    const H = (x: number, y: number) => hauteurToiture(T, x * c + y * s, -x * s + y * c) ?? NaN;
    const e = 0.11; // demi-épaisseur des murs ajoutée par cadresToit
    // Angle saillant (20, 0) : hauteur = distance au plus proche des deux égouts (arêtier).
    assert.ok(Math.abs(H(19, 1) - t * (1 + e)) < 1e-6);
    assert.ok(Math.abs(H(19.5, 2) - t * (0.5 + e)) < 1e-6);
    // Angle rentrant (14, 6) : hauteur = distance au plus LOIN des deux égouts (noue).
    assert.ok(Math.abs(H(15, 5) - t * (1 + e)) < 1e-6);
    assert.ok(Math.abs(H(16, 5) - t * (2 + e)) < 1e-6);
  });

  it("plan en T et en U (2 et 4 pans) : sans trou ni recouvrement", () => {
    const Tt = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 24, 7)), piece("b", rect(9, 7, 15, 18))] });
    const U = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 30, 7)), piece("b", rect(0, 7, 7, 20)), piece("c", rect(23, 7, 30, 20))] });
    assert.equal(Tt.length, 2);
    assert.equal(U.length, 3);
    for (const r of [deuxPans, quatrePans, { ...deuxPans, pente_deg: 45 }]) {
      verifier(toitureAiles(Tt, r));
      const TU = toitureAiles(U, r);
      verifier(TU);
      if (r.toit === "2pans") {
        assert.equal(TU.ailes.filter((a) => a.arretMin || a.arretMax).length, 2, "les deux bras du U s'arrêtent sur le corps");
        assert.equal(TU.pignons.length, 4);
      }
    }
  });

  it("largeurs différentes : l'aile étroite s'arrête, son faîtage plus bas meurt dans le pan de l'aile large", () => {
    const C = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 24, 10)), piece("b", rect(16, 10, 22, 22))] });
    assert.equal(C.length, 2);
    const T = toitureAiles(C, deuxPans);
    verifier(T);
    const large = T.ailes.findIndex((a) => !a.arretMin && !a.arretMax);
    const etroite = 1 - large;
    const hL = Math.max(...sommets(T, large).map((p) => p[2]));
    const hE = Math.max(...sommets(T, etroite).map((p) => p[2]));
    assert.ok(hE < hL - 1, `faîtage étroit ${hE} sous le faîtage large ${hL}`);
    // Bout du faîtage étroit : posé sur le pan de l'aile large (même hauteur), pas enfoui ni en surplomb.
    const bouts = sommets(T, etroite).filter((p) => Math.abs(p[2] - hE) < 1e-6);
    const raccord = bouts.filter(([u, v]) => hauteurAile(T.ailes[large], u, v) !== null).sort((p, q) => (hauteurAile(T.ailes[large], q[0], q[1]) ?? 0) - (hauteurAile(T.ailes[large], p[0], p[1]) ?? 0))[0];
    assert.ok(raccord, "le faîtage étroit atteint l'aile large");
    assert.ok(Math.abs((hauteurAile(T.ailes[large], raccord[0], raccord[1]) ?? NaN) - hE) < 1e-6);
    // Même résultat quel que soit l'ordre des cadres et en 4 pans.
    verifier(toitureAiles([...C].reverse(), deuxPans));
    verifier(toitureAiles(C, quatrePans));
  });

  it("plan tourné (30°) : mêmes garanties", () => {
    const a = Math.PI / 6;
    const rot = ([x, y]: P): P => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    const C = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 20, 6).map(rot)), piece("b", rect(14, 6, 20, 15).map(rot))] });
    assert.equal(C.length, 2);
    verifier(toitureAiles(C, deuxPans));
    verifier(toitureAiles(C, quatrePans));
  });

  it("maison rectangulaire : un seul cadre, toiture strictement identique à l'ancienne", () => {
    const R = cadresToit({ niveaux, pieces: [piece("a", rect(0, 0, 12, 8))] });
    assert.equal(R.length, 1);
    const mat = new THREE.MeshBasicMaterial();
    const M = new Proxy({}, { get: (_, k) => (k === "exterieur" || k === "teinte" || k === "facade" ? () => mat : mat) }) as unknown as Materiaux;
    const geom = (g: THREE.Object3D): number[][] => {
      const out: number[][] = [];
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) out.push([...(m.geometry.getAttribute("position").array as Float32Array), ...m.matrixWorld.elements]);
      });
      return out;
    };
    for (const r of [deuxPans, quatrePans, { ...deuxPans, faitageLong: false }]) {
      const nouveau = construireToits(R, r, M, () => mat);
      assert.equal(nouveau.length, 1);
      assert.deepEqual(geom(nouveau[0]), geom(construireToit(R[0] as CadreToit, r, M, () => mat)));
    }
    // Plan en L : une seule toiture continue au lieu d'un toit par aile.
    assert.equal(construireToits(L, deuxPans, M, () => mat).length, 1);
  });
});
