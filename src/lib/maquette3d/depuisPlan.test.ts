// src/lib/maquette3d/depuisPlan.test.ts
// Plan lu → maquette 3D, de bout en bout avec le VRAI paquet de lecture des plans (importPlans du Studio) :
// deux DXF (rez-de-chaussée et étage) dessinés ici en murs doubles, comme un plan d'architecte.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error -- paquet ESM généré par le Studio, sans déclarations de types
import * as paquet from "../../../supabase/functions/_shared/importPlans/importPlans.mjs";
import { maquetteDepuisPlanReconnu, titrePiece, typeOuverture } from "./depuisPlan.ts";
import { troncons } from "./modele.ts";

/** Maison 10 × 8 m : murs extérieurs de 20 cm, une cloison de 10 cm avec un passage, deux baies en façade. */
function dxf(titre: string, pieces: [number, number, string, string][]): Uint8Array {
  const L: string[] = [];
  const ligne = (x1: number, y1: number, x2: number, y2: number) => L.push(`0\nLINE\n8\nMURS\n10\n${x1}\n20\n${y1}\n30\n0\n11\n${x2}\n21\n${y2}\n31\n0\n`);
  const texte = (x: number, y: number, t: string, h = 0.25) => L.push(`0\nTEXT\n8\nTEXTES\n10\n${x}\n20\n${y}\n30\n0\n40\n${h}\n1\n${t}\n`);
  ligne(0, 0, 10, 0); ligne(10, 0, 10, 8); ligne(10, 8, 0, 8); ligne(0, 8, 0, 0);
  ligne(0.2, 0.2, 2, 0.2); ligne(3.4, 0.2, 9.8, 0.2); ligne(2, 0, 2, 0.2); ligne(3.4, 0, 3.4, 0.2);
  ligne(9.8, 0.2, 9.8, 2); ligne(9.8, 4, 9.8, 7.8); ligne(9.8, 2, 10, 2); ligne(9.8, 4, 10, 4);
  ligne(9.8, 7.8, 0.2, 7.8); ligne(0.2, 7.8, 0.2, 0.2);
  ligne(5.95, 0.2, 5.95, 3); ligne(6.05, 0.2, 6.05, 3); ligne(5.95, 3.9, 5.95, 7.8); ligne(6.05, 3.9, 6.05, 7.8);
  ligne(5.95, 3, 6.05, 3); ligne(5.95, 3.9, 6.05, 3.9);
  texte(4, 7.2, titre, 0.4);
  for (const [x, y, n, s] of pieces) { texte(x, y, n); texte(x, y - 0.4, s); }
  const entete = "0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n";
  return new TextEncoder().encode(`${entete}${L.join("")}0\nENDSEC\n0\nEOF\n`);
}

async function lire(): Promise<unknown> {
  return paquet.analyserPlan([
    { nom: "rdc.dxf", octets: dxf("REZ-DE-CHAUSSEE", [[2.5, 4, "SEJOUR", "43,70 m2"], [7.5, 4, "CUISINE", "28,50 m2"]]), mime: null },
    { nom: "etage.dxf", octets: dxf("PLAN", [[2.5, 4, "CHAMBRE 1", "43,70 m2"], [7.5, 4, "CHAMBRE 2", "28,50 m2"]]), mime: null },
  ], { adresse: null, pdfjs: null, reponses: {} });
}

describe("plan lu → maquette 3D", () => {
  it("deux plans DXF donnent une maison à étage avec ses murs, ses ouvertures et ses pièces", async () => {
    const r = maquetteDepuisPlanReconnu(await lire(), "maison.dxf");
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    const m = r.maquette;
    assert.equal(m.source, "plan");
    assert.equal(m.titre, "maison");
    assert.deepEqual(m.niveaux.map((n) => n.niveau), [0, 1]);
    assert.equal(m.niveaux[0].altitude_m, 0);
    assert.ok(m.niveaux[1].altitude_m > 2.5, "étage posé au-dessus du rez-de-chaussée");
    const rdc = (m.murs ?? []).filter((x) => x.niveau === 0);
    assert.equal(rdc.filter((x) => x.nature === "facade").length, 4);
    assert.ok(rdc.some((x) => x.nature === "cloison" && Math.abs(x.epaisseur_m - 0.1) < 0.02));
    assert.ok(m.pieces.some((p) => p.titre === "Séjour" && p.niveau === 0));
    assert.ok(m.pieces.some((p) => p.titre === "Chambre 2" && p.niveau === 1));
    const t = troncons(m, 0);
    assert.ok(t.some((x) => x.type === "porte"), "le passage dans la cloison devient une porte");
    assert.ok(t.some((x) => x.type === "baie" && x.exterieur), "les ouvertures de façade sont vitrées");
    assert.ok(t.every((x) => (x.epaisseur ?? 0) > 0), "épaisseurs réelles du plan");
    assert.ok(r.constats.some((c) => /supposée/.test(c)), "la hauteur supposée est dite");
    assert.ok(r.constats.some((c) => /superposés/.test(c)));
  });

  it("escaliers ajoutés au PlanReconnu du vrai paquet (forme interne du paquet) : placés, sans doublon à l'étage", async () => {
    const plan = (await lire()) as { niveaux: Record<string, unknown>[] };
    const sans = maquetteDepuisPlanReconnu(plan, "maison.dxf");
    assert.ok(sans.ok && sans.maquette.escaliers.length === 0, "le paquet ne transmet pas encore ses escaliers : rien ne change");
    // Ce que le paquet reconnaît déjà (depart au pied de la volée, sur son axe ; montee unitaire ; largeur ; longueur ; marches).
    const volee = { id: "v/escalier-1", depart: { x: 1, y: 1 }, montee: { x: 0, y: 1 }, largeur: 0.9, longueur: 3.5, marches: 14, sens: { statut: "lu" } };
    plan.niveaux[0] = { ...plan.niveaux[0], escaliers: [volee] };
    plan.niveaux[1] = { ...plan.niveaux[1], escaliers: [volee] };
    const r = maquetteDepuisPlanReconnu(plan, "maison.dxf");
    assert.ok(r.ok, r.ok ? "" : r.erreur);
    if (!r.ok) return;
    assert.equal(r.maquette.escaliers.length, 1);
    const e = r.maquette.escaliers[0];
    assert.equal(e.niveau, 0);
    assert.equal(e.marches, 14);
    assert.deepEqual(e.montee, [0, 1]);
    assert.ok(r.constats.some((c) => /1 escalier du plan placé/.test(c)));
  });

  it("refuse un résultat inconnu ou vide", () => {
    assert.equal(maquetteDepuisPlanReconnu({ version: "autre" }, "x").ok, false);
    assert.equal(maquetteDepuisPlanReconnu({ version: "mimmoza.plan-reconnu/1", niveaux: [] }, "x").ok, false);
  });

  it("types d'ouverture et noms de pièces", () => {
    assert.equal(typeOuverture("baie", false), "porte");
    assert.equal(typeOuverture("porte-fenetre", true), "baie");
    assert.equal(typeOuverture("fenetre", true), "fenetre");
    assert.equal(typeOuverture("porte-interieure", false), "porte");
    assert.equal(titrePiece("SEJOUR"), "Séjour");
    assert.equal(titrePiece("CHAMBRE 1"), "Chambre 1");
    assert.equal(titrePiece("wc"), "WC");
  });
});
