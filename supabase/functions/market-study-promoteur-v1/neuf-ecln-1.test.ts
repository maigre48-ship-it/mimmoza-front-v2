// market-study-promoteur-v1/neuf-ecln-1.test.ts — NEUF-ECLN-1 (14/12/2026)
// Handler COMPLET sous Node, Supabase simulé, réseau coupé ; extrait DVF RÉEL d'Ascain (geo-dvf servi depuis l'extrait).
// Sous-interrupteur COPILOT_ETUDE_MARCHE_NEUF_ECLN (avec COPILOT_ETUDE_MARCHE_SEGMENTS) : éteint → réponse identique ;
// allumé → repère départemental ECLN À CÔTÉ du segment neuf « insuffisant », tout le reste identique.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { fetchGeoDvf } from '../_shared/marche/__fixtures__/geo-dvf-servi.ts';
import { DONNEES_ECLN } from '../_shared/marche/ecln.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;
const ENV = ['COPILOT_ETUDE_MARCHE_SEGMENTS', 'COPILOT_ETUDE_MARCHE_NEUF_CARREZ', 'COPILOT_ETUDE_MARCHE_NEUF_ECLN'];
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));

async function lancer(segments: string | undefined, carrez: string | undefined, ecln: string | undefined) {
  for (const [k, v] of [[ENV[0], segments], [ENV[1], carrez], [ENV[2], ecln]] as const) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); }
  const sb = fauxSupabase((q: Q) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: Q) => Object.fromEntries(cols.map((c) => [c, l[c]]))) : r.data };
  });
  (globalThis as Q).__bancSupabase = () => sb.client;
  const faux = fetchGeoDvf(ASCAIN.insee, 'ascain-64065-extrait.csv', fauxFetch({ reverse: REVERSE.ascain }));
  try {
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', type_projet: 'collectif' }, faux);
    return { ...r, urlsGeo: faux.urlsGeo };
  } finally { for (const k of ENV) Deno.env.delete(k); }
}

Deno.test('NE1 promoteur — éteint (sous-interrupteur seul, absent, ou segments éteints) : réponse identique, aucun repère', async () => {
  const seg = await lancer('actif', undefined, undefined);
  for (const [s, e] of [['actif', 'desactive'], [undefined, 'actif'], ['desactive', 'actif']] as const) {
    const r = await lancer(s, undefined, e);
    if (s === 'actif') assertEquals(sansHorloge(r.corps), sansHorloge(seg.corps));
    else assertEquals('segments_dvf' in r.corps.core.dvf, false);
  }
  assertEquals('neuf_repere_ecln' in seg.corps.core.dvf.segments_dvf, false);
});

Deno.test('NE1 promoteur — allumé (avec et sans Carrez) : repère ECLN 64 à côté du neuf « insuffisant », reste identique', async () => {
  for (const carrez of [undefined, 'actif']) {
    const avant = await lancer('actif', carrez, undefined);
    const on = await lancer('actif', carrez, 'actif');
    assertEquals(on.status, 200);
    assertEquals(on.urlsGeo, avant.urlsGeo, 'aucune lecture réseau ajoutée');
    const a = on.corps.core.dvf.segments_dvf, b = avant.corps.core.dvf.segments_dvf;
    assertEquals(a.parType, b.parType);
    assertEquals(a.limites.slice(0, -1), b.limites);
    const e = a.neuf_repere_ecln;
    assertEquals(e.nature, 'repere_departemental_ecln');
    assertEquals(e.parType.Appartement.prix_moyen_eur_m2, DONNEES_ECLN.departements['64'].collectif.prixM2);
    assertEquals(e.parType.Appartement.departement, { code: '64', libelle: 'Pyrénées-Atlantiques' });
    assert(/repère à confirmer localement\.$/.test(a.limites.at(-1)));
    const { segments_dvf: _x, ...ra } = sansHorloge(on.corps).core.dvf;
    const { segments_dvf: _y, ...rb } = sansHorloge(avant.corps).core.dvf;
    assertEquals(ra, rb);
    const sansDvf = (c: Q) => { const x = sansHorloge(c); delete x.core.dvf; return x; };
    assertEquals(sansDvf(on.corps), sansDvf(avant.corps));
  }
});
