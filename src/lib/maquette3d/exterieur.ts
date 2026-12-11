// src/lib/maquette3d/exterieur.ts
// =============================================================================
// Extérieur de la maquette 3D — module PUR, testé par exterieur.test.ts.
//   1. FAÇADES   : enduits, briques, pierre, bardages, béton ; pour tout le bâtiment ou façade par façade
//                  (nord, sud, est, ouest) ; soubassement facultatif au rez-de-chaussée.
//   2. MENUISERIES : couleur des châssis, volets (battants, roulants), garde-corps (verre, barreaux, plein).
//   3. TOITURE   : plat (acrotère, gravier), 2 pans, 4 pans ; tuiles, ardoise, zinc ; pente ; sens du faîtage.
//   4. JARDIN    : terrain (pelouse, gravier, dallage) autour du bâtiment, sur une marge réglable, OU à la forme
//                  de la parcelle (parcelle.ts) ; limite en haie, clôture ou rien.
// Les réglages voyagent avec la maquette (maquette-3d.json → « exterieur ») et se sauvegardent sur l'appareil.
// La toiture couvre l'emprise du niveau le plus haut (rectangle orienté) : sur un plan en L, elle est simplifiée.
// =============================================================================

import { aire, cadre, cadreMaquette, dansPolygone, estExterieure, type Maquette, type Pt } from "./modele";
import type { FinitionMur } from "./finitions";
import { contourPlace, lireParcelle, type ReglageParcelle } from "./parcelle";

export type Orientation = "N" | "S" | "E" | "O";
export const ORIENTATIONS: readonly Orientation[] = ["N", "S", "E", "O"];
export const LIBELLE_ORIENTATION: Record<Orientation, string> = { N: "Nord", S: "Sud", E: "Est", O: "Ouest" };

/** Revêtement de façade : même forme qu'une finition de mur (même moteur de matières). */
export interface FinitionFacade extends Omit<FinitionMur, "famille" | "dessin"> {
  readonly famille: "Enduit" | "Brique et pierre" | "Bardage" | "Béton";
  readonly dessin: "enduit" | "brique" | "pierre" | "bardage" | "beton";
}

export const FACADES: readonly FinitionFacade[] = [
  { id: "enduit-blanc", nom: "Enduit blanc", famille: "Enduit", dessin: "enduit", teinte: "#f3f1ec", module_m: 2 },
  { id: "enduit-ivoire", nom: "Enduit ivoire", famille: "Enduit", dessin: "enduit", teinte: "#ece2cc", module_m: 2 },
  { id: "enduit-sable", nom: "Enduit sable", famille: "Enduit", dessin: "enduit", teinte: "#dcc8a4", module_m: 2 },
  { id: "enduit-gris", nom: "Enduit gris clair", famille: "Enduit", dessin: "enduit", teinte: "#cfcfcb", module_m: 2 },
  { id: "enduit-ocre", nom: "Enduit ocre rose", famille: "Enduit", dessin: "enduit", teinte: "#d9a98a", module_m: 2 },
  { id: "enduit-anthracite", nom: "Enduit anthracite", famille: "Enduit", dessin: "enduit", teinte: "#55575c", module_m: 2 },
  { id: "brique-rouge", nom: "Brique rouge", famille: "Brique et pierre", dessin: "brique", teinte: "#ffffff", module_m: 1.2 },
  { id: "pierre-claire", nom: "Pierre de taille", famille: "Brique et pierre", dessin: "pierre", teinte: "#ffffff", module_m: 1.6 },
  { id: "bardage-naturel", nom: "Bardage bois naturel", famille: "Bardage", dessin: "bardage", teinte: "#c69a6a", module_m: 1.2 },
  { id: "bardage-gris", nom: "Bardage bois grisé", famille: "Bardage", dessin: "bardage", teinte: "#9b968e", module_m: 1.2 },
  { id: "bardage-noir", nom: "Bardage noir", famille: "Bardage", dessin: "bardage", teinte: "#2f3033", module_m: 1.2 },
  { id: "beton-banche", nom: "Béton banché", famille: "Béton", dessin: "beton", teinte: "#b9b6b0", module_m: 2.4 },
];

