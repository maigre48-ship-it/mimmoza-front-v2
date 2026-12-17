// src/lib/maquette3d/parcelle.ts
// =============================================================================
// Parcelle du jardin — module PUR, testé par parcelle.test.ts.
//   * la maquette du Studio peut porter sa parcelle en mètres, dans son propre repère (« parcelle_m ») :
//     elle est alors déjà à sa place ;
//   * sinon on prend la parcelle sélectionnée dans Mimmoza (Promoteur › Foncier, GeoJSON en degrés) : elle est
//     convertie en mètres autour de son centre, posée par défaut centrée sur le bâtiment, puis l'utilisateur
//     la déplace et la fait pivoter (le plan d'un architecte n'est pas géoréférencé).
// Le jardin, ses haies et l'aménagement automatique suivent alors le contour de la parcelle.
// =============================================================================

import { cadre, dansPolygone, estExterieure, niveauRez, type Maquette, type Pt } from "./modele.ts";

export interface ReglageParcelle {
  /** Contour en mètres. Source « mimmoza » : centré sur (0, 0), avant placement ; « maquette » : repère de la maquette. */
  readonly polygone_m: readonly Pt[];
  readonly source: "maquette" | "mimmoza";
  readonly libelle: string;
  readonly surface_m2: number;
  /** Placement (source « mimmoza ») : rotation autour de (0, 0) puis translation, en mètres et degrés. */
  readonly dx: number;
  readonly dy: number;
  readonly rot_deg: number;
  /** Qui a placé la parcelle (source « mimmoza ») : « auto » = pose automatique de la maison (placementParcelle.ts),
   *  « manuel » = flèches ou rotation de l'utilisateur. Absent : parcelle enregistrée avant la pose automatique
   *  (sauvegardes d'avant le 11/12/2026 après-midi) — la maison et le jardin y sont posés une fois à l'ouverture. */
  readonly pose?: "auto" | "manuel";
  /** Référence réelle (parcelle choisie au cadastre ou dans Foncier) : transmise au rendu Unreal pour poser la maison
   *  sur la parcelle réelle. idu = identifiant cadastral (14 caractères), centre en degrés WGS84 [lon, lat]. */
  readonly idu?: string;
  readonly insee?: string;
  readonly adresse?: string;
  readonly centre_wgs84?: readonly [number, number];
  /** Parcelles réunies (PARCELLES-CHAMP-1, 12/12/2026) : IDU des parcelles cadastrales dont la parcelle est l'union,
   *  dans l'ordre de saisie. Absent : une seule parcelle (son IDU est dans `idu`) ou sauvegarde d'avant le 12/12/2026. */
  readonly refs?: readonly string[];
}

/** IDU cadastral (14 caractères) : INSEE 5 (2A/2B en Corse) + préfixe 3 + section 2 + numéro 4. */
export const MOTIF_IDU = /^(\d{5}|2[AB]\d{3})\d{3}[0-9A-Z]{2}\d{4}$/;

/** Liste d'IDU lue d'une valeur quelconque : IDU valides seulement, sans doublon, 20 au plus ; null si aucune. */
export function lireRefs(brut: unknown): string[] | null {
  if (!Array.isArray(brut)) return null;
  const refs = [...new Set(brut.filter((v): v is string => typeof v === "string").map((v) => v.trim().toUpperCase()).filter((v) => MOTIF_IDU.test(v)))].slice(0, 20);
  return refs.length ? refs : null;
}

/** Références de la parcelle pour le champ « Parcelle(s) » : `refs`, sinon l'IDU seul (anciennes sauvegardes). */
export function refsParcelle(p: Pick<ReglageParcelle, "refs" | "idu"> | null | undefined): string[] {
  if (!p) return [];
  if (p.refs?.length) return [...p.refs];
  const idu = p.idu?.toUpperCase();
  return idu && MOTIF_IDU.test(idu) ? [idu] : [];
}

