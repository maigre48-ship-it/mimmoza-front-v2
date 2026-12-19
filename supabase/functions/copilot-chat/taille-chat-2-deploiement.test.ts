// supabase/functions/copilot-chat/taille-chat-2-deploiement.test.ts — TAILLE-CHAT-2 (19/12/2026)
// Copie de déploiement de copilot-chat avec la commande recommandée
//   node scripts/preparer-deploiement.mjs copilot-chat --noms-courts --fusion-declarations --max 3900000
// · fusion des déclarations voisines (étape 8, scripts/preparer-deploiement.mjs) : cas d'école, cas refusés ;
// · copie réelle (noms courts + fusion) : aucun repli, sous la garde de 3 900 000 octets, tous les imports résolus
//   (esbuild, déjà dans node_modules, regroupe la copie sans aucun fichier ni export manquant) ;
// · BOUT EN BOUT sur la COPIE : chargée sous le shim Deno/Node, elle expose les mêmes outils, prompts et registre que
//   la source, et son gestionnaire HTTP (Deno.serve) répond EXACTEMENT comme celui de la source à six requêtes
//   (scripts/sonde-handler-deploiement.mjs) ;
// · la garde --max fait échouer le script (code 1) sans rien écrire.
// Lancer (Node 22.18+, racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs
//     --test supabase/functions/copilot-chat/taille-chat-2-deploiement.test.ts
import { assert, assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ControleEchoue, EFFACEMENT_DISPONIBLE, fusionnerDeclarations, genererCopie } from '../../../scripts/preparer-deploiement.mjs';

const RACINE = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const GARDE = 3_900_000;
const fusion = (t: string): string => fusionnerDeclarations('cas.ts', t).texte;

Deno.test('TAILLE-CHAT-2 · fusion : déclarations voisines de même nature réunies', () => {
  assertEquals(fusion('const a=1;const b=a+1;let c;let d=2;var e;var f;'), 'const a=1,b=a+1;let c,d=2;var e,f;');
  // blocs, case, catch, corps de fonction ; une chaîne de trois
  assertEquals(fusion('for(const x of y){const a=1;const b=2;const c=3}switch(k){case 1:let p=1;let q=2;break}try{}catch(e){var m;var n}'),
    'for(const x of y){const a=1,b=2,c=3}switch(k){case 1:let p=1,q=2;break}try{}catch(e){var m,n}');
  // fonction anonyme : le nom déduit vient du déclarateur, il ne change pas
  assertEquals(fusion('export function f(){const g=()=>1;const h=function(){};return [g.name,h.name]}'),
    'export function f(){const g=()=>1,h=function(){};return [g.name,h.name]}');
  // déclarations imbriquées dans un initialiseur
  assertEquals(fusion('const p=(r)=>{const v=r;const w=v;return w};const q=p(1);'), 'const p=(r)=>{const v=r,w=v;return w},q=p(1);');
  // le saut de ligne est gardé (mêmes numéros de ligne)
  assertEquals(fusion('const a=1;\nconst b=2'), 'const a=1,\nb=2');
  const r = fusionnerDeclarations('cas.ts', 'const a=1;const b=2;const c=3;');
  assertEquals([r.fusions, r.octets], [2, 12]);
});

Deno.test('TAILLE-CHAT-2 · fusion : jamais pour export, declare, using, natures différentes, sans « ; », commentaire', () => {
  for (const t of [
    'export const a=1;export const b=2;',
    'const a=1;export const b=2;',
    'declare const a:number;declare const b:number;',
    'async function f(){await using a=x;await using b=y;using c=z;using d=w}',
    'const a=1;let b=2;var c=3;const d=4',
    'const a=1\nconst b=2',
    'const a=1;/* garde */const b=2',
    'if(x)var a=1;var b=2',
  ]) assertEquals(fusion(t), t, t);
  // une erreur de syntaxe arrête (aucune copie silencieusement fausse)
  assertThrows(() => fusionnerDeclarations('cas.ts', 'const a=;const b=2;'));
  assert(ControleEchoue.prototype instanceof Error);
});

Deno.test('TAILLE-CHAT-2 · fusion : la CLI suit les mêmes chemins (import, export … from, import() littéral)', () => {
  const t = "import {x} from './x.ts';const a=x;const b=await import('./y.ts');export {z} from './z.ts';const c=1;const d=2;";
  assertEquals(fusion(t), "import {x} from './x.ts';const a=x,b=await import('./y.ts');export {z} from './z.ts';const c=1,d=2;");
});

