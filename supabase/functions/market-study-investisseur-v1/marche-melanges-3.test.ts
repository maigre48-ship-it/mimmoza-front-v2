// market-study-investisseur-v1/marche-melanges-3.test.ts — MARCHE-MELANGES-3 (13/12/2026)
// Constat « N transactions DVF - Prix médian » : COPILOT_ETUDE_MARCHE_SEGMENTS=actif → étiqueté « tous biens (neuf et
// ancien mêlés) — contexte » ; éteint : message d'avant. Le score « offre » (seuils 5 000 / 2 000 €/m² sur la médiane tous
// biens) n'est PAS modifié : mêmes scores éteint et allumé (vérifié ici).
// Handler COMPLET sous Node, Supabase simulé, réseau coupé. Données : extrait RÉEL d'Ascain (vue dvf).
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from './marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;

async function lancer(interrupteur: string | undefined) {
  if (interrupteur === undefined) Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS');
  else Deno.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', interrupteur);
  const sb = fauxSupabase((q: Q) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: Q) => Object.fromEntries(cols.map((c) => [c, l[c]]))) : r.data };
  });
  (globalThis as Q).__bancSupabase = () => sb.client;
  try {
    return await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.ascain }));
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
}
const dvfConstat = (r: Q) => r.corps.insights.filter((i: Q) => i.category === 'dvf');

Deno.test('MM3 investisseur — éteint : constat « Prix médian » d’avant, mot pour mot', async () => {
  for (const v of [undefined, 'desactive']) {
    const r = await lancer(v);
    const d = r.corps.core.dvf;
    assertEquals(dvfConstat(r), [{ type: 'neutral', category: 'dvf', message: `${d.nb_transactions} transactions DVF - Prix médian : ${d.prix_m2_median.toLocaleString('fr-FR')} €/m²` }]);
  }
});

Deno.test('MM3 investisseur — allumé : constat étiqueté tous biens (contexte) ; scores et autres constats inchangés', async () => {
  const off = await lancer(undefined);
  const on = await lancer('actif');
  const d = on.corps.core.dvf;
  assertEquals(dvfConstat(on), [{ type: 'neutral', category: 'dvf', message: `${d.nb_transactions} transactions DVF - Prix médian tous biens (neuf et ancien mêlés) — contexte : ${d.prix_m2_median.toLocaleString('fr-FR')} €/m²` }]);
  assertEquals(on.corps.insights.filter((i: Q) => i.category !== 'dvf'), off.corps.insights.filter((i: Q) => i.category !== 'dvf'));
  assertEquals(on.corps.insights.length, off.corps.insights.length);
  // Score « offre » : calcul NON modifié (médiane tous biens, seuils 5 000 / 2 000) — mêmes scores.
  assertEquals(on.corps.scores, off.corps.scores);
  assertEquals(on.corps.scoring_details, off.corps.scoring_details);
  assert(d.prix_m2_median > 2000 && d.prix_m2_median < 5000, 'Ascain (extrait) : médiane entre les deux seuils');
});
