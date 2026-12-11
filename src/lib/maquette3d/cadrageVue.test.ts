// src/lib/maquette3d/cadrageVue.test.ts — QA-MAQUETTE-1 (11/12/2026)
// Cadrage de la vue d'ensemble : la parcelle choisie entre dans le champ, et une grande emprise (bureaux 90 × 60 m)
// n'est plus tronquée par le recul maximal fixe de 80 m.
// node --import ./scripts/crochets-tests.mjs --test src/lib/maquette3d/cadrageVue.test.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXTERIEUR_DEFAUT, PART_MAX_COUVERT_VERTICAL, PART_MAX_PANNEAU_DROITE, cadrageZoneVisible, champVisibleDeg, cadresToit, distanceCadrage, exterieurDOrigine, reculMaximal, zoneCadree, type ReglagesExterieur } from "./exterieur.ts";
import { cadreMaquette, lireMaquette, type Maquette, type Pt } from "./modele.ts";
import { contourPlace, parcelleMimmoza } from "./parcelle.ts";
import { placerMaisonSurParcelle } from "./placementParcelle.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

/** Bureaux en U (90 × 60 m, ailes de 15 m, cour ouverte au nord), 1 niveau, murs de façade. */
const bureauxU = (): Maquette => {
  const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pieces: unknown[] = [];
  let k = 0;
  const bureau = (r: Pt[]): void => { pieces.push({ id: `b${k++}`, titre: `Bureau ${k}`, fonction: "bureau", niveau: 0, polygone_m: r }); };
  for (let y = 0; y < 60; y += 15) { bureau(rect(0, y, 15, y + 15)); bureau(rect(75, y, 90, y + 15)); }
  for (let x = 15; x < 75; x += 15) bureau(rect(x, 0, x + 15, 15));
  const c: Pt[] = [[0, 0], [90, 0], [90, 60], [75, 60], [75, 15], [15, 15], [15, 60], [0, 60]];
  const r = lireMaquette({
    format: "mimmozia.maquette-3d", version: 1, titre: "Bureaux en U",
    niveaux: [{ niveau: 0, libelle: "Rez-de-chaussée", altitude_m: 0, hauteur_m: 3.2 }],
    pieces, murs: c.map((a, i) => ({ niveau: 0, a, b: c[(i + 1) % c.length], epaisseur_m: 0.3, nature: "facade" })),
    ouvertures: [], escaliers: [], meubles: [],
  });
  assert.ok(r.ok);
  return r.maquette;
};

const contient = ([x0, y0, x1, y1]: readonly number[], pts: readonly Pt[]): boolean => pts.every(([x, y]) => x >= x0 - 1e-6 && x <= x1 + 1e-6 && y >= y0 - 1e-6 && y <= y1 + 1e-6);

describe("cadrage de la vue d'ensemble", () => {
  it("parcelle choisie (trapèze de 2 419 m²) : toute la parcelle et la maison dans la zone cadrée", () => {
    const m = demo();
    const L93: Pt[] = [[0, 0], [70, 0], [60.475, 40], [9.525, 40]];
    const p = parcelleMimmoza(m, { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [L93.map(([x, y]) => [330000 + x, 6260000 + y])] } }, "Parcelle AI 0002");
    assert.ok(p);
    const posee = placerMaisonSurParcelle(m, p, { recul_m: 3 }).parcelle;
    const r: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, parcelle: posee, terrain: "pelouse" };
    const zone = zoneCadree(m, r, 1, true);
    assert.ok(contient(zone, contourPlace(posee)), "parcelle hors du cadrage");
    const [bx0, by0, bx1, by1] = cadreMaquette(m);
    assert.ok(contient(zone, [[bx0, by0], [bx1, by1]]), "maison hors du cadrage");
    // Sans `terrain` : la vue d'ensemble habituelle (niveau affiché seulement), inchangée.
    assert.deepEqual(zoneCadree(m, r, 1, false), cadreMaquette(m, 1));
    // La caméra peut reculer jusqu'à la distance de cadrage.
    const rayon = Math.hypot(zone[2] - zone[0], zone[3] - zone[1]) / 2;
    assert.ok(reculMaximal(distanceCadrage(rayon, 36, 16 / 10)) >= distanceCadrage(rayon, 36, 16 / 10));
  });

  it("sans parcelle ni terrain : `terrain` ne change rien", () => {
    const m = demo();
    const r: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, parcelle: null, terrain: "aucun" };
    assert.deepEqual(zoneCadree(m, r, 0, true), cadreMaquette(m, 0));
  });

  it("bureaux de 90 × 60 m : recul maximal au-delà de 80 m, petite maison toujours à 80 m", () => {
    const m = bureauxU();
    const [x0, y0, x1, y1] = zoneCadree(m, exterieurDOrigine(m), 0, false);
    const d = distanceCadrage(Math.hypot(x1 - x0, y1 - y0) / 2, 36, 16 / 10);
    assert.ok(d > 80, `cadrage à ${d} m`);
    assert.ok(reculMaximal(d) >= d);
    assert.equal(reculMaximal(30), 80);
  });

  it("bureaux en U : toit-terrasse proposé d'office ; en 2 pans, trois ailes de 15 m de large (pas de toit sur la cour)", () => {
    const m = bureauxU();
    assert.equal(exterieurDOrigine(m).toit, "plat");
    const ailes = cadresToit(m);
    assert.equal(ailes.length, 3);
    for (const a of ailes) assert.ok(a.D < 16, `aile de ${a.D} m de large`);
  });
});

