// src/spaces/investisseur/services/codeCommuneBien.test.ts — BILAN-INDICES-3
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/investisseur/services/codeCommuneBien.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { adresseGeocodable, codeCommuneDepuisAdresse, codeCommuneStocke } from "./codeCommuneBien";
import { computeTravauxSimulation } from "./travauxCalculator.service";

test("code commune porté par le bien : formes valides seulement", () => {
  assert.equal(codeCommuneStocke({ codeInsee: "75111" }), "75111");
  assert.equal(codeCommuneStocke({ citycode: "2a004" }), "2A004");
  assert.equal(codeCommuneStocke({ zipCode: "75011" }), undefined); // un code postal n'est pas un code commune
  assert.equal(codeCommuneStocke({ code_insee: "75" }), undefined);
  assert.equal(codeCommuneStocke(undefined), undefined);
  assert.equal(adresseGeocodable({ address: "10 rue X", zipCode: "92100", city: "Boulogne" }), "10 rue X, 92100 Boulogne");
  assert.equal(adresseGeocodable({ address: "10 rue X" }), undefined);
});

test("géocodage BAN : citycode lu, échec réseau → undefined", async () => {
  const ok = (async () => ({ ok: true, json: async () => ({ features: [{ properties: { citycode: "92012" } }] }) })) as unknown as typeof fetch;
  assert.equal(await codeCommuneDepuisAdresse("10 rue X, 92100 Boulogne", ok), "92012");
  const ko = (async () => { throw new Error("réseau"); }) as unknown as typeof fetch;
  assert.equal(await codeCommuneDepuisAdresse("x", ko), undefined);
});

test("simulateur : code commune → zone ; sans code → « zone inconnue : tarif province »", () => {
  const base = { version: 1 as const, mode: "simple" as const, range: "standard" as const, renovationLevel: "standard" as const, surfaceTotalM2: 60,
    complexity: 1 as const, options: { cuisineRefaire: "none", sdbRefaire: "full", electricite: "partial", plomberie: "none", menuiseries: "none",
      isolationThermique: "none", isolationPhonique: "none", demolition: "none", gravats: "none", humiditeTraitement: "none", moe: "none" } as never,
    pieces: [], updatedAt: "" };
  const sans = computeTravauxSimulation(base), paris = computeTravauxSimulation({ ...base, codeCommune: "75111" });
  assert.equal(sans.mentionZone, "zone inconnue : tarif province");
  assert.equal(sans.zoneConnue, false);
  assert.equal(paris.region, "paris");
  assert.match(paris.mentionZone ?? "", /zone Paris/);
  assert.ok(Math.abs(paris.totalWithBuffer - sans.totalWithBuffer * 1.5) < 0.02);
});
