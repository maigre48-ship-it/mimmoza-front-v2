// BIM-05 — lecture d'un VRAI IFC (export IFC 4 du Studio) par le vrai web-ifc.
import assert from 'node:assert/strict';
import test from 'node:test';
import { idsElementsRattaches, lireMaquette, propriete, type ApiLectureIfc, type ApiReperageIfc } from './lectureIfc.ts';
import { extraireMorceaux, regrouper, bornes, type ApiGeometrieIfc } from './geometrie.ts';
import { arborescence, indexerChiffrage, liensChiffrage, lotDeLElement, lotsDesElements, resumerParLot, uniformatDeLElement, elementsVisibles, FILTRES_INITIAUX } from './maquette.ts';
import { diagnostiquerIfc } from './diagnostic.ts';
import { chargerWebIfcNode, enrichirCommeBim03, maquetteStudio, maquetteStudioBim03, octetsDe } from './essaiIfc.aide.test.ts';
import { bandeauSelection, surbrillance, tableauLots } from './selectionLots.ts';
import { supposition } from './maquette.ts';
import type { Chiffrage, LigneChiffree } from '../../../../lib/bim/contratChiffrage.ts';

const lib = await chargerWebIfcNode();
const sans = lib ? false : 'web-ifc introuvable (npm i web-ifc@0.0.77, ou WEB_IFC_DIR) : tests de lecture réelle sautés';

async function ouvrir(texte: string) {
  const api = lib!.api;
  const octets = octetsDe(texte);
  const d = diagnostiquerIfc(octets);
  assert.equal(d.ok, true);
  const id = api.OpenModel(octets, { COORDINATE_TO_ORIGIN: true });
  try {
    // Même chemin que le navigateur : éléments rattachés maillés par lots, avec progression.
    const ids = idsElementsRattaches(api as unknown as ApiReperageIfc, id);
    assert.ok(ids.length > 0);
    let pas = 0;
    const morceaux = await extraireMorceaux(api as unknown as ApiGeometrieIfc, id, { ids, tailleLot: 100, progression: () => { pas += 1; }, pause: async () => {} });
    assert.ok(pas >= 3, 'progression par lots');
    const tous = new Set<number>();
    (api as unknown as ApiGeometrieIfc).StreamAllMeshes(id, (x) => { tous.add(x.expressID); });
    const m = lireMaquette(api as unknown as ApiLectureIfc, id, { nomFichier: 'essai.ifc', idsAvecGeometrie: morceaux.map((x) => x.id) });
    // Les lots maillent tout ce que maille StreamAllMeshes, plus les volumes des espaces (IfcSpace, masqués par défaut).
    const parLots = new Set(morceaux.map((x) => x.id));
    assert.ok([...tous].every((x) => parLots.has(x)));
    assert.ok([...parLots].filter((x) => !tous.has(x)).every((x) => m.objets.get(x)?.classe === 'IfcSpace'));
    return { m, morceaux };
  } finally {
    api.CloseModel(id);
  }
}

test('IFC du Studio : schéma, unités, arborescence projet → site → bâtiment → niveaux → éléments', { skip: sans }, async () => {
  const { m, morceaux } = await ouvrir(maquetteStudio());
  assert.equal(m.schema, 'IFC4');
  assert.equal(m.unites.longueur, 'm');
  assert.equal(m.niveaux.length, 3);
  assert.ok(m.niveaux.every((n, i) => i === 0 || (n.elevationM ?? 0) > (m.niveaux[i - 1]!.elevationM ?? 0)), 'niveaux triés par élévation');
  const arbre = arborescence(m);
  assert.equal(arbre[0]!.classe, 'IfcProject');
  const site = arbre[0]!.enfants[0]!;
  assert.equal(site.classe, 'IfcSite');
  const bat = site.enfants.find((n) => n.classe === 'IfcBuilding')!;
  assert.ok(bat, 'bâtiment sous le site');
  const niveaux = bat.enfants.filter((n) => n.classe === 'IfcBuildingStorey');
  assert.equal(niveaux.length, 3);
  const murs = niveaux[0]!.enfants.find((n) => n.genre === 'groupe' && n.classe === 'IfcWall');
  assert.ok(murs && murs.enfants.length > 10, 'murs regroupés sous le rez-de-chaussée');
  // Tous les éléments maillés sont dans l'arbre, aucun « non rattaché ».
  const avecGeo = new Set(morceaux.map((x) => x.id));
  assert.equal(new Set(arbre[0]!.elements).size, avecGeo.size);
  assert.ok(!arbre.some((n) => n.cle === 'g:orphelins'));
  console.log(`  ${m.objets.size} objets, ${avecGeo.size} éléments maillés, ${morceaux.length} morceaux, groupes de couleur : ${regrouper(morceaux).length}`);
});

