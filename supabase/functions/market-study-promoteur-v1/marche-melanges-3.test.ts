// market-study-promoteur-v1/marche-melanges-3.test.ts — MARCHE-MELANGES-3 (13/12/2026)
// Même correction que market-study-investisseur-v1 (MARCHE-ETUDE-NEUF-1 + CADASTRE-MARCHE-2) dans la fonction appelée par
// l'étude de marché promoteur (MarchePage) : `specific.marche_immobilier.prix_m2_ancien` n'est plus la médiane DVF tous biens
// quand COPILOT_ETUDE_MARCHE_SEGMENTS=actif. Éteint (absent ou autre valeur) : requêtes et réponse strictement identiques.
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
const principale = (requetes: Q[]) => requetes.filter((q) => q.table === 'dvf' && /date_mutation, valeur_fonciere/.test(String(q.select)));
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));
const CHAMPS_SEGMENT = ['prix_m2_ancien_statut', 'prix_m2_ancien_type_local', 'prix_m2_ancien_segments', 'prix_m2_ancien_source'];

Deno.test('MM3 promoteur — éteint (absent / autre valeur / type_projet envoyé) : requête DVF et réponse identiques à avant', async () => {
  const a = await lancer(undefined);
  const b = await lancer('desactive', { type_projet: 'collectif' });
  const c = await lancer(undefined, { type_projet: 'individuel' });
  for (const r of [a, b, c]) {
    assertEquals(r.status, 200);
    assertEquals('segments_dvf' in r.corps.core.dvf, false);
    assert(principale(r.requetes).length > 0);
    for (const q of principale(r.requetes)) {
      assertEquals(q.select, 'date_mutation, valeur_fonciere, surface_reelle_bati, type_local, commune, prix_m2');
      assert(!q.filtres.some((f: Q) => f[0] === 'order' && f[1] === 'nature_mutation'));
    }
    const mi = r.corps.specific.marche_immobilier;
    assertEquals(Object.keys(mi), ['prix_m2_ancien', 'prix_m2_neuf', 'prix_m2_neuf_statut', 'evolution_prix_pct']);
    assertEquals(mi.prix_m2_ancien, r.corps.core.dvf.prix_m2_median);
  }
  assertEquals(sansHorloge(b.corps), sansHorloge(a.corps));
  assertEquals(sansHorloge(c.corps), sansHorloge(a.corps));
});

Deno.test('MM3 promoteur — allumé : segments des mêmes lignes ; prix de l’ancien du type, jamais la médiane tous biens', async () => {
  const off = await lancer(undefined);
  const coll = await lancer('actif', { type_projet: 'collectif' });
  const ind = await lancer('actif', { type_projet: 'maisons_groupees' }); // valeur de la Programmation
  const inc = await lancer('actif');
  const mixte = await lancer('actif', { type_projet: 'mixte' });
  const senior = await lancer('actif', { type_projet: 'residence_senior' });
  const dvf = coll.corps.core.dvf;
  for (const q of principale(coll.requetes)) assert(String(q.select).endsWith(', nature_mutation'), q.select);
  // Mêmes lignes que la médiane : segments recalculés sur les ventes retenues par la requête principale.
  const lues = servir(principale(coll.requetes)[0], VENTES, { maxRows: 100000 }).data;
  assertEquals(lues.length, dvf.nb_transactions);
  assertEquals(dvf.segments_dvf, JSON.parse(JSON.stringify(segmenterVentesDvf(lues, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' }))));
  const seg = dvf.segments_dvf.parType.ancien;
  const tousBiens = off.corps.core.dvf.prix_m2_median;
  const mc = coll.corps.specific.marche_immobilier, mm = ind.corps.specific.marche_immobilier, mx = inc.corps.specific.marche_immobilier;
  console.log(`[MM3 promoteur] Ascain (extrait, ${dvf.nb_transactions} ventes) : tous biens ${tousBiens} ; ancien appartements ${seg.Appartement.statut === 'ok' ? seg.Appartement.mediane : 'insuffisant'} (${seg.Appartement.transactions} ventes) ; ancien maisons ${seg.Maison.statut === 'ok' ? seg.Maison.mediane : 'insuffisant'} (${seg.Maison.transactions} ventes)`);
  const attendu = (t: 'Appartement' | 'Maison') => (seg[t].statut === 'ok' ? [seg[t].mediane, 'ok', t] : [null, 'insuffisant', t]);
  assertEquals([mc.prix_m2_ancien, mc.prix_m2_ancien_statut, mc.prix_m2_ancien_type_local], attendu('Appartement'));
  assertEquals([mm.prix_m2_ancien, mm.prix_m2_ancien_statut, mm.prix_m2_ancien_type_local], attendu('Maison'));
  for (const r of [inc, mixte, senior]) {
    const m = r.corps.specific.marche_immobilier;
    assertEquals([m.prix_m2_ancien, m.prix_m2_ancien_statut, m.prix_m2_ancien_type_local], [null, 'par_type', null]);
    assertEquals(m.prix_m2_ancien_segments.map((s: Q) => s.type_local), ['Appartement', 'Maison']);
  }
  assertEquals(mx.prix_m2_ancien_segments.map((s: Q) => s.mediane), [seg.Appartement.mediane, seg.Maison.mediane]);
  for (const m of [mc, mm, mx]) assert(m.prix_m2_ancien === null || m.prix_m2_ancien !== tousBiens, 'jamais la médiane tous biens');
  // Le reste de la réponse ne bouge pas (médiane tous biens, scores, constats, autres blocs).
  for (const r of [coll, ind, inc]) {
    const { segments_dvf: _s, ...reste } = r.corps.core.dvf;
    assertEquals(reste, off.corps.core.dvf);
    const mi = { ...r.corps.specific.marche_immobilier };
    for (const k of [...CHAMPS_SEGMENT, 'prix_m2_ancien']) delete mi[k];
    const { prix_m2_ancien: _o, ...miOff } = off.corps.specific.marche_immobilier;
    assertEquals(mi, miOff);
    const horsConstatDvf = (c: Q) => ({ ...c, insights: c.insights.filter((i: Q) => i.category !== 'dvf') });
    assertEquals(sansHorloge(horsConstatDvf({ ...r.corps, core: { ...r.corps.core, dvf: reste }, specific: null })), sansHorloge(horsConstatDvf({ ...off.corps, specific: null })));
    assertEquals({ ...r.corps.specific, marche_immobilier: null }, { ...off.corps.specific, marche_immobilier: null });
  }
});

Deno.test('MM3 promoteur — allumé, DVF illisible : prix de l’ancien « non_disponible », pas de repli sur la médiane', async () => {
  Deno.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif');
  const sb = fauxSupabase((q: Q) => (q.table === 'dvf' ? { data: null, error: { message: 'panne simulée' } } : { data: [] }));
  (globalThis as Q).__bancSupabase = () => sb.client;
  try {
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', type_projet: 'collectif' }, fauxFetch({ reverse: REVERSE.ascain }));
    const mi = r.corps.specific.marche_immobilier;
    assertEquals([mi.prix_m2_ancien, mi.prix_m2_ancien_statut], [null, 'non_disponible']);
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
});
