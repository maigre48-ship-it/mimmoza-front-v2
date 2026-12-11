// supabase/functions/copilot-chat/allegement-deploiement.test.ts — ALLÈGEMENT-CHAT-1
// Copie de déploiement allégée (scripts/preparer-deploiement.mjs) : effacement des types (Node), resserrement des
// espaces, contrôle par compilation TypeScript. Les sources ne changent pas ; seul ce qui part au déploiement maigrit.
// Lancer :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     --test supabase/functions/copilot-chat/allegement-deploiement.test.ts
import { assert, assertEquals, assertNotEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import {
  cheminsSuivis, compacterFichier, compacterJson, compacterScript, effacerTypes, EFFACEMENT_DISPONIBLE, empreinteJs, genererCopie,
  nouveauBilan, resserrerScript,
} from '../../../scripts/preparer-deploiement.mjs';

const RACINE = resolve(fileURLToPath(new URL('../../../', import.meta.url)));

Deno.test('ALLÈGEMENT-CHAT-1 · resserrement : espaces inutiles retirées, jetons, sauts de ligne et imports intacts', () => {
  const source = [
    "import { y } from './y.ts';",
    'export const a = y - -1;',
    'const b = 1 .toString() + typeof a;',
    'const c = a / 2 / /x/g.source.length;',
    'const d = a ? .5 : 1;',
    'let i = 0',
    'i',
    '++',
    'i',
    'resultats.push(a, b, c, d, i, `t ${ a } u`)',
  ].join('\n');
  const entree = compacterScript('essai.ts', source);
  const sortie = resserrerScript('essai.ts', entree);
  assert(sortie.startsWith("import {y}from'./y.ts';"), sortie);
  assert(sortie.includes('a=y- -1;'));
  assert(sortie.includes('1 .toString()+typeof a'));
  assert(sortie.includes('a / 2 / /x/g.source.length'));
  assert(sortie.includes('a? .5:1'));
  assert(sortie.includes('i\n++\ni\n'), 'ASI : « i ; ++i », les sauts de ligne restent');
  assert(sortie.includes('`t ${a} u`'), 'texte du gabarit intact');
  assertEquals(cheminsSuivis(sortie), cheminsSuivis(source));
  assertEquals(cheminsSuivis(sortie), './y.ts');
  const executer = (t: string) => new Function(`const resultats = []; const y = 3;\n${t.replace(/^import[^\n]*\n/, '').replace('export ', '')}\nreturn resultats;`)();
  assertEquals(executer(sortie), executer(source));
  assert(sortie.length < source.length);
});

Deno.test('ALLÈGEMENT-CHAT-1 · empreinte : un vrai changement est vu, une parenthèse ou un type ne l’est pas', () => {
  const e = (t: string) => empreinteJs('x.ts', t);
  assertNotEquals(e('const a = b - c;'), e('const a = b + c;'));
  assertNotEquals(e('(a?.b).c;'), e('a?.b.c;'));
  assertNotEquals(e('let x = 1;'), e('const x = 1;'));
  assertNotEquals(e('x = "a";'), e('x = "b";'));
  assertNotEquals(e('import { b } from "./m.ts"; f(b);'), e('import { b } from "./n.ts"; f(b);'));
  assertEquals(e('const a = (b as any).c;'), e('const a = (b).c;'));
  assertEquals(e('function f(a: number): string { return String(a); }'), e('function f(a){return String(a)}'));
});

Deno.test('ALLÈGEMENT-CHAT-1 · effacement des types : annotations parties, code identique, refus pour un enum', () => {
  if (!EFFACEMENT_DISPONIBLE) return; // Deno : pas d'effaceur ; la génération se fait sous Node 22.18+
  const source = "import type { T } from './t.ts';\nexport interface I { a: number }\nexport function f(x: number, y?: T): number { return (x as number) + 1; }\n";
  const efface = effacerTypes(source);
  assert(!efface.includes('interface') && !efface.includes('number') && !efface.includes('import type'));
  assertEquals(empreinteJs('x.ts', efface), empreinteJs('x.ts', source));
  const bilan = nouveauBilan();
  const sortie = new TextDecoder().decode(compacterFichier('x.ts', new TextEncoder().encode(source), bilan));
  assertEquals(cheminsSuivis(sortie), '', 'le fichier de types ne part plus');
  assertEquals(bilan.types_effaces, 1);
  assertEquals(bilan.replis, []);
  const avecEnum = 'export enum E { A, B }\nexport const x: E = E.A;\n';
  const b2 = nouveauBilan();
  const s2 = new TextDecoder().decode(compacterFichier('e.ts', new TextEncoder().encode(avecEnum), b2));
  assertEquals(b2.types_gardes, ['e.ts']);
  assert(s2.includes('enum E{A,B}'), s2);
});

Deno.test('ALLÈGEMENT-CHAT-1 · copie réelle : aucun repli, aucun fichier manquant, plus légère que TAILLE-1 seul', () => {
  const g = genererCopie(RACINE, 'copilot-chat');
  console.log(`copilot-chat : copie ${g.copie.total} octets (${g.copie.nombre} fichiers) ; allègement ${JSON.stringify({ ...g.manifeste.allegement, types_gardes: g.manifeste.allegement.types_gardes.length })}`);
  assertEquals(g.manquants, []);
  assertEquals(g.manifeste.allegement.replis, [], 'un fichier a échoué au contrôle par compilation');
  // DÉCISION ALBÉ 11/12 (D-PI4-2) : témoin RELATIF au lieu du seuil fixe de 3 600 000 octets — la copie allégée doit être
  // plus petite que la même copie SANS allègement (TAILLE-1 seul : chaque fichier source atteint passé par
  // compacterScript / compacterJson, types gardés, rien retiré) ; le plafond de 4 000 000 octets reste tenu.
  if (EFFACEMENT_DISPONIBLE) {
    let sansAllegement = 0;
    for (const { chemin } of g.source.fichiers as { chemin: string }[]) {
      const brut = readFileSync(resolve(RACINE, chemin));
      sansAllegement += /\.(ts|tsx|mts|js|mjs|jsx)$/.test(chemin) ? Buffer.byteLength(compacterScript(chemin, brut.toString('utf8')), 'utf8')
        : chemin.endsWith('.json') ? Buffer.byteLength(compacterJson(chemin, brut.toString('utf8')), 'utf8') : brut.length;
    }
    console.log(`copilot-chat : copie allégée ${g.copie.total} octets ; sans allègement (TAILLE-1 seul) ${sansAllegement} octets`);
    assert(g.copie.total < sansAllegement, `copie de ${g.copie.total} octets, pas plus petite que sans allègement (${sansAllegement}) : l'allègement n'a pas eu lieu`);
  }
  assert(g.copie.total < 4_000_000, `copie de ${g.copie.total} octets : plafond de 4 000 000 octets dépassé`);
  // Chaque fichier écrit est atteint depuis index.ts de la copie (rien d'inutile n'est écrit).
  const atteints = new Set(g.copie.fichiers.map((f: { chemin: string }) => f.chemin));
  for (const k of g.fichiers.keys()) assert(atteints.has(k), `écrit mais jamais importé : ${k}`);
});
