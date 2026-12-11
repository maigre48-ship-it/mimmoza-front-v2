// src/lib/maquette3d/sauvegardeServeur.test.ts
// Sauvegarde serveur de la maquette : ligne écrite, relecture, règle « le plus récent gagne », table absente.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estTableAbsente, ligneAEcrire, lireLigne, serveurPlusRecent, versFormat } from "./sauvegardeServeur.ts";
import { EXTERIEUR_DEFAUT } from "./exterieur.ts";
import { lireMaquette, type Maquette } from "./modele.ts";

const demo = (): Maquette => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
};

describe("sauvegarde serveur de la maquette", () => {
  it("écrit puis relit l'état (meubles, finitions, extérieur) et la maquette d'un plan", () => {
    const m = demo();
    const etat = { meubles: m.meubles.slice(0, 3), finitions: { [m.pieces[0].id]: { sol: "chene-clair" } }, exterieur: { ...EXTERIEUR_DEFAUT, toit: "4pans" as const } };
    const ligne = ligneAEcrire("plan:p-123", etat, { titre: m.titre, maquette: m });
    assert.equal(ligne.cle, "plan:p-123");
    const relu = lireLigne(JSON.parse(JSON.stringify(ligne)), m);
    assert.ok(relu);
    assert.deepEqual(relu.meubles, etat.meubles);
    assert.equal(relu.exterieur.toit, "4pans");
    assert.ok(relu.maquette);
    assert.equal(relu.maquette.pieces.length, m.pieces.length);
    assert.equal(relu.maquette.source, "plan");
    assert.equal(versFormat(m)["format"], "mimmozia.maquette-3d");
  });

  it("le plus récent gagne ; une ligne sans date est ignorée", () => {
    assert.equal(serveurPlusRecent(10_000, null), true);
    assert.equal(serveurPlusRecent(10_000, 20_000), false);
    assert.equal(serveurPlusRecent(30_000, 20_000), true);
    assert.equal(lireLigne({ meubles: [] }, {}), null);
  });

  it("table absente (migration non appliquée) reconnue", () => {
    assert.equal(estTableAbsente({ code: "42P01" }), true);
    assert.equal(estTableAbsente({ code: "PGRST205", message: "Could not find the table 'public.maquettes_3d'" }), true);
    assert.equal(estTableAbsente({ code: "23505", message: "duplicate key" }), false);
  });
});
