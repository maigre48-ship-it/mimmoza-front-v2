// src/lib/chiffrage/baremesCoherence.test.ts — BAREMES-UNIQUES-1 (17/12/2026). node --test (npm test).
// Test de COHÉRENCE des barèmes de coût de construction : sur 4 cas types × 4 zones, chaque barème est comparé au barème
// de référence (base `couts_construction_reference` × zone × BT01). Écart > SEUIL_ECART_BAREMES_PCT (10 %, proposition)
// = divergence. Les divergences CONSTATÉES le 17/12/2026 sont inscrites au REGISTRE ci-dessous (à résorber par les lots
// de convergence, voir docs/mon-petit-promoteur/BAREMES-UNIQUES-1.md). Le test échoue :
//   · si une NOUVELLE divergence apparaît (paire hors registre au-delà du seuil) ;
//   · si une divergence inscrite S'AGGRAVE de plus de 5 points.
// Une divergence qui se résorbe ne fait pas échouer : la retirer du registre dans le lot qui la résorbe.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { comparerBaremes, COEF_BT01_RELEVE, type CleCas, type ZoneCas } from "./comparaisonBaremes.ts";
import { SEUIL_ECART_BAREMES_PCT } from "../../../supabase/functions/_shared/finance/baremeUnique.ts";

const demo = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")) as Record<string, unknown>;
const LIGNES = comparerBaremes(demo);
type Bareme = "site" | "controle" | "maquette" | "moteur";

/** REGISTRE des divergences au-delà de 10 % constatées le 17/12/2026 (écart au centre de la base, en %). */
const REGISTRE: Readonly<Record<string, number>> = {
  // b. modèle du site (constructionCostModel.ts) : maison isolée plus chère, collectif moins cher que la base.
  "maison|B1|site": 13.2, "maison|B2|site": 24.5, "maison|C|site": 21.9,
  "collectif_r1|A|site": -16.4, "collectif_r1|B1|site": -13.9,
  "collectif_r4|A|site": -17.3, "collectif_r4|B1|site": -14.9,
  // d. maquette (grille × quantités, lots 01 et 18 exclus) : collectifs très en dessous de la base.
  "maison|A|maquette": -12.2,
  "bande|A|maquette": -18.6, "bande|B1|maquette": -12,
  "collectif_r1|A|maquette": -40.1, "collectif_r1|B1|maquette": -35.3, "collectif_r1|B2|maquette": -33, "collectif_r1|C|maquette": -29.4,
  "collectif_r4|A|maquette": -47.5, "collectif_r4|B1|maquette": -43.2, "collectif_r4|B2|maquette": -41.2, "collectif_r4|C|maquette": -38.1,
  // e. défaut du moteur de bilan (1 850 €/m² SDP, sans zone).
  "maison|B2|moteur": 14.3, "maison|C|moteur": 20.3, "bande|B2|moteur": 14.3, "bande|C|moteur": 20.3,
  "collectif_r1|A|moteur": -21.8, "collectif_r1|B1|moteur": -14.7,
  "collectif_r4|A|moteur": -27.4, "collectif_r4|B1|moteur": -20.8, "collectif_r4|B2|moteur": -12.9,
};
const AGGRAVATION_MAX_POINTS = 5;

describe("BAREMES-UNIQUES-1 — cohérence des barèmes (4 cas types × 4 zones)", () => {
  it("16 lignes, surfaces des maquettes et typologies attendues", () => {
    assert.equal(LIGNES.length, 16);
    const un = (c: CleCas) => LIGNES.find((l) => l.cas === c && l.zone === "B1")!;
    assert.deepEqual([un("maison").shabM2, un("bande").shabM2, un("collectif_r1").shabM2, un("collectif_r4").shabM2], [110, 330, 855, 2136]);
    assert.deepEqual([un("collectif_r1").sdpM2, un("collectif_r4").sdpM2], [1093, 2708]); // À VALIDER PAR ALBÉ (ESCALIER-1) : [1095, 2715] avant (trémies de 4,48 m au lieu de 4,05 m)
    assert.deepEqual(LIGNES.map((l) => l.typologieMaquette).filter((t, i) => i % 4 === 0), ["maison", "maison", "collectif", "collectif"]);
  });

  it("Ascain (B1, 64) : la maquette du tableau est le chiffrage d'Ascain de COLLECTIF-1 (1 599 341,19 € HT)", () => {
    const a = LIGNES.find((l) => l.cas === "collectif_r1" && l.zone === "B1")!;
    assert.equal(a.totalMaquetteHT, 1599341.19);
    assert.equal(a.coefDepartement, 1.03);
  });

  it("le contrôle du coût (copie figée) ne diffère de la base que par l'indexation BT01 (−1,2 %)", () => {
    for (const l of LIGNES) assert.ok(Math.abs(l.controle * COEF_BT01_RELEVE - l.base) <= 1, `${l.cas} ${l.zone}`);
  });

  it(`aucune NOUVELLE divergence au-delà de ${SEUIL_ECART_BAREMES_PCT} % (hors registre)`, () => {
    const nouvelles: string[] = [];
    for (const l of LIGNES) for (const b of ["site", "controle", "maquette", "moteur"] as Bareme[]) {
      const cle = `${l.cas}|${l.zone}|${b}`;
      if (Math.abs(l.ecarts[b]) > SEUIL_ECART_BAREMES_PCT && !(cle in REGISTRE)) nouvelles.push(`${cle} : ${l.ecarts[b]} %`);
    }
    assert.deepEqual(nouvelles, []);
  });

  it(`aucune divergence inscrite ne s'aggrave de plus de ${AGGRAVATION_MAX_POINTS} points`, () => {
    const pires: string[] = [];
    for (const [cle, inscrit] of Object.entries(REGISTRE)) {
      const [cas, zone, b] = cle.split("|") as [CleCas, ZoneCas, Bareme];
      const l = LIGNES.find((x) => x.cas === cas && x.zone === zone);
      assert.ok(l, cle);
      const e = l.ecarts[b];
      if (Math.sign(e) === Math.sign(inscrit) && Math.abs(e) - Math.abs(inscrit) > AGGRAVATION_MAX_POINTS) pires.push(`${cle} : ${inscrit} → ${e} %`);
      if (Math.sign(e) !== Math.sign(inscrit) && Math.abs(e) > SEUIL_ECART_BAREMES_PCT) pires.push(`${cle} : change de sens (${inscrit} → ${e} %)`);
    }
    assert.deepEqual(pires, []);
  });
});
