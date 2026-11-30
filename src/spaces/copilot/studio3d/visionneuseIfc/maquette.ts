// src/spaces/copilot/studio3d/visionneuseIfc/maquette.ts
//
// BIM-05 — LOGIQUE PURE de la visionneuse sur une `MaquetteIfc` relue :
//   · arborescence spatiale (site → bâtiment → niveaux → éléments, regroupés par classe) ;
//   · lot de travaux de chaque élément, avec sa PROVENANCE dite (classification IFC,
//     Pset_Mimmoza, ligne de quantitatif, chiffrage, ou à défaut déduit de la classe IFC) ;
//   · code Uniformat ; liens élément ↔ lignes du chiffrage (`Pset_Mimmoza.LigneQuantitatif`
//     = id de `LigneQuantitatif`, et en retour `LigneQuantitatif.elements`) ;
//   · résumé par lot ; filtres de visibilité (niveau isolé, classes masquées, lot isolé).
// Aucune valeur inventée : un lot « déduit de la classe IFC » est affiché comme tel.

import { LOTS, type Chiffrage, type CodeLot, type LigneChiffree } from '../../../../lib/bim/contratChiffrage.ts';
import { propriete } from './lectureIfc.ts';
import type { MaquetteIfc, ObjetIfc, ValeurIfc } from './types.ts';

export const CODES_LOTS: ReadonlySet<string> = new Set(LOTS.map((l) => l.code));
export const libelleLot = (code: string): string => LOTS.find((l) => l.code === code)?.libelle ?? `Lot ${code}`;

/* ───────────── Libellés des classes ───────────── */

const LIBELLES_CLASSES: Record<string, string> = {
  IfcProject: 'Projet', IfcSite: 'Site', IfcBuilding: 'Bâtiment', IfcBuildingStorey: 'Niveau', IfcSpace: 'Espaces', IfcZone: 'Zones',
  IfcWall: 'Murs', IfcWallStandardCase: 'Murs', IfcCurtainWall: 'Murs-rideaux', IfcSlab: 'Dalles', IfcRoof: 'Toitures', IfcBeam: 'Poutres',
  IfcColumn: 'Poteaux', IfcFooting: 'Fondations', IfcPile: 'Pieux', IfcDoor: 'Portes', IfcWindow: 'Fenêtres', IfcStair: 'Escaliers',
  IfcStairFlight: 'Volées d’escalier', IfcRamp: 'Rampes', IfcRampFlight: 'Volées de rampe', IfcRailing: 'Garde-corps', IfcCovering: 'Revêtements',
  IfcPlate: 'Plaques', IfcMember: 'Membrures', IfcBuildingElementProxy: 'Éléments divers', IfcFurnishingElement: 'Mobilier', IfcFurniture: 'Mobilier',
  IfcFlowTerminal: 'Terminaux', IfcSanitaryTerminal: 'Appareils sanitaires', IfcPipeSegment: 'Canalisations', IfcPipeFitting: 'Raccords',
  IfcDuctSegment: 'Gaines', IfcDuctFitting: 'Raccords de gaine', IfcAirTerminal: 'Bouches d’air', IfcSpaceHeater: 'Émetteurs de chauffage',
  IfcLightFixture: 'Luminaires', IfcCableSegment: 'Câbles', IfcCableCarrierSegment: 'Chemins de câbles', IfcOutlet: 'Prises', IfcSwitchingDevice: 'Interrupteurs',
  IfcTransportElement: 'Ascenseurs', IfcGeographicElement: 'Éléments paysagers', IfcChimney: 'Cheminées', IfcShadingDevice: 'Protections solaires',
  IfcDistributionControlElement: 'Équipements de régulation', IfcFan: 'Ventilateurs', IfcUnitaryEquipment: 'Équipements CVC', IfcBoiler: 'Chaudières',
  IfcElectricDistributionBoard: 'Tableaux électriques', IfcDistributionChamberElement: 'Regards', IfcDistributionElement: 'Équipements de réseau', IfcFlowSegment: 'Réseaux', IfcFlowFitting: 'Raccords', IfcElementAssembly: 'Assemblages',
};
export const libelleClasse = (classe: string): string => LIBELLES_CLASSES[classe] ?? classe.replace(/^Ifc/, '');

