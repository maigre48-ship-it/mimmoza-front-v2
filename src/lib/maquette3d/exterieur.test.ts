// src/lib/maquette3d/exterieur.test.ts
// Extérieur : lecture des réglages, orientation des façades, emprise de la toiture, jardin automatique.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXTERIEUR_DEFAUT, cadresToit, cadreToit, contourJardin, emplacementJardin, exterieurDOrigine, facadeDe, lireExterieur, orientation, toucheBatiment, zoneJardin,
} from "./exterieur.ts";
import { amenagerJardin } from "./jardinAuto.ts";
import { CATALOGUE_INTEGRE, estJardin } from "./catalogue.ts";
import { lireMaquette, type Maquette } from "./modele.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

describe("réglages de l'extérieur", () => {
  it("valeurs inconnues ramenées aux valeurs par défaut, bornes respectées", () => {
    assert.deepEqual(lireExterieur(null), EXTERIEUR_DEFAUT);
    const r = lireExterieur({ facade: "brique-rouge", facadesParCote: { N: "bardage-noir", X: "brique-rouge", S: "inconnu" }, toit: "dome", pente_deg: 80, volets: "roulants", terrain: "pelouse", jardin_m: 0 });
    assert.equal(r.facade, "brique-rouge");
    assert.deepEqual(r.facadesParCote, { N: "bardage-noir" });
    assert.equal(r.toit, EXTERIEUR_DEFAUT.toit);
    assert.equal(r.pente_deg, 55);
    assert.equal(r.volets, "roulants");
    assert.equal(r.jardin_m, 1);
    assert.equal(facadeDe(r, "N").id, "bardage-noir");
    assert.equal(facadeDe(r, "S").id, "brique-rouge");
  });

  it("orientation d'une normale en plan (x = est, y = nord)", () => {
    assert.equal(orientation(0, 1), "N");
    assert.equal(orientation(0, -1), "S");
    assert.equal(orientation(1, 0.2), "E");
    assert.equal(orientation(-1, 0), "O");
  });

  it("toiture : rectangle du dernier niveau, grand côté en premier", () => {
    const m = demo();
    const c = cadreToit(m);
    assert.ok(c);
    const haut = Math.max(...m.niveaux.map((n) => n.niveau));
    assert.equal(c.niveau, haut);
    assert.ok(c.W >= c.D);
    const info = m.niveaux.find((n) => n.niveau === haut);
    assert.ok(info);
    assert.equal(c.altitude, info.altitude_m + info.hauteur_m);
  });

  it("toiture d'un bâtiment tourné de 30° : rectangle orienté, pas de cadre agrandi", () => {
    const t = Math.PI / 6;
    const rot = ([x, y]: [number, number]): [number, number] => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
    const poly = ([[0, 0], [10, 0], [10, 6], [0, 6]] as [number, number][]).map(rot);
    const c = cadreToit({ niveaux: [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.5 }], pieces: [{ id: "p", titre: "Séjour", fonction: "", niveau: 0, surface_m2: 60, polygone_m: poly }] });
    assert.ok(c);
    assert.ok(Math.abs(c.W - 10.22) < 0.01, `W = ${c.W}`);
    assert.ok(Math.abs(c.D - 6.22) < 0.01, `D = ${c.D}`);
    assert.ok(Math.abs(Math.cos(c.theta) * Math.cos(t) + Math.sin(c.theta) * Math.sin(t)) > 0.999);
  });

  it("toiture d'un plan en L : deux ailes, chacune avec son toit ; un plan rectangulaire : un seul toit", () => {
    const niveaux = [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.5 }];
    const L = cadresToit({ niveaux, pieces: [
      { id: "a", titre: "Séjour", fonction: "", niveau: 0, surface_m2: 60, polygone_m: [[0, 0], [12, 0], [12, 5], [0, 5]] },
      { id: "b", titre: "Chambre", fonction: "", niveau: 0, surface_m2: 35, polygone_m: [[0, 5], [5, 5], [5, 12], [0, 12]] },
    ] });
    assert.equal(L.length, 2);
    const grand = L.reduce((a, b) => (a.W * a.D > b.W * b.D ? a : b));
    assert.ok(Math.abs(grand.W - 12.22) < 0.3, `aile principale W = ${grand.W}`);
    const R = cadresToit({ niveaux, pieces: [{ id: "a", titre: "Séjour", fonction: "", niveau: 0, surface_m2: 60, polygone_m: [[0, 0], [12, 0], [12, 5], [0, 5]] }] });
    assert.equal(R.length, 1);
  });

  it("grande emprise à cour (bureaux 90 × 60 m, en U) : des ailes, pas un rectangle sur la cour ; toit-terrasse d'office", () => {
    const niveaux = [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 3 }];
    const pieces = [
      { id: "a", titre: "Bureaux nord", fonction: "", niveau: 0, surface_m2: 900, polygone_m: [[0, 45], [90, 45], [90, 60], [0, 60]] as [number, number][] },
      { id: "b", titre: "Bureaux ouest", fonction: "", niveau: 0, surface_m2: 675, polygone_m: [[0, 0], [15, 0], [15, 45], [0, 45]] as [number, number][] },
      { id: "c", titre: "Bureaux est", fonction: "", niveau: 0, surface_m2: 675, polygone_m: [[75, 0], [90, 0], [90, 45], [75, 45]] as [number, number][] },
    ];
    const ailes = cadresToit({ niveaux, pieces });
    assert.ok(ailes.length >= 3, `${ailes.length} aile(s)`);
    const aireToits = ailes.reduce((s, c) => s + c.W * c.D, 0);
    assert.ok(aireToits < 0.75 * 90 * 60, `toits ${Math.round(aireToits)} m² : la cour (2 700 m²) n'est pas couverte`);
    assert.equal(exterieurDOrigine({ niveaux, pieces }).toit, "plat");
    assert.equal(exterieurDOrigine({ niveaux, pieces: [pieces[0]].map((p) => ({ ...p, polygone_m: [[0, 0], [10, 0], [10, 8], [0, 8]] as [number, number][] })) }).toit, "2pans");
    assert.equal(exterieurDOrigine({ niveaux, pieces, exterieur: { toit: "4pans" } }).toit, "4pans");
  });

  it("jardin : zone élargie et placement hors du bâtiment", () => {
    const m = demo();
    const z = contourJardin(m, { parcelle: null, jardin_m: 5 });
    const p = emplacementJardin(m, z, [], 2, 2, 0, 0);
    assert.ok(p);
    assert.ok(!toucheBatiment(m, { x0: p[0] - 1, x1: p[0] + 1, y0: p[1] - 1, y1: p[1] + 1 }));
  });
});

