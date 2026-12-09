// supabase/functions/_shared/insee/evolutionPopulation.test.ts
// CORRECTIFS-AUDIT2-1 — évolution de la population : plus aucune colonne inexistante demandée à insee_socioeco_communes,
// et la valeur lue est bien reprise dans la sortie des études de marché (investisseur et promoteur).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COLONNES_INSEE_SOCIOECO_COMMUNES, COLONNES_DEMANDEES_EVOLUTION_POPULATION, COLONNE_EVOLUTION_POPULATION_5Y,
  TABLE_INSEE_SOCIOECO_COMMUNES, lireEvolutionPopulationSocioeco,
} from './evolutionPopulation.ts';

const RACINE_FONCTIONS = fileURLToPath(new URL('../../', import.meta.url));
const lire = (chemin: string) => readFileSync(join(RACINE_FONCTIONS, chemin), 'utf8');
const CONNUES = new Set<string>(COLONNES_INSEE_SOCIOECO_COMMUNES);

/** Faux client Supabase : enregistre la chaîne d'appels et rend la réponse fournie. */
function fauxClient(reponse: { data: unknown; error: unknown }) {
  const appels: Array<[string, unknown[]]> = [];
  const constructeur: Record<string, (...a: unknown[]) => unknown> = {};
  for (const m of ['select', 'eq', 'not', 'order', 'limit']) {
    constructeur[m] = (...a: unknown[]) => { appels.push([m, a]); return constructeur; };
  }
  constructeur.maybeSingle = (...a: unknown[]) => { appels.push(['maybeSingle', a]); return Promise.resolve(reponse); };
  const client = { from: (t: string) => { appels.push(['from', [t]]); return constructeur; } };
  return { client, appels };
}

test('colonnes demandées : toutes présentes dans le schéma de production connu', () => {
  assert.equal(COLONNE_EVOLUTION_POPULATION_5Y, 'evolution_population_5y');
  for (const c of COLONNES_DEMANDEES_EVOLUTION_POPULATION) assert.ok(CONNUES.has(c), `colonne inconnue : ${c}`);
  assert.ok(!CONNUES.has('evol_pop_5y') && !CONNUES.has('variation_pop_5y'), 'les colonnes fautives ne sont pas au schéma');
});

test('requête : select, filtres et tri ne portent que sur des colonnes connues', async () => {
  const { client, appels } = fauxClient({ data: { evolution_population_5y: 3.456 }, error: null });
  await lireEvolutionPopulationSocioeco(client, '64065');
  assert.deepEqual(appels[0], ['from', [TABLE_INSEE_SOCIOECO_COMMUNES]]);
  const colonnesTouchees: string[] = [];
  for (const [m, a] of appels) {
    if (m === 'select') colonnesTouchees.push(...String(a[0]).split(',').map((s) => s.trim()));
    if (m === 'eq' || m === 'not' || m === 'order') colonnesTouchees.push(String(a[0]));
  }
  assert.ok(colonnesTouchees.length >= 4);
  for (const c of colonnesTouchees) assert.ok(CONNUES.has(c), `colonne inconnue dans la requête : ${c}`);
  assert.deepEqual(appels.find(([m]) => m === 'select'), ['select', ['evolution_population_5y']]);
  assert.deepEqual(appels.find(([m]) => m === 'eq'), ['eq', ['code_commune', '64065']]);
  assert.deepEqual(appels.find(([m]) => m === 'order'), ['order', ['annee', { ascending: false }]]);
});

