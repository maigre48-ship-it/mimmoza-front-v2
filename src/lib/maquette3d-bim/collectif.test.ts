// src/lib/maquette3d-bim/collectif.test.ts — COLLECTIF-1 (17/12/2026). node --test (npm test).
// Décision d'Albé : un programme est chiffré comme un COLLECTIF dès qu'il compte au moins 3 logements ET des logements
// superposés ; sinon (maison, maisons en bande, visite d'un logement) le chiffrage d'avant est gardé AU CENTIME.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { quantifierMaquette, SECTION_SEMELLE, typologieConstructive, type QuantitatifMaquette } from "./quantitatifMaquette.ts";
import { chiffrerMaquette } from "./chiffrageMaquetteBim.ts";
import { dossierDepuisEntree } from "./dossierProposition.ts";
import { maquetteStudio } from "./__fixtures__/maquettesBim.ts";
import { lireMaquette, type Maquette, type PieceMaquette, type Pt } from "../maquette3d/modele.ts";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const pc = (id: string, titre: string, fonction: string, niveau: number, x: number, y = 0): PieceMaquette =>
  ({ id, titre, fonction, niveau, surface_m2: 12, polygone_m: rect(x, y, x + 4, y + 3) });
const mq = (pieces: PieceMaquette[], niveaux: number[], gaines?: Maquette["gaines"]): Maquette => ({
  titre: "essai", niveaux: niveaux.map((n) => ({ niveau: n, libelle: `N${n}`, altitude_m: n * 2.7, hauteur_m: 2.5 })) as unknown as Maquette["niveaux"],
  pieces, ouvertures: [], escaliers: [], meubles: [], source: "visite", ...(gaines ? { gaines } : {}),
} as Maquette);
const cuisine = (cle: string, niveau: number, x: number, y = 0) => pc(`${niveau}-b/${cle}-cuisine`, `Cuisine · ${cle}`, "cuisine", niveau, x, y);

const CAS = {
  visite: () => mq([pc("s", "Séjour", "séjour", 0, 0), pc("c", "Cuisine", "cuisine", 0, 4), pc("b", "Salle de bains", "salle de bains", 0, 8)], [0]),
  bandePlainPied: () => mq([0, 1, 2].map((i) => cuisine(`M${i}`, 0, i * 4)), [0]),
  bandeDuplex: () => mq([0, 1, 2].flatMap((i) => [cuisine(`M${i}`, 0, i * 4), pc(`1-b/M${i}-chambre`, `Chambre · M${i}`, "chambre", 1, i * 4)]), [0, 1]),
  deuxSuperposes: () => mq([cuisine("A01", 0, 0), cuisine("A02", 1, 0)], [0, 1]),
  troisSuperposes: (niveaux = [0, 1]) => mq([cuisine("A01", 0, 0), cuisine("A02", 0, 4), cuisine("A03", niveaux[niveaux.length - 1], 0)], niveaux),
};
const total = (q: QuantitatifMaquette) => chiffrerMaquette(q, { departement: "64" }).totalHT;
const ids = (q: QuantitatifMaquette) => q.postes.map((p) => p.id);

describe("COLLECTIF-1 — typologieConstructive (règle d'Albé)", () => {
  it("visite d'un logement, 2 logements superposés : maison", () => {
    assert.equal(typologieConstructive(CAS.visite()).typologie, "maison");
    const d = typologieConstructive(CAS.deuxSuperposes());
    assert.equal(d.typologie, "maison");
    assert.equal(d.superposes, true);
    assert.match(d.raison, /2 logements : chiffré comme une maison/);
  });

  it("maisons en bande (plain-pied ou duplex côte à côte) : maison, aucun logement superposé à un AUTRE", () => {
    for (const m of [CAS.bandePlainPied(), CAS.bandeDuplex()]) {
      const t = typologieConstructive(m);
      assert.equal(t.typologie, "maison");
      assert.equal(t.logements, 3);
      assert.equal(t.superposes, false);
      assert.match(t.raison, /sans logement superposé/);
    }
    assert.deepEqual(typologieConstructive(CAS.bandeDuplex()).niveauxLogements, [0, 1]);
  });

  it("3 logements dont un au-dessus d'un autre : collectif (règle des logements superposés)", () => {
    const t = typologieConstructive(CAS.troisSuperposes());
    assert.equal(t.typologie, "collectif");
    assert.equal(t.regle, "logements-superposes");
    assert.match(t.raison, /3 logements dont des logements superposés \(niveaux RDC, R\+1\)/);
  });

  it("règle d'avant gardée : gaine dessinée → collectif ; nombre imposé sans logement repéré → maison", () => {
    const g = typologieConstructive(mq([pc("s", "Séjour", "séjour", 0, 0)], [0], [{ niveau: 0, polygone_m: rect(5, 0, 7, 2) }]));
    assert.deepEqual([g.typologie, g.regle], ["collectif", "gaine-ou-niveaux"]);
    const i = typologieConstructive(CAS.visite(), 12);
    assert.deepEqual([i.typologie, i.logements, i.superposes], ["maison", 12, false]);
    assert.match(i.raison, /logements non repérés/);
  });
});

