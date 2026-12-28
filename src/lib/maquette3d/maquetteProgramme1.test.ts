// src/lib/maquette3d/maquetteProgramme1.test.ts — MAQUETTE-PROGRAMME-1 (28/12/2026)
// Décision D-BU2-2 d'Albé : « la maquette est dessinée pour la surface vendue ». Mode « au programme » de planPropose.ts
// (programme.shab_cible_m2, transmis par M07 derrière COPILOT_MAQUETTE_AU_PROGRAMME, éteint par défaut).
//   · éteint (clé absente ou nulle) : sortie IDENTIQUE à l'octet à mep-64 (838ee9ad) — empreintes relevées une fois sur
//     le code de mep-64, jamais régénérées ;
//   · allumé : SHAB dans ±3 % (Ascain, R+4 au programme de BAREME-UNIQUE-2), typologies respectées, M10 sans nouveau
//     point non conforme, escaliers, reculs, emprise, planches ; écart restant écrit quand il dépasse la tolérance ;
//   · temps de calcul du dessin borné (incident « CPU Time exceeded » de mission-plans-v1, MEP 62).
// Fixtures SYNTHÉTIQUES (assiette d'essai d'Ascain du dépôt, terrain 60 × 40 m du R+4). Aucun réseau.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { LARGEUR_CHAMBRE_PROGRAMME_M, TOLERANCE_SHAB_PROGRAMME, ciblesProgramme, proposerPlan, type EntreePlanPropose } from "./planPropose.ts";
import { ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";
import { ENTREE_R4_30 } from "../chiffrage/comparaisonBaremes.ts";
import { lirePropositionMission } from "./convergence.ts";
import { controlerPmr } from "../../../supabase/functions/_shared/plans/pmr/controlePmr.ts";
import { quantifierMaquette } from "../maquette3d-bim/quantitatifMaquette.ts";
import { chiffrerMaquette } from "../maquette3d-bim/chiffrageMaquetteBim.ts";
import { plancheNiveauSvg, planMasseSvg } from "../maquette3d-bim/plancheSvg.ts";
import { propositionEssai } from "../../../supabase/functions/_shared/permis/__fixtures__/propositionEssai.ts";

const empreinte = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const auProgramme = (e: EntreePlanPropose, shab: number): EntreePlanPropose => ({ ...e, programme: { ...e.programme, shab_cible_m2: shab } });
const plan = (e: EntreePlanPropose) => { const r = proposerPlan(e); if (!r.ok) throw new Error(r.erreur); return r; };
const compte = (r: ReturnType<typeof plan>) => r.logements.reduce<Record<string, number>>((m, l) => ({ ...m, [l.typologie]: (m[l.typologie] ?? 0) + 1 }), {});
const nonConformes = (r: ReturnType<typeof plan>) => controlerPmr({ maquette: r.maquette, hauteurEtageM: 2.7 }).points.filter((p) => p.statut === "non_conforme").map((p) => p.id);
const cpuMs = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };

describe("MAQUETTE-PROGRAMME-1 — éteint : dessin d'avant à l'octet", () => {
  // Empreintes de JSON.stringify(proposerPlan(entrée)) relevées sur le planPropose.ts de mep-64 (838ee9ad).
  const CAS: readonly [string, EntreePlanPropose, string][] = [
    ["Ascain (fixture)", ENTREE_ASCAIN, "134fc62043bbdf55"],
    ["Ascain comme M07 (typologies nulles)", { ...ENTREE_ASCAIN, programme: { nb_logements: 12, typologies: null, nb_lls: null } }, "ebfb20ae17909b37"],
    ["R+4 30 logements", ENTREE_R4_30, "2f8dfe2e2bb60c09"],
    ["Ascain, chambre « aucune »", { ...ENTREE_ASCAIN, variantes: { chambre_accessible: "aucune" } }, "5cfb4daeff7c1392"],
    ["Ascain, escalier demi-tournant", { ...ENTREE_ASCAIN, variantes: { escalier: "demi_tournant" } }, "c48cd8fb6edf8fdd"],
    ["7 logements sur 3 niveaux", { ...ENTREE_R4_30, programme: { nb_logements: 7, niveaux: 3 } }, "13cdf8b9252992a7"],
  ];
  for (const [nom, e, h] of CAS) {
    it(`${nom} : sans SHAB cible, ou SHAB cible nulle → ${h}`, () => {
      assert.equal(empreinte(proposerPlan(e)), h);
      assert.equal(empreinte(proposerPlan({ ...e, programme: { ...e.programme, shab_cible_m2: null } })), h);
    });
  }

  it("lecture de la proposition de M07 : sans les champs nouveaux, programme d'avant (typologies null, aucune clé shab_cible_m2)", () => {
    const p = lirePropositionMission(propositionEssai())!;
    assert.deepEqual(p.programme, { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null });
    assert.equal("shab_cible_m2" in p.programme, false);
  });
});

