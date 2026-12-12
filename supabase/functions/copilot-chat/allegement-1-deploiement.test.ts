// supabase/functions/copilot-chat/allegement-1-deploiement.test.ts — ALLÈGEMENT-1 (12/12/2026)
// La copie de déploiement de copilot-chat maigrit encore (scripts/preparer-deploiement.mjs) : types effacés dans les
// fichiers à paramètre-propriété, sauts de ligne sans portée, ponctuation finale, ÉLAGAGE des déclarations jamais
// utilisées. Ce fichier vérifie chaque transformation sur des cas d'école, puis — preuve d'équivalence — CHARGE la
// copie compacte réelle et la source, et compare ce que la fonction expose : outils (nom, description, schéma,
// ordre), outils par mode, prompts système, registre ; la copie est aussi comparée aux goldens, non regénérés.
// Lancer (Node 22.18+, racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     --test supabase/functions/copilot-chat/allegement-1-deploiement.test.ts
import { assert, assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  cheminsSuivis, compacterFichier, effacerTypes, effacerTypesHorsConstructeurs, EFFACEMENT_DISPONIBLE, elaguerCopie, empreinteJs,
  genererCopie, joindreLignes, nouveauBilan, retirerPonctuationFinale,
} from '../../../scripts/preparer-deploiement.mjs';

const RACINE = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');
const texte = (b: Uint8Array): string => new TextDecoder().decode(b);
const octets = (s: string): Buffer => Buffer.from(s, 'utf8');

Deno.test('ALLÈGEMENT-1 · types effacés hors constructeur à paramètre-propriété ; un enum reste refusé', () => {
  if (!EFFACEMENT_DISPONIBLE) return; // Deno : pas d'effaceur ; la génération se fait sous Node 22.18+
  const source = [
    'interface Flux { a: number }',
    'export class Emetteur {',
    '  private n: number = 0;',
    '  constructor(',
    '    private controleur: ReadableStreamDefaultController<Uint8Array>,',
    '    readonly nom: string,',
    '  ) { this.n = 1; }',
    '  envoyer(x: Flux): number { return (x.a as number) + this.n; }',
    '}',
  ].join('\n');
  assertThrows(() => effacerTypes(source)); // l'effaceur de Node refuse le fichier entier…
  const efface = effacerTypesHorsConstructeurs('x.ts', source); // … on efface donc tout sauf le constructeur
  assertEquals(efface.length, source.length, 'positions gardées');
  assert(efface.includes('private controleur: ReadableStreamDefaultController<Uint8Array>,'), 'constructeur remis tel quel');
  assert(!efface.includes('interface') && !efface.includes('Flux') && !efface.includes('as number'));
  assertEquals(empreinteJs('x.ts', efface), empreinteJs('x.ts', source), 'même JavaScript produit');
  const bilan = nouveauBilan();
  const sortie = texte(compacterFichier('x.ts', octets(source), bilan));
  assertEquals(bilan.types_effaces_hors_constructeurs, ['x.ts']);
  assertEquals(bilan.types_gardes, []);
  assertEquals(bilan.replis, []);
  assertEquals(empreinteJs('x.ts', sortie), empreinteJs('x.ts', source));
  assertThrows(() => effacerTypesHorsConstructeurs('e.ts', 'export enum E { A }\nclass C { constructor(private a: E) {} }\n'));
  assertThrows(() => effacerTypesHorsConstructeurs('s.ts', 'export const a: number = 1;\n'), Error, 'aucun paramètre-propriété');
});

