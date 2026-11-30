// src/spaces/copilot/studio3d/visionneuseIfc/lectureIfc.ts
//
// BIM-05 — LECTURE d'un IFC ouvert par web-ifc (bibliothèque INJECTÉE : ce module
// n'importe pas web-ifc, il ne connaît que le sous-ensemble d'API ci-dessous).
// Produit une `MaquetteIfc` : structure spatiale (projet → site → bâtiment →
// niveaux → éléments, y compris les décompositions), Pset_* / Qto_* (hérités du
// type compris), classifications (IfcClassificationReference), matériaux, unités.
// Testé avec le vrai web-ifc (lectureIfc.test.ts).

import type { ClassificationIfc, JeuProprietes, MaquetteIfc, NiveauIfc, ObjetIfc, ProprieteIfc, UnitesIfc, ValeurIfc } from './types.ts';

interface Vecteur<T> { size(): number; get(i: number): T }
type Ligne = Record<string, unknown>;

/** Sous-ensemble de `IfcAPI` (web-ifc) réellement utilisé par la lecture. */
export interface ApiLectureIfc {
  GetModelSchema(modelID: number): string;
  GetAllLines(modelID: number): Vecteur<number>;
  GetLineType(modelID: number, expressID: number): number;
  GetNameFromTypeCode(type: number): string;
  GetLine(modelID: number, expressID: number, flatten?: boolean): unknown;
}

/* ───────────── Valeurs web-ifc ───────────── */

/** Valeur nue d'un attribut web-ifc : `{ value }` ou, pour les nombres (0.0.7x), `{ _representationValue }`. */
export function valeurIfc(attr: unknown): ValeurIfc {
  if (attr === null || attr === undefined) return null;
  if (Array.isArray(attr)) return attr.map((a) => { const v = valeurIfc(a); return Array.isArray(v) ? v.join(', ') : (v as string | number | boolean | null); });
  if (typeof attr === 'object') {
    const o = attr as Record<string, unknown>;
    let v: unknown;
    if ('_representationValue' in o) v = o._representationValue;
    else if ('value' in o) v = o.value;
    else if ('_internalValue' in o) v = o._internalValue;
    else return null;
    const nom = typeof o.name === 'string' ? o.name.toUpperCase() : '';
    if ((nom === 'IFCBOOLEAN' || nom === 'IFCLOGICAL') && typeof v === 'string') {
      const t = v.replace(/\./g, '').toUpperCase();
      if (t === 'T' || t === 'TRUE') return true;
      if (t === 'F' || t === 'FALSE') return false;
      return 'inconnu';
    }
    if (typeof v === 'string' && v.trim() !== '' && /MEASURE$|^IFCREAL$|^IFCINTEGER$/.test(nom)) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
    return null;
  }
  if (typeof attr === 'string' || typeof attr === 'number' || typeof attr === 'boolean') return attr;
  return null;
}
export function texteIfc(attr: unknown): string | null {
  const v = valeurIfc(attr);
  return typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' ? String(v) : null;
}
function nombreIfc(attr: unknown): number | null {
  const v = valeurIfc(attr);
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}
/** Référence #n (web-ifc : { type: 5, value: n }). */
function ref(attr: unknown): number | null {
  if (attr && typeof attr === 'object' && !Array.isArray(attr) && (attr as { type?: unknown }).type === 5) {
    const v = (attr as { value?: unknown }).value;
    return typeof v === 'number' ? v : null;
  }
  return null;
}
function refs(attr: unknown): number[] {
  if (Array.isArray(attr)) return attr.map(ref).filter((x): x is number => x !== null);
  const r = ref(attr);
  return r === null ? [] : [r];
}
function nomMesure(attr: unknown): string | null {
  return attr && typeof attr === 'object' && typeof (attr as { name?: unknown }).name === 'string' ? (attr as { name: string }).name.toUpperCase() : null;
}

/* ───────────── Classes ───────────── */

