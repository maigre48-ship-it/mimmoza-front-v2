// BIM-05 — lots choisis en surbrillance + montants (logique pure).
import assert from 'node:assert/strict';
import test from 'node:test';
import { bandeauSelection, cochesInitiales, NON_CLASSE, surbrillance, tableauLots } from './selectionLots.ts';
import type { LotElement } from './maquette.ts';
import type { MaquetteIfc, ObjetIfc } from './types.ts';
import type { Chiffrage } from '../../../../lib/bim/contratChiffrage.ts';

const o = (id: number, classe: string, aGeometrie = true): ObjetIfc => ({ id, classe, globalId: null, nom: null, nomLong: null, description: null, typeObjet: null, tag: null,
  typePredefini: null, nomType: null, elevationM: null, parent: null, enfants: [], niveau: null, spatial: classe === 'IfcSpace', aGeometrie, jeux: [], classifications: [], materiaux: [], groupes: [] });
const m: MaquetteIfc = { schema: 'IFC4', nomFichier: null, application: null, unites: { longueur: 'm', surface: 'm²', volume: 'm³', facteurLongueurM: 1 }, racines: [], niveaux: [], avertissements: [],
  objets: new Map([o(1, 'IfcWall'), o(2, 'IfcWall'), o(3, 'IfcWindow'), o(4, 'IfcBuildingElementProxy'), o(5, 'IfcSpace'), o(6, 'IfcSlab')].map((x) => [x.id, x])) };
const lots = new Map<number, LotElement>([[1, { lot: '03', provenance: 'classification' }], [2, { lot: '03', provenance: 'classe-ifc' }], [3, { lot: '07', provenance: 'ligne-quantitatif' }],
  [6, { lot: '03', provenance: 'classe-ifc' }]]);
const c = (): Chiffrage => ({ format: 'mimmoza-chiffrage', version: 1, niveau: 'lot', empreinteModele: 'm', empreinte: 'c', dateValeur: '2026-11', departement: null, coefficientRegional: 1, lignes: [],
  lots: [{ lot: '00', libelle: 'IC', montantHT: 20000, partMesuree: 0, lignes: 1 }, { lot: '03', libelle: 'GO', montantHT: 500000, partMesuree: 0.8, lignes: 3 },
    { lot: '07', libelle: 'ME', montantHT: 120000, partMesuree: 1, lignes: 2 }, { lot: '14', libelle: 'PL', montantHT: 360000, partMesuree: 0, lignes: 1 }],
  totalHT: 1000000, aleas: { taux: 0.05, montantHT: 50000 }, totalAvecAleasHT: 1050000, tauxTVA: 0.2, totalTTC: 1260000,
  ratios: { parM2SDP: 1600, parM2SHAB: null, parLogement: null }, precision: 0.15, hypotheses: [], nonChiffre: [], emisLe: '2026-11-29T00:00:00Z' });

test('tableau des 19 lots : montant, part, éléments 3D (dont supposés), lots sans 3D, non classés', () => {
  const t = tableauLots(m, lots, c());
  assert.equal(t.lignes.length, 19);
  const l = (code: string) => t.lignes.find((x) => x.lot === code)!;
  assert.deepEqual([l('03').montantHT, l('03').part, l('03').elements, l('03').elementsSupposes, l('03').avec3d], [500000, 0.5, 3, 2, true]);
  assert.deepEqual([l('00').montantHT, l('00').avec3d], [20000, false], 'installation de chantier : montant sans 3D');
  assert.deepEqual([l('16').montantHT, l('16').part, l('16').avec3d], [null, null, false], 'lot non chiffré : null, pas 0');
  assert.equal(t.nonClasses, 1, 'le proxy sans lot est compté ; l’espace ne l’est pas');
  const sans = tableauLots(m, lots, null);
  assert.ok(sans.lignes.every((x) => x.montantHT === null) && sans.totalHT === null);
});

test('sélection → éléments surlignés (multi-lots, non classé), rien sans sélection', () => {
  assert.equal(surbrillance(m, lots, new Set()).surlignes.size, 0);
  const s = surbrillance(m, lots, new Set(['03', '07']));
  assert.deepEqual([...s.surlignes].sort(), [1, 2, 3, 6]);
  assert.equal(s.lotDe.get(3), '07');
  const n = surbrillance(m, lots, new Set([NON_CLASSE]));
  assert.deepEqual([...n.surlignes], [4]);
});

test('bandeau : somme HT/TTC, part, €/m² SDP au prorata, précision, lots sans 3D et non chiffrés dits', () => {
  const t = tableauLots(m, lots, c());
  const b = bandeauSelection(t, new Set(['03', '14', '16']), c(), 3);
  assert.equal(b.totalHT, 860000);
  assert.equal(b.totalTTC, 1032000);
  assert.equal(b.part, 0.86);
  assert.equal(b.parM2SDP, 1376);
  assert.equal(b.precision, 0.15);
  assert.deepEqual(b.lotsSans3d, ['14', '16']);
  assert.deepEqual(b.lotsNonChiffres, ['16']);
  const sans = bandeauSelection(tableauLots(m, lots, null), new Set(['03']), null, 3);
  assert.deepEqual([sans.totalHT, sans.totalTTC, sans.part, sans.parM2SDP], [null, null, null, null]);
});

test('lotsInitiaux : codes du contrat seulement', () => {
  assert.deepEqual([...cochesInitiales(['03', '99', 'x', '14', NON_CLASSE])], ['03', '14', NON_CLASSE]);
  assert.equal(cochesInitiales(undefined).size, 0);
});

test('BIM-06 : un lot coché qui a des éléments dérivés n’est plus « sans représentation 3D » ; dérivés comptés supposés', () => {
  const derive = { ...o(7, 'IfcSanitaryTerminal'), jeux: [{ nom: 'Pset_Mimmoza', genre: 'pset' as const, depuisType: false, proprietes: [{ nom: 'Origine', valeur: 'derive', mesure: null, unite: null }] }] };
  const m2: MaquetteIfc = { ...m, objets: new Map([...m.objets, [7, derive]]) };
  const l2 = new Map([...lots, [7, { lot: '14', provenance: 'classification' } as LotElement]]);
  const t = tableauLots(m2, l2, c());
  const p = t.lignes.find((x) => x.lot === '14')!;
  assert.deepEqual([p.avec3d, p.elements, p.elementsSupposes], [true, 1, 1]);
  assert.deepEqual(bandeauSelection(t, new Set(['14', '00']), c(), 1).lotsSans3d, ['00'], 'reste dit pour le lot qui n’a toujours pas de 3D');
});