/** Référence cadastrale lue dans les propriétés d'une parcelle (IGN apicarto ou sélection Foncier). */
export function referenceParcelle(geo: unknown): { idu?: string; insee?: string; adresse?: string; refs?: string[] } {
  const o = geo && typeof geo === "object" ? (geo as Record<string, unknown>) : {};
  const p = (o["properties"] && typeof o["properties"] === "object" ? o["properties"] : {}) as Record<string, unknown>;
  const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
  const idu = [p["idu"], p["parcel_id"], p["id"]].map(texte).find((v): v is string => !!v && /^[0-9A-Za-z]{10,20}$/.test(v));
  const dep = texte(p["code_dep"]);
  const com = texte(p["code_com"]);
  const insee = texte(p["code_insee"]) ?? (dep && com ? `${dep}${com}` : null) ?? (idu ? idu.slice(0, 5) : null);
  const adresse = [p["adresse"], p["address"], p["label"]].map(texte).find((v): v is string => !!v);
  // Union de parcelles (rechercheParcelles.ts) : la liste des IDU est portée par la propriété « idus ».
  const refs = lireRefs(p["idus"]);
  return {
    ...(idu ? { idu } : {}), ...(insee && /^(\d{5}|2[AB]\d{3})$/.test(insee) ? { insee } : {}), ...(adresse ? { adresse: adresse.slice(0, 200) } : {}),
    ...(refs ? { refs } : {}),
  };
}

export function surfacePolygone(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % p.length];
    s += x0 * y1 - x1 * y0;
  }
  return s / 2;
}

/** Contour nettoyé : sans point de fermeture répété, sans doublons, sens trigonométrique. */
export function nettoyerContour(p: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of p) {
    const prec = out[out.length - 1];
    if (!prec || Math.hypot(q[0] - prec[0], q[1] - prec[1]) > 0.01) out.push([q[0], q[1]]);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.01) out.pop();
  return surfacePolygone(out) < 0 ? out.reverse() : out;
}

const estPoint = (v: unknown): v is [number, number] => Array.isArray(v) && v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number" && Number.isFinite(v[0]) && Number.isFinite(v[1]);

/** Lit un contour en mètres ([[x, y], …]) ; null s'il est invalide. */
export function lireContour(brut: unknown): Pt[] | null {
  if (!Array.isArray(brut)) return null;
  const pts = brut.filter(estPoint).map(([x, y]) => [x, y] as Pt);
  if (pts.length < 3 || pts.length !== brut.length) return null;
  const c = nettoyerContour(pts);
  return c.length >= 3 && Math.abs(surfacePolygone(c)) > 1 ? c : null;
}

/**
 * Parcelle GeoJSON (Feature, Polygon ou MultiPolygon, en degrés WGS84) → contour en mètres centré sur (0, 0).
 * MultiPolygon : le plus grand polygone. Des coordonnées déjà métriques (Lambert 93) sont seulement recentrées.
 */
