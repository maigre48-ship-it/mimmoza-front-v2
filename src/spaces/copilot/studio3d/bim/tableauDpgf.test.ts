// C2-BIM-CHIFFRAGE-2 — écran DPGF : présentation pure, rendu du composant TableauDpgf (react-dom/server), visionneuse
// alimentée par les montants de la DPGF (selectionLots réel).
// npm test (crochets .tsx) — ou : node --import ./scripts/crochets-tests.mjs --test src/spaces/copilot/studio3d/bim/tableauDpgf.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chiffragePourMaquette, construireDpgf } from '../../../../lib/bim/dpgf.ts';
import { dpgfAvecSaisies, type SaisiesDpgf } from '../../../../lib/bim/saisiesDpgf.ts';
import { chiffrageEssai } from '../../../../lib/bim/__fixtures__/chiffrageEssai.ts';
import { dateDuJour, eur2, nomFichierDpgf, selectionDpgf, vueLigneDpgf, vueLotDpgf, vueTotauxDpgf } from './dpgfPresentation.ts';
import { TableauDpgf } from './TableauDpgf.tsx';
import { bandeauSelection, tableauLots } from '../visionneuseIfc/selectionLots.ts';
import type { MaquetteIfc } from '../visionneuseIfc/types.ts';

const ASC = '17.ascenseur.a-renseigner-1';
const COMPLET: SaisiesDpgf = { [ASC]: { prixUnitaireHT: 45000, quantite: 1, unite: 'U', le: '2026-12-03' } };
const sansEspaces = (t: string) => t.replace(/[  ]/g, ' ');
const rendu = (saisies: SaisiesDpgf = {}, orphelines = 0) => {
  const { dpgf } = dpgfAvecSaisies(chiffrageEssai(), { saisies });
  return sansEspaces(renderToStaticMarkup(h(TableauDpgf, { dpgf, saisies, orphelines, onSaisir: () => null, onTelecharger: () => {} })));
};

test('présentation : ligne à renseigner affichée « à renseigner », jamais 0 ; ligne chiffrée avec quantité, origine, prix et source', () => {
  const d = construireDpgf(chiffrageEssai());
  const lots = Object.fromEntries(d.lots.map((l) => [l.code, l]));
  const asc = vueLigneDpgf(lots['17']!.lignes[0]!);
  assert.equal(asc.montant, 'à renseigner');
  assert.equal(asc.prixUnitaire, 'à renseigner');
  assert.equal(asc.quantite, 'à renseigner');
  assert.equal(asc.provenancePrix, 'aucun prix connu');
  assert.deepEqual(asc.champs, { prix: true, quantite: true, unite: true });
  assert.equal(asc.valeurPrix, '');
  const voile = vueLigneDpgf(lots['03']!.lignes[0]!);
  assert.equal(voile.quantite, '1 000 m²');
  assert.equal(voile.origineQuantite, 'mesurée sur la maquette');
  assert.equal(voile.prixUnitaire, '300,00 € / m²');
  assert.equal(voile.provenancePrix, 'grille de référence Mimmoza');
  assert.match(voile.sourcePrix, /^Grille de référence Mimmoza/);
  assert.equal(voile.montant, '300 000,00 €');
  assert.deepEqual(voile.champs, { prix: false, quantite: false, unite: false }, 'ligne chiffrée par le modèle : pas de case');
  assert.equal(vueLigneDpgf(lots['03']!.lignes[1]!).origineQuantite, 'estimée (règle dite)');
  const v17 = vueLotDpgf(lots['17']!);
  assert.equal(v17.sousTotal, 'à renseigner');
  assert.equal(v17.resume, '1 ligne dont 1 à renseigner');
  assert.equal(vueLotDpgf(lots['03']!).sousTotal, '400 000,00 €');
  assert.equal(eur2(0.5), '0,50 €');
});

test('présentation : totaux dits « partiels » tant qu’il reste des lignes, puis complets', () => {
  const p = vueTotauxDpgf(construireDpgf(chiffrageEssai()));
  assert.deepEqual(p.lignes.map((l) => l.libelle), ['Total HT (partiel)', 'Aléas et imprévus 3 %', 'Total HT avec aléas (partiel)', 'TVA 20 %', 'Total TTC (partiel)']);
  assert.equal(p.lignes[0]!.montant, '600 000,00 €');
  assert.match(p.alertePartiel!, /^Total partiel : 1 ligne à renseigner n’est pas comptée — le coût réel des travaux est plus élevé/);
  const c = vueTotauxDpgf(dpgfAvecSaisies(chiffrageEssai(), { saisies: COMPLET }).dpgf);
  assert.equal(c.alertePartiel, null);
  assert.deepEqual(c.lignes.map((l) => l.montant), ['645 000,00 €', '19 350,00 €', '664 350,00 €', '132 870,00 €', '797 220,00 €']);
});