/** Libellé d'un objet dans l'arborescence et le panneau. */
export function libelleObjet(o: ObjetIfc): string {
  const nom = o.nom ?? o.nomLong ?? o.typeObjet;
  if (o.classe === 'IfcBuildingStorey' && o.elevationM !== null) {
    return `${nom ?? 'Niveau'} (${o.elevationM >= 0 ? '+' : ''}${o.elevationM.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m)`;
  }
  return nom ?? `${libelleClasse(o.classe)} #${o.id}`;
}

/* ───────────── Arborescence ───────────── */

export interface NoeudArbre {
  /** Clé stable (« o:<id> » pour un objet, « g:<parent>:<classe> » pour un groupe). */
  readonly cle: string;
  readonly genre: 'objet' | 'groupe';
  readonly libelle: string;
  readonly classe: string;
  /** Objet (genre « objet ») ; null pour un groupe. */
  readonly id: number | null;
  /** Ids de tous les objets à géométrie sous ce nœud (pour isoler / sélectionner). */
  readonly elements: readonly number[];
  readonly enfants: readonly NoeudArbre[];
}

const ORDRE_SPATIAL: Record<string, number> = { IfcProject: 0, IfcSite: 1, IfcBuilding: 2, IfcBuildingStorey: 3, IfcSpace: 9 };

/**
 * Arborescence spatiale : les objets spatiaux sont des nœuds ; sous un nœud spatial, les
 * éléments sont regroupés par classe (« Murs (24) »), sauf s'il n'y a qu'une classe d'un
 * seul élément. Les niveaux sont triés par élévation ; les éléments non rattachés sont à part.
 */
export function arborescence(m: MaquetteIfc): NoeudArbre[] {
  const elevation = (id: number) => m.objets.get(id)?.elevationM ?? 0;
  const construire = (o: ObjetIfc, profondeur: number): NoeudArbre => {
    const enfants = o.enfants.map((e) => m.objets.get(e)).filter((x): x is ObjetIfc => !!x);
    const spatiaux = enfants.filter((e) => e.spatial)
      .sort((a, b) => (ORDRE_SPATIAL[a.classe] ?? 5) - (ORDRE_SPATIAL[b.classe] ?? 5) || elevation(a.id) - elevation(b.id) || a.id - b.id);
    const autres = enfants.filter((e) => !e.spatial);
    const noeudsSpatiaux = profondeur < 32 ? spatiaux.map((e) => construire(e, profondeur + 1)) : [];
    const parClasse = new Map<string, ObjetIfc[]>();
    for (const e of autres) {
      const l = parClasse.get(e.classe);
      if (l) l.push(e); else parClasse.set(e.classe, [e]);
    }
    const groupes: NoeudArbre[] = [];
    for (const [classe, liste] of [...parClasse.entries()].sort((a, b) => libelleClasse(a[0]).localeCompare(libelleClasse(b[0]), 'fr'))) {
      const feuilles = liste.sort((a, b) => libelleObjet(a).localeCompare(libelleObjet(b), 'fr', { numeric: true }) || a.id - b.id)
        .map((e) => (profondeur < 32 ? construire(e, profondeur + 1) : feuille(e)));
      if (o.spatial && !(parClasse.size === 1 && liste.length === 1)) {
        groupes.push({ cle: `g:${o.id}:${classe}`, genre: 'groupe', libelle: `${libelleClasse(classe)} (${liste.length})`, classe, id: null,
          elements: feuilles.flatMap((f) => f.elements), enfants: feuilles });
      } else groupes.push(...feuilles);
    }
    const tousEnfants = [...noeudsSpatiaux, ...groupes];
    return { cle: `o:${o.id}`, genre: 'objet', libelle: libelleObjet(o), classe: o.classe, id: o.id,
      elements: [...(o.aGeometrie ? [o.id] : []), ...tousEnfants.flatMap((n) => n.elements)], enfants: tousEnfants };
  };
  const feuille = (o: ObjetIfc): NoeudArbre => ({ cle: `o:${o.id}`, genre: 'objet', libelle: libelleObjet(o), classe: o.classe, id: o.id, elements: o.aGeometrie ? [o.id] : [], enfants: [] });
  const racines = m.racines.map((r) => m.objets.get(r)).filter((x): x is ObjetIfc => !!x);
  const structurees = racines.filter((r) => r.spatial || r.enfants.length > 0);
  const orphelins = racines.filter((r) => !(r.spatial || r.enfants.length > 0));
  const res = structurees.map((r) => construire(r, 0));
  if (orphelins.length > 0) {
    const feuilles = orphelins.map(feuille);
    res.push({ cle: 'g:orphelins', genre: 'groupe', libelle: `Hors structure (${orphelins.length})`, classe: '', id: null, elements: feuilles.flatMap((f) => f.elements), enfants: feuilles });
  }
  return res;
}

