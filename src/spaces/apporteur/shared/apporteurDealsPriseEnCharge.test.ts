// SECU-APPORTEUR-1 (12/12/2026) : node --import ./scripts/crochets-tests.mjs --test src/spaces/apporteur/shared/apporteurDealsPriseEnCharge.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PRISE_EN_CHARGE_MESSAGES,
  PriseEnChargeError,
  RPC_RATTACHER_ETUDE,
  RPC_REFUSER,
  codePriseEnCharge,
  parametresRattacherEtude,
  parametresRefuser,
} from "./apporteurDealsPriseEnCharge.ts";

test("noms des fonctions SQL appelées", () => {
  assert.equal(RPC_RATTACHER_ETUDE, "rattacher_etude_apporteur_deal");
  assert.equal(RPC_REFUSER, "refuser_apporteur_deal");
});

test("paramètres : uniquement deal, étude et qualifier — jamais prix, commission ni coordonnées", () => {
  const p = parametresRattacherEtude("d1", "s1", true);
  assert.deepEqual(p, { p_deal_id: "d1", p_study_id: "s1", p_qualifier: true });
  assert.deepEqual(Object.keys(parametresRattacherEtude("d1", "s1", false)).sort(), ["p_deal_id", "p_qualifier", "p_study_id"]);
  assert.deepEqual(parametresRefuser("d1"), { p_deal_id: "d1" });
  assert.throws(() => parametresRattacherEtude("", "s1", false));
  assert.throws(() => parametresRattacherEtude("d1", "", false));
  assert.throws(() => parametresRefuser(""));
});

test("erreurs Postgres → codes métier", () => {
  assert.equal(codePriseEnCharge("NON_PRIS_EN_CHARGE"), "NON_PRIS_EN_CHARGE");
  assert.equal(codePriseEnCharge("ERROR: ETUDE_INTROUVABLE (P0009)"), "ETUDE_INTROUVABLE");
  assert.equal(codePriseEnCharge("STATUT_INCOMPATIBLE"), "STATUT_INCOMPATIBLE");
  assert.equal(codePriseEnCharge("DEAL_NOT_FOUND"), "DEAL_NOT_FOUND");
  assert.equal(codePriseEnCharge("PROPRE_DEAL"), "PROPRE_DEAL");
  assert.equal(codePriseEnCharge("NOT_AUTHENTICATED"), "NOT_AUTHENTICATED");
  assert.equal(codePriseEnCharge("Could not find the function public.refuser_apporteur_deal"), "UNKNOWN");
  assert.equal(codePriseEnCharge(undefined), "UNKNOWN");
  assert.equal(codePriseEnCharge(null), "UNKNOWN");
});

test("messages en français, lisibles, sans code technique", () => {
  for (const [code, message] of Object.entries(PRISE_EN_CHARGE_MESSAGES)) {
    assert.ok(message.length > 10, code);
    assert.doesNotMatch(message, /[A-Z]{4,}_[A-Z]/, code);
  }
  const e = new PriseEnChargeError("NON_PRIS_EN_CHARGE");
  assert.equal(e.code, "NON_PRIS_EN_CHARGE");
  assert.equal(e.message, "Débloquez d'abord cette opportunité.");
  assert.ok(e instanceof Error);
});
