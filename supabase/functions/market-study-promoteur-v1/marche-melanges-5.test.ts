// market-study-promoteur-v1/marche-melanges-5.test.ts — MARCHE-MELANGES-5 (14/12/2026)
// Étude figée d'Ascain (extrait RÉEL, handler COMPLET sous Node, Supabase simulé, réseau coupé) enregistrée comme le fait
// MarchePage (`study.marche = { prix_m2_neuf: null, …, raw_data: réponse }`), puis lue par le Bilan promoteur
// (shared/prixNeufEtude.ts) : prix de référence de la charge foncière « marché ».
// AVANT (= interrupteur du site éteint) : moyenne DVF tous biens de l'étude. APRÈS (allumé) : segment NEUF du type, ici
// « insuffisant » (0 VEFA lue) → aucune référence, jamais la médiane ni la moyenne mêlées.
import { assert, assertEquals } from 'jsr:@std/assert';
// @ts-ignore module .mjs du banc
import { appeler, chargerHandler, fauxFetch, fauxSupabase, REVERSE } from '../_shared/commune/__banc__/banc.mjs';
// @ts-ignore module .mjs
import { servir } from '../market-study-investisseur-v1/marche-donnees-1.faux.mjs';
import { extraitReel, ASCAIN } from '../_shared/marche/__fixtures__/dvf-reel.ts';
import { versVueDvf } from '../_shared/marche/__fixtures__/vue-dvf.ts';
import { referenceMarchePourBilan } from '../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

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
// Comme MarchePage (marchePayload) : prix_m2_neuf toujours null ; raw_data = réponse.
const etudeEnregistree = (corps: Q) => ({ prix_m2_median: corps.core.dvf?.prix_m2_median ?? null, prix_m2_neuf: null, raw_data: corps });
// Comme BilanPromoteurPage : readStudyDvf(study).prixMoyen ; clé locale « synthesis_market_study » absente (plus écrite).
const entrees = (m: Q) => ({ prixNeufEtude: m.prix_m2_neuf, medianePricesLS: undefined, prixMoyenEtude: m.raw_data.core.dvf?.prix_m2_moyen ?? null,
  medianeDvfLS: undefined, marcheEtude: m, prixVente: 5200 /* DEFAULT_ASSUMPTIONS du Bilan */ });

Deno.test('MM5 — Ascain figé : AVANT charge foncière « marché » sur la moyenne tous biens ; APRÈS aucune, « insuffisant » dit', async () => {
  const lignes: string[] = [];
  for (const tp of ['collectif', 'individuel', undefined]) {
    const r: Q = await lancer('actif', tp ? { type_projet: tp } : {});
    const m = etudeEnregistree(r.corps);
    const d = r.corps.core.dvf;
    assertEquals([d.nb_transactions, d.prix_m2_median, d.prix_m2_moyen], [44, 4911, 6904]);
    const av = referenceMarchePourBilan(false, entrees(m));
    const ap = referenceMarchePourBilan(true, entrees(m));
    assertEquals(av.prix, 6904, 'AVANT : moyenne DVF tous biens');
    const prixSub = (ref: number | null) => (ref && ref > 0 ? Math.min(40, Math.max(0, 40 * (1 - 2 * (5200 / ref - 1)))) : 20);
    assertEquals([ap.prix, ap.prixPourScore, ap.source], [null, null, null]);
    assert(ap.detail && ap.detail.aSaisir);
    assert(![4911, 6904].includes(ap.prix as number));
    lignes.push(`${tp ?? 'type non précisé'} : AVANT réf. ${av.prix} → charge foncière marché ${(av.prix! * 0.15).toFixed(1)} €/m² SDP, score prix ${prixSub(av.prixPourScore).toFixed(1)}/40 ; APRÈS réf. aucune (« ${ap.detail!.texte} ») → charge foncière marché non calculée, score prix ${prixSub(ap.prixPourScore)}/40 (neutre)`);
  }
  console.log('[MM5 Ascain]\n' + lignes.join('\n'));
  // Étude enregistrée AVANT les segments (serveur éteint) : non segmentée.
  const off: Q = await lancer(undefined, { type_projet: 'collectif' });
  const r = referenceMarchePourBilan(true, entrees(etudeEnregistree(off.corps)));
  assertEquals([r.prix, r.detail?.statut], [null, 'non_segmente']);
  assertEquals(referenceMarchePourBilan(false, entrees(etudeEnregistree(off.corps))).prix, 6904);
});
