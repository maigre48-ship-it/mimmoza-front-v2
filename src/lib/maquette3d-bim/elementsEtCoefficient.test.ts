// src/lib/maquette3d-bim/elementsEtCoefficient.test.ts — MAQUETTE-BIM-2 (11/12/2026) (Vitest)
// Quantité et montant de l'objet cliqué SEUL, ouvrages de l'opération (chantier, VRD, fondations, combles, terrasse),
// coefficient régional du Studio appliqué au barème (ou mention « hors coefficient régional »).
//   npx vitest run src/lib/maquette3d-bim
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { aire, distance, lireMaquette, troncons, type Maquette, type Pt } from "../maquette3d/modele";
import { EXTERIEUR_DEFAUT } from "../maquette3d/exterieur";
import { parcelleMaquette } from "../maquette3d/parcelle";
import { GRILLE_STUDIO } from "./grilleReferenceStudio";
import { quantifierMaquette, SECTION_SEMELLE, type PosteMaquette, type QuantitatifMaquette } from "./quantitatifMaquette";
import { elementDuPoste, rattacher, type MarqueObjet } from "./rattachement";
import { chiffrerMaquette, coefficientDeLaMaquette, departementDeLaMaquette, partDeLigne, type ChiffrageBimMaquette } from "./chiffrageMaquetteBim";
import { ancreObjet } from "./recoloration";
import { maquetteStudio } from "./__fixtures__/maquettesBim";

function maisonDemo(): Maquette {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  if (!r.ok) throw new Error(r.erreur);
  return r.maquette;
}
const GRILLE = new Map(GRILLE_STUDIO.map((g) => [g.ouvrage, g]));
const r2 = (v: number): number => Math.round(v * 100 + 1e-7) / 100;
const cents = (v: number): number => Math.round(v * 100);
const poste = (q: QuantitatifMaquette, id: string): PosteMaquette => {
  const p = q.postes.find((x) => x.id === id);
  if (!p) throw new Error(`poste ${id} absent : ${q.postes.map((x) => x.id).join(", ")}`);
  return p;
};
const milieu = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** Total = somme des lots ; lot = somme des lignes ; aucune ligne chiffrée sans source ni prix unitaire. */
function totalEtSources(c: ChiffrageBimMaquette): void {
  expect(cents(c.totalHT)).toBe(c.lots.reduce((s, l) => s + cents(l.montantHT ?? 0), 0));
  for (const l of c.lots) {
    expect(cents(l.montantHT ?? 0)).toBe(l.lignes.reduce((s, x) => s + cents(x.montantHT ?? 0), 0));
    for (const x of l.lignes) {
      if (x.montantHT === null) { expect(x.motif, x.id).toBeTruthy(); continue; }
      expect(x.prixUnitaireHT, x.id).not.toBeNull();
      expect(x.sourcePrix, x.id).toMatch(/grille de référence Mimmoza|Grille publiée|DPGF du projet/);
      expect(cents(x.montantHT)).toBe(cents(x.quantite! * x.prixUnitaireHT!));
    }
  }
}

