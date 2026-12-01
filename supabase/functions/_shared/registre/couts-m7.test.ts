// supabase/functions/_shared/registre/couts-m7.test.ts
// Intégration MPP (T0.2) — la ligne usage_couts écrite par le registre (T1.8, équipe B) correspond à la
// migration M7 (T1.1, équipe A) : chaque clé envoyée est une colonne, les colonnes NOT NULL sans défaut sont
// renseignées, les valeurs respectent les CHECK de M7. Lit le fichier SQL : échoue si l'une des deux équipes
// change sa moitié sans l'autre.
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avecContexteCouts, configurerCouts, definirContexteCouts, noterUsageAppel } from './couts.ts';

const M7 = readFileSync(new URL('../../../migrations/20261201100400_projet_m7_usage_couts.sql', import.meta.url), 'utf8');
const corps = M7.split('create table if not exists public.usage_couts (')[1].split('\n);')[0];
const lignesColonnes = corps.split('\n').filter((l) => /^\s+[a-z_]+\s+(uuid|text|integer|numeric|jsonb|timestamptz)\b/.test(l));
const colonnes = new Map(lignesColonnes.map((l) => [l.trim().split(/\s+/)[0], l] as const));
const enumDe = (col: string) => {
  const l = corps.slice(corps.indexOf(`  ${col} `));
  const m = /check \([a-z_ ]*?in\s*\(([^)]*)\)/s.exec(l.slice(0, 400));
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : null;
};

Deno.test('Intégration — usage_couts : clés envoyées par le registre = colonnes de M7, contraintes respectées', async () => {
  na.ok(colonnes.size >= 20, `colonnes lues dans M7 : ${colonnes.size}`);
  configurerCouts({ usdVersEur: 0.95, inserer: null });
  await avecContexteCouts(async () => {
    definirContexteCouts({ userId: '11111111-1111-4111-8111-111111111111', conversationId: 'c1' });
    const l = noterUsageAppel('claude-sonnet-4-6', { entreeNonCachee: 10, cacheLu: 20, cacheEcrit5m: 5, cacheEcrit1h: 0, sortie: 30, recherchesWeb: 1 })!;
    for (const k of Object.keys(l)) na.ok(colonnes.has(k), `colonne absente de M7 : ${k}`);
    for (const [col, def] of colonnes) {
      if (/not null/.test(def) && !/default/.test(def) && col !== 'id') na.ok((l as unknown as Record<string, unknown>)[col] != null, `NOT NULL sans défaut non renseignée : ${col}`);
    }
    na.ok(enumDe('categorie')!.includes(l.categorie));
    na.ok(enumDe('source')!.includes(l.source));
    na.ok(enumDe('ref_type')!.includes(l.ref_type!));
    na.ok(l.cout_eur! >= 0);
    for (const n of [l.jetons_entree, l.jetons_sortie, l.jetons_cache_lu, l.jetons_cache_ecrit]) na.ok(Number.isInteger(n) && n >= 0);
    na.ok(JSON.stringify(l.details).length < 16384);
  });
});
