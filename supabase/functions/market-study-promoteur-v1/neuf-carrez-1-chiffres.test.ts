// market-study-promoteur-v1/neuf-carrez-1-chiffres.test.ts — NEUF-CARREZ-1 (14/12/2026)
// À VALIDER PAR ALBÉ : étude figée d'Ascain (extrait RÉEL, handler COMPLET, réseau coupé, geo-dvf servi depuis l'extrait),
// AVANT (segments seuls) / APRÈS (segments + sous-interrupteur Carrez), puis Bilan (prixNeufEtude). Ascain : AUCUN gain —
// ses 2 VEFA (avril 2024) n'ont ni surface bâtie ni surface Carrez, et sont hors de la fenêtre de 24 mois.
import { assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { fetchGeoDvf } from '../_shared/marche/__fixtures__/geo-dvf-servi.ts';
import { referenceMarchePourBilan } from '../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

const handler = await chargerHandler(new URL('./index.ts', import.meta.url).href);
const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
// deno-lint-ignore no-explicit-any
type Q = any;
async function lancer(carrez: boolean) {
  Deno.env.set('COPILOT_ETUDE_MARCHE_SEGMENTS', 'actif');
  if (carrez) Deno.env.set('COPILOT_ETUDE_MARCHE_NEUF_CARREZ', 'actif');
  const sb = fauxSupabase((q: Q) => {
    if (q.table !== 'dvf') return { data: [] };
    const r = servir(q, VENTES, { maxRows: 1000 });
    const cols = String(q.select ?? '*').split(',').map((c) => c.trim());
    return { ...r, data: r.data && !cols.includes('*') ? r.data.map((l: Q) => Object.fromEntries(cols.map((c) => [c, l[c]]))) : r.data };
  });
  (globalThis as Q).__bancSupabase = () => sb.client;
  try {
    return await appeler(handler, { commune_insee: ASCAIN.insee, lat: ASCAIN.lat, lon: ASCAIN.lon, project_type: 'logement', type_projet: 'collectif' },
      fetchGeoDvf(ASCAIN.insee, 'ascain-64065-extrait.csv', fauxFetch({ reverse: REVERSE.ascain })));
  } finally { Deno.env.delete('COPILOT_ETUDE_MARCHE_SEGMENTS'); Deno.env.delete('COPILOT_ETUDE_MARCHE_NEUF_CARREZ'); }
}
const bilan = (corps: Q) => referenceMarchePourBilan(true, {
  prixNeufEtude: null, medianePricesLS: undefined, prixMoyenEtude: corps.core.dvf?.prix_m2_moyen ?? null, medianeDvfLS: undefined,
  marcheEtude: { prix_m2_median: corps.core.dvf?.prix_m2_median ?? null, prix_m2_neuf: null, raw_data: corps }, prixVente: 5200,
});

Deno.test('NC1 chiffres — Ascain : AVANT 0 VEFA lue ; APRÈS 0 (0 par la surface bâtie, 0 par la Carrez) ; Bilan inchangé', async () => {
  const av = await lancer(false), ap = await lancer(true);
  const sa = av.corps.core.dvf.segments_dvf, sp = ap.corps.core.dvf.segments_dvf;
  assertEquals([sa.parType.neuf.Appartement.transactions, sa.parType.neuf.Maison.transactions], [0, 0]);
  assertEquals([sp.parType.neuf.Appartement.transactions, sp.parType.neuf.Maison.transactions], [0, 0]);
  assertEquals(sp.neuf_source.statut, 'applique');
  assertEquals(sp.neuf_source.ventes, { total: 0, surface_bati: 0, carrez: 0 });
  const [ba, bp] = [bilan(av.corps), bilan(ap.corps)];
  assertEquals([ba.prix, ba.detail?.texte], [null, 'Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)']);
  assertEquals([bp.prix, bp.detail?.texte], [null, 'Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)']);
  console.log(`[NC1 Ascain] AVANT neuf ${JSON.stringify(sa.parType.neuf.Appartement)} ; APRÈS ${JSON.stringify(sp.parType.neuf.Appartement)} ; neuf_source ${JSON.stringify(sp.neuf_source)} ; Bilan « ${bp.detail?.texte} »`);
});
