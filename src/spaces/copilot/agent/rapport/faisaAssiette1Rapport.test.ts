// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/agent/rapport/faisaAssiette1Rapport.test.ts
// FAISA-ASSIETTE-1 (15/12/2026) — rapport de faisabilité sur l'assiette AI0001 + AI0002 d'Ascain, vu de l'écran et des
// exports : UN terrain (« AI0001 + AI0002 », 2 349 m²) dans le comparatif, les fiches et l'Excel (une seule colonne) ;
// le prix d'acquisition donné dans le chat (100 000 €) remplit la ligne « Prix d'acquisition négocié » et la marge réelle.
// Le rapport est produit par le MOTEUR (appliquerFaisaAssiette, même code que la mission) : chaîne serveur → écran testée.
import test from 'node:test';
import assert from 'node:assert/strict';
import { construireModeleRapport, libelleTerrain, prixAcquisitionDuTerrain } from './rapportModele.ts';
import { construireClasseurBilan, COL_PREMIER_TERRAIN, FEUILLE_BILAN, FEUILLE_HYP, LIGNE_ENTETE, LIGNE_NEGOCIE, LIGNE_SURFACE, LIGNES_BILAN, resultatsBilan } from './bilanExcel.ts';
import { lignesComparatif } from './rapportExcel.ts';
import { proprietaireTexte, textePrixAcquisition } from './rapportTexte.ts';
import { appliquerFaisaAssiette } from '../../../../../supabase/functions/copilot-chat/agent/faisa-assiette.ts';
import {
  assemblerRapportV2, brouillonVide, calculerChargeFonciere, fusionnerHypotheses, hypothesesVides,
} from '../../../../../supabase/functions/copilot-chat/agent/rapport.ts';

const AI1 = '64065000AI0001', AI2 = '64065000AI0002';
const COMMUNES = fusionnerHypotheses(hypothesesVides(), {
  programme: { nb_logements: 12, shab_m2: 595, sdp_m2: 700, gabarit: 'R+2' },
  prix_vente_libre_eur_m2_shab: 3500, source_prix: 'médiane DVF Ascain', part_lls_pct: 60, prix_cession_lls_eur_m2_shab: 2000,
  cout_travaux_eur_m2_sdp: 2200, source_couts: 'get_couts_construction', honoraires_pct_travaux: 12, aleas_pct_travaux: 5,
  commercialisation_pct_ca: 5, frais_financiers_pct_ca: 3, frais_acquisition_pct_foncier: 8, marge_cible_pct_ca: 10,
});
const MISSION = { objectif: 'Faisabilité sur l’assiette AI0001 + AI0002 à Ascain, prix foncier 100 000 €', type: 'faisabilite', cree_le: '2026-12-15T09:00:00Z', termine_le: '2026-12-15T09:20:00Z', criteres: { communes: ['Ascain'], parcel_ids: [AI1, AI2] } };

function rapport(proprietaire2 = 'COMMUNE D ASCAIN') {
  const b = brouillonVide();
  b.hypotheses_communes = COMMUNES;
  b.terrains[AI2] = { idu: AI2, commune: 'Ascain', surface_m2: 2283, zonage: 'UB', verdict: 'prioritaire', proprietaire: { nom: 'COMMUNE D ASCAIN', source: 'DGFiP' } };
  b.terrains[AI1] = { idu: AI1, commune: 'Ascain', surface_m2: 66, zonage: 'UB', verdict: 'a_etudier', proprietaire: { nom: proprietaire2, source: 'DGFiP' } };
  b.bilans[AI2] = calculerChargeFonciere(COMMUNES, {}, 2283);
  const r = assemblerRapportV2(b, { titre: 'Faisabilité Ascain', synthese: 'S.', classement: [{ idu: AI2, justification: 'Grande' }, { idu: AI1, justification: 'Petite' }] },
    { actions_proposees: [], memoire_ajoutee: 0, jetons_consommes: 24, limites_ajoutees: [] });
  appliquerFaisaAssiette(r, MISSION, b);
  return construireModeleRapport(MISSION, r)!;
}

test('écran : un seul terrain « AI0001 + AI0002 », 2 349 m², parcelles listées', () => {
  const m = rapport();
  assert.equal(m.terrains.length, 1);
  const t = m.terrains[0];
  assert.equal(libelleTerrain(t), 'AI0001 + AI0002');
  assert.equal(t.surface_m2, 2349);
  assert.deepEqual(t.assiette?.parcelles, [{ idu: AI1, surface_m2: 66 }, { idu: AI2, surface_m2: 2283 }]);
  assert.equal(t.charge_fonciere, calculerChargeFonciere(COMMUNES, {}, 2349).charge_fonciere_admissible_ht);
  assert.deepEqual(lignesComparatif(m)[0].slice(0, 2), [1, `${AI1} + ${AI2}`]);
  assert.equal(m.classement.length, 1);
});

