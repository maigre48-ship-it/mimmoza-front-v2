// src/lib/maquette3d-bim/collectifComplet.test.ts — ECART-COLLECTIF-1 (17/12/2026). node --test (npm test).
// Interrupteur QUANTITATIF_COLLECTIF_COMPLET (éteint) : éteint, le quantitatif et le chiffrage sont identiques AU CENTIME ;
// allumé (option collectifComplet), seuls les collectifs reçoivent les postes de la grille jusque-là sans règle de métré.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { QUANTITATIF_COLLECTIF_COMPLET, quantifierMaquette, type QuantitatifMaquette } from "./quantitatifMaquette.ts";
import { chiffrerMaquette } from "./chiffrageMaquetteBim.ts";
import { maquettesCas } from "../chiffrage/comparaisonBaremes.ts";

const demo = JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")) as Record<string, unknown>;
const CAS = maquettesCas(demo);
const q = (cle: keyof typeof CAS, collectifComplet?: boolean) =>
  quantifierMaquette(CAS[cle].maquette, { meubles: [], logements: CAS[cle].logements, ...(collectifComplet === undefined ? {} : { collectifComplet }) });
const total = (x: QuantitatifMaquette) => chiffrerMaquette(x, { departement: "64" }).totalHT;
const somme = (x: QuantitatifMaquette, ouvrage: string) => Math.round(x.postes.filter((p) => p.ouvrage === ouvrage).reduce((s, p) => s + (p.quantite ?? 0), 0) * 100) / 100;

describe("ECART-COLLECTIF-1 — interrupteur QUANTITATIF_COLLECTIF_COMPLET", () => {
  it("l'interrupteur est éteint", () => {
    assert.equal(QUANTITATIF_COLLECTIF_COMPLET, false);
  });

  it("éteint : quantitatif identique à l'option explicite « false », Ascain au centime (1 599 341,19 € HT)", () => {
    for (const cle of ["maison", "bande", "collectif_r1", "collectif_r4"] as const) assert.deepEqual(q(cle), q(cle, false), cle);
    assert.equal(total(q("collectif_r1")), 1599341.19);
    assert.equal(total(q("collectif_r4")), 3662495.37);
  });

  it("maison et maisons en bande : l'interrupteur allumé ne change rien", () => {
    assert.deepEqual(q("maison", true), q("maison"));
    assert.deepEqual(q("bande", true), q("bande"));
  });

  it("Ascain allumé : postes du collectif avec les ouvrages de la grille, total figé", () => {
    const on = q("collectif_r1", true), off = q("collectif_r1");
    assert.equal(somme(on, "porte-palliere"), 12);
    assert.equal(somme(on, "porte-interieure"), somme(off, "porte-interieure") - 12);
    assert.equal(somme(on, "porte-hall"), 3);
    assert.equal(somme(on, "porte-entree"), 0);
    assert.equal(somme(on, "boites-aux-lettres"), 12);
    assert.equal(somme(on, "chape-isophonique"), 525.96);
    assert.equal(somme(on, "signalisation-escalier-pmr"), 3);
    assert.equal(somme(on, "main-courante-escalier"), 15.45); // À VALIDER PAR ALBÉ (ESCALIER-1) : 14,33 ml avant (volées de 4,05 m)
    assert.equal(somme(on, "garde-corps-vitre"), 14.4);
    assert.equal(somme(on, "ascenseur"), 0, "R+1 : pas d'ascenseur");
    assert.equal(total(on), 1655720.28); // À VALIDER PAR ALBÉ (ESCALIER-1) : 1 655 616,45 avant (main courante plus longue)
    // Aucun poste nouveau sans prix : tout ouvrage ajouté est dans la grille.
    const ch = chiffrerMaquette(on, { departement: "64" });
    const nouvelles = ch.lots.flatMap((l) => l.lignes).filter((l) => l.hypotheses.some((h) => /ECART-COLLECTIF-1/.test(h)));
    assert.ok(nouvelles.length >= 8);
    for (const l of nouvelles) assert.ok(l.montantHT !== null && l.montantHT > 0, `${l.ouvrage} chiffré`);
    assert.ok(on.nonQuantifie.some((x) => x.objet === "garde-corps des fenêtres basses en étage"));
    assert.ok(!on.nonQuantifie.some((x) => x.objet === "garde-corps des baies en étage"));
  });

  it("R+4 allumé : un ascenseur par cage d'escalier, 5 arrêts, plus de constat « ascenseur » au lot 17", () => {
    const on = q("collectif_r4", true), off = q("collectif_r4");
    assert.ok(off.nonQuantifie.some((x) => x.lot === "17" && x.objet === "ascenseur"));
    assert.ok(!on.nonQuantifie.some((x) => x.lot === "17"));
    assert.equal(somme(on, "ascenseur"), 3);
    assert.equal(somme(on, "ascenseur-arret-supplementaire"), 9);
    assert.equal(somme(on, "porte-palliere"), 30);
    assert.equal(somme(on, "boites-aux-lettres"), 30);
    assert.equal(total(on), 3987747.15); // À VALIDER PAR ALBÉ (ESCALIER-1) : 3 987 335,59 avant (main courante plus longue)
  });
});