const SPATIAUX = new Set(['IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCFACILITY', 'IFCFACILITYPART',
  'IFCBRIDGE', 'IFCBRIDGEPART', 'IFCROAD', 'IFCROADPART', 'IFCRAILWAY', 'IFCRAILWAYPART', 'IFCMARINEFACILITY', 'IFCSPATIALZONE', 'IFCEXTERNALSPATIALELEMENT']);
/** Jamais montrés (vides de matière, ou purement techniques). */
const ECARTES = new Set(['IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCVOIDINGFEATURE', 'IFCANNOTATION', 'IFCGRID', 'IFCVIRTUALELEMENT']);

/* ───────────── Lecture ───────────── */

export interface OptionsLecture {
  readonly nomFichier?: string | null;
  /** Ids d'entités qui ont une géométrie (issus du maillage) : ajoutés même s'ils ne sont rattachés à rien. */
  readonly idsAvecGeometrie?: Iterable<number>;
}

interface ObjetMutable {
  id: number; classe: string; globalId: string | null; nom: string | null; nomLong: string | null; description: string | null;
  typeObjet: string | null; tag: string | null; typePredefini: string | null; nomType: string | null; elevationM: number | null;
  parent: number | null; enfants: number[]; niveau: number | null; spatial: boolean; aGeometrie: boolean;
  jeux: JeuProprietes[]; classifications: ClassificationIfc[]; materiaux: string[]; groupes: string[];
}

const PREFIXES: Record<string, [string, number]> = { MILLI: ['mm', 0.001], CENTI: ['cm', 0.01], DECI: ['dm', 0.1], KILO: ['km', 1000] };

