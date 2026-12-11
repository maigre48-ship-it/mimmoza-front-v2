// src/lib/maquette3d/grandesMaquettes.ts
// =============================================================================
// GRANDES-MAQUETTES-1 — Maquette 3D lisible sur un grand plan (bureaux, logements collectifs : 100 pièces et plus).
// Module PUR (testé par grandesMaquettes.test.ts), utilisé par la vue (VisiteMaquette3D.tsx) :
//   * libellés d'affichage : abréviations du plan développées (« Circ. » → « Circulation »), pièces sans nom
//     (« Pièce ») rebaptisées d'après ce qui est SÛR : leur surface, leur forme (étroite) et la pièce nommée voisine ;
//     rien n'est inventé (pas de fonction devinée) ;
//   * pastilles : au-delà de SEUIL_GRANDE_MAQUETTE pièces sur le niveau, on ne montre que les pastilles assez grandes
//     à l'écran et qui ne se chevauchent pas (les plus grandes pièces d'abord, la pièce choisie toujours) ;
//   * liste des pièces : filtre par nom, code ou surface.
// =============================================================================

import { aire, centre, estExterieure, type PieceMaquette, type Pt } from "./modele";

/** Au-delà de ce nombre de pièces sur le niveau affiché, les pastilles sont triées (sinon : toutes, comme avant). */
export const SEUIL_GRANDE_MAQUETTE = 24;
/** Au-delà de ce nombre de pièces, la liste propose un filtre. */
export const SEUIL_FILTRE_LISTE = 20;
/** Taille minimale d'une pièce à l'écran (côté équivalent, px) pour porter une pastille sur une grande maquette. */
export const TAILLE_MIN_PASTILLE_PX = 26;

export interface LibellePiece {
  /** Libellé affiché (liste, pastille, barre du bas). */
  readonly titre: string;
  /** Précision facultative (pièce sans nom : « Sans nom sur le plan · près de … »). */
  readonly detail?: string;
  /** Vrai si le plan ne donne pas de nom à la pièce. */
  readonly sansNom: boolean;
}

const fr = (v: number, d = 0): string => v.toFixed(d).replace(".", ",");

/** Nom absent ou générique (« Pièce », « Pièce 3 », « Piece ») : la pièce n'a pas de nom sur le plan. */
export function estSansNom(titre: string): boolean {
  return /^\s*(pi[eè]ce(\s*\d+)?)?\s*$/i.test(titre);
}

/** Abréviations courantes des plans d'architecte (mot entier, point final facultatif). */
const ABREVIATIONS: readonly (readonly [RegExp, string])[] = [
  [/\bcirc\.?(?=\s|$|\d)/i, "Circulation"],
  [/\basc\.?(?=\s|$|\d)/i, "Ascenseur"],
  [/\besc\.?(?=\s|$|\d)/i, "Escalier"],
  [/\bd[eé]g\.?(?=\s|$|\d)|\bdgt\.?(?=\s|$|\d)/i, "Dégagement"],
  [/\brgt\.?(?=\s|$|\d)/i, "Rangement"],
  [/\bsanit\.?(?=\s|$|\d)/i, "Sanitaires"],
  [/\bvest\.?(?=\s|$|\d)/i, "Vestiaire"],
  [/\bplac\.?(?=\s|$|\d)/i, "Placard"],
];

/** « Circ. » → « Circulation », « Esc. 1 » → « Escalier 1 » ; le reste est gardé tel quel. */
export function developperAbreviations(titre: string): string {
  let t = titre;
  for (const [re, mot] of ABREVIATIONS) {
    t = t.replace(re, (m: string, decalage: number, tout: string) =>
      (decalage === 0 ? mot : mot.toLowerCase()) + (/\d/.test(tout.charAt(decalage + m.length)) ? " " : ""));
  }
  return t.replace(/\s{2,}/g, " ").trim();
}

/** Longueur et largeur de la pièce, mesurées le long de son plus long côté (rectangle orienté approché). */
export function dimensions(poly: readonly Pt[]): { longueur: number; largeur: number } {
  let ux = 1;
  let uy = 0;
  let max = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const l = Math.hypot(x2 - x1, y2 - y1);
    if (l > max) { max = l; ux = (x2 - x1) / l; uy = (y2 - y1) / l; }
  }
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const [x, y] of poly) {
    const a = x * ux + y * uy;
    const b = -x * uy + y * ux;
    a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
  }
  const L = Math.max(0, a1 - a0);
  const l = Math.max(0, b1 - b0);
  return L >= l ? { longueur: L, largeur: l } : { longueur: l, largeur: L };
}

/** Distance d'un point au bord d'un polygone (0 s'il est dedans n'est PAS testé : distance au contour). */
function distanceAuBord(x: number, y: number, poly: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
    d = Math.min(d, Math.hypot(x1 + t * dx - x, y1 + t * dy - y));
  }
  return d;
}

/**
 * Libellés d'affichage de toutes les pièces. Une pièce sans nom devient « Local 16 m² » (« Local étroit 14 m² » si elle
 * fait moins de 1,80 m de large et au moins trois fois plus long que large), avec en précision la pièce nommée la plus
 * proche (à moins de 4 m) du même niveau : de quoi la retrouver sur le plan papier.
 */
