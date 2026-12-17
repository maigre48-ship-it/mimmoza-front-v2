// supabase/functions/copilot-chat/taille-chat-1-noms-courts.test.ts — TAILLE-CHAT-1 (17/12/2026)
// Noms courts dans la COPIE de déploiement (scripts/noms-courts-deploiement.mjs, drapeau --noms-courts de
// scripts/preparer-deploiement.mjs). Cas d'école (portées, déstructuration, imports, noms de fonctions gardés,
// exports gardés, eval), contrôle « à renommage près » qui détecte une capture, puis — preuve d'équivalence — la copie
// réelle AVEC noms courts est CHARGÉE et comparée à la source et aux goldens (lus, jamais regénérés).
// Lancer (Node 22.18+, racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     --test supabase/functions/copilot-chat/taille-chat-1-noms-courts.test.ts
import { assert, assertEquals, assertNotEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cheminsSuivis, EFFACEMENT_DISPONIBLE, genererCopie } from '../../../scripts/preparer-deploiement.mjs';
import { empreinteRenommage, raccourcirNoms } from '../../../scripts/noms-courts-deploiement.mjs';

const RACINE = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');
const court = (t: string): string => raccourcirNoms('cas.ts', t, cheminsSuivis).texte;

Deno.test('TAILLE-CHAT-1 · variables et paramètres raccourcis, portées respectées', () => {
  assertEquals(court('export function f(longParam){var longParam;return longParam}'), 'export function f(a){var a;return a}');
  assertEquals(court('export function f(abc){const xyz=abc+1;{const abc=2;return abc+xyz}}'), 'export function f(a){const b=a+1;{const c=2;return c+b}}');
  assertEquals(court('export function f(){try{throw 1}catch(erreur){return erreur}}'), 'export function f(){try{throw 1}catch(a){return a}}');
  // un nom neuf n'est jamais un nom déjà présent (ici la globale « a ») : aucune capture
  assertEquals(court('export function f(longueur){return a+longueur}'), 'export function f(b){return a+b}');
  // étiquettes et propriétés intactes
  assertEquals(court('export function f(listeX){boucle:for(const elementX of listeX){if(elementX)continue boucle}}'), 'export function f(b){boucle:for(const a of b){if(a)continue boucle}}');
});

Deno.test('TAILLE-CHAT-1 · raccourcis « { x } » écrits en clair : la clé ne change pas', () => {
  assertEquals(court('export function f({alpha,beta=2,...reste},[gamma,delta]){return {alpha,beta,reste,gamma,delta}}'),
    'export function f({alpha:a,beta:e=2,...b},[c,d]){return {alpha:a,beta:e,reste:b,gamma:c,delta:d}}');
});

Deno.test('TAILLE-CHAT-1 · imports : nom local raccourci par « as », module et nom importé inchangés', () => {
  assertEquals(
    court("import {valeurInterrupteur,autre as Alias} from './x.ts';import Defaut from './d.json' with {type:'json'};import * as Espace from './n.ts';export const r=valeurInterrupteur(Alias,Defaut,Espace.y,{valeurInterrupteur});"),
    "import {valeurInterrupteur as a,autre as d} from './x.ts';import b from './d.json' with {type:'json'};import * as c from './n.ts';export const r=a(d,b,c.y,{valeurInterrupteur:a});",
  );
});

Deno.test('TAILLE-CHAT-1 · jamais renommés : exports, fonctions nommées par leur variable, classes, eval', () => {
  const exporte = 'const tresLong=1;export {tresLong};const autreLong=2;export default autreLong;';
  assertEquals(court(exporte), exporte);
  // « const f = () => … » et « x = function () {} » : JavaScript nomme la fonction d'après la variable (f.name)
  assertEquals(court('export function f(){const fonctionAnonyme=()=>1;let autre;autre=function(){};const valeur=3;return [fonctionAnonyme.name,autre.name,valeur]}'),
    'export function f(){const fonctionAnonyme=()=>1;let autre;autre=function(){};const a=3;return [fonctionAnonyme.name,autre.name,a]}');
  assertEquals(court('export function f(g=()=>1,longX){return g.name+longX}'), 'export function f(g=()=>1,a){return g.name+a}');
  assertEquals(court('export class C{champ=1;constructor(param){this.x=param}methode(argument){return argument+this.champ}}'),
    'export class C{champ=1;constructor(b){this.x=b}methode(a){return a+this.champ}}');
  const avecEval = 'export function f(codeX){return eval(codeX)}';
  assertEquals(court(avecEval), avecEval);
});

Deno.test('TAILLE-CHAT-1 · le contrôle « à renommage près » voit une capture et un export cassé', () => {
  // même texte aux noms près : même empreinte
  assertEquals(empreinteRenommage('a.ts', 'let x=1;export function g(y){return x+y}'), empreinteRenommage('a.ts', 'let b=1;export function g(c){return b+c}'));
  // capture : la référence à la variable du module devient le paramètre
  assertNotEquals(empreinteRenommage('a.ts', 'let x=1;export function g(y){return x}'), empreinteRenommage('a.ts', 'let x=1;export function g(x){return x}'));
  // une variable devenue globale (déclaration renommée, référence oubliée)
  assertNotEquals(empreinteRenommage('a.ts', 'export function g(){const v=1;return v}'), empreinteRenommage('a.ts', 'export function g(){const a=1;return v}'));
  // « export { x } » : la variable exportée compte
  assertNotEquals(empreinteRenommage('a.ts', 'const x=1;const y=2;export {x}'), empreinteRenommage('a.ts', 'const y=1;const x=2;export {x}'));
  // raccourci écrit en clair : même empreinte
  assertEquals(empreinteRenommage('a.ts', 'export function g(v){return {v}}'), empreinteRenommage('a.ts', 'export function g(a){return {v:a}}'));
});

Deno.test('TAILLE-CHAT-1 · copie réelle AVEC noms courts, CHARGÉE : mêmes outils, prompts, registre que la source et les goldens', () => {
  if (!EFFACEMENT_DISPONIBLE) return; // la copie se génère sous Node 22.18+
  const g = genererCopie(RACINE, 'copilot-chat', { nomsCourts: true });
  const n = g.manifeste.allegement.noms_courts;
  console.log(`copilot-chat avec noms courts : copie ${g.copie.total} octets (${g.copie.nombre} fichiers) ; ${JSON.stringify({ ...n, replis: n.replis.length })}`);
  assertEquals(g.manquants, []);
  assertEquals(n.replis, [], 'un fichier a échoué au contrôle des noms courts');
  assert(n.renommes > 0 && n.octets > 0);
  assertEquals(g.copie.nombre, g.fichiers.size);
  const dossier = mkdtempSync(join(tmpdir(), 'taille-chat-1-'));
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
      assertEquals(deLaCopie === deLaSource, true, `${nom} : la copie aux noms courts n’expose pas la même chose que la source`);
      const r = JSON.parse(deLaCopie);
      assert(r.tools.length > 50 && r.exports.includes('toolsForMode'));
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