export function lireMaquette(api: ApiLectureIfc, modelID: number, options: OptionsLecture = {}): MaquetteIfc {
  const avertissements: string[] = [];
  const types = new Map<number, string>();
  const classes = new Map<number, string>();
  const parType = new Map<string, number[]>();
  const tous = api.GetAllLines(modelID);
  for (let i = 0; i < tous.size(); i += 1) {
    const id = tous.get(i);
    const classe = api.GetNameFromTypeCode(api.GetLineType(modelID, id)) || 'IfcInconnu';
    const cle = classe.toUpperCase();
    classes.set(id, classe);
    types.set(id, cle);
    const l = parType.get(cle);
    if (l) l.push(id); else parType.set(cle, [id]);
  }
  const ids = (t: string) => parType.get(t) ?? [];
  const cache = new Map<number, Ligne>();
  const ligne = (id: number): Ligne => {
    let l = cache.get(id);
    if (!l) {
      try { l = (api.GetLine(modelID, id, false) ?? {}) as Ligne; } catch { l = {}; }
      cache.set(id, l);
    }
    return l;
  };

  /* Unités */
  const unites = lireUnites(ids, ligne, types);

  /* Objets : structure spatiale, décompositions, contenance, géométrie */
  const objets = new Map<number, ObjetMutable>();
  const assurer = (id: number): ObjetMutable | null => {
    const cle = types.get(id);
    if (!cle || ECARTES.has(cle)) return null;
    let o = objets.get(id);
    if (o) return o;
    const l = ligne(id);
    const elev = nombreIfc(l.Elevation);
    o = {
      id, classe: classes.get(id) ?? cle, globalId: texteIfc(l.GlobalId), nom: texteIfc(l.Name), nomLong: texteIfc(l.LongName),
      description: texteIfc(l.Description), typeObjet: texteIfc(l.ObjectType), tag: texteIfc(l.Tag), typePredefini: texteIfc(l.PredefinedType),
      nomType: null, elevationM: elev === null ? null : elev * unites.facteurLongueurM, parent: null, enfants: [], niveau: null,
      spatial: SPATIAUX.has(cle), aGeometrie: false, jeux: [], classifications: [], materiaux: [], groupes: [],
    };
    objets.set(id, o);
    return o;
  };
  const rattacher = (parent: number, enfant: number) => {
    if (parent === enfant) return;
    const p = assurer(parent), e = assurer(enfant);
    if (!p || !e) return;
    if (e.parent !== null && e.parent !== parent) {
      // Contenance spatiale ET décomposition : la décomposition (pièce d'un ouvrage) l'emporte.
      const ancien = objets.get(e.parent);
      if (ancien && !ancien.spatial) return;
      if (ancien) ancien.enfants = ancien.enfants.filter((x) => x !== enfant);
    }
    if (e.parent === parent) return;
    e.parent = parent;
    p.enfants.push(enfant);
  };
  for (const id of ids('IFCPROJECT')) assurer(id);
  for (const rel of ids('IFCRELAGGREGATES')) {
    const r = ligne(rel);
    const p = ref(r.RelatingObject);
    if (p !== null) for (const e of refs(r.RelatedObjects)) rattacher(p, e);
  }
  for (const rel of ids('IFCRELCONTAINEDINSPATIALSTRUCTURE')) {
    const r = ligne(rel);
    const p = ref(r.RelatingStructure);
    if (p === null) continue;
    for (const e of refs(r.RelatedElements)) {
      const ex = objets.get(e);
      if (ex && ex.parent !== null && !objets.get(ex.parent)?.spatial) continue; // déjà pièce d'un ouvrage
      rattacher(p, e);
    }
  }
  if (options.idsAvecGeometrie) {
    let orphelins = 0;
    for (const id of options.idsAvecGeometrie) {
      const deja = objets.has(id);
      const o = assurer(id);
      if (!o) continue;
      o.aGeometrie = true;
      if (!deja) orphelins += 1;
    }
    if (orphelins > 0) avertissements.push(`${orphelins} élément(s) avec géométrie ne sont rattachés à aucun niveau : ils sont affichés et listés à part (« Hors structure »).`);
  }

  /* Types d'objets (IfcRelDefinesByType) : nom et jeux hérités */
  const typeDe = new Map<number, number>();
  for (const rel of ids('IFCRELDEFINESBYTYPE')) {
    const r = ligne(rel);
    const t = ref(r.RelatingType);
    if (t === null) continue;
    for (const o of refs(r.RelatedObjects)) typeDe.set(o, t);
  }

  /* Jeux de propriétés et de quantités */
  const jeuxParObjet = new Map<number, JeuProprietes[]>();
  const lireJeu = (def: number, depuisType: boolean): JeuProprietes | null => {
    const cle = types.get(def);
    const d = ligne(def);
    const nom = texteIfc(d.Name) ?? '(sans nom)';
    if (cle === 'IFCELEMENTQUANTITY') return { nom, genre: 'qto', depuisType, proprietes: lireQuantites(refs(d.Quantities), ligne, types, unites, '') };
    if (cle === 'IFCPROPERTYSET') return { nom, genre: 'pset', depuisType, proprietes: lireProprietes(refs(d.HasProperties), ligne, types, unites, '', 0) };
    return null; // IfcPreDefinedPropertySet, etc. : non détaillés
  };
  for (const rel of ids('IFCRELDEFINESBYPROPERTIES')) {
    const r = ligne(rel);
    const defs = refs(r.RelatingPropertyDefinition);
    for (const def of defs) {
      const jeu = lireJeu(def, false);
      if (!jeu) continue;
      for (const o of refs(r.RelatedObjects)) {
        const l = jeuxParObjet.get(o);
        if (l) l.push(jeu); else jeuxParObjet.set(o, [jeu]);
      }
    }
  }
  const jeuxDuType = new Map<number, JeuProprietes[]>();
  const jeuxType = (t: number): JeuProprietes[] => {
    let j = jeuxDuType.get(t);
    if (!j) {
      j = refs(ligne(t).HasPropertySets).map((d) => lireJeu(d, true)).filter((x): x is JeuProprietes => x !== null);
      jeuxDuType.set(t, j);
    }
    return j;
  };

  /* Classifications */
  const classifParObjet = new Map<number, ClassificationIfc[]>();
  const lireClassif = (id: number, depuisType: boolean): ClassificationIfc | null => {
    const cle = types.get(id);
    const l = ligne(id);
    if (cle === 'IFCCLASSIFICATIONREFERENCE') {
      const code = texteIfc(l.Identification) ?? texteIfc(l.ItemReference) ?? '';
      let source = ref(l.ReferencedSource);
      let systeme: string | null = null, edition: string | null = null;
      for (let garde = 0; source !== null && garde < 10; garde += 1) {
        const ls = ligne(source);
        if (types.get(source) === 'IFCCLASSIFICATION') { systeme = texteIfc(ls.Name); edition = texteIfc(ls.Edition); break; }
        source = ref(ls.ReferencedSource);
      }
      return { systeme: systeme ?? 'Classification', edition, code, libelle: texteIfc(l.Name), depuisType };
    }
    if (cle === 'IFCCLASSIFICATION') return { systeme: texteIfc(l.Name) ?? 'Classification', edition: texteIfc(l.Edition), code: '', libelle: null, depuisType };
    return null;
  };
  for (const rel of ids('IFCRELASSOCIATESCLASSIFICATION')) {
    const r = ligne(rel);
    const c = ref(r.RelatingClassification);
    if (c === null) continue;
    for (const o of refs(r.RelatedObjects)) {
      const cl = lireClassif(c, false);
      if (!cl) continue;
      const l = classifParObjet.get(o);
      if (l) l.push(cl); else classifParObjet.set(o, [cl]);
    }
  }

  /* Matériaux */
  const materiauxParObjet = new Map<number, string[]>();
  for (const rel of ids('IFCRELASSOCIATESMATERIAL')) {
    const r = ligne(rel);
    const m = ref(r.RelatingMaterial);
    if (m === null) continue;
    const noms = lireMateriaux(m, ligne, types, unites);
    for (const o of refs(r.RelatedObjects)) {
      const l = materiauxParObjet.get(o);
      if (l) l.push(...noms); else materiauxParObjet.set(o, [...noms]);
    }
  }

  /* Groupes (IfcRelAssignsToGroup) : ex. « Phase chantier » (BIM-06) */
  const groupesParObjet = new Map<number, string[]>();
  for (const rel of ids('IFCRELASSIGNSTOGROUP')) {
    const r = ligne(rel);
    const g = ref(r.RelatingGroup);
    if (g === null) continue;
    const nom = texteIfc(ligne(g).Name) ?? texteIfc(ligne(g).LongName) ?? `Groupe #${g}`;
    for (const o of refs(r.RelatedObjects)) {
      const l = groupesParObjet.get(o);
      if (l) l.push(nom); else groupesParObjet.set(o, [nom]);
    }
  }

  /* Assemblage par objet */
  for (const o of objets.values()) {
    const t = typeDe.get(o.id);
    const propres = jeuxParObjet.get(o.id) ?? [];
    const herites = t !== undefined ? jeuxType(t).filter((j) => !propres.some((p) => p.nom === j.nom)) : [];
    o.jeux = [...propres, ...herites];
    if (t !== undefined) o.nomType = texteIfc(ligne(t).Name);
    const cl = classifParObjet.get(o.id) ?? [];
    const clType = t !== undefined ? (classifParObjet.get(t) ?? []).map((c) => ({ ...c, depuisType: true })) : [];
    o.classifications = [...cl, ...clType.filter((c) => !cl.some((x) => x.systeme === c.systeme && x.code === c.code))];
    const mat = materiauxParObjet.get(o.id) ?? (t !== undefined ? materiauxParObjet.get(t) : undefined) ?? [];
    o.materiaux = [...new Set(mat)];
    o.groupes = [...new Set(groupesParObjet.get(o.id) ?? [])];
  }

  /* Niveau de chaque objet */
  const niveauDe = (o: ObjetMutable): number | null => {
    let c: ObjetMutable | undefined = o;
    for (let garde = 0; c && garde < 64; garde += 1) {
      if (types.get(c.id) === 'IFCBUILDINGSTOREY') return c.id;
      c = c.parent === null ? undefined : objets.get(c.parent);
    }
    return null;
  };
  for (const o of objets.values()) o.niveau = niveauDe(o);

  const niveaux: NiveauIfc[] = [...objets.values()].filter((o) => types.get(o.id) === 'IFCBUILDINGSTOREY')
    .map((o) => ({ id: o.id, nom: o.nom ?? o.nomLong ?? `Niveau #${o.id}`, elevationM: o.elevationM }))
    .sort((a, b) => (a.elevationM ?? 0) - (b.elevationM ?? 0) || a.id - b.id);
  const racines = [...objets.values()].filter((o) => o.parent === null).map((o) => o.id)
    .sort((a, b) => (types.get(a) === 'IFCPROJECT' ? -1 : 0) - (types.get(b) === 'IFCPROJECT' ? -1 : 0) || a - b);
  if (ids('IFCPROJECT').length === 0) avertissements.push('Aucun IfcProject : la maquette n’a pas de racine déclarée.');
  if (niveaux.length === 0) avertissements.push('Aucun niveau (IfcBuildingStorey) déclaré : le filtre par niveau est indisponible.');

  const appli = ids('IFCAPPLICATION')[0];
  const application = appli !== undefined ? [texteIfc(ligne(appli).ApplicationFullName), texteIfc(ligne(appli).Version)].filter(Boolean).join(' ') || null : null;

  let schema = '';
  try { schema = api.GetModelSchema(modelID) ?? ''; } catch { schema = ''; }
  return { schema, nomFichier: options.nomFichier ?? null, application, unites, objets, racines, niveaux, avertissements };
}

