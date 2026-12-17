// src/lib/maquette3d-bim/lotsTechniques.test.ts — LOTS-TECHNIQUES-1 (17/12/2026). node --test (npm test).
// Lots 14 (plomberie), 15 (chauffage, ventilation) et 16 (électricité) de la maquette : un ensemble par logement pour
// CHAQUE logement, parties communes au m² SDP pour un bâtiment de plusieurs logements ; les autres lots ne bougent pas.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { compterLogements, quantifierMaquette, type QuantitatifMaquette } from "./quantitatifMaquette.ts";
import { chiffrerMaquette } from "./chiffrageMaquetteBim.ts";
import { dossierDepuisEntree } from "./dossierProposition.ts";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import type { Maquette, PieceMaquette, Pt } from "../maquette3d/modele.ts";

const TECHNIQUES = ["14", "15", "16"];
const poste = (q: QuantitatifMaquette, id: string) => {
  const p = q.postes.find((x) => x.id === id);
  assert.ok(p, `poste ${id} absent`);
  return p!;
};
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const piece = (id: string, titre: string, fonction: string, x: number): PieceMaquette =>
  ({ id, titre, fonction, niveau: 0, surface_m2: 12, polygone_m: rect(x, 0, x + 4, 3) });
const maquetteSimple = (pieces: PieceMaquette[]): Maquette => ({
  titre: "essai", niveaux: [{ niveau: 0, libelle: "RDC", altitude_m: 0, hauteur_m: 2.5 }] as unknown as Maquette["niveaux"],
  pieces, ouvertures: [], escaliers: [], meubles: [], source: "visite",
});

describe("LOTS-TECHNIQUES-1 — maquette proposée d'Ascain (12 logements, R+1, 64)", () => {
  const p = proposerPlan(ENTREE_ASCAIN);
  assert.ok(p.ok);
  if (!p.ok) return;
  const q = quantifierMaquette(p.maquette, { meubles: [] });
  const ch = chiffrerMaquette(q, { departement: "64" });

  it("12 logements repérés sur la maquette, les mêmes que le bilan de la proposition (hall commun exclu)", () => {
    const lg = compterLogements(p.maquette);
    assert.equal(lg.nombre, 12);
    assert.equal(lg.nombre, p.bilan.logements_places);
    assert.deepEqual(lg.liste.map((x) => x.cle).sort(), p.logements.map((x) => x.id).sort());
    assert.equal(q.logements, 12);
    assert.ok(q.hypotheses.some((h) => /12 logements repérés/.test(h)));
  });

  it("un ensemble par logement aux lots 14, 15 et 16, un élément par logement", () => {
    for (const id of ["14.plomberie-logement.logement", "15.chauffage-logement.logement", "15.vmc-logement.logement", "16.electricite-logement.logement"]) {
      const x = poste(q, id);
      assert.equal(x.quantite, 12, id);
      assert.equal(x.elements.length, 12, id);
      assert.ok(x.elements.every((e) => e.quantite === 1 && e.cle.startsWith("logement:")), id);
    }
    assert.ok(poste(q, "14.plomberie-logement.logement").elements.some((e) => /^logement A01 \(T4/.test(e.libelle)));
  });

  it("parties communes (plomberie, électricité) au m² SDP, même surface que l'installation de chantier", () => {
    const sdp = poste(q, "00.installation-chantier.logement").quantite;
    assert.equal(poste(q, "14.plomberie-parties-communes.logement").quantite, sdp);
    assert.equal(poste(q, "16.electricite-parties-communes.logement").quantite, sdp);
  });

  it("les lots autres que 14, 15 et 16 sont inchangés (au centime) par rapport à l'ancien comptage d'un seul logement", () => {
    const avant = chiffrerMaquette(quantifierMaquette(p.maquette, { meubles: [], logements: 1 }), { departement: "64" });
    // COLLECTIF-1 : un seul logement → chiffré comme une maison ; les lots qui dépendent de la typologie (01, 02, 03,
    // 06, 08, 09, 10 : voir collectif.test.ts) ne se comparent plus ici.
    const TYPOLOGIE = ["01", "02", "03", "06", "08", "09", "10"];
    for (const l of ch.lots.filter((x) => !TECHNIQUES.includes(x.code) && !TYPOLOGIE.includes(x.code))) {
      const a = avant.lots.find((x) => x.code === l.code);
      assert.equal(Math.round((l.montantHT ?? 0) * 100), Math.round((a?.montantHT ?? 0) * 100), `lot ${l.code}`);
    }
    // Ancien comptage : un ensemble par lot, sans parties communes.
    assert.equal(avant.lots.find((x) => x.code === "14")?.montantHT, 7210);
  });

  it("ordre de grandeur du logement collectif neuf : lots 14 à 16 entre 15 % et 25 % du total, 250 à 450 € HT / m² SHAB", () => {
    const tech = ch.lots.filter((x) => TECHNIQUES.includes(x.code)).reduce((s, x) => s + (x.montantHT ?? 0), 0);
    const part = tech / ch.totalHT;
    assert.ok(part >= 0.15 && part <= 0.25, `${(part * 100).toFixed(1)} %`);
    const parM2 = tech / p.bilan.shab_m2;
    assert.ok(parM2 >= 250 && parM2 <= 450, `${parM2.toFixed(0)} €/m² SHAB`);
  });

  it("montants d'Ascain (barème × 1,03 du 64) : lots 14, 15, 16 et total", () => {
    const m = (c: string) => ch.lots.find((x) => x.code === c)?.montantHT;
    assert.equal(m("14"), 102759.5);
    assert.equal(m("15"), 129162);
    assert.equal(m("16"), 103535.39);
    assert.equal(ch.totalHT, 1599341.19); // COLLECTIF-1 : 1 404 292,47 avant (Ascain chiffré comme une maison)
  });

  it("M12a (dossier de la proposition) donne les mêmes montants que la vue BIM", () => {
    const r = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: "2026-12-17T10:00:00.000Z", departement: "64" });
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(Math.round(r.dossier.chiffrage.total_ht * 100), Math.round(ch.totalHT * 100));
    for (const c of TECHNIQUES) {
      assert.equal(r.dossier.chiffrage.corps_etat.find((x) => x.lot === c)?.montant_ht, ch.lots.find((x) => x.code === c)?.montantHT, `lot ${c}`);
    }
  });
});

