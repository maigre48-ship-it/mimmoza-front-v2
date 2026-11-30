// Aide des tests BIM-10 (pas un test ; nommé « .test.ts » pour rester hors du tsconfig de l'application).
// Fabrique un IFC 4 SYNTHÉTIQUE : une grille de blocs extrudés (IfcBuildingElementProxy), dans l'unité voulue
// (mètre, millimètre, pied par IfcConversionBasedUnit), avec un nombre choisi d'éléments NON rattachés à la structure
// spatiale. 5 instances STEP par élément : 8 000 éléments ≈ 40 000 instances (essai de performance).

export type UniteSynthetique = 'm' | 'mm' | 'ft';
export interface OptionsIfcSynthetique {
  readonly elements: number;
  readonly unite?: UniteSynthetique;
  /** Les N derniers éléments ne sont rattachés à aucun niveau (ni contenance, ni décomposition). */
  readonly horsStructure?: number;
  /** Dimensions d'un bloc EN MÈTRES (converties dans l'unité du fichier). */
  readonly bloc?: readonly [number, number, number];
  /** Pas de la grille en mètres. */
  readonly pas?: number;
  readonly niveaux?: number;
  /** Caractères ajoutés à la Description de chaque élément (taille du fichier). */
  readonly remplissage?: number;
}

const FACTEUR: Record<UniteSynthetique, number> = { m: 1, mm: 0.001, ft: 0.3048 };
const nb = (x: number): string => { const t = String(Math.round(x * 1e6) / 1e6); return t.includes('.') || t.includes('e') ? t : `${t}.`; };

export function ifcSynthetique(o: OptionsIfcSynthetique): string {
  const unite = o.unite ?? 'm';
  const k = 1 / FACTEUR[unite];
  const [lx, ly, lz] = o.bloc ?? [4, 0.2, 3];
  const pas = (o.pas ?? 6) * k;
  const niveaux = Math.max(1, o.niveaux ?? 2);
  const hNiveau = 3.2 * k;
  const l: string[] = [];
  let n = 0;
  const e = (texte: string): number => { n += 1; l.push(`#${n}=${texte};`); return n; };
  let g = 0;
  const guid = (): string => `2Bim10Synth${String(g++).padStart(11, '0')}`;
  const org = e("IFCORGANIZATION($,'Mimmoza',$,$,$)");
  const app = e(`IFCAPPLICATION(#${org},'1','Essai BIM-10','essai')`);
  const pers = e("IFCPERSON($,'Essai',$,$,$,$,$,$)");
  const po = e(`IFCPERSONANDORGANIZATION(#${pers},#${org},$)`);
  const oh = e(`IFCOWNERHISTORY(#${po},#${app},$,.NOCHANGE.,$,$,$,0)`);
  const p0 = e('IFCCARTESIANPOINT((0.,0.,0.))');
  const dz = e('IFCDIRECTION((0.,0.,1.))');
  const dx = e('IFCDIRECTION((1.,0.,0.))');
  const axe = e(`IFCAXIS2PLACEMENT3D(#${p0},#${dz},#${dx})`);
  const ctx = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#${axe},$)`);
  let uLong: number;
  if (unite === 'ft') {
    const si = e('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
    const dim = e('IFCDIMENSIONALEXPONENTS(1,0,0,0,0,0,0)');
    const mu = e(`IFCMEASUREWITHUNIT(IFCRATIOMEASURE(0.3048),#${si})`);
    uLong = e(`IFCCONVERSIONBASEDUNIT(#${dim},.LENGTHUNIT.,'FOOT',#${mu})`);
  } else uLong = e(`IFCSIUNIT(*,.LENGTHUNIT.,${unite === 'mm' ? '.MILLI.' : '$'},.METRE.)`);
  const uAire = e('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)');
  const uAngle = e('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)');
  const ua = e(`IFCUNITASSIGNMENT((#${uLong},#${uAire},#${uAngle}))`);
  const projet = e(`IFCPROJECT('${guid()}',#${oh},'Essai BIM-10',$,$,$,$,(#${ctx}),#${ua})`);
  const plSite = e(`IFCLOCALPLACEMENT($,#${axe})`);
  const site = e(`IFCSITE('${guid()}',#${oh},'Site',$,$,#${plSite},$,$,.ELEMENT.,$,$,$,$,$)`);
  const plBat = e(`IFCLOCALPLACEMENT(#${plSite},#${axe})`);
  const bat = e(`IFCBUILDING('${guid()}',#${oh},'Batiment',$,$,#${plBat},$,$,.ELEMENT.,$,$,$)`);
  const etages: number[] = [];
  for (let i = 0; i < niveaux; i += 1) {
    const pl = e(`IFCLOCALPLACEMENT(#${plBat},#${axe})`);
    etages.push(e(`IFCBUILDINGSTOREY('${guid()}',#${oh},'R+${i}',$,$,#${pl},$,$,.ELEMENT.,${nb(i * hNiveau)})`));
  }
  e(`IFCRELAGGREGATES('${guid()}',#${oh},$,$,#${projet},(#${site}))`);
  e(`IFCRELAGGREGATES('${guid()}',#${oh},$,$,#${site},(#${bat}))`);
  e(`IFCRELAGGREGATES('${guid()}',#${oh},$,$,#${bat},(${etages.map((x) => `#${x}`).join(',')}))`);
  const p2 = e('IFCCARTESIANPOINT((0.,0.))');
  const ax2 = e(`IFCAXIS2PLACEMENT2D(#${p2},$)`);
  const profil = e(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${ax2},${nb(lx * k)},${nb(ly * k)})`);
  const solide = e(`IFCEXTRUDEDAREASOLID(#${profil},#${axe},#${dz},${nb(lz * k)})`);
  const rep = e(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solide}))`);
  const total = Math.max(0, Math.floor(o.elements));
  const hors = Math.min(total, Math.max(0, o.horsStructure ?? 0));
  const cote = Math.max(1, Math.ceil(Math.sqrt(total / niveaux)));
  const parEtage: number[][] = etages.map(() => []);
  for (let i = 0; i < total; i += 1) {
    const et = i % niveaux, rang = Math.floor(i / niveaux);
    const pt = e(`IFCCARTESIANPOINT((${nb((rang % cote) * pas)},${nb(Math.floor(rang / cote) * pas)},${nb(et * hNiveau)}))`);
    const a = e(`IFCAXIS2PLACEMENT3D(#${pt},$,$)`);
    const pl = e(`IFCLOCALPLACEMENT($,#${a})`);
    const pds = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
    const el = e(`IFCBUILDINGELEMENTPROXY('${guid()}',#${oh},'Bloc ${i}',${o.remplissage ? `'${'x'.repeat(o.remplissage)}'` : '$'},$,#${pl},#${pds},'B${i}',$)`);
    if (i < total - hors) parEtage[et]!.push(el);
  }
  parEtage.forEach((ids, i) => { if (ids.length) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',#${oh},$,$,(${ids.map((x) => `#${x}`).join(',')}),#${etages[i]!})`); });
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME('essai-bim10.ifc','2026-11-29T20:00:00',('Essai'),('Mimmoza'),'essai','essai','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${l.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