describe("cadrage sur la zone visible (panneau latéral ouvert) — VISITE-RESTES-1", () => {
  it("panneau de 352 px sur 1 280 px : cible au centre de la zone libre, aspect de la zone libre", () => {
    const z = cadrageZoneVisible(1280, 800, 352);
    assert.equal(z.decalage_px, 176);
    // Avec setViewOffset(w, h, décalage, 0, w, h), le centre de l'image (la cible) tombe à w/2 − décalage = centre de la zone libre.
    assert.equal(1280 / 2 - z.decalage_px, (1280 - 352) / 2);
    assert.equal(z.aspect, (1280 - 352) / 800);
    // Zone plus étroite → la caméra recule davantage : tout le cadre reste dans la partie visible.
    assert.ok(distanceCadrage(40, 36, z.aspect) >= distanceCadrage(40, 36, 1280 / 800));
  });

  it("panneau fermé, mesure invalide ou panneau pleine largeur (téléphone) : aucun décalage", () => {
    for (const c of [0, -20, Number.NaN, Number.POSITIVE_INFINITY, 690]) {
      // VISITE-MOBILE-1 : le résultat porte aussi le décalage vertical et la part de hauteur (feuille du bas), neutres ici.
      assert.deepEqual(cadrageZoneVisible(700, 900, c), { decalage_px: 0, decalage_y_px: 0, aspect: 700 / 900, part_hauteur: 1 }, `couvert ${c}`);
    }
    assert.equal(cadrageZoneVisible(1000, 800, 1000 * PART_MAX_PANNEAU_DROITE).decalage_px, 300);
  });

  it("canvas pas encore dimensionné (0 × 0) : valeurs finies", () => {
    const z = cadrageZoneVisible(0, 0, 0);
    assert.ok(Number.isFinite(z.aspect) && z.aspect > 0);
    assert.equal(z.decalage_px, 0);
  });
});

describe("cadrage sur la bande visible (feuille du bas, téléphone) — VISITE-MOBILE-1", () => {
  it("feuille de 464 px et en-tête de 160 px sur 390 × 844 : cible au centre de la bande libre", () => {
    const z = cadrageZoneVisible(390, 844, 0, 464, 160);
    // setViewOffset(w, h, 0, décalage_y, w, h) : le centre de l'image (la cible) tombe à h/2 − décalage_y.
    assert.equal(844 / 2 - z.decalage_y_px, 160 + (844 - 464 - 160) / 2);
    assert.equal(z.decalage_px, 0);
    assert.equal(z.aspect, 390 / (844 - 464 - 160));
    assert.equal(z.part_hauteur, (844 - 464 - 160) / 844);
  });

  it("bande plus basse → caméra plus loin : la maison tient dans la bande (champ vertical réduit)", () => {
    const plein = distanceCadrage(8, 36, 390 / 844);
    const z = cadrageZoneVisible(390, 844, 0, 464, 160);
    const bande = distanceCadrage(8, champVisibleDeg(36, z.part_hauteur), z.aspect);
    assert.ok(bande > plein, `${bande} ≤ ${plein}`);
    // Vérification géométrique : à cette distance, un disque de 8 m tient dans la hauteur de la bande.
    const demiBande = Math.tan((36 * Math.PI) / 360) * z.part_hauteur * bande;
    assert.ok(demiBande >= 8, `demi-hauteur visible ${demiBande} m`);
  });

  it("champVisibleDeg : 1 → champ inchangé ; 0,5 → tangente du demi-champ divisée par deux ; valeurs invalides neutres", () => {
    assert.ok(Math.abs(champVisibleDeg(36, 1) - 36) < 1e-9);
    const f = champVisibleDeg(36, 0.5);
    assert.ok(Math.abs(Math.tan((f * Math.PI) / 360) - Math.tan((36 * Math.PI) / 360) / 2) < 1e-12);
    for (const k of [0, -1, Number.NaN, 3]) assert.ok(Math.abs(champVisibleDeg(36, k) - 36) < 1e-9, `part ${k}`);
  });

  it("l'en-tête ne compte qu'avec une feuille : sur bureau, rien ne change", () => {
    assert.deepEqual(cadrageZoneVisible(1280, 800, 352, 0, 90), cadrageZoneVisible(1280, 800, 352));
    assert.equal(cadrageZoneVisible(1280, 800, 352, 0, 90).decalage_y_px, 0);
  });

  it("feuille réduite (84 px) sous un en-tête plus haut : l'image descend (décalage négatif)", () => {
    const z = cadrageZoneVisible(390, 844, 0, 84, 160);
    assert.equal(z.decalage_y_px, (84 - 160) / 2);
    assert.ok(z.decalage_y_px < 0);
  });

  it("feuille trop haute, mesure invalide : ignorée (tout le canvas)", () => {
    for (const [b, t] of [[844 * PART_MAX_COUVERT_VERTICAL, 10], [800, 0], [-50, 100], [Number.NaN, 100], [Number.POSITIVE_INFINITY, 0]]) {
      const z = cadrageZoneVisible(390, 844, 0, b, t);
      assert.equal(z.decalage_y_px, 0, `bas ${b}, haut ${t}`);
      assert.equal(z.part_hauteur, 1);
      assert.equal(z.aspect, 390 / 844);
    }
  });

  it("panneau latéral et feuille ensemble : les deux décalages, aspect de la zone libre", () => {
    const z = cadrageZoneVisible(1000, 800, 300, 200, 100);
    assert.equal(z.decalage_px, 150);
    assert.equal(z.decalage_y_px, 50);
    assert.equal(z.aspect, 700 / 500);
  });
});
