// INTEGRATION-11 — D7 (décision d'Albé du 07/12/2026) : dans la DPGF du site, une quantité ESTIMÉE par le métré de la
// maquette (règle dite) devient MODIFIABLE par l'utilisateur, saisie datée comme le reste (provenance « utilisateur »,
// vider la case rend la quantité estimée) ; une quantité MESURÉE reste verrouillée.
// ESBUILD_MODULE=… node --import ./scripts/crochets-tests.mjs --test src/lib/bim/integration11Dpgf.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Chiffrage, LigneQuantitatif, Quantitatif } from './contratChiffrage.ts';
import { chiffrageEssai } from './__fixtures__/chiffrageEssai.ts';
import type { Dpgf, LigneDpgf } from './dpgf.ts';
import { dpgfAvecSaisies, saisirDpgf } from './saisiesDpgf.ts';
import { dpgfEnCsv } from './dpgfCsv.ts';
import { noteQuantitatif, vueLigneDpgf } from '../../spaces/copilot/studio3d/bim/dpgfPresentation.ts';
import { TableauDpgf } from '../../spaces/copilot/studio3d/bim/TableauDpgf.tsx';

const ROB = '14.robinet-thermostatique.b1';
const GAZON = '18.gazon.jardin';
const c: Chiffrage = chiffrageEssai({
  nonChiffre: [
    { lot: '14', ouvrage: 'robinet-thermostatique', raison: `aucun prix connu pour « robinet-thermostatique » en U — ligne ${ROB} : prix à saisir` },
    { lot: '18', ouvrage: 'gazon', raison: `aucun prix connu pour « gazon » en m2 — ligne ${GAZON} : prix à saisir` },
  ],
});
const lq = (id: string, lot: LigneQuantitatif['lot'], unite: LigneQuantitatif['unite'], quantite: number, source: LigneQuantitatif['source'], regle: string, designation: string): LigneQuantitatif =>
  ({ id, lot, ouvrage: id.split('.')[1]!, designation, unite, quantite, source, regle, elements: [] });
const q: Quantitatif = {
  format: 'mimmoza-quantitatif', version: 1, empreinteModele: 'a1b2c3d4', nonQuantifie: [], hypotheses: [],
  lignes: [
    lq(ROB, '14', 'U', 12, 'mesure', 'un par radiateur compté', 'Robinet thermostatique'),
    lq(GAZON, '18', 'm2', 37.5, 'estime', 'surface du jardin dessinée', 'Gazon'),
  ],
};
const ligne = (d: Dpgf, id: string): LigneDpgf => d.lots.flatMap((l) => l.lignes).find((l) => l.id === id)!;
const JOUR = '2026-12-07';
const base = () => dpgfAvecSaisies(c, { quantitatif: q }).dpgf;

test('D7 — quantité estimée : saisie acceptée, datée, appliquée (source « saisi », règle datée) ; le montant suit', () => {
  const gazon = ligne(base(), GAZON);
  assert.deepEqual([gazon.quantite, gazon.sourceQuantite, gazon.statut], [37.5, 'estime', 'prix-a-renseigner']);
  const r1 = saisirDpgf({}, gazon, 'quantite', '42,5', JOUR);
  assert.ok(r1.ok, r1.ok ? '' : r1.erreur);
  if (!r1.ok) return;
  assert.deepEqual(r1.saisies[GAZON], { quantite: 42.5, le: JOUR });
  const g1 = ligne(dpgfAvecSaisies(c, { quantitatif: q, saisies: r1.saisies }).dpgf, GAZON);
  assert.deepEqual([g1.quantite, g1.unite, g1.sourceQuantite], [42.5, 'm2', 'saisi']);
  assert.match(g1.regle ?? '', /quantité saisie par l’utilisateur le 2026-12-07/);
  // Prix ensuite : la ligne est chiffrée avec LA quantité saisie (42,5 × 10 = 425), jamais l'estimée.
  const r2 = saisirDpgf(r1.saisies, g1, 'prix', '10', JOUR);
  assert.ok(r2.ok);
  if (!r2.ok) return;
  const d2 = dpgfAvecSaisies(c, { quantitatif: q, saisies: r2.saisies }).dpgf;
  assert.equal(ligne(d2, GAZON).montantHT, 425);
  assert.equal(ligne(d2, GAZON).provenancePrix, 'utilisateur');
  assert.ok(dpgfEnCsv(d2).includes('42,5') || dpgfEnCsv(d2).includes('42.5'), 'la quantité saisie part dans le CSV');
});

