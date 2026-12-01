// src/lib/billing/grilleValidee.test.ts — node --test
// MC-0b : la grille de packs 2026-12-a est VALIDÉE par Albé le 01/12/2026, sans changement de prix.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PACKS_JETONS,
  STATUT_GRILLE_PACKS,
  VERSION_GRILLE,
  empreinteCatalogue,
} from "../../../supabase/functions/_shared/billing/catalogue.ts";

test("grille de packs 2026-12-a : validée par Albé le 01/12/2026", () => {
  assert.equal(VERSION_GRILLE, "2026-12-a");
  assert.equal(STATUT_GRILLE_PACKS, "validée par Albé le 01/12/2026");
});

test("prix inchangés : 200 = 20 €, 1 000 = 95 €, 2 500 = 225 €, 5 000 = 425 € HT", () => {
  assert.deepEqual(
    PACKS_JETONS.map((p) => [p.code, p.jetons, p.prixHT, p.remisePct]),
    [
      ["tokens_200", 200, 20, 0],
      ["tokens_1000", 1000, 95, 5],
      ["tokens_2500", 2500, 225, 10],
      ["tokens_5000", 5000, 425, 15],
    ],
  );
});

test("empreinte inchangée (table sœur billing_catalogue toujours synchronisée)", () => {
  assert.equal(empreinteCatalogue(), "0a393c07");
});
