// src/lib/maquette3d-bim/correspondance.test.ts — MAQUETTE-BIM-1 (11/12/2026), mis à jour par MAQUETTE-BIM-2 (terrasse chiffrée, coefficient régional)
// Correspondance éléments de la maquette → lots de DPGF, quantités et montants (Vitest).
//   npx vitest run src/lib/maquette3d-bim
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aire, lireMaquette, type Maquette } from "../maquette3d/modele";
import { EXTERIEUR_DEFAUT } from "../maquette3d/exterieur";
import { LOTS } from "../bim/contratChiffrage";
import { chiffrageEssai } from "../bim/__fixtures__/chiffrageEssai";
import { construireDpgf } from "../bim/dpgf";
import { GRILLE_STUDIO } from "./grilleReferenceStudio";
import { quantifierMaquette, type PosteMaquette, type QuantitatifMaquette } from "./quantitatifMaquette";
import { rattacher, type MarqueObjet } from "./rattachement";
import { chiffrerMaquette, dpgfDeLaMaquette, versChiffrageContrat, type ChiffrageBimMaquette } from "./chiffrageMaquetteBim";
import { maquetteStudio } from "./__fixtures__/maquettesBim";

function maisonDemo(): Maquette {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  if (!r.ok) throw new Error(r.erreur);
  return r.maquette;
}
const GRILLE = new Map(GRILLE_STUDIO.map((g) => [g.ouvrage, g]));
const poste = (q: QuantitatifMaquette, id: string): PosteMaquette => {
  const p = q.postes.find((x) => x.id === id);
  if (!p) throw new Error(`poste ${id} absent : ${q.postes.map((x) => x.id).join(", ")}`);
  return p;
};
const cents = (v: number): number => Math.round(v * 100);
const principal = (q: QuantitatifMaquette, m: MarqueObjet): string | null => {
  const r = rattacher(m, q);
  return r.type === "postes" ? r.postes[0].id : r.type;
};

/** Invariants communs : lots du contrat, ouvrages de la grille (même unité, même lot), aucun montant sans source. */
function verifierInvariants(q: QuantitatifMaquette, c: ChiffrageBimMaquette): void {
  const codes = new Set(LOTS.map((l) => l.code));
  for (const p of q.postes) {
    expect(codes.has(p.lot), p.id).toBe(true);
    if (p.ouvrage && !p.raisonNonChiffre) {
      const g = GRILLE.get(p.ouvrage);
      expect(g, p.id).toBeDefined();
      expect(g!.unite, p.id).toBe(p.unite);
      expect(g!.lot, p.id).toBe(p.lot);
    }
    if (p.quantite !== null) expect(p.quantite, p.id).toBeGreaterThan(0);
  }
  // Total = somme des lots ; lot = somme de ses lignes chiffrées (au centime).
  expect(cents(c.totalHT)).toBe(c.lots.reduce((s, l) => s + cents(l.montantHT ?? 0), 0));
  for (const l of c.lots) {
    const lignes = l.lignes.filter((x) => x.montantHT !== null);
    expect(l.montantHT === null ? 0 : cents(l.montantHT)).toBe(lignes.reduce((s, x) => s + cents(x.montantHT!), 0));
    for (const x of l.lignes) {
      expect(x.sourcePrix.length, x.id).toBeGreaterThan(10);
      if (x.montantHT === null) {
        expect(x.source).toBe("non-chiffre");
        expect(x.prixUnitaireHT).toBeNull();
        expect(x.motif && x.motif.length > 5, x.id).toBe(true);
      } else {
        expect(["projet", "bareme"]).toContain(x.source);
        expect(x.provenancePrix, x.id).not.toBeNull();
        if (x.source === "bareme") {
          // Jamais de prix inventé : le prix unitaire est celui de la grille, le montant = quantité × prix.
          // MAQUETTE-BIM-2 : × coefficient régional du département (1 = hors coefficient).
          const k = x.coefficientRegional ?? 1;
          expect(x.prixGrilleHT).toBe(GRILLE.get(x.ouvrage!)!.prixHT);
          expect(x.prixUnitaireHT).toBe(k === 1 ? GRILLE.get(x.ouvrage!)!.prixHT : Math.round(GRILLE.get(x.ouvrage!)!.prixHT * k * 100) / 100);
          expect(cents(x.montantHT)).toBe(cents(x.quantite! * x.prixUnitaireHT!));
          expect(x.sourcePrix).toMatch(/estimation/);
        }
      }
    }
  }
  // Tout poste a sa ligne.
  for (const p of q.postes) expect(c.lignesParPoste[p.id], p.id).toBeDefined();
}