test('IFC du Studio : Psets, Qto, matériaux, niveau de chaque élément', { skip: sans }, async () => {
  const { m } = await ouvrir(maquetteStudio());
  const mur = [...m.objets.values()].find((o) => o.classe === 'IfcWall')!;
  assert.ok(mur.niveau !== null);
  const qto = mur.jeux.find((j) => j.genre === 'qto');
  assert.ok(qto, 'Qto_WallBaseQuantities lu');
  const l = qto!.proprietes.find((p) => /Length|Longueur/i.test(p.nom));
  assert.ok(l && typeof l.valeur === 'number' && l.valeur > 0, 'longueur numérique');
  assert.equal(l!.unite, 'm');
  assert.ok(mur.jeux.some((j) => j.genre === 'pset' && j.nom === 'Pset_WallCommon'));
  assert.ok([...m.objets.values()].some((o) => typeof propriete(o, 'Pset_Mimmoza', 'SourceId') === 'string'), 'Pset_Mimmoza.SourceId lu');
  assert.ok(mur.tag, 'Tag lu (identifiant Studio)');
  const fen = [...m.objets.values()].find((o) => o.classe === 'IfcWindow')!;
  const qf = fen.jeux.find((j) => j.nom === 'Qto_WindowBaseQuantities')!;
  assert.equal(qf.proprietes.find((p) => p.nom === 'Width')?.valeur, 1.8);
  assert.ok([...m.objets.values()].some((o) => o.materiaux.length > 0), 'matériaux lus');
});

test('IFC enrichi (forme BIM-03) : classifications lot + Uniformat, liens LigneQuantitatif ↔ chiffrage, résumé', { skip: sans }, async () => {
  const e = enrichirCommeBim03(maquetteStudio());
  const { m, morceaux } = await ouvrir(e.texte);
  const mur = m.objets.get(e.murs[0]!)!;
  const fen = m.objets.get(e.fenetre)!;
  assert.deepEqual(lotDeLElement(mur), { lot: '03', provenance: 'classification' });
  assert.equal(uniformatDeLElement(mur), 'B2010');
  assert.deepEqual(lotDeLElement(fen), { lot: '07', provenance: 'classification' });
  assert.deepEqual(m.objets.get(e.murs[1]!)!.groupes, ['Phase chantier'], 'IfcGroup « Phase chantier » lu (BIM-06)');
  const ligne = (id: string, lot: '03' | '07', montant: number, elements?: string[]): LigneChiffree => ({ id, lot, ouvrage: id.split('.')[1]!, designation: id,
    unite: 'm2', quantite: 10, source: 'mesure', regle: 'essai', prixUnitaireHT: montant / 10, provenancePrix: 'grille-mimmoza', montantHT: montant, ...(elements ? { elements } : {}) });
  const autreFen = [...m.objets.values()].find((o) => o.classe === 'IfcWindow' && o.id !== fen.id)!;
  const chiffrage: Chiffrage = {
    format: 'mimmoza-chiffrage', version: 1, niveau: 'dpgf', empreinteModele: 'e', empreinte: 'c', dateValeur: '2026-11', departement: '69', coefficientRegional: 1,
    lignes: [ligne('03.voile-ext-20.b1.R0', '03', 12000), ligne('07.fenetre-pvc.b1', '07', 8000, [autreFen.tag!])],
    lots: [{ lot: '03', libelle: 'Gros œuvre – Maçonnerie', montantHT: 12000, partMesuree: 1, lignes: 1 }, { lot: '07', libelle: 'Menuiseries extérieures – Fermetures', montantHT: 8000, partMesuree: 1, lignes: 1 }],
    totalHT: 20000, aleas: { taux: 0.05, montantHT: 1000 }, totalAvecAleasHT: 21000, tauxTVA: 0.2, totalTTC: 25200, ratios: { parM2SDP: null, parM2SHAB: null, parLogement: null },
    precision: 0.1, hypotheses: [], nonChiffre: [], emisLe: '2026-11-29T12:00:00Z',
  };
  const idx = indexerChiffrage(chiffrage);
  const lm = liensChiffrage(mur, idx);
  assert.deepEqual(lm.liens.map((x) => [x.ligne.id, x.par]), [['03.voile-ext-20.b1.R0', 'pset']]);
  const lf = liensChiffrage(fen, idx);
  assert.deepEqual(lf.liens.map((x) => x.ligne.id), ['07.fenetre-pvc.b1']);
  assert.deepEqual(lf.orphelins, ['07.ligne-absente']);
  // Lien inverse : la ligne cite l'élément par son Tag.
  assert.deepEqual(liensChiffrage(autreFen, idx).liens.map((x) => [x.ligne.id, x.par]), [['07.fenetre-pvc.b1', 'elements']]);
  const lots = lotsDesElements(m, idx);
  const r = resumerParLot(m, idx, lots);
  const r03 = r.lots.find((x) => x.lot === '03')!;
  assert.equal(r03.montantHT, 12000);
  assert.equal(r03.lignesReliees, 1);
  assert.ok(r03.elements > 100);
  assert.ok(r03.elementsDeduits === r03.elements - 2, 'seuls les 2 murs classés ne sont pas « déduits »');
  assert.equal(r.lignesReliees, 2);
  assert.deepEqual(r.idsOrphelins, ['07.ligne-absente']);
  assert.equal(r.elementsAvecGeometrie, new Set(morceaux.map((x) => x.id)).size);
  // Isoler le lot 07 → fenêtres (+ portes extérieures éventuelles), pas de murs.
  const vis = elementsVisibles(m, { ...FILTRES_INITIAUX, lot: '07' }, lots);
  assert.ok(vis.has(fen.id) && !vis.has(mur.id));
  const b = bornes(morceaux, (id) => vis.has(id))!;
  assert.ok(b.max[0] > b.min[0]);
});

