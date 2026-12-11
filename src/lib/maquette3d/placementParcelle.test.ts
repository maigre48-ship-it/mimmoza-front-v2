// Pose de la maison sur la parcelle, jardin qui suit, placement transmis au rendu (11/12/2026).
// node --import ./scripts/crochets-tests.mjs --test src/lib/maquette3d/placementParcelle.test.ts
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireMaquette, type Maquette, type Pt } from "./modele.ts";
import { CATALOGUE_INTEGRE, estJardin } from "./catalogue.ts";
import { EXTERIEUR_DEFAUT, contourJardin, lireExterieur, type ReglagesExterieur } from "./exterieur.ts";
import { amenagerJardin } from "./jardinAuto.ts";
import { contourPlace, parcelleMimmoza, partHorsParcelle, placementPourRendu, type ReglageParcelle } from "./parcelle.ts";
import { directionJardin, directionPorteEntree, distanceSignee, empriseRdc, enveloppeConvexe, placerMaisonSurParcelle } from "./placementParcelle.ts";
import { coinsElement, dansContour, elementsPoses, reposerJardin } from "./jardinSuitParcelle.ts";
import { maquetteComplete } from "./maquetteComplete.ts";
import { siteDepuis } from "../studio/commandeProMaquette.ts";
import { construireMaquetteArchitecte, validerMaquetteArchitecte } from "../studio/maquetteArchitecte.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

/** Parcelle en coordonnées métriques (Lambert 93 fictif) → ReglageParcelle « mimmoza » posée par défaut. */
const parcelle = (m: Maquette, pts: Pt[], libelle: string): ReglageParcelle => {
  const p = parcelleMimmoza(m, { type: "Feature", properties: { idu: "64065000AI0002", code_insee: "64065" }, geometry: { type: "Polygon", coordinates: [pts.map(([x, y]) => [330000 + x, 6260000 + y])] } }, libelle);
  assert.ok(p);
  return p;
};
// Trapèze de 2 419 m² (base 70 m, sommet 50,95 m, hauteur 40 m) — comme la parcelle AI 0002 d'Ascain.
const TRAPEZE: Pt[] = [[0, 0], [70, 0], [60.475, 40], [9.525, 40]];
// Parcelle en L : 40 × 20 m plus un bras de 20 × 30 m.
const EN_L: Pt[] = [[0, 0], [40, 0], [40, 20], [20, 20], [20, 50], [0, 50]];

/** Plus petite distance (signée) des sommets du rez-de-chaussée au contour placé. */
const reculMaison = (m: Maquette, p: ReglageParcelle): number => {
  const c = contourPlace(p);
  return Math.min(...empriseRdc(m).map((q) => distanceSignee(q, c)));
};

