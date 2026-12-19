// PLANCHES-FORMAT-1 — planches posées sur une feuille ISO A (option formatIso, interrupteur COPILOT_PLANCHES_FORMAT_ISO
// éteint). node --test. Les essais bout-en-bout (bande de 3 bâtiments, HTTP, PDF) sont dans
// supabase/functions/mission-plans-v1/planches-format-1.test.ts.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { choisirFeuilleIso, libelleFeuille, planMasseSvg, plancheNiveauSvg, MARGE_ISO_MM } from "./plancheSvg.ts";
import { dossierDepuisEntree } from "./dossierProposition.ts";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";

describe("PLANCHES-FORMAT-1 — feuilles ISO", () => {
  const r = proposerPlan(ENTREE_ASCAIN);
  if (!r.ok) throw new Error(r.erreur);
  const m = r.maquette;

  it("choix : A3 paysage d'abord, 1/100 avant 1/200, null au-delà de l'A1 au 1/200", () => {
    assert.equal(libelleFeuille(choisirFeuilleIso(30, 20, [100, 200])!), "A3 paysage, 1/100, 420 × 297 mm");
    assert.equal(libelleFeuille(choisirFeuilleIso(20, 30, [100, 200])!), "A3 portrait, 1/100, 297 × 420 mm");
    assert.equal(libelleFeuille(choisirFeuilleIso(57.2, 12.3, [100, 200])!), "A1 paysage, 1/100, 841 × 594 mm");
    assert.equal(libelleFeuille(choisirFeuilleIso(100, 60, [100, 200])!), "A2 paysage, 1/200, 594 × 420 mm");
    assert.equal(choisirFeuilleIso(200, 150, [100, 200]), null);
    // Limite exacte : dessin + 2 marges = largeur de la feuille.
    assert.equal(choisirFeuilleIso((420 - 2 * MARGE_ISO_MM) / 10, 5, [100])?.format, "A3");
  });

  it("option absente ou fausse : planches identiques à l'octet", () => {
    for (const n of [0, 1]) {
      assert.equal(plancheNiveauSvg(m, n, { formatIso: false }).svg, plancheNiveauSvg(m, n).svg);
      assert.equal(plancheNiveauSvg(m, n, { redresser: true, formatIso: false }).svg, plancheNiveauSvg(m, n, { redresser: true }).svg);
    }
    assert.equal(planMasseSvg(m, { formatIso: false }).svg, planMasseSvg(m).svg);
    assert.equal(plancheNiveauSvg(m, 0).feuille, undefined);
  });

  it("option : feuille ISO dans le SVG et le cartouche, même feuille pour tous les niveaux, aucun NaN", () => {
    const niveaux = [...new Set(m.pieces.map((p) => p.niveau))];
    const pl = niveaux.map((n) => plancheNiveauSvg(m, n, { formatIso: true, date: "2026-12-19" }));
    for (const p of pl) {
      assert.ok(p.feuille);
      assert.match(p.svg, new RegExp(`width="${p.feuille!.largeurMm}mm" height="${p.feuille!.hauteurMm}mm"`));
      assert.match(p.svg, new RegExp(`échelle 1/${p.feuille!.echelle} \\(imprimer à 100 %, format ${p.feuille!.format} ${p.feuille!.orientation}\\)`));
      assert.ok(!p.svg.includes("NaN") && !p.svg.includes("undefined"));
      assert.deepEqual(p.feuille, pl[0].feuille);
    }
    const masse = planMasseSvg(m, { formatIso: true });
    assert.equal(masse.feuille?.echelle, 500);
  });

  it("dossier : maquette, DPGF, chiffrage et empreinte identiques avec ou sans feuilles ISO", () => {
    const a = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: "2026-12-19" }), b = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: "2026-12-19", formatIso: true });
    assert.ok(a.ok && b.ok);
    if (!a.ok || !b.ok) return;
    assert.deepEqual(b.dossier.maquette, a.dossier.maquette);
    assert.deepEqual(b.dossier.chiffrage, a.dossier.chiffrage);
    assert.equal(b.dossier.dpgfCsv, a.dossier.dpgfCsv);
    assert.equal(b.dossier.empreinte, a.dossier.empreinte);
    assert.deepEqual(b.dossier.constats, a.dossier.constats);
    assert.ok(b.dossier.planches.every((p) => p.feuille));
  });
});
