// e2e/ui1-outils.ts — UI-1 : connexion et ouverture de la page du chat (partagé par les deux fichiers de captures).
import { expect, type Page } from "@playwright/test";

export const DOSSIER_CAPTURES = "docs/mon-petit-promoteur/captures-ui1";

export async function seConnecterEtOuvrirLeChat(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("nom@exemple.com").fill(process.env.E2E_EMAIL!);
  await page.getByPlaceholder("Votre mot de passe").fill(process.env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/(mimmozia|dashboard)/, { timeout: 30_000 });
  await page.goto("/mimmozia");
  await expect(page.getByPlaceholder("Écrivez ou dictez votre message…")).toBeVisible();
  await page.waitForTimeout(1500); // polices, orbe, carrousel
}

