// src/lib/maquette3d/architecture.ts
// =============================================================================
// Éléments d'architecture posés contre les façades — module PUR, testé par architecture.test.ts.
//   * adosser() : place un élément (balcon, auvent, marquise, brise-soleil, jardinière…) contre la façade la
//     plus proche d'un point, dos au mur, face vers l'extérieur — utilisé à l'ajout et pendant le glisser ;
//   * proposerBalcons() : un balcon devant chaque porte-fenêtre (baie) des étages qui donne sur le vide.
// Orientation : rotation 0 = face de l'élément vers le sud (−y), dos au nord ; 90 = face vers l'est.
// =============================================================================

import { estArchitecture, type ArticleCatalogue } from "./catalogue";
import { estExterieure, niveauRez, nouvelIdMeuble, pieceSous, troncons, type Maquette, type MeublePlace, type Pt } from "./modele";

type M = Pick<Maquette, "pieces" | "ouvertures" | "murs" | "niveaux">;

export interface Facade {
  readonly a: Pt;
  readonly b: Pt;
  /** Normale unitaire vers l'extérieur. */
  readonly n: Pt;
  /** Demi-épaisseur du mur : le nu extérieur est à axe + n × demi. */
  readonly demi: number;
  readonly type: string;
}

/** Tronçons de façade d'un niveau (murs extérieurs, ouvertures comprises), avec leur côté dehors. */
export function facadesNiveau(m: M, niveau: number): Facade[] {
  const out: Facade[] = [];
  for (const t of troncons(m, niveau)) {
    if (!t.exterieur || t.type === "garde_corps") continue;
    const dx = t.b[0] - t.a[0];
    const dy = t.b[1] - t.a[1];
    const L = Math.hypot(dx, dy);
    if (L < 0.1) continue;
    const nx = -dy / L;
    const ny = dx / L;
    const mx = (t.a[0] + t.b[0]) / 2;
    const my = (t.a[1] + t.b[1]) / 2;
    const demi = (t.epaisseur ?? 0.22) / 2;
    const cote = (k: number): boolean => {
      const p = pieceSous(m, niveau, mx + k * nx * (demi + 0.2), my + k * ny * (demi + 0.2));
      return !p || estExterieure(p);
    };
    const k = cote(1) && !cote(-1) ? 1 : cote(-1) && !cote(1) ? -1 : 0;
    if (!k) continue;
    out.push({ a: t.a, b: t.b, n: [k * nx, k * ny], demi, type: t.type });
  }
  return out;
}

/** Rotation (degrés) d'un élément dont la face regarde dans la direction n. */
export function rotationVers(n: Pt): number {
  return Math.round(((Math.atan2(n[0], -n[1]) * 180) / Math.PI + 360) % 360);
}

export interface Adossement {
  readonly x: number;
  readonly y: number;
  readonly rotation_deg: number;
}

/**
 * Élément de profondeur p posé contre la façade la plus proche de (x, y) au niveau donné : dos sur le nu
 * extérieur, centré sur la projection du point (gardé sur la longueur de la façade alignée).
 */
export function adosser(m: M, niveau: number, x: number, y: number, p: number, prefere: readonly string[] = []): Adossement | null {
  const facades = facadesNiveau(m, niveau);
  let meilleur: { f: Facade; t: number; d: number; L: number } | null = null;
  for (const f of facades) {
    const dx = f.b[0] - f.a[0];
    const dy = f.b[1] - f.a[1];
    const L = Math.hypot(dx, dy);
    const t = Math.max(0, Math.min(1, ((x - f.a[0]) * dx + (y - f.a[1]) * dy) / (L * L)));
    // Façades préférées (ex. porte-fenêtre pour un balcon, porte pour un auvent) : avantage de 4 m.
    const d = Math.hypot(f.a[0] + t * dx - x, f.a[1] + t * dy - y) - (prefere.includes(f.type) ? 4 : 0);
    if (!meilleur || d < meilleur.d - 1e-9) meilleur = { f, t, d, L };
  }
  if (!meilleur) return null;
  const { f, t } = meilleur;
  const px = f.a[0] + t * (f.b[0] - f.a[0]);
  const py = f.a[1] + t * (f.b[1] - f.a[1]);
  const recul = f.demi + p / 2 + 0.005;
  return {
    x: Math.round((px + f.n[0] * recul) * 100) / 100,
    y: Math.round((py + f.n[1] * recul) * 100) / 100,
    rotation_deg: rotationVers(f.n),
  };
}

/**
 * Un balcon devant chaque porte-fenêtre (baie) des étages, si rien n'est déjà dehors à cet endroit
 * (balcon ou terrasse du plan, balcon déjà posé). Balcon de 2,4 m, ou balcon filant de 4 m devant une baie large.
 */
export function proposerBalcons(m: M, existants: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[]): { meubles: MeublePlace[]; poses: number } {
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const balcon = parId.get("balcon");
  const filant = parId.get("balcon-filant");
  const n0 = niveauRez(m.niveaux);
  const nouveaux: MeublePlace[] = [];
  const deja = (niveau: number, x: number, y: number): boolean =>
    [...existants, ...nouveaux].some((e) => {
      const a = parId.get(e.catalogue);
      return e.niveau === niveau && !!a && estArchitecture(a) && /^balcon/.test(a.id) && Math.hypot(e.x - x, e.y - y) < 1.8;
    });
  for (const info of m.niveaux) {
    if (info.niveau <= n0) continue; // rez-de-chaussée et sous-sols (enterrés) : pas de balcon — VISITE-NUIT-1
    for (const f of facadesNiveau(m, info.niveau)) {
      if (f.type !== "baie") continue;
      const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
      const mx = (f.a[0] + f.b[0]) / 2;
      const my = (f.a[1] + f.b[1]) / 2;
      // Déjà un balcon ou une terrasse du plan devant la baie ?
      const devant = pieceSous(m, info.niveau, mx + f.n[0] * (f.demi + 0.6), my + f.n[1] * (f.demi + 0.6));
      if (devant) continue;
      const article = L + 0.6 > 2.6 && filant ? filant : balcon;
      if (!article) continue;
      const p = article.dimensions_m[1];
      const recul = f.demi + p / 2 + 0.005;
      const x = Math.round((mx + f.n[0] * recul) * 100) / 100;
      const y = Math.round((my + f.n[1] * recul) * 100) / 100;
      if (deja(info.niveau, x, y)) continue;
      nouveaux.push({ id: nouvelIdMeuble(), catalogue: article.id, niveau: info.niveau, x, y, rotation_deg: rotationVers(f.n) });
    }
  }
  return { meubles: [...existants, ...nouveaux], poses: nouveaux.length };
}