function lireUnites(ids: (t: string) => number[], ligne: (id: number) => Ligne, types: Map<number, string>): UnitesIfc {
  let longueur = 'm', facteur = 1, surface = 'm²', volume = 'm³';
  for (const ua of ids('IFCUNITASSIGNMENT')) {
    for (const u of refs(ligne(ua).Units)) {
      const l = ligne(u);
      const genre = String(valeurIfc(l.UnitType) ?? '').toUpperCase();
      if (types.get(u) === 'IFCSIUNIT') {
        const prefixe = String(valeurIfc(l.Prefix) ?? '').toUpperCase();
        const p = PREFIXES[prefixe];
        if (genre === 'LENGTHUNIT' && p) { longueur = p[0]; facteur = p[1]; }
        if (genre === 'AREAUNIT' && p) surface = `${p[0]}²`;
        if (genre === 'VOLUMEUNIT' && p) volume = `${p[0]}³`;
      } else if (types.get(u) === 'IFCCONVERSIONBASEDUNIT') {
        const nom = (texteIfc(l.Name) ?? '').toLowerCase();
        if (genre === 'LENGTHUNIT') {
          // BIM-10 : facteur LU dans ConversionFactor (IfcMeasureWithUnit : valeur × unité SI, préfixe compris), sinon par le nom.
          const f = facteurConversion(l, ligne, types);
          if (/foot|feet/.test(nom)) { longueur = 'ft'; facteur = f ?? 0.3048; } else if (/inch/.test(nom)) { longueur = 'in'; facteur = f ?? 0.0254; }
          else if (f !== null) { longueur = texteIfc(l.Name) ?? 'unité'; facteur = f; }
        }
        if (genre === 'AREAUNIT' && /foot|feet/.test(nom)) surface = 'ft²';
        if (genre === 'VOLUMEUNIT' && /foot|feet/.test(nom)) volume = 'ft³';
      }
    }
  }
  return { longueur, surface, volume, facteurLongueurM: facteur };
}

