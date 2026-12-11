// src/lib/maquette3d/amenagementAuto.test.ts
// Meublage automatique : reconnaissance des pièces, mobilier adapté, aucun chevauchement, rien hors des pièces,
// escalier proposé entre deux niveaux — sur la maison de démonstration et sur un plan lu par le vrai paquet.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error -- paquet ESM généré par le Studio, sans déclarations de types
import * as paquet from "../../../supabase/functions/_shared/importPlans/importPlans.mjs";
import { amenagerAutomatiquement, typePiece } from "./amenagementAuto.ts";
import { CATALOGUE_INTEGRE, estEscalier } from "./catalogue.ts";
import { dansPolygone, emprise, lireMaquette, type Maquette, type MeublePlace } from "./modele.ts";
import { maquetteDepuisPlanReconnu } from "./depuisPlan.ts";

const parId = new Map(CATALOGUE_INTEGRE.map((a) => [a.id, a]));

function demo(): Maquette {
  const brut = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8"));
  const lu = lireMaquette(brut);
  assert.ok(lu.ok);
  return lu.ok ? lu.maquette : (null as never);
}

/** Aucun meuble hors de sa pièce, aucun chevauchement (tapis exceptés), sur chaque niveau. */
function verifier(m: Maquette, meubles: readonly MeublePlace[]): void {
  const boites = meubles.flatMap((x) => {
    const a = parId.get(x.catalogue);
    assert.ok(a, `article inconnu ${x.catalogue}`);
    const piece = m.pieces.find((p) => p.niveau === x.niveau && dansPolygone(x.x, x.y, p.polygone_m));
    assert.ok(piece, `${x.catalogue} posé hors de toute pièce (${x.x}, ${x.y})`);
    return a && a.forme !== "tapis" ? [{ x, e: emprise(x.x, x.y, a.dimensions_m[0], a.dimensions_m[1], x.rotation_deg) }] : [];
  });
  for (let i = 0; i < boites.length; i++) for (let j = i + 1; j < boites.length; j++) {
    const a = boites[i], b = boites[j];
    if (a.x.niveau !== b.x.niveau) continue;
    const recouvre = Math.abs(a.e.x - b.e.x) < a.e.hx + b.e.hx - 0.03 && Math.abs(a.e.y - b.e.y) < a.e.hy + b.e.hy - 0.03;
    assert.ok(!recouvre, `${a.x.catalogue} chevauche ${b.x.catalogue}`);
  }
}

const dans = (m: Maquette, meubles: readonly MeublePlace[], titre: string): string[] => {
  const p = m.pieces.find((q) => q.titre === titre)!;
  return meubles.filter((x) => x.niveau === p.niveau && dansPolygone(x.x, x.y, p.polygone_m)).map((x) => x.catalogue);
};