describe("maison de démonstration (public/visite-demo/maquette-3d.json, R+1)", () => {
  const m = maisonDemo();
  const q = quantifierMaquette(m);
  const c = chiffrerMaquette(q);

  it("est reconnue comme une maison et ses quantités sont mesurées à l'axe", () => {
    expect(q.maison).toBe(true);
    // Dallage du RDC = pièces intérieures du RDC (80 m²) ; plancher R+1 = pièces du R+1 (80 m²) − trémie de l'escalier (4 m²).
    expect(poste(q, "02.dallage-terre-plein.RDC").quantite).toBe(80);
    expect(poste(q, "03.plancher-dalle-pleine-20.R+1").quantite).toBe(76);
    expect(poste(q, "03.balcon-ba.R+1").quantite).toBe(4.9);
    expect(poste(q, "10.escalier-bois.RDC").quantite).toBe(1);
    expect(poste(q, "03.tremie-dalle.RDC").quantite).toBe(1);
    // Revêtements : parquet des chambres, carrelage des pièces humides et du séjour.
    const parquet = m.pieces.filter((p) => ["ch3", "dressing", "ch2", "parentale", "bureau"].includes(p.id)).reduce((s, p) => s + aire(p.polygone_m), 0);
    expect(poste(q, "12.parquet-contrecolle.R+1").quantite! + poste(q, "12.parquet-contrecolle.RDC").quantite!).toBeCloseTo(parquet, 2);
    // Façade : la même surface nette en structure (03), en enduit (06) et en doublage (09), niveau par niveau.
    for (const n of ["RDC", "R+1"]) {
      const s = poste(q, `03.maconnerie-bloc-20.${n}`).quantite;
      expect(poste(q, `06.ravalement-enduit.${n}`).quantite).toBe(s);
      expect(poste(q, `09.doublage-isolant.${n}`).quantite).toBe(s);
    }
    // Ouvertures : 14 fenêtres (allège 0,90 → 2,15 m) + 2 baies (0 → 2,15 m) ; portes de façade + portes intérieures = 12 portes.
    const portes = m.ouvertures.filter((o) => o.type === "porte").length;
    const pe = q.postes.filter((p) => p.ouvrage === "porte-entree").reduce((s, p) => s + p.quantite!, 0);
    const pi = q.postes.filter((p) => p.ouvrage === "porte-interieure").reduce((s, p) => s + p.quantite!, 0);
    expect(pe + pi).toBe(portes);
    const fen = q.postes.filter((p) => p.ouvrage === "fenetre-alu").reduce((s, p) => s + p.quantite!, 0);
    const attendu = m.ouvertures.filter((o) => o.type !== "porte").reduce((s, o) => s + Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) * (o.type === "fenetre" ? 1.25 : 2.15), 0);
    expect(fen).toBeCloseTo(attendu, 1);
    // Toiture 2 pans (réglage par défaut), tuiles : couverture = charpente.
    expect(EXTERIEUR_DEFAUT.toit).toBe("2pans");
    expect(poste(q, "04.couverture-tuile.toit").quantite).toBe(poste(q, "04.charpente-bois.toit").quantite);
    // Terrasse de plain-pied (MAQUETTE-BIM-2) : ouvrage cheminement-pave de la grille (règle du Studio), chiffrée.
    expect(poste(q, "18.cheminement-pave.RDC").raisonNonChiffre).toBeNull();
    expect(q.postes.some((p) => p.id === "18.terrasse-rdc.RDC")).toBe(false);
  });

  it("rattache chaque élément de la scène à son lot", () => {
    expect(principal(q, { role: "facade", detail: "plein", niveau: 0, face: "S" })).toBe("03.maconnerie-bloc-20.RDC");
    expect(principal(q, { role: "cloison", detail: "plein", niveau: 1 })).toBe("09.cloison-plaque-72.R+1");
    expect(principal(q, { role: "sol", niveau: 1, piece: "sdb" })).toBe("11.carrelage-sol.R+1");
    expect(principal(q, { role: "sol", niveau: 1, piece: "parentale" })).toBe("12.parquet-contrecolle.R+1");
    expect(principal(q, { role: "sol", niveau: 1, piece: "balcon", detail: "exterieur" })).toBe("03.balcon-ba.R+1");
    expect(principal(q, { role: "vitrage", niveau: 1, detail: "fenetre", face: "N" })).toBe("07.fenetre-alu.R+1");
    expect(principal(q, { role: "porte_interieure", niveau: 0, detail: "vantail" })).toBe("10.porte-interieure.RDC");
    expect(principal(q, { role: "porte_entree", niveau: 0, detail: "vantail", face: "O" })).toBe("07.porte-entree.RDC");
    expect(principal(q, { role: "garde_corps", niveau: 1, detail: "vitrage" })).toBe("08.garde-corps-vitre.R+1");
    expect(principal(q, { role: "escalier", detail: "marche", niveau: 0 })).toBe("10.escalier-bois.RDC");
    expect(principal(q, { role: "garde_corps", detail: "tremie", niveau: 1 })).toBe("10.escalier-bois.RDC");
    expect(principal(q, { role: "couverture", detail: "tuile" })).toBe("04.couverture-tuile.toit");
    expect(principal(q, { role: "rive", detail: "egout" })).toBe("04.zinguerie.toit");
    expect(principal(q, { role: "facade", detail: "pignon", face: "E" })).toBe("03.maconnerie-bloc-20.toit");
    expect(principal(q, { role: "plafond", niveau: 1, piece: "sde" })).toBe("09.faux-plafond-plaque.R+1");
    expect(principal(q, { role: "autre", detail: "plinthe", niveau: 0, pieces: ["sejour"] })).toBe("11.carrelage-sol.RDC");
    // Sanitaires posés → plomberie ; mobilier → hors DPGF ; repère d'interface → rien.
    const wc = m.meubles.find((x) => x.catalogue === "wc")!;
    expect(principal(q, { role: "meuble", meuble: wc.id, niveau: wc.niveau })).toBe("14.plomberie-logement.logement");
    expect(principal(q, { role: "meuble", meuble: "demo-1", niveau: 0 })).toBe("hors-dpgf");
    expect(principal(q, { role: "facade", interface: true })).toBe("aucun");
    // Pièce humide : le sol porte aussi la faïence, le faux plafond et la plomberie (lignes secondaires de la fiche).
    const r = rattacher({ role: "sol", niveau: 1, piece: "sdb" }, q);
    expect(r.type === "postes" && r.postes.map((p) => p.lot)).toEqual(["11", "03", "11", "09", "14"]);
  });

  it("chiffre au barème (estimation), total = somme des lots, aucun montant sans source", () => {
    verifierInvariants(q, c);
    expect(c.lots.every((l) => l.source !== "projet")).toBe(true);
    expect(c.complet).toBe(true); // MAQUETTE-BIM-2 : la terrasse de plain-pied est chiffrée, plus aucune ligne non chiffrée sur la démo
    expect(c.totalHT).toBeGreaterThan(100_000);
    expect(c.mention).toBe("Estimation — à valider par un professionnel");
    expect(c.sources.join(" ")).toMatch(/hors coefficient régional/);
  });

  it("la DPGF complète (TableauDpgf) retrouve le même total, sans incohérence", () => {
    const d = dpgfDeLaMaquette(c, { empreinteModele: "essai", emisLe: "2026-12-11T10:00:00.000Z", surfaceHabitable: 160 });
    expect(cents(d.totalHT)).toBe(cents(c.totalHT));
    expect(d.avertissements.some((a) => /Incohérence/.test(a))).toBe(false);
    expect(d.lignesARenseigner).toBe(c.lots.reduce((s, l) => s + l.lignesNonChiffrees, 0));
  });

  it("préfère la grille publiée par le Studio quand elle existe (prix et source cités)", () => {
    const c2 = chiffrerMaquette(q, { grillePubliee: { grille: [{ ouvrage: "cloison-plaque-72", unite: "m2", prixHT: 60, fourchette: null, source: "grille publiée — essai" }], emisLe: "2026-12-10T08:00:00Z" } });
    const l = c2.lignesParPoste["09.cloison-plaque-72.R+1"];
    expect(l.prixUnitaireHT).toBe(60);
    expect(l.sourcePrix).toMatch(/Grille publiée par le Studio le 2026-12-10/);
  });
});

