// src/lib/maquette3d/escalier1.test.ts
// ESCALIER-1 (18/12/2026) — escalier commun des plans de principe (planPropose) conforme aux règles des escaliers des
// parties communes (arrêté du 24/12/2015) : marche ≤ 17 cm, giron ≥ 28 cm, largeur ≥ 1,00 m entre mains courantes,
// palier d'arrivée ; le plan, la 3D, l'IFC, le quantitatif et le contrôle PMR (M10) lisent la même géométrie.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BLONDEL_M, CONTREMARCHE_MAX_M, GIRON_ESCALIER_M, HAUTEUR_ETAGE_REFERENCE_M, HAUTEUR_MARCHE_M, LARGEUR_CAGE_M,
  LARGEUR_VOLEE_M, LONGUEUR_VOLEE_M, MAIN_COURANTE_M, MARCHES_ETAGE, PROFONDEUR_PLOT_M, proposerPlan,
} from "./planPropose.ts";
import { ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";
import { ifcDepuisMaquette } from "../maquette3d-bim/ifcMaquette.ts";
import { quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { controlerPmr } from "../../../supabase/functions/_shared/plans/pmr/controlePmr.ts";
import type { Pt } from "./modele.ts";

const cote = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

describe("ESCALIER-1 — escalier commun de la proposition Mimmoza", () => {
  it("règles : ⌈2,70 ÷ 0,17⌉ = 16 marches de 16,875 cm, giron 28 cm, Blondel 61,75 cm, 1,00 m entre mains courantes", () => {
    assert.equal(MARCHES_ETAGE, Math.ceil(HAUTEUR_ETAGE_REFERENCE_M / CONTREMARCHE_MAX_M - 1e-9));
    assert.equal(MARCHES_ETAGE, 16);
    assert.ok(HAUTEUR_MARCHE_M <= CONTREMARCHE_MAX_M);
    assert.equal(Math.round(HAUTEUR_MARCHE_M * 1e5) / 1e5, 0.16875);
    assert.ok(GIRON_ESCALIER_M >= 0.28);
    assert.equal(Math.round(BLONDEL_M * 1e4) / 1e4, 0.6175);
    assert.ok(BLONDEL_M >= 0.6 && BLONDEL_M <= 0.64, "Blondel 2h + g dans 60–64 cm");
    assert.equal(LONGUEUR_VOLEE_M, 4.48);
    assert.ok(LARGEUR_VOLEE_M - 2 * MAIN_COURANTE_M >= 1.0 - 1e-9);
  });

  it("la volée tient dans la cage actuelle (3 m × 12 m, murs déduits) avec un palier d'arrivée de toute la largeur", () => {
    const utileL = LARGEUR_CAGE_M - 0.2; // refends de 0,20 m (demi-épaisseur de chaque côté)
    const utileP = PROFONDEUR_PLOT_M - 0.3; // façades de 0,30 m
    assert.ok(LARGEUR_VOLEE_M <= utileL);
    const depart = PROFONDEUR_PLOT_M - 0.25;
    const arrivee = depart - LONGUEUR_VOLEE_M;
    assert.ok(arrivee - 0.15 >= 1.2, "palier d'arrivée ≥ 1,20 m devant la volée");
    assert.ok(LONGUEUR_VOLEE_M < utileP);
  });

  const p = proposerPlan(ENTREE_ASCAIN);
  assert.ok(p.ok);
  if (!p.ok) return;

  it("Ascain : 3 volées de 16 marches, 4,48 × 1,20 m ; surfaces des logements inchangées (cage non agrandie)", () => {
    assert.equal(p.maquette.escaliers.length, 3);
    for (const e of p.maquette.escaliers) {
      assert.equal(e.marches, 16);
      const [a, b, c] = e.polygone_m;
      const [l1, l2] = [cote(a, b), cote(b, c)].sort((x, y) => x - y);
      assert.ok(Math.abs(l1 - 1.2) < 0.01, `largeur ${l1}`);
      assert.ok(Math.abs(l2 - 4.48) < 0.01, `longueur ${l2}`);
    }
    assert.equal(p.bilan.shab_m2, 855);
    assert.equal(p.bilan.parties_communes_m2, 197);
    assert.equal(p.bilan.emprise_m2, 605);
    assert.equal(p.bilan.sdp_approchee_m2, 1093, "trémies de 4,48 m déduites (1 095 m² avec 4,05 m)");
    assert.ok(p.constats.some((c) => /Escalier commun : volée droite de 16 marches de 16,9 cm .*giron 28 cm .*Blondel 2h \+ g = 61,75 cm/.test(c)));
  });

  it("contrôle PMR (M10) : hauteur de marche, giron et largeur conformes", () => {
    const c = controlerPmr({ maquette: p.maquette, hauteurEtageM: p.bilan.hauteur_etage_m });
    const s = Object.fromEntries(c.points.map((x) => [x.id, x.statut]));
    assert.equal(s.escalier_contremarche, "conforme");
    assert.equal(s.escalier_giron, "conforme");
    assert.equal(s.escalier_largeur, "conforme");
    assert.equal(s.circulations_communes, "conforme");
  });

  it("IFC : chaque volée est extrudée en 16 marches de 0,28 m", () => {
    const f = ifcDepuisMaquette(p.maquette, { empreinte: "escalier-1", emisLe: "2026-12-18", titre: "Ascain" });
    assert.equal(f.resume.escaliers, 3);
    const marches = f.texte.split("\n").filter((l) => /IFCRECTANGLEPROFILEDEF\(\.AREA\.,\$,#\d+,0\.28,1\.2\d*\);/.test(l));
    assert.equal(marches.length, 3 * 16);
  });

  it("quantitatif et chiffrage (M12a / DPGF M12b) : une volée béton par cage ; Ascain inchangé au centime", () => {
    const q = quantifierMaquette(p.maquette, { meubles: [] });
    const volees = q.postes.filter((x) => x.ouvrage === "escalier-ba-volee");
    assert.equal(volees.reduce((s, x) => s + (x.quantite ?? 0), 0), 3);
    assert.equal(chiffrerMaquette(q, { departement: "64" }).totalHT, 1599341.19);
  });
});
