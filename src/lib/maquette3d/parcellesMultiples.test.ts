// src/lib/maquette3d/parcellesMultiples.test.ts
// PARCELLES-CHAMP-1 (12/12/2026) : saisie de plusieurs références, union des parcelles, recherche au cadastre
// (réponses IGN simulées, aucun réseau), libellé, surface et lecture des `refs` enregistrées.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lireSaisieParcelles, texteSaisieParcelles } from "./referenceCadastrale.ts";
import { unirParcelles } from "./unionParcelles.ts";
import { libelleParcelles, rechercherParcelles, type Parcelle, type Recuperer } from "./rechercheParcelles.ts";
import { lireParcelle, parcelleMimmoza, placementPourRendu, refsParcelle } from "./parcelle.ts";
import { placerMaisonSurParcelle } from "./placementParcelle.ts";
import { readFileSync } from "node:fs";
import { lireMaquette, type Maquette } from "./modele.ts";

const MAISON: Maquette = (() => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
})();

// Repère local autour d'Ascain (lat 43,35°) : x vers l'est, y vers le nord, en mètres → degrés.
const lat0 = 43.35;
const lon0 = -1.62;
const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
const ky = 110_574;
const deg = (x: number, y: number): [number, number] => [lon0 + x / kx, lat0 + y / ky];
/** Rectangle cadastral (MultiPolygon, sens horaire, fermé — comme l'API Carto). */
const rect = (x: number, y: number, l: number, h: number, props: Record<string, unknown> = {}): Parcelle => ({
  type: "Feature",
  properties: props,
  geometry: { type: "MultiPolygon", coordinates: [[[deg(x, y), deg(x, y + h), deg(x + l, y + h), deg(x + l, y), deg(x, y)]]] },
});
const ign = (section: string, numero: string, x: number, y: number, l: number, h: number): Parcelle =>
  rect(x, y, l, h, { idu: `64065000${section}${numero}`, code_insee: "64065", nom_com: "Ascain", section, numero, contenance: l * h });

describe("saisie de plusieurs parcelles", () => {
  it("séparateurs + , ; et numéro seul qui reprend la section", () => {
    for (const saisie of ["AI 2 + AI 3", "AI 2, AI 3", "ai 2 ; ai3", "AI 2 + 3"]) {
      const s = lireSaisieParcelles(saisie, "64065");
      assert.deepEqual(s.refs.map((r) => `${r.insee} ${r.section} ${r.numero}`), ["64065 AI 0002", "64065 AI 0003"], saisie);
      assert.deepEqual(s.invalides, []);
      assert.equal(s.communeManquante, false);
    }
  });
  it("code INSEE d'une référence repris par les autres ; IDU 14 caractères accepté", () => {
    const s = lireSaisieParcelles("64065 AI 2 + AI 3 + 64065000AI0004", null);
    assert.deepEqual(s.refs.map((r) => r.insee), ["64065", "64065", "64065"]);
    assert.equal(s.refs[2].numero, "0004");
  });
  it("doublons écartés (même après complément de commune), références invalides listées", () => {
    const s = lireSaisieParcelles("AI 2 + 64065 AI 0002 + ZZZZ + AI 3 + 12345", "64065");
    assert.deepEqual(s.refs.map((r) => r.numero), ["0002", "0003"]);
    assert.deepEqual(s.doublons, ["AI 0002"]);
    assert.deepEqual(s.invalides, ["ZZZZ", "12345"], "5 chiffres seuls : ni numéro (4 au plus) ni référence");
  });
  it("commune inconnue signalée ; saisie vide = aucune référence", () => {
    assert.equal(lireSaisieParcelles("AI 2 + AI 3").communeManquante, true);
    assert.deepEqual(lireSaisieParcelles(" + ; ").refs, []);
  });
  it("texte du champ depuis les IDU enregistrés", () => {
    assert.equal(texteSaisieParcelles(["64065000AI0002", "64065000AI0003"]), "AI 0002 + AI 0003");
    assert.equal(texteSaisieParcelles(["64065000AI0002", "64102000AB0123"]), "64065 AI 0002 + 64102 AB 0123");
    assert.equal(texteSaisieParcelles([]), "");
  });
});

