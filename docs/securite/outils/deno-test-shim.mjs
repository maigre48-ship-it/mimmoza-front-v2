// docs/securite/outils/deno-test-shim.mjs
// Permet de lancer un test écrit pour Deno (Deno.test + node:assert) avec Node 22.18+ :
//   node --import ./docs/securite/outils/deno-test-shim.mjs --test <fichier>.test.ts
// Ne remplace pas `deno test` (pas de vérification de types Deno) : c'est un filet quand Deno n'est pas installé.
import { test } from 'node:test';
if (!globalThis.Deno) {
  globalThis.Deno = {
    test(nom, fn) { return typeof nom === 'object' ? test(nom.name, nom.fn) : test(nom, fn); },
    env: { get: (k) => process.env[k], set: (k, v) => { process.env[k] = v; }, delete: (k) => { delete process.env[k]; } },
  };
}