test('valeur : reprise (arrondie à 2 décimales), texte à virgule accepté ; vide, absent ou erreur → null', async () => {
  assert.equal(await lireEvolutionPopulationSocioeco(fauxClient({ data: { evolution_population_5y: 3.456 }, error: null }).client, '75056'), 3.46);
  assert.equal(await lireEvolutionPopulationSocioeco(fauxClient({ data: { evolution_population_5y: '-1,2' }, error: null }).client, '75056'), -1.2);
  assert.equal(await lireEvolutionPopulationSocioeco(fauxClient({ data: { evolution_population_5y: 0 }, error: null }).client, '75056'), 0);
  assert.equal(await lireEvolutionPopulationSocioeco(fauxClient({ data: { evolution_population_5y: null }, error: null }).client, '75056'), null);
  assert.equal(await lireEvolutionPopulationSocioeco(fauxClient({ data: null, error: null }).client, '75056'), null);
  const avertir = console.warn; let journalise = '';
  console.warn = (...a: unknown[]) => { journalise = a.join(' '); };
  try {
    const r = await lireEvolutionPopulationSocioeco(
      fauxClient({ data: null, error: { message: 'column insee_socioeco_communes.evol_pop_5y does not exist' } }).client, '75056');
    assert.equal(r, null);
  } finally { console.warn = avertir; }
  assert.match(journalise, /\[PopEvol\].*does not exist/, 'l’erreur PostgREST doit être journalisée, plus avalée');
  const vide = fauxClient({ data: { evolution_population_5y: 1 }, error: null });
  assert.equal(await lireEvolutionPopulationSocioeco(vide.client, ''), null);
  assert.equal(vide.appels.length, 0, 'aucune requête sans code INSEE');
});

/** Toutes les listes explicites `.from("insee_socioeco_communes").select("…")` des fonctions Edge. */
function listesSelectExplicites(): Array<{ fichier: string; colonnes: string[] }> {
  const res: Array<{ fichier: string; colonnes: string[] }> = [];
  const parcourir = (dossier: string) => {
    for (const nom of readdirSync(dossier)) {
      if (nom === 'node_modules' || nom.startsWith('.')) continue;
      const p = join(dossier, nom);
      if (statSync(p).isDirectory()) { parcourir(p); continue; }
      if (!nom.endsWith('.ts') || nom.endsWith('.test.ts')) continue;
      const s = readFileSync(p, 'utf8');
      const re = /\.from\(\s*["'`]insee_socioeco_communes["'`]\s*\)\s*\.select\(\s*["'`]([^"'`]*)["'`]/g;
      for (const m of s.matchAll(re)) {
        if (m[1].trim() === '*') continue;
        res.push({ fichier: p.slice(RACINE_FONCTIONS.length), colonnes: m[1].split(',').map((c) => c.trim()).filter(Boolean) });
      }
    }
  };
  parcourir(RACINE_FONCTIONS);
  return res;
}

test('garde globale : aucune fonction Edge ne demande une colonne inconnue de insee_socioeco_communes', () => {
  for (const { fichier, colonnes } of listesSelectExplicites()) {
    for (const c of colonnes) assert.ok(CONNUES.has(c), `${fichier} : colonne inconnue « ${c} »`);
  }
  for (const f of ['market-study-investisseur-v1/index.ts', 'market-study-promoteur-v1/index.ts']) {
    const s = lire(f);
    assert.ok(!/select\([^)]*\bevol_pop_5y\b/.test(s), `${f} : evol_pop_5y encore demandé`);
    assert.ok(!/select\([^)]*\bvariation_pop_5y\b/.test(s), `${f} : variation_pop_5y encore demandé`);
  }
});

test('sortie : l’évolution lue est reprise dans l’étude (investisseur et promoteur)', () => {
  for (const f of ['market-study-investisseur-v1/index.ts', 'market-study-promoteur-v1/index.ts']) {
    const s = lire(f);
    assert.match(s, /import \{ lireEvolutionPopulationSocioeco \} from "\.\.\/_shared\/insee\/evolutionPopulation\.ts";/, f);
    const corps = s.slice(s.indexOf('async function fetchPopulationEvolution'), s.indexOf('async function fetchPopulationEvolution') + 1500);
    assert.match(corps, /const v = await lireEvolutionPopulationSocioeco\(supabase, codeInsee\);\s*if \(v !== null\) return \{ evolution_population_5y: v \};/, f);
    assert.match(s, /fetchPopulationEvolution\(codeInsee\)/, `${f} : fetchPopulationEvolution n’est plus appelée`);
  }
  assert.match(lire('market-study-investisseur-v1/index.ts'), /evolution_population_5y: popEvol\.evolution_population_5y,/);
  assert.match(lire('market-study-promoteur-v1/index.ts'), /evolution_population_5y: popEvolApi \?\? popEvol\.evolution_population_5y,/);
});
