// BIM-05 — logique pure de la visionneuse sur une maquette construite à la main.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  arborescence, cheminVers, classesPresentes, elementsVisibles, FILTRES_INITIAUX, idsLignesQuantitatif, indexerChiffrage, liensChiffrage,
  lotDeLElement, lotsDesElements, resumerParLot, uniformatDeLElement, formaterValeur, couleurLot, elementsPhaseChantier, supposition,
} from './maquette.ts';
import type { ClassificationIfc, JeuProprietes, MaquetteIfc, ObjetIfc } from './types.ts';
import type { Chiffrage, LigneChiffree } from '../../../../lib/bim/contratChiffrage.ts';

function objet(id: number, classe: string, p: Partial<ObjetIfc> = {}): ObjetIfc {
  return { id, classe, globalId: `G${id}`, nom: null, nomLong: null, description: null, typeObjet: null, tag: null, typePredefini: null, nomType: null,
    elevationM: null, parent: null, enfants: [], niveau: null, spatial: false, aGeometrie: false, jeux: [], classifications: [], materiaux: [], groupes: [], ...p };
}
const pset = (nom: string, props: Record<string, string | number | boolean>, genre: 'pset' | 'qto' = 'pset'): JeuProprietes =>
  ({ nom, genre, depuisType: false, proprietes: Object.entries(props).map(([n, v]) => ({ nom: n, valeur: v, mesure: null, unite: null })) });
const classif = (systeme: string, code: string): ClassificationIfc => ({ systeme, code, edition: null, libelle: null, depuisType: false });

/** Projet 1 → Site 2 → Bâtiment 3 → R+1 (5, +3 m) et RDC (4, 0 m) ; éléments 10.. ; 99 non rattaché. */
function maquette(): MaquetteIfc {
  const o = [
    objet(1, 'IfcProject', { nom: 'Projet', spatial: true, enfants: [2] }),
    objet(2, 'IfcSite', { nom: 'Site', spatial: true, parent: 1, enfants: [3] }),
    objet(3, 'IfcBuilding', { nom: 'Bât. A', spatial: true, parent: 2, enfants: [5, 4] }),
    objet(4, 'IfcBuildingStorey', { nom: 'RDC', spatial: true, parent: 3, elevationM: 0, enfants: [10, 11, 12, 13], niveau: 4 }),
    objet(5, 'IfcBuildingStorey', { nom: 'R+1', spatial: true, parent: 3, elevationM: 3, enfants: [20, 21], niveau: 5 }),
    objet(10, 'IfcWall', { nom: 'Mur 2', parent: 4, niveau: 4, aGeometrie: true, classifications: [classif('Lots Mimmoza', '03'), classif('Uniformat II', 'B2010')],
      jeux: [pset('Pset_Mimmoza', { LigneQuantitatif: '03.voile-ext-20.b1.RDC' }), pset('Qto_WallBaseQuantities', { Length: 12.5 }, 'qto')] }),
    objet(11, 'IfcWall', { nom: 'Mur 10', parent: 4, niveau: 4, aGeometrie: true, jeux: [pset('Pset_Mimmoza', { Lot: 'Lot 9' })] }),
    objet(12, 'IfcDoor', { nom: 'Porte', parent: 4, niveau: 4, aGeometrie: true, tag: 'b1/porte/0', jeux: [pset('Pset_DoorCommon', { IsExternal: true })] }),
    objet(13, 'IfcSpace', { nom: 'Séjour', parent: 4, niveau: 4, spatial: true }),
    objet(20, 'IfcWindow', { nom: 'Fenêtre', parent: 5, niveau: 5, aGeometrie: true, jeux: [pset('Pset_Mimmoza', { LigneQuantitatif: '07.fenetre-pvc.b1 ; 07.absente' })] }),
    objet(21, 'IfcBuildingElementProxy', { nom: 'Objet', parent: 5, niveau: 5, aGeometrie: true }),
    objet(99, 'IfcFurniture', { nom: 'Chaise', aGeometrie: true }),
  ];
  return { schema: 'IFC4', nomFichier: 'essai.ifc', application: null, unites: { longueur: 'm', surface: 'm²', volume: 'm³', facteurLongueurM: 1 },
    objets: new Map(o.map((x) => [x.id, x])), racines: [1, 99], niveaux: [{ id: 4, nom: 'RDC', elevationM: 0 }, { id: 5, nom: 'R+1', elevationM: 3 }], avertissements: [] };
}

const ligne = (id: string, lot: LigneChiffree['lot'], montantHT: number, p: Partial<LigneChiffree> = {}): LigneChiffree => ({ id, lot, ouvrage: 'x', designation: id, unite: 'm2',
  quantite: 1, source: 'mesure', regle: 'r', prixUnitaireHT: montantHT, provenancePrix: 'grille-mimmoza', montantHT, ...p });
