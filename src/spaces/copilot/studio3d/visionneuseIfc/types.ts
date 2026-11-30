// src/spaces/copilot/studio3d/visionneuseIfc/types.ts
//
// BIM-05 — Données d'une maquette IFC RELUE (forme indépendante de web-ifc) : objets
// spatiaux et éléments, propriétés (Pset_*), quantités (Qto_*), classifications,
// matériaux. Produites par `lectureIfc.ts`, consommées par `maquette.ts` (logique
// pure : arborescence, lots, liens chiffrage, filtres) et par la visionneuse.

/** Valeur nue d'une propriété IFC. */
export type ValeurIfc = string | number | boolean | null | readonly (string | number | boolean | null)[];

export interface ProprieteIfc {
  readonly nom: string;
  readonly valeur: ValeurIfc;
  /** Type de mesure IFC quand il est connu (ex. « IFCLENGTHMEASURE »). */
  readonly mesure: string | null;
  /** Unité affichable déduite des unités du projet (ex. « m », « m² »), sinon null. */
  readonly unite: string | null;
}

export interface JeuProprietes {
  readonly nom: string;
  /** « qto » : IfcElementQuantity (quantités) ; « pset » : jeu de propriétés. */
  readonly genre: 'pset' | 'qto';
  /** Hérité du type de l'objet (IfcRelDefinesByType). */
  readonly depuisType: boolean;
  readonly proprietes: readonly ProprieteIfc[];
}

export interface ClassificationIfc {
  /** Nom du système (IfcClassification.Name), ex. « Lots Mimmoza », « Uniformat II ». */
  readonly systeme: string;
  readonly edition: string | null;
  /** Identification (IFC4) ou ItemReference (IFC2x3), ex. « 03 », « B2010 ». */
  readonly code: string;
  readonly libelle: string | null;
  readonly depuisType: boolean;
}

export interface ObjetIfc {
  /** Numéro d'entité STEP (#n) : clé interne de la visionneuse. */
  readonly id: number;
  /** Classe IFC (ex. « IfcWall »). */
  readonly classe: string;
  readonly globalId: string | null;
  readonly nom: string | null;
  readonly nomLong: string | null;
  readonly description: string | null;
  readonly typeObjet: string | null;
  readonly tag: string | null;
  readonly typePredefini: string | null;
  /** Nom du type d'objet (IfcWallType…), s'il y en a un. */
  readonly nomType: string | null;
  /** Élévation d'un niveau, en mètres (convertie depuis l'unité du projet). */
  readonly elevationM: number | null;
  /** Parent dans l'arborescence (décomposition ou contenance spatiale). */
  readonly parent: number | null;
  readonly enfants: readonly number[];
  /** Niveau (IfcBuildingStorey) qui contient l'objet, directement ou par son parent. */
  readonly niveau: number | null;
  /** Objet de la structure spatiale (projet, site, bâtiment, niveau, espace…). */
  readonly spatial: boolean;
  readonly aGeometrie: boolean;
  readonly jeux: readonly JeuProprietes[];
  readonly classifications: readonly ClassificationIfc[];
  readonly materiaux: readonly string[];
  /** Noms des groupes (IfcGroup, IfcZone… via IfcRelAssignsToGroup) auxquels l'objet appartient, ex. « Phase chantier ». */
  readonly groupes: readonly string[];
}

export interface UnitesIfc {
  /** Libellé de l'unité de longueur du projet (« m », « mm », « cm », « ft »…). */
  readonly longueur: string;
  readonly surface: string;
  readonly volume: string;
  /** Facteur vers le mètre (mm → 0,001). */
  readonly facteurLongueurM: number;
}

export interface NiveauIfc {
  readonly id: number;
  readonly nom: string;
  readonly elevationM: number | null;
}

export interface MaquetteIfc {
  readonly schema: string;
  readonly nomFichier: string | null;
  /** Logiciel d'origine (IfcApplication), s'il est déclaré. */
  readonly application: string | null;
  readonly unites: UnitesIfc;
  readonly objets: ReadonlyMap<number, ObjetIfc>;
  /** Objets sans parent (en principe : IfcProject ; sinon objets non rattachés). */
  readonly racines: readonly number[];
  /** Niveaux triés par élévation croissante. */
  readonly niveaux: readonly NiveauIfc[];
  /** Ce qui n'a pas pu être lu, dit en clair (jamais omis en silence). */
  readonly avertissements: readonly string[];
}