describe("union des parcelles", () => {
  it("deux rectangles accolés → un seul contour, surface = somme", () => {
    const r = unirParcelles([{ libelle: "AI 0002", geo: rect(0, 0, 20, 30) }, { libelle: "AI 0003", geo: rect(20, 0, 25, 30) }]);
    assert.ok(r.geo);
    assert.equal(r.geo.geometry.type, "Polygon");
    assert.deepEqual(r.retenues, [0, 1]);
    assert.deepEqual(r.refusees, []);
    assert.ok(Math.abs(r.surface_m2 - 1350) <= 1, `surface ${r.surface_m2}`);
    // Contour en mètres (chaîne de la visite) : un seul anneau, aire = somme, angles extérieurs exacts.
    const p = parcelleMimmoza(MAISON, r.geo, "x");
    assert.ok(p);
    assert.ok(Math.abs(p.surface_m2 - 1350) <= 2, `surface ${p.surface_m2}`);
    const xs = p.polygone_m.map((q) => q[0]);
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 45) < 0.05);
  });
  it("décalés (frontière partielle) : union d'un seul tenant", () => {
    const r = unirParcelles([{ libelle: "A", geo: rect(0, 0, 20, 30) }, { libelle: "B", geo: rect(20, 10, 25, 30) }]);
    assert.equal(r.geo?.geometry.type, "Polygon");
    assert.ok(Math.abs(r.surface_m2 - 1350) <= 1);
  });
  it("fente de 5 cm (cadastre imparfait) comblée : un seul contour, sans trou", () => {
    const r = unirParcelles([{ libelle: "A", geo: rect(0, 0, 20, 30) }, { libelle: "B", geo: rect(20.05, 0, 25, 30) }]);
    assert.ok(r.geo);
    assert.equal(r.geo.geometry.type, "Polygon");
    assert.equal((r.geo.geometry.coordinates as unknown[]).length, 1, "pas d'anneau intérieur");
    // 1 350 m² + la fente comblée (0,05 × 30 = 1,5 m²).
    assert.ok(r.surface_m2 >= 1350 && r.surface_m2 <= 1353, `surface ${r.surface_m2}`);
  });
  it("chevauchement de quelques centimètres : surface sans double compte", () => {
    const r = unirParcelles([{ libelle: "A", geo: rect(0, 0, 20, 30) }, { libelle: "B", geo: rect(19.96, 0, 25.04, 30) }]);
    assert.equal(r.geo?.geometry.type, "Polygon");
    assert.ok(Math.abs(r.surface_m2 - 1351) <= 1, `surface ${r.surface_m2}`);
  });
  it("parcelle disjointe refusée avec un message ; l'ensemble de la première est gardé", () => {
    const r = unirParcelles([
      { libelle: "AI 0002", geo: rect(0, 0, 20, 30) }, { libelle: "AI 0003", geo: rect(20, 0, 25, 30) }, { libelle: "AI 0009", geo: rect(100, 0, 40, 40) },
    ]);
    assert.deepEqual(r.retenues, [0, 1]);
    assert.deepEqual(r.refusees.map((x) => x.raison), ["AI 0009 ne touche pas les autres parcelles : non ajoutée."]);
    assert.ok(Math.abs(r.surface_m2 - 1350) <= 1);
    const seule = unirParcelles([{ libelle: "AI 0002", geo: rect(0, 0, 20, 30) }, { libelle: "AI 0009", geo: rect(100, 0, 40, 40) }]);
    assert.deepEqual(seule.retenues, [0]);
    assert.equal(seule.refusees[0].raison, "AI 0009 ne touche pas AI 0002 : non ajoutée.");
  });
  it("un simple coin commun ne suffit pas ; une chaîne A–B–C est réunie même si A ne touche pas C", () => {
    const coin = unirParcelles([{ libelle: "A", geo: rect(0, 0, 20, 20) }, { libelle: "B", geo: rect(20, 20, 20, 20) }]);
    assert.deepEqual(coin.retenues, [0]);
    const chaine = unirParcelles([{ libelle: "A", geo: rect(0, 0, 20, 20) }, { libelle: "C", geo: rect(40, 0, 20, 20) }, { libelle: "B", geo: rect(20, 0, 20, 20) }]);
    assert.deepEqual(chaine.retenues, [0, 1, 2]);
    assert.ok(Math.abs(chaine.surface_m2 - 1200) <= 1);
  });
});