/** Facteur vers le mètre d'une IfcConversionBasedUnit de longueur (null si illisible ou absurde). */
function facteurConversion(l: Ligne, ligne: (id: number) => Ligne, types: Map<number, string>): number | null {
  const mw = ref(l.ConversionFactor);
  if (mw === null) return null;
  const m = ligne(mw);
  const v = valeurIfc(m.ValueComponent);
  const valeur = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(valeur) || valeur <= 0) return null;
  const u = ref(m.UnitComponent);
  let base = 1;
  if (u !== null && types.get(u) === 'IFCSIUNIT') base = PREFIXES[String(valeurIfc(ligne(u).Prefix) ?? '').toUpperCase()]?.[1] ?? 1;
  const f = valeur * base;
  return f > 1e-6 && f < 1e4 ? f : null;
}

function uniteDeMesure(mesure: string | null, u: UnitesIfc): string | null {
  if (!mesure) return null;
  if (/LENGTHMEASURE$/.test(mesure)) return u.longueur;
  if (/AREAMEASURE$/.test(mesure)) return u.surface;
  if (/VOLUMEMEASURE$/.test(mesure)) return u.volume;
  if (mesure === 'IFCTHERMALTRANSMITTANCEMEASURE') return 'W/(m²·K)';
  if (mesure === 'IFCMASSMEASURE') return 'kg';
  if (mesure === 'IFCPOSITIVERATIOMEASURE' || mesure === 'IFCRATIOMEASURE' || mesure === 'IFCNORMALISEDRATIOMEASURE') return null;
  return null;
}