describe("aménager le jardin", () => {
  it("pose terrasse, allée, haies et arbres hors du bâtiment ; garde l'intérieur", () => {
    const m = demo();
    const tout = { allee: true, terrasse: true, arbres: true, garage: true, piscine: true, portique: true };
    const r = amenagerJardin(m, m.meubles, CATALOGUE_INTEGRE, { parcelle: null, jardin_m: 6 }, tout);
    const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));
    const jardin = r.meubles.filter((x) => estJardin(parId.get(x.catalogue) ?? { categorie: "Séjour" }));
    assert.equal(r.meubles.length - jardin.length, m.meubles.length);
    assert.equal(jardin.length, r.poses);
    for (const id of ["terrasse-bois", "haie", "arbre", "garage", "voiture", "piscine", "portique", "portail", "portillon"]) assert.ok(jardin.some((x) => x.catalogue === id), `${id} posé (${r.notes.join(" ")})`);
    const z = zoneJardin(m, 6);
    for (const x of jardin.filter((j) => j.catalogue !== "salon-jardin")) {
      const a = parId.get(x.catalogue);
      assert.ok(a);
      const [l, p] = x.rotation_deg % 180 === 0 ? a.dimensions_m : [a.dimensions_m[1], a.dimensions_m[0]];
      const rect = { x0: x.x - l / 2, x1: x.x + l / 2, y0: x.y - p / 2, y1: x.y + p / 2 };
      assert.ok(!toucheBatiment(m, rect), `${x.catalogue} touche le bâtiment`);
      assert.ok(rect.x0 >= z[0] - 0.01 && rect.x1 <= z[2] + 0.01 && rect.y0 >= z[1] - 0.01 && rect.y1 <= z[3] + 0.01, `${x.catalogue} hors du terrain`);
    }
    // L'allée part de la porte (à moins de 40 cm de la façade) et la haie s'ouvre devant elle.
    const allees = jardin.filter((x) => x.catalogue === "allee-gravier");
    assert.ok(allees.length >= 2, "allée d'au moins deux dalles");
    assert.ok(allees.some((x) => !toucheBatiment(m, { x0: x.x - 0.6, x1: x.x + 0.6, y0: x.y - 0.6, y1: x.y + 0.6 }) && toucheBatiment(m, { x0: x.x - 1.5, x1: x.x + 1.5, y0: x.y - 1.5, y1: x.y + 1.5 })), "première dalle contre la porte");
    // Relancer remplace le jardin au lieu de l'empiler.
    const r2 = amenagerJardin(m, r.meubles, CATALOGUE_INTEGRE, { parcelle: null, jardin_m: 6 }, tout);
    assert.equal(r2.meubles.length, r.meubles.length);
    // Par défaut : ni garage, ni piscine, ni portique (on coche ce qu'on veut).
    const defaut = amenagerJardin(m, [], CATALOGUE_INTEGRE, { parcelle: null, jardin_m: 6 });
    for (const id of ["garage", "voiture", "piscine", "portique", "portail"]) assert.ok(!defaut.meubles.some((x) => x.catalogue === id), `${id} non posé par défaut`);
    assert.ok(defaut.meubles.some((x) => x.catalogue === "allee-gravier"));
  });
});