describe("meubler automatiquement", () => {
  it("reconnaît le type des pièces", () => {
    const t = (titre: string) => typePiece({ titre, fonction: "" });
    assert.equal(t("Séjour / cuisine"), "sejour_cuisine");
    assert.equal(t("SEJOUR"), "sejour");
    assert.equal(t("Chambre parentale"), "chambre");
    assert.equal(t("Ch. 2"), "chambre");
    assert.equal(t("Chambre enfant"), "chambre_enfant");
    assert.equal(t("Salle de bains"), "sdb");
    assert.equal(t("Salle d'eau"), "sde");
    assert.equal(t("WC"), "wc");
    assert.equal(t("Dégagement"), "circulation");
    assert.equal(t("Cellier"), "service");
    assert.equal(t("Pièce 3 (nom à confirmer)"), "inconnu");
  });

  it("meuble toute la maison de démonstration, sans chevauchement ni débordement", () => {
    const m = demo();
    const r = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE);
    verifier(m, r.meubles);
    for (const ch of ["Chambre 2", "Chambre 3", "Chambre parentale"]) assert.ok(dans(m, r.meubles, ch).some((c) => c.startsWith("lit-")), `${ch} : un lit`);
    assert.ok(dans(m, r.meubles, "Séjour").includes("canape-3p"));
    assert.ok(dans(m, r.meubles, "Séjour").includes("meuble-tv"));
    assert.ok(dans(m, r.meubles, "Cuisine ouverte").some((c) => c.startsWith("cuisine-")));
    assert.ok(dans(m, r.meubles, "Salle de bains").some((c) => c === "baignoire" || c === "douche"));
    assert.ok(dans(m, r.meubles, "WC").includes("wc"));
    assert.equal(r.meubles.filter((x) => estEscalier(parId.get(x.catalogue)!)).length, 0, "la démo a déjà son escalier");
  });

  it("ne touche pas aux pièces déjà meublées quand on le demande", () => {
    const m = demo();
    const r = amenagerAutomatiquement(m, m.meubles, CATALOGUE_INTEGRE, { seulementVides: true });
    assert.equal(r.meubles.length, 0, "toutes les pièces de la démo ont déjà des meubles (ou n'en reçoivent pas)");
  });

  it("sans escalier entre deux niveaux : en propose un, ou dit qu'il n'a pas trouvé de place (jamais devant une porte)", () => {
    // Démo sans son escalier : l'entrée est bordée de portes, le séjour de baies — un escalier n'y tient pas sans
    // boucher un passage. La règle préfère le dire plutôt que de le poser n'importe où.
    const m = { ...demo(), escaliers: [] };
    const r = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE);
    const esc = r.meubles.filter((x) => estEscalier(parId.get(x.catalogue)!));
    assert.ok(esc.length <= 1);
    assert.ok(r.notes.some((n) => (esc.length ? /Escalier proposé/ : /Pas de place trouvée pour un escalier/).test(n)));
    verifier(m, r.meubles);
  });

  it("meuble un plan lu (deux DXF) : lits dans les chambres, cuisine, escalier entre les niveaux", async () => {
    const dxf = (titre: string, pieces: [number, number, string][]) => {
      const L: string[] = [];
      const ligne = (x1: number, y1: number, x2: number, y2: number) => L.push(`0\nLINE\n8\nMURS\n10\n${x1}\n20\n${y1}\n30\n0\n11\n${x2}\n21\n${y2}\n31\n0\n`);
      const texte = (x: number, y: number, t: string) => L.push(`0\nTEXT\n8\nTEXTES\n10\n${x}\n20\n${y}\n30\n0\n40\n0.25\n1\n${t}\n`);
      ligne(0, 0, 10, 0); ligne(10, 0, 10, 8); ligne(10, 8, 0, 8); ligne(0, 8, 0, 0);
      ligne(0.2, 0.2, 2, 0.2); ligne(3.4, 0.2, 9.8, 0.2); ligne(2, 0, 2, 0.2); ligne(3.4, 0, 3.4, 0.2);
      ligne(9.8, 0.2, 9.8, 7.8); ligne(9.8, 7.8, 0.2, 7.8); ligne(0.2, 7.8, 0.2, 0.2);
      ligne(5.95, 0.2, 5.95, 3); ligne(6.05, 0.2, 6.05, 3); ligne(5.95, 3.9, 5.95, 7.8); ligne(6.05, 3.9, 6.05, 7.8);
      ligne(5.95, 3, 6.05, 3); ligne(5.95, 3.9, 6.05, 3.9);
      void titre;
      for (const [x, y, n] of pieces) texte(x, y, n);
      return new TextEncoder().encode(`0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${L.join("")}0\nENDSEC\n0\nEOF\n`);
    };
    const plan = await paquet.analyserPlan([
      { nom: "rdc.dxf", octets: dxf("RDC", [[2.5, 4, "SEJOUR"], [7.5, 4, "CUISINE"]]), mime: null },
      { nom: "etage.dxf", octets: dxf("ETAGE", [[2.5, 4, "CHAMBRE 1"], [7.5, 4, "CHAMBRE 2"]]), mime: null },
    ], { adresse: null, pdfjs: null, reponses: {} });
    const conv = maquetteDepuisPlanReconnu(plan, "maison.dxf");
    assert.ok(conv.ok);
    if (!conv.ok) return;
    const m = conv.maquette;
    const r = amenagerAutomatiquement(m, [], CATALOGUE_INTEGRE);
    verifier(m, r.meubles);
    assert.ok(dans(m, r.meubles, "Chambre 1").some((c) => c.startsWith("lit-")));
    assert.ok(dans(m, r.meubles, "Chambre 2").some((c) => c.startsWith("lit-")));
    assert.ok(dans(m, r.meubles, "Cuisine").some((c) => c.startsWith("cuisine-")));
    assert.ok(dans(m, r.meubles, "Séjour").includes("canape-3p"));
    assert.equal(r.meubles.filter((x) => estEscalier(parId.get(x.catalogue)!)).length, 1, "escalier proposé entre RDC et étage");
    assert.equal(r.meubles.filter((x) => x.catalogue.startsWith("table-repas") && x.niveau === 0).length, 1, "une seule table à manger au rez-de-chaussée");
  });
});