test('sélection de lots (maquette) : montant DPGF, « total partiel » si des lignes manquent, lot absent dit', () => {
  const d = construireDpgf(chiffrageEssai());
  assert.equal(selectionDpgf(d, ['03']).texte, 'Sélection : lot 03 — 400 000,00 € HT (montants de la DPGF)');
  assert.equal(selectionDpgf(d, ['03']).partiel, false);
  const s = selectionDpgf(d, ['03', '17']);
  assert.equal(s.montantHT, 400_000);
  assert.equal(s.texte, 'Sélection : lots 03, 17 — 400 000,00 € HT (montants de la DPGF) · total partiel : 1 ligne à renseigner non comptée');
  assert.match(selectionDpgf(d, ['16']).texte, /lot 16 sans ligne dans la DPGF \(non chiffré\)/);
  assert.match(selectionDpgf(d, []).texte, /^Tous les lots — 600 000,00 € HT .* total partiel/);
  assert.equal(selectionDpgf(dpgfAvecSaisies(chiffrageEssai(), { saisies: COMPLET }).dpgf, ['17']).texte, 'Sélection : lot 17 — 45 000,00 € HT (montants de la DPGF)');
});

test('nom du fichier CSV et date du jour', () => {
  assert.equal(nomFichierDpgf('Résidence Les Érables', '2026-12-03'), 'dpgf-residence-les-erables-2026-12-03.csv');
  assert.equal(nomFichierDpgf(null, '2026-12-03'), 'dpgf-projet-2026-12-03.csv');
  assert.equal(nomFichierDpgf('x', 'n/a'), 'dpgf-x-date-inconnue.csv');
  assert.equal(dateDuJour(new Date(2026, 11, 3, 23, 30)), '2026-12-03');
});

test('composant : tableau par lot, ligne à renseigner visible avec ses cases, total partiel, bouton CSV', () => {
  const html = rendu();
  for (const t of ['DPGF détaillée', '17 · ', 'quantité et prix à renseigner', 'aucun ascenseur dans le modèle', 'Total HT (partiel)', 'Total partiel : 1 ligne à renseigner',
    'Télécharger la DPGF (CSV)', '300 000,00 €', 'mesurée sur la maquette', 'Source du prix : Grille de référence Mimmoza', 'Estimation — document non contractuel']) {
    assert.ok(html.includes(t), `absent : ${t}`);
  }
  assert.match(html, /aria-label="Prix unitaire HT pour ascenseur"/, 'case de prix sur la ligne à renseigner');
  assert.match(html, /aria-label="Quantité pour ascenseur"/);
  assert.match(html, /aria-label="Unité pour ascenseur"/);
  assert.match(html, /<em>à renseigner<\/em>/, 'montant de la ligne à renseigner : vide, dit');
  assert.equal((html.match(/aria-label="Prix unitaire HT pour/g) ?? []).length, 1, 'une seule case de prix : les lignes chiffrées par le modèle ne se saisissent pas ici');
  // Lot avec ligne à renseigner déplié, lots complets repliés.
  assert.match(html, /<details class="mzbim__dpgf-lot" open="">\s*<summary><span class="mzbim__dpgf-titre">17 · /);
  assert.match(html, /<details class="mzbim__dpgf-lot"><summary><span class="mzbim__dpgf-titre">03 · /);
  assert.ok(!/conforme/i.test(html), 'jamais « conforme »');
  assert.ok(!/>0,00 €</.test(html), 'aucun montant à 0');
});

test('composant : ligne complétée par vous (modifiable), total complet, saisies orphelines dites', () => {
  const html = rendu(COMPLET, 2);
  assert.ok(html.includes('complétée par vous'));
  assert.ok(html.includes('Prix saisi par l’utilisateur dans la DPGF le 2026-12-03'));
  assert.ok(html.includes('45 000,00 €'));
  assert.ok(html.includes('Total HT</th><th class="n">645 000,00 €'));
  assert.ok(!html.includes('Total partiel'));
  assert.match(html, /value="45000"/);
  assert.ok(html.includes('2 prix saisi(s) pour une version précédente du modèle ne sont plus appliqués'));
});

test('visionneuse : montants par lot tirés de la DPGF — lot non renseigné absent (jamais 0), lot complété avec son montant', () => {
  const m: MaquetteIfc = { schema: 'IFC4', nomFichier: null, application: null, unites: { longueur: 'm', surface: 'm²', volume: 'm³', facteurLongueurM: 1 }, racines: [], niveaux: [], avertissements: [], objets: new Map() };
  const c = chiffrageEssai();
  const partiel = chiffragePourMaquette(construireDpgf(c), c);
  const t1 = tableauLots(m, new Map(), partiel);
  assert.equal(t1.lignes.find((l) => l.lot === '17')!.montantHT, null);
  assert.equal(t1.lignes.find((l) => l.lot === '03')!.montantHT, 400_000);
  const b1 = bandeauSelection(t1, new Set(['03', '17']), partiel, 0);
  assert.equal(b1.totalHT, 400_000);
  assert.deepEqual(b1.lotsNonChiffres, ['17']);
  const complet = chiffragePourMaquette(dpgfAvecSaisies(c, { saisies: COMPLET }).dpgf, c);
  const t2 = tableauLots(m, new Map(), complet);
  assert.equal(t2.lignes.find((l) => l.lot === '17')!.montantHT, 45_000);
  assert.equal(t2.totalHT, 645_000);
  assert.deepEqual(bandeauSelection(t2, new Set(['03', '17']), complet, 0).lotsNonChiffres, []);
});