Deno.test('ALLÈGEMENT-1 · sauts de ligne : retirés là où ils ne comptent pas, gardés partout ailleurs', () => {
  const source = [
    "import {a} from './a.ts';",
    "import {b} from './b.ts';",
    'export function f(x){',
    'const t=[1,',
    '2];',
    "const s='un'+",
    "'deux';",
    'let i=0',
    'i',
    '++',
    'x',
    'if(x){',
    'i=a',
    '}',
    'else{',
    'i=b',
    '}',
    'const g=()=>{',
    'return t',
    '}',
    'const h=g()',
    '.length',
    'return',
    's',
    '}',
  ].join('\n');
  const sortie = joindreLignes('x.ts', source);
  assert(sortie.startsWith("import {a} from './a.ts';\nimport {b} from './b.ts';\nexport function f(x){const t=[1,2];const s='un'+'deux';"), sortie);
  assertEquals(cheminsSuivis(sortie), cheminsSuivis(source), 'la CLI suit les mêmes imports');
  assert(sortie.includes('let i=0\ni\n++\nx\n'), 'insertion automatique de « ; » : sauts de ligne gardés');
  assert(sortie.includes('if(x){i=a}else{i=b}'), 'après le « } » d’un bloc-instruction, avant « } »');
  assert(sortie.includes('const g=()=>{return t}\nconst h=g().length\n'), 'après le « } » d’une fonction fléchée : gardé ; avant « . » : retiré');
  assert(sortie.endsWith('return\ns}'), '« return » suivi d’un saut de ligne : gardé (rend undefined)');
  assertEquals(empreinteJs('x.ts', sortie), empreinteJs('x.ts', source), 'même JavaScript produit');
  // Jamais deux jetons collés : « a + \n +b » garde son saut de ligne.
  assertEquals(joindreLignes('y.ts', 'const a=1+\n+2;'), 'const a=1+\n+2;');
  // Même résultat à l'exécution.
  const corps = "const a=2,b=3;function f(x){const t=[1,\n2];let i=0\ni\n++\nx\nif(x>3){\ni=a\n}\nelse{\ni=b\n}\nconst g=()=>{\nreturn t\n}\nconst h=g()\n.length\nreturn [i,x,h]\n}\nreturn f(4);";
  const joint = joindreLignes('z.js', corps);
  assert(joint.length < corps.length);
  assertEquals(new Function(joint)(), new Function(corps)());
  assertEquals(new Function(corps)(), [2, 5, 2]);
});

Deno.test('ALLÈGEMENT-1 · ponctuation finale : « ; » devant « } » et virgule finale retirés, rien d’autre', () => {
  const source = "function f(a,b,){const o={x:1,y:[1,2,],};const trou=[1,,];const s=';}';for(;a<0;);if(b){g(a,b,);return o;}return trou.length+s.length+o.y.length;}";
  const sortie = retirerPonctuationFinale('x.js', source);
  assertEquals(sortie, "function f(a,b){const o={x:1,y:[1,2]};const trou=[1,,];const s=';}';for(;a<0;);if(b){g(a,b);return o}return trou.length+s.length+o.y.length}");
  assertEquals(empreinteJs('x.js', sortie), empreinteJs('x.js', source), 'même JavaScript produit');
  assertEquals(new Function(`${sortie};return f(1,0);`)(), new Function(`${source};return f(1,0);`)());
  assertEquals(new Function(`${sortie};return f(1,0);`)(), 6); // [1,,] compte 2 cases, ';}' 2 caractères, [1,2] 2 éléments
  assertEquals(retirerPonctuationFinale('y.js', 'const a=1;'), 'const a=1;', 'rien à retirer : texte rendu tel quel');
  assertEquals(retirerPonctuationFinale('c.js', 'class C{x=1;m(){while(this.x);}}'), 'class C{x=1;m(){while(this.x);}}', 'champ de classe et instruction vide gardés');
});

/** Mini-copie pour l'élagage : { chemin: texte } → Map<chemin, Buffer>. */
const copieDe = (fichiers: Record<string, string>) => new Map(Object.entries(fichiers).map(([k, v]) => [k, octets(v)]));

