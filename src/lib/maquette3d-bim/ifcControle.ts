// src/lib/maquette3d-bim/ifcControle.ts — M09-M11-BIM-1 (18/12/2026)
// =============================================================================
// CONTRÔLE DE SYNTAXE d'un fichier IFC en STEP texte (ISO 10303-21), module PUR et sans dépendance. Il ne remplace ni
// une visionneuse, ni un contrôle de modèle (règles d'implémentation IFC) : il vérifie seulement que le fichier est
// bien formé, pour qu'un fichier que Mimmoza écrit mal ne soit jamais vendu (la production refuse alors de le déposer).
//   · en-tête ISO-10303-21 / HEADER / FILE_DESCRIPTION / FILE_NAME / FILE_SCHEMA (schéma attendu) / ENDSEC / DATA ;
//   · une entité par ligne « #n=NOM(…); », numéros uniques, parenthèses et apostrophes équilibrées ;
//   · toute référence « #k » vise une entité qui existe ;
//   · GlobalId (1er attribut des entités IfcRoot écrites ici) : 22 caractères de l'alphabet IFC, 1er caractère 0 à 3,
//     tous différents ;
//   · fin « ENDSEC; END-ISO-10303-21; » et texte 100 % ASCII (les accents sont codés \X2\…\X0\).
// =============================================================================

export interface ControleIfc {
  readonly valide: boolean;
  readonly schema: string | null;
  readonly entites: number;
  readonly guids: number;
  readonly types: Readonly<Record<string, number>>;
  readonly controles_en_echec: readonly string[];
}

/** Entités porteuses d'un GlobalId (sous-types d'IfcRoot) que l'export peut écrire. */
const RACINES = new Set([
  "IFCPROJECT", "IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY", "IFCSPACE", "IFCZONE", "IFCWALL", "IFCSLAB", "IFCDOOR",
  "IFCWINDOW", "IFCSTAIR", "IFCOPENINGELEMENT", "IFCRELAGGREGATES", "IFCRELCONTAINEDINSPATIALSTRUCTURE", "IFCRELVOIDSELEMENT",
  "IFCRELFILLSELEMENT", "IFCRELASSIGNSTOGROUP", "IFCRELASSOCIATESMATERIAL", "IFCRELDEFINESBYPROPERTIES", "IFCPROPERTYSET",
  "IFCELEMENTQUANTITY",
]);
const RE_GUID = /^[0-3][0-9A-Za-z_$]{21}$/;

/** Retire les chaînes STEP ('…', apostrophe doublée comprise) ; null si une chaîne n'est pas fermée. */
function sansChaines(t: string): string | null {
  let o = "", dans = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "'") {
      if (dans && t[i + 1] === "'") { i++; continue; }
      dans = !dans; o += "''"; continue;
    }
    if (!dans) o += c;
  }
  return dans ? null : o;
}

export function controlerIfc(texte: string, schemaAttendu = "IFC4"): ControleIfc {
  const echecs: string[] = [];
  const types: Record<string, number> = {};
  const lignes = texte.split(/\r?\n/);
  const at = (i: number, attendu: string | RegExp, quoi: string) => {
    const l = lignes[i] ?? "";
    if (typeof attendu === "string" ? l !== attendu : !attendu.test(l)) echecs.push(`en-tête : ${quoi} attendu ligne ${i + 1}`);
  };
  at(0, "ISO-10303-21;", "ISO-10303-21;");
  at(1, "HEADER;", "HEADER;");
  at(2, /^FILE_DESCRIPTION\(\(.*\),'2;1'\);$/, "FILE_DESCRIPTION");
  at(3, /^FILE_NAME\('.*'\);$/, "FILE_NAME");
  const sch = /^FILE_SCHEMA\(\('([A-Z0-9_]+)'\)\);$/.exec(lignes[4] ?? "");
  if (!sch) echecs.push("en-tête : FILE_SCHEMA attendu ligne 5");
  else if (sch[1] !== schemaAttendu) echecs.push(`en-tête : schéma ${sch[1]} au lieu de ${schemaAttendu}`);
  at(5, "ENDSEC;", "ENDSEC;");
  at(6, "DATA;", "DATA;");
  let fin = lignes.length - 1;
  while (fin > 0 && lignes[fin] === "") fin--;
  if (lignes[fin] !== "END-ISO-10303-21;" || lignes[fin - 1] !== "ENDSEC;") echecs.push("fin : « ENDSEC; END-ISO-10303-21; » attendu");
  if (!/^[\x0a\x0d\x20-\x7e]*$/.test(texte)) echecs.push("caractère hors ASCII imprimable (accents non codés)");

  const ids = new Set<number>();
  const refs: { de: number; vers: number }[] = [];
  const guids = new Map<string, number>();
  const RE_LIGNE = /^#(\d+)=([A-Z0-9_]+)\((.*)\);$/;
  for (let i = 7; i < fin - 1; i++) {
    const l = lignes[i];
    const m = RE_LIGNE.exec(l);
    if (!m) { echecs.push(`ligne ${i + 1} mal formée`); if (echecs.length > 40) break; continue; }
    const id = Number(m[1]);
    if (ids.has(id)) echecs.push(`#${id} défini deux fois`);
    ids.add(id);
    types[m[2]] = (types[m[2]] ?? 0) + 1;
    const corps = sansChaines(m[3]);
    if (corps === null) { echecs.push(`#${id} : chaîne non fermée`); continue; }
    let p = 0;
    for (const c of corps) { if (c === "(") p++; else if (c === ")") p--; if (p < 0) break; }
    if (p !== 0) echecs.push(`#${id} : parenthèses déséquilibrées`);
    for (const r of corps.matchAll(/#(\d+)/g)) refs.push({ de: id, vers: Number(r[1]) });
    if (RACINES.has(m[2])) {
      const g = /^'([^']*)'/.exec(m[3]);
      if (!g || !RE_GUID.test(g[1])) echecs.push(`#${id} ${m[2]} : GlobalId absent ou illisible`);
      else if (guids.has(g[1])) echecs.push(`#${id} : GlobalId ${g[1]} déjà porté par #${guids.get(g[1])}`);
      else guids.set(g[1], id);
    }
  }
  for (const r of refs) if (!ids.has(r.vers)) { echecs.push(`#${r.de} référence #${r.vers}, inexistant`); if (echecs.length > 60) break; }
  if (!types.IFCPROJECT) echecs.push("aucun IFCPROJECT");
  else if (types.IFCPROJECT > 1) echecs.push("plusieurs IFCPROJECT");
  return { valide: echecs.length === 0, schema: sch?.[1] ?? null, entites: ids.size, guids: guids.size, types, controles_en_echec: echecs.slice(0, 20) };
}
