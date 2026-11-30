// Aide des tests BIM-05 (pas un test) : charge le VRAI web-ifc sous Node et la maquette
// Nommé « .test.ts » pour rester hors du tsconfig de l’application (imports Node) ; ne contient aucun test.
// d'essai exportée par le Studio ; enrichit cette maquette comme BIM-03 le fera
// (classifications « Lots Mimmoza » et Uniformat, Pset_Mimmoza.LigneQuantitatif).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ici = dirname(fileURLToPath(import.meta.url));

export interface ApiNode {
  OpenModel(d: Uint8Array, s?: Record<string, unknown>): number;
  CloseModel(id: number): void;
  [k: string]: unknown;
}

/** web-ifc : dépendance du site si installée, sinon celle du Studio voisin (ou WEB_IFC_DIR). */
export async function chargerWebIfcNode(): Promise<{ api: ApiNode; origine: string } | null> {
  const candidats: string[] = [];
  if (process.env.WEB_IFC_DIR) candidats.push(process.env.WEB_IFC_DIR);
  candidats.push(resolve(process.cwd(), 'node_modules', 'web-ifc'));
  candidats.push(resolve(process.cwd(), '..', 'mimmozia-studio', 'node_modules', 'web-ifc'));
  candidats.push(resolve(ici, '..', '..', '..', '..', '..', '..', 'mimmozia-studio', 'node_modules', 'web-ifc'));
  for (const dossier of candidats) {
    const js = join(dossier, 'web-ifc-api-node.js');
    if (!existsSync(js)) continue;
    const W = (await import(pathToFileURL(js).href)) as { IfcAPI: new () => ApiNode & { SetWasmPath(p: string, abs?: boolean): void; Init(h?: unknown, forceSingleThread?: boolean): Promise<void> } };
    const api = new W.IfcAPI();
    api.SetWasmPath(dossier.replace(/\\/g, '/') + '/', true);
    await api.Init(undefined, true);
    return { api, origine: dossier };
  }
  return null;
}

export function maquetteStudio(): string {
  return gunzipSync(readFileSync(join(ici, '__fixtures__', 'collectif-studio.ifc.gz'))).toString('latin1');
}

export const octetsDe = (t: string): Uint8Array => new Uint8Array(Buffer.from(t, 'latin1'));

/** Ajoute, avant la fin de DATA, ce que BIM-03 écrira : classifications et liens vers le quantitatif. */
export function enrichirCommeBim03(texte: string): { texte: string; murs: number[]; fenetre: number } {
  const ids = [...texte.matchAll(/^#(\d+)\s*=/gm)].map((m) => Number(m[1]));
  let n = Math.max(...ids) + 1;
  const murs = [...texte.matchAll(/^#(\d+)\s*=\s*IFCWALL\(/gm)].slice(0, 2).map((m) => Number(m[1]));
  const fenetre = Number(/^#(\d+)\s*=\s*IFCWINDOW\(/m.exec(texte)![1]);
  let g = 0;
  const guid = () => `1Bim05Essai${String(g++).padStart(11, '0')}`;
  const l: string[] = [];
  const cLots = n++, rLot03 = n++, rLot07 = n++, cUni = n++, rB2010 = n++;
  l.push(`#${cLots}= IFCCLASSIFICATION('Mimmoza','1','2026-11-29','Lots Mimmoza',$,$,$);`);
  l.push(`#${rLot03}= IFCCLASSIFICATIONREFERENCE($,'03','Gros oeuvre - Maconnerie',#${cLots},$,$);`);
  l.push(`#${rLot07}= IFCCLASSIFICATIONREFERENCE($,'07','Menuiseries exterieures',#${cLots},$,$);`);
  l.push(`#${cUni}= IFCCLASSIFICATION('CSI','II',$,'Uniformat II',$,$,$);`);
  l.push(`#${rB2010}= IFCCLASSIFICATIONREFERENCE($,'B2010','Exterior Walls',#${cUni},$,$);`);
  l.push(`#${n++}= IFCRELASSOCIATESCLASSIFICATION('${guid()}',#5,$,$,(${murs.map((x) => `#${x}`).join(',')}),#${rLot03});`);
  l.push(`#${n++}= IFCRELASSOCIATESCLASSIFICATION('${guid()}',#5,$,$,(#${murs[0]}),#${rB2010});`);
  l.push(`#${n++}= IFCRELASSOCIATESCLASSIFICATION('${guid()}',#5,$,$,(#${fenetre}),#${rLot07});`);
  const p1 = n++, ps1 = n++;
  l.push(`#${p1}= IFCPROPERTYSINGLEVALUE('LigneQuantitatif',$,IFCIDENTIFIER('03.voile-ext-20.b1.R0'),$);`);
  l.push(`#${ps1}= IFCPROPERTYSET('${guid()}',#5,'Pset_Mimmoza',$,(#${p1}));`);
  l.push(`#${n++}= IFCRELDEFINESBYPROPERTIES('${guid()}',#5,$,$,(#${murs[0]},#${murs[1]}),#${ps1});`);
  const p2 = n++, ps2 = n++;
  l.push(`#${p2}= IFCPROPERTYSINGLEVALUE('LigneQuantitatif',$,IFCIDENTIFIER('07.fenetre-pvc.b1;07.ligne-absente'),$);`);
  l.push(`#${ps2}= IFCPROPERTYSET('${guid()}',#5,'Pset_Mimmoza',$,(#${p2}));`);
  l.push(`#${n++}= IFCRELDEFINESBYPROPERTIES('${guid()}',#5,$,$,(#${fenetre}),#${ps2});`);
  const grp = n++;
  l.push(`#${grp}= IFCGROUP('${guid()}',#5,'Phase chantier',$,$);`);
  l.push(`#${n++}= IFCRELASSIGNSTOGROUP('${guid()}',#5,$,$,(#${murs[1]}),$,#${grp});`);
  const fin = texte.lastIndexOf('ENDSEC;');
  return { texte: `${texte.slice(0, fin)}${l.join('\n')}\n${texte.slice(fin)}`, murs, fenetre };
}

/** IFC enrichi produit par le VRAI export du Studio après BIM-03 (quantitatif d'essai), et ses lignes. */
export function maquetteStudioBim03(): { texte: string; lignes: { id: string; lot: string; ouvrage: string; designation: string; unite: string; quantite: number; source: string; regle: string }[] } {
  return {
    texte: gunzipSync(readFileSync(join(ici, '__fixtures__', 'collectif-bim03.ifc.gz'))).toString('latin1'),
    lignes: JSON.parse(readFileSync(join(ici, '__fixtures__', 'collectif-bim03.lignes.json'), 'utf8')),
  };
}