/** Cadastre simulé : AI 2 et AI 3 accolées, AI 9 à l'écart ; « panne » = le service répond 503. */
function cadastre(panne = false): { recuperer: Recuperer; urls: string[] } {
  const urls: string[] = [];
  const base: Record<string, Parcelle> = {
    "AI|0002": ign("AI", "0002", 0, 0, 40, 60.475),
    "AI|0003": ign("AI", "0003", 40, 0, 20, 60.475),
    "AI|0009": ign("AI", "0009", 200, 0, 30, 30),
  };
  const recuperer: Recuperer = async (url) => {
    urls.push(url);
    if (panne) return new Response("", { status: 503 });
    const q = new URL(url).searchParams;
    const f = q.get("code_insee") === "64065" ? base[`${q.get("section")}|${q.get("numero")}`] : undefined;
    return new Response(JSON.stringify({ type: "FeatureCollection", features: f ? [f] : [] }), { status: 200 });
  };
  return { recuperer, urls };
}

describe("recherche au cadastre (réponses simulées)", () => {
  it("« AI 2 + AI 3 » : deux requêtes, union, libellé, surface, IDU de chaque parcelle", async () => {
    const c = cadastre();
    const r = await rechercherParcelles("AI 2 + AI 3", { inseeConnu: "64065", recuperer: c.recuperer });
    assert.equal(r.etat, "ok");
    if (r.etat !== "ok") return;
    assert.equal(c.urls.length, 2);
    assert.equal(r.libelle, "Parcelles AI 0002 + AI 0003 · Ascain");
    assert.deepEqual(r.idus, ["64065000AI0002", "64065000AI0003"]);
    assert.ok(Math.abs(r.surface_m2 - 3628.5) <= 2, `surface ${r.surface_m2}`);
    assert.equal(r.geo.properties["contenance"], 40 * 60.475 + 20 * 60.475);
    assert.deepEqual(r.notes, []);
    // Chaîne de la visite : parcelleMimmoza garde les IDU (refs) ; la pose automatique aussi.
    const p = parcelleMimmoza(MAISON, r.geo, r.libelle);
    assert.ok(p);
    assert.deepEqual(p.refs, ["64065000AI0002", "64065000AI0003"]);
    assert.equal(p.idu, "64065000AI0002");
    assert.equal(p.insee, "64065");
    const pose = placerMaisonSurParcelle(MAISON, p, { recul_m: 3 });
    assert.deepEqual(pose.parcelle.refs, p.refs);
    assert.equal(pose.parcelle.pose, "auto");
  });
  it("une seule parcelle : libellé historique « Parcelle AI 0002 · Ascain »", async () => {
    const r = await rechercherParcelles("64065 AI 2", { recuperer: cadastre().recuperer });
    assert.equal(r.etat === "ok" && r.libelle, "Parcelle AI 0002 · Ascain");
    assert.equal(r.etat === "ok" && r.surface_m2, Math.round(40 * 60.475));
  });
  it("parcelle disjointe : posée sans elle, message clair", async () => {
    const r = await rechercherParcelles("AI 2 + AI 3 + AI 9", { inseeConnu: "64065", recuperer: cadastre().recuperer });
    assert.equal(r.etat, "ok");
    if (r.etat !== "ok") return;
    assert.deepEqual(r.parcelles, ["AI 0002", "AI 0003"]);
    assert.deepEqual(r.notes, ["AI 0009 ne touche pas les autres parcelles : non ajoutée."]);
  });
  it("introuvable : message par référence ; toutes introuvables = erreur", async () => {
    const r = await rechercherParcelles("AI 2 + AI 77", { inseeConnu: "64065", recuperer: cadastre().recuperer });
    assert.equal(r.etat === "ok" && r.notes[0], "AI 0077 introuvable au cadastre de la commune 64065.");
    const ko = await rechercherParcelles("AI 77 + AI 78", { inseeConnu: "64065", recuperer: cadastre().recuperer });
    assert.equal(ko.etat, "erreur");
    assert.equal(ko.etat === "erreur" && ko.motif, "introuvable");
    assert.match(ko.etat === "erreur" ? ko.message : "", /AI 0077 introuvable.*AI 0078 introuvable/);
  });
  it("cadastre indisponible, commune inconnue, saisie invalide : aucune pose, message", async () => {
    const panne = await rechercherParcelles("AI 2", { inseeConnu: "64065", recuperer: cadastre(true).recuperer });
    assert.equal(panne.etat === "erreur" && panne.motif, "indisponible");
    const c = cadastre();
    const commune = await rechercherParcelles("AI 2 + AI 3", { recuperer: c.recuperer });
    assert.equal(commune.etat === "erreur" && commune.motif, "commune");
    const saisie = await rechercherParcelles("AI 2 + bonjour", { inseeConnu: "64065", recuperer: c.recuperer });
    assert.equal(saisie.etat === "erreur" && saisie.message.startsWith("« bonjour » : référence non reconnue"), true);
    assert.equal(c.urls.length, 0, "aucune requête sans commune ni avec une saisie invalide");
  });
  it("doublon signalé, une seule requête par parcelle", async () => {
    const c = cadastre();
    const r = await rechercherParcelles("AI 2 + AI 2 + AI 3", { inseeConnu: "64065", recuperer: c.recuperer });
    assert.equal(c.urls.length, 2);
    assert.deepEqual(r.etat === "ok" && r.notes, ["AI 0002 saisie deux fois : comptée une fois."]);
  });
  it("libellé long raccourci à 80 caractères", () => {
    const l = libelleParcelles(Array.from({ length: 10 }, (_, i) => `AI 00${10 + i}`), "Saint-Jean-de-Luz");
    assert.ok(l.length <= 80);
    assert.equal(l, "10 parcelles (AI 0010 + …) · Saint-Jean-de-Luz");
  });
});

