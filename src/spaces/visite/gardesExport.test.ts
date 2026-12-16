// src/spaces/visite/gardesExport.test.ts
// GLB-EXPORT-1 : le blocage « Export de la maquette 3D… » du 16/12 (montage StrictMode) et le délai de garde.
// Lancer : npx tsx --test src/spaces/visite/gardesExport.test.ts

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avecDelaiDeGarde, DELAI_EXPORT_MAQUETTE_MS, MESSAGE_DELAI_EXPORT, suivreMontage } from "./gardesExport.ts";

/** Ce que fait React en développement (StrictMode) : monter, démonter, remonter. */
function monterEnStrictMode(effet: () => () => void): () => void {
  const nettoyage1 = effet();
  nettoyage1();
  return effet();
}

describe("GLB-EXPORT-1 — suivi du montage", () => {
  it("reproduit la cause : l'ancien effet laisse « monté » à false après le remontage de StrictMode", () => {
    const ref = { current: true };
    const ancienEffet = () => () => { ref.current = false; };
    monterEnStrictMode(ancienEffet);
    assert.equal(ref.current, false, "c'est ce false qui faisait abandonner l'export terminé (roue sans fin)");
  });

  it("corrigé : monté = true après monter / démonter / remonter, false au vrai démontage", () => {
    const ref = { current: true };
    const demonter = monterEnStrictMode(suivreMontage(ref));
    assert.equal(ref.current, true);
    demonter();
    assert.equal(ref.current, false);
  });

  it("le panneau « Images & film pro » et la carte de commande d'image utilisent le suivi corrigé", () => {
    for (const chemin of ["./PanneauImagesFilmPro.tsx", "../copilot/studio3d/CarteCommandeImage.tsx"]) {
      const src = readFileSync(new URL(chemin, import.meta.url), "utf8");
      assert.match(src, /useEffect\(suivreMontage\(monte\), \[\]\)/, chemin);
      assert.doesNotMatch(src, /useEffect\(\(\) => \(\) => \{ monte\.current = false; \}, \[\]\)/, chemin);
    }
    const panneau = readFileSync(new URL("./PanneauImagesFilmPro.tsx", import.meta.url), "utf8");
    assert.match(panneau, /avecDelaiDeGarde\(p\.exporter\(/, "l'export est borné par le délai de garde");
  });
});

describe("GLB-EXPORT-1 — délai de garde", () => {
  it("laisse passer le résultat d'une promesse qui aboutit", async () => {
    assert.equal(await avecDelaiDeGarde(Promise.resolve(42), 50, "trop long"), 42);
  });

  it("transmet l'erreur d'une promesse rejetée", async () => {
    await assert.rejects(avecDelaiDeGarde(Promise.reject(new Error("export cassé")), 50, "trop long"), /export cassé/);
  });

  it("rejette avec le message clair si la promesse ne revient jamais", async () => {
    const jamais = new Promise<never>(() => undefined);
    await assert.rejects(avecDelaiDeGarde(jamais, 20, MESSAGE_DELAI_EXPORT), (e: Error) => e.message === MESSAGE_DELAI_EXPORT);
  });

  it("délai de l'export : 2 minutes", () => {
    assert.equal(DELAI_EXPORT_MAQUETTE_MS, 120_000);
    assert.match(MESSAGE_DELAI_EXPORT, /2 minutes/);
  });
});
