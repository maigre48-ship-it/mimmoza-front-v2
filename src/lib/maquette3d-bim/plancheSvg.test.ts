// PLANS-MOTEUR-1 — planches 2D cotées (SVG) de la maquette. node --test.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { echapperXml, formatPapier, metres, nomPiece, planMasseSvg, plancheNiveauSvg, reculMinimalMesure, MENTION_PLANCHE } from "./plancheSvg.ts";
import { proposerPlan } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import type { Maquette } from "../maquette3d/modele.ts";

describe("PLANS-MOTEUR-1 — planches SVG", () => {
  const r = proposerPlan(ENTREE_ASCAIN);
  if (!r.ok) throw new Error(r.erreur);
  const m = r.maquette;

  it("plan du RDC : pièces, surfaces, cotes d'ensemble, nord, cartouche", () => {
    const p = plancheNiveauSvg(m, 0, { date: "2026-12-17" });
    assert.equal(p.fichier, "plan-RDC.svg");
    assert.equal(p.libelle, m.niveaux.find((n) => n.niveau === 0)?.libelle);
    assert.match(p.svg, /Séjour/);
    assert.match(p.svg, / m²</);
    assert.ok((p.svg.match(/class="cote"/g) ?? []).length >= 2, "au moins une cote horizontale et une verticale");
    assert.match(p.svg, /class="nord"/);
    assert.match(p.svg, /2026-12-17/);
    assert.ok(p.svg.includes(echapperXml(MENTION_PLANCHE)));
    assert.ok(!p.svg.includes("NaN") && !p.svg.includes("undefined"));
    assert.match(p.svg, /width="\d+(\.\d+)?mm"/);
  });

  it("chaque cote vaut un côté réel d'un bâtiment (pas de cote inventée), même tourné", () => {
    const p = plancheNiveauSvg(m, 0);
    const dalles = (m.dalles ?? []).filter((d) => d.niveau === 0 && d.nature !== "balcon");
    const attendues = dalles.flatMap((d) => [0, 1].map((i) => {
      const a = d.polygone_m[i], b = d.polygone_m[(i + 1) % d.polygone_m.length];
      return metres(Math.hypot(b[0] - a[0], b[1] - a[1]));
    }));
    for (const a of attendues) assert.ok(p.svg.includes(`>${a}<`), a);
    assert.equal((p.svg.match(/class="cote"/g) ?? []).length, attendues.length);
    // Plots de 12 m de profondeur (planPropose.ts) : la dalle (contour extérieur, épaisseur des façades comprise) en fait
    // entre 12 et 12,5 m ; chaque bâtiment a donc une cote dans cet intervalle.
    for (let i = 0; i < attendues.length; i += 2) {
      const v = attendues.slice(i, i + 2).map((x) => Number(x.replace(" m", "").replace(",", ".")));
      assert.ok(v.some((x) => x >= 12 && x <= 12.5), attendues.join(" / "));
    }
  });

  it("surface habitable du niveau écrite dans le cartouche = somme des pièces de logement", () => {
    const p = plancheNiveauSvg(m, 1);
    assert.match(p.svg, /Surface habitable du niveau \d+,\d m²/);
    // Ascain R+1 : 12 logements sur 2 niveaux ; le hall commun (« bâtiment B ») n'est pas compté comme un logement.
    const parNiveau = [0, 1].map((n) => Number(/; (\d+) logement\(s\)/.exec(plancheNiveauSvg(m, n).svg)?.[1]));
    assert.equal(parNiveau[0] + parNiveau[1], 12);
  });

  it("plan de masse : terrain, emprise, recul mesuré ≥ 3 m (règle appliquée par le dessin)", () => {
    const p = planMasseSvg(m);
    assert.equal(p.fichier, "plan-de-masse.svg");
    assert.match(p.svg, /Terrain 234\d,\d m²/);
    const recul = reculMinimalMesure(m);
    assert.ok(recul !== null && recul >= 3 - 1e-6, String(recul));
  });

  it("niveau absent → erreur ; plan de masse sans parcelle → erreur motivée", () => {
    assert.throws(() => plancheNiveauSvg(m, 9), /niveau 9 absent/);
    const sans: Maquette = { ...m, parcelle_m: undefined };
    assert.throws(() => planMasseSvg(sans), /contour de la parcelle/);
  });

  it("textes échappés (pas de balise injectée par un titre)", () => {
    const p = plancheNiveauSvg(m, 0, { titre: "<script>alert(1)</script> & co" });
    assert.ok(!p.svg.includes("<script>"));
    assert.match(p.svg, /&lt;script&gt;/);
  });

  it("outils : nom de pièce, format papier, mètres", () => {
    assert.deepEqual(nomPiece("Séjour · L1 (T3)"), { nom: "Séjour", logement: "L1 (T3)" });
    assert.deepEqual(nomPiece("Hall commun"), { nom: "Hall commun", logement: null });
    assert.equal(formatPapier(400, 280), "A3");
    assert.equal(formatPapier(1300, 900), "hors A0");
    assert.equal(metres(24.4), "24,40 m");
  });
});