export function libellesPieces(pieces: readonly PieceMaquette[]): Map<string, LibellePiece> {
  const res = new Map<string, LibellePiece>();
  const nommees = pieces.filter((p) => !estSansNom(p.titre));
  for (const p of pieces) {
    if (!estSansNom(p.titre)) {
      res.set(p.id, { titre: developperAbreviations(p.titre), sansNom: false });
      continue;
    }
    const { longueur, largeur } = dimensions(p.polygone_m);
    const etroit = largeur > 0 && largeur < 1.8 && longueur >= 3 * largeur;
    const s = p.surface_m2 < 10 ? fr(p.surface_m2, 1).replace(/,0$/, "") : fr(p.surface_m2);
    const [cx, cy] = centre(p.polygone_m);
    let voisine: PieceMaquette | null = null;
    let dMin = 4;
    for (const q of nommees) {
      if (q.niveau !== p.niveau) continue;
      const d = distanceAuBord(cx, cy, q.polygone_m);
      if (d < dMin) { dMin = d; voisine = q; }
    }
    res.set(p.id, {
      titre: `${etroit ? "Local étroit" : "Local"} ${s} m²`,
      detail: `Sans nom sur le plan${voisine ? ` · près de « ${developperAbreviations(voisine.titre)} »` : ""}`,
      sansNom: true,
    });
  }
  return res;
}

// ───────────────────────── Pastilles ─────────────────────────

export interface CandidatPastille {
  readonly id: string;
  /** Centre de la pastille ronde à l'écran (px). */
  readonly x: number;
  readonly y: number;
  /** Largeur de l'étiquette à l'écran (px) : 28 pour la pastille seule, plus avec le nom. */
  readonly largeur: number;
  /** Plus grand = servi d'abord. */
  readonly priorite: number;
}

/**
 * Pastilles retenues : par priorité décroissante, une pastille n'est gardée que si son étiquette (rond de 28 px à
 * gauche, nom éventuel à droite) ne chevauche aucune pastille déjà gardée, à `marge` px près.
 */
export function choisirPastilles(cands: readonly CandidatPastille[], marge = 4, hauteur = 28): Set<string> {
  const ordre = [...cands].sort((a, b) => b.priorite - a.priorite || a.id.localeCompare(b.id));
  const gardees: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const res = new Set<string>();
  for (const c of ordre) {
    const r = { x0: c.x - hauteur / 2 - marge, y0: c.y - hauteur / 2 - marge, x1: c.x - hauteur / 2 + c.largeur + marge, y1: c.y + hauteur / 2 + marge };
    if (gardees.some((g) => r.x0 < g.x1 && g.x0 < r.x1 && r.y0 < g.y1 && g.y0 < r.y1)) continue;
    gardees.push(r);
    res.add(c.id);
  }
  return res;
}

/** Priorité d'une pastille : la pièce choisie d'abord, puis les plus grandes ; une pièce sans nom passe après. */
export function prioritePastille(p: Pick<PieceMaquette, "surface_m2">, sansNom: boolean, choisie: boolean): number {
  return choisie ? 1e9 : p.surface_m2 * (sansNom ? 0.5 : 1);
}

/** Largeur approchée (px) d'une pastille nommée (rond + écart + nom en 13 px gras), bornée. */
export function largeurPastille(titre: string, nommee: boolean): number {
  return nommee ? Math.min(28 + 6 + 16 + titre.length * 7.2, 300) : 28;
}

// ───────────────────────── Liste ─────────────────────────

const sansAccents = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Filtre de la liste des pièces : chaque mot doit se retrouver dans le libellé (accents et casse ignorés) ; un nombre
 * seul retrouve aussi la surface arrondie (« 16 » → les pièces de 16 m²) et le numéro de la pastille.
 */
export function filtrePiece(recherche: string): (titre: string, surface: number, numero: number) => boolean {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  if (!mots.length) return () => true;
  return (titre, surface, numero) => {
    const t = sansAccents(titre);
    return mots.every((m) => t.includes(m) || (/^\d+$/.test(m) && (Math.round(surface) === Number(m) || numero === Number(m))));
  };
}

// ───────────────────────── Occlusion ambiante (NOUE-TOIT-1, 11/12/2026) ─────────────────────────

/** Emprise (m², plus grand niveau, pièces extérieures exclues) au-delà de laquelle l'occlusion ambiante GTAO est coupée. */
export const SEUIL_GTAO_EMPRISE_M2 = 1500;
/** Nombre de pièces (tous niveaux) au-delà duquel l'occlusion ambiante GTAO est coupée. */
export const SEUIL_GTAO_PIECES = 60;

/**
 * Faut-il garder l'occlusion ambiante haute qualité (GTAO) ? Non pour une grande maquette (bureaux, collectif) : la
 * passe est coûteuse à l'écran et peu visible à l'échelle d'un bâtiment de 2 000 m². Le reste du rendu haute qualité
 * (anticrénelage, ombres) est conservé.
 */
export function occlusionAmbianteConseillee(pieces: readonly Pick<PieceMaquette, "niveau" | "fonction" | "titre" | "polygone_m">[]): boolean {
  if (pieces.length > SEUIL_GTAO_PIECES) return false;
  const parNiveau = new Map<number, number>();
  for (const p of pieces) if (!estExterieure(p)) parNiveau.set(p.niveau, (parNiveau.get(p.niveau) ?? 0) + aire(p.polygone_m));
  return Math.max(0, ...parNiveau.values()) <= SEUIL_GTAO_EMPRISE_M2;
}
