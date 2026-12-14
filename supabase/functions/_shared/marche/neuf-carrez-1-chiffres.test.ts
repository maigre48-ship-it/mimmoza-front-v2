// supabase/functions/_shared/marche/neuf-carrez-1-chiffres.test.ts — NEUF-CARREZ-1 (14/12/2026)
// À VALIDER PAR ALBÉ : chiffres attendus du complément « neuf par la surface Carrez des lots » sur les extraits DVF RÉELS
// (__fixtures__/reel). AVANT = segment neuf de la vue `dvf` (surface bâtie seulement, vue-dvf.ts) ; APRÈS = lecture de
// get_dvf_comparables (surface bâtie, à défaut surface Carrez du lot unique). Aucun réseau.
import { assertEquals } from 'jsr:@std/assert';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from './segmentsDvf.ts';
import { completerSegmentsNeuf, segmentNeufGeoDvf } from './neufCarrez.ts';
import { etudeMarcheSegmentee } from './etudeMarcheSegments.ts';
import { prixNeufSegmenteEtude } from '../../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

type N = 'ascain-64065-extrait.csv' | 'bayonne-64102-extrait.csv' | 'lyon3-69383-extrait.csv' | 'bayonne-64102-vefa-2025.csv';
const vueNeuf = (nom: N) => {
  const s = segmenterVentesDvf(versVueDvf(extraitReel(nom)).filter(filtreFonction));
  return s ? s.parType.neuf.Appartement.transactions + s.parType.neuf.Maison.transactions : 0;
};

Deno.test('NC1 chiffres — extraits : ventes neuves AVANT (vue, surface bâtie) / APRÈS (surface bâtie + Carrez), écartées', () => {
  const cas: Array<[N, string, number, [number, number, number], { vente_groupee: number; sans_surface: number; hors_bornes: number }]> = [
    ['ascain-64065-extrait.csv', '2000-01-01', 0, [0, 0, 0], { vente_groupee: 0, sans_surface: 2, hors_bornes: 0 }],
    ['bayonne-64102-extrait.csv', '2000-01-01', 0, [3, 0, 3], { vente_groupee: 2, sans_surface: 0, hors_bornes: 0 }],
    ['lyon3-69383-extrait.csv', '2000-01-01', 1, [3, 1, 2], { vente_groupee: 0, sans_surface: 1, hors_bornes: 0 }],
    ['bayonne-64102-vefa-2025.csv', '2025-01-01', 1, [46, 1, 45], { vente_groupee: 1, sans_surface: 70, hors_bornes: 0 }],
  ];
  for (const [nom, du, avant, [total, bati, carrez], ex] of cas) {
    const n = segmentNeufGeoDvf(extraitReel(nom), { du });
    assertEquals(vueNeuf(nom), avant, nom);
    assertEquals([n.ventes.total, n.ventes.surface_bati, n.ventes.carrez], [total, bati, carrez], nom);
    assertEquals(n.exclusions, ex, nom);
  }
});

Deno.test('NC1 chiffres — Bayonne 2025 (toutes les VEFA du fichier réel) : neuf 1 → 46 ventes, médiane 4 988 €/m² ; Bilan et chat', () => {
  const lignes = extraitReel('bayonne-64102-vefa-2025.csv');
  const vue = segmenterVentesDvf(versVueDvf(lignes).filter(filtreFonction), { perimetreLibelle: 'commune 64102', periodeLibelle: '24 derniers mois' })!;
  const n = segmentNeufGeoDvf(lignes, { du: '2025-01-01' });
  const apres = completerSegmentsNeuf(vue, { neuf: n, commune: '64102', millesimes: [2025], du: '2025-01-01' });
  assertEquals(apres.parType.neuf.Appartement, {
    transactions: 46, du: '2025-01-13', au: '2025-12-18', statut: 'ok', mediane: 4988, fourchette: { nature: 'q1_q3', bas: 4352, haut: 5472 },
    bases: { surface_bati: 1, carrez: 45 },
  });
  const etude = (s: unknown) => ({ raw_data: { specific: { marche_immobilier: { prix_m2_ancien_statut: 'ok', prix_m2_ancien_type_local: 'Appartement' } }, core: { dvf: { segments_dvf: s } } } });
  assertEquals(prixNeufSegmenteEtude(etude(vue)), { prix: undefined, detail: { statut: 'insuffisant', aSaisir: true, texte: 'Neuf (VEFA) · appartements : insuffisant (1 vente VEFA DVF)' } });
  const b = prixNeufSegmenteEtude(etude(apres));
  assertEquals([b.prix, b.detail.texte], [4988, `Neuf (VEFA) · appartements : ${(4988).toLocaleString('fr-FR')} €/m² (46 ventes VEFA DVF)`]);
  // deno-lint-ignore no-explicit-any
  const chat = etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune', perimetre_label: 'commune 64102' } }, { core: { dvf: { segments_dvf: apres } } }, 'collectif') as any;
  const ligne = chat.marche_dvf.prix_de_sortie_neuf.lignes[0];
  assertEquals([ligne.statut, ligne.transactions, ligne.mediane_eur_m2, ligne.q1_eur_m2, ligne.q3_eur_m2], ['ok', 46, 4988, 4352, 5472]);
  assertEquals(chat.marche_dvf.limites[0],
    'Neuf (VEFA) lu dans les DVF géolocalisées de la commune 64102 (même lecture et même règle que get_dvf_comparables) : 46 ventes, dont 1 par la '
    + 'surface bâtie et 45 par la surface Carrez des lots (VEFA déclarée sans surface bâtie : surface Carrez du lot unique de la mutation, type non '
    + 'déclaré réputé appartement pour 45 ventes). Écartées : 70 VEFA sans surface bâtie ni Carrez déclarées, 1 VEFA groupée (plusieurs lots pour '
    + 'une valeur). L’ancien reste lu dans la vue DVF (surface bâtie).');
});