export interface Menuiserie {
  readonly id: string;
  readonly nom: string;
  readonly teinte: string;
  readonly metal: number;
  readonly rugosite: number;
}

export const MENUISERIES: readonly Menuiserie[] = [
  { id: "alu-anthracite", nom: "Alu anthracite", teinte: "#3b3e44", metal: 0.6, rugosite: 0.4 },
  { id: "blanc", nom: "Blanc", teinte: "#f2f2ef", metal: 0.05, rugosite: 0.35 },
  { id: "noir", nom: "Noir mat", teinte: "#1d1d20", metal: 0.3, rugosite: 0.55 },
  { id: "alu-gris", nom: "Alu gris", teinte: "#8d9096", metal: 0.85, rugosite: 0.35 },
  { id: "bois", nom: "Bois", teinte: "#9a6a43", metal: 0, rugosite: 0.6 },
  { id: "vert-anglais", nom: "Vert anglais", teinte: "#2f4a3a", metal: 0.1, rugosite: 0.45 },
];

export type TypeVolets = "aucun" | "battants" | "roulants";
export type TypeGardeCorps = "verre" | "barreaux" | "plein";
export type FormeToit = "aucun" | "plat" | "2pans" | "4pans";
export type Couverture = "tuile" | "ardoise" | "zinc";
export type Terrain = "aucun" | "pelouse" | "gravier" | "dallage";
export type Limite = "haie" | "cloture" | "aucune";

export const COULEURS_VOLETS: readonly { id: string; nom: string; teinte: string }[] = [
  { id: "blanc", nom: "Blanc", teinte: "#efefec" },
  { id: "gris", nom: "Gris", teinte: "#8b8e93" },
  { id: "bleu", nom: "Bleu charron", teinte: "#4e6d85" },
  { id: "vert", nom: "Vert amande", teinte: "#a7b98f" },
  { id: "bordeaux", nom: "Bordeaux", teinte: "#6d2d34" },
  { id: "bois", nom: "Bois", teinte: "#9a6a43" },
];

export const COUVERTURES: readonly { id: Couverture; nom: string; teinte: string }[] = [
  { id: "tuile", nom: "Tuiles terre cuite", teinte: "#b8613f" },
  { id: "ardoise", nom: "Ardoise", teinte: "#4a4e56" },
  { id: "zinc", nom: "Zinc à joint debout", teinte: "#a7abb0" },
];

export interface ReglagesExterieur {
  readonly facade: string;
  /** Revêtement d'une façade en particulier (sinon : celui de tout le bâtiment). */
  readonly facadesParCote: Readonly<Partial<Record<Orientation, string>>>;
  /** Soubassement du rez-de-chaussée (60 cm), ou null. */
  readonly soubassement: string | null;
  readonly menuiserie: string;
  readonly volets: TypeVolets;
  readonly couleurVolets: string;
  readonly gardeCorps: TypeGardeCorps;
  readonly toit: FormeToit;
  readonly couverture: Couverture;
  readonly pente_deg: number;
  /** Faîtage dans le sens de la longueur (défaut) ou de la largeur. */
  readonly faitageLong: boolean;
  readonly terrain: Terrain;
  /** Marge de terrain autour du bâtiment (m), quand il n'y a pas de parcelle. */
  readonly jardin_m: number;
  /** Jardin à la forme de la parcelle (sinon rectangle autour du bâtiment). */
  readonly parcelle: ReglageParcelle | null;
  /** Limite posée par « Aménager le jardin ». */
  readonly limite: Limite;
  /** L'utilisateur a choisi la forme du jardin (sinon la parcelle sélectionnée est prise d'office, si elle existe). */
  readonly parcelleChoisie: boolean;
  /** Recul minimal (m) de la maison aux limites quand on la pose automatiquement sur la parcelle. */
  readonly recul_m: number;
}