function chiffrage(): Chiffrage {
  const lignes = [ligne('03.voile-ext-20.b1.RDC', '03', 30000, { uniformat: 'B2010' }), ligne('07.fenetre-pvc.b1', '07', 9000), ligne('07.porte-entree.b1', '07', 2500, { elements: ['b1/porte/0'] }),
    ligne('16.electricite.b1', '16', 15000)];
  return { format: 'mimmoza-chiffrage', version: 1, niveau: 'dpgf', empreinteModele: 'm', empreinte: 'c', dateValeur: '2026-11', departement: null, coefficientRegional: 1, lignes,
    lots: [{ lot: '03', libelle: 'GO', montantHT: 30000, partMesuree: 1, lignes: 1 }, { lot: '07', libelle: 'ME', montantHT: 11500, partMesuree: 1, lignes: 2 }, { lot: '16', libelle: 'EL', montantHT: 15000, partMesuree: 0, lignes: 1 }],
    totalHT: 56500, aleas: { taux: 0, montantHT: 0 }, totalAvecAleasHT: 56500, tauxTVA: 0.2, totalTTC: 67800, ratios: { parM2SDP: null, parM2SHAB: null, parLogement: null },
    precision: 0.1, hypotheses: [], nonChiffre: [], emisLe: '2026-11-29T00:00:00Z' };
}

test('arborescence : site → bâtiment → niveaux triés par élévation → éléments groupés par classe ; non rattachés à part', () => {
  const a = arborescence(maquette());
  assert.equal(a.length, 2);
  const bat = a[0]!.enfants[0]!.enfants[0]!;
  assert.equal(bat.libelle, 'Bât. A');
  assert.deepEqual(bat.enfants.map((n) => n.id), [4, 5], 'RDC avant R+1');
  assert.equal(bat.enfants[0]!.libelle, 'RDC (+0 m)');
  const rdc = bat.enfants[0]!;
  assert.deepEqual(rdc.enfants.map((n) => n.libelle), ['Séjour', 'Murs (2)', 'Portes (1)'], 'espaces (spatiaux) d’abord, puis groupes par classe');
  assert.deepEqual(rdc.enfants[1]!.enfants.map((n) => n.libelle), ['Mur 2', 'Mur 10'], 'tri naturel');
  assert.deepEqual([...rdc.elements].sort(), [10, 11, 12]);
  assert.equal(a[1]!.libelle, 'Hors structure (1)');
  assert.deepEqual(cheminVers(a, 11), ['o:1', 'o:2', 'o:3', 'o:4', 'g:4:IfcWall']);
});

test('lot de l’élément : classification > Pset_Mimmoza.Lot > LigneQuantitatif > chiffrage > classe IFC (indicatif)', () => {
  const m = maquette();
  const idx = indexerChiffrage(chiffrage());
  const o = (id: number) => m.objets.get(id)!;
  assert.deepEqual(lotDeLElement(o(10)), { lot: '03', provenance: 'classification' });
  assert.deepEqual(lotDeLElement(o(11)), { lot: '09', provenance: 'pset' });
  assert.deepEqual(lotDeLElement(o(20)), { lot: '07', provenance: 'ligne-quantitatif' });
  assert.deepEqual(lotDeLElement(o(12), idx), { lot: '07', provenance: 'chiffrage' });
  assert.deepEqual(lotDeLElement(o(12)), { lot: '07', provenance: 'classe-ifc' }, 'porte extérieure → menuiseries extérieures');
  assert.equal(lotDeLElement(o(21)), null, 'proxy : aucun lot inventé');
  assert.equal(lotDeLElement(o(13)), null, 'espace : pas de lot');
  assert.equal(uniformatDeLElement(o(10)), 'B2010');
  assert.equal(uniformatDeLElement(o(20), idx), null);
});

test('liens élément ↔ lignes du chiffrage (dans les deux sens) et ids orphelins', () => {
  const m = maquette();
  const idx = indexerChiffrage(chiffrage());
  assert.deepEqual(idsLignesQuantitatif(m.objets.get(20)!), ['07.fenetre-pvc.b1', '07.absente']);
  const f = liensChiffrage(m.objets.get(20)!, idx);
  assert.deepEqual(f.liens.map((l) => [l.ligne.id, l.par, l.ligne.montantHT]), [['07.fenetre-pvc.b1', 'pset', 9000]]);
  assert.deepEqual(f.orphelins, ['07.absente']);
  assert.deepEqual(liensChiffrage(m.objets.get(12)!, idx).liens.map((l) => [l.ligne.id, l.par]), [['07.porte-entree.b1', 'elements']]);
  assert.deepEqual(liensChiffrage(m.objets.get(20)!, null), { liens: [], orphelins: ['07.fenetre-pvc.b1', '07.absente'] }, 'sans chiffrage : ids affichés, rien inventé');
});