/** Chemin des clés d'ancêtres d'un objet (pour déplier l'arbre jusqu'à la sélection). */
export function cheminVers(arbre: readonly NoeudArbre[], id: number): string[] {
  const cle = `o:${id}`;
  const chercher = (n: NoeudArbre, acc: string[]): string[] | null => {
    if (n.cle === cle) return acc;
    for (const e of n.enfants) {
      const r = chercher(e, [...acc, n.cle]);
      if (r) return r;
    }
    return null;
  };
  for (const r of arbre) {
    const c = chercher(r, []);
    if (c) return c;
  }
  return [];
}

/* ───────────── Lots, Uniformat, liens chiffrage ───────────── */

export type ProvenanceLot = 'classification' | 'pset' | 'ligne-quantitatif' | 'chiffrage' | 'classe-ifc';

export const LIBELLES_PROVENANCE: Record<ProvenanceLot, string> = {
  classification: 'classification IFC',
  pset: 'Pset_Mimmoza.Lot',
  'ligne-quantitatif': 'ligne de quantitatif',
  chiffrage: 'élément cité par le chiffrage',
  'classe-ifc': 'déduit de la classe IFC (indicatif)',
};

export interface LotElement { readonly lot: CodeLot; readonly provenance: ProvenanceLot }

/** Index du chiffrage : lignes par id, et lignes par identifiant d'élément (`LigneQuantitatif.elements`). */
export interface IndexChiffrage {
  readonly parId: ReadonlyMap<string, LigneChiffree>;
  readonly parElement: ReadonlyMap<string, readonly LigneChiffree[]>;
  readonly chiffrage: Chiffrage;
}

export function indexerChiffrage(c: Chiffrage): IndexChiffrage {
  const parId = new Map<string, LigneChiffree>();
  const parElement = new Map<string, LigneChiffree[]>();
  for (const l of c.lignes) {
    parId.set(l.id, l);
    for (const e of l.elements ?? []) {
      const liste = parElement.get(e);
      if (liste) liste.push(l); else parElement.set(e, [l]);
    }
  }
  return { parId, parElement, chiffrage: c };
}

const enTextes = (v: ValeurIfc | undefined): string[] => {
  if (v === undefined || v === null) return [];
  const brut = Array.isArray(v) ? v : [v];
  return brut.flatMap((x) => (x === null ? [] : String(x).split(/\s*[;|\n]\s*|,\s+/))).map((s) => s.trim()).filter((s) => s !== '');
};

/** Ids de `LigneQuantitatif` portés par l'élément (`Pset_Mimmoza.LigneQuantitatif`, une ou plusieurs valeurs). */
export function idsLignesQuantitatif(o: ObjetIfc): string[] {
  return [...new Set(enTextes(propriete(o, 'Pset_Mimmoza', 'LigneQuantitatif')))];
}