describe("quantité et montant de l'objet cliqué seul", () => {
  const m = maisonDemo();
  const q = quantifierMaquette(m);
  const c = chiffrerMaquette(q);
  const H0 = m.niveaux.find((n) => n.niveau === 0)!.hauteur_m;

  it("la somme des éléments de chaque poste égale sa quantité", () => {
    for (const p of q.postes) {
      if (p.quantite === null) { expect(p.elements).toEqual([]); continue; }
      expect(p.elements.length, p.id).toBeGreaterThan(0);
      expect(Math.abs(p.elements.reduce((s, e) => s + e.quantite, 0) - p.quantite), p.id).toBeLessThanOrEqual(0.01 * p.elements.length);
    }
  });

  it("mur de façade : la surface de SON tronçon, au prix unitaire de la ligne, à côté du total de la ligne", () => {
    const t = troncons(m, 0).find((x) => x.exterieur && x.type === "plein" && distance(x.a, x.b) > 1)!;
    const L = distance(t.a, t.b);
    const marque: MarqueObjet = { role: "facade", detail: "plein", niveau: 0, face: "S" };
    const r = rattacher(marque, q);
    expect(r.type).toBe("postes");
    const p03 = poste(q, "03.maconnerie-bloc-20.RDC");
    const e = elementDuPoste(p03, marque, milieu(t.a, t.b))!;
    expect(e.quantite).toBe(r2(L * H0));
    expect(e.ligneEntiere).toBe(false);
    expect(e.quantite).toBeLessThan(p03.quantite!);
    const l = c.lignesParPoste[p03.id];
    const part = partDeLigne(l, e.quantite);
    expect(part.montantHT).toBe(r2(e.quantite * GRILLE.get("maconnerie-bloc-20")!.prixHT));
    expect(part.montantHT!).toBeLessThan(l.montantHT!);
    // Même tronçon, autres lots de la fiche : enduit (06) et doublage (09) = même surface.
    expect(elementDuPoste(poste(q, "06.ravalement-enduit.RDC"), marque, milieu(t.a, t.b))!.quantite).toBe(e.quantite);
    expect(elementDuPoste(poste(q, "09.doublage-isolant.RDC"), marque, milieu(t.a, t.b))!.quantite).toBe(e.quantite);
    // Ancre d'un autre niveau : pas de correspondance.
    expect(elementDuPoste(p03, { ...marque, niveau: 1 }, milieu(t.a, t.b))).toBeNull();
  });

  it("fenêtre : sa surface en tableau et son appui ; mur autour : surface nette", () => {
    const t = troncons(m, 1).find((x) => x.exterieur && x.type === "fenetre")!;
    const L = distance(t.a, t.b);
    const a = milieu(t.a, t.b);
    const vitrage: MarqueObjet = { role: "vitrage", detail: "fenetre", niveau: 1, face: "N" };
    const pF = poste(q, "07.fenetre-alu.R+1");
    const e = elementDuPoste(pF, vitrage, a)!;
    expect(e.quantite).toBe(r2(L * 1.25)); // allège 0,90 m → 2,15 m (dessin de la maquette)
    expect(partDeLigne(c.lignesParPoste[pF.id], e.quantite).montantHT).toBe(r2(r2(L * 1.25) * 950));
    expect(elementDuPoste(poste(q, "06.appui-fenetre.R+1"), vitrage, a)!.quantite).toBe(r2(L));
    const H1 = m.niveaux.find((n) => n.niveau === 1)!.hauteur_m;
    expect(elementDuPoste(poste(q, "03.maconnerie-bloc-20.R+1"), { role: "facade", detail: "fenetre", niveau: 1 }, a)!.quantite).toBe(r2(L * H1 - L * 1.25));
  });

  it("sol, plafond, dalle, pignon, toiture, équipement par logement", () => {
    const parentale = m.pieces.find((p) => p.id === "parentale")!;
    const sol: MarqueObjet = { role: "sol", niveau: 1, piece: "parentale" };
    const ePar = elementDuPoste(poste(q, "12.parquet-contrecolle.R+1"), sol, null)!;
    expect(ePar.quantite).toBe(r2(aire(parentale.polygone_m)));
    expect(elementDuPoste(poste(q, "03.plancher-dalle-pleine-20.R+1"), sol, null)!.quantite).toBeGreaterThan(0);
    // Dalle du RDC : d'un seul tenant dans la scène → toute la ligne.
    const d = elementDuPoste(poste(q, "02.dallage-terre-plein.RDC"), { role: "dalle", niveau: 0 }, null)!;
    expect(d.quantite).toBe(80);
    expect(d.ligneEntiere).toBe(true);
    // Pignon : l'un des deux pignons identiques.
    const pg = poste(q, "03.maconnerie-bloc-20.toit");
    expect(elementDuPoste(pg, { role: "facade", detail: "pignon", face: "E" }, null)!.quantite).toBe(r2(pg.quantite! / 2));
    const couv = elementDuPoste(poste(q, "04.couverture-tuile.toit"), { role: "couverture", detail: "tuile" }, null)!;
    expect(couv.ligneEntiere).toBe(true);
    expect(couv.quantite).toBe(poste(q, "04.couverture-tuile.toit").quantite);
    // Plinthe : comprise dans le revêtement de la pièce, non isolable.
    expect(elementDuPoste(poste(q, "11.carrelage-sol.RDC"), { role: "autre", detail: "plinthe", niveau: 0, pieces: ["sejour"] }, [0, 0])).toBeNull();
    // Volet / porte : une unité.
    const tp = troncons(m, 0).find((x) => !x.exterieur && x.type === "porte")!;
    expect(elementDuPoste(poste(q, "10.porte-interieure.RDC"), { role: "porte_interieure", niveau: 0, detail: "vantail" }, milieu(tp.a, tp.b))!.quantite).toBe(1);
  });

  it("ancre lue dans la scène : groupe du tronçon posé au milieu du segment (x, −y)", () => {
    const niveau = new THREE.Group(); niveau.userData.mz = { niveau: 1 };
    const g = new THREE.Group(); g.position.set(3.25, 0, -7.5); g.rotation.y = 0.4; niveau.add(g);
    const pave = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); pave.userData.mz = { role: "facade", detail: "plein", niveau: 1 }; g.add(pave);
    const sol = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); sol.userData.mz = { role: "sol", niveau: 1, piece: "x" }; niveau.add(sol);
    const toit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); toit.userData.mz = { role: "couverture" };
    new THREE.Scene().add(niveau, toit);
    expect(ancreObjet(pave)).toEqual([3.25, 7.5]);
    expect(ancreObjet(sol)).toBeNull();
    expect(ancreObjet(toit)).toBeNull();
  });
});