describe("pose de la maison sur la parcelle", () => {
  it("lit la porte d'entrée (façade nord de la démo) et le jardin (baie du séjour, au sud)", () => {
    const m = demo();
    const env = enveloppeConvexe(empriseRdc(m));
    const arr = (v: number) => Math.round(v * 100) / 100 + 0;
    assert.deepEqual(directionPorteEntree(m, env, [5, 2.75])?.map(arr), [0, 1]);
    assert.deepEqual(directionJardin(m, [5, 2.75])?.map(arr), [0, -1]);
  });

  it("trapèze de 2 419 m² : maison entièrement dedans, recul de 3 m respecté, porte face à la limite la plus longue", () => {
    const m = demo();
    const p = parcelle(m, TRAPEZE, "Parcelle AI 0002");
    assert.equal(Math.round(p.surface_m2), 2419);
    const r = placerMaisonSurParcelle(m, p, { recul_m: 3 });
    assert.equal(r.dedans, true);
    assert.equal(r.reculRespecte, true, r.message);
    assert.equal(partHorsParcelle(m, contourPlace(r.parcelle)), 0);
    assert.ok(reculMaison(m, r.parcelle) >= 2.95, `recul ${reculMaison(m, r.parcelle)}`);
    assert.equal(r.porteVersLimiteLongue, true, r.message);
    assert.match(r.message, /Maison posée sur la parcelle/);
    // Le jardin (côté baie) a plus de terrain que l'entrée (côté rue) : la maison est près de la limite longue.
    assert.ok(r.reculMin_m < 8, `maison au fond du terrain ? recul ${r.reculMin_m}`);
  });

  it("parcelle en L : maison entièrement dans un bras, recul respecté ; recul réglable", () => {
    const m = demo();
    const p = parcelle(m, EN_L, "Parcelle en L");
    for (const recul of [3, 5]) {
      const r = placerMaisonSurParcelle(m, p, { recul_m: recul });
      assert.equal(r.reculRespecte, true, `${recul} m : ${r.message}`);
      assert.ok(reculMaison(m, r.parcelle) >= recul - 0.05, `recul voulu ${recul}, obtenu ${reculMaison(m, r.parcelle)}`);
    }
  });

  it("parcelle trop petite : meilleur placement gardé et message clair", () => {
    const m = demo();
    const r = placerMaisonSurParcelle(m, parcelle(m, [[0, 0], [8, 0], [8, 8], [0, 8]], "Petite parcelle"), { recul_m: 3 });
    assert.equal(r.dedans, false);
    assert.ok(r.partHors < 1);
    assert.match(r.message, /ne tient pas dans la parcelle/);
  });

  it("parcelle du projet (source « maquette ») : déjà à sa place, rien ne bouge", () => {
    const m = demo();
    const p: ReglageParcelle = { polygone_m: [[-10, -10], [30, -10], [30, 30], [-10, 30]], source: "maquette", libelle: "Parcelle du projet", surface_m2: 1600, dx: 0, dy: 0, rot_deg: 0 };
    assert.equal(placerMaisonSurParcelle(m, p).parcelle, p);
  });
});

describe("le jardin suit la parcelle", () => {
  it("après un changement de parcelle : aucun élément de jardin hors du contour, la haie suit le contour, mêmes éléments", () => {
    const m = demo();
    const tout = { allee: true, terrasse: true, arbres: true, garage: true, piscine: true, portique: true };
    // Jardin d'abord posé dans le rectangle autour de la maison (situation de la capture d'Albé).
    const avant = amenagerJardin(m, m.meubles, CATALOGUE_INTEGRE, { parcelle: null, jardin_m: 6 }, tout).meubles;
    const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));
    const jardinAvant = avant.filter((x) => estJardin(parId.get(x.catalogue)!));
    assert.ok(jardinAvant.some((x) => x.catalogue === "piscine") && jardinAvant.some((x) => x.catalogue === "haie"));
    // Garage posé : on garde ~8 m devant l'entrée pour lui et son accès (comme la visite le fait).
    const place = placerMaisonSurParcelle(m, parcelle(m, TRAPEZE, "Parcelle AI 0002"), { recul_m: 3, devant_m: 8 }).parcelle;
    const ext: ReglagesExterieur = { ...EXTERIEUR_DEFAUT, parcelle: place, terrain: "pelouse" };
    const j = reposerJardin(m, avant, CATALOGUE_INTEGRE, ext);
    assert.equal(j.change, true);
    const contour = contourJardin(m, ext);
    const jardin = j.meubles.filter((x) => estJardin(parId.get(x.catalogue)!));
    for (const x of jardin) assert.ok(dansContour(x, parId.get(x.catalogue)!, contour), `${x.catalogue} hors parcelle (${x.x}, ${x.y})`);
    // Piscine, garage, terrasse : entiers dans la parcelle.
    for (const id of ["piscine", "garage", "terrasse-bois"]) {
      const x = jardin.find((y) => y.catalogue === id);
      if (x) for (const [cx, cy] of coinsElement(x, parId.get(id)!)) assert.ok(distanceSignee([cx, cy], contour) > -0.06, `${id} déborde`);
    }
    // Haie le long du NOUVEAU contour : chaque tronçon à moins de 1,5 m d'une limite.
    const haies = jardin.filter((x) => x.catalogue === "haie");
    assert.ok(haies.length > 10, `${haies.length} tronçons de haie`);
    for (const h of haies) assert.ok(Math.abs(distanceSignee([h.x, h.y], contour)) < 1.5, `haie à ${distanceSignee([h.x, h.y], contour)} m de la limite`);
    // Mêmes cases qu'avant ; les meubles de l'intérieur n'ont pas bougé.
    assert.deepEqual(elementsPoses(jardin), elementsPoses(jardinAvant));
    const interieur = (l: typeof avant) => l.filter((x) => !estJardin(parId.get(x.catalogue)!)).map((x) => `${x.id}@${x.x},${x.y}`).sort();
    assert.deepEqual(interieur(j.meubles), interieur(avant));
  });

  it("sans jardin posé : rien n'est ajouté", () => {
    const m = demo();
    const r = reposerJardin(m, m.meubles, CATALOGUE_INTEGRE, { ...EXTERIEUR_DEFAUT, parcelle: parcelle(m, TRAPEZE, "P") });
    assert.equal(r.change, false);
    assert.equal(r.meubles, m.meubles);
  });

  it("recul aux limites : réglage lu et borné", () => {
    assert.equal(lireExterieur({}).recul_m, 3);
    assert.equal(lireExterieur({ recul_m: 5 }).recul_m, 5);
    assert.equal(lireExterieur({ recul_m: 99 }).recul_m, 20);
  });
});

