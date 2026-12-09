// src/spaces/copilot/lib/codeInseeDeal.test.ts — BILAN-INDICES-5
// Lancement : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/lib/codeInseeDeal.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { champsCodeInseeDuDeal, estPageDuDeal, pageContextPourEnvoi } from "./codeInseeDeal";

const deal = { id: "d1", address: "12 rue Oberkampf", zipCode: "75011", city: "Paris", codeCommune: "75111", codeCommuneAdresse: "12 rue Oberkampf, 75011 Paris" };

test("pages d'un deal seulement (pas le pipeline, le sourcing, le marché, les risques)", () => {
  for (const p of ["/marchand-de-bien/deal-center", "/marchand-de-bien/analyse", "/marchand-de-bien/execution/simulation", "/marchand-de-bien/sortie/"]) assert.ok(estPageDuDeal(p), p);
  for (const p of ["/marchand-de-bien", "/marchand-de-bien/sourcing", "/marchand-de-bien/marche", "/marchand-de-bien/risques", "/mimmozia", "/promoteur/foncier"]) assert.ok(!estPageDuDeal(p), p);
});

test("code du deal (à jour de son adresse) avec l'origine « deal », sur la page d'un deal", () => {
  assert.deepEqual(champsCodeInseeDuDeal(deal, "/marchand-de-bien/deal-center"), { code_insee: "75111", code_insee_origine: "deal" });
  assert.deepEqual(champsCodeInseeDuDeal(deal, "/marchand-de-bien"), {});
  assert.deepEqual(champsCodeInseeDuDeal({ ...deal, address: "3 rue Neuve" }, "/marchand-de-bien/deal-center"), {}); // adresse changée
  assert.deepEqual(champsCodeInseeDuDeal(null, "/marchand-de-bien/deal-center"), {});
});

test("envoi : code gardé seulement si la page ouverte est la page de deal qui l'a posé", () => {
  const pc = { pathname: "/marchand-de-bien/deal-center", space: "marchand", code_insee: "75111", code_insee_origine: "deal" as const };
  assert.equal(pageContextPourEnvoi(pc, "/marchand-de-bien/deal-center"), pc);
  for (const ailleurs of ["/mimmozia", "/marchand-de-bien", "/marchand-de-bien/analyse"]) {
    const e = pageContextPourEnvoi(pc, ailleurs);
    assert.equal(e.code_insee, undefined, ailleurs); assert.equal(e.code_insee_origine, undefined); assert.equal(e.space, "marchand");
  }
  assert.equal(pc.code_insee, "75111"); // objet reçu non modifié
  const sans = { pathname: "/marchand-de-bien", space: "marchand" };
  assert.equal(pageContextPourEnvoi(sans, "/mimmozia"), sans);
});

test("branchements : synchronisation du deal et client du tchat", () => {
  const hook = readFileSync(new URL("../../marchand/hooks/useMarchandDealCopilotSync.ts", import.meta.url), "utf8");
  assert.match(hook, /champsCodeInseeDuDeal\(deal, pathname\)/);
  const client = readFileSync(new URL("./copilotClient.ts", import.meta.url), "utf8");
  assert.match(client, /pageContextPourEnvoi\(pageContext, window\.location\.pathname\)/);
});
