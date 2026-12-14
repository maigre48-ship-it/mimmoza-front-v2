// supabase/functions/_shared/marche/neuf-ecln-1-chiffres.test.ts — NEUF-ECLN-1 (14/12/2026)
// À VALIDER PAR ALBÉ : chiffres attendus du repère départemental ECLN (données versionnées ecln-prix-departements.json,
// SDES 2026-T3, millésime 2026-11) sur les extraits DVF RÉELS du dépôt (__fixtures__/reel). AVANT = segments (vue + Carrez
// de NEUF-CARREZ-1) ; APRÈS = + repère ECLN. Aucun réseau.
import * as na from 'node:assert/strict';
import { extraitReel } from './__fixtures__/dvf-reel.ts';
import { filtreFonction, versVueDvf } from './__fixtures__/vue-dvf.ts';
import { segmenterVentesDvf } from './segmentsDvf.ts';
import { completerSegmentsNeuf, segmentNeufGeoDvf } from './neufCarrez.ts';
import { segmentsAvecRepereEcln } from './neufEcln.ts';
import { etudeMarcheSegmentee } from './etudeMarcheSegments.ts';
import { prixNeufSegmenteEtude } from '../../../../src/spaces/promoteur/shared/prixNeufEtude.ts';

type N = 'ascain-64065-extrait.csv' | 'bayonne-64102-extrait.csv' | 'lyon3-69383-extrait.csv' | 'bayonne-64102-vefa-2025.csv';
const ON = (k: string) => (k === 'COPILOT_ETUDE_MARCHE_SEGMENTS' || k === 'COPILOT_ETUDE_MARCHE_NEUF_ECLN' ? 'actif' : undefined);
const cas = (nom: N, insee: string, du: string) => {
  const l = extraitReel(nom);
  const vue = segmenterVentesDvf(versVueDvf(l).filter(filtreFonction), { perimetreLibelle: `commune ${insee}`, periodeLibelle: '24 derniers mois' })!;
  const avant = completerSegmentsNeuf(vue, { neuf: segmentNeufGeoDvf(l, { du }), commune: insee, millesimes: [2025], du });
  // deno-lint-ignore no-explicit-any
  const apres = segmentsAvecRepereEcln(avant, { lire: ON, codeCommuneOuDepartement: insee }) as any;
  // deno-lint-ignore no-explicit-any
  const chat = etudeMarcheSegmentee({ marche_dvf: { perimetre: 'commune', perimetre_label: `commune ${insee}` } } as any, { core: { dvf: { segments_dvf: apres } } }, 'collectif') as any;
  const etude = { raw_data: { specific: { marche_immobilier: { prix_m2_ancien_statut: 'insuffisant', prix_m2_ancien_type_local: 'Appartement' } }, core: { dvf: { segments_dvf: apres } } } };
  return { avant, apres, ligne: chat.marche_dvf.prix_de_sortie_neuf.lignes[0], bilan: prixNeufSegmenteEtude(etude).detail };
};

Deno.test('NE1 chiffres — Ascain (extrait réel) : neuf A 0 / M 0 → repère ECLN 64 : A 4 804 €/m² (170 réservations), M 4 019 (6, indicatif)', () => {
  const r = cas('ascain-64065-extrait.csv', '64065', '2000-01-01');
  na.deepEqual([r.avant.parType.neuf.Appartement.transactions, r.avant.parType.neuf.Maison.transactions], [0, 0]);
  const e = r.apres.neuf_repere_ecln.parType;
  na.deepEqual([e.Appartement.prix_moyen_eur_m2, e.Appartement.reservations, e.Appartement.indicatif], [4804, 170, false]);
  na.deepEqual([e.Maison.prix_moyen_eur_m2, e.Maison.reservations, e.Maison.indicatif], [4019, 6, true]);
  na.deepEqual([r.ligne.statut, r.ligne.repere_ecln.prix_moyen_eur_m2], ['insuffisant', 4804]);
  na.equal(r.bilan.texte, 'Neuf (VEFA) · appartements : insuffisant (0 vente VEFA DVF)');
  na.equal(r.bilan.repereEcln?.prix, 4804);
});

Deno.test('NE1 chiffres — Bayonne 2025 (toutes les VEFA du fichier réel) : A 46 ventes, médiane 4 988 → AUCUN repère pour A ; M 0 → repère 4 019 (indicatif)', () => {
  const r = cas('bayonne-64102-vefa-2025.csv', '64102', '2025-01-01');
  na.deepEqual([r.avant.parType.neuf.Appartement.transactions, r.avant.parType.neuf.Appartement.mediane], [46, 4988]);
  na.deepEqual(Object.keys(r.apres.neuf_repere_ecln.parType), ['Maison']);
  na.equal(r.apres.neuf_repere_ecln.parType.Maison.prix_moyen_eur_m2, 4019);
  na.deepEqual([r.ligne.statut, r.ligne.mediane_eur_m2, 'repere_ecln' in r.ligne], ['ok', 4988, false]);
  na.equal(r.bilan.repereEcln, undefined);
});

Deno.test('NE1 chiffres — Lyon 3e (extrait réel 2021-2024) : neuf A 3 (1 bâti + 2 Carrez) → repère ECLN 69 : A 4 441 €/m² (511 réservations)', () => {
  const r = cas('lyon3-69383-extrait.csv', '69383', '2000-01-01');
  na.deepEqual([r.avant.parType.neuf.Appartement.transactions, r.avant.parType.neuf.Appartement.statut], [3, 'insuffisant']);
  const e = r.apres.neuf_repere_ecln.parType;
  na.deepEqual([e.Appartement.prix_moyen_eur_m2, e.Appartement.reservations, e.Appartement.departement], [4441, 511, { code: '69', libelle: 'Rhône' }]);
  na.deepEqual([e.Maison.prix_moyen_eur_m2, e.Maison.reservations], [4892, 12]);
  na.equal(r.bilan.texte, 'Neuf (VEFA) · appartements : insuffisant (3 ventes VEFA DVF)');
  na.equal(r.bilan.repereEcln?.prix, 4441);
});