describe("LOTS-TECHNIQUES-1 — comptage des logements des autres maquettes", () => {
  it("visite d'un logement : un seul logement, aucune partie commune (comportement d'avant)", () => {
    const m = maquetteSimple([piece("s", "Séjour", "séjour", 0), piece("c", "Cuisine", "cuisine", 4), piece("b", "Salle de bains", "salle de bains", 8)]);
    const q = quantifierMaquette(m, { meubles: [] });
    assert.equal(q.logements, 1);
    assert.equal(poste(q, "14.plomberie-logement.logement").quantite, 1);
    assert.ok(!q.postes.some((x) => /parties-communes/.test(x.id)));
    assert.ok(q.hypotheses.includes("La maquette d’une visite = un logement (équipements comptés par logement)."));
  });

  it("plusieurs cuisines sans repère de logement : une cuisine = un logement", () => {
    const m = maquetteSimple([piece("c1", "Cuisine", "cuisine", 0), piece("c2", "Cuisine", "cuisine", 4), piece("c3", "Cuisine", "cuisine", 8)]);
    const lg = compterLogements(m);
    assert.equal(lg.nombre, 3);
    assert.match(lg.regle, /une cuisine par logement/);
    assert.equal(poste(quantifierMaquette(m, { meubles: [] }), "16.electricite-logement.logement").quantite, 3);
  });

  it("nombre imposé par l'appelant : prioritaire, arrondi, ignoré s'il n'est pas un nombre ≥ 1", () => {
    const m = maquetteSimple([piece("c1", "Cuisine", "cuisine", 0)]);
    assert.equal(compterLogements(m, 5).nombre, 5);
    assert.equal(compterLogements(m, 4.6).nombre, 5);
    assert.equal(compterLogements(m, 0).nombre, 1);
    assert.equal(compterLogements(m, Number.NaN).nombre, 1);
    assert.equal(poste(quantifierMaquette(m, { meubles: [], logements: 5 }), "15.vmc-logement.logement").quantite, 5);
  });

  it("parties communes et plateaux non affectés ne sont pas des logements", () => {
    const m = maquetteSimple([
      piece("0-b1n0-cage", "Hall d'entrée commun · bâtiment A", "hall commun", 0),
      piece("0-b1n0/A01-cuisine", "Cuisine · A01 (T2)", "cuisine", 4),
      piece("0-b1n0/A02-cuisine", "Cuisine · A02 (T3)", "cuisine", 8),
      piece("0-b1n0/A03-libre", "Plateau libre (non affecté) · bâtiment A", "plateau libre", 12),
    ]);
    const lg = compterLogements(m);
    assert.equal(lg.nombre, 2);
    assert.deepEqual(lg.liste.map((x) => x.libelle), ["logement A01 (T2)", "logement A02 (T3)"]);
  });
});