test('propriétaires différents : tous cités', () => {
  const m = rapport('M. DUPONT');
  assert.equal(proprietaireTexte(m.terrains[0]), 'COMMUNE D ASCAIN ; M. DUPONT');
});

test('prix d’acquisition : lu, rattaché au terrain, phrase avec l’écart', () => {
  const m = rapport();
  const cf = calculerChargeFonciere(COMMUNES, {}, 2349).charge_fonciere_admissible_ht!;
  assert.deepEqual({ v: m.prixAcquisition?.valeur, e: m.prixAcquisition?.ecart }, { v: 100000, e: cf - 100000 });
  assert.equal(prixAcquisitionDuTerrain(m, m.terrains[0]), 100000);
  assert.match(textePrixAcquisition(m.prixAcquisition!), /^Prix d’acquisition indiqué : 100 000 € \(.*\) · charge foncière admissible : .* · écart : /);
});

test('Excel : une seule colonne terrain (surface 2 349 m²), ligne « Prix d’acquisition négocié » = 100 000 €, marge réelle calculée', () => {
  const m = rapport();
  const wb = construireClasseurBilan(m, 'eteint');
  const h = wb.getWorksheet(FEUILLE_HYP)!;
  assert.match(String(h.getCell(LIGNE_ENTETE, COL_PREMIER_TERRAIN).value), /^#1 · AI0001 \+ AI0002/);
  assert.equal(h.getCell(LIGNE_ENTETE, COL_PREMIER_TERRAIN + 1).value, 'État');      // plus de 2e colonne terrain
  assert.equal(h.getCell(LIGNE_SURFACE, COL_PREMIER_TERRAIN).value, 2349);
  assert.equal(h.getCell(LIGNE_NEGOCIE, COL_PREMIER_TERRAIN).value, 100000);
  assert.match(String(h.getCell(LIGNE_NEGOCIE, COL_PREMIER_TERRAIN).note), /objectif de la mission/);
  const r = resultatsBilan(m)[0];
  assert.equal(r.prixNegocie, 100000);
  assert.ok(r.margeReelle != null && r.ca != null && Math.abs(r.margeReelle - (r.ca - r.coutsHorsFoncier! - 100000 * 1.08)) < 1e-6);
  const b = wb.getWorksheet(FEUILLE_BILAN)!;
  const nego = b.getCell(LIGNES_BILAN.negocie, COL_PREMIER_TERRAIN).value as { result?: unknown };
  assert.equal(nego.result, 100000);
});

test('rapport sans assiette ni prix (existant) : rien ne change (libellé court, ligne négociée vide)', () => {
  const b = brouillonVide();
  b.hypotheses_communes = COMMUNES;
  b.terrains[AI2] = { idu: AI2, commune: 'Ascain', surface_m2: 2283, verdict: 'prioritaire' };
  const r = assemblerRapportV2(b, { titre: 'x', synthese: 'S.' }, { actions_proposees: [], memoire_ajoutee: 0, jetons_consommes: 1, limites_ajoutees: [] });
  const m = construireModeleRapport({ ...MISSION, objectif: 'Faisabilité AI0002' }, r)!;
  assert.equal(libelleTerrain(m.terrains[0]), 'AI0002');
  assert.equal(m.terrains[0].assiette, undefined);
  assert.equal(m.prixAcquisition, undefined);
  const h = construireClasseurBilan(m, 'eteint').getWorksheet(FEUILLE_HYP)!;
  assert.equal(h.getCell(LIGNE_NEGOCIE, COL_PREMIER_TERRAIN).value, null);
});

test('suite « Concevoir » de l’assiette : parcel_ids lus, message de conception sur toutes les parcelles', async () => {
  const { lireSuiteProposee } = await import('../../../promoteur/shared/echangeStudio/conception.ts');
  const { messageLancerConception } = await import('../conception/conceptionLogique.ts');
  const s = lireSuiteProposee({ type: 'conception', terrains: [{ idu: AI2, rang: 1, raison: 'x', parcel_ids: [AI1, AI2] }] })!;
  assert.deepEqual(s.terrains[0].parcel_ids, [AI1, AI2]);
  const msg = messageLancerConception({ idu: AI2, commune: 'Ascain', parcel_ids: [AI1, AI2] }, 'm1');
  assert.match(msg, /assiette 64065000AI0001 \+ 64065000AI0002/);
  assert.match(msg, /parcel_ids \[64065000AI0001, 64065000AI0002\]/);
  assert.match(messageLancerConception({ idu: AI2 }, 'm1'), /critères : idu 64065000AI0002/);
});
