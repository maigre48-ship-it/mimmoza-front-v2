// supabase/functions/_shared/urbanisme/voirie.ts
// =============================================================
// URBA-2 — FAÇADE SUR RUE et LARGEUR DE VOIE, déterminées par le code à partir de sources publiques :
//   · contour cadastral de la parcelle (API Carto cadastre) ;
//   · tronçons de route de la BD TOPO® (IGN, Géoplateforme WFS) : axe, nature, largeur de chaussée, nom ;
//   · parcelles cadastrales voisines (API Carto cadastre) : l'alignement opposé.
// Module PUR (aucun réseau). Même repère local que enveloppe.ts (origine = premier sommet de l'anneau retenu).
//
// Méthode (hypothèses écrites dans la sortie) :
//   · une arête du contour est une FAÇADE SUR RUE si un axe de route (hors sentiers, escaliers, tronçons fictifs ou
//     souterrains) passe à moins de (demi-chaussée + 8 m) de son milieu, sensiblement parallèle (≤ 30°), à l'extérieur ;
//   · LARGEUR ENTRE ALIGNEMENTS : depuis le milieu de la façade, droite perpendiculaire vers la rue ; première arête
//     d'une AUTRE parcelle rencontrée au-delà de l'axe. Sinon : largeur de chaussée BD TOPO, qui MINORE la largeur
//     entre alignements (trottoirs exclus) — valeur prudente, dite comme telle.
// Ce n'est pas un relevé de géomètre : tout résultat est indicatif.
// =============================================================

import { anneauMetres, type Geometrie } from './enveloppe.ts';

type Vec2 = { x: number; y: number };

export interface FacadeSurRue {
  /** Index de l'arête dans l'anneau de enveloppe.anneauMetres (arête i = sommet i → sommet i+1). */
  arete: number;
  longueur_m: number;
  voie: string | null;
  nature: string | null;
  largeur_chaussee_m: number | null;
  distance_axe_m: number;
  /** Largeur entre alignements estimée ; null si l'alignement opposé n'est pas trouvé. */
  largeur_alignements_m: number | null;
  methode_largeur: 'alignement_oppose_cadastre' | 'chaussee_bdtopo_minorante' | 'inconnue';
  /** Largeur retenue pour une règle H/L : alignements si trouvés, sinon chaussée (minorante). */
  largeur_retenue_m: number | null;
}

export interface Voirie {
  statut: 'identifiee' | 'non_identifiee' | 'non_verifiee';
  facades: FacadeSurRue[];
  /** Façade principale (la plus longue). */
  principale: number | null;
  hypotheses: string[];
  source: string;
}

const SOURCE = 'BD TOPO® (IGN) — tronçons de route ; API Carto cadastre (IGN) — parcelles voisines';
const NATURES_EXCLUES = /sentier|escalier|bac|piste cyclable|chemin de halage/i;
const SEUIL_TROTTOIR_M = 8;
const ANGLE_MAX_DEG = 30;

function projeteur(g: Geometrie): { anneau: Vec2[]; versLocal: (lon: number, lat: number) => Vec2 } | null {
  const anneau = anneauMetres(g);
  if (!anneau) return null;
  // Même origine que anneauMetres : premier sommet de l'anneau extérieur du plus grand polygone.
  const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]);
  const candidats = rings.filter((a) => Array.isArray(a) && a.length >= 4);
  const aireLL = (a: number[][]) => { let s = 0; for (let i = 0; i < a.length - 1; i++) s += a[i][0] * a[i + 1][1] - a[i + 1][0] * a[i][1]; return Math.abs(s); };
  const ring = candidats.sort((a, b) => aireLL(b) - aireLL(a))[0];
  const [lon0, lat0] = ring[0];
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  return { anneau, versLocal: (lon, lat) => ({ x: (lon - lon0) * kx, y: (lat - lat0) * ky }) };
}

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y;
const len = (a: Vec2) => Math.hypot(a.x, a.y);