export const EXTERIEUR_DEFAUT: ReglagesExterieur = {
  facade: "enduit-blanc", facadesParCote: {}, soubassement: null,
  menuiserie: "alu-anthracite", volets: "aucun", couleurVolets: "gris", gardeCorps: "verre",
  toit: "2pans", couverture: "tuile", pente_deg: 35, faitageLong: true,
  terrain: "aucun", jardin_m: 6, parcelle: null, limite: "haie", parcelleChoisie: false, recul_m: 3,
};

/** Emprise (m²) au-delà de laquelle le toit proposé d'office est un toit-terrasse (immeubles, bureaux, plateaux). */
export const EMPRISE_TOIT_TERRASSE_M2 = 250;

/**
 * Réglages d'origine d'une maquette : ceux du fichier, sinon les réglages par défaut — avec un toit-terrasse d'office
 * pour une grande emprise (un 2 pans sur 2 000 m² ferait un toit de 20 m de haut).
 */
export function exterieurDOrigine(m: Pick<Maquette, "exterieur" | "pieces" | "niveaux">): ReglagesExterieur {
  if (m.exterieur) return lireExterieur(m.exterieur);
  const haut = [...m.niveaux].sort((a, b) => b.niveau - a.niveau)[0];
  const emprise = haut ? m.pieces.filter((p) => p.niveau === haut.niveau && !estExterieure(p)).reduce((s, p) => s + aire(p.polygone_m), 0) : 0;
  return emprise > EMPRISE_TOIT_TERRASSE_M2 ? { ...EXTERIEUR_DEFAUT, toit: "plat" } : EXTERIEUR_DEFAUT;
}

const FACADE_PAR_ID = new Map(FACADES.map((f) => [f.id, f]));
export const facadeParId = (id: string | null | undefined): FinitionFacade | undefined => (id ? FACADE_PAR_ID.get(id) : undefined);
export const menuiserieParId = (id: string): Menuiserie => MENUISERIES.find((m) => m.id === id) ?? MENUISERIES[0];
export const couleurVolets = (id: string): string => COULEURS_VOLETS.find((c) => c.id === id)?.teinte ?? COULEURS_VOLETS[0].teinte;

export function cleExterieur(visiteId: string): string {
  return `mimmoza.maquette3d.exterieur.v1.${visiteId}`;
}

const parmi = <T extends string>(v: unknown, liste: readonly T[], defaut: T): T => (typeof v === "string" && (liste as readonly string[]).includes(v) ? (v as T) : defaut);

/** Lit des réglages (fichier ou sauvegarde) : chaque champ invalide reprend sa valeur par défaut. */
export function lireExterieur(brut: unknown): ReglagesExterieur {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return EXTERIEUR_DEFAUT;
  const o = brut as Record<string, unknown>;
  const d = EXTERIEUR_DEFAUT;
  const cotes: Partial<Record<Orientation, string>> = {};
  const brutCotes = o["facadesParCote"];
  if (brutCotes && typeof brutCotes === "object") {
    for (const c of ORIENTATIONS) {
      const v = (brutCotes as Record<string, unknown>)[c];
      if (typeof v === "string" && FACADE_PAR_ID.has(v)) cotes[c] = v;
    }
  }
  const nombre = (v: unknown, min: number, max: number, defaut: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : defaut);
  return {
    facade: typeof o["facade"] === "string" && FACADE_PAR_ID.has(o["facade"]) ? o["facade"] : d.facade,
    facadesParCote: cotes,
    soubassement: typeof o["soubassement"] === "string" && FACADE_PAR_ID.has(o["soubassement"]) ? o["soubassement"] : null,
    menuiserie: parmi(o["menuiserie"], MENUISERIES.map((m) => m.id), d.menuiserie),
    volets: parmi(o["volets"], ["aucun", "battants", "roulants"] as const, d.volets),
    couleurVolets: parmi(o["couleurVolets"], COULEURS_VOLETS.map((c) => c.id), d.couleurVolets),
    gardeCorps: parmi(o["gardeCorps"], ["verre", "barreaux", "plein"] as const, d.gardeCorps),
    toit: parmi(o["toit"], ["aucun", "plat", "2pans", "4pans"] as const, d.toit),
    couverture: parmi(o["couverture"], ["tuile", "ardoise", "zinc"] as const, d.couverture),
    pente_deg: nombre(o["pente_deg"], 10, 55, d.pente_deg),
    faitageLong: typeof o["faitageLong"] === "boolean" ? o["faitageLong"] : d.faitageLong,
    terrain: parmi(o["terrain"], ["aucun", "pelouse", "gravier", "dallage"] as const, d.terrain),
    jardin_m: nombre(o["jardin_m"], 1, 30, d.jardin_m),
    recul_m: nombre(o["recul_m"], 0, 20, d.recul_m),
    parcelle: lireParcelle(o["parcelle"]),
    limite: parmi(o["limite"], ["haie", "cloture", "aucune"] as const, d.limite),
    parcelleChoisie: o["parcelleChoisie"] === true,
  };
}