describe("MAQUETTE-PROGRAMME-1 — allumé : maquette au programme", () => {
  it("lecture de la proposition : typologies et SHAB cible transmises ; valeurs illisibles ignorées", () => {
    const p = lirePropositionMission(propositionEssai({ programme: { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 }, niveaux: null, nb_lls: null, shab_cible_m2: 744 } }))!;
    assert.deepEqual(p.programme, { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 }, niveaux: null, nb_lls: null, shab_cible_m2: 744 });
    const q = lirePropositionMission(propositionEssai({ programme: { nb_logements: 12, typologies: { T2: 2.5 }, niveaux: null, nb_lls: null, shab_cible_m2: -3 } }))!;
    assert.deepEqual(q.programme, { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null });
  });

  it("cibles par typologie ramenées à la SHAB vendue (45 / 65 / 82 m² × 744 ÷ 771)", () => {
    const c = ciblesProgramme(["T4", "T4", "T4", "T3", "T3", "T3", "T3", "T3", "T3", "T2", "T2", "T2"], 744);
    assert.deepEqual([c.T2, c.T3, c.T4].map((x) => Math.round(x * 10) / 10), [43.4, 62.7, 79.1]);
  });

  it("Ascain (12 logements R+1, 744 m² vendus) : 756 m² dessinés (+1,7 %) au lieu de 855 (+14,9 %), 3 T2 / 6 T3 / 3 T4, M10 sans point non conforme", () => {
    const avant = plan(ENTREE_ASCAIN);
    const r = plan(auProgramme(ENTREE_ASCAIN, 744));
    assert.equal(avant.bilan.shab_m2, 855);
    assert.equal(r.bilan.shab_m2, 756);
    assert.equal(r.bilan.sdp_approchee_m2, 992);
    assert.equal(r.bilan.shab_programme_m2, 744);
    assert.equal(r.bilan.ecart_programme_pct, 1.7);
    assert.ok(Math.abs(r.bilan.shab_m2 - 744) / 744 <= TOLERANCE_SHAB_PROGRAMME);
    assert.deepEqual(compte(r), { T4: 3, T2: 3, T3: 6 });
    assert.equal(r.bilan.logements_places, 12);
    assert.equal(r.bilan.lls, 8);
    assert.deepEqual(r.bilan.logements_accessibles, ["A01", "B01"]);
    assert.deepEqual(nonConformes(avant), []);
    assert.deepEqual(nonConformes(r), [], "M10 : 0 non conforme à Ascain, comme avant");
    // Escaliers, reculs, emprise, hauteur : inchangés dans leurs règles.
    assert.equal(r.maquette.escaliers.length, 3);
    assert.equal(r.bilan.niveaux, 2);
    assert.ok(r.bilan.recul_min_mesure_m >= 3);
    assert.ok(r.bilan.emprise_pct <= 40);
    assert.ok(r.bilan.libre_pct >= 35);
    // Chambres : jamais sous 2,50 m d'axe (nu ≥ 2,30 m) ; chambre accessible ≥ 2,80 × 4,10 m (contrôlée par M10).
    for (const p of r.maquette.pieces.filter((x) => /^Chambre/.test(x.titre ?? ""))) {
      const xs = p.polygone_m.map((q) => q[0]), ys = p.polygone_m.map((q) => q[1]);
      const cote = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      assert.ok(cote >= LARGEUR_CHAMBRE_PROGRAMME_M - 0.2 - 1e-6, `${p.id} : ${cote}`);
    }
    assert.equal(r.constats[0], "Maquette au programme : 756 m² habitables pour 744 m² au programme, écart +1,7 % (tolérance ±3 %) ; 3 T2 de 48 à 54 m², 6 T3 de 54 à 82 m², 3 T4 de 82 à 87 m².");
  });

  it("Ascain : chiffrage du bâtiment dessiné 1 599 341,19 → 1 516 306,22 € HT ; planches de niveau et plan de masse produits", () => {
    const r = plan(auProgramme(ENTREE_ASCAIN, 744));
    assert.equal(chiffrerMaquette(quantifierMaquette(r.maquette, { meubles: [] }), { departement: "64" }).totalHT, 1516306.22);
    for (const n of [0, 1]) assert.match(plancheNiveauSvg(r.maquette, n, { date: "2026-12-28" }).svg, /<svg/);
    assert.match(planMasseSvg(r.maquette, { titre: "Ascain", date: "2026-12-28" }).svg, /<svg/);
  });

  it("R+4 30 logements au programme de BAREME-UNIQUE-2 (2 136 m²) : 2 125 m² (−0,5 %), 8 T2 / 14 T3 / 8 T4, M10 : seul l'ascenseur (comme avant)", () => {
    const r = plan(auProgramme(ENTREE_R4_30, 2136));
    assert.equal(r.bilan.shab_m2, 2125);
    assert.equal(r.bilan.ecart_programme_pct, -0.5);
    assert.deepEqual(compte(r), { T4: 8, T2: 8, T3: 14 });
    assert.deepEqual(nonConformes(plan(ENTREE_R4_30)), ["ascenseur"]);
    assert.deepEqual(nonConformes(r), ["ascenseur"]);
    assert.equal(r.maquette.escaliers.length, 12);
    assert.equal(r.bilan.niveaux, 5);
  });

  it("R+4 à 62 m² par logement (1 860 m²) : tolérance hors d'atteinte → meilleure solution gardée et écart restant écrit (+4,7 %)", () => {
    const r = plan(auProgramme(ENTREE_R4_30, 1860));
    assert.equal(r.bilan.shab_m2, 1948);
    assert.equal(r.bilan.ecart_programme_pct, 4.7);
    assert.match(r.constats[0], /^Maquette au programme : 1948 m² habitables pour 1860 m² au programme, écart \+4,7 % \(tolérance ±3 %\) ; .* Écart restant au-delà de la tolérance : les largeurs minimales sont atteintes/);
    assert.deepEqual(compte(r), { T4: 8, T2: 8, T3: 14 });
  });

  it("jamais plus loin du programme que le dessin d'avant, typologies toujours respectées (1 à 40 logements, 1 à 5 niveaux)", () => {
    for (const niveaux of [1, 2, 3, 5]) for (const n of [1, 2, 3, 5, 7, 11, 12, 18, 24, 30, 40]) {
      const e: EntreePlanPropose = { contour_m: [[0, 0], [120, 0], [120, 80], [0, 80]], regles: { recul_limites_m: 4 }, programme: { nb_logements: n, niveaux } };
      const a = plan(e), b = plan(auProgramme(e, 62 * n));
      assert.ok(Math.abs(b.bilan.shab_m2 - b.bilan.shab_programme_m2!) <= Math.abs(a.bilan.shab_m2 - b.bilan.shab_programme_m2!) + 1, `${n} logements, ${niveaux} niveaux`);
      assert.deepEqual(compte(b), compte(a));
    }
  });

  it("temps de calcul : dessin d'Ascain au programme sous 0,5 s de CPU (médiane de 5)", () => {
    const e = auProgramme(ENTREE_ASCAIN, 744);
    plan(e);
    const t = Array.from({ length: 5 }, () => { const t0 = cpuMs(); plan(e); return cpuMs() - t0; }).sort((a, b) => a - b);
    assert.ok(t[2] < 500, `${t[2]} ms`);
  });
});