Deno.test('ALLÈGEMENT-1 · élagage : seules partent les fonctions et constantes sans effet que rien n’utilise', () => {
  const fichiers = copieDe({
    'f/index.ts': "import {utile,inutile} from './a.ts';import {jamais} from './b.ts';import * as tout from './c.ts';import {reexporte} from './d.ts';export function garde(){return utile()+tout.x+reexporte}export const AUSSI_GARDE=1;",
    'f/a.ts': [
      "import {aide,aideMorte} from './b.ts';",
      'export function utile(){return aide()+LOCAL.length+homonyme().length}',
      'export function inutile(){return aideMorte()+MORTE}',
      "const LOCAL=['a','b'];",
      "const MORTE=new Set(['x']);",
      'function homonyme(){return {inutile2:1}.inutile2?"oui":"non"}',
      'export function inutile2(){return 2}',
      'export const AVEC_EFFET=compter();',
      'function compter(){return 1}',
      'export class Classe{}',
      'export let variable=3;',
      'journal.push(1);',
    ].join('\n'),
    'f/b.ts': "export function aide(){return 1}\nexport function aideMorte(){return 2}\nexport function jamais(){return 3}\nconsole.log('chargé');",
    'f/c.ts': 'export const x=1;export function pasImporteParNom(){return 2}',
    'f/d.ts': "function interne(){return 5}\nconst reexporte=interne();\nfunction perdu(){return 6}\nexport {reexporte,perdu};\nexport {aide as alias} from './b.ts';",
  });
  const bilan = elaguerCopie(fichiers, 'f/index.ts');
  const t = (k: string) => texte(fichiers.get(k)!);
  // index.ts : ses exports restent ; les noms importés sans usage quittent l'import, le module reste chargé.
  assert(t('f/index.ts').includes("import {utile}from'./a.ts';import './b.ts';import * as tout from './c.ts';"), t('f/index.ts'));
  assert(t('f/index.ts').includes('export function garde()') && t('f/index.ts').includes('export const AUSSI_GARDE=1;'));
  // a.ts : la fonction inutile part, puis ce qu'elle seule utilisait (MORTE, l'import de aideMorte).
  assert(!t('f/a.ts').includes('function inutile()') && !t('f/a.ts').includes('MORTE') && !t('f/a.ts').includes('aideMorte'));
  assert(t('f/a.ts').includes("import {aide}from'./b.ts';"));
  assert(t('f/a.ts').includes('export function utile()') && t('f/a.ts').includes("const LOCAL=['a','b'];"));
  // Un homonyme ailleurs dans le fichier suffit à garder (comparaison de texte, prudente).
  assert(t('f/a.ts').includes('export function inutile2()'), 'gardée : « inutile2 » est nommé ailleurs dans le fichier');
  // Jamais retirés : valeur calculée, classe, let, instruction.
  assert(t('f/a.ts').includes('export const AVEC_EFFET=compter();') && t('f/a.ts').includes('function compter()'));
  assert(t('f/a.ts').includes('export class Classe{}') && t('f/a.ts').includes('export let variable=3;') && t('f/a.ts').includes('journal.push(1);'));
  // b.ts : « jamais » et « aideMorte » ne sont plus importés ; l'effet à l'import reste.
  assertEquals(t('f/b.ts'), "export function aide(){return 1}\nconsole.log('chargé');");
  // c.ts : pris en entier (import *) : rien ne part.
  assertEquals(t('f/c.ts'), 'export const x=1;export function pasImporteParNom(){return 2}');
  // d.ts : la liste d'exports perd « perdu » ; « export … from » vidé devient un import nu (module toujours chargé).
  assertEquals(t('f/d.ts'), "function interne(){return 5}\nconst reexporte=interne();\nexport {reexporte};\nimport './b.ts';");
  assertEquals(bilan.noms, { 'f/a.ts': ['MORTE', 'inutile'], 'f/b.ts': ['aideMorte', 'jamais'], 'f/d.ts': ['perdu'] });
  assertEquals([bilan.declarations, bilan.fichiers], [5, 4]);
  // Un import() à chemin calculé interdit l'élagage (on ne sait pas ce qui est chargé) : arrêt.
  assertThrows(() => elaguerCopie(copieDe({ 'f/index.ts': 'const m=await import(nom);export const a=m;' }), 'f/index.ts'), Error, 'élagage impossible');
  assertThrows(() => elaguerCopie(copieDe({ 'f/a.ts': 'export const a=1;' }), 'f/index.ts'), Error, 'entrée absente');
});

