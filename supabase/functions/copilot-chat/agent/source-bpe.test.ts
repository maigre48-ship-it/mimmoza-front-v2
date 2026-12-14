// deno test --no-check supabase/functions/copilot-chat/agent/source-bpe.test.ts
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
// INTEGRATION-23 (12/12/2026) : depuis bpe-proxy v4.6 (v135), les équipements peuvent venir du repli
// `bpe_equipements` ; le chat ne doit plus afficher « via OpenDataSoft » dans ce cas.
import * as na from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { libelleSourceBpe, SOURCE_BPE_INSEE } from './source-bpe.ts';

Deno.test('réponse OpenDataSoft (provider réel de bpe-proxy v4.6) : « via OpenDataSoft »', () => {
  const r = { success: true, items: [{}], count: 1, source: { provider: 'opendatasoft-v1.0-geofilter', dataset: 'bpe', ods_api_key_set: true } };
  na.equal(libelleSourceBpe(r), 'Base permanente des équipements (INSEE) via OpenDataSoft');
});

Deno.test('repli bpe_equipements (ODS à 0, Paris 16e le 10/12) : copie interne, plus « via OpenDataSoft » seul', () => {
  const r = {
    success: true, items: [{}], count: 1,
    source: { provider: 'mimmoza-bpe_equipements', dataset: 'bpe', table: 'bpe_equipements', repli: true, motif_repli: 'ods_zero', ods_error: null },
  };
  const l = libelleSourceBpe(r);
  na.match(l, /^Base permanente des équipements \(INSEE\)/);
  na.match(l, /bpe_equipements/);
  na.doesNotMatch(l, / via OpenDataSoft$/);
});

Deno.test('source absente, illisible ou provider inconnu : libellé neutre INSEE, sans source inventée', () => {
  for (const r of [{ success: true, items: [] }, null, 'x', { source: 'texte' }, { source: { provider: 42 } }, { source: { provider: 'autre' } }]) {
    na.equal(libelleSourceBpe(r), SOURCE_BPE_INSEE);
  }
});

Deno.test('summarizeBpe (index.ts) ne code plus la source en dur', () => {
  const index = readFileSync(new URL('../index.ts', import.meta.url), 'utf8');
  const debut = index.indexOf('function summarizeBpe(');
  na.ok(debut > 0);
  const corps = index.slice(debut, index.indexOf('\n}\n', debut));
  na.doesNotMatch(corps, /via OpenDataSoft'/);
  na.equal(corps.match(/source: libelleSourceBpe\(root\)/g)?.length, 2);
});

Deno.test('les deux provider lus ici sont bien ceux qu’émet bpe-proxy/index.ts (pas de champ inventé)', () => {
  const proxy = readFileSync(new URL('../../bpe-proxy/index.ts', import.meta.url), 'utf8');
  na.match(proxy, /provider: "opendatasoft-v1\.0-geofilter"/);
  na.match(proxy, /provider: "mimmoza-bpe_equipements"/);
});
