// src/lib/maquette3d-bim/pmrOuverture1.test.ts — PMR-OUVERTURE-1 (26/12/2026) : ouverture de M10 / M11 / M19.
//   · chambre accessible « économe » par défaut : plans M08 (titres), IFC M09 (typologie des zones lue malgré
//     « (T4, accessible PMR) »), chiffrage inchangé ;
//   · M11 relu : panneau porté sur ses quatre côtés → l'épaisseur au ratio portée / 25 est dite « majorant » ;
//   · symbole d'escalier demi-tournant sur les planches (variante, éteinte par défaut).
// Fixtures SYNTHÉTIQUES (assiette d'essai d'Ascain du dépôt, collectif R+4 des barèmes). Aucun réseau.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { VARIANTE_CHAMBRE_ACCESSIBLE, VARIANTE_ESCALIER, proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import { ENTREE_R4_30 } from "../chiffrage/comparaisonBaremes.ts";
import { lirePropositionMission } from "../maquette3d/convergence.ts";
import { dossierDepuisProposition } from "./dossierProposition.ts";
import { ifcDepuisMaquette, logementDeLaPiece } from "./ifcMaquette.ts";
import { HYPOTHESES_PREDIM, predimensionner } from "./structureMaquette.ts";
import { plancheNiveauSvg } from "./plancheSvg.ts";
import { quantifierMaquette } from "./quantitatifMaquette.ts";
import { chiffrerMaquette } from "./chiffrageMaquetteBim.ts";
import { propositionEssai } from "../../../supabase/functions/_shared/permis/__fixtures__/propositionEssai.ts";

const dossier = () => {
  const r = dossierDepuisProposition(lirePropositionMission(propositionEssai())!, { emisLe: "2026-12-26" });
  if (!r.ok) throw new Error(r.raison);
  return r.dossier;
};