test('IFC RÉEL après BIM-03 (export Studio) : lots par classification, LigneQuantitatif, semelles supposées, surbrillance + montants', { skip: sans }, async () => {
  const { texte, lignes } = maquetteStudioBim03();
  const { m } = await ouvrir(texte);
  const montants: Record<string, number> = { '03': 300000, '06': 80000, '02': 45000, '07': 60000, '00': 15000 };
  const lc = lignes.map((l): LigneChiffree => ({ ...(l as unknown as LigneChiffree), prixUnitaireHT: montants[l.lot]! / l.quantite, provenancePrix: 'grille-mimmoza', montantHT: montants[l.lot]! }));
  const total = Object.values(montants).reduce((a, b) => a + b, 0);
  const chiffrage: Chiffrage = {
    format: 'mimmoza-chiffrage', version: 1, niveau: 'lot', empreinteModele: 'essai-bim05', empreinte: 'c', dateValeur: '2026-11', departement: null, coefficientRegional: 1, lignes: lc,
    lots: Object.entries(montants).map(([lot, montantHT]) => ({ lot: lot as LigneChiffree['lot'], libelle: lot, montantHT, partMesuree: 0.5, lignes: 1 })),
    totalHT: total, aleas: { taux: 0, montantHT: 0 }, totalAvecAleasHT: total, tauxTVA: 0.2, totalTTC: total * 1.2, ratios: { parM2SDP: 1500, parM2SHAB: null, parLogement: null },
    precision: 0.15, hypotheses: [], nonChiffre: [], emisLe: '2026-11-29T00:00:00Z',
  };
  const idx = indexerChiffrage(chiffrage);
  const lots = lotsDesElements(m, idx);
  const tous = [...m.objets.values()].filter((o) => o.aGeometrie && o.classe !== 'IfcSpace');
  const parProv = new Map<string, number>();
  for (const o of tous) { const p = lots.get(o.id)?.provenance ?? 'aucun'; parProv.set(p, (parProv.get(p) ?? 0) + 1); }
  console.log('  provenances des lots :', JSON.stringify(Object.fromEntries(parProv)));
  assert.ok((parProv.get('classification') ?? 0) >= tous.length - 5, 'presque tout est classé par BIM-03');
  const semelles = tous.filter((o) => o.classe === 'IfcFooting');
  assert.equal(semelles.length, 4);
  for (const s of semelles) {
    assert.equal(lots.get(s.id)?.lot, '02');
    assert.equal(supposition(s)?.origine, 'derive');
    assert.ok(supposition(s)?.hypothese, 'hypothèse dite');
    assert.ok(liensChiffrage(s, idx).liens.some((l) => l.ligne.lot === '02'));
  }
  const mur = tous.find((o) => o.classe === 'IfcWall' && lots.get(o.id)?.lot === '03' && liensChiffrage(o, idx).liens.length >= 2);
  assert.ok(mur, 'un mur de façade relié à ses lignes 03 et 06 (« ; »)');
  assert.ok(uniformatDeLElement(mur!)?.startsWith('B20'));
  const t = tableauLots(m, lots, chiffrage);
  assert.equal(t.lignes.find((l) => l.lot === '02')!.elementsSupposes, 4);
  assert.equal(t.lignes.find((l) => l.lot === '00')!.avec3d, false);
  const coches = new Set(['02', '00'] as const);
  const sb = surbrillance(m, lots, coches);
  assert.equal(sb.surlignes.size, 4);
  const b = bandeauSelection(t, coches, chiffrage, sb.surlignes.size);
  assert.equal(b.totalHT, 60000);
  assert.deepEqual(b.lotsSans3d, ['00']);
  assert.equal(b.parM2SDP, 1500 * 60000 / total);
  assert.deepEqual(resumerParLot(m, idx, lots).idsOrphelins, []);
});
