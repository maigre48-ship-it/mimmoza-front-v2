// e2e/ui1-captures.mobile.spec.ts — UI-1 (01/12/2026) : captures smartphone (projet Playwright « mobile », 390 × 844).
// Même compte de test que ui1-captures.spec.ts ; aucun message envoyé.

import { expect, test } from "@playwright/test";
import { DOSSIER_CAPTURES as DOSSIER, seConnecterEtOuvrirLeChat } from "./ui1-outils";

const EMAIL = process.env.E2E_EMAIL;
const MOT_DE_PASSE = process.env.E2E_PASSWORD;

test.describe("UI-1 — page du chat sur smartphone (captures)", () => {
  test.skip(!EMAIL || !MOT_DE_PASSE, "Captures ignorées : définir E2E_EMAIL et E2E_PASSWORD (compte de test existant).");

  test("accueil, menu, conversation, workspace en plein écran", async ({ page }) => {
    await seConnecterEtOuvrirLeChat(page);
    await page.screenshot({ path: `${DOSSIER}/smartphone-01-accueil.png` });

    await page.getByRole("button", { name: "Ouvrir les conversations et projets" }).click();
    await page.screenshot({ path: `${DOSSIER}/smartphone-02-menu.png` });

    const premiere = page.locator(".mzia-conv__main").first();
    test.skip((await premiere.count()) === 0, "Aucune conversation dans ce compte.");
    await premiere.click();
    await expect(page.locator(".copilot-chat--jarvis")).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1500);
    await expect(page.locator("#mzia-workspace")).toBeHidden();
    await page.screenshot({ path: `${DOSSIER}/smartphone-03-conversation.png` });

    await page.getByRole("button", { name: "Ouvrir l’espace de travail" }).click();
    await expect(page.locator("#mzia-workspace")).toBeVisible();
    await page.screenshot({ path: `${DOSSIER}/smartphone-04-workspace.png` });
    await page.getByRole("button", { name: "Revenir à la conversation" }).click();
    await expect(page.locator("#mzia-workspace")).toBeHidden();
  });
});