describe("PMR-OUVERTURE-1 — chambre accessible « économe » par défaut", () => {
  it("défaut : chambre « econome », escalier « droit » ; Ascain : total 1 599 341,19 € HT", () => {
    assert.equal(VARIANTE_CHAMBRE_ACCESSIBLE, "econome");
    assert.equal(VARIANTE_ESCALIER, "droit");
    const p = proposerPlan(ENTREE_ASCAIN);
    assert.ok(p.ok);
    if (!p.ok) return;
    assert.deepEqual(p.bilan.logements_accessibles, ["A01", "B01"]);
    assert.equal(chiffrerMaquette(quantifierMaquette(p.maquette, { meubles: [] }), { departement: "64" }).totalHT, 1599341.19);
  });

  it("plans M08 : logements désignés écrits sur le plan du rez, R+1 sans mention", () => {
    const d = dossier();
    const rdc = plancheNiveauSvg(d.maquette, 0, { date: "2026-12-26" }).svg, r1 = plancheNiveauSvg(d.maquette, 1, { date: "2026-12-26" }).svg;
    assert.equal((rdc.match(/A01 \(T4, accessible PMR\)/g) ?? []).length, 6);
    assert.equal((rdc.match(/B01 \(T4, accessible PMR\)/g) ?? []).length, 6);
    assert.doesNotMatch(r1, /accessible PMR/);
  });

  it("IFC M09 : la typologie des logements désignés (et des LLS) est lue — zone « A01 (T4) », pas « A01 »", () => {
    assert.deepEqual(logementDeLaPiece("0-b1n0/A01-ch1", "Chambre 1 · A01 (T4, accessible PMR)"), { code: "A01", typologie: "T4" });
    assert.deepEqual(logementDeLaPiece("0-b1n0/A02-ch1", "Chambre 1 · A02 (T3, LLS)"), { code: "A02", typologie: "T3" });
    assert.deepEqual(logementDeLaPiece("0-b1n0/A02-ch1", "Chambre 1 · A02 (T3)"), { code: "A02", typologie: "T3" });
    assert.deepEqual(logementDeLaPiece("0-b1n0/A02-ch1", "Chambre 1 · A02"), { code: "A02", typologie: null });
    const f = ifcDepuisMaquette(dossier().maquette, { empreinte: "pmr-ouverture-1", emisLe: "2026-12-26", titre: "Ascain" });
    assert.match(f.texte, /IFCZONE\('[^']+',\$,'Logement A01',\$,'Logement','A01 \(T4\)'\);/);
    assert.match(f.texte, /IFCZONE\('[^']+',\$,'Logement B01',\$,'Logement','B01 \(T4\)'\);/);
    assert.doesNotMatch(f.texte, /'Logement','[A-C]\d\d'\)/);
  });
});

describe("PMR-OUVERTURE-1 — relecture de M11", () => {
  it("Ascain : portée 8,85 m → 36 cm gardés, dits « majorant » (panneau 8,85 × 12,3 m sur quatre côtés), appui à placer avec l'architecte", () => {
    const s = predimensionner(dossier().maquette);
    assert.deepEqual(s.batiments.map((b) => [b.nom, b.portee_dalle_m, b.dalle_m]), [["Bâtiment A", 8.85, 0.36], ["Bâtiment B", 8.85, 0.36], ["Bâtiment C", 5.95, 0.24]]);
    const c = s.constats.filter((x) => /quatre côtés/.test(x));
    assert.deepEqual(c, ["Bâtiment A, Bâtiment B : panneau de 8,85 × 12,3 m porté sur ses quatre côtés ; les 36 cm (portée / 25, dalle portant dans un sens) sont un majorant, réductible par un calcul en dalle portant dans les deux sens. L'appui conseillé recoupe le logement : sa place est à arrêter avec l'architecte."]);
    assert.ok(c[0].length <= 300, "lu par M11 jusqu'à 300 caractères");
    assert.ok(s.constats.length <= 8, "M11 affiche 8 constats au plus");
  });

  it("R+4 (30 logements) : même constat, une seule ligne pour A et B", () => {
    const p = proposerPlan(ENTREE_R4_30);
    assert.ok(p.ok);
    if (!p.ok) return;
    const s = predimensionner(p.maquette);
    assert.equal(s.constats.filter((x) => /quatre côtés/.test(x)).length, 1);
    assert.ok(s.constats.length <= 8);
  });

  it("semelle minimale : « dire d'expert », la norme n'est citée que pour situer (pas de minimum attribué à NF DTU 13.1)", () => {
    assert.match(HYPOTHESES_PREDIM.find((h) => h.cle === "semelle_min")!.source, /^dire d'expert \(largeur courante sous voile ; fondations superficielles : NF DTU 13\.1\)$/);
  });
});

describe("PMR-OUVERTURE-1 — symbole d'escalier demi-tournant (variante éteinte)", () => {
  it("demi-tournant : 2 volées de 8 marches, palier, ligne de foulée, flèche de montée ; volée droite : pas de symbole", () => {
    const p = proposerPlan({ ...ENTREE_ASCAIN, variantes: { escalier: "demi_tournant" } });
    const q = proposerPlan(ENTREE_ASCAIN);
    assert.ok(p.ok && q.ok);
    if (!p.ok || !q.ok) return;
    const svg = plancheNiveauSvg(p.maquette, 0, { date: "2026-12-26" }).svg;
    const groupes = [...svg.matchAll(/<g class="escalier demi-tournant">(.*?)<\/g>/g)].map((g) => g[1]);
    assert.equal(groupes.length, 3);
    for (const g of groupes) {
      assert.equal((g.match(/stroke-width="0\.13"/g) ?? []).length, 16, "une ligne par marche");
      assert.equal((g.match(/<polyline class="foulee"/g) ?? []).length, 1);
      assert.equal((g.match(/<polygon class="montee"/g) ?? []).length, 1);
      assert.equal((g.match(/<circle /g) ?? []).length, 1);
    }
    assert.doesNotMatch(plancheNiveauSvg(q.maquette, 0, { date: "2026-12-26" }).svg, /demi-tournant/);
  });
});