/** Identifiants par lesquels le chiffrage peut citer l'élément : SourceId Mimmoza, GlobalId, Tag. */
export function identifiantsElement(o: ObjetIfc): string[] {
  const s = propriete(o, 'Pset_Mimmoza', 'SourceId');
  return [...new Set([...(typeof s === 'string' ? [s] : []), ...(o.globalId ? [o.globalId] : []), ...(o.tag ? [o.tag] : [])])];
}

export interface LienChiffrage {
  readonly ligne: LigneChiffree;
  /** « pset » : l'IFC cite la ligne ; « elements » : la ligne cite l'élément. */
  readonly par: 'pset' | 'elements';
}

export interface LiensElement {
  readonly liens: readonly LienChiffrage[];
  /** Ids cités par l'IFC mais absents du chiffrage fourni (autre version du chiffrage ?). */
  readonly orphelins: readonly string[];
}

export function liensChiffrage(o: ObjetIfc, index: IndexChiffrage | null): LiensElement {
  const ids = idsLignesQuantitatif(o);
  if (!index) return { liens: [], orphelins: ids };
  const liens: LienChiffrage[] = [];
  const vus = new Set<string>();
  const orphelins: string[] = [];
  for (const id of ids) {
    const l = index.parId.get(id);
    if (l) { liens.push({ ligne: l, par: 'pset' }); vus.add(id); } else orphelins.push(id);
  }
  for (const ident of identifiantsElement(o)) {
    for (const l of index.parElement.get(ident) ?? []) {
      if (vus.has(l.id)) continue;
      vus.add(l.id);
      liens.push({ ligne: l, par: 'elements' });
    }
  }
  return { liens, orphelins };
}

const estSystemeLots = (s: string) => /lot|corps\s*d.?[ée]tat|mimmoza|dpgf/i.test(s);
const estUniformat = (s: string) => /uniformat/i.test(s);

/** Lot déduit de la classe IFC (indicatif, affiché comme tel). */
export function lotParClasse(o: ObjetIfc): CodeLot | null {
  const t = (o.typePredefini ?? '').toUpperCase();
  const exterieur = (() => {
    for (const j of o.jeux) { const p = j.proprietes.find((x) => x.nom === 'IsExternal'); if (p) return p.valeur === true; }
    return null;
  })();
  switch (o.classe) {
    case 'IfcFooting': case 'IfcPile': return '02';
    case 'IfcWall': case 'IfcWallStandardCase': case 'IfcColumn': case 'IfcBeam': case 'IfcStair': case 'IfcStairFlight':
    case 'IfcRamp': case 'IfcRampFlight': case 'IfcChimney': return '03';
    case 'IfcSlab': return t === 'ROOF' ? '04' : '03';
    case 'IfcRoof': return '04';
    case 'IfcCurtainWall': return '06';
    case 'IfcWindow': case 'IfcShadingDevice': return '07';
    case 'IfcDoor': return exterieur ? '07' : '10';
    case 'IfcRailing': case 'IfcMember': case 'IfcPlate': return '08';
    case 'IfcCovering':
      if (t === 'ROOFING') return '04';
      if (t === 'CEILING') return '09';
      if (t === 'FLOORING') return '11';
      if (t === 'CLADDING') return '06';
      return null;
    case 'IfcSanitaryTerminal': case 'IfcPipeSegment': case 'IfcPipeFitting': return '14';
    case 'IfcDuctSegment': case 'IfcDuctFitting': case 'IfcAirTerminal': case 'IfcSpaceHeater': case 'IfcFan': case 'IfcUnitaryEquipment': case 'IfcBoiler': return '15';
    case 'IfcLightFixture': case 'IfcCableSegment': case 'IfcCableCarrierSegment': case 'IfcOutlet': case 'IfcSwitchingDevice': case 'IfcElectricDistributionBoard': return '16';
    case 'IfcDistributionChamberElement': return '01';
    case 'IfcTransportElement': return '17';
    case 'IfcGeographicElement': return '18';
    default: return null;
  }
}

