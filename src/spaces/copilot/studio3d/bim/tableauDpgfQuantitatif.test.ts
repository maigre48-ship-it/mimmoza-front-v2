// C2-BIM-CHIFFRAGE-3 — écran DPGF avec le quantitatif du Studio : quantité et unité du métré affichées avec leur source
// (et leur règle), sans case de saisie ; seul le prix reste à saisir. Sans quantitatif : rendu inchangé.
// node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/bim/tableauDpgfQuantitatif.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Chiffrage, Quantitatif } from '../../../../lib/bim/contratChiffrage.ts';
import { chiffrageEssai } from '../../../../lib/bim/__fixtures__/chiffrageEssai.ts';
import { dpgfAvecSaisies } from '../../../../lib/bim/saisiesDpgf.ts';
import { nomFichierDpgf, noteQuantitatif, vueLigneDpgf } from './dpgfPresentation.ts';
import { TableauDpgf } from './TableauDpgf.tsx';

const ROB = '14.robinet-thermostatique.b1';
const c: Chiffrage = chiffrageEssai({
  nonChiffre: [
    { lot: '14', ouvrage: 'robinet-thermostatique', raison: `aucun prix connu pour « robinet-thermostatique » en U — ligne ${ROB} : prix à saisir` },
    { lot: '17', ouvrage: 'ascenseur', raison: 'aucun ascenseur dans le modèle' },
  ],
});
const q: Quantitatif = {
  format: 'mimmoza-quantitatif', version: 1, empreinteModele: 'a1b2c3d4', nonQuantifie: [], hypotheses: [],
  lignes: [{ id: ROB, lot: '14', ouvrage: 'robinet-thermostatique', designation: 'Robinet thermostatique', unite: 'U', quantite: 12, source: 'mesure', regle: 'un par radiateur compté' }],
};
const sansEspaces = (t: string) => t.replace(/[  ]/g, ' ');
const rendu = (avecQ: boolean) => {
  const { dpgf } = dpgfAvecSaisies(c, avecQ ? { quantitatif: q } : {});
  return sansEspaces(renderToStaticMarkup(h(TableauDpgf, { dpgf, saisies: {}, onSaisir: () => null, onTelecharger: () => {}, noteQuantitatif: noteQuantitatif(avecQ) })));
};

test('présentation : ligne sans prix avec quantité du métré → quantité, unité, source et règle affichées ; seule la case du prix', () => {
  const { dpgf } = dpgfAvecSaisies(c, { quantitatif: q });
  const l = dpgf.lots.flatMap((x) => x.lignes).find((x) => x.id === ROB)!;
  const v = vueLigneDpgf(l);
  assert.equal(v.quantite, '12 U');
  assert.equal(v.origineQuantite, 'mesurée sur la maquette');
  assert.equal(v.regleQuantite, 'un par radiateur compté');
  assert.equal(v.prixUnitaire, 'à renseigner');
  assert.equal(v.montant, 'à renseigner');
  assert.deepEqual(v.champs, { prix: true, quantite: false, unite: false });
  // INTEGRATION-11 (D7, décision d'Albé du 07/12, changement d'exigence) : quantité ESTIMÉE par le métré → case de
  // saisie (l'unité du métré reste fixe) ; avant : pas de case.
  const ve = vueLigneDpgf({ ...l, sourceQuantite: 'estime' });
  assert.deepEqual(ve.champs, { prix: true, quantite: true, unite: false });
  // Sans quantitatif : comme avant (quantité et unité à saisir).
  const sans = dpgfAvecSaisies(c, {}).dpgf.lots.flatMap((x) => x.lignes).find((x) => x.id === ROB)!;
  assert.deepEqual(vueLigneDpgf(sans).champs, { prix: true, quantite: true, unite: true });
  assert.equal(vueLigneDpgf(sans).regleQuantite, null);
});

test('rendu : la ligne du métré n’a qu’une case de prix ; note affichée ; sans quantitatif, rendu d’avant', () => {
  const html = rendu(true);
  assert.match(html, /Quantités et unités des lignes à renseigner : métré de la maquette/);
  assert.match(html, /12 U/);
  assert.match(html, /mesurée sur la maquette — règle : un par radiateur compté/);
  assert.ok(html.includes('aria-label="Prix unitaire HT pour Robinet thermostatique"'));
  assert.ok(!html.includes('aria-label="Quantité pour Robinet thermostatique"'), 'pas de case de quantité');
  assert.ok(!html.includes('aria-label="Unité pour Robinet thermostatique"'), 'pas de liste d’unités');
  assert.ok(html.includes('aria-label="Quantité pour ascenseur"'), 'ouvrage absent du métré : quantité à saisir comme avant');
  assert.doesNotMatch(html, /conforme/i);
  const avant = rendu(false);
  assert.doesNotMatch(avant, /métré de la maquette, avec leur source/);
  assert.ok(avant.includes('aria-label="Quantité pour robinet-thermostatique"'), 'sans quantitatif : quantité à saisir, comme avant');
});

test('note et nom du fichier CSV avec le nom du projet', () => {
  assert.equal(noteQuantitatif(false), null);
  assert.match(noteQuantitatif(true, 2)!, /2 lignes du métré reçues illisibles ont été écartées : leur quantité reste à renseigner\./);
  assert.match(noteQuantitatif(true, 1)!, /1 ligne du métré reçue illisible a été écartée/);
  assert.equal(nomFichierDpgf('Résidence Les Érables', '2026-12-03'), 'dpgf-residence-les-erables-2026-12-03.csv');
  assert.equal(nomFichierDpgf(undefined, '2026-12-03'), 'dpgf-projet-2026-12-03.csv');
});