function lireProprietes(ps: number[], ligne: (id: number) => Ligne, types: Map<number, string>, u: UnitesIfc, prefixe: string, profondeur: number): ProprieteIfc[] {
  const res: ProprieteIfc[] = [];
  for (const p of ps) {
    const l = ligne(p);
    const nom = prefixe + (texteIfc(l.Name) ?? '?');
    switch (types.get(p)) {
      case 'IFCPROPERTYSINGLEVALUE': {
        const mesure = nomMesure(l.NominalValue);
        res.push({ nom, valeur: valeurIfc(l.NominalValue), mesure, unite: uniteDeMesure(mesure, u) });
        break;
      }
      case 'IFCPROPERTYENUMERATEDVALUE': {
        const v = valeurIfc(l.EnumerationValues);
        res.push({ nom, valeur: Array.isArray(v) && v.length === 1 ? v[0]! : v, mesure: null, unite: null });
        break;
      }
      case 'IFCPROPERTYLISTVALUE': {
        const mesure = Array.isArray(l.ListValues) ? nomMesure(l.ListValues[0]) : null;
        res.push({ nom, valeur: valeurIfc(l.ListValues), mesure, unite: uniteDeMesure(mesure, u) });
        break;
      }
      case 'IFCPROPERTYBOUNDEDVALUE': {
        const bas = valeurIfc(l.LowerBoundValue), haut = valeurIfc(l.UpperBoundValue);
        const mesure = nomMesure(l.LowerBoundValue) ?? nomMesure(l.UpperBoundValue);
        res.push({ nom, valeur: `${bas ?? '…'} – ${haut ?? '…'}`, mesure, unite: uniteDeMesure(mesure, u) });
        break;
      }
      case 'IFCCOMPLEXPROPERTY':
        if (profondeur < 4) res.push(...lireProprietes(refs(l.HasProperties), ligne, types, u, `${nom} › `, profondeur + 1));
        break;
      default:
        break;
    }
  }
  return res;
}

const CHAMPS_QUANTITE: readonly [string, string][] = [['LengthValue', 'IFCLENGTHMEASURE'], ['AreaValue', 'IFCAREAMEASURE'], ['VolumeValue', 'IFCVOLUMEMEASURE'],
  ['CountValue', 'IFCCOUNTMEASURE'], ['WeightValue', 'IFCMASSMEASURE'], ['TimeValue', 'IFCTIMEMEASURE'], ['NumberValue', 'IFCNUMERICMEASURE']];

function lireQuantites(qs: number[], ligne: (id: number) => Ligne, types: Map<number, string>, u: UnitesIfc, prefixe: string): ProprieteIfc[] {
  const res: ProprieteIfc[] = [];
  for (const q of qs) {
    const l = ligne(q);
    const nom = prefixe + (texteIfc(l.Name) ?? '?');
    if (types.get(q) === 'IFCPHYSICALCOMPLEXQUANTITY') {
      if (!prefixe) res.push(...lireQuantites(refs(l.HasQuantities), ligne, types, u, `${nom} › `));
      continue;
    }
    const champ = CHAMPS_QUANTITE.find(([c]) => l[c] !== undefined && l[c] !== null);
    if (!champ) continue;
    const mesure = champ[1];
    const v = valeurIfc(l[champ[0]]);
    res.push({ nom, valeur: typeof v === 'string' && Number.isFinite(Number(v)) ? Number(v) : v, mesure, unite: uniteDeMesure(mesure, u) });
  }
  return res;
}

