// market-study-promoteur-v1/marche-melanges-4.test.ts — MARCHE-MELANGES-4 (14/12/2026)
// Constat DVF « prix médian » : COPILOT_ETUDE_MARCHE_SEGMENTS=actif → étiqueté « tous biens (neuf et ancien mêlés) — contexte »
// (comme market-study-investisseur-v1). Éteint : message identique à avant. Score « offre » : NON modifié (décision d'Albé).
// Handler COMPLET sous Node, Supabase simulé, réseau coupé. Données : extrait RÉEL d'Ascain (vue dvf).
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from '../_shared/marche/segmentsDvf.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;

async function lancer(interrupteur: string | undefined, extra: Record<string, unknown> = {}) {
  if (interrupteur === undefined) Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS');
  else Deno.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', interrupteur);
  // La vue simulée ne renvoie que les colonnes demandées (comme PostgREST).
  const sb = fauxSupabase((q: Q) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: Q) => Object.fromEntries(cols.map((c) => [c, l[c]]))) : r.data };
  });
  (globalThis as Q).__bancSupabase = () => sb.client;
  try {
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', ...extra }, fauxFetch({ reverse: REVERSE.ascain }));
    return { ...r, requetes: sb.requetes };
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
}
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));
const constatDvf = (c: Q) => c.insights.filter((i: Q) => i.category === 'dvf');

Deno.test('MM4 promoteur — éteint (absent / autre valeur) : constat DVF identique à avant', async () => {
  for (const r of [await lancer(undefined), await lancer('desactive')]) {
    const d = r.corps.core.dvf;
    assertEquals(constatDvf(r.corps), [{ type: 'neutral', category: 'dvf', message: `${d.nb_transactions} transactions DVF analysées — prix médian : ${d.prix_m2_median?.toLocaleString('fr-FR') ?? 'N/A'} €/m²` }]);
  }
});

Deno.test('MM4 promoteur — allumé : constat DVF étiqueté « tous biens — contexte » ; scores et autres constats inchangés', async () => {
  const off = await lancer(undefined);
  for (const extra of [{}, { type_projet: 'collectif' }, { type_projet: 'maisons_groupees' }]) {
    const on = await lancer('actif', extra);
    const d = on.corps.core.dvf;
    assert(d.nb_transactions > 0);
    assertEquals(constatDvf(on.corps), [{ type: 'neutral', category: 'dvf', message: `${d.nb_transactions} transactions DVF analysées — prix médian tous biens (neuf et ancien mêlés) — contexte : ${d.prix_m2_median.toLocaleString('fr-FR')} €/m²` }]);
    // Même médiane qu'éteint : seule l'étiquette change.
    assertEquals(d.prix_m2_median, off.corps.core.dvf.prix_m2_median);
    // Score « offre » (et tous les scores) : inchangés — décision d'Albé (MARCHE-MELANGES-3, décision n° 2).
    assertEquals(on.corps.scores, off.corps.scores);
    const autres = (c: Q) => sansHorloge(c.insights.filter((i: Q) => i.category !== 'dvf'));
    assertEquals(autres(on.corps), autres(off.corps));
  }
});
