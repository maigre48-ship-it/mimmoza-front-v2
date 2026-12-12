// supabase/functions/_shared/registre/integration4-debit.test.ts
// INTEGRATION-4 (décision d'Albé, 02/12/2026 07:19) — le DÉBIT en jetons suit l'identifiant RÉEL du modèle appelé,
// lu dans la source unique _shared/registre/tarifs.ts, avec la même marge : Sonnet 4.6 = débits d'avant à l'identique,
// Sonnet 5.5 = environ un tiers de moins (pire cas d'une étape 7 → 5), modèle inconnu = tarif le plus haut connu.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
/* eslint-disable @typescript-eslint/no-explicit-any -- index.ts est importé dynamiquement, sans types (test) */
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODELES_PAR_DEFAUT, modelesDesPaliers, TARIF_REPLI, tauxDebit } from './tarifs.ts';
import { debitJetons as debitProactif, devisVeille, MODELES_APPELES, pireCasEtape, pireCasRapport } from '../../agent-proactif-v1/logique.ts';
import { JETON_VALEUR_EUR, MARGE_CHAT, USD_VERS_EUR } from '../billing/catalogue.ts';
import { WEB_LIMITS } from '../../copilot-chat/webTools.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

type Tier = 'haiku' | 'sonnet' | 'opus';
const TIERS: Tier[] = ['haiku', 'sonnet', 'opus'];
const lire = (p: string) => sansCR(readFileSync(new URL(p, import.meta.url), 'utf8'));

/** Formule d'AVANT, recopiée telle quelle (TIER_RATES fixes 1/5, 3/15, 5/25) : référence de non-régression. */
const ANCIENS: Record<Tier, { in: number; out: number }> = { haiku: { in: 1, out: 5 }, sonnet: { in: 3, out: 15 }, opus: { in: 5, out: 25 } };
const debitAvant = (t: Tier, e: number, s: number, w = 0) =>
  Math.max(1, Math.ceil(((((e * ANCIENS[t].in + s * ANCIENS[t].out) / 1_000_000) * USD_VERS_EUR + w * 0.01 * USD_VERS_EUR) * MARGE_CHAT) / JETON_VALEUR_EUR));

const M46 = { ...MODELES_PAR_DEFAUT };
const M55 = { ...MODELES_PAR_DEFAUT, sonnet: 'claude-sonnet-5-5' };
const CAS: Array<[number, number, number]> = [[0, 0, 0], [1, 1, 0], [3_000, 500, 0], [30_000, 2_000, 1], [60_000, 4_096, 0], [60_000, 4_000, 0], [160_000, 16_000, 5], [1_234_567, 89_012, 3]];

// index.ts appelle Deno.serve à l'import : on le neutralise le temps de l'import (Deno comme Node).
// deno-lint-ignore no-explicit-any
const D = Deno as any;
const servir = D.serve;
D.serve = () => ({ finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {} });
// deno-lint-ignore no-explicit-any
let index: any;
try { index = await import('../../copilot-chat/index.ts'); } finally { D.serve = servir; }

Deno.test('INTEGRATION-4 débit — résolution des modèles : mêmes secrets et mêmes défauts qu\'avant', () => {
  na.deepEqual(modelesDesPaliers(() => undefined), { haiku: 'claude-haiku-4-5', sonnet: 'claude-sonnet-4-6', opus: 'claude-opus-4-8' });
  na.equal(modelesDesPaliers((k) => (k === 'ANTHROPIC_MODEL' ? 'claude-x' : undefined)).sonnet, 'claude-x', 'ANTHROPIC_MODEL reste le repli du palier sonnet');
  na.equal(modelesDesPaliers((k) => ({ ANTHROPIC_MODEL: 'claude-x', COPILOT_MODEL_SONNET: 'claude-sonnet-5-5' } as Record<string, string>)[k]).sonnet, 'claude-sonnet-5-5');
  na.equal(modelesDesPaliers((k) => (k === 'COPILOT_MODEL_OPUS' ? 'claude-opus-5-5' : undefined)).opus, 'claude-opus-5-5');
});

Deno.test('INTEGRATION-4 débit — taux par identifiant réel, repli au tarif le plus haut connu', () => {
  na.deepEqual([tauxDebit('claude-haiku-4-5').in, tauxDebit('claude-haiku-4-5').out], [1, 5]);
  na.deepEqual([tauxDebit('claude-sonnet-4-6').in, tauxDebit('claude-sonnet-4-6').out], [3, 15]);
  na.deepEqual([tauxDebit('claude-opus-4-8').in, tauxDebit('claude-opus-4-8').out], [5, 25]);
  na.deepEqual([tauxDebit('claude-sonnet-5-5').in, tauxDebit('claude-sonnet-5-5').out], [2, 10]);
  na.deepEqual([tauxDebit('claude-sonnet-5-5-20261115').in, tauxDebit('claude-sonnet-5-5-20261115').out], [2, 10], 'suffixe de date accepté');
  const warn = console.warn; console.warn = () => {};
  try {
    const inconnu = tauxDebit('claude-sonnet-9-9');
    na.deepEqual([inconnu.in, inconnu.out, inconnu.repli, inconnu.modele], [TARIF_REPLI.entree, TARIF_REPLI.sortie, true, 'claude-opus-4-8']);
    // Un modèle inconnu ne coûte jamais MOINS que le palier le plus cher connu.
    for (const [e, s, w] of CAS) na.ok(debitProactif('haiku', e, s, w, { ...M46, haiku: 'claude-haiku-9-9' }) >= debitAvant('opus', e, s, w));
  } finally { console.warn = warn; }
});