test('résumé par lot : éléments, part déduite, montants du chiffrage, lignes reliées', () => {
  const m = maquette();
  const idx = indexerChiffrage(chiffrage());
  const r = resumerParLot(m, idx);
  const par = Object.fromEntries(r.lots.map((l) => [l.lot, l]));
  assert.deepEqual(r.lots.map((l) => l.lot), ['03', '07', '09', '16']);
  assert.equal(par['03']!.montantHT, 30000);
  assert.equal(par['03']!.lignesReliees, 1);
  assert.equal(par['07']!.elements, 2);
  assert.equal(par['07']!.lignesChiffrage, 2);
  assert.equal(par['07']!.lignesReliees, 2);
  assert.equal(par['09']!.montantHT, null, 'lot présent dans la maquette mais pas au chiffrage');
  assert.equal(par['16']!.elements, 0, 'lot chiffré sans élément dans la maquette');
  assert.equal(r.elementsSansLot, 2, 'proxy + mobilier');
  assert.equal(r.elementsAvecGeometrie, 6);
  assert.equal(r.lignesReliees, 3);
  assert.deepEqual(r.idsOrphelins, ['07.absente']);
  assert.equal(r.totalHT, 56500);
  const sans = resumerParLot(m);
  assert.equal(sans.totalHT, null);
  assert.ok(sans.lots.every((l) => l.montantHT === null));
});

test('filtres : niveau isolé, classes masquées, lot isolé, sans lot, isolement d’un nœud', () => {
  const m = maquette();
  const lots = lotsDesElements(m, indexerChiffrage(chiffrage()));
  const v = (f: Partial<typeof FILTRES_INITIAUX>) => [...elementsVisibles(m, { ...FILTRES_INITIAUX, ...f }, lots)].sort((a, b) => a - b);
  assert.deepEqual(v({}), [10, 11, 12, 20, 21, 99]);
  assert.deepEqual(v({ niveau: 5 }), [20, 21]);
  assert.deepEqual(v({ classesMasquees: new Set(['IfcWall']) }), [12, 20, 21, 99]);
  assert.deepEqual(v({ lot: '07' }), [12, 20]);
  assert.deepEqual(v({ lot: 'sans-lot' }), [21, 99]);
  assert.deepEqual(v({ isoles: new Set([10, 11]), masques: new Set([11]) }), [10]);
  assert.deepEqual(classesPresentes(m).map((c) => `${c.libelle}:${c.nombre}`), ['Éléments divers:1', 'Fenêtres:1', 'Mobilier:1', 'Murs:2', 'Portes:1']);
});

test('formatage et couleurs stables', () => {
  assert.equal(formaterValeur(12.5, 'm'), '12,5 m');
  assert.equal(formaterValeur(true), 'oui');
  assert.equal(formaterValeur(null), '—');
  assert.deepEqual(couleurLot('03'), couleurLot('03'));
  assert.notDeepEqual(couleurLot('03'), couleurLot('07'));
});

test('BIM-06 : classes des lots sans 3D rangées par défaut, phase chantier repérée, dérivés « à confirmer »', () => {
  const lot = (classe: string) => lotDeLElement(objet(1, classe, { aGeometrie: true }))?.lot ?? null;
  assert.deepEqual(['IfcSanitaryTerminal', 'IfcPipeSegment', 'IfcSpaceHeater', 'IfcAirTerminal', 'IfcFan', 'IfcUnitaryEquipment', 'IfcBoiler', 'IfcDuctSegment',
    'IfcElectricDistributionBoard', 'IfcOutlet', 'IfcLightFixture', 'IfcCableCarrierSegment', 'IfcTransportElement', 'IfcDistributionChamberElement', 'IfcGeographicElement'].map(lot),
  ['14', '14', '15', '15', '15', '15', '15', '15', '16', '16', '16', '16', '17', '01', '18']);
  // Classés par BIM-06 : la classification l'emporte (tuyau enterré → 01 VRD, proxy de chantier → 00).
  const tuyau = objet(2, 'IfcPipeSegment', { aGeometrie: true, classifications: [classif('Lots de travaux Mimmoza', '01')],
    jeux: [pset('Pset_Mimmoza', { Origine: 'derive', Statut: 'à confirmer', Hypothese: 'tracé supposé jusqu’au domaine public' })] });
  assert.equal(lotDeLElement(tuyau)?.lot, '01');
  assert.deepEqual(supposition(tuyau), { origine: 'derive', hypothese: 'tracé supposé jusqu’au domaine public', statut: 'à confirmer' });
  const base = maquette();
  const cabane = objet(50, 'IfcBuildingElementProxy', { aGeometrie: true, groupes: ['Phase chantier'], classifications: [classif('Lots de travaux Mimmoza', '00')] });
  const m = { ...base, objets: new Map([...base.objets, [50, cabane]]), racines: [...base.racines, 50] };
  assert.deepEqual([...elementsPhaseChantier(m)], [50]);
  assert.equal(lotDeLElement(cabane)?.lot, '00');
});
