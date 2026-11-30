// BIM-10 — visionneuse sans limites : unités (mm, pied), éléments hors structure, analyse Worker / repli, protocole,
// coupe par niveau, boîte, accrochage, légende, CSV, performances sur ≈ 40 000 instances (vrai web-ifc si présent).
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyserOctets, lireMessageDuLecteur, tamponsDe, type ApiAnalyseIfc, type ResultatAnalyse } from './analyseIfc.ts';
import { chargerWebIfcNode, octetsDe } from './essaiIfc.aide.test.ts';
import { ifcSynthetique } from './ifcSynthetique.aide.test.ts';
import { bornes, regrouper, type Morceau } from './geometrie.ts';
import { arborescence, indexerChiffrage } from './maquette.ts';
import { accrocherSommet, boiteDepuisParts, csvSelection, hauteursNiveaux, legendeCapture } from './outilsVue.ts';
import type { MaquetteIfc, ObjetIfc } from './types.ts';
import type { Chiffrage } from '../../../../lib/bim/contratChiffrage.ts';

const lib = await chargerWebIfcNode();
const sans = lib ? false : 'web-ifc introuvable (npm i web-ifc@0.0.77, ou WEB_IFC_DIR) : tests de lecture réelle sautés';
const api = () => lib!.api as unknown as ApiAnalyseIfc;
const analyser = async (texte: string, mode: 'flux' | 'lots') => {
  const r = await analyserOctets(api(), octetsDe(texte), { mode, pause: async () => undefined });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r as ResultatAnalyse;
};

test('unités : une maquette en mètres, millimètres ou pieds donne la MÊME géométrie et les mêmes niveaux, en mètres', { skip: sans }, async () => {
  const res: Record<string, ResultatAnalyse> = {};
  for (const u of ['m', 'mm', 'ft'] as const) res[u] = await analyser(ifcSynthetique({ elements: 6, unite: u }), 'lots');
  const b = (u: string) => bornes(res[u]!.morceaux)!;
  for (const u of ['mm', 'ft']) for (const k of [0, 1, 2] as const) {
    assert.ok(Math.abs(b(u).min[k] - b('m').min[k]) < 1e-3 && Math.abs(b(u).max[k] - b('m').max[k]) < 1e-3, `${u} axe ${k}`);
  }
  assert.ok(Math.abs(b('m').max[1] - b('m').min[1] - 6.2) < 1e-3, 'hauteur : 2 niveaux de 3,2 m, blocs de 3 m');
  assert.equal(res.mm!.maquette.unites.longueur, 'mm'); assert.equal(res.mm!.maquette.unites.facteurLongueurM, 0.001);
  assert.equal(res.ft!.maquette.unites.longueur, 'ft'); assert.ok(Math.abs(res.ft!.maquette.unites.facteurLongueurM - 0.3048) < 1e-9);
  for (const u of ['m', 'mm', 'ft']) assert.deepEqual(res[u]!.maquette.niveaux.map((n) => Math.round((n.elevationM ?? 0) * 1000) / 1000), [0, 3.2]);
});

test('hors structure : maillés dans les deux modes, rangés dans le groupe « Hors structure »', { skip: sans }, async () => {
  const texte = ifcSynthetique({ elements: 10, horsStructure: 3 });
  for (const mode of ['flux', 'lots'] as const) {
    const r = await analyser(texte, mode);
    assert.equal(new Set(r.morceaux.map((m) => m.id)).size, 10, mode);
    assert.equal(r.mesures.horsStructure, 3, mode);
    const g = arborescence(r.maquette).find((n) => n.cle === 'g:orphelins');
    assert.equal(g?.libelle, 'Hors structure (3)');
    assert.equal(g?.elements.length, 3);
  }
});

test('coupe par niveau : tranche de chaque niveau dans le repère de la scène', { skip: sans }, async () => {
  const r = await analyser(ifcSynthetique({ elements: 8, niveaux: 3 }), 'flux');
  const t = hauteursNiveaux(r.maquette, r.morceaux);
  assert.deepEqual(t.map((x) => x.nom), ['R+0', 'R+1', 'R+2']);
  assert.ok(Math.abs(t[1]!.basY - t[0]!.basY - 3.2) < 1e-3);
  assert.ok(t[0]!.hautY < t[1]!.basY && t[2]!.hautY > t[2]!.basY);
});

test(`performances : ≈ 40 000 instances, ≈ 3 Mo — analyse, maillage, fusion par matériau`, { skip: sans }, async () => {
  const texte = ifcSynthetique({ elements: 8000, niveaux: 8, remplissage: 112 });
  const octets = octetsDe(texte);
  const r = await analyser(texte, 'flux');
  const t0 = performance.now();
  const groupes = regrouper(r.morceaux);
  const fusionMs = Math.round(performance.now() - t0);
  console.log(`# perf BIM-10 : ${(octets.byteLength / 1e6).toFixed(2)} Mo, ${r.mesures.instances} instances, ${r.mesures.elementsMailles} éléments, ${r.mesures.triangles} triangles ; ouverture ${r.mesures.ouvertureMs} ms, géométrie ${r.mesures.geometrieMs} ms, structure ${r.mesures.structureMs} ms, fusion ${fusionMs} ms → ${groupes.length} maillage(s)`);
  assert.ok(r.mesures.instances >= 40_000);
  assert.ok(octets.byteLength >= 2.9e6, 'fichier d’environ 3 Mo');
  assert.equal(r.mesures.elementsMailles, 8000);
  assert.ok(groupes.length <= 4, 'fusion par couleur/matériau : une poignée d’appels de dessin');
  const lots = await analyser(texte, 'lots');
  console.log(`# perf BIM-10 (repli fil principal, par lots) : ouverture ${lots.mesures.ouvertureMs} ms, géométrie ${lots.mesures.geometrieMs} ms, structure ${lots.mesures.structureMs} ms`);
});

