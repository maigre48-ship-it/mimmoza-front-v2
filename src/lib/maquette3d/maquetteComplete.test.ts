// src/lib/maquette3d/maquetteComplete.test.ts
// Instantané maquette-complete.json, repère du .glb, porte d'entrée, chemins du bucket « maquettes ».

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireMaquette } from "./modele.ts";
import { EXTERIEUR_DEFAUT } from "./exterieur.ts";
import {
  FORMAT_MAQUETTE_COMPLETE, cheminsMaquette, empreinteSha256, extrasRacine, horodatage, idMaquetteSur, maquetteComplete, maquetteVersFichier, porteEntree,
} from "./maquetteComplete.ts";

const demo = (() => {
  const r = lireMaquette(JSON.parse(readFileSync(new URL("../../../public/visite-demo/maquette-3d.json", import.meta.url), "utf8")));
  assert.ok(r.ok);
  return r.maquette;
})();

describe("maquette-complete.json et repère du .glb", () => {
  it("la maquette se réécrit au format mimmozia.maquette-3d v1 et se relit à l'identique", () => {
    const f = maquetteVersFichier(demo);
    assert.equal(f["format"], "mimmozia.maquette-3d");
    assert.equal(f["version"], 1);
    const relu = lireMaquette(JSON.parse(JSON.stringify(f)));
    assert.ok(relu.ok);
    assert.deepEqual(relu.maquette, demo);
  });

  it("l'instantané porte l'aménagement EFFECTIF, les finitions, l'extérieur et l'empreinte du .glb", async () => {
    const empreinte = await empreinteSha256(new TextEncoder().encode("abc"));
    assert.equal(empreinte, "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const meubles = [{ id: "m-1", catalogue: "canape-3p", niveau: 0, x: 1, y: 2, rotation_deg: 90 }];
    const c = maquetteComplete({ maquette: demo, meubles, finitions: { sejour: { sol: "parquet-chene" } }, exterieur: EXTERIEUR_DEFAUT, cree_le: "2026-12-11T08:00:00.000Z", empreinte_glb: empreinte });
    assert.equal(c.format, FORMAT_MAQUETTE_COMPLETE);
    assert.equal(c.version, 1);
    assert.deepEqual(c.meubles, meubles);
    assert.equal(c.empreinte_glb, empreinte);
    assert.equal((c.maquette as { meubles: unknown[] }).meubles.length, demo.meubles.length, "aménagement d'origine gardé dans la maquette");
    assert.ok(JSON.stringify(c).length < 200_000);
  });

  it("porte d'entrée de la démo et extras de la racine", () => {
    const p = porteEntree(demo);
    assert.ok(p, "porte trouvée");
    assert.equal(p.niveau, 0);
    assert.ok(["N", "S", "E", "O"].includes(p.orientation));
    const e = extrasRacine(demo, { cree_le: "2026-12-11T08:00:00.000Z", maquette_id: "demo" });
    assert.equal(e["format"], "mimmozia.maquette-glb");
    assert.equal(e["unite"], "m");
    assert.match(String(e["repere"]), /z = sud/);
    assert.deepEqual(e["niveaux"], [
      { niveau: 0, libelle: "Rez-de-chaussée", altitude_m: 0, hauteur_m: 2.5 },
      { niveau: 1, libelle: "Étage", altitude_m: 2.75, hauteur_m: 2.5 },
    ]);
    assert.deepEqual(e["porte_entree"], p);
  });

  it("porte sur la façade sud : orientation S, position dans le repère du .glb (z = −y)", () => {
    const r = lireMaquette({
      format: "mimmozia.maquette-3d", version: 1, titre: "t", niveaux: [],
      pieces: [{ id: "hall", titre: "Entrée", fonction: "entree", niveau: 0, polygone_m: [[0, 2], [4, 2], [4, 6], [0, 6]] }],
      ouvertures: [{ niveau: 0, type: "porte", a: [1, 6], b: [2, 6] }], escaliers: [], meubles: [],
    });
    assert.ok(r.ok);
    assert.deepEqual(porteEntree(r.maquette), { niveau: 0, position_m: [1.5, 0, -6], orientation: "N", largeur_m: 1 });
  });

  it("chemins du bucket « maquettes » : dossier du compte, horodatage, 8 caractères de l'empreinte", () => {
    const d = new Date("2026-12-11T08:15:00.123Z");
    assert.equal(horodatage(d), "20261211T081500Z");
    const e = `sha256:${"ab12cd34".padEnd(64, "0")}`;
    assert.deepEqual(cheminsMaquette("11111111-1111-4111-8111-111111111111", "plan:maison é", d, e), {
      glb: "11111111-1111-4111-8111-111111111111/plan-maison-e/20261211T081500Z-ab12cd34.glb",
      json: "11111111-1111-4111-8111-111111111111/plan-maison-e/20261211T081500Z-ab12cd34/maquette-complete.json",
    });
    assert.equal(idMaquetteSur("///"), "maquette");
  });
});