Deno.test('ALLÈGEMENT-1 · copie réelle CHARGÉE : mêmes outils, mêmes prompts, même registre que la source et que les goldens', () => {
  if (!EFFACEMENT_DISPONIBLE) return; // la copie se génère sous Node 22.18+
  const g = genererCopie(RACINE, 'copilot-chat');
  const a = g.manifeste.allegement;
  console.log(`copilot-chat : copie ${g.copie.total} octets (${g.copie.nombre} fichiers) ; élagage ${JSON.stringify(a.elagage)} ; `
    + `types hors constructeur ${a.types_effaces_hors_constructeurs.length}, ponctuation ${a.ponctuation_finale}, lignes jointes ${a.lignes_jointes}`);
  assertEquals(g.manquants, []);
  assertEquals(a.replis, [], 'un fichier a échoué au contrôle par compilation');
  assert(a.elagage.declarations > 0 && a.lignes_jointes > 0 && a.ponctuation_finale > 0, 'ALLÈGEMENT-1 n’a pas eu lieu');
  // L'élagage ne sort AUCUN fichier de la copie (contrôle bloquant du script) : chaque source atteinte hors types purs part.
  assertEquals(g.copie.nombre, g.fichiers.size);
  assertEquals(g.copie.nombre, g.source.nombre - a.sources_non_envoyees);
  // Chaque nom élagué a disparu de son fichier.
  for (const [chemin, noms] of Object.entries(g.manifeste.elagues as Record<string, string[]>)) {
    const t = texte(g.fichiers.get(`supabase/.deploiement/copilot-chat/${chemin}`)!);
    for (const n of noms) assert(!new RegExp(`(?<![\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(t.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/gs, '')), `« ${n} » encore nommé dans ${chemin}`);
  }
  // La copie est écrite dans un dossier temporaire (jamais dans le dépôt), chargée par Node comme la source.
  const dossier = mkdtempSync(join(tmpdir(), 'allegement-1-'));
  try {
    for (const [rel, contenu] of g.fichiers) {
      const p = join(dossier, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, contenu);
    }
    const outils = resolve(RACINE, 'supabase/functions/copilot-chat/__outils__');
    const charger = (entree: string, sortie: string, env: Record<string, string>) => {
      const r = spawnSync(process.execPath, [
        '--experimental-transform-types', '--no-warnings', '--import', pathToFileURL(join(outils, 'deno-node.mjs')).href,
        join(outils, 'charger-index.mjs'), entree, sortie,
      ], { env: { ...process.env, ...env }, encoding: 'utf8' });
      assertEquals(r.status, 0, `chargement de ${entree} en échec :\n${(r.stderr ?? '').slice(0, 2000)}`);
      return readFileSync(sortie, 'utf8');
    };
    const source = resolve(RACINE, 'supabase/functions/copilot-chat/index.ts');
    const copie = join(dossier, 'supabase/.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts');
    const golden = (rel: string) => sansCR(readFileSync(resolve(RACINE, 'supabase/functions/copilot-chat/__golden__', rel), 'utf8'));
    const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
    const cas: [string, Record<string, string>, string][] = [
      ['interrupteurs éteints', {}, ''],
      ['COPILOT_MISSION_CARTE allumé', { COPILOT_MISSION_CARTE: 'actif' }, 'mission-carte/'],
      ['COPILOT_SYNTHESE_URBANISME allumé', { COPILOT_SYNTHESE_URBANISME: 'actif' }, 'urbanisme/'],
    ];
    cas.forEach(([nom, env, sousDossier], i) => {
      const deLaSource = charger(source, join(dossier, `source-${i}.json`), env);
      const deLaCopie = charger(copie, join(dossier, `copie-${i}.json`), env);
      // 1. Copie = source, caractère pour caractère (outils, outils par mode, prompts, registre, formules, noms exportés).
      assertEquals(deLaCopie === deLaSource, true, `${nom} : la copie compacte n’expose pas la même chose que la source`);
      const r = JSON.parse(deLaCopie);
      assert(r.tools.length > 50 && r.exports.includes('toolsForMode'));
      // 2. Copie = goldens du dépôt (lus, jamais regénérés) : ce que voit le modèle.
      for (const mode of ['quick', 'advanced', 'report']) {
        assertEquals(json(r.outilsParMode[mode]), golden(`${sousDossier}outils-${mode}.json`), `${nom} : outils du mode ${mode} ≠ golden`);
        for (const vertical of ['promoteur', 'generique']) {
          assertEquals(r.prompts[`${vertical}-${mode}`] + '\n', golden(`prompt-systeme-${vertical}-${mode}.txt`), `${nom} : prompt ${vertical} ${mode} ≠ golden`);
        }
      }
    });
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});
