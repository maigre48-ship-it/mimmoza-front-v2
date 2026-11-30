// src/spaces/copilot/studio3d/visionneuseIfc/geometrie.ts
//
// BIM-05 — GÉOMÉTRIE de la visionneuse, sans three.js (pur, testable sous Node) :
//   · extraction des maillages par élément depuis web-ifc (API injectée), par LOTS
//     d'éléments avec une pause entre deux lots → la progression s'affiche ;
//   · regroupement des maillages PAR COULEUR en quelques grands tampons (une poignée
//     d'appels de dessin au lieu d'un par élément : la lenteur vue dans le Studio vient
//     de là) ; chaque groupe garde les PLAGES d'indices de chaque élément ;
//   · visibilité = nouveau tampon d'indices (les sommets ne bougent pas) ;
//   · sélection : face touchée → élément (recherche dichotomique dans les plages) ;
//   · bornes, distance.
// Repère : celui de web-ifc (mètres, Y vers le haut), identique à three.js.

export type Rgba = readonly [number, number, number, number];

/** Maillage d'un élément, en coordonnées MONDE (transformation de placement appliquée). */
export interface Morceau {
  readonly id: number;
  readonly couleur: Rgba;
  readonly positions: Float32Array;
  readonly normales: Float32Array;
  readonly indices: Uint32Array;
}

/* ───────────── Extraction depuis web-ifc ───────────── */

interface Vecteur<T> { size(): number; get(i: number): T }
interface GeometriePlacee { color: { x: number; y: number; z: number; w: number }; geometryExpressID: number; flatTransformation: ArrayLike<number> }
interface MaillagePlat { expressID: number; geometries: Vecteur<GeometriePlacee> }
interface GeometrieIfc { GetVertexData(): number; GetVertexDataSize(): number; GetIndexData(): number; GetIndexDataSize(): number; delete(): void }

/** Sous-ensemble de `IfcAPI` utilisé pour la géométrie. */
export interface ApiGeometrieIfc {
  StreamAllMeshes(modelID: number, cb: (m: MaillagePlat) => void): void;
  StreamMeshes?(modelID: number, ids: number[], cb: (m: MaillagePlat) => void): void;
  GetGeometry(modelID: number, geometryExpressID: number): GeometrieIfc;
  GetVertexArray(ptr: number, size: number): Float32Array;
  GetIndexArray(ptr: number, size: number): Uint32Array;
}

/** Transforme un maillage plat web-ifc en morceaux (une géométrie placée = un morceau). */
export function morceauxDuMaillage(api: ApiGeometrieIfc, modelID: number, m: MaillagePlat): Morceau[] {
  const res: Morceau[] = [];
  for (let g = 0; g < m.geometries.size(); g += 1) {
    const pg = m.geometries.get(g);
    const geo = api.GetGeometry(modelID, pg.geometryExpressID);
    try {
      const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
      const ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      if (v.length < 6 || ix.length < 3) continue;
      const n = v.length / 6;
      const positions = new Float32Array(n * 3), normales = new Float32Array(n * 3);
      const t = pg.flatTransformation;
      for (let i = 0; i < n; i += 1) {
        const x = v[i * 6]!, y = v[i * 6 + 1]!, z = v[i * 6 + 2]!;
        const nx = v[i * 6 + 3]!, ny = v[i * 6 + 4]!, nz = v[i * 6 + 5]!;
        // Matrice 4×4 en colonnes (convention three.js / web-ifc).
        positions[i * 3] = t[0]! * x + t[4]! * y + t[8]! * z + t[12]!;
        positions[i * 3 + 1] = t[1]! * x + t[5]! * y + t[9]! * z + t[13]!;
        positions[i * 3 + 2] = t[2]! * x + t[6]! * y + t[10]! * z + t[14]!;
        let ax = t[0]! * nx + t[4]! * ny + t[8]! * nz, ay = t[1]! * nx + t[5]! * ny + t[9]! * nz, az = t[2]! * nx + t[6]! * ny + t[10]! * nz;
        const l = Math.hypot(ax, ay, az) || 1;
        ax /= l; ay /= l; az /= l;
        normales[i * 3] = ax; normales[i * 3 + 1] = ay; normales[i * 3 + 2] = az;
      }
      // Copie : la mémoire WASM de web-ifc est libérée à la fermeture du modèle.
      res.push({ id: m.expressID, couleur: [pg.color.x, pg.color.y, pg.color.z, pg.color.w], positions, normales, indices: Uint32Array.from(ix) });
    } finally {
      geo.delete();
    }
  }
  return res;
}

export interface OptionsExtraction {
  /** Ids des produits à mailler par lot (sinon StreamAllMeshes d'un bloc). */
  readonly ids?: readonly number[];
  readonly tailleLot?: number;
  readonly progression?: (fait: number, total: number) => void;
  /** Pause entre deux lots (laisse le navigateur repeindre la barre de progression). */
  readonly pause?: () => Promise<void>;
  readonly annule?: () => boolean;
}

export async function extraireMorceaux(api: ApiGeometrieIfc, modelID: number, o: OptionsExtraction = {}): Promise<Morceau[]> {
  const res: Morceau[] = [];
  const ids = o.ids;
  if (!ids || !api.StreamMeshes) {
    api.StreamAllMeshes(modelID, (m) => { res.push(...morceauxDuMaillage(api, modelID, m)); });
    o.progression?.(1, 1);
    return res;
  }
  const taille = Math.max(1, o.tailleLot ?? 300);
  for (let i = 0; i < ids.length; i += taille) {
    if (o.annule?.()) break;
    api.StreamMeshes(modelID, ids.slice(i, i + taille) as number[], (m) => { res.push(...morceauxDuMaillage(api, modelID, m)); });
    o.progression?.(Math.min(ids.length, i + taille), ids.length);
    if (o.pause) await o.pause();
  }
  return res;
}

