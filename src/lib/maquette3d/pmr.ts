// src/lib/maquette3d/pmr.ts
// =============================================================================
// Repère PMR de la maquette 3D — module PUR, testé par pmr.test.ts.
//
// Dans les WC et les salles de bains / salles d'eau, on cherche l'espace de manœuvre de 1,50 m de diamètre
// (cercle de giration d'un fauteuil roulant) LIBRE d'obstacles : murs et équipements posés au sol (baignoire,
// douche, WC, meubles). Comme le prévoit la réglementation, le cercle peut passer sous un lavabo ou un lave-mains
// suspendus (vasque, lave-main) ; un tapis n'est pas un obstacle.
// Résultat par pièce : le meilleur emplacement trouvé, conforme (vert) ou non (orange), avec la raison.
// Ce repère est une AIDE de conception : il ne vaut pas attestation d'accessibilité.
// =============================================================================

import { dansPolygone, type Maquette, type MeublePlace, type PieceMaquette, type Pt } from "./modele";
import type { ArticleCatalogue } from "./catalogue";

export const RAYON_PMR_M = 0.75;

export interface CerclePMR {
  readonly piece: string;
  readonly titre: string;
  readonly niveau: number;
  readonly x: number;
  readonly y: number;
  readonly ok: boolean;
  readonly raison: string | null;
}

const sansAccents = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** WC, salle de bains, salle d'eau : pièces où l'espace de 1,50 m est vérifié. */
export function estPiecePMR(p: Pick<PieceMaquette, "titre" | "fonction">): boolean {
  return /\bwc\b|toilette|salle de bains?|\bsdb\b|\bbains?\b|salle d.?eau|\bsde\b|douche/.test(sansAccents(`${p.titre} ${p.fonction}`));
}

/** Équipements suspendus sous lesquels le cercle peut passer. */
const SUSPENDUS = new Set(["vasque", "lave_main", "tapis"]);

function distanceSegment(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

function distanceContour(x: number, y: number, poly: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distanceSegment(x, y, poly[i], poly[(i + 1) % poly.length]));
  return d;
}

/** Les quatre coins (plan) d'un meuble posé. */
export function coinsMeuble(m: MeublePlace, l: number, p: number): Pt[] {
  const r = (m.rotation_deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [[-l / 2, -p / 2], [l / 2, -p / 2], [l / 2, p / 2], [-l / 2, p / 2]].map(([x, z]) => [m.x + x * c + z * s, m.y - (-x * s + z * c)] as Pt);
}

function distanceObstacle(x: number, y: number, coins: readonly Pt[]): number {
  return dansPolygone(x, y, coins) ? 0 : distanceContour(x, y, coins);
}

const fr = (v: number): string => v.toFixed(2).replace(".", ",");

/**
 * Cercle de 1,50 m de chaque WC et salle de bains : meilleur emplacement (plus grand dégagement) sur une grille de
 * 5 cm. `retrait` : demi-épaisseur des murs quand les pièces sont tracées à l'axe des cloisons (visite, Studio).
 */
export function cerclesPMR(
  m: Pick<Maquette, "pieces" | "murs">, meubles: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[],
): CerclePMR[] {
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const out: CerclePMR[] = [];
  for (const p of m.pieces) {
    if (!estPiecePMR(p)) continue;
    const retrait = (m.murs ?? []).some((x) => x.niveau === p.niveau) ? 0.02 : 0.08;
    const obstacles = meubles
      .filter((x) => x.niveau === p.niveau)
      .flatMap((x) => {
        const a = parId.get(x.catalogue);
        if (!a || SUSPENDUS.has(a.forme) || a.dimensions_m[2] < 0.05) return [];
        const coins = coinsMeuble(x, a.dimensions_m[0], a.dimensions_m[1]);
        // Seuls les équipements qui touchent la pièce comptent.
        return coins.some(([cx, cy]) => dansPolygone(cx, cy, p.polygone_m)) || dansPolygone(x.x, x.y, p.polygone_m) ? [coins] : [];
      });
    const xs = p.polygone_m.map((q) => q[0]);
    const ys = p.polygone_m.map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let meilleur = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, d: -Infinity };
    let videMax = -Infinity;
    for (let x = x0; x <= x1 + 1e-9; x += 0.05) {
      for (let y = y0; y <= y1 + 1e-9; y += 0.05) {
        if (!dansPolygone(x, y, p.polygone_m)) continue;
        const murs = distanceContour(x, y, p.polygone_m) - retrait;
        videMax = Math.max(videMax, murs);
        let d = murs;
        for (const o of obstacles) {
          d = Math.min(d, distanceObstacle(x, y, o));
          if (d <= meilleur.d) break;
        }
        if (d > meilleur.d) meilleur = { x, y, d };
      }
    }
    const ok = meilleur.d >= RAYON_PMR_M - 1e-3;
    const raison = ok ? null
      : videMax < RAYON_PMR_M - 1e-3 ? `pièce trop étroite pour un cercle de 1,50 m (${fr(Math.max(0, 2 * videMax))} m au plus large)`
      : "les équipements empiètent sur le cercle de 1,50 m : déplacez-les ou retirez-en un";
    out.push({ piece: p.id, titre: p.titre, niveau: p.niveau, x: Math.round(meilleur.x * 100) / 100, y: Math.round(meilleur.y * 100) / 100, ok, raison });
  }
  return out;
}