Deno.test('INTEGRATION-4 débit — Sonnet 4.6 (production actuelle) : débits IDENTIQUES à avant, au jeton près', () => {
  for (const t of TIERS) for (const [e, s, w] of CAS) na.equal(debitProactif(t, e, s, w, M46), debitAvant(t, e, s, w), `${t} ${e}/${s}/${w}`);
  na.deepEqual(TIERS.map((t) => pireCasEtape(t, M46)), [3, 7, 12]);
  na.deepEqual(TIERS.map((t) => pireCasRapport(t, M46)), [3, 7, 12]);
  // copilot-chat, chargé sans secret de modèle (comme la production aujourd'hui) : TIER_RATES = 1/5, 3/15, 5/25.
  if (!Deno.env.get('COPILOT_MODEL_SONNET') && !Deno.env.get('ANTHROPIC_MODEL') && !Deno.env.get('COPILOT_MODEL_HAIKU') && !Deno.env.get('COPILOT_MODEL_OPUS')) {
    na.deepEqual(index.TIER_MODEL_ID, M46);
    for (const t of TIERS) na.deepEqual([index.TIER_RATES[t].in, index.TIER_RATES[t].out], [ANCIENS[t].in, ANCIENS[t].out]);
    for (const t of TIERS) for (const [e, s, w] of CAS) na.equal(index.debitJetons(t, e, s, w), debitAvant(t, e, s, w), `index ${t} ${e}/${s}/${w}`);
    // Réservation (pire cas d'un message) : identique à avant pour chaque mode.
    na.deepEqual(['quick', 'advanced', 'report'].map((m) => index.worstCaseJetons('sonnet', m)), [
      debitAvant('sonnet', 30_000, sortieMode('quick'), WEB_LIMITS.quick.search),
      debitAvant('sonnet', 60_000, sortieMode('advanced'), WEB_LIMITS.advanced.search),
      debitAvant('sonnet', 160_000, sortieMode('report'), WEB_LIMITS.report.search),
    ]);
  }
});

Deno.test('INTEGRATION-4 débit — Sonnet 5.5 : environ un tiers de moins (pire cas d\'une étape 7 → 5)', () => {
  na.equal(pireCasEtape('sonnet', M55), 5);
  na.equal(pireCasRapport('sonnet', M55), 5);
  na.equal(pireCasEtape('haiku', M55), 3, 'les autres paliers ne bougent pas');
  na.equal(pireCasEtape('opus', M55), 12);
  for (const [e, s, w] of CAS) {
    const avant = debitAvant('sonnet', e, s, w), apres = debitProactif('sonnet', e, s, w, M55);
    na.ok(apres <= avant, 'jamais plus cher');
    if (w === 0 && avant >= 30) na.ok(Math.abs(apres / avant - 2 / 3) < 0.05, `≈ − un tiers (${avant} → ${apres})`);
  }
  // Devis d'une veille proactive (budget 100) : 10 étapes × 7 = 70 jetons avec 4.6, 10 × 5 = 50 avec 5.5.
  na.equal(devisVeille(100, 'sonnet', 3, new Date('2026-12-02T08:00:00Z'))?.jetons_max, 10 * pireCasEtape('sonnet'));
  na.equal(MODELES_APPELES.sonnet, index.TIER_MODEL_ID.sonnet, 'agent-proactif-v1 et copilot-chat lisent le même modèle');
});

Deno.test('INTEGRATION-4 débit — câblage : index.ts et logique.ts lisent tarifs.ts, aucun palier en dur', () => {
  const src = lire('../../copilot-chat/index.ts');
  na.match(src, /import \{ modelesDesPaliers, tauxDebit \} from '\.\.\/_shared\/registre\/tarifs\.ts';/);
  na.ok(src.includes('const TIER_MODEL_ID: Record<ModelTier, string> = modelesDesPaliers((cle) => Deno.env.get(cle));'));
  na.ok(src.includes('  sonnet: tauxDebit(TIER_MODEL_ID.sonnet),'));
  na.doesNotMatch(src, /sonnet: \{ in: [0-9]+, out: [0-9]+ \}/, 'plus de taux recopiés dans index.ts');
  na.ok(src.includes('function apiCostEur(tier: ModelTier, inputTokens: number, outputTokens: number): number {\n  const r = TIER_RATES[tier];'));
  na.match(src, /return Math\.max\(1, Math\.ceil\(\(cost \* MARGIN\) \/ JETON_VALUE_EUR\)\);/, 'même marge, même arrondi');
  const pro = lire('../../agent-proactif-v1/logique.ts');
  na.match(pro, /const r = tauxDebit\(modeles\[tier\]\);/);
  na.doesNotMatch(pro, /sonnet: \{ in: 3, out: 15 \}/);
});

// Sortie supposée par mode (GATE_OUTPUT_TOKENS d'index.ts, non exporté) lue dans le source.
function sortieMode(m: string): number {
  const src = lire('../../copilot-chat/index.ts');
  const bloc = src.slice(src.indexOf('const GATE_OUTPUT_TOKENS'), src.indexOf('};', src.indexOf('const GATE_OUTPUT_TOKENS')));
  const v = new RegExp(`${m}:\\s*([0-9_]+)`).exec(bloc);
  if (!v) throw new Error(`GATE_OUTPUT_TOKENS.${m} introuvable`);
  return Number(v[1].replace(/_/g, ''));
}
