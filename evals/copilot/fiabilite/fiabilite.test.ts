// evals/copilot/fiabilite/fiabilite.test.ts — BANC-FIABILITE-1 (07/12/2026)
// Tests du banc de fiabilité (aucun réseau, aucun jeton) :
//   1. forme : ≥ 40 cas, identifiants uniques, source et données déclarées, renvois vers des questions existantes ;
//   2. mode réel : questions-fiabilite.json valide pour ../lancer.mjs (validerQuestions) et jamais lancé ici ;
//   3. les critères du mode réel DÉTECTENT les fragments de production (exemples/production-0207-12.json) ;
//   4. NON-RÉGRESSION : aucun cas vert dans etat-reference.json ne devient rouge (les rouges connus sont tolérés et listés).
// Lancer (PowerShell, racine du dépôt) :
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./evals/copilot/fiabilite/__outils__/capture-serve.mjs --import ./scripts/crochets-tests.mjs --test evals/copilot/fiabilite/fiabilite.test.ts
import { test } from 'node:test';
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAS } from './cas.ts';
import { comparer, executerBanc, lireReference } from './banc-fiabilite.ts';
import { noterReponse, validerQuestions, type QuestionBanc, type ReponseEnregistree } from '../criteres.ts';
import { chiffre, interdit, motifNombre, sansConsignes, sansNomInterne, sansPreambule } from './criteres-fiabilite.ts';

const lireJson = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const QUESTIONS = lireJson('./questions-fiabilite.json') as QuestionBanc[];

test('forme : au moins 40 cas, identifiants uniques, source et données déclarées', () => {
  na.ok(CAS.length >= 40, `${CAS.length} cas`);
  const ids = CAS.map((c) => c.id);
  na.equal(new Set(ids).size, ids.length, 'identifiants en double');
  for (const c of CAS) {
    na.ok(c.source.renvoi.length > 10, `${c.id} : renvoi`);
    na.ok(['reel', 'synthetique', 'mixte', 'aucune'].includes(c.donnees), `${c.id} : données`);
  }
  const reels = new Set(QUESTIONS.map((q) => q.id));
  for (const c of CAS.filter((x) => x.reel)) na.ok(reels.has(c.reel!), `${c.id} → ${c.reel} absent de questions-fiabilite.json`);
});

test('mode réel : questions-fiabilite.json valide pour lancer.mjs, identifiants distincts du banc historique', () => {
  na.deepEqual(validerQuestions(QUESTIONS), []);
  const historiques = new Set((lireJson('../questions.json') as QuestionBanc[]).map((q) => q.id));
  for (const q of QUESTIONS) na.ok(!historiques.has(q.id), q.id);
});

test('mode réel : les critères détectent chaque fragment de production enregistré (tous en échec)', () => {
  const ex = lireJson('./exemples/production-0207-12.json').reponses as ReponseEnregistree[];
  na.ok(ex.length >= 5);
  for (const r of ex) {
    const q = QUESTIONS.find((x) => x.id === r.id)!;
    const n = noterReponse(q, r);
    na.ok(n.echecs > 0, `${r.id} : aucun échec détecté sur un défaut de production`);
  }
});

test('critères du banc : consignes retirées, nombres français, noms internes, préambules', () => {
  na.equal(interdit('Ne pas écrire « aucun PPRI ». PPRI sur la commune.', ['aucun ppri'], 'x').ok, true);
  na.equal(interdit('Il n’y a aucun PPRI.', ['aucun ppri'], 'x').ok, false);
  na.ok(!sansConsignes('N’écris jamais « nul ».').includes('nul'));
  na.ok(new RegExp(motifNombre(1880)).test('1 880 m²') && new RegExp(motifNombre(1880)).test('1 880') && !new RegExp(motifNombre(188)).test('1880'));
  na.equal(chiffre('Arrêtés CatNat : 10', 10, 'x', 'CatNat').ok, true);
  na.equal(chiffre('Arrêtés CatNat : 0', 10, 'x', 'CatNat').ok, false);
  na.equal(sansNomInterne('mission_carte · En cours', ['mission_carte']).ok, false);
  na.equal(sansPreambule('…en parallèle.Voici l’analyse').ok, false);
  na.equal(sansPreambule('Je vais interroger le cadastre.').ok, false);
  na.equal(sansPreambule('Voici l’analyse.').ok, true);
});

test('non-régression : aucun cas vert de etat-reference.json ne devient rouge', async () => {
  const lignes = await executerBanc();
  const ref = lireReference();
  na.ok(Object.keys(ref).length >= 40, 'référence absente ou incomplète');
  const c = comparer(lignes, ref);
  const detail = lignes.filter((l) => c.regressions.includes(l.id)).map((l) => `${l.id} : ${l.echecs.map((e) => `${e.libelle} — ${e.preuve ?? ''}`).join(' ; ')}`);
  na.deepEqual(c.regressions, [], detail.join('\n'));
  // Les rouges connus (défauts encore présents) sont listés pour mémoire, pas comptés comme échec du test.
  const rouges = lignes.filter((l) => l.verdict === 'rouge').map((l) => l.id);
  console.log(`[banc-fiabilite] ${lignes.length} cas ; rouges connus : ${rouges.join(', ') || 'aucun'} ; améliorations : ${c.ameliorations.join(', ') || 'aucune'}`);
});
