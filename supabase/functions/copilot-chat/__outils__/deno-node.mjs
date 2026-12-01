// supabase/functions/copilot-chat/__outils__/deno-node.mjs
// Lance un test écrit pour Deno avec Node 22.18+ (suppression des types native), quand Deno n'est pas installé :
//   node --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <fichier>.test.ts
// Reprend l'adaptateur de docs/securite/outils/deno-test-shim.mjs (branche securite-p0) et y ajoute :
//   · Deno.test avec options et t.step ; Deno.readTextFileSync / readTextFile / writeTextFileSync ; Deno.serve neutre ;
//   · la résolution des spécificateurs npm:, jsr: et https: (voir deno-node-hooks.mjs).
// Ce n'est PAS `deno test` : pas de vérification de types Deno, pas de permissions. C'est un filet, signalé comme tel.
import { test } from 'node:test';
import { register } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

register(new URL('./deno-node-hooks.mjs', import.meta.url));

const chemin = (p) => (p instanceof URL ? fileURLToPath(p) : String(p));
const adapterContexte = (t) => ({
  name: t.name,
  step: (nom, fn) => (typeof nom === 'object' ? t.test(nom.name, () => nom.fn(adapterContexte(t))) : t.test(nom, (u) => fn(adapterContexte(u)))),
});
function denoTest(a, b, c) {
  let nom, fn, options = {};
  if (typeof a === 'object') { options = a; nom = a.name; fn = a.fn ?? b; }
  else if (typeof b === 'function') { nom = a; fn = b; }
  else { nom = a; options = b ?? {}; fn = c; }
  const skip = Boolean(options.ignore);
  return test(nom, { skip }, (t) => fn(adapterContexte(t)));
}
denoTest.ignore = (a, b, c) => denoTest(typeof a === 'object' ? { ...a, ignore: true } : a, typeof b === 'function' ? { ignore: true } : { ...(b ?? {}), ignore: true }, typeof b === 'function' ? b : c);
denoTest.only = denoTest;

if (!globalThis.Deno) {
  globalThis.Deno = {
    test: denoTest,
    env: {
      get: (k) => process.env[k],
      set: (k, v) => { process.env[k] = v; },
      delete: (k) => { delete process.env[k]; },
      has: (k) => k in process.env,
      toObject: () => ({ ...process.env }),
    },
    readTextFileSync: (p) => readFileSync(chemin(p), 'utf8'),
    readTextFile: (p) => readFile(chemin(p), 'utf8'),
    readFileSync: (p) => new Uint8Array(readFileSync(chemin(p))),
    readFile: async (p) => new Uint8Array(await readFile(chemin(p))),
    writeTextFileSync: (p, t) => writeFileSync(chemin(p), t),
    // ORCH (01/12) : le banc BIM-17 écrivait ses résultats par Deno.mkdir / Deno.writeTextFile, absents ici
    // (« Deno.mkdir is not a function » à la fin du passage réel). Ajoutés pour tout script Deno lancé par l'adaptateur.
    writeTextFile: async (p, t) => writeFileSync(chemin(p), t),
    mkdirSync: (p, o) => { mkdirSync(chemin(p), o); },
    mkdir: async (p, o) => { mkdirSync(chemin(p), o); },
    // Deno.serve neutre : importer index.ts dans un test ne démarre aucun serveur.
    serve: () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} }),
    args: process.argv.slice(2),
    cwd: () => process.cwd(),
    exit: (c) => process.exit(c),
  };
}