function lireMateriaux(id: number, ligne: (id: number) => Ligne, types: Map<number, string>, u: UnitesIfc, profondeur = 0): string[] {
  if (profondeur > 4) return [];
  const l = ligne(id);
  const nomMat = (m: number | null) => (m === null ? null : texteIfc(ligne(m).Name));
  switch (types.get(id)) {
    case 'IFCMATERIAL': return [texteIfc(l.Name) ?? 'Matériau sans nom'];
    case 'IFCMATERIALLAYERSETUSAGE': { const s = ref(l.ForLayerSet); return s === null ? [] : lireMateriaux(s, ligne, types, u, profondeur + 1); }
    case 'IFCMATERIALLAYERSET':
      return refs(l.MaterialLayers).map((c) => {
        const lc = ligne(c);
        const e = nombreIfc(lc.LayerThickness);
        const nom = nomMat(ref(lc.Material)) ?? texteIfc(lc.Name) ?? 'Couche';
        return e === null ? nom : `${nom} (${(e * u.facteurLongueurM).toLocaleString('fr-FR', { maximumFractionDigits: 3 })} m)`;
      });
    case 'IFCMATERIALLIST': return refs(l.Materials).map((m) => nomMat(m) ?? 'Matériau');
    case 'IFCMATERIALCONSTITUENTSET': return refs(l.MaterialConstituents).map((c) => nomMat(ref(ligne(c).Material)) ?? texteIfc(ligne(c).Name) ?? 'Constituant');
    case 'IFCMATERIALPROFILESETUSAGE': { const s = ref(l.ForProfileSet); return s === null ? [] : lireMateriaux(s, ligne, types, u, profondeur + 1); }
    case 'IFCMATERIALPROFILESET': return refs(l.MaterialProfiles).map((p) => nomMat(ref(ligne(p).Material)) ?? 'Profil');
    default: return [];
  }
}

/** Accès à une propriété par jeu et nom (ex. `propriete(o, 'Pset_Mimmoza', 'LigneQuantitatif')`). */
export function propriete(o: ObjetIfc, jeu: string, nom: string): ValeurIfc | undefined {
  for (const j of o.jeux) {
    if (j.nom !== jeu) continue;
    const p = j.proprietes.find((x) => x.nom === nom);
    if (p) return p.valeur;
  }
  return undefined;
}

/** Ce qu'il faut en plus de `ApiLectureIfc` pour repérer les éléments sans tout indexer. */
export interface ApiReperageIfc {
  GetTypeCodeFromName(nom: string): number;
  GetLineIDsWithType(modelID: number, type: number): Vecteur<number>;
  GetLine(modelID: number, expressID: number, flatten?: boolean): unknown;
}

/**
 * Ids des éléments rattachés à la structure (contenance spatiale et décompositions) : ce
 * sont eux qu'on maille, par lots, pour afficher une progression. Vide si rien n'est rattaché.
 */
export function idsElementsRattaches(api: ApiReperageIfc, modelID: number): number[] {
  const res = new Set<number>();
  const lire = (nom: string, champ: string) => {
    let code = 0;
    try { code = api.GetTypeCodeFromName(nom); } catch { return; }
    if (!code) return;
    const v = api.GetLineIDsWithType(modelID, code);
    for (let i = 0; i < v.size(); i += 1) {
      const l = (api.GetLine(modelID, v.get(i), false) ?? {}) as Ligne;
      for (const e of refs(l[champ])) res.add(e);
    }
  };
  lire('IFCRELCONTAINEDINSPATIALSTRUCTURE', 'RelatedElements');
  lire('IFCRELAGGREGATES', 'RelatedObjects');
  return [...res].sort((a, b) => a - b);
}
