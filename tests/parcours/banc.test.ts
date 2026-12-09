// tests/parcours/banc.test.ts — PARCOURS-BANC-1 (lot PC-L)
// Banc « Parcours complet » : le score ne doit pas BAISSER (planchers, pas objectifs : tests/parcours/planchers.json).
// Aucun réseau (fetch global interdit pendant le banc), aucun modèle, aucune base.
// Lancement (racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lancerBanc, tailleFixtures, FIXTURES, RACINE, type ResultatBanc } from '../../scripts/parcours/banc.ts';
import { GRILLE } from '../../scripts/parcours/banc-grille.ts';

const planchers = JSON.parse(readFileSync(join(RACINE, 'tests', 'parcours', 'planchers.json'), 'utf8')) as { total: number; blocs: Record<string, number> };

const appelsReseau: string[] = [];
const fetchOrigine = globalThis.fetch;
let resultat: ResultatBanc | null = null;
async function banc(): Promise<ResultatBanc> {
  if (resultat) return resultat;
  globalThis.fetch = (async (u: unknown) => { appelsReseau.push(String(u)); throw new Error('réseau interdit dans le banc'); }) as typeof fetch;
  try { resultat = await lancerBanc(); } finally { globalThis.fetch = fetchOrigine; }
  return resultat;
}

test('la grille pèse 100 points en 13 blocs', () => {
  assert.equal(GRILLE.length, 13);
  assert.equal(GRILLE.reduce((s, b) => s + b.poids, 0), 100);
});

test('fixtures légères (< 5 Mo) et sourcées', () => {
  assert.ok(tailleFixtures() < 5 * 1024 * 1024, `fixtures : ${tailleFixtures()} octets`);
  const p = JSON.parse(readFileSync(join(FIXTURES, 'parcelles.json'), 'utf8')) as { cas: { sources: Record<string, string> }[] };
  assert.ok(p.cas.length >= 3 && p.cas.length <= 5);
  for (const c of p.cas) assert.ok(c.sources.contenance && c.sources.dvf, 'chaque parcelle porte ses sources');
});

test('le banc ne touche pas au réseau', async () => {
  await banc();
  assert.deepEqual(appelsReseau, []);
});

test('score total au-dessus du plancher', async () => {
  const r = await banc();
  assert.ok(r.score.total >= planchers.total, `score ${r.score.total} < plancher ${planchers.total}`);
});

test('chaque bloc au-dessus de son plancher', async () => {
  const r = await banc();
  for (const b of r.score.blocs) {
    const p = planchers.blocs[b.code] ?? 0;
    assert.ok(b.points >= p, `${b.code} ${b.libelle} : ${b.points} < plancher ${p} (${b.detail})`);
  }
});

test('aucune donnée inventée : pas de bilan sans étude de marché, une question reste une question', async () => {
  const r = await banc();
  for (const m of r.missions) {
    const m13 = m.etapes.find((e) => e.code === 'M13');
    if (m13?.note === 'reussi') assert.ok((m.mesures.prixNeufM05 ?? 0) > 0 || m.appels.some((a) => a.outil === 'get_dvf_comparables'), `${m.cas} : bilan sans étude de marché`);
    if (m.statutMission === 'en_attente_saisie') assert.ok(m.question, `${m.cas} : mission en attente sans question`);
  }
});
