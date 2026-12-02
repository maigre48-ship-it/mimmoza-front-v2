// supabase/functions/_shared/marche/marche2-gardes.test.ts
// MARCHE-2 — gardes de source : plus aucun « prix du neuf = ancien × 1,2 » ; get_etude_marche dit qu'il mélange neuf et ancien.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lire = (chemin: string) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8');

test('market-study investisseur / promoteur : prix_m2_neuf jamais estimé depuis l’ancien', () => {
  for (const f of ['market-study-investisseur-v1/index.ts', 'market-study-promoteur-v1/index.ts']) {
    const s = lire(f);
    assert.ok(!/prix_m2_median\s*\*\s*1\.2/.test(s), `${f} : coefficient × 1,2 encore présent`);
    assert.match(s, /prix_m2_neuf: null, prix_m2_neuf_statut: 'absent_non_estime'/, f);
  }
});

test('copilot-chat : le bloc marche_dvf de get_etude_marche se déclare « neuf et ancien mélangés »', () => {
  const s = lire('copilot-chat/index.ts');
  assert.match(s, /segments: 'neuf_et_ancien_melanges'/);
  assert.match(s, /ce n'est ni un prix du neuf ni un prix par type ; pour ceux-là, get_dvf_comparables/);
});
