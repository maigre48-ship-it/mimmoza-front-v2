// market-study-investisseur-v1/marche-etude-neuf-1.test.ts — MARCHE-ETUDE-NEUF-1 (13/12/2026)
// Interrupteur COPILOT_ETUDE_MARCHE_SEGMENTS : éteint → requête DVF et réponse strictement identiques à avant (pas de
// nature_mutation lue, pas de segments_dvf) ; allumé → core.dvf.segments_dvf = segments des MÊMES lignes que la médiane.
// Handler COMPLET sous Node, Supabase simulé (filtres, pagination), réseau coupé. Données : extrait RÉEL d'Ascain (vue dvf).
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from './marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from '../_shared/marche/segmentsDvf.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;

async function lancer(interrupteur: string | undefined) {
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
    const r = await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement' }, fauxFetch({ reverse: REVERSE.ascain }));
    return { ...r, requetes: sb.requetes };
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); }
}
const principale = (requetes: Q[]) => requetes.filter((q) => q.table === 'dvf' && /date_mutation, valeur_fonciere/.test(String(q.select)));
const sansHorloge = (c: Q) => JSON.parse(JSON.stringify(c, (k, v) => (['generated_at', 'timings', 'duration_ms', 'elapsed_ms'].includes(k) ? undefined : v)));

Deno.test('éteint (absent ou autre valeur) : aucune colonne ni tri en plus, pas de segments_dvf ; réponse identique', async () => {
  const a = await lancer(undefined);
  const b = await lancer('desactive');
  for (const r of [a, b]) {
    assertEquals(r.status, 200);
    assertEquals('segments_dvf' in r.corps.core.dvf, false);
    for (const q of principale(r.requetes)) {
      assertEquals(q.select, 'date_mutation, valeur_fonciere, surface_reelle_bati, type_local, commune, prix_m2');
      assert(!q.filtres.some((f: Q) => f[0] === 'order' && f[1] === 'nature_mutation'));
    }
  }
  assertEquals(sansHorloge(a.corps), sansHorloge(b.corps));
});

Deno.test('allumé : nature_mutation lue ; segments des mêmes lignes que la médiane ; Ascain sans VEFA chiffrée → neuf insuffisant', async () => {
  const off = await lancer(undefined);
  const on = await lancer('actif');
  const dvf = on.corps.core.dvf;
  for (const q of principale(on.requetes)) assert(String(q.select).endsWith(', nature_mutation'), q.select);
  // Chiffres d'avant inchangés (médiane tous biens, effectifs, périmètre) : seul segments_dvf s'ajoute.
  const { segments_dvf, ...reste } = dvf;
  assertEquals(reste, off.corps.core.dvf);
  // À VALIDER PAR ALBÉ (décision MARCHE-2 n° 1) : allumé, outre segments_dvf, `specific.marche_immobilier` (prix de l'ancien
  // par segment, CADASTRE-MARCHE-2) et le constat DVF (étiqueté tous biens, MARCHE-MELANGES-3) changent — vérifiés par
  // cadastre-marche-2.test.ts et marche-melanges-3.test.ts. Tout le reste de la réponse est identique.
  const horsChangementsVoulus = (c: Q) => ({ ...c, specific: { ...c.specific, marche_immobilier: null }, insights: c.insights.filter((i: Q) => i.category !== 'dvf') });
  assertEquals(sansHorloge(horsChangementsVoulus({ ...on.corps, core: { ...on.corps.core, dvf: reste } })), sansHorloge(horsChangementsVoulus(off.corps)));
  // Mêmes lignes : on recalcule les segments sur les ventes que la requête principale a retenues.
  const q = principale(on.requetes)[0];
  const lues = servir(q, VENTES, { maxRows: 100000 }).data;
  assertEquals(lues.length, dvf.nb_transactions);
  assertEquals(segments_dvf, JSON.parse(JSON.stringify(segmenterVentesDvf(lues, { perimetreLibelle: dvf.perimetre_label, periodeLibelle: dvf.fenetre_label }))));
  assertEquals(segments_dvf.parType.neuf.Appartement.statut, 'insuffisant');
  assertEquals(segments_dvf.parType.neuf.Appartement.mediane, null);
  assertEquals(segments_dvf.parType.neuf.Maison.statut, 'insuffisant');
  assertEquals(segments_dvf.perimetre.libelle, 'commune 64065');
});