/** Orientation d'une face de mur d'après sa normale en plan (x = est, y = nord). */
export function orientation(nx: number, ny: number): Orientation {
  return Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? "E" : "O") : ny > 0 ? "N" : "S";
}

/** Revêtement d'une façade orientée. */
export function facadeDe(r: ReglagesExterieur, o: Orientation): FinitionFacade {
  return facadeParId(r.facadesParCote[o]) ?? facadeParId(r.facade) ?? FACADES[0];
}

// ───────────────────────── Emprises ─────────────────────────

function pointsNiveau(m: Pick<Maquette, "pieces" | "murs" | "dalles">, niveau: number): Pt[] {
  return lignesNiveau(m, niveau).flat();
}

/**
 * Contours d'un niveau (dalles, sinon murs de façade, sinon pièces intérieures), chacun gardé à part : les arêtes se
 * lisent À L'INTÉRIEUR d'un contour (TOIT-NIVEAUX-1, 11/12/2026 — avant, la « plus longue arête » se cherchait aussi
 * entre le dernier sommet d'une pièce et le premier de la suivante : sur un étage de deux pièces 6 × 12 m, cette
 * diagonale de 13,4 m tournait toute la toiture de 27°). Un mur est un contour ouvert de deux points.
 */
function lignesNiveau(m: Pick<Maquette, "pieces" | "murs" | "dalles">, niveau: number): Pt[][] {
  const dalles = (m.dalles ?? []).filter((d) => d.niveau === niveau).map((d) => [...d.polygone_m]);
  if (dalles.length) return dalles;
  const murs = (m.murs ?? []).filter((x) => x.niveau === niveau && x.nature === "facade");
  if (murs.length) {
    // Axe des façades + demi-épaisseur : on vise le nu extérieur.
    return murs.map((x) => [x.a, x.b]);
  }
  return m.pieces.filter((p) => p.niveau === niveau && !estExterieure(p)).map((p) => [...p.polygone_m]);
}

/** Angle (rad, ramené dans [−45°, 45°[) de la plus longue arête des contours d'un niveau : repère du bâtiment. */
export function angleNiveau(m: Pick<Maquette, "pieces" | "murs" | "dalles">, niveau: number): number {
  let theta = 0;
  let best = 0;
  for (const l of lignesNiveau(m, niveau)) {
    const n = l.length > 2 ? l.length : l.length - 1;
    for (let i = 0; i < n; i++) {
      const a = l[i];
      const b = l[(i + 1) % l.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > best + 1e-9) { best = L; theta = Math.atan2(b[1] - a[1], b[0] - a[0]); }
    }
  }
  const q = Math.PI / 2;
  return ((((theta + Math.PI / 4) % q) + q) % q) - Math.PI / 4;
}

