// BIM-04 — bilan du CHAT et son export Excel avec le chiffrage du modèle (détail par lot relié aux hypothèses).
import assert from 'node:assert/strict';
import test from 'node:test';
import { calculerBilan, entreesDepuisJeu } from './bilanCalcul.ts';
import { construireClasseurBilan, FEUILLE_HYP, LIGNE_HYP } from './bilanExcel.ts';
import { construireModeleRapport, hypothesesTerrain } from './rapportModele.ts';
import { jeuAvecChiffrage, modeleAvecChiffrage } from './chiffrageBilanChat.ts';
import { FEUILLE_TRAVAUX } from './travauxLotsExcel.ts';
import { coutTravauxDepuisChiffrage } from '../../../../lib/bim/chiffrageVersBilan.ts';
import { chiffrageEssai } from '../../../../lib/bim/__fixtures__/chiffrageEssai.ts';

const cout = coutTravauxDepuisChiffrage(chiffrageEssai());
const modele = () => construireModeleRapport({ objectif: null, type: 'conception' }, { titre: 'Conception', terrains: [{ idu: '64122000AB0001', commune: 'Pau' }] })!;

test('hypothèses : coût €/m² SDP du modèle et aléas du chiffrage, source dite', () => {
  const m = modele();
  const r = jeuAvecChiffrage(m.hypotheses, cout);
  assert.equal(r.applique, true);
  assert.equal(r.jeu.cout_travaux_eur_m2_sdp.valeur, 1500);
  assert.equal(r.jeu.aleas_pct_travaux.valeur, 0.03);
  assert.match(r.jeu.cout_travaux_eur_m2_sdp.source!, /Chiffrage du modèle 3D.*±8 %.*à confronter aux prix de vos entreprises/);
  // Sans ratio ni SDP : rien n'est remplacé, raison dite.
  const sans = jeuAvecChiffrage(m.hypotheses, { ...cout, parM2SDP: null });
  assert.equal(sans.applique, false);
  assert.match(sans.raison!, /surface de plancher/);
  assert.equal(jeuAvecChiffrage(m.hypotheses, null).jeu, m.hypotheses);
});

test('bilan du chat : travaux = SDP du modèle × €/m² SDP = total HT du chiffrage', () => {
  const m = modeleAvecChiffrage(modele(), cout);
  const jeu = { ...hypothesesTerrain(m, m.terrains[0]!), sdp_m2: { valeur: 400, source: 'Modèle 3D' } };
  const b = calculerBilan(entreesDepuisJeu(jeu, 1000));
  assert.equal(b.travaux, 600_000);
  assert.equal(b.aleas, 18_000);
  assert.equal(m.chiffrageTravaux, cout);
  assert.ok(m.limites.some((l) => /estimation/.test(l)));
});

test('export Excel : onglet « Travaux par lot » (lots, lignes en formules) relié à l’onglet « Hypothèses »', () => {
  const m = modeleAvecChiffrage(modele(), cout);
  const wb = construireClasseurBilan(m);
  const ws = wb.getWorksheet(FEUILLE_TRAVAUX)!;
  assert.ok(ws, 'onglet présent');
  const valeurs: string[] = [];
  ws.eachRow((r) => valeurs.push(String(r.getCell(1).value ?? '')));
  assert.ok(valeurs.includes('Lot 03'));
  const lot03 = ws.getCell(6, 6).value as { formula: string; result: number };
  assert.match(lot03.formula, /^SUMIF\(/);
  assert.equal(lot03.result, 400_000);
  const h = wb.getWorksheet(FEUILLE_HYP)!;
  const coutCell = h.getCell(LIGNE_HYP.cout_travaux_eur_m2_sdp, 3).value as { formula: string; result: number };
  assert.match(coutCell.formula, new RegExp(`'${FEUILLE_TRAVAUX}'!\\$F\\$\\d+/'${FEUILLE_TRAVAUX}'!\\$F\\$\\d+`));
  assert.equal(coutCell.result, 1500);
  const aleas = h.getCell(LIGNE_HYP.aleas_pct_travaux, 3).value as { formula: string; result: number };
  assert.equal(aleas.result, 0.03);
  // Sans chiffrage : pas d'onglet (ancien classeur intact).
  assert.equal(construireClasseurBilan(modele()).getWorksheet(FEUILLE_TRAVAUX), undefined);
});
