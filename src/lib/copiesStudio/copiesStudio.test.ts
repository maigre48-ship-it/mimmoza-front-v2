// src/lib/copiesStudio/copiesStudio.test.ts
// T0.6 — les fichiers recopiés depuis le Studio n'ont pas été modifiés ici seuls.
// docs/copies-studio/EMPREINTES.json est écrit par mimmozia-studio/scripts/synchroniser-copies-site.mjs :
// chaque copie doit avoir l'empreinte SHA-256 inscrite ; un dossier copié ne doit pas contenir de fichier
// inconnu du Studio. En cas d'échec : corriger la SOURCE dans le Studio, puis relancer le script
// (node scripts/synchroniser-copies-site.mjs <dossier du site>), jamais éditer la copie seule.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const racine = process.cwd();
const manifeste = JSON.parse(readFileSync(join(racine, "docs/copies-studio/EMPREINTES.json"), "utf8")) as {
  format: string;
  dossiers: { cible: string; exclure: string[] }[];
  copies: { source: string; cible: string; sha256Cible: string }[];
};

test("copies du Studio : manifeste lisible", () => {
  assert.equal(manifeste.format, "mimmoza.copies-studio");
  assert.ok(manifeste.copies.length >= 30, `copies suivies : ${manifeste.copies.length}`);
  for (const cle of [
    "src/spaces/promoteur/shared/echangeStudio/pontCommandesStudio.ts",
    "src/spaces/promoteur/shared/echangeStudio/catalogueCommandesStudio.json",
    "src/spaces/promoteur/shared/echangeStudio/mimmozaProjetV2.ts",
    "src/lib/bim/contratChiffrage.ts",
    "supabase/functions/_shared/projet/projectGraph/project-graph.v2.schema.json",
  ]) assert.ok(manifeste.copies.some((c) => c.cible === cle), `copie attendue dans le manifeste : ${cle}`);
});

test("copies du Studio : chaque fichier a l'empreinte du manifeste", () => {
  const ecarts: string[] = [];
  for (const c of manifeste.copies) {
    const chemin = join(racine, c.cible);
    if (!existsSync(chemin)) { ecarts.push(`absent : ${c.cible}`); continue; }
    const h = createHash("sha256").update(readFileSync(chemin)).digest("hex");
    if (h !== c.sha256Cible) ecarts.push(`modifié hors du Studio : ${c.cible} (source ${c.source})`);
  }
  assert.deepEqual(ecarts, []);
});

test("copies du Studio : aucun fichier inconnu dans un dossier copié", () => {
  const suivis = new Set(manifeste.copies.map((c) => c.cible));
  const enTrop: string[] = [];
  const parcourir = (d: string) => {
    for (const nom of readdirSync(d)) {
      const c = join(d, nom);
      if (statSync(c).isDirectory()) parcourir(c);
      else enTrop.push(relative(racine, c).split(sep).join("/"));
    }
  };
  for (const { cible, exclure } of manifeste.dossiers) {
    const avant = enTrop.length;
    parcourir(join(racine, cible));
    const ajoutes = enTrop.splice(avant).filter((f) => !suivis.has(f) && !exclure.includes(f.slice(cible.length + 1)));
    enTrop.push(...ajoutes);
  }
  assert.deepEqual(enTrop, []);
});