const enCodeLot = (s: string | null | undefined): CodeLot | null => {
  if (!s) return null;
  const m = /^(?:lot\s*)?(\d{1,2})\b/i.exec(s.trim());
  if (!m) return null;
  const code = m[1]!.padStart(2, '0');
  return CODES_LOTS.has(code) ? (code as CodeLot) : null;
};

/**
 * Lot de travaux de l'élément, par ordre de priorité : classification IFC « lots » →
 * Pset_Mimmoza.Lot → préfixe de la LigneQuantitatif citée → lot de la ligne du chiffrage
 * qui cite l'élément → classe IFC (indicatif). Null pour les objets spatiaux sans lot.
 */
export function lotDeLElement(o: ObjetIfc, index: IndexChiffrage | null = null): LotElement | null {
  for (const c of o.classifications) {
    if (estSystemeLots(c.systeme)) { const l = enCodeLot(c.code); if (l) return { lot: l, provenance: 'classification' }; }
  }
  const p = propriete(o, 'Pset_Mimmoza', 'Lot');
  const lp = enCodeLot(p === undefined || p === null ? null : String(p));
  if (lp) return { lot: lp, provenance: 'pset' };
  for (const id of idsLignesQuantitatif(o)) {
    const l = index?.parId.get(id)?.lot ?? enCodeLot(id.split('.')[0]);
    if (l) return { lot: l, provenance: 'ligne-quantitatif' };
  }
  if (index) {
    for (const ident of identifiantsElement(o)) {
      const l = index.parElement.get(ident)?.[0];
      if (l) return { lot: l.lot, provenance: 'chiffrage' };
    }
  }
  if (o.spatial) return null;
  const c = lotParClasse(o);
  return c ? { lot: c, provenance: 'classe-ifc' } : null;
}

/** Code Uniformat : classification « Uniformat », sinon celui de la ligne de quantitatif liée. */
export function uniformatDeLElement(o: ObjetIfc, index: IndexChiffrage | null = null): string | null {
  const c = o.classifications.find((x) => estUniformat(x.systeme) && x.code !== '');
  if (c) return c.code;
  for (const id of idsLignesQuantitatif(o)) { const u = index?.parId.get(id)?.uniformat; if (u) return u; }
  return null;
}

/** Calcule une fois le lot de chaque objet (clé : id d'objet). */
export function lotsDesElements(m: MaquetteIfc, index: IndexChiffrage | null = null): Map<number, LotElement> {
  const res = new Map<number, LotElement>();
  for (const o of m.objets.values()) { const l = lotDeLElement(o, index); if (l) res.set(o.id, l); }
  return res;
}

/* ───────────── Résumé par lot ───────────── */

export interface LigneResumeLot {
  readonly lot: CodeLot;
  readonly libelle: string;
  /** Éléments à géométrie rattachés à ce lot. */
  readonly elements: number;
  /** Combien viennent d'une source sûre (classification, Pset, quantitatif, chiffrage) vs déduits de la classe. */
  readonly elementsDeduits: number;
  /** Montant HT du lot dans le chiffrage (TotalLot), null sans chiffrage ou lot absent. */
  readonly montantHT: number | null;
  /** Lignes du chiffrage de ce lot, et combien sont reliées à au moins un élément de la maquette. */
  readonly lignesChiffrage: number;
  readonly lignesReliees: number;
}

export interface ResumeMaquette {
  readonly lots: readonly LigneResumeLot[];
  readonly elementsSansLot: number;
  readonly elementsAvecGeometrie: number;
  /** Lignes du chiffrage citées par au moins un élément (par Pset ou par `elements`). */
  readonly lignesReliees: number;
  readonly lignesChiffrage: number;
  /** Ids de LigneQuantitatif cités par l'IFC et absents du chiffrage. */
  readonly idsOrphelins: readonly string[];
  readonly totalHT: number | null;
}