describe("projet chiffré (a) : la DPGF du projet prime, lot par lot", () => {
  const q = quantifierMaquette(maisonDemo());
  const projet = chiffrageEssai({
    lignes: [
      { id: "03.maconnerie-bloc-20.b1", lot: "03", ouvrage: "maconnerie-bloc-20", designation: "Maçonnerie de blocs 20", unite: "m2", quantite: 250, source: "mesure", regle: "projet", prixUnitaireHT: 100, provenancePrix: "grille-mimmoza", montantHT: 25_000 },
      { id: "03.dalle-20.b1", lot: "03", ouvrage: "dalle-20", designation: "Dalle 20", unite: "m2", quantite: 100, source: "mesure", regle: "projet", prixUnitaireHT: 150, provenancePrix: "utilisateur", montantHT: 15_000 },
    ],
    lots: [{ lot: "03", libelle: "Gros œuvre – Maçonnerie", montantHT: 40_000, partMesuree: 1, lignes: 2 }],
    totalHT: 40_000, nonChiffre: [],
  });
  const c = chiffrerMaquette(q, { projet: { chiffrage: projet } });

  it("lot 03 = montant de la DPGF du projet ; autres lots au barème ; total = somme des lots", () => {
    verifierInvariants(q, c);
    const lot03 = c.lots.find((l) => l.code === "03")!;
    expect(lot03.source).toBe("projet");
    expect(lot03.montantHT).toBe(40_000);
    expect(c.lots.find((l) => l.code === "09")!.source).toBe("bareme");
    expect(c.parSource.projet).toBe(40_000);
    // Rattachement par identifiant d'ouvrage : les postes « maconnerie-bloc-20 » de la maquette pointent la ligne du projet.
    const l = c.lignesParPoste["03.maconnerie-bloc-20.RDC"];
    expect(l.source).toBe("projet");
    expect(l.montantHT).toBe(25_000);
    expect(l.prixUnitaireHT).toBe(100);
    expect(l.quantiteMaquette).toBeGreaterThan(0);
    expect(l.sourcePrix).toMatch(/DPGF du projet/);
    // Un poste du lot 03 sans ligne du projet : non chiffré, raison dite (jamais le barème dans un lot du projet).
    expect(c.lignesParPoste["03.balcon-ba.R+1"].source).toBe("non-chiffre");
  });

  it("au format du contrat, la DPGF garde les lignes du projet et le total", () => {
    const ch = versChiffrageContrat(c, { empreinteModele: "x", emisLe: "2026-12-11T10:00:00Z", projet });
    const d = construireDpgf(ch);
    expect(cents(d.totalHT)).toBe(cents(c.totalHT));
    expect(d.lots.find((l) => l.code === "03")!.sousTotalHT).toBe(40_000);
  });
});

