// supabase/functions/_shared/registre/correctifs-prod-tarifs.test.ts
// CORRECTIFS-PROD (02/12/2026) — suivi des coûts réels par IDENTIFIANT de modèle (usage_couts), repli prudent, et
// débit en jetons de l'utilisateur INCHANGÉ (TIER_RATES par palier, décision d'Albé).
// INTEGRATION-4 (règle changée par Albé le 02/12/2026 07:19) : le débit suit désormais l'identifiant RÉEL du modèle via
// tauxDebit (tarifs.ts) ; le dernier test vérifie la nouvelle règle — débits d'avant à l'identique avec les modèles par
// défaut (voir aussi integration4-debit.test.ts).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avecContexteCouts, configurerCouts, definirContexteCouts, noterUsageAppel, type LigneUsageCout } from './couts.ts';
import { coutUsd, coutUsdSuivi, TARIF_REPLI, TARIFS_MODELES, tarifDe, tarifSuivi } from './tarifs.ts';
import { debitJetons as debitProactif } from '../../agent-proactif-v1/logique.ts';
// TESTS-ROUGES-1 : fins de ligne Windows (CRLF, conversion de Git) neutralisées À LA LECTURE ; ce qui est vérifié ne change pas.
const sansCR = (s: string): string => s.replace(/\r\n/g, '\n');

const J = { entreeNonCachee: 1_000, cacheLu: 100_000, cacheEcrit5m: 0, cacheEcrit1h: 0, sortie: 2_000, recherchesWeb: 0 };
const lire = (p: string) => sansCR(readFileSync(new URL(p, import.meta.url), 'utf8'));
const attendre = () => new Promise((r) => setTimeout(r, 5));

Deno.test('CORRECTIFS-PROD tarifs — Sonnet 5.5 et Opus 5.5 relevés (page des prix Anthropic, 01-02/12/2026)', () => {
  const s = TARIFS_MODELES['claude-sonnet-5-5'];
  na.deepEqual([s.entree, s.cacheEcriture5m, s.cacheEcriture1h, s.cacheLecture, s.sortie, s.minimumCache], [2, 2.5, 4, 0.10, 10, 512]);
  const o = TARIFS_MODELES['claude-opus-5-5'];
  na.deepEqual([o.entree, o.cacheEcriture5m, o.cacheEcriture1h, o.cacheLecture, o.sortie, o.minimumCache], [4, 5, 8, 0.20, 20, 512]);
  // Inchangés : Sonnet 4.6 3/15, Opus 4.8 5/25, Haiku 4.5 1/5 (valeur du code, confirmée sur la même page).
  na.deepEqual([TARIFS_MODELES['claude-sonnet-4-6'].entree, TARIFS_MODELES['claude-sonnet-4-6'].sortie], [3, 15]);
  na.deepEqual([TARIFS_MODELES['claude-opus-4-8'].entree, TARIFS_MODELES['claude-opus-4-8'].sortie], [5, 25]);
  na.deepEqual([TARIFS_MODELES['claude-haiku-4-5'].entree, TARIFS_MODELES['claude-haiku-4-5'].sortie], [1, 5]);
  na.equal(tarifDe('claude-sonnet-5-5-20261115')?.modele, 'claude-sonnet-5-5', 'suffixe de date accepté');
});

Deno.test('CORRECTIFS-PROD tarifs — le coût dépend du modèle RÉEL, pas du palier', () => {
  // 1 000 × 2 + 100 000 × 0,10 + 2 000 × 10 = 32 000 µUSD (Sonnet 5.5) ; 63 000 µUSD au tarif de Sonnet 4.6.
  na.equal(Math.round(coutUsd('claude-sonnet-5-5', J)! * 1e6), 32_000);
  na.equal(Math.round(coutUsd('claude-sonnet-4-6', J)! * 1e6), 63_000);
  // Opus 5.5 : 1 000 × 4 + 100 000 × 0,20 + 2 000 × 20 = 64 000 µUSD.
  na.equal(Math.round(coutUsd('claude-opus-5-5', J)! * 1e6), 64_000);
  configurerCouts({ usdVersEur: 0.95, inserer: null });
  const l = noterUsageAppel('claude-sonnet-5-5', J)!;
  na.equal(l.modele, 'claude-sonnet-5-5');
  na.equal(l.details.cout_usd, 0.032);
  na.equal(l.cout_eur, 0.0304);
  na.equal(l.details.tarif_ref, 'anthropic@2026-12-01');
});