function distPointSegment(p: Vec2, a: Vec2, b: Vec2): { d: number; t: number } {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return { d: len(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t })), t };
}

/** Intersection du rayon p + s·u (s > 0) avec le segment [a, b] : s ou null. */
function rayonSegment(p: Vec2, u: Vec2, a: Vec2, b: Vec2): number | null {
  const v = sub(b, a), w = sub(a, p);
  const den = u.x * v.y - u.y * v.x;
  if (Math.abs(den) < 1e-12) return null;
  const s = (w.x * v.y - w.y * v.x) / den, t = (w.x * u.y - w.y * u.x) / den;
  return s > 0 && t >= 0 && t <= 1 ? s : null;
}

function lignes(g: unknown): number[][][] {
  const o = g && typeof g === 'object' ? g as { type?: string; coordinates?: unknown } : {};
  if (o.type === 'LineString' && Array.isArray(o.coordinates)) return [o.coordinates as number[][]];
  if (o.type === 'MultiLineString' && Array.isArray(o.coordinates)) return o.coordinates as number[][][];
  return [];
}

function anneauxExterieurs(g: unknown): number[][][] {
  const o = g && typeof g === 'object' ? g as { type?: string; coordinates?: unknown } : {};
  if (o.type === 'Polygon' && Array.isArray(o.coordinates)) return [(o.coordinates as number[][][])[0]];
  if (o.type === 'MultiPolygon' && Array.isArray(o.coordinates)) return (o.coordinates as number[][][][]).map((p) => p[0]);
  return [];
}

const feats = (fc: unknown): Array<{ properties: Record<string, unknown>; geometry: unknown }> => {
  const f = fc && typeof fc === 'object' ? (fc as { features?: unknown }).features : null;
  return Array.isArray(f) ? f.filter((x) => x && typeof x === 'object').map((x) => ({ properties: (x.properties ?? {}) as Record<string, unknown>, geometry: x.geometry })) : [];
};
const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const nb = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const r1 = (v: number) => Math.round(v * 10) / 10;

