// e2e/ui1-captures.spec.ts — UI-1 (01/12/2026) : captures et contrôles de la refonte de la page du chat.
//
// Lancement (PowerShell, voir docs/mon-petit-promoteur/UI-1-journal.md § 7) :
//   $env:E2E_EMAIL="…"; $env:E2E_PASSWORD="…"; npx playwright test e2e/ui1-captures.spec.ts e2e/ui1-captures.mobile.spec.ts
// Les captures sont écrites dans docs/mon-petit-promoteur/captures-ui1/.
// Aucun message n'est envoyé (aucun jeton consommé) : on ouvre seulement une conversation existante, s'il y en a une.

import { expect, test } from "@playwright/test";
import { DOSSIER_CAPTURES as DOSSIER, seConnecterEtOuvrirLeChat } from "./ui1-outils";

const EMAIL = process.env.E2E_EMAIL;
const MOT_DE_PASSE = process.env.E2E_PASSWORD;

const formats = [
  { nom: "ordinateur", largeur: 1440, hauteur: 900 },
  { nom: "tablette", largeur: 1024, hauteur: 768 },
];

test.describe("UI-1 — page du chat (captures)", () => {
  test.skip(!EMAIL || !MOT_DE_PASSE, "Captures ignorées : définir E2E_EMAIL et E2E_PASSWORD (compte de test existant).");

  for (const f of formats) {
    test(`accueil, modules, conversation, workspace — ${f.nom}`, async ({ page }) => {
      await page.setViewportSize({ width: f.largeur, height: f.hauteur });
      await seConnecterEtOuvrirLeChat(page);

      // En-tête : plus de bouton « Studio 3D » ; les modules sont repliés derrière « Modules ».
      await expect(page.getByRole("link", { name: /Studio 3D : nouveau projet/ })).toHaveCount(0);
      await page.screenshot({ path: `${DOSSIER}/${f.nom}-01-accueil.png`, fullPage: false });

      const modules = page.locator(".mpp-modules__bouton");
      if (await modules.isVisible()) {
        await modules.click();
        await expect(page.locator("#mpp-modules")).toBeVisible();
        await page.screenshot({ path: `${DOSSIER}/${f.nom}-02-modules.png` });
        await page.keyboard.press("Escape");
        await expect(page.locator("#mpp-modules")).toBeHidden();
      }

      // Conversation existante (aucun envoi).
      const premiere = page.locator(".mzia-conv__main").first();
      test.skip((await premiere.count()) === 0, "Aucune conversation dans ce compte : captures de la conversation ignorées.");
      await premiere.click();
      await expect(page.locator(".copilot-chat--jarvis")).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(1500);

      // Workspace FERMÉ par défaut.
      await expect(page.locator("#mzia-workspace")).toBeHidden();
      await page.screenshot({ path: `${DOSSIER}/${f.nom}-03-conversation.png` });

      // Survol d'une réponse : les exports apparaissent.
      const reponse = page.locator(".copilot-message--assistant").last();
      if (await reponse.count()) {
        await reponse.hover();
        await page.screenshot({ path: `${DOSSIER}/${f.nom}-04-survol-reponse.png` });
      }

      // Ouverture à droite, plein écran, retour instantané.
      await page.getByRole("button", { name: "Ouvrir l’espace de travail" }).click();
      await expect(page.locator("#mzia-workspace")).toBeVisible();
      await page.screenshot({ path: `${DOSSIER}/${f.nom}-05-workspace.png` });
      await page.getByRole("button", { name: "Afficher en plein écran" }).click();
      await page.screenshot({ path: `${DOSSIER}/${f.nom}-06-workspace-plein-ecran.png` });
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Revenir à la conversation" }).click();
      await expect(page.locator("#mzia-workspace")).toBeHidden();

      // Colonne repliée.
      await page.getByRole("button", { name: "Réduire le menu" }).click();
      await page.screenshot({ path: `${DOSSIER}/${f.nom}-07-colonne-repliee.png` });
      await page.getByRole("button", { name: "Déployer le menu" }).click();
    });
  }
});