describe("maquette au format du Studio (murs explicites, gaines, balcon)", () => {
  const m = maquetteStudio();
  const q = quantifierMaquette(m);
  const c = chiffrerMaquette(q);

  it("collectif (gaine) : voiles béton, refend, escalier béton, ascenseur, quantités des murs explicites", () => {
    expect(q.maison).toBe(false);
    // Façade RDC : périmètre 26 m × 2,60 − fenêtre 1,2 × 1,2 − porte 1 × 2,10 = 64,06 m².
    expect(poste(q, "03.voile-beton-ext-20.RDC").quantite).toBe(64.06);
    expect(poste(q, "06.ite-enduit.RDC").quantite).toBe(64.06);
    // Refend 3 m × 2,60 ; cloison 2 m × 2,60 − porte 0,90 × 2,10 au R+1.
    expect(poste(q, "03.voile-beton-refend-18.R+1").quantite).toBe(7.8);
    expect(poste(q, "09.cloison-plaque-72.R+1").quantite).toBe(3.31);
    expect(poste(q, "03.balcon-ba.R+1").quantite).toBe(9.6);
    expect(poste(q, "03.plancher-dalle-pleine-20.R+1").quantite).toBe(38);
    expect(poste(q, "03.escalier-ba-volee.RDC").quantite).toBe(1);
    expect(poste(q, "17.ascenseur.logement").quantite).toBe(1);
    expect(poste(q, "08.garde-corps-tremie.R+1").raisonNonChiffre).toMatch(/non mesurée/);
    expect(principal(q, { role: "mur_interieur", niveau: 0, detail: "plein" })).toBe("03.voile-beton-refend-18.RDC");
    expect(principal(q, { role: "autre", detail: "gaine", niveau: 1 })).toBe("03.voile-beton-int-18.R+1");
  });

  it("invariants du chiffrage", () => {
    verifierInvariants(q, c);
  });
});