/** Emprise au sol du bâtiment (tous niveaux, balcons et terrasses exclus) : [xmin, ymin, xmax, ymax]. */
export function empriseBatiment(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">): [number, number, number, number] {
  const pts = m.niveaux.flatMap((n) => pointsNiveau(m, n.niveau));
  return cadre(pts.length ? pts : m.pieces.flatMap((p) => p.polygone_m));
}

/** Zone de jardin : l'emprise de tout le projet (balcons et terrasses compris) élargie de `marge` mètres. */
export function zoneJardin(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">, marge: number): [number, number, number, number] {
  const [x0, y0, x1, y1] = cadre([...m.pieces.flatMap((p) => p.polygone_m), ...m.niveaux.flatMap((n) => pointsNiveau(m, n.niveau))]);
  return [x0 - marge, y0 - marge, x1 + marge, y1 + marge];
}

export interface CadreToit {
  readonly niveau: number;
  /** Altitude du haut des murs du niveau le plus haut. */
  readonly altitude: number;
  /** Angle (rad) du grand côté en plan, et centre / dimensions du rectangle orienté (nu extérieur des murs). */
  readonly theta: number;
  readonly cx: number;
  readonly cy: number;
  readonly W: number;
  readonly D: number;
}

/** Rectangle orienté de l'emprise du niveau le plus haut, pour poser la toiture. */
export function cadreToit(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">): CadreToit | null {
  const haut = [...m.niveaux].sort((a, b) => b.niveau - a.niveau)[0];
  if (!haut) return null;
  const pts = pointsNiveau(m, haut.niveau);
  if (pts.length < 3) return null;
  // Orientation : côté le plus long parmi les arêtes de chaque contour (pièces, murs ou dalle).
  const theta = angleNiveau(m, haut.niveau);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const loc = pts.map(([x, y]) => [x * c + y * s, -x * s + y * c] as Pt);
  const [u0, v0, u1, v1] = cadre(loc);
  const surEp = (m.murs ?? []).some((x) => x.niveau === haut.niveau) ? Math.max(...(m.murs ?? []).filter((x) => x.niveau === haut.niveau && x.nature === "facade").map((x) => x.epaisseur_m / 2), 0.1) : 0.11;
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  let W = u1 - u0 + 2 * surEp;
  let D = v1 - v0 + 2 * surEp;
  let t = theta;
  if (D > W) { [W, D] = [D, W]; t += Math.PI / 2; }
  return { niveau: haut.niveau, altitude: haut.altitude_m + haut.hauteur_m, theta: t, cx: cu * c - cv * s, cy: cu * s + cv * c, W, D };
}

/**
 * Toitures du niveau le plus haut : un rectangle si l'emprise est (presque) rectangulaire, sinon jusqu'à 3 ailes
 * (plan en L, en T, en U) prises sur une grille de 25 cm dans le repère du bâtiment — chaque aile reçoit son toit,
 * les toits se croisent à la jonction comme sur une maison à ailes.
 */
