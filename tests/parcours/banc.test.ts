// tests/parcours/banc.test.ts — PARCOURS-BANC-1 (lot PC-L), étendu par PARCOURS-BANC-2
// Banc « Parcours complet » : le score ne doit pas BAISSER (planchers, pas objectifs : tests/parcours/planchers.json),
// ni en « production actuelle » (options de production, interrupteurs éteints) ni en « interrupteurs allumés ».
// Aucun réseau (fetch global interdit pendant le banc), aucun modèle, aucune base.
// Lancement (racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs \
//        --import ./scripts/crochets-tests.mjs --test tests/parcours/banc.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lancerBanc, tailleFixtures, FIXTURES, RACINE, MODES, type ModeBanc, type ResultatBanc } from '../../scripts/parcours/banc.ts';
import { GRILLE } from '../../scripts/parcours/banc-grille.ts';

type Planchers = { total: number; blocs: Record<string, number> };
const fichier = JSON.parse(readFileSync(join(RACINE, 'tests', 'parcours', 'planchers.json'), 'utf8')) as Planchers & { allumes?: Planchers };
const planchers = (mode: ModeBanc): Planchers => (mode === 'allumes' ? fichier.allumes ?? fichier : fichier);

const appelsReseau: string[] = [];
const fetchOrigine = globalThis.fetch;
const resultats = new Map<ModeBanc, ResultatBanc>();
async function banc(mode: ModeBanc): Promise<ResultatBanc> {
  if (resultats.has(mode)) return resultats.get(mode)!;
  globalThis.fetch = (async (u: unknown) => { appelsReseau.push(String(u)); throw new Error('réseau interdit dans le banc'); }) as typeof fetch;
  try { resultats.set(mode, await lancerBanc({ mode })); } finally { globalThis.fetch = fetchOrigine; }
  return resultats.get(mode)!;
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
  // PARCOURS-BANC-2 : chaque réponse API Carto enregistrée porte sa source et sa date.
  const api = JSON.parse(readFileSync(join(FIXTURES, 'cadastre-api', 'reponses.json'), 'utf8')) as { reponses: Record<string, { source: string; date: string }> };
  for (const [url, r] of Object.entries(api.reponses)) assert.ok(url.startsWith('https://apicarto.ign.fr/') && r.source && r.date, url);
});

for (const mode of MODES) {
  test(`[${mode}] le banc ne touche pas au réseau`, async () => {
    await banc(mode);
    assert.deepEqual(appelsReseau, []);
  });

  test(`[${mode}] score total au-dessus du plancher`, async () => {
    const r = await banc(mode);
    assert.ok(r.score.total >= planchers(mode).total, `score ${r.score.total} < plancher ${planchers(mode).total}`);
  });

  test(`[${mode}] chaque bloc au-dessus de son plancher`, async () => {
    const r = await banc(mode);
    for (const b of r.score.blocs) {
      const p = planchers(mode).blocs[b.code] ?? 0;
      assert.ok(b.points >= p, `${b.code} ${b.libelle} : ${b.points} < plancher ${p} (${b.detail})`);
    }
  });

  test(`[${mode}] aucune donnée inventée : pas de bilan sans étude de marché, une question reste une question, jamais de prix simulé`, async () => {
    const r = await banc(mode);
    for (const m of r.missions) {
      const m13 = m.etapes.find((e) => e.code === 'M13');
      if (m13?.note === 'reussi') assert.ok((m.mesures.prixNeufM05 ?? 0) > 0 || m.appels.some((a) => a.outil === 'get_dvf_comparables'), `${m.cas} : bilan sans étude de marché`);
      if (m.statutMission === 'en_attente_saisie') assert.ok(m.question, `${m.cas} : mission en attente sans question`);
      if (m.reponseSimulee) assert.ok(!/prix/i.test(m.reponseSimulee.champ), `${m.cas} : prix simulé (${m.reponseSimulee.champ})`);
    }
  });
}

test('le banc dit ce que la branche sait faire, et les options suivent les interrupteurs', async () => {
  const p = await banc('production');
  const a = await banc('allumes');
  assert.equal(p.capacites.constats.length, 5);
  assert.equal(p.options.repliEcln, false, 'production : COPILOT_MISSION_REPLI_ECLN éteint par défaut');
  assert.equal(p.options.fond, false, 'production : COPILOT_MISSION_ASYNC éteint par défaut');
  assert.equal(a.options.repliEcln, a.capacites.repliEcln);
  assert.equal(a.options.fond, a.capacites.async);
  assert.equal(p.options.chercherCadastre, p.capacites.cadastre, 'accès cadastre : branché par défaut en production quand la branche le porte');
});
