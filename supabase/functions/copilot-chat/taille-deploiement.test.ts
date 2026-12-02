// supabase/functions/copilot-chat/taille-deploiement.test.ts — TAILLE-1
// La source déployée de copilot-chat doit rester SOUS 4 000 000 octets (limite Supabase : 5 Mo, déploiement sans
// Docker). On mesure ce que la CLI téléverserait : la copie compacte générée par scripts/preparer-deploiement.mjs,
// vers laquelle supabase/config.toml fait pointer l'entrypoint. Génération EN MÉMOIRE : rien n'est écrit.
// Lancer :
//   deno test --allow-read --allow-env supabase/functions/copilot-chat/taille-deploiement.test.ts
//   (sans Deno : node --experimental-transform-types --no-warnings
//      --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>)
import { assert, assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  compacterJson, compacterScript, genererCopie,
} from '../../../scripts/preparer-deploiement.mjs';
import {
  entreeConfiguree, LIMITE_MIMMOZA, LIMITE_SUPABASE, mesurerFonction,
} from '../../../scripts/taille-fonction.mjs';

const RACINE = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const enSlash = (p: string) => p.split('\\').join('/');

Deno.test('TAILLE-1 · config.toml : copilot-chat se déploie depuis sa copie compacte', () => {
  const entree = entreeConfiguree(RACINE, 'copilot-chat');
  assert(entree !== null, 'entrypoint absent de [functions.copilot-chat]');
  assert(
    enSlash(entree).endsWith('supabase/.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts'),
    `entrypoint inattendu : ${entree}`,
  );
});

Deno.test('TAILLE-1 · la copie déployée de copilot-chat pèse moins de 4 000 000 octets, sans fichier manquant', () => {
  const g = genererCopie(RACINE, 'copilot-chat');
  console.log(`copilot-chat : sources ${g.source.total} octets (${g.source.nombre} fichiers) -> copie ${g.copie.total} octets (${g.copie.nombre} fichiers)`);
  assertEquals(g.manquants, [], 'la copie importe des fichiers absents');
  assert(g.copie.nombre > 0);
  assert(g.copie.total < LIMITE_MIMMOZA, `copie de ${g.copie.total} octets >= ${LIMITE_MIMMOZA}`);
  assert(g.copie.total < LIMITE_SUPABASE);
  // Toute la copie atteinte vient d'un fichier source téléversé (pas de fichier inventé).
  const sources = new Set(g.source.fichiers.map((f: { chemin: string }) => f.chemin));
  for (const f of g.copie.fichiers) {
    assert(sources.has(f.chemin.replace(/^supabase\/\.deploiement\/copilot-chat\//, '')), `fichier sans source : ${f.chemin}`);
  }
});

Deno.test('TAILLE-1 · mesure : même parcours que la CLI (commentaires suivis, import dynamique, distants ignorés)', () => {
  const fichiers: Record<string, string> = {
    'supabase/functions/f/index.ts': [
      "import { a } from './a.ts';",
      "// import { b } from './b.ts';   (un commentaire est suivi par la CLI)",
      "const c = await import('./c.json', { with: { type: 'json' } });",
      "import { z } from 'npm:zod@3';",
      "import { serve } from 'https://deno.land/std/http/server.ts';",
      "import './sans-extension';",
      "import { m } from './manquant.ts';",
    ].join('\n'),
    'supabase/functions/f/a.ts': 'export const a = 1;',
    'supabase/functions/f/b.ts': 'export const b = 22;',
    'supabase/functions/f/c.json': '{"c":3}',
  };
  const parChemin = new Map(Object.entries(fichiers).map(([k, v]) => [resolve(RACINE, k), new TextEncoder().encode(v)]));
  const m = mesurerFonction(RACINE, 'f', { entree: resolve(RACINE, 'supabase/functions/f/index.ts'), lire: (c: string) => parChemin.get(c) ?? null });
  assertEquals(m.fichiers.map((f: { chemin: string }) => f.chemin).sort(), [
    'supabase/functions/f/a.ts', 'supabase/functions/f/b.ts', 'supabase/functions/f/c.json', 'supabase/functions/f/index.ts',
  ]);
  assertEquals(m.total, [...Object.values(fichiers)].reduce((s, t) => s + new TextEncoder().encode(t).length, 0));
  assertEquals(m.avertissements, ['failed to read file: open supabase/functions/f/manquant.ts']);
});

Deno.test('TAILLE-1 · compactage : commentaires retirés, jetons intacts (chaînes, gabarits, regex, ASI)', () => {
  const source = [
    '/// <reference lib="dom" />',
    '/** JSDoc */',
    'export function f(x: number): number {',
    '  // commentaire',
    '  const url = "https://exemple.fr/a//b"; /* bloc */ const re = /a\\/\\/b/g;',
    '  const g = `ligne 1 // pas un commentaire',
    '    ${x /* dans l\'expression */ + 1} /* garde dans le gabarit */`;',
    '  const d = x / 2 / /* c */ 3;',
    '  let i = 0',
    '  i',
    '  ++',
    '  x',
    '  resultats.push(url, re.source, g, d, i, x)',
    '  return /* bloc',
    '  multi-ligne */ x',
    '}',
  ].join('\n');
  const sortie = compacterScript('essai.ts', source);
  assert(sortie.startsWith('/// <reference lib="dom" />\n'), 'directive /// <reference> gardée');
  assert(!sortie.includes('JSDoc') && !sortie.includes('// commentaire') && !sortie.includes('/* bloc */') && !sortie.includes('/* c */'));
  assert(sortie.includes('"https://exemple.fr/a//b"'));
  assert(sortie.includes('/a\\/\\/b/g'));
  assert(sortie.includes('`ligne 1 // pas un commentaire\n    ${x + 1} /* garde dans le gabarit */`'));
  assert(sortie.includes('x / 2 / 3'));
  // ASI : « i \n ++ \n x » reste « i; ++x » ; « return /*…\n…*/ x » reste « return; x ».
  assert(sortie.includes('i\n++\nx'));
  assert(sortie.includes('return\nx'));
  // Même comportement à l'exécution (types retirés à la main dans cet essai) :
  const js = (t: string) => t.replace('/// <reference lib="dom" />', '').replace('(x: number): number', '(x)').replace('export ', '');
  const executer = (t: string) => new Function(`const resultats = [];\n${js(t)}\nreturn [f(4), resultats];`)();
  const avant = executer(source);
  assertEquals(executer(sortie), avant);
  // « return » suivi d'un saut de ligne (dans le commentaire) rend undefined, avant comme après.
  assertEquals(avant, [undefined, ['https://exemple.fr/a//b', 'a\\/\\/b', 'ligne 1 // pas un commentaire\n    5 /* garde dans le gabarit */', 4 / 2 / 3, 0, 5]]);
});

Deno.test('TAILLE-1 · compactage : une erreur de syntaxe ARRÊTE la génération ; JSON compacté sans changement', () => {
  assertThrows(() => compacterScript('casse.ts', 'const a = ;'), Error, 'erreur de syntaxe');
  const json = '{\n  "a": [1, 2, {"b": "c // d"}],\n  "e": null\n}\n';
  assertEquals(compacterJson('x.json', json), '{"a":[1,2,{"b":"c // d"}],"e":null}');
});