export function cadresToit(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">): CadreToit[] {
  const c0 = cadreToit(m);
  if (!c0) return [];
  const haut = c0.niveau;
  const polys = m.pieces.filter((p) => p.niveau === haut && !estExterieure(p)).map((p) => p.polygone_m);
  if (!polys.length) return [c0];
  const c = Math.cos(c0.theta);
  const s = Math.sin(c0.theta);
  const versLoc = ([x, y]: Pt): Pt => [(x - c0.cx) * c + (y - c0.cy) * s, -(x - c0.cx) * s + (y - c0.cy) * c];
  const locaux = polys.map((p) => p.map(versLoc));
  const [u0, v0, u1, v1] = cadre(locaux.flat());
  // Grille de 25 cm, élargie pour les grandes emprises (immeubles, bureaux) : 40 000 cellules au plus. Avant, une
  // grande emprise retombait sur UN rectangle couvrant tout (cours et patios compris) : « énorme masse » de toiture.
  const pas = Math.max(0.25, Math.sqrt(((u1 - u0) * (v1 - v0)) / 40000));
  const nu = Math.max(1, Math.round((u1 - u0) / pas));
  const nv = Math.max(1, Math.round((v1 - v0) / pas));
  if (nu * nv > 40000) return [c0];
  const plein: boolean[][] = [];
  let total = 0;
  for (let j = 0; j < nv; j++) {
    plein.push([]);
    for (let i = 0; i < nu; i++) {
      const x = u0 + (i + 0.5) * pas;
      const y = v0 + (j + 0.5) * pas;
      const dedans = locaux.some((p) => dansPolygone(x, y, p));
      plein[j].push(dedans);
      if (dedans) total++;
    }
  }
  // Presque rectangulaire : un seul toit.
  if (total >= 0.88 * nu * nv) return [c0];
  const facades = (m.murs ?? []).filter((x) => x.niveau === haut && x.nature === "facade");
  const surEp = facades.length ? Math.max(...facades.map((x) => x.epaisseur_m / 2), 0.1) : 0.11;
  const pris = plein.map((r) => r.map(() => false));
  const ailes: CadreToit[] = [];
  let couvert = 0;
  for (let k = 0; k < 4 && couvert < 0.95 * total; k++) {
    // Plus grand rectangle de cellules pleines (non encore couvertes de préférence) : histogrammes ligne par ligne.
    let meilleur = { aire: 0, i0: 0, j0: 0, i1: 0, j1: 0, utile: 0 };
    const hauteur = new Array<number>(nu).fill(0);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) hauteur[i] = plein[j][i] ? hauteur[i] + 1 : 0;
      for (let i = 0; i < nu; i++) {
        let h = Infinity;
        for (let i2 = i; i2 < nu && hauteur[i2] > 0; i2++) {
          h = Math.min(h, hauteur[i2]);
          const aire = h * (i2 - i + 1);
          if (aire <= meilleur.aire) continue;
          // Cellules nouvelles couvertes (on ne refait pas une aile déjà couverte).
          let utile = 0;
          for (let jj = j - h + 1; jj <= j; jj++) for (let ii = i; ii <= i2; ii++) if (!pris[jj][ii]) utile++;
          if (utile < aire * 0.4) continue;
          meilleur = { aire, i0: i, i1: i2, j0: j - h + 1, j1: j, utile };
        }
      }
    }
    if (meilleur.aire === 0 || (meilleur.i1 - meilleur.i0 + 1) * pas < 2 || (meilleur.j1 - meilleur.j0 + 1) * pas < 2) break;
    for (let jj = meilleur.j0; jj <= meilleur.j1; jj++) for (let ii = meilleur.i0; ii <= meilleur.i1; ii++) {
      if (!pris[jj][ii]) couvert++;
      pris[jj][ii] = true;
    }
    const a0 = u0 + meilleur.i0 * pas;
    const a1 = u0 + (meilleur.i1 + 1) * pas;
    const b0 = v0 + meilleur.j0 * pas;
    const b1 = v0 + (meilleur.j1 + 1) * pas;
    const cu = (a0 + a1) / 2;
    const cv = (b0 + b1) / 2;
    let W = a1 - a0 + 2 * surEp;
    let D = b1 - b0 + 2 * surEp;
    let t = c0.theta;
    if (D > W) { [W, D] = [D, W]; t += Math.PI / 2; }
    ailes.push({ niveau: haut, altitude: c0.altitude, theta: t, cx: c0.cx + cu * c - cv * s, cy: c0.cy + cu * s + cv * c, W, D });
  }
  return ailes.length ? ailes : [c0];
}

// ───────────────────────── Placement au jardin ─────────────────────────

