// src/lib/maquette3d/parcelle.test.ts
// Parcelle : GeoJSON → mètres, placement, bâtiment dedans / dehors, jardin à la forme de la parcelle.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contourDepuisGeoJSON, contourPlace, lireParcelle, parcelleMimmoza, partHorsParcelle, surfacePolygone } from "./parcelle.ts";
import { contourJardin, toucheBatiment } from "./exterieur.ts";
import { amenagerJardin } from "./jardinAuto.ts";
import { CATALOGUE_INTEGRE, estJardin } from "./catalogue.ts";
import { dansPolygone, lireMaquette, type Maquette } from "./modele.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

// Trapèze d'environ 30 × 26 m à Bayonne (lat 43,49°), en degrés, sens horaire et fermé comme sur le cadastre.
const lat0 = 43.49;
const lon0 = -1.475;
const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110_574;
const deg = (x: number, y: number): [number, number] => [lon0 + x / kx, lat0 + y / ky];
const GEO = {
  type: "Feature",
  properties: { parcel_id: "64102000AB0123" },
  geometry: { type: "Polygon", coordinates: [[deg(0, 0), deg(0, 26), deg(24, 26), deg(30, 0), deg(0, 0)]] },
};

describe("parcelle", () => {
  it("GeoJSON en degrés → contour en mètres, centré, sens trigonométrique, surface juste", () => {
    const r = contourDepuisGeoJSON(GEO);
    assert.ok(r);
    assert.equal(r.contour.length, 4);
    assert.ok(surfacePolygone(r.contour) > 0);
    assert.ok(Math.abs(r.surface_m2 - (30 + 24) / 2 * 26) < 3, `surface ${r.surface_m2}`);
    const cx = r.contour.reduce((s, p) => s + p[0], 0) / 4;
    assert.ok(Math.abs(cx) < 3);
  });

  it("MultiPolygon : le plus grand polygone ; données invalides : null", () => {
    const petit = [[deg(100, 100), deg(100, 104), deg(104, 104), deg(100, 100)]];
    const r = contourDepuisGeoJSON({ type: "MultiPolygon", coordinates: [petit, GEO.geometry.coordinates] });
    assert.ok(r && r.surface_m2 > 600);
    assert.equal(contourDepuisGeoJSON({ type: "Point", coordinates: [0, 0] }), null);
    assert.equal(contourDepuisGeoJSON(null), null);
  });

  it("posée par défaut centrée sous la maison de démo, qui tient dedans ; déplacée de 25 m, elle n'y tient plus", () => {
    const m = demo();
    const p = parcelleMimmoza(m, GEO, "Parcelle AB 123");
    assert.ok(p);
    assert.equal(partHorsParcelle(m, contourPlace(p)), 0);
    assert.ok(partHorsParcelle(m, contourPlace({ ...p, dx: p.dx + 25 })) > 0.5);
    // Référence cadastrale et centre réel conservés (transmis au rendu Unreal).
    assert.equal(p.idu, "64102000AB0123");
    assert.equal(p.insee, "64102");
    assert.ok(p.centre_wgs84 && Math.abs(p.centre_wgs84[0] - (lon0 + 13.5 / kx)) < 5e-5 && Math.abs(p.centre_wgs84[1] - (lat0 + 12.4 / ky)) < 5e-5, `${p.centre_wgs84}`);
    // Rotation de 90° : surface conservée.
    assert.ok(Math.abs(Math.abs(surfacePolygone(contourPlace({ ...p, rot_deg: 90 }))) - p.surface_m2) < 1);
    // Relecture d'une sauvegarde.
    const relu = lireParcelle(JSON.parse(JSON.stringify(p)));
    assert.deepEqual(relu?.polygone_m, p.polygone_m);
    assert.equal(lireParcelle({ polygone_m: [[0, 0], [1, 1]] }), null);
  });

  it("jardin automatique dans la parcelle : tout est dedans, rien sur la maison, haies le long des limites", () => {
    const m = demo();
    const p = parcelleMimmoza(m, GEO, "Parcelle AB 123");
    assert.ok(p);
    const reglages = { parcelle: p, jardin_m: 6, limite: "haie" as const };
    const contour = contourJardin(m, reglages);
    const r = amenagerJardin(m, [], CATALOGUE_INTEGRE, reglages);
    const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));
    const jardin = r.meubles.filter((x) => estJardin(parId.get(x.catalogue) ?? { categorie: "Séjour" }));
    assert.ok(jardin.filter((x) => x.catalogue === "haie").length >= 20, "haies le long des 4 limites");
    // La limite oblique (est) reçoit des haies pivotées.
    assert.ok(jardin.some((x) => x.catalogue === "haie" && x.rotation_deg % 90 !== 0), "haie le long de la limite oblique");
    for (const x of jardin) {
      assert.ok(dansPolygone(x.x, x.y, contour), `${x.catalogue} hors de la parcelle`);
      if (x.catalogue !== "salon-jardin") assert.ok(!toucheBatiment(m, { x0: x.x - 0.05, x1: x.x + 0.05, y0: x.y - 0.05, y1: x.y + 0.05 }), `${x.catalogue} sur la maison`);
    }
    const clo = amenagerJardin(m, [], CATALOGUE_INTEGRE, { ...reglages, limite: "cloture" });
    assert.ok(clo.meubles.some((x) => x.catalogue === "cloture") && !clo.meubles.some((x) => x.catalogue === "haie"));
  });
});
