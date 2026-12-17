// PLANS-MOTEUR-1 — dossier « plans + chiffrage » de la maquette proposée (M07 → M08 / M12a / M12b). node --test.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chiffrageParLot, departementDeProposition, dossierDepuisEntree, dossierDepuisProposition, entreeDuDossier, gardeTaille,
  INTERRUPTEUR_PLANS_MAQUETTE, LOGEMENTS_MAX_DOSSIER, NIVEAU_CHIFFRAGE_DOSSIER, PRECISION_CHIFFRAGE_DOSSIER,
} from "./dossierProposition.ts";
import { chiffrerMaquette } from "./chiffrageMaquetteBim.ts";
import { quantifierMaquette } from "./quantitatifMaquette.ts";
import { proposerPlan, MENTION_PROPOSITION } from "../maquette3d/planPropose.ts";
import { ENTREE_ASCAIN } from "../maquette3d/__fixtures__/convergence-3d/ascain.ts";
import type { PropositionMission } from "../maquette3d/convergence.ts";

const EMIS = "2026-12-17T10:00:00.000Z";

/** Parcelle synthétique d'environ 50 m × 40 m près d'Ascain (WGS84), une seule parcelle. */
function proposition(over: Partial<PropositionMission> = {}): PropositionMission {
  const lon0 = -1.62, lat0 = 43.34, dlon = 50 / 80_960, dlat = 40 / 111_320;
  const anneau = [[lon0, lat0], [lon0 + dlon, lat0], [lon0 + dlon, lat0 + dlat], [lon0, lat0 + dlat], [lon0, lat0]];
  return {
    version: "m07-maquette/1", titre: "Proposition Mimmoza — Ascain, parcelle 64003000AI0002", parcelles: ["64003000AI0002"],
    commune: "Ascain", code_insee: "64003",
    parcelles_geo: [{ type: "Feature", properties: { idu: "64003000AI0002" }, geometry: { type: "Polygon", coordinates: [anneau] } }],
    regles: { hauteur_max_m: 7, point_mesure: "egout", niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
    programme: { nb_logements: 8, typologies: null, niveaux: null, nb_lls: null },
    sources: [],
    ...over,
  };
}

describe("PLANS-MOTEUR-1 — dossier de la maquette proposée", () => {
  const r = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: EMIS, departement: "64" });

  it("interrupteur nommé, éteint par défaut (aucun lecteur ici : rien ne l'appelle)", () => {
    assert.equal(INTERRUPTEUR_PLANS_MAQUETTE, "COPILOT_MISSION_PLANS_MAQUETTE");
  });

  it("Ascain : chiffrage par lot au format du serveur, Σ lots = total au centime", () => {
    assert.ok(r.ok, r.ok ? "" : r.raison);
    if (!r.ok) return;
    const c = r.dossier.chiffrage;
    assert.equal(c.niveau, NIVEAU_CHIFFRAGE_DOSSIER);
    assert.equal(c.precision, PRECISION_CHIFFRAGE_DOSSIER);
    assert.equal(c.aleas_ht, null);
    assert.ok(c.corps_etat.length >= 10);
    const somme = c.corps_etat.reduce((s, l) => s + Math.round(l.montant_ht * 100), 0);
    assert.equal(somme, Math.round(c.total_ht * 100));
    for (const l of c.corps_etat) assert.match(l.lot, /^\d{2}$/);
    // Ordre de grandeur d'un collectif R+1 de 12 logements (855 m² habitables) : entre 800 et 2 500 € HT par m² SHAB.
    const parM2 = c.total_ht / r.dossier.bilan.shab_m2;
    assert.ok(parM2 > 800 && parM2 < 2500, `${parM2} €/m²`);
  });

  it("MÊMES montants que la vue BIM du site sur la même maquette (même chaîne, meubles sans effet)", () => {
    if (!r.ok) return assert.fail();
    const p = proposerPlan(ENTREE_ASCAIN);
    if (!p.ok) return assert.fail();
    const vue = chiffrerMaquette(quantifierMaquette(p.maquette, {}), { departement: "64" });
    assert.equal(Math.round(r.dossier.chiffrage.total_ht * 100), Math.round(vue.totalHT * 100));
  });

  it("déterministe : même entrée, même empreinte, mêmes planches, même CSV", () => {
    const r2 = dossierDepuisEntree(ENTREE_ASCAIN, { emisLe: EMIS, departement: "64" });
    if (!r.ok || !r2.ok) return assert.fail();
    assert.equal(r2.dossier.empreinte, r.dossier.empreinte);
    assert.deepEqual(r2.dossier.planches.map((x) => x.svg), r.dossier.planches.map((x) => x.svg));
    assert.equal(r2.dossier.dpgfCsv, r.dossier.dpgfCsv);
  });

  it("planches : plan de masse + un plan par niveau (RDC, R+1), SVG au 1/100 avec mention", () => {
    if (!r.ok) return assert.fail();
    assert.deepEqual(r.dossier.planches.map((x) => x.fichier), ["plan-de-masse.svg", "plan-RDC.svg", "plan-R+1.svg"]);
    for (const x of r.dossier.planches) {
      assert.match(x.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.match(x.svg, /ni plan d&apos;exécution ni pièce de permis/);
      assert.ok(!x.svg.includes("NaN"), x.fichier);
    }
    assert.match(r.dossier.planches[1].svg, /échelle 1\/100/);
    assert.match(r.dossier.planches[0].svg, /échelle 1\/500/);
  });

  it("DPGF CSV : entêtes, un sous-total par lot, mention d'estimation", () => {
    if (!r.ok) return assert.fail();
    const csv = r.dossier.dpgfCsv;
    assert.ok(csv.startsWith("\uFEFF"));
    assert.match(csv, /Prix unitaire HT/);
    assert.equal((csv.match(/Sous-total lot/g) ?? []).length, r.dossier.dpgf.lots.length);
    assert.equal(r.dossier.mention, MENTION_PROPOSITION);
  });

  it("constats : coefficient régional dit, aléas à part, maquette modifiée non reprise", () => {
    if (!r.ok) return assert.fail();
    const t = r.dossier.constats.join("\n");
    assert.match(t, /coefficient régional du département 64/);
    assert.match(t, /Aléas non appliqués/);
    assert.match(t, /maquette modifiée ensuite/);
  });

  it("proposition M07 (WGS84, une parcelle) → dossier, département lu sur le code INSEE", () => {
    const d = dossierDepuisProposition(proposition(), { emisLe: EMIS });
    assert.ok(d.ok, d.ok ? "" : d.raison);
    if (!d.ok) return;
    assert.equal(d.dossier.departement, "64");
    assert.ok(d.dossier.chiffrage.total_ht > 0);
    assert.ok(d.dossier.planches.length >= 2);
  });

  it("plusieurs parcelles sans réunion fournie : refus motivé (jamais un seul morceau en silence)", () => {
    const p = proposition();
    const deux = { ...p, parcelles: ["64003000AI0001", "64003000AI0002"], parcelles_geo: [p.parcelles_geo[0], p.parcelles_geo[0]] };
    const e = entreeDuDossier(deux);
    assert.equal(e.ok, false);
    const d = dossierDepuisProposition(deux, { emisLe: EMIS });
    assert.equal(d.ok, false);
    if (!d.ok) assert.match(d.raison, /plusieurs parcelles/);
    let appelee = false;
    const e2 = entreeDuDossier(deux, (g) => { appelee = true; return g; });
    assert.ok(e2.ok && appelee);
  });

  it("garde de taille AVANT le calcul : trop de logements → refus motivé", () => {
    const e = { ...ENTREE_ASCAIN, programme: { ...ENTREE_ASCAIN.programme, nb_logements: LOGEMENTS_MAX_DOSSIER + 1 } };
    assert.match(gardeTaille(e) ?? "", /logements/);
    const d = dossierDepuisEntree(e, { emisLe: EMIS });
    assert.equal(d.ok, false);
    assert.equal(gardeTaille(ENTREE_ASCAIN), null);
  });

  it("département : INSEE, Corse, DOM, sinon IDU, sinon null", () => {
    assert.equal(departementDeProposition({ code_insee: "64003", parcelles: [] }), "64");
    assert.equal(departementDeProposition({ code_insee: "2A004", parcelles: [] }), "2A");
    assert.equal(departementDeProposition({ code_insee: "97411", parcelles: [] }), "974");
    assert.equal(departementDeProposition({ code_insee: null, parcelles: ["33063000AB0001"] }), "33");
    assert.equal(departementDeProposition({ code_insee: null, parcelles: [] }), null);
  });

  it("chiffrageParLot : lots à 0 retirés, total recalculé sur les lots gardés", () => {
    const d = {
      lots: [
        { code: "02", libelle: "Fondations", sousTotalHT: 100.105 },
        { code: "03", libelle: "Gros œuvre", sousTotalHT: 0 },
        { code: "05", libelle: "Étanchéité", sousTotalHT: 50.2 },
      ],
      aleas: { taux: 0, montantHT: 0 },
    } as unknown as Parameters<typeof chiffrageParLot>[0];
    const c = chiffrageParLot(d, ["x"]);
    assert.deepEqual(c.corps_etat.map((l) => l.lot), ["02", "05"]);
    assert.equal(c.total_ht, 150.31);
    assert.deepEqual(c.non_chiffres, ["x"]);
  });
});