Deno.test('CORRECTIFS-PROD tarifs — modèle inconnu : tarif le plus haut connu + UN avertissement, écrit', async () => {
  na.equal(TARIF_REPLI.modele, 'claude-opus-4-8', 'plus haut connu : 5 / 25');
  for (const t of Object.values(TARIFS_MODELES)) na.ok(t.sortie <= TARIF_REPLI.sortie && t.entree <= TARIF_REPLI.entree);
  const avertissements: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { avertissements.push(a.map(String).join(' ')); };
  try {
    const r = tarifSuivi('claude-sonnet-9-9');
    na.deepEqual([r.tarif.modele, r.repli], ['claude-opus-4-8', true]);
    tarifSuivi('claude-sonnet-9-9');
    na.equal(avertissements.filter((m) => m.includes('claude-sonnet-9-9')).length, 1, 'un seul avertissement par identifiant');
    na.match(avertissements[0], /tarif le plus haut connu/);
    na.equal(tarifSuivi('claude-sonnet-5-5').repli, false);
    na.equal(coutUsdSuivi('claude-sonnet-9-9', J).usd, coutUsd('claude-opus-4-8', J));
    na.ok(coutUsdSuivi('claude-sonnet-9-9', J).usd >= Math.max(...Object.keys(TARIFS_MODELES).map((m) => coutUsd(m, J)!)), 'jamais sous-estimé');
    const ecrites: LigneUsageCout[] = [];
    configurerCouts({ usdVersEur: 0.95, inserer: async (l) => { ecrites.push(l); return { error: null }; } });
    await avecContexteCouts(async () => { definirContexteCouts({ userId: 'u1' }); noterUsageAppel('claude-sonnet-9-9', J); await attendre(); });
    na.equal(ecrites.length, 1, 'ligne écrite (cout_eur non nul)');
    na.equal(ecrites[0].details.tarif_ref, 'repli:claude-opus-4-8@anthropic@2026-12-01');
    na.equal(ecrites[0].modele, 'claude-sonnet-9-9', 'le modèle réellement appelé reste noté');
  } finally {
    console.warn = warn;
    configurerCouts({ usdVersEur: 0.95, inserer: null });
  }
});

Deno.test('CORRECTIFS-PROD débit — (INTEGRATION-4) le PRIX en jetons suit le modèle réel ; modèles par défaut = débits d\'avant', () => {
  const index = lire('../../copilot-chat/index.ts');
  na.ok(index.includes('const TIER_RATES: Record<ModelTier, { in: number; out: number }> = {\n  haiku:  tauxDebit(TIER_MODEL_ID.haiku),\n  sonnet: tauxDebit(TIER_MODEL_ID.sonnet),\n  opus:   tauxDebit(TIER_MODEL_ID.opus),\n};'), 'TIER_RATES lus dans tarifs.ts par identifiant réel');
  na.ok(index.includes('function apiCostEur(tier: ModelTier, inputTokens: number, outputTokens: number): number {\n  const r = TIER_RATES[tier];'), 'débit par palier');
  na.match(index, /return Math\.max\(1, Math\.ceil\(\(cost \* MARGIN\) \/ JETON_VALUE_EUR\)\);/);
  na.match(index, /import \{ modelesDesPaliers, tauxDebit \} from '\.\.\/_shared\/registre\/tarifs\.ts';/, 'index.ts lit la source unique des tarifs');
  const proactif = lire('../../agent-proactif-v1/logique.ts');
  na.match(proactif, /const r = tauxDebit\(modeles\[tier\]\);/);
  // Valeurs de référence (commentaire de logique.ts) : pire cas d'une étape = haiku 3 / sonnet 7 / opus 12 jetons.
  const defaut = { haiku: 'claude-haiku-4-5', sonnet: 'claude-sonnet-4-6', opus: 'claude-opus-4-8' };
  na.deepEqual((['haiku', 'sonnet', 'opus'] as const).map((t) => debitProactif(t, 60_000, 4_096, 0, defaut)), [3, 7, 12]);
});