describe("refs enregistrées (sauvegardes)", () => {
  const BASE = { polygone_m: [[0, 0], [20, 0], [20, 30], [0, 30]], source: "mimmoza", libelle: "x", dx: 0, dy: 0, rot_deg: 0, idu: "64065000AI0002" };
  it("lues, filtrées (IDU valides, sans doublon), relues à l'identique", () => {
    const p = lireParcelle({ ...BASE, refs: ["64065000AI0002", "64065000ai0003", "64065000AI0003", "n'importe quoi", 12] });
    assert.deepEqual(p?.refs, ["64065000AI0002", "64065000AI0003"]);
    assert.deepEqual(lireParcelle(JSON.parse(JSON.stringify(p)))?.refs, p?.refs);
    assert.deepEqual(placementPourRendu(p)?.refs, ["64065000AI0002", "64065000AI0003"]);
  });
  it("ancienne sauvegarde sans refs : rien d'ajouté, le champ prend l'IDU ; export inchangé", () => {
    const p = lireParcelle(BASE);
    assert.ok(p);
    assert.equal("refs" in p, false);
    assert.deepEqual(refsParcelle(p), ["64065000AI0002"]);
    assert.equal("refs" in placementPourRendu(p)!, false);
    assert.deepEqual(refsParcelle(lireParcelle({ ...BASE, idu: undefined })), []);
    assert.deepEqual(refsParcelle(null), []);
  });
});
