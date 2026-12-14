// market-study-investisseur-v1/neuf-carrez-1.test.ts — NEUF-CARREZ-1 (14/12/2026)
// Handler COMPLET sous Node, Supabase simulé, réseau coupé ; fichiers geo-dvf communaux servis depuis l'extrait RÉEL
// d'Ascain. Sous-interrupteur COPILOT_ETUDE_MARCHE_NEUF_CARREZ (avec COPILOT_ETUDE_MARCHE_SEGMENTS) : éteint → réponse
// identique ; allumé → segment neuf lu par la lecture de get_dvf_comparables, ancien et chiffres d'avant inchangés.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from './marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { fetchGeoDvf } from '../_shared/marche/__fixtures__/geo-dvf-servi.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;
const ENV = ['COPILOT_ETUDE_MARCHE_SEGMENTS', 'COPILOT_ETUDE_MARCHE_NEUF_CARREZ'];
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));

async function lancerInvestisseur(segments: string | undefined, carrez: string | undefined, extra: Record<string, unknown> = {}) {
  for (const [k, v] of [[ENV[0], segments], [ENV[1], carrez]] as const) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); }
  const sb = fauxSupabase((q: Q) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: Q) => Object.fromEntries(cols.map((c) => [c, l[c]]))) : r.data };
  });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const faux = fetchGeoDvf(ASCAIN.insee, 'ascain-64065-extrait.csv', fauxFetch({ reverse: REVERSE.ascain }));
  try {
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', ...extra }, faux);
    return { ...r, urlsGeo: faux.urlsGeo };
  } finally { for (const k of ENV) Deno.env.delete(k); }
}

Deno.test('NC1 investisseur — éteint : sous-interrupteur seul, ou absent : réponse identique à MARCHE-ETUDE-NEUF-1, aucune lecture geo-dvf', async () => {
  const seg = await lancerInvestisseur('actif', undefined);
  for (const [s, c] of [['actif', 'desactive'], [undefined, 'actif'], ['desactive', 'actif']] as const) {
    const r = await lancerInvestisseur(s, c);
    assertEquals(r.urlsGeo, []);
    if (s === 'actif') assertEquals(sansHorloge(r.corps), sansHorloge(seg.corps));
    else assertEquals('segments_dvf' in r.corps.core.dvf, false);
  }
  assertEquals(seg.urlsGeo, []);
  assertEquals('neuf_source' in seg.corps.core.dvf.segments_dvf, false);
});

Deno.test('NC1 investisseur — allumé : lecture geo-dvf communale (même que get_dvf_comparables), neuf seul remplacé, reste identique', async () => {
  const seg = await lancerInvestisseur('actif', undefined);
  const on = await lancerInvestisseur('actif', 'actif');
  assertEquals(on.status, 200);
  assert(on.urlsGeo.length > 0 && on.urlsGeo.every((u: string) => /\/communes\/64\/64065\.csv$/.test(u)), on.urlsGeo.join(' '));
  const a = on.corps.core.dvf, b = seg.corps.core.dvf;
  assertEquals(a.segments_dvf.neuf_source.statut, 'applique');
  assertEquals(a.segments_dvf.neuf_source.commune, '64065');
  assertEquals(a.segments_dvf.parType.ancien, b.segments_dvf.parType.ancien);
  const n = a.segments_dvf.neuf_source.ventes;
  assertEquals(n.surface_bati + n.carrez, n.total);
  // Tout le reste de la réponse (médiane tous biens, specific, scores…) : identique.
  const { segments_dvf: _x, ...ra } = sansHorloge(on.corps).core.dvf;
  const { segments_dvf: _y, ...rb } = sansHorloge(seg.corps).core.dvf;
  assertEquals(ra, rb);
  const sansDvf = (c: Q) => { const x = sansHorloge(c); delete x.core.dvf; return x; };
  assertEquals(sansDvf(on.corps), sansDvf(seg.corps));
});