test('protocole du Worker : messages lus sans confiance, tampons transférables', () => {
  assert.deepEqual(lireMessageDuLecteur({ type: 'progression', part: 1.7, etape: 'geometrie' }), { type: 'progression', part: 1, etape: 'geometrie' });
  assert.equal(lireMessageDuLecteur({ type: 'progression', part: 0.5, etape: 'pirate' }), null);
  assert.equal(lireMessageDuLecteur({ type: 'ok', maquette: {}, morceaux: [] }), null);
  assert.equal(lireMessageDuLecteur(null), null);
  assert.deepEqual(lireMessageDuLecteur({ type: 'repli', raison: 'x' }), { type: 'repli', raison: 'x' });
  const m: Morceau = { id: 1, couleur: [1, 1, 1, 1], positions: new Float32Array(9), normales: new Float32Array(9), indices: new Uint32Array(3) };
  assert.equal(tamponsDe([m]).length, 3);
});

const objet = (id: number, o: Partial<ObjetIfc>): ObjetIfc => ({
  id, classe: 'IfcWall', globalId: `G${id}`, nom: `Mur ${id}`, nomLong: null, description: null, typeObjet: null, tag: null, typePredefini: null, nomType: null,
  elevationM: null, parent: null, enfants: [], niveau: null, spatial: false, aGeometrie: true, jeux: [], classifications: [], materiaux: [], groupes: [], ...o,
});

test('accrochage, boîte de coupe, légende de la capture, CSV de la sélection', () => {
  const m: Morceau = { id: 7, couleur: [1, 1, 1, 1], positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]), normales: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };
  assert.deepEqual(accrocherSommet([m], [0.98, 0.03, 0], 0.1), { point: [1, 0, 0], accroche: true });
  assert.deepEqual(accrocherSommet([m], [0.5, 0.5, 0], 0.1), { point: [0.5, 0.5, 0], accroche: false });
  assert.deepEqual(boiteDepuisParts({ min: [0, 0, 0], max: [10, 20, 30] }, { x: [0.8, 0.2], y: [0, 0.5], z: [0, 1] }), { min: [2, 0, 0], max: [8, 10, 30] });
  const t = { lignes: [
    { lot: '03' as const, libelle: 'Gros œuvre', montantHT: 100_000, part: 0.5, elements: 1, elementsSupposes: 0, avec3d: true },
    { lot: '00' as const, libelle: 'Installation', montantHT: 20_000, part: 0.1, elements: 0, elementsSupposes: 0, avec3d: false },
  ], nonClasses: 0, totalHT: 200_000 };
  const l = legendeCapture(t, new Set(['03', '00']), () => [1, 0, 0], 'Essai');
  assert.equal(l.lignes.length, 2); assert.match(l.lignes[1]!.texte, /sans 3D/); assert.match(l.pied!, /Sélection : 120\s000 € HT sur 200\s000 € HT/);
  const niveau = objet(2, { classe: 'IfcBuildingStorey', nom: 'R+1', spatial: true, aGeometrie: false });
  const mur = objet(7, { niveau: 2, nom: 'Mur; "façade"', jeux: [{ nom: 'Pset_Mimmoza', genre: 'pset', depuisType: false, proprietes: [{ nom: 'LigneQuantitatif', valeur: '03.voile', mesure: null, unite: null }] }] });
  const maquette: MaquetteIfc = { schema: 'IFC4', nomFichier: 'e.ifc', application: null, unites: { longueur: 'm', surface: 'm²', volume: 'm³', facteurLongueurM: 1 }, objets: new Map([[2, niveau], [7, mur], [8, objet(8, {})]]), racines: [2], niveaux: [], avertissements: [] };
  const chiffrage = { lignes: [{ id: '03.voile', lot: '03', ouvrage: 'voile', designation: 'Voile béton', unite: 'm2', quantite: 12.5, source: 'mesure', regle: '', prixUnitaireHT: 150, provenancePrix: 'grille-mimmoza', montantHT: 1875 }],
    lots: [{ lot: '00', libelle: 'Installation', montantHT: 20_000, partMesuree: 0, lignes: 0 }] } as unknown as Chiffrage;
  const csv = csvSelection(maquette, [8, 7, 7], new Map([[7, { lot: '03', provenance: 'pset' }]]), indexerChiffrage(chiffrage), ['00']);
  const lignes = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
  assert.equal(lignes.length, 4);
  assert.match(lignes[1]!, /^G7;Murs;"Mur; ""façade""";R\+1;03;Gros œuvre – Maçonnerie;.*;03\.voile;Voile béton;12,5;m2;150;1875;cité par l’IFC$/);
  assert.match(lignes[2]!, /^G8;Murs;Mur 8;Hors structure;;/);
  assert.match(lignes[3]!, /^;;;;00;Installation de chantier;montant seul \(sans 3D\);;;;;;20000;$/);
});