describe("ouvrages de l'opération : chantier, VRD, fondations, combles, terrasse de plain-pied", () => {
  const m = maisonDemo();
  const q = quantifierMaquette(m);
  const c = chiffrerMaquette(q);
  const perimetre = troncons(m, 0).filter((t) => t.exterieur && t.type !== "garde_corps").reduce((s, t) => s + distance(t.a, t.b), 0);

  it("quantités déduites de l'emprise, du périmètre et des surfaces (règles du Studio)", () => {
    expect(q.empriseM2).toBe(80);
    expect(q.perimetreM).toBe(r2(perimetre));
    const [lg, h] = SECTION_SEMELLE.maison;
    expect(poste(q, "02.semelle-filante-ba.logement").quantite).toBe(r2(perimetre * lg * h));
    expect(poste(q, "01.terrassement-pleine-masse.logement").quantite).toBe(r2(80 * 0.4 + perimetre * lg * 0.8));
    expect(poste(q, "01.evacuation-deblais.logement").quantite).toBe(poste(q, "01.terrassement-pleine-masse.logement").quantite);
    expect(poste(q, "01.decapage-terre-vegetale.logement").quantite).toBe(r2(80 + perimetre * 3 + 36));
    expect(poste(q, "01.branchements-concessionnaires-maison.logement").quantite).toBe(1);
    const sdp = m.pieces.filter((p) => !/balcon|terrasse/i.test(`${p.fonction} ${p.titre}`)).reduce((s, p) => s + aire(p.polygone_m), 0);
    expect(poste(q, "00.installation-chantier.logement").quantite).toBeCloseTo(sdp, 1);
    const dernier = m.pieces.filter((p) => p.niveau === 1 && !/balcon|terrasse/i.test(`${p.fonction} ${p.titre}`)).reduce((s, p) => s + aire(p.polygone_m), 0);
    expect(poste(q, "04.isolation-combles.toit").quantite).toBeCloseTo(dernier, 1);
    const terrasse = m.pieces.filter((p) => p.niveau === 0 && /terrasse/i.test(`${p.fonction} ${p.titre}`)).reduce((s, p) => s + aire(p.polygone_m), 0);
    expect(poste(q, "18.cheminement-pave.RDC").quantite).toBe(r2(terrasse));
    // Ce qui ne se déduit pas de la maquette reste dit « non compté », avec sa raison.
    const objets = q.nonQuantifie.map((n) => n.objet).join(" | ");
    expect(objets).toMatch(/réseaux enterrés/);
    expect(objets).not.toMatch(/fondations|installation de chantier|isolation des combles/);
  });

  it("chaque nouvel ouvrage existe dans la grille (même lot, même unité) et porte un prix sourcé", () => {
    for (const id of ["00.installation-chantier.logement", "01.decapage-terre-vegetale.logement", "01.terrassement-pleine-masse.logement", "01.evacuation-deblais.logement",
      "01.branchements-concessionnaires-maison.logement", "02.semelle-filante-ba.logement", "04.isolation-combles.toit", "18.cheminement-pave.RDC"]) {
      const p = poste(q, id);
      const g = GRILLE.get(p.ouvrage!)!;
      expect(g, id).toBeDefined();
      expect([g.lot, g.unite]).toEqual([p.lot, p.unite]);
      const l = c.lignesParPoste[id];
      expect(l.prixUnitaireHT).toBe(g.prixHT);
      expect(l.sourcePrix).toMatch(/grille de référence Mimmoza/);
    }
    totalEtSources(c);
    expect(c.complet).toBe(true);
  });

  it("parcelle choisie : décapage = surface de la parcelle ; collectif : branchements collectifs, semelles 0,60 × 0,50", () => {
    const parcelle = parcelleMaquette([[-10, -10], [20, -10], [20, 10], [-10, 10]]);
    const qp = quantifierMaquette(m, { exterieur: { ...EXTERIEUR_DEFAUT, parcelle } });
    expect(poste(qp, "01.decapage-terre-vegetale.logement").quantite).toBe(600);
    const qs = quantifierMaquette(maquetteStudio());
    expect(poste(qs, "01.branchements-concessionnaires.logement").quantite).toBe(1);
    expect(poste(qs, "02.semelle-filante-ba.logement").quantite).toBe(r2(26 * 0.6 * 0.5));
    expect(poste(qs, "02.dallage-terre-plein.RDC").elements.map((e) => e.cle)).toEqual(["dalle:0"]);
    totalEtSources(chiffrerMaquette(qs));
  });
});