describe("COLLECTIF-1 — maisons, visites et collectifs d'avant : chiffrage INCHANGÉ au centime", () => {
  // Totaux relevés sur main (fe22092e, MEP 53) avant COLLECTIF-1, barème × 1,03 (64).
  const maisonDemo = (): Maquette => lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8"))).maquette!;
  const attendus: [string, () => Maquette, number, boolean][] = [
    ["maison de démonstration (visite-demo)", maisonDemo, 245152.03, true],
    ["maquette du Studio (gaine : collectif d'avant)", maquetteStudio, 234106.66, false],
  ];
  for (const [nom, f, t, maison] of attendus) {
    it(nom, () => {
      const q = quantifierMaquette(f());
      assert.equal(q.maison, maison);
      assert.equal(total(q), t);
    });
  }
  const sansMeubles: [string, () => Maquette, number][] = [
    ["visite d'un logement", CAS.visite, 86350.53],
    ["3 maisons en bande de plain-pied", CAS.bandePlainPied, 136385.25],
    ["3 maisons en bande en duplex", CAS.bandeDuplex, 168410.01],
    ["2 logements superposés", CAS.deuxSuperposes, 91192.14],
  ];
  for (const [nom, f, t] of sansMeubles) {
    it(nom, () => {
      const q = quantifierMaquette(f(), { meubles: [] });
      assert.equal(q.maison, true);
      assert.equal(total(q), t);
      assert.ok(q.hypotheses.includes("Maison individuelle supposée (pas de gaine d’ascenseur, au plus R+2) : maçonnerie de blocs 20 cm, escalier bois."));
    });
  }
});

describe("COLLECTIF-1 — ascenseur : obligatoire à partir de R+3, jamais inventé", () => {
  it("collectif R+1 sans gaine : ni ascenseur ni constat", () => {
    const q = quantifierMaquette(CAS.troisSuperposes(), { meubles: [] });
    assert.equal(q.maison, false);
    assert.ok(!q.postes.some((p) => p.lot === "17"));
    assert.ok(!q.nonQuantifie.some((x) => x.lot === "17"));
  });
  it("collectif R+3 sans gaine : ascenseur signalé non quantifié (lot 17), rien de chiffré", () => {
    const q = quantifierMaquette(CAS.troisSuperposes([0, 1, 2, 3]), { meubles: [] });
    assert.ok(!q.postes.some((p) => p.lot === "17"));
    const c = q.nonQuantifie.find((x) => x.lot === "17");
    assert.ok(c);
    assert.match(c!.raison, /collectif R\+3 : ascenseur obligatoire à partir de R\+3/);
  });
});

describe("COLLECTIF-1 — maquette proposée d'Ascain (12 logements superposés, R+1, 64) chiffrée comme un collectif", () => {
  const p = proposerPlan(ENTREE_ASCAIN);
  assert.ok(p.ok);
  if (!p.ok) return;
  const q = quantifierMaquette(p.maquette, { meubles: [] });
  const ch = chiffrerMaquette(q, { departement: "64" });
  const m = (c: string) => ch.lots.find((x) => x.code === c)?.montantHT;

  it("typologie collectif, raison dite dans les hypothèses", () => {
    assert.equal(q.maison, false);
    assert.equal(q.typologie.regle, "logements-superposes");
    assert.ok(q.hypotheses.includes("Logement collectif supposé : voiles béton armé, escalier béton."));
    assert.ok(q.hypotheses.some((h) => /^Collectif : 12 logements dont des logements superposés/.test(h)));
  });

  it("ouvrages collectifs de la grille : voiles béton, escalier béton, branchements du bâtiment, semelles de collectif, ITE", () => {
    const t = ids(q);
    assert.ok(t.includes("03.voile-beton-ext-20.RDC") && t.includes("03.voile-beton-refend-18.R+1"));
    assert.ok(!t.some((x) => /maconnerie-bloc|refend-maconne|escalier-bois|branchements-concessionnaires-maison|ravalement-enduit|doublage-isolant/.test(x)), t.join(" "));
    assert.equal(q.postes.find((x) => x.id === "03.escalier-ba-volee.RDC")?.quantite, 3);
    assert.equal(q.postes.find((x) => x.id === "01.branchements-concessionnaires.logement")?.quantite, 1);
    const [lg, h] = SECTION_SEMELLE.collectif;
    assert.equal(q.postes.find((x) => x.id === "02.semelle-filante-ba.logement")?.quantite, Math.round(q.perimetreM * lg * h * 100) / 100);
    assert.ok(t.includes("06.ite-enduit.RDC"));
    const gc = q.postes.find((x) => x.id === "08.garde-corps-tremie.R+1");
    assert.ok(gc && gc.quantite === null && gc.raisonNonChiffre);
    assert.ok(!q.postes.some((x) => x.lot === "17"), "R+1 : pas d'ascenseur");
  });

  it("montants par lot (barème × 1,03 du 64) et total", () => {
    const attendus: Record<string, number> = {
      "00": 92023.81, "01": 61917.62, "02": 72778.77, "03": 457292.39, "04": 95704.1, "06": 103307.46, "07": 125575.55,
      "09": 33318.11, "10": 29664, "11": 61769.93, "12": 33847.45, "13": 96685.11, "14": 102759.5, "15": 129162, "16": 103535.39,
    };
    for (const [c, v] of Object.entries(attendus)) assert.equal(m(c), v, `lot ${c}`);
    assert.equal(ch.totalHT, 1599341.19);
    assert.equal(Math.round(ch.totalHT / p.bilan.shab_m2 * 100) / 100, 1870.57);
  });

  it("M12a (dossier de la proposition) : même total que la vue BIM", () => {
    const r = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: "2026-12-17T10:00:00.000Z", departement: "64" });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(Math.round(r.dossier.chiffrage.total_ht * 100), Math.round(ch.totalHT * 100));
  });
});