test('D7 — vider la case rend la quantité estimée du métré (rien n’est mis à 0) ; refus motivés inchangés', () => {
  const gazon = ligne(base(), GAZON);
  const r1 = saisirDpgf({}, gazon, 'quantite', '40', JOUR);
  assert.ok(r1.ok);
  if (!r1.ok) return;
  const g1 = ligne(dpgfAvecSaisies(c, { quantitatif: q, saisies: r1.saisies }).dpgf, GAZON);
  const r2 = saisirDpgf(r1.saisies, g1, 'quantite', '', JOUR);
  assert.ok(r2.ok);
  if (!r2.ok) return;
  assert.equal(r2.saisies[GAZON], undefined);
  const g2 = ligne(dpgfAvecSaisies(c, { quantitatif: q, saisies: r2.saisies }).dpgf, GAZON);
  assert.deepEqual([g2.quantite, g2.sourceQuantite, g2.regle], [37.5, 'estime', 'surface du jardin dessinée']);
  for (const [t, m] of [['0', /nulle/], ['-3', /négative/], ['beaucoup', /n’est pas un nombre/], ['2000000000', /dépasse/]] as const) {
    const r = saisirDpgf({}, gazon, 'quantite', t, JOUR);
    assert.ok(!r.ok && m.test(r.erreur), `${t} → ${r.ok ? 'accepté' : r.erreur}`);
  }
  // L'unité du métré ne se change toujours pas.
  assert.equal(saisirDpgf({}, gazon, 'unite', 'ml', JOUR).ok, false);
});

test('D7 — quantité MESURÉE : toujours verrouillée (saisie refusée, aucune case)', () => {
  const rob = ligne(base(), ROB);
  const r = saisirDpgf({}, rob, 'quantite', '13', JOUR);
  assert.ok(!r.ok && /mesurée sur la maquette/.test(r.erreur));
  assert.deepEqual(vueLigneDpgf(rob).champs, { prix: true, quantite: false, unite: false });
});

test('D7 — écran : case « Quantité » pré-remplie sur la ligne estimée, règle affichée ; aucune sur la ligne mesurée ; note honnête', () => {
  const d = base();
  const v = vueLigneDpgf(ligne(d, GAZON));
  assert.deepEqual(v.champs, { prix: true, quantite: true, unite: false });
  assert.equal(v.valeurQuantite, '37,5');
  assert.equal(v.regleQuantite, 'surface du jardin dessinée');
  const html = renderToStaticMarkup(h(TableauDpgf, { dpgf: d, saisies: {}, onSaisir: () => null, onTelecharger: () => {}, noteQuantitatif: noteQuantitatif(true) }));
  assert.ok(html.includes('aria-label="Quantité pour Gazon"'), 'case de quantité sur la ligne estimée');
  assert.ok(!html.includes('aria-label="Quantité pour Robinet thermostatique"'), 'pas de case sur la ligne mesurée');
  assert.match(html, /une quantité estimée se corrige ici \(saisie datée\), une quantité mesurée ne se change pas/);
  assert.doesNotMatch(html, /conforme/i);
  // Une fois changée, la case reste (modifiable, effaçable) et l'origine dit « saisie ».
  const r = saisirDpgf({}, ligne(d, GAZON), 'quantite', '40', JOUR);
  assert.ok(r.ok);
  if (!r.ok) return;
  const v2 = vueLigneDpgf(ligne(dpgfAvecSaisies(c, { quantitatif: q, saisies: r.saisies }).dpgf, GAZON), r.saisies);
  assert.equal(v2.champs.quantite, true);
  assert.equal(v2.valeurQuantite, '40');
  assert.equal(v2.regleQuantite, null);
});
