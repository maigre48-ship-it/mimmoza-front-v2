// src/spaces/marchand/services/codeCommuneDeal.test.ts — BILAN-INDICES-4
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/marchand/services/codeCommuneDeal.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { assurerCodeCommuneDeal, champsCodeCommune, codeCommuneAJour, reprendreCodesCommuneDeals } from "./codeCommuneDeal";

const ban = (citycode: string, appels: string[] = []) => (async (url: string) => {
  appels.push(url);
  return { ok: true, json: async () => ({ features: [{ properties: { citycode } }] }) };
}) as unknown as typeof fetch;

test("le code n'est gardé que pour l'adresse actuelle du deal", () => {
  const d = { id: "d1", address: "10 rue X", zipCode: "75011", city: "Paris", codeCommune: "75111", codeCommuneAdresse: "10 rue X, 75011 Paris" };
  assert.equal(codeCommuneAJour(d), "75111");
  assert.deepEqual(champsCodeCommune(d), { codeCommune: "75111", codeCommuneAdresse: "10 rue X, 75011 Paris" });
  const deplace = { ...d, zipCode: "92100", city: "Boulogne" };
  assert.equal(codeCommuneAJour(deplace), undefined);
  assert.deepEqual(champsCodeCommune(deplace), {});
  assert.equal(codeCommuneAJour({ ...d, codeCommune: "75" }), undefined);
});

test("création / modification : géocodage BAN puis enregistrement ; déjà à jour : aucun appel", async () => {
  const enreg: Array<[string, unknown]> = [];
  const appels: string[] = [];
  const d = { id: "d1", address: "1 place Y", zipCode: "92100", city: "Boulogne" };
  assert.equal(await assurerCodeCommuneDeal(d, (id, c) => enreg.push([id, c]), ban("92012", appels)), "92012");
  assert.deepEqual(enreg, [["d1", { codeCommune: "92012", codeCommuneAdresse: "1 place Y, 92100 Boulogne" }]]);
  const aJour = { ...d, codeCommune: "92012", codeCommuneAdresse: "1 place Y, 92100 Boulogne" };
  assert.equal(await assurerCodeCommuneDeal(aJour, () => assert.fail("pas d'écriture"), ban("00000", appels)), "92012");
  assert.equal(appels.length, 1);
  const ko = (async () => { throw new Error("réseau"); }) as unknown as typeof fetch;
  assert.equal(await assurerCodeCommuneDeal({ id: "d2", city: "Lyon" }, () => assert.fail("pas d'écriture"), ko), undefined);
  assert.equal(await assurerCodeCommuneDeal({ id: "d3" }, () => assert.fail("pas d'adresse"), ban("1")), undefined);
});

test("reprise des deals existants : seuls ceux qui ont une adresse et pas de code à jour", async () => {
  const enreg: string[] = [];
  const n = await reprendreCodesCommuneDeals([
    { id: "a", city: "Lyon", zipCode: "69003" },
    { id: "b" },
    { id: "c", city: "Paris", zipCode: "75011", codeCommune: "75111", codeCommuneAdresse: "75011 Paris" },
  ], (id) => enreg.push(id), ban("69383"));
  assert.equal(n, 1);
  assert.deepEqual(enreg, ["a"]);
});
