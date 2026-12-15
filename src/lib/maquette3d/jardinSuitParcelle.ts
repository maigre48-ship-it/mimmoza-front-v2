// src/lib/maquette3d/jardinSuitParcelle.ts
// =============================================================================
// Le jardin suit la parcelle — module PUR, testé par placementParcelle.test.ts.
// Quand la parcelle change (choix, pose automatique, flèches ou rotation), la maison reste fixe dans son repère et le
// terrain bouge sous elle : le jardin posé dans l'ancien contour ne vaut plus rien. On le REMPLACE :
//   1. les éléments présents disent ce que l'utilisateur avait coché (allée, terrasse, arbres, garage, piscine,
//      portique) ; la limite (haie ou clôture) suit le réglage de l'extérieur ;
//   2. « Aménager le jardin » est relancé dans le nouveau contour avec ces mêmes cases ;
//   3. tout élément qui sortirait encore du contour est retiré (les éléments de limite, posés SUR la limite, sont
//      jugés sur leur centre).
// Sans élément de jardin posé, rien n'est ajouté. Les meubles de l'intérieur ne bougent jamais.
// À l'ouverture d'une sauvegarde (miseAJourOuverture) : une parcelle d'avant la pose automatique est posée une fois, et
// un jardin resté hors du contour est replacé (PARCELLE-POSE-2, 12/12/2026).
// =============================================================================

import { estJardin, type ArticleCatalogue } from "./catalogue";
import { contourJardin, type ReglagesExterieur } from "./exterieur";
import { amenagerJardin, type ElementJardin } from "./jardinAuto";
import { dansPolygone, type Maquette, type MeublePlace, type Pt } from "./modele";
import { contourPlace, partHorsParcelle } from "./parcelle";

type M = Pick<Maquette, "pieces" | "niveaux" | "ouvertures" | "murs" | "dalles">;

const PAR_ELEMENT: Readonly<Record<ElementJardin, readonly string[]>> = {
  allee: ["allee-gravier", "portillon"],
  terrasse: ["terrasse-bois", "dallage", "salon-jardin", "transat", "parasol"],
  arbres: ["arbre", "arbre-petit", "conifere", "arbuste"],
  garage: ["garage", "portail", "voiture", "voiture-citadine"],
  piscine: ["piscine"],
  portique: ["portique"],
};
const LIMITES = new Set(["haie", "cloture", "portail", "portillon"]);

/** Cases d'« Aménager le jardin » déduites des éléments posés. */
export function elementsPoses(meubles: readonly MeublePlace[]): Record<ElementJardin, boolean> {
  const ids = new Set(meubles.map((m) => m.catalogue));
  const r = {} as Record<ElementJardin, boolean>;
  for (const [e, liste] of Object.entries(PAR_ELEMENT) as [ElementJardin, readonly string[]][]) r[e] = liste.some((id) => ids.has(id));
  return r;
}

/** Coins d'un élément l × p pivoté (axe l = (cos r, sin r) en plan, comme la scène). */
export function coinsElement(m: MeublePlace, a: ArticleCatalogue): Pt[] {
  const [l, p] = a.dimensions_m;
  const r = (m.rotation_deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return ([[-l / 2, -p / 2], [l / 2, -p / 2], [l / 2, p / 2], [-l / 2, p / 2]] as Pt[]).map(([u, w]) => [m.x + u * c + w * s, m.y + u * s - w * c] as Pt);
}

/** Un élément de jardin tient-il dans le contour ? (élément de limite : son centre ; sinon ses 4 coins, à 5 cm près) */
export function dansContour(m: MeublePlace, a: ArticleCatalogue, contour: readonly Pt[]): boolean {
  if (LIMITES.has(a.id) || a.forme === "haie" || a.forme === "cloture") return dansPolygone(m.x, m.y, contour) || pres(m.x, m.y, contour, 0.5);
  return coinsElement(m, a).every(([x, y]) => dansPolygone(x, y, contour) || pres(x, y, contour, 0.05));
}

function pres(x: number, y: number, c: readonly Pt[], tol: number): boolean {
  for (let i = 0; i < c.length; i++) {
    const [ax, ay] = c[i];
    const [bx, by] = c[(i + 1) % c.length];
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
    if (Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) <= tol) return true;
  }
  return false;
}

export interface JardinReplace {
  readonly meubles: readonly MeublePlace[];
  /** Faux : aucun élément de jardin n'était posé, rien n'a changé. */
  readonly change: boolean;
  readonly poses: number;
  readonly retires: number;
  readonly notes: readonly string[];
}

/** Remplace le jardin dans le contour actuel de l'extérieur (parcelle placée, ou rectangle sans parcelle). */
export function reposerJardin(
  m: M, meubles: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[],
  reglages: Pick<ReglagesExterieur, "parcelle" | "jardin_m" | "limite">,
): JardinReplace {
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const duJardin = meubles.filter((x) => { const a = parId.get(x.catalogue); return !!a && estJardin(a); });
  if (!duJardin.length) return { meubles, change: false, poses: 0, retires: 0, notes: [] };
  const res = amenagerJardin(m, meubles, catalogue, reglages, elementsPoses(duJardin));
  const contour = contourJardin(m, reglages);
  const gardes = res.meubles.filter((x) => {
    const a = parId.get(x.catalogue);
    return !a || !estJardin(a) || dansContour(x, a, contour);
  });
  const retires = res.meubles.length - gardes.length;
  return {
    meubles: gardes, change: true, poses: res.poses - retires, retires,
    notes: [...res.notes, ...(retires ? [`${retires} élément(s) retiré(s) faute de place dans la parcelle.`] : [])],
  };
}

/** Nombre d'éléments de jardin hors du contour du jardin (parcelle placée, sinon rectangle autour du bâtiment). */
export function elementsHorsContour(
  m: M, meubles: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[],
  reglages: Pick<ReglagesExterieur, "parcelle" | "jardin_m">,
): number {
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const contour = contourJardin(m, reglages);
  return meubles.filter((x) => { const a = parId.get(x.catalogue); return !!a && estJardin(a) && !dansContour(x, a, contour); }).length;
}

/**
 * Mise à jour d'une sauvegarde à l'ouverture (appareil ou compte) — PARCELLE-POSE-2, 12/12/2026 :
 *   · « poser » : parcelle Mimmoza sans marque `pose` (enregistrée avant la pose automatique : la parcelle était
 *     seulement glissée sous la maison, le jardin posé autour du bâtiment), ou posée automatiquement mais dont la maison
 *     dépasse. Une parcelle réglée à la main (« manuel ») n'est jamais reposée : le choix de l'utilisateur est gardé ;
 *   · « jardin » : parcelle en place, mais des éléments du jardin sortent de son contour — même si la maison tient ;
 *   · null : rien à faire.
 */
export function miseAJourOuverture(
  m: M, meubles: readonly MeublePlace[], catalogue: readonly ArticleCatalogue[],
  reglages: Pick<ReglagesExterieur, "parcelle" | "jardin_m">,
): "poser" | "jardin" | null {
  const p = reglages.parcelle;
  if (!p) return null;
  if (p.source === "mimmoza" && (!p.pose || (p.pose === "auto" && partHorsParcelle(m, contourPlace(p)) > 0))) return "poser";
  return elementsHorsContour(m, meubles, catalogue, reglages) > 0 ? "jardin" : null;
}
