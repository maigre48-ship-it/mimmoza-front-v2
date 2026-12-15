// src/lib/maquette3d/menage2Proposition.test.ts
// MENAGE-2 (15/12/2026) — proposition « Mimmoza dessine » gardée dans le compte : la mention « Proposition indicative
// Mimmoza — ni plan d'architecte… » survit à la relecture (appareil : revalider ; compte : lireLigne), et une proposition
// rouverte depuis le compte est présentée comme telle (et non comme « Votre plan en 3D »).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { proposerPlan, MENTION_PROPOSITION, relirePropositionMimmoza } from "./planPropose.ts";
import { FORMAT_MAQUETTE, lireMaquette, type Maquette } from "./modele.ts";
import { lireLigne, versFormat } from "./sauvegardeServeur.ts";
import { ENTREE_ASCAIN } from "./__fixtures__/convergence-3d/ascain.ts";

const proposition = (): Maquette => {
  const r = proposerPlan(ENTREE_ASCAIN);
  assert.ok(r.ok);
  return r.maquette;
};

describe("MENAGE-2 — mention de la proposition Mimmoza à la relecture", () => {
  it("la proposition porte la mention, et la garde à la relecture sur l'appareil (revalider)", () => {
    const m = proposition();
    assert.deepEqual(m.avertissementsSource, [MENTION_PROPOSITION]);
    const lu = lireMaquette({ ...m, format: FORMAT_MAQUETTE, version: 1 });
    assert.ok(lu.ok);
    assert.deepEqual(lu.maquette.avertissementsSource, [MENTION_PROPOSITION]);
  });

  it("… et à la relecture depuis le compte (versFormat → lireLigne)", () => {
    const l = lireLigne({ maquette: versFormat(proposition()), meubles: [], finitions: {}, exterieur: null, mis_a_jour: "2026-12-15T18:40:46.884Z" }, {});
    assert.deepEqual(l?.maquette?.avertissementsSource, [MENTION_PROPOSITION]);
  });

  it("fichier du Studio : « avertissements » et « repere.nord » lus comme avant", () => {
    const m = proposition();
    const { avertissementsSource: _a, ...sans } = m;
    const lu = lireMaquette({ ...sans, format: FORMAT_MAQUETTE, version: 1, avertissements: ["Export partiel"], repere: { nord: "supposé" } });
    assert.ok(lu.ok);
    assert.deepEqual(lu.maquette.avertissementsSource, ["Export partiel"]);
    assert.equal(lu.maquette.nordSource, "supposé");
  });

  it("relirePropositionMimmoza : mention, fichier de proposition ou titre « Proposition Mimmoza — … » ; plan lu inchangé", () => {
    const avec = proposition();
    assert.deepEqual(relirePropositionMimmoza(avec), { maquette: avec, proposition: true });
    // Ligne gardée dans le compte le 15/12 (mention perdue avant ce correctif) : reconnue à son titre, mention remise.
    const ancienne = { titre: "Proposition Mimmoza — Ascain, parcelles 64065000AI0001 + 64065000AI0002" };
    const r = relirePropositionMimmoza(ancienne);
    assert.equal(r.proposition, true);
    assert.deepEqual(r.maquette.avertissementsSource, [MENTION_PROPOSITION]);
    assert.equal(relirePropositionMimmoza({ titre: "Ascain — assiette" }, { fichierProposition: true }).proposition, true);
    const plan = { titre: "Kaufman&Broad_Panneaux de présentation - A0-4" };
    assert.deepEqual(relirePropositionMimmoza(plan), { maquette: plan, proposition: false });
  });
});
