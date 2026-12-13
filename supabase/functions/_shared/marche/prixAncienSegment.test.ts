// supabase/functions/_shared/marche/prixAncienSegment.test.ts — CADASTRE-MARCHE-2 (13/12/2026), décision n° 5.
// Module pur : prix de l'ancien = segment ancien du type du projet (segments_dvf), jamais la médiane tous biens.
// Données : extrait RÉEL d'Ascain (vue dvf) segmenté par segmenterVentesDvf ; cas « insuffisant » sur un sous-ensemble.
import { assertEquals } from 'jsr:@std/assert';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { versVueDvf } from './__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from './segmentsDvf.ts';
import { prixAncienSegmente } from './prixAncienSegment.ts';

const VENTES = versVueDvf(extraitReel('ascain-64065-extrait.csv'));
const SEG = segmenterVentesDvf(VENTES, { perimetreLibelle: 'commune 64065', periodeLibelle: '24 derniers mois' });

Deno.test('CM2 prix ancien — type connu : médiane du segment ancien de CE type (Ascain : appartements, maisons)', () => {
  const app = SEG.parType.ancien.Appartement, mai = SEG.parType.ancien.Maison;
  assertEquals([app.statut, mai.statut], ['ok', 'ok']);
  for (const [t, attendu, type] of [['collectif', app, 'Appartement'], ['appartements', app, 'Appartement'], ['individuel', mai, 'Maison'], ['maison', mai, 'Maison']] as const) {
    const r = prixAncienSegmente(SEG, t);
    assertEquals(r.prix_m2_ancien, attendu.mediane, t);
    assertEquals(r.prix_m2_ancien_statut, 'ok');
    assertEquals(r.prix_m2_ancien_type_local, type);
    assertEquals(r.prix_m2_ancien_segments?.length, 1);
    assertEquals(r.prix_m2_ancien_segments?.[0].transactions, attendu.transactions);
  }
  assertEquals(prixAncienSegmente(SEG, 'collectif').prix_m2_ancien_source.includes('commune 64065, 24 derniers mois'), true);
});

Deno.test('CM2 prix ancien — type inconnu ou mixte : aucun chiffre unique, les deux segments anciens séparés', () => {
  for (const t of [undefined, null, '', 'mixte', 'bureaux']) {
    const r = prixAncienSegmente(SEG, t);
    assertEquals(r.prix_m2_ancien, null);
    assertEquals(r.prix_m2_ancien_statut, 'par_type');
    assertEquals(r.prix_m2_ancien_segments?.map((s) => [s.type_local, s.mediane]), [['Appartement', SEG.parType.ancien.Appartement.mediane], ['Maison', SEG.parType.ancien.Maison.mediane]]);
  }
});

Deno.test('CM2 prix ancien — moins de 10 ventes : null + « insuffisant » (aucune médiane indicative) ; segments absents : non_disponible', () => {
  const peu = segmenterVentesDvf(VENTES.slice(0, 12), { perimetreLibelle: 'commune 64065', periodeLibelle: null });
  const r = prixAncienSegmente(peu, 'collectif');
  assertEquals(peu.parType.ancien.Appartement.statut, 'insuffisant');
  assertEquals([r.prix_m2_ancien, r.prix_m2_ancien_statut, r.prix_m2_ancien_segments?.[0].mediane, r.prix_m2_ancien_segments?.[0].fourchette], [null, 'insuffisant', null, null]);
  for (const s of [null, undefined]) {
    const n = prixAncienSegmente(s, 'collectif');
    assertEquals([n.prix_m2_ancien, n.prix_m2_ancien_statut, 'prix_m2_ancien_segments' in n], [null, 'non_disponible', false]);
  }
});