export function identifierVoirie(p: { geometrie: Geometrie | null; troncons: unknown; voisines?: unknown; idu?: string | null }): Voirie {
  const pr = p.geometrie ? projeteur(p.geometrie) : null;
  const routes = feats(p.troncons);
  if (!pr || !p.troncons) return { statut: 'non_verifiee', facades: [], principale: null, hypotheses: [!pr ? 'Contour cadastral absent : façade sur rue non déterminée.' : 'Voirie (BD TOPO) non interrogée : façade sur rue non déterminée.'], source: SOURCE };
  const { anneau, versLocal } = pr;
  let s = 0;
  for (let i = 0; i < anneau.length; i++) { const a = anneau[i], b = anneau[(i + 1) % anneau.length]; s += a.x * b.y - b.x * a.y; }
  const ccw = s > 0;
  const segs: Array<{ a: Vec2; b: Vec2; props: Record<string, unknown> }> = [];
  for (const r of routes) {
    const pp = r.properties;
    if (NATURES_EXCLUES.test(String(pp.nature ?? ''))) continue;
    if (pp.fictif === true || String(pp.fictif) === 'true') continue;
    if (pp.position_par_rapport_au_sol !== undefined && pp.position_par_rapport_au_sol !== null && String(pp.position_par_rapport_au_sol) !== '0') continue;
    for (const l of lignes(r.geometry)) for (let i = 0; i + 1 < l.length; i++) segs.push({ a: versLocal(l[i][0], l[i][1]), b: versLocal(l[i + 1][0], l[i + 1][1]), props: pp });
  }
  // Arêtes des parcelles voisines (alignement opposé).
  const autres: Array<[Vec2, Vec2]> = [];
  for (const f of feats(p.voisines)) {
    if (p.idu && txt(f.properties.idu) === p.idu) continue;
    for (const ring of anneauxExterieurs(f.geometry)) for (let i = 0; i + 1 < ring.length; i++) autres.push([versLocal(ring[i][0], ring[i][1]), versLocal(ring[i + 1][0], ring[i + 1][1])]);
  }
  const facades: FacadeSurRue[] = [];
  for (let i = 0; i < anneau.length; i++) {
    const a = anneau[i], b = anneau[(i + 1) % anneau.length];
    const e = sub(b, a), l = len(e);
    if (l < 1) continue;
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ext = ccw ? { x: e.y / l, y: -e.x / l } : { x: -e.y / l, y: e.x / l }; // normale extérieure
    let meilleur: { d: number; props: Record<string, unknown>; marge: number } | null = null;
    for (const sg of segs) {
      const { d } = distPointSegment(m, sg.a, sg.b);
      const v = sub(sg.b, sg.a), lv = len(v);
      if (lv < 0.5) continue;
      const cos = Math.abs(dot(e, v)) / (l * lv);
      if (cos < Math.cos((ANGLE_MAX_DEG * Math.PI) / 180)) continue;
      // L'axe doit être du côté EXTÉRIEUR de l'arête.
      const proj = distPointSegment(m, sg.a, sg.b);
      const q = { x: sg.a.x + v.x * proj.t, y: sg.a.y + v.y * proj.t };
      if (dot(sub(q, m), ext) <= 0) continue;
      const demi = (nb(sg.props.largeur_de_chaussee) ?? 5) / 2;
      const marge = d - demi;
      if (marge <= SEUIL_TROTTOIR_M && (!meilleur || d < meilleur.d)) meilleur = { d, props: sg.props, marge };
    }
    if (!meilleur) continue;
    let largeurAlign: number | null = null;
    for (const [c, d2] of autres) {
      const sx = rayonSegment(m, ext, c, d2);
      if (sx !== null && sx > meilleur.d + 0.5 && sx <= 80 && (largeurAlign === null || sx < largeurAlign)) largeurAlign = sx;
    }
    const chaussee = nb(meilleur.props.largeur_de_chaussee);
    facades.push({
      arete: i, longueur_m: r1(l),
      voie: txt(meilleur.props.nom_voie_ban_gauche) ?? txt(meilleur.props.nom_voie_ban_droite) ?? txt(meilleur.props.nom_collaboratif_gauche) ?? txt(meilleur.props.cpx_numero),
      nature: txt(meilleur.props.nature), largeur_chaussee_m: chaussee, distance_axe_m: r1(meilleur.d),
      largeur_alignements_m: largeurAlign !== null ? r1(largeurAlign) : null,
      methode_largeur: largeurAlign !== null ? 'alignement_oppose_cadastre' : chaussee !== null ? 'chaussee_bdtopo_minorante' : 'inconnue',
      largeur_retenue_m: largeurAlign !== null ? r1(largeurAlign) : chaussee,
    });
  }
  const hypotheses = [
    `Façade sur rue : arête du contour cadastral dont le milieu est à moins de (demi-chaussée + ${SEUIL_TROTTOIR_M} m) d'un axe de route BD TOPO sensiblement parallèle (≤ ${ANGLE_MAX_DEG}°) ; sentiers, escaliers, tronçons fictifs ou souterrains exclus.`,
    'Largeur de voie : distance perpendiculaire du milieu de la façade à la première limite d’une autre parcelle au-delà de l’axe (alignement opposé estimé au cadastre) ; à défaut, largeur de chaussée BD TOPO, qui MINORE la largeur entre alignements.',
  ];
  if (!facades.length) return { statut: 'non_identifiee', facades: [], principale: null, hypotheses: [...hypotheses, 'Aucune arête ne longe un axe de route publié : terrain en second rang, accès par servitude ou voie privée non publiée possibles.'], source: SOURCE };
  const principale = facades.reduce((x, y) => (y.longueur_m > x.longueur_m ? y : x)).arete;
  return { statut: 'identifiee', facades, principale, hypotheses, source: SOURCE };
}