export interface RectPlan { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** Contour du jardin dans le repère de la maquette : la parcelle placée, sinon le rectangle autour du bâtiment. */
export function contourJardin(m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">, r: Pick<ReglagesExterieur, "parcelle" | "jardin_m">): Pt[] {
  if (r.parcelle) return contourPlace(r.parcelle);
  const [x0, y0, x1, y1] = zoneJardin(m, r.jardin_m);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** Vrai si les quatre coins (et le centre) du rectangle sont dans le contour. */
export function rectDansContour(r: RectPlan, contour: readonly Pt[]): boolean {
  const e = 1e-6;
  return ([[r.x0 + e, r.y0 + e], [r.x1 - e, r.y0 + e], [r.x1 - e, r.y1 - e], [r.x0 + e, r.y1 - e], [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]] as Pt[])
    .every(([x, y]) => dansPolygone(x, y, contour));
}

/** Vrai si le rectangle touche le bâtiment (pièces du rez-de-chaussée, balcons compris, avec 20 cm de garde). */
export function toucheBatiment(m: Pick<Maquette, "pieces" | "niveaux">, r: RectPlan): boolean {
  const n0 = Math.min(...m.niveaux.map((n) => n.niveau));
  const g = 0.2;
  const pts: Pt[] = [];
  for (let x = r.x0 - g; x <= r.x1 + g + 1e-9; x += Math.max(0.1, (r.x1 - r.x0 + 2 * g) / 6)) for (let y = r.y0 - g; y <= r.y1 + g + 1e-9; y += Math.max(0.1, (r.y1 - r.y0 + 2 * g) / 6)) pts.push([x, y]);
  return m.pieces.some((p) => p.niveau === n0 && pts.some(([x, y]) => dansPolygone(x, y, p.polygone_m)));
}

/** Premier emplacement libre au jardin (contour) pour un élément l × p (sans rotation) autour de (x0, y0), hors du bâtiment. */
export function emplacementJardin(
  m: Pick<Maquette, "pieces" | "niveaux">, zone: readonly Pt[], occupes: readonly RectPlan[],
  l: number, p: number, x0: number, y0: number,
): [number, number] | null {
  for (let k = 0; k <= 80; k++) {
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const x = x0 + i * 0.25;
      const y = y0 + j * 0.25;
      const r = { x0: x - l / 2, x1: x + l / 2, y0: y - p / 2, y1: y + p / 2 };
      if (!rectDansContour(r, zone)) continue;
      if (occupes.some((o) => r.x0 < o.x1 && o.x0 < r.x1 && r.y0 < o.y1 && o.y0 < r.y1)) continue;
      if (toucheBatiment(m, r)) continue;
      return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    }
  }
  return null;
}

// ───────────────────────── Cadrage de la vue d'ensemble (QA-MAQUETTE-1, 11/12/2026) ─────────────────────────

/**
 * Zone cadrée par la vue d'ensemble, en plan [xmin, ymin, xmax, ymax] : le niveau affiché ; avec `terrain`, tout le
 * terrain (parcelle placée, sinon le jardin autour du bâtiment) et le bâtiment. Sans cela, une parcelle de 2 419 m²
 * choisie restait hors champ : on ne voyait ni la bordure orange ni le jardin, seulement le toit de la maison.
 */
export function zoneCadree(
  m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">, r: Pick<ReglagesExterieur, "parcelle" | "jardin_m" | "terrain">,
  niveau: number, terrain: boolean,
): [number, number, number, number] {
  if (!terrain || (!r.parcelle && r.terrain === "aucun")) return cadreMaquette(m, niveau);
  const [x0, y0, x1, y1] = cadreMaquette(m);
  return cadre([...contourJardin(m, r), [x0, y0], [x1, y1]]);
}

/** Distance caméra–cible pour voir un disque de `rayon` mètres (champ vertical `fovDeg`, rapport largeur / hauteur). */
export function distanceCadrage(rayon: number, fovDeg: number, aspect: number): number {
  const fov = (fovDeg * Math.PI) / 180;
  return (rayon / Math.tan(fov / 2)) * (aspect < 1 ? 1.25 / aspect : 1.1);
}

/** Part de la largeur au-delà de laquelle un panneau ne « couvre » plus la droite (téléphone : panneau en bas, pleine largeur). */
export const PART_MAX_PANNEAU_DROITE = 0.6;

/**
 * Part de la hauteur au-delà de laquelle une feuille du bas (et l'en-tête au-dessus) ne « couvre » plus : il ne resterait
 * qu'un bandeau trop mince pour y cadrer quoi que ce soit, on garde alors tout le canvas (VISITE-MOBILE-1).
 */
export const PART_MAX_COUVERT_VERTICAL = 0.8;

/** Zone libre de la vue : décalages de l'image (setViewOffset), rapport largeur / hauteur, part de hauteur visible. */
export interface ZoneVisible {
  /** Décalage horizontal de l'image (px) : la cible tombe au centre de la zone libre, à gauche du panneau. */
  readonly decalage_px: number;
  /** Décalage vertical de l'image (px, positif = image remontée) : la cible tombe au centre de la bande libre. */
  readonly decalage_y_px: number;
  /** Rapport largeur / hauteur de la zone libre. */
  readonly aspect: number;
  /** Hauteur de la zone libre / hauteur du canvas (1 sans feuille du bas), pour le champ vertical (champVisibleDeg). */
  readonly part_hauteur: number;
}

/**
 * Zone VISIBLE de la vue quand un panneau ouvert couvre une partie du canvas (VISITE-RESTES-1, puis VISITE-MOBILE-1,
 * 11/12/2026) :
 *   - `couvertDroite` : largeur couverte (px) par un panneau latéral, du bord gauche du panneau au bord droit du canvas ;
 *   - `couvertBas` : hauteur couverte (px) par une feuille du bas (téléphone), de son bord haut au bas du canvas ;
 *   - `couvertHaut` : hauteur couverte (px) par l'en-tête, prise en compte SEULEMENT avec une feuille du bas (sur
 *     bureau, le cadrage reste celui d'avant).
 * Renvoie le décalage horizontal (`decalage_px`) et vertical (`decalage_y_px`) de l'image (camera.setViewOffset) pour
 * que la cible de la caméra tombe au centre de la zone libre, le rapport largeur / hauteur de cette zone et la part de
 * hauteur visible (distance de cadrage). Panneau absent, négatif ou trop large / trop haut : ignoré.
 */
export function cadrageZoneVisible(largeur: number, hauteur: number, couvertDroite: number, couvertBas = 0, couvertHaut = 0): ZoneVisible {
  const w = Math.max(1, largeur);
  const h = Math.max(1, hauteur);
  const c = Number.isFinite(couvertDroite) && couvertDroite > 0 && couvertDroite <= w * PART_MAX_PANNEAU_DROITE ? couvertDroite : 0;
  const bas = Number.isFinite(couvertBas) && couvertBas > 0 ? couvertBas : 0;
  const haut = bas > 0 && Number.isFinite(couvertHaut) && couvertHaut > 0 ? couvertHaut : 0;
  const [b, t] = bas + haut <= h * PART_MAX_COUVERT_VERTICAL ? [bas, haut] : [0, 0];
  const hl = h - b - t;
  return { decalage_px: c / 2, decalage_y_px: (b - t) / 2, aspect: (w - c) / hl, part_hauteur: hl / h };
}

/**
 * Champ vertical (degrés) de la seule bande visible quand elle n'occupe que `partHauteur` de la hauteur : à passer à
 * distanceCadrage pour que tout le cadre tienne dans la bande (et non dans tout l'écran, feuille comprise).
 */
export function champVisibleDeg(fovDeg: number, partHauteur: number): number {
  const k = Number.isFinite(partHauteur) && partHauteur > 0 ? Math.min(1, partHauteur) : 1;
  const demi = (fovDeg * Math.PI) / 360;
  return (Math.atan(Math.tan(demi) * k) * 360) / Math.PI;
}

/**
 * Recul maximal de la caméra : 80 m, et davantage quand le cadrage l'exige. Avant, la limite fixe de 80 m tronquait la
 * vue d'ensemble d'un bâtiment de bureaux de 90 × 60 m (cadrage à ~180 m) : on n'en voyait qu'un angle.
 */
export function reculMaximal(distance: number): number {
  return Math.max(80, Math.ceil(distance * 1.25));
}