export function resumerParLot(m: MaquetteIfc, index: IndexChiffrage | null = null, lots: ReadonlyMap<number, LotElement> = lotsDesElements(m, index)): ResumeMaquette {
  const parLot = new Map<string, { elements: number; deduits: number }>();
  let sansLot = 0, avecGeo = 0;
  const reliees = new Set<string>();
  const orphelins = new Set<string>();
  for (const o of m.objets.values()) {
    if (index) {
      const ln = liensChiffrage(o, index);
      for (const l of ln.liens) reliees.add(l.ligne.id);
      for (const id of ln.orphelins) orphelins.add(id);
    } else for (const id of idsLignesQuantitatif(o)) orphelins.add(id);
    if (!o.aGeometrie) continue;
    avecGeo += 1;
    const l = lots.get(o.id);
    if (!l) { sansLot += 1; continue; }
    const e = parLot.get(l.lot) ?? { elements: 0, deduits: 0 };
    e.elements += 1;
    if (l.provenance === 'classe-ifc') e.deduits += 1;
    parLot.set(l.lot, e);
  }
  const c = index?.chiffrage ?? null;
  const res: LigneResumeLot[] = [];
  for (const { code, libelle } of LOTS) {
    const e = parLot.get(code);
    const total = c?.lots.find((t) => t.lot === code) ?? null;
    const lignes = c ? c.lignes.filter((l) => l.lot === code) : [];
    if (!e && !total && lignes.length === 0) continue;
    res.push({ lot: code, libelle, elements: e?.elements ?? 0, elementsDeduits: e?.deduits ?? 0, montantHT: total ? total.montantHT : null,
      lignesChiffrage: lignes.length, lignesReliees: lignes.filter((l) => reliees.has(l.id)).length });
  }
  return { lots: res, elementsSansLot: sansLot, elementsAvecGeometrie: avecGeo, lignesReliees: reliees.size, lignesChiffrage: c?.lignes.length ?? 0,
    idsOrphelins: [...orphelins].sort(), totalHT: c ? c.totalHT : null };
}

/* ───────────── Filtres de visibilité ───────────── */

export interface Filtres {
  /** Niveau isolé (id d'IfcBuildingStorey), ou null pour tous. */
  readonly niveau: number | null;
  /** Classes IFC masquées. */
  readonly classesMasquees: ReadonlySet<string>;
  /** Lot isolé, ou null. « sans-lot » isole les éléments sans lot. */
  readonly lot: CodeLot | 'sans-lot' | null;
  /** Éléments masqués un par un. */
  readonly masques: ReadonlySet<number>;
  /** Isolement explicite (nœud de l'arbre), ou null. */
  readonly isoles: ReadonlySet<number> | null;
}

export const FILTRES_INITIAUX: Filtres = { niveau: null, classesMasquees: new Set(), lot: null, masques: new Set(), isoles: null };

/** Ids des éléments à géométrie visibles sous ces filtres. */
export function elementsVisibles(m: MaquetteIfc, f: Filtres, lots: ReadonlyMap<number, LotElement>): Set<number> {
  const res = new Set<number>();
  for (const o of m.objets.values()) {
    if (!o.aGeometrie) continue;
    if (f.isoles && !f.isoles.has(o.id)) continue;
    if (f.masques.has(o.id)) continue;
    if (f.classesMasquees.has(o.classe)) continue;
    if (f.niveau !== null && o.niveau !== f.niveau) continue;
    if (f.lot !== null) {
      const l = lots.get(o.id);
      if (f.lot === 'sans-lot' ? l !== undefined : l?.lot !== f.lot) continue;
    }
    res.add(o.id);
  }
  return res;
}

/** Classes présentes parmi les éléments à géométrie, avec leur nombre (menu « masquer par classe »). */
export function classesPresentes(m: MaquetteIfc): { classe: string; libelle: string; nombre: number }[] {
  const c = new Map<string, number>();
  for (const o of m.objets.values()) if (o.aGeometrie) c.set(o.classe, (c.get(o.classe) ?? 0) + 1);
  return [...c.entries()].map(([classe, nombre]) => ({ classe, libelle: libelleClasse(classe), nombre }))
    .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
}

/* ───────────── Couleurs ───────────── */

