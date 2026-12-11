// src/spaces/copilot/rendu/relecturePlanDxf.ts
// =============================================================================
// LECTURE-PLANS-16 — IMAGE D'UN DXF pour la relecture visuelle. Module PUR (node --test : relecturePlan16.test.ts).
// -----------------------------------------------------------------------------
// Le DXF n'a pas d'image : on dessine SES PROPRES entités (traits, arcs, textes du fichier), lues par le paquet
// importPlans (decoderDxf + preparerDxf, la préparation même de la lecture : calques de mobilier, d'axes et de cadre
// écartés, étiquettes composées « nom surface » séparées). On ne relit PAS l'aperçu SVG de la carte (`apercuSvg`) : il
// dessine la RECONNAISSANCE (pièces, noms et surfaces retenus) ; le relire reviendrait à faire confirmer la lecture par
// elle-même, et le garde-fou « texte recopié » accepterait nos propres valeurs.
// Le dessin est une liste d'ordres (traits, arcs, textes) en pixels ; rendrePagePlan.ts les exécute sur un canvas.
// Limites : hachures (HATCH) non dessinées ; calques écartés par la lecture (cartouche compris) absents de l'image : le
// type de feuille d'un DXF est donc rarement établi.
// =============================================================================

export interface PointDxf { readonly x: number; readonly y: number }
export interface PageDxf {
  readonly traits: readonly { readonly a: PointDxf; readonly b: PointDxf; readonly epaisseur?: number | null }[];
  readonly arcs: readonly { readonly centre: PointDxf; readonly rayon: number; readonly debut: number; readonly fin: number }[];
  /** Position = CENTRE du texte (convention de la lecture du paquet), hauteur et largeur en unités du dessin. */
  readonly textes: readonly { readonly contenu: string; readonly position: PointDxf; readonly angleDeg?: number; readonly hauteur: number; readonly largeur?: number }[];
}
/** Ce que ce module utilise du paquet importPlans (exports de importPlans.mjs), injecté. */
export interface PaquetDxf {
  decoderDxf(octets: Uint8Array): { texte: string; encodage: string; codepage: string | null };
  preparerDxf(texte: string, nom: string, enc: { encodage: string; codepage: string | null }): { page: PageDxf };
}

/** Hauteur visée, en pixels, du texte de référence du DXF (le plus petit quart des textes) : 10 px, lisible avec marge. */
export const TEXTE_DXF_VISE_PX = 10;
/** Marge autour du dessin (px). */
export const MARGE_DXF_PX = 16;

/** Entités du DXF, lues par la préparation de la lecture (paquet importPlans). */
export function lirePageDxf(octets: Uint8Array, nom: string, paquet: PaquetDxf): PageDxf {
  const enc = paquet.decoderDxf(octets);
  return paquet.preparerDxf(enc.texte, nom, { encodage: enc.encodage, codepage: enc.codepage }).page;
}

/** Pixels par unité du dessin pour que le quart le plus petit des textes fasse TEXTE_DXF_VISE_PX ; null sans texte. */
export function pxParUniteLisible(page: PageDxf): number | null {
  const h = page.textes.map((t) => t.hauteur).filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!h.length) return null;
  const ref = h[Math.floor((h.length - 1) / 4)];
  return TEXTE_DXF_VISE_PX / ref;
}

export interface BoiteDxf { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number }
export function boiteDxf(page: PageDxf): BoiteDxf | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const e = (x: number, y: number) => { if (!Number.isFinite(x) || !Number.isFinite(y)) return; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const t of page.traits) { e(t.a.x, t.a.y); e(t.b.x, t.b.y); }
  for (const a of page.arcs) { e(a.centre.x - a.rayon, a.centre.y - a.rayon); e(a.centre.x + a.rayon, a.centre.y + a.rayon); }
  for (const t of page.textes) { const l = (t.largeur ?? 0) / 2, h = t.hauteur / 2; e(t.position.x - l, t.position.y - h); e(t.position.x + l, t.position.y + h); }
  return Number.isFinite(minX) && maxX > minX && maxY > minY ? { minX, minY, maxX, maxY } : null;
}

export interface DessinDxf {
  readonly largeurPx: number; readonly hauteurPx: number; readonly pxParUnite: number;
  /** [x1, y1, x2, y2, épaisseur px] */
  readonly traits: readonly (readonly [number, number, number, number, number])[];
  /** [cx, cy, rayon, angle de début, angle de fin] — angles du canvas (y vers le bas), sens horaire. */
  readonly arcs: readonly (readonly [number, number, number, number, number])[];
  /** Textes CENTRÉS sur (x, y) (textAlign center, textBaseline middle). */
  readonly textes: readonly { readonly x: number; readonly y: number; readonly taille: number; readonly angle: number; readonly contenu: string }[];
}

/**
 * Ordres de dessin du DXF, axe y retourné (le DXF monte, l'écran descend). Échelle : `pxParUnite` donné, sinon côté long
 * ramené à `coteLong`. Les textes de moins de 1 px sont omis (illisibles de toute façon).
 */
export function dessinDxf(page: PageDxf, o: { readonly coteLong?: number; readonly pxParUnite?: number } = {}): DessinDxf | null {
  const b = boiteDxf(page);
  if (!b) return null;
  const L = b.maxX - b.minX, H = b.maxY - b.minY;
  const k = o.pxParUnite ?? ((o.coteLong ?? 1568) - 2 * MARGE_DXF_PX) / Math.max(L, H);
  if (!(k > 0) || !Number.isFinite(k)) return null;
  const X = (x: number) => (x - b.minX) * k + MARGE_DXF_PX, Y = (y: number) => (b.maxY - y) * k + MARGE_DXF_PX;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    largeurPx: Math.round(L * k + 2 * MARGE_DXF_PX), hauteurPx: Math.round(H * k + 2 * MARGE_DXF_PX), pxParUnite: k,
    traits: page.traits.map((t) => [r1(X(t.a.x)), r1(Y(t.a.y)), r1(X(t.b.x)), r1(Y(t.b.y)), Math.max(1, Math.min(8, r1((t.epaisseur ?? 0) * k)))] as const),
    // y retourné : l'angle θ devient -θ ; l'arc trigonométrique [début, fin] devient l'arc horaire [-fin, -début].
    arcs: page.arcs.map((a) => [r1(X(a.centre.x)), r1(Y(a.centre.y)), r1(a.rayon * k), -a.fin, -a.debut] as const),
    textes: page.textes.filter((t) => t.hauteur * k >= 1 && t.contenu.trim()).map((t) => ({
      x: r1(X(t.position.x)), y: r1(Y(t.position.y)), taille: r1(t.hauteur * k), angle: -((t.angleDeg ?? 0) * Math.PI) / 180, contenu: t.contenu.slice(0, 200),
    })),
  };
}