Deno.test('TAILLE-CHAT-2 · copie réelle (noms courts + fusion) : sous la garde, imports résolus, et de BOUT EN BOUT identique à la source', async () => {
  if (!EFFACEMENT_DISPONIBLE) return; // la copie se génère sous Node 22.18+
  const g = genererCopie(RACINE, 'copilot-chat', { nomsCourts: true, fusionDeclarations: true });
  const a = g.manifeste.allegement;
  console.log(`copilot-chat (noms courts + fusion) : copie ${g.copie.nombre} fichiers, ${g.copie.total} octets ; noms courts ${a.noms_courts.octets} o, fusion ${a.fusion_declarations.octets} o (${a.fusion_declarations.fusions} fusions)`);
  assertEquals(g.manquants, []);
  assertEquals(a.noms_courts.replis, [], 'un fichier a échoué au contrôle des noms courts');
  assertEquals(a.fusion_declarations.replis, [], 'un fichier a échoué au contrôle de la fusion');
  assert(a.fusion_declarations.fusions > 0 && a.fusion_declarations.octets > 0);
  assert(g.copie.total <= GARDE, `copie ${g.copie.total} octets > garde ${GARDE}`);
  assertEquals(g.copie.nombre, g.fichiers.size);
  const dossier = mkdtempSync(join(tmpdir(), 'taille-chat-2-'));
  try {
    for (const [rel, contenu] of g.fichiers) {
      const p = join(dossier, rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, contenu);
    }
    const copie = join(dossier, 'supabase/.deploiement/copilot-chat/supabase/functions/copilot-chat/index.ts');
    const source = resolve(RACINE, 'supabase/functions/copilot-chat/index.ts');
    // 1. Tous les imports résolus : esbuild regroupe la copie (dépendances distantes npm: / jsr: / https: / node: à part).
    let esbuild: { build: (o: unknown) => Promise<{ metafile: { inputs: Record<string, unknown> }; warnings: unknown[] }> } | null = null;
    try { esbuild = await import('esbuild'); } catch { esbuild = null; }
    if (esbuild) {
      const r = await esbuild.build({
        entryPoints: [copie], bundle: true, write: false, format: 'esm', platform: 'neutral', logLevel: 'silent', metafile: true,
        plugins: [{ name: 'distants', setup(b: { onResolve: (o: unknown, f: (x: { path: string }) => unknown) => void }) { b.onResolve({ filter: /^(npm:|jsr:|https?:|node:)/ }, (x) => ({ path: x.path, external: true })); } }],
      });
      assertEquals(Object.keys(r.metafile.inputs).length, g.copie.nombre, 'esbuild n’atteint pas les mêmes fichiers que la CLI');
      assertEquals(r.warnings.length, 0);
    } else {
      console.log('esbuild introuvable : contrôle de résolution par regroupement sauté (les contrôles du script restent faits)');
    }
    // 2. Chargement réel sous le shim Deno/Node : outils, prompts, registre identiques à la source.
    const outils = resolve(RACINE, 'supabase/functions/copilot-chat/__outils__');
    const lancer = (script: string, entree: string, sortie: string, env: Record<string, string> = {}) => {
      const r = spawnSync(process.execPath, [
        '--experimental-transform-types', '--no-warnings', '--import', pathToFileURL(join(outils, 'deno-node.mjs')).href, script, entree, sortie,
      ], { env: { ...process.env, ...env }, encoding: 'utf8', cwd: RACINE });
      assertEquals(r.status, 0, `${script} ${entree} en échec :\n${(r.stderr ?? '').slice(0, 2000)}`);
      return readFileSync(sortie, 'utf8');
    };
    const charger = join(outils, 'charger-index.mjs');
    ([['interrupteurs éteints', {}], ['COPILOT_MISSION_CARTE allumé', { COPILOT_MISSION_CARTE: 'actif' }]] as [string, Record<string, string>][]).forEach(([nom, env], i) => {
      const s = lancer(charger, source, join(dossier, `source-${i}.json`), env);
      const c = lancer(charger, copie, join(dossier, `copie-${i}.json`), env);
      assertEquals(c === s, true, `${nom} : la copie n’expose pas la même chose que la source`);
      assert(JSON.parse(c).tools.length > 50);
    });
    // 3. Gestionnaire HTTP : six requêtes, mêmes réponses, même journal, mêmes appels réseau tentés.
    const sonde = resolve(RACINE, 'scripts/sonde-handler-deploiement.mjs');
    const hs = lancer(sonde, source, join(dossier, 'handler-source.json'));
    const hc = lancer(sonde, copie, join(dossier, 'handler-copie.json'));
    assertEquals(JSON.parse(hc), JSON.parse(hs), 'le gestionnaire HTTP de la copie ne répond pas comme celui de la source');
    const rep = JSON.parse(hc).reponses;
    assertEquals([rep['OPTIONS'].statut, rep['GET'].statut, rep['POST sans jeton'].statut, rep['POST clé de service, tranche sans secret'].statut], [204, 404, 401, 200]);
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
});

Deno.test('TAILLE-CHAT-2 · garde --max : au-dessus, code 1, message clair, rien d’écrit', () => {
  if (!EFFACEMENT_DISPONIBLE) return;
  const manifeste = join(RACINE, 'supabase/.deploiement/copilot-chat/MANIFESTE-DEPLOIEMENT.json');
  const avant = existsSync(manifeste) ? statSync(manifeste).mtimeMs : null;
  const r = spawnSync(process.execPath, ['scripts/preparer-deploiement.mjs', 'copilot-chat', '--noms-courts', '--fusion-declarations', '--max', '1000'], { cwd: RACINE, encoding: 'utf8' });
  assertEquals(r.status, 1, r.stderr);
  assert(/ÉCHEC : la copie dépasse le plafond \(\d+ > 1000 octets\)/.test(r.stderr), r.stderr);
  assertEquals(existsSync(manifeste) ? statSync(manifeste).mtimeMs : null, avant, 'la copie sur disque ne doit pas bouger');
});