export function contourDepuisGeoJSON(brut: unknown): { contour: Pt[]; surface_m2: number; centre_wgs84?: [number, number] } | null {
  if (!brut || typeof brut !== "object") return null;
  const o = brut as Record<string, unknown>;
  const g = (o["type"] === "Feature" ? o["geometry"] : o) as Record<string, unknown> | null;
  if (!g || typeof g !== "object") return null;
  const anneaux: unknown[] = g["type"] === "Polygon" ? [(g["coordinates"] as unknown[] | undefined)?.[0]]
    : g["type"] === "MultiPolygon" ? ((g["coordinates"] as unknown[] | undefined) ?? []).map((p) => (p as unknown[] | undefined)?.[0])
    : [];
  let meilleur: Pt[] | null = null;
  type Origine = { lon0: number; lat0: number; kx: number; ky: number };
  let origine: Origine | null = null;
  let origineMeilleur: Origine | null = null;
  for (const a of anneaux) {
    if (!Array.isArray(a)) continue;
    const pts = a.filter(estPoint).map(([x, y]) => [x, y] as Pt);
    if (pts.length < 3) continue;
    const degres = pts.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90);
    let metres: Pt[];
    if (degres) {
      const [x0, y0, x1, y1] = cadre(pts);
      const lon0 = (x0 + x1) / 2;
      const lat0 = (y0 + y1) / 2;
      const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
      const ky = 110_574;
      metres = pts.map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky] as Pt);
      origine = { lon0, lat0, kx, ky };
    } else { metres = pts; origine = null; }
    const c = nettoyerContour(metres);
    if (c.length >= 3 && (!meilleur || Math.abs(surfacePolygone(c)) > Math.abs(surfacePolygone(meilleur)))) { meilleur = c; origineMeilleur = origine; }
  }
  if (!meilleur) return null;
  // Recentrage sur le centre de gravité.
  const s = surfacePolygone(meilleur);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < meilleur.length; i++) {
    const [x0, y0] = meilleur[i];
    const [x1, y1] = meilleur[(i + 1) % meilleur.length];
    const k = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  cx /= 6 * s;
  cy /= 6 * s;
  const contour = meilleur.map(([x, y]) => [Math.round((x - cx) * 100) / 100, Math.round((y - cy) * 100) / 100] as Pt);
  const og = origineMeilleur;
  return {
    contour, surface_m2: Math.round(Math.abs(surfacePolygone(contour))),
    ...(og ? { centre_wgs84: [Math.round((og.lon0 + cx / og.kx) * 1e7) / 1e7, Math.round((og.lat0 + cy / og.ky) * 1e7) / 1e7] as [number, number] } : {}),
  };
}