describe("le placement part au rendu Unreal", () => {
  it("fiche (site) et maquette-complete.json portent idu, insee, centre WGS84, contour placé, dx, dy, rot_deg", () => {
    const m = demo();
    const p0 = parcelle(m, TRAPEZE, "Parcelle AI 0002");
    const p = placerMaisonSurParcelle(m, p0, { recul_m: 3 }).parcelle;
    const pl = placementPourRendu(p)!;
    assert.deepEqual(pl.polygone_m, contourPlace(p).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
    assert.equal(pl.idu, "64065000AI0002");
    assert.equal(pl.insee, "64065");
    assert.ok(pl.centre_wgs84 === undefined || pl.centre_wgs84.length === 2);
    assert.deepEqual([pl.dx, pl.dy, pl.rot_deg, pl.orientation_nord_deg], [p.dx, p.dy, p.rot_deg, Math.round(p.rot_deg * 10) / 10]);

    const site = siteDepuis({ parcelleJardin: p, selection: { focusParcelId: p.idu ?? null, communeInsee: p.insee ?? null }, placement: pl });
    assert.ok(site?.placement);
    assert.deepEqual(site!.placement!.polygone_m, pl.polygone_m);
    assert.equal(site!.placement!.rot_deg, p.rot_deg);
    // Le serveur (commande-image-v1) accepte la fiche avec le placement, et refuse un placement mal formé.
    const U = "00000000-0000-4000-8000-000000000001";
    const E = `sha256:ab12cd34${"0".repeat(56)}`;
    const fiche = (s: unknown) => JSON.parse(JSON.stringify({
      ...construireMaquetteArchitecte({ chemin: `${U}/demo/20261211T081500Z-ab12cd34.glb`, json: `${U}/demo/20261211T081500Z-ab12cd34/maquette-complete.json`, empreinte: E, maquetteId: "demo", titre: "Démo", site: null }),
      site: s,
    }));
    const ok = validerMaquetteArchitecte(fiche(site), U);
    assert.ok(ok.ok, ok.ok ? "" : ok.message);
    assert.deepEqual(ok.ok && ok.valeur.site?.placement?.polygone_m, pl.polygone_m);
    assert.equal(validerMaquetteArchitecte(fiche({ ...site, placement: { ...site!.placement, rot_deg: "nord" } }), U).ok, false);

    const c = maquetteComplete({ maquette: m, meubles: m.meubles, finitions: {}, exterieur: { ...EXTERIEUR_DEFAUT, parcelle: p }, cree_le: "2026-12-11T14:00:00.000Z", empreinte_glb: `sha256:${"0".repeat(64)}` });
    assert.deepEqual(c.parcelle_placee, pl);
    assert.equal(maquetteComplete({ maquette: m, meubles: [], finitions: {}, exterieur: EXTERIEUR_DEFAUT, cree_le: "x", empreinte_glb: "y" }).parcelle_placee, null);
  });
});