/* ───────────── Regroupement par couleur ───────────── */

export interface Plage { readonly id: number; readonly debut: number; readonly nombre: number }

export interface Groupe {
  /** Clé de couleur (« r,g,b,a » arrondis). */
  readonly cle: string;
  readonly couleur: Rgba;
  readonly positions: Float32Array;
  readonly normales: Float32Array;
  /** Tous les indices du groupe (élément après élément, dans l'ordre des plages). */
  readonly indices: Uint32Array;
  /** Plage d'indices de chaque élément (en nombre d'indices), triées par `debut`. */
  readonly plages: readonly Plage[];
}

const arrondi = (x: number) => Math.round(x * 255);
export const cleCouleur = (c: Rgba) => `${arrondi(c[0])},${arrondi(c[1])},${arrondi(c[2])},${arrondi(c[3])}`;

/**
 * Regroupe les morceaux par couleur. `couleur(m)` permet de recolorer (par lot, par classe)
 * sans toucher aux sommets d'origine ; par défaut, la couleur portée par l'IFC.
 */
export function regrouper(morceaux: readonly Morceau[], couleur: (m: Morceau) => Rgba = (m) => m.couleur): Groupe[] {
  const parCle = new Map<string, { couleur: Rgba; liste: Morceau[] }>();
  for (const m of morceaux) {
    const c = couleur(m);
    const cle = cleCouleur(c);
    const g = parCle.get(cle);
    if (g) g.liste.push(m); else parCle.set(cle, { couleur: c, liste: [m] });
  }
  const res: Groupe[] = [];
  for (const [cle, { couleur: c, liste }] of [...parCle.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    // Les morceaux d'un même élément sont contigus : une seule plage par élément.
    liste.sort((a, b) => a.id - b.id);
    let nv = 0, ni = 0;
    for (const m of liste) { nv += m.positions.length; ni += m.indices.length; }
    const positions = new Float32Array(nv), normales = new Float32Array(nv), indices = new Uint32Array(ni);
    const plages: Plage[] = [];
    let ov = 0, oi = 0;
    for (const m of liste) {
      positions.set(m.positions, ov);
      normales.set(m.normales, ov);
      const base = ov / 3;
      for (let k = 0; k < m.indices.length; k += 1) indices[oi + k] = m.indices[k]! + base;
      const der = plages[plages.length - 1];
      if (der && der.id === m.id && der.debut + der.nombre === oi) plages[plages.length - 1] = { id: der.id, debut: der.debut, nombre: der.nombre + m.indices.length };
      else plages.push({ id: m.id, debut: oi, nombre: m.indices.length });
      ov += m.positions.length;
      oi += m.indices.length;
    }
    res.push({ cle, couleur: c, positions, normales, indices, plages });
  }
  return res;
}

/** Tampon d'indices des seuls éléments visibles (les sommets restent partagés). */
export function indicesVisibles(g: Groupe, visible: (id: number) => boolean): Uint32Array {
  let n = 0;
  for (const p of g.plages) if (visible(p.id)) n += p.nombre;
  if (n === g.indices.length) return g.indices;
  const res = new Uint32Array(n);
  let o = 0;
  for (const p of g.plages) {
    if (!visible(p.id)) continue;
    res.set(g.indices.subarray(p.debut, p.debut + p.nombre), o);
    o += p.nombre;
  }
  return res;
}

/** Plages visibles recalées sur le tampon filtré (pour retrouver l'élément d'une face touchée). */
export function plagesVisibles(g: Groupe, visible: (id: number) => boolean): Plage[] {
  const res: Plage[] = [];
  let o = 0;
  for (const p of g.plages) {
    if (!visible(p.id)) continue;
    res.push({ id: p.id, debut: o, nombre: p.nombre });
    o += p.nombre;
  }
  return res;
}

/** Élément qui possède la face n° `face` (index de triangle dans le tampon d'indices). */
export function elementDeLaFace(plages: readonly Plage[], face: number): number | null {
  const i = face * 3;
  let bas = 0, haut = plages.length - 1;
  while (bas <= haut) {
    const mil = (bas + haut) >> 1;
    const p = plages[mil]!;
    if (i < p.debut) haut = mil - 1;
    else if (i >= p.debut + p.nombre) bas = mil + 1;
    else return p.id;
  }
  return null;
}

/* ───────────── Mesures ───────────── */

export interface Bornes { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] }

/** Boîte englobante des morceaux (des seuls visibles si `visible` est donné) ; null si rien. */
export function bornes(morceaux: readonly Morceau[], visible?: (id: number) => boolean): Bornes | null {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const m of morceaux) {
    if (visible && !visible(m.id)) continue;
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
  }
  return Number.isFinite(x0) ? { min: [x0, y0, z0], max: [x1, y1, z1] } : null;
}

export type Point3 = readonly [number, number, number];
export const distance = (a: Point3, b: Point3): number => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

/** Distance décomposée (horizontale / verticale), utile pour lire une cote. */
export function mesurer(a: Point3, b: Point3): { totale: number; horizontale: number; verticale: number } {
  return { totale: distance(a, b), horizontale: Math.hypot(b[0] - a[0], b[2] - a[2]), verticale: Math.abs(b[1] - a[1]) };
}

/** Nombre de triangles (affiché, et seuil d'avertissement). */
export const triangles = (morceaux: readonly Morceau[]): number => morceaux.reduce((s, m) => s + m.indices.length / 3, 0);
