// market-study-investisseur-v1/cadastre-marche-2.test.ts — CADASTRE-MARCHE-2 (13/12/2026), décision n° 5 de MARCHE-ETUDE-NEUF-1.
// computeLogementSpecific : `marche_immobilier.prix_m2_ancien` n'est plus la médiane tous biens quand
// COPILOT_ETUDE_MARCHE_SEGMENTS=actif (segment ancien du type, ou null + statut) ; éteint : réponse strictement identique.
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

async function lancer(interrupteur: string | undefined, extra: Record<string, unknown> = {}) {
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
    return await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', ...extra }, fauxFetch({ reverse: REVERSE.ascain }));
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
}
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));

Deno.test('CM2 market-study — éteint : prix_m2_ancien = médiane d’avant ; type_projet sans effet ; réponse identique', async () => {
  const a = await lancer(undefined);
  const b = await lancer(undefined, { type_projet: 'collectif' });
  const c = await lancer('desactive', { type_projet: 'individuel' });
  const mi = a.corps.specific.marche_immobilier;
  assertEquals(mi.prix_m2_ancien, a.corps.core.dvf.prix_m2_median);
  assertEquals(Object.keys(mi), ['prix_m2_ancien', 'prix_m2_neuf', 'prix_m2_neuf_statut', 'evolution_prix_pct']);
  assertEquals(sansHorloge(b.corps), sansHorloge(a.corps));
  assertEquals(sansHorloge(c.corps), sansHorloge(a.corps));
});

Deno.test('CM2 market-study — allumé : segment ancien du type (Ascain réel), type inconnu → les deux, jamais la médiane tous biens', async () => {
  const off = await lancer(undefined);
  const coll = await lancer('actif', { type_projet: 'collectif' });
  const ind = await lancer('actif', { type_projet: 'individuel' });
  const inc = await lancer('actif');
  const seg = coll.corps.core.dvf.segments_dvf.parType.ancien;
  const tousBiens = off.corps.core.dvf.prix_m2_median;
  const mc = coll.corps.specific.marche_immobilier, mm = ind.corps.specific.marche_immobilier, mx = inc.corps.specific.marche_immobilier;
  console.log(`[CM2 market-study] Ascain (extrait) : tous biens ${tousBiens} ; ancien appartements ${mc.prix_m2_ancien} (${seg.Appartement.transactions} ventes) ; ancien maisons ${mm.prix_m2_ancien} (${seg.Maison.transactions} ventes)`);
  // Ascain, fenêtre de la fonction : 9 ventes d'appartements anciens (< 10) → null + « insuffisant » ; maisons : médiane.
  assertEquals([seg.Appartement.statut, seg.Appartement.transactions, seg.Maison.statut], ['insuffisant', 9, 'ok']);
  assertEquals([mc.prix_m2_ancien, mc.prix_m2_ancien_statut, mc.prix_m2_ancien_type_local], [null, 'insuffisant', 'Appartement']);
  assertEquals([mm.prix_m2_ancien, mm.prix_m2_ancien_statut, mm.prix_m2_ancien_type_local], [seg.Maison.mediane, 'ok', 'Maison']);
  assertEquals([mx.prix_m2_ancien, mx.prix_m2_ancien_statut], [null, 'par_type']);
  assertEquals(mx.prix_m2_ancien_segments.map((s: Q) => s.mediane), [seg.Appartement.mediane, seg.Maison.mediane]);
  assert(typeof mm.prix_m2_ancien === 'number' && mm.prix_m2_ancien !== tousBiens, 'jamais la médiane tous biens');
  // Le reste de la réponse : celle de MARCHE-ETUDE-NEUF-1 allumé (segments_dvf), rien d'autre ne bouge.
  for (const r of [coll, ind, inc]) {
    const { segments_dvf: _s, ...dvf } = r.corps.core.dvf;
    const { prix_m2_ancien: _p, prix_m2_ancien_statut: _st, prix_m2_ancien_type_local: _t, prix_m2_ancien_segments: _g, prix_m2_ancien_source: _so, ...mi } = r.corps.specific.marche_immobilier;
    const { prix_m2_ancien: _o, ...miOff } = off.corps.specific.marche_immobilier;
    assertEquals(mi, miOff);
    // À VALIDER PAR ALBÉ : le constat DVF est étiqueté « tous biens » allumé (MARCHE-MELANGES-3, vérifié par marche-melanges-3.test.ts).
    const horsConstatDvf = (c: Q) => ({ ...c, insights: c.insights.filter((i: Q) => i.category !== 'dvf') });
    assertEquals(sansHorloge(horsConstatDvf({ ...r.corps, core: { ...r.corps.core, dvf }, specific: null })), sansHorloge(horsConstatDvf({ ...off.corps, specific: null })));
    assertEquals({ ...r.corps.specific, marche_immobilier: null }, { ...off.corps.specific, marche_immobilier: null });
  }
});