describe("coefficient régional du Studio", () => {
  const q = quantifierMaquette(maisonDemo());
  const sans = chiffrerMaquette(q);

  it("département lu sur la parcelle (INSEE, IDU), Corse et outre-mer", () => {
    expect(departementDeLaMaquette({ parcelle: { insee: "64102" } })).toBe("64");
    expect(departementDeLaMaquette({ parcelle: { idu: "2A004000AB0123" } })).toBe("2A");
    expect(departementDeLaMaquette({ parcelle: { insee: "97411" } })).toBe("974");
    expect(departementDeLaMaquette({ parcelle: null })).toBeNull();
    expect(departementDeLaMaquette(null)).toBeNull();
    expect(coefficientDeLaMaquette("99")).toBeNull();
  });

  it("appliqué au barème quand le département est connu, cité ligne par ligne ; total = somme des lots", () => {
    const k = coefficientDeLaMaquette("64")!;
    expect(k.coefficient).toBe(1.03); // Pyrénées-Atlantiques : écart départemental de la table du Studio
    const c = chiffrerMaquette(q, { departement: "64" });
    expect(c.coefficientRegional).toBe(1.03);
    expect(c.departement).toBe("64");
    totalEtSources(c);
    for (const l of c.lots.flatMap((x) => x.lignes).filter((x) => x.source === "bareme")) {
      expect(l.prixUnitaireHT).toBe(r2(GRILLE.get(l.ouvrage!)!.prixHT * 1.03));
      expect(l.coefficientRegional).toBe(1.03);
      expect(l.sourcePrix).toMatch(/coefficient régional ×1,03 \(département 64, Nouvelle-Aquitaine\)/);
    }
    expect(c.sources.join(" ")).toMatch(/× coefficient régional ×1,03 \(département 64, Nouvelle-Aquitaine\) — coefficient régional Mimmoza/);
    expect(c.totalHT).toBeGreaterThan(sans.totalHT);
    expect(c.totalHT).toBeLessThan(sans.totalHT * 1.031);
  });

  it("sinon : « hors coefficient régional », dit dans les sources et sur chaque ligne", () => {
    expect(sans.coefficientRegional).toBe(1);
    expect(sans.departement).toBeNull();
    expect(sans.sources.join(" ")).toMatch(/hors coefficient régional \(département de la maquette non connu/);
    for (const l of sans.lots.flatMap((x) => x.lignes).filter((x) => x.source === "bareme")) expect(l.sourcePrix).toMatch(/hors coefficient régional/);
    const inconnu = chiffrerMaquette(q, { departement: "99" });
    expect(inconnu.coefficientRegional).toBe(1);
    expect(inconnu.sources.join(" ")).toMatch(/département « 99 » absent de la table du Studio/);
    expect(cents(inconnu.totalHT)).toBe(cents(sans.totalHT));
  });
});