/** Couleur stable d'un lot (teintes réparties, saturation modérée — charte claire). */
export function couleurLot(code: string): readonly [number, number, number] {
  const i = Math.max(0, LOTS.findIndex((l) => l.code === code));
  const teinte = ((i * 137.508) % 360) / 360;
  return hslVersRgb(teinte, 0.55, 0.58);
}
export const COULEUR_SANS_LOT: readonly [number, number, number] = [0.78, 0.78, 0.8];

/** Couleur par défaut d'une classe (vue « matériaux » quand l'IFC n'en porte pas). */
export function couleurClasse(classe: string): readonly [number, number, number] {
  switch (classe) {
    case 'IfcWall': case 'IfcWallStandardCase': return [0.93, 0.92, 0.9];
    case 'IfcSlab': return [0.8, 0.79, 0.77];
    case 'IfcRoof': return [0.62, 0.36, 0.3];
    case 'IfcWindow': return [0.55, 0.72, 0.86];
    case 'IfcDoor': return [0.66, 0.5, 0.36];
    case 'IfcRailing': case 'IfcMember': case 'IfcPlate': return [0.36, 0.38, 0.42];
    case 'IfcStair': case 'IfcStairFlight': return [0.74, 0.72, 0.68];
    case 'IfcSpace': return [0.42, 0.31, 0.88];
    default: return [0.85, 0.84, 0.82];
  }
}

function hslVersRgb(h: number, s: number, l: number): [number, number, number] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}

/* ───────────── Formatage ───────────── */

export function formaterValeur(v: ValeurIfc, unite: string | null = null): string {
  if (v === null) return '—';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'number') return `${v.toLocaleString('fr-FR', { maximumFractionDigits: Math.abs(v) < 10 ? 3 : 2 })}${unite ? ` ${unite}` : ''}`;
  if (Array.isArray(v)) return v.map((x) => formaterValeur(x)).join(' ; ');
  return `${v}${unite ? ` ${unite}` : ''}`;
}

export const euros = (n: number): string => `${Math.round(n).toLocaleString('fr-FR')} € HT`;

/* ───────────── Éléments dérivés / supposés (BIM-03) ───────────── */

export interface Supposition {
  /** Origine déclarée (`Pset_Mimmoza.Origine`) : « derive », « suppose »… */
  readonly origine: string;
  readonly hypothese: string | null;
  /** `Pset_Mimmoza.StatutReseau` ou `Statut` (ex. « à confirmer »), s'il existe. */
  readonly statut: string | null;
}

/** L'élément est-il SUPPOSÉ (semelle dérivée d'une règle, réseau à confirmer) ? null s'il est relevé/modélisé. */
export function supposition(o: ObjetIfc): Supposition | null {
  const origine = propriete(o, 'Pset_Mimmoza', 'Origine');
  const statut = propriete(o, 'Pset_Mimmoza', 'StatutReseau') ?? propriete(o, 'Pset_Mimmoza', 'Statut');
  const h = propriete(o, 'Pset_Mimmoza', 'Hypothese');
  const orig = typeof origine === 'string' ? origine.toLowerCase() : '';
  const st = typeof statut === 'string' ? statut : null;
  if (orig !== 'derive' && orig !== 'suppose' && !(st && /confirmer/i.test(st))) return null;
  return { origine: orig || 'suppose', hypothese: typeof h === 'string' ? h : null, statut: st };
}

/* ───────────── Phase chantier (BIM-06) ───────────── */

/** Élément de la phase chantier (membre d'un groupe dont le nom contient « chantier ») : masqué par défaut. */
export const estPhaseChantier = (o: ObjetIfc): boolean => o.groupes.some((g) => /chantier/i.test(g));

/** Ids des éléments à géométrie de la phase chantier. */
export function elementsPhaseChantier(m: MaquetteIfc): Set<number> {
  const res = new Set<number>();
  for (const o of m.objets.values()) if (o.aGeometrie && estPhaseChantier(o)) res.add(o.id);
  return res;
}