/** Centre de l'emprise du rez-de-chaussée (pièces intérieures). */
export function centreBatiment(m: Pick<Maquette, "pieces" | "niveaux">): Pt {
  const n0 = niveauRez(m.niveaux);
  const pts = m.pieces.filter((p) => p.niveau === n0 && !estExterieure(p)).flatMap((p) => p.polygone_m);
  const [x0, y0, x1, y1] = cadre(pts.length ? pts : m.pieces.flatMap((p) => p.polygone_m));
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

/** Parcelle Mimmoza posée par défaut : centrée sur le bâtiment, sans rotation. */
export function parcelleMimmoza(m: Pick<Maquette, "pieces" | "niveaux">, geo: unknown, libelle: string): ReglageParcelle | null {
  const r = contourDepuisGeoJSON(geo);
  if (!r) return null;
  const [cx, cy] = centreBatiment(m);
  return {
    polygone_m: r.contour, source: "mimmoza", libelle, surface_m2: r.surface_m2, dx: cx, dy: cy, rot_deg: 0,
    ...referenceParcelle(geo), ...(r.centre_wgs84 ? { centre_wgs84: r.centre_wgs84 } : {}),
  };
}

export function parcelleMaquette(contour: readonly Pt[], libelle = "Parcelle du projet"): ReglageParcelle {
  return { polygone_m: contour, source: "maquette", libelle, surface_m2: Math.round(Math.abs(surfacePolygone(contour))), dx: 0, dy: 0, rot_deg: 0 };
}

/** Contour placé dans le repère de la maquette. */
export function contourPlace(p: ReglageParcelle): Pt[] {
  if (p.source === "maquette") return p.polygone_m.map(([x, y]) => [x, y] as Pt);
  const r = (p.rot_deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return p.polygone_m.map(([x, y]) => [Math.round((x * c - y * s + p.dx) * 1000) / 1000, Math.round((x * s + y * c + p.dy) * 1000) / 1000] as Pt);
}

/** Part du rez-de-chaussée (sommets des pièces intérieures) hors de la parcelle : 0 = tout dedans. */
export function partHorsParcelle(m: Pick<Maquette, "pieces" | "niveaux">, contour: readonly Pt[]): number {
  const n0 = niveauRez(m.niveaux);
  const pts = m.pieces.filter((p) => p.niveau === n0 && !estExterieure(p)).flatMap((p) => p.polygone_m);
  if (!pts.length) return 0;
  return pts.filter(([x, y]) => !dansPolygone(x, y, contour) && !surBord(x, y, contour)).length / pts.length;
}

function surBord(x: number, y: number, c: readonly Pt[]): boolean {
  for (let i = 0; i < c.length; i++) {
    const [ax, ay] = c[i];
    const [bx, by] = c[(i + 1) % c.length];
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
    if (Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) < 0.05) return true;
  }
  return false;
}

export function lireParcelle(brut: unknown): ReglageParcelle | null {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return null;
  const o = brut as Record<string, unknown>;
  const contour = lireContour(o["polygone_m"]);
  if (!contour) return null;
  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const refs = lireRefs(o["refs"]);
  return {
    polygone_m: contour,
    source: o["source"] === "maquette" ? "maquette" : "mimmoza",
    libelle: typeof o["libelle"] === "string" ? o["libelle"].slice(0, 80) : "Parcelle",
    surface_m2: Math.round(Math.abs(surfacePolygone(contour))),
    dx: num(o["dx"]), dy: num(o["dy"]), rot_deg: ((num(o["rot_deg"]) % 360) + 360) % 360,
    ...(o["pose"] === "auto" || o["pose"] === "manuel" ? { pose: o["pose"] } : {}),
    ...(typeof o["idu"] === "string" && /^[0-9A-Za-z]{10,20}$/.test(o["idu"]) ? { idu: o["idu"] } : {}),
    ...(typeof o["insee"] === "string" && /^(\d{5}|2[AB]\d{3})$/.test(o["insee"]) ? { insee: o["insee"] } : {}),
    ...(typeof o["adresse"] === "string" ? { adresse: o["adresse"].slice(0, 200) } : {}),
    ...(Array.isArray(o["centre_wgs84"]) && o["centre_wgs84"].length === 2 && o["centre_wgs84"].every((v) => typeof v === "number" && Number.isFinite(v))
      ? { centre_wgs84: [o["centre_wgs84"][0], o["centre_wgs84"][1]] as [number, number] } : {}),
    ...(refs ? { refs } : {}),
  };
}

/**
 * Placement complet transmis au rendu Unreal (fiche du worker et maquette-complete.json) : la parcelle réelle
 * (idu, insee, centre WGS84) et son contour PLACÉ dans le repère de la maquette (x = est du plan, y = nord du plan,
 * mètres), avec la transformation (rotation autour du centre de la parcelle, puis translation) et l'angle du nord réel
 * par rapport à l'axe +y du plan (= rot_deg pour une parcelle Mimmoza ; 0 pour la parcelle du projet).
 */
export interface PlacementParcelle {
  readonly idu?: string;
  readonly insee?: string;
  readonly centre_wgs84?: readonly [number, number];
  readonly polygone_m: readonly (readonly [number, number])[];
  readonly dx: number;
  readonly dy: number;
  readonly rot_deg: number;
  readonly orientation_nord_deg: number;
  readonly surface_m2: number;
  /** IDU des parcelles réunies (absent : une seule parcelle, voir `idu`). */
  readonly refs?: readonly string[];
}

export function placementPourRendu(p: ReglageParcelle | null | undefined): PlacementParcelle | null {
  if (!p) return null;
  const mimmoza = p.source === "mimmoza";
  return {
    ...(p.idu ? { idu: p.idu } : {}),
    ...(p.insee ? { insee: p.insee } : {}),
    ...(p.centre_wgs84 ? { centre_wgs84: [p.centre_wgs84[0], p.centre_wgs84[1]] as [number, number] } : {}),
    polygone_m: contourPlace(p).map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100] as [number, number]),
    dx: mimmoza ? p.dx : 0,
    dy: mimmoza ? p.dy : 0,
    rot_deg: mimmoza ? p.rot_deg : 0,
    orientation_nord_deg: mimmoza ? Math.round(p.rot_deg * 10) / 10 : 0,
    surface_m2: p.surface_m2,
    ...(p.refs?.length ? { refs: [...p.refs] } : {}),
  };
}
