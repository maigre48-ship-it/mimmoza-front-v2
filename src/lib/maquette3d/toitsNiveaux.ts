// src/lib/maquette3d/toitsNiveaux.ts
// =============================================================================
// Toitures des niveaux en retrait (TOIT-NIVEAUX-1, 11/12/2026) — module PUR, testé par toitsNiveaux.test.ts.
// Quand un étage est plus petit que le niveau du dessous (étage en retrait, R+1 sur une seule aile d'un L, attique),
// la partie du niveau inférieur qui dépasse reçoit sa propre couverture :
//   · par défaut une TOITURE-TERRASSE accessible, au niveau du plancher du dessus (dalle + dallage), bordée d'un
//     acrotère / garde-corps sur ses bords extérieurs — jamais contre la façade de l'étage du dessus ;
//   · avec un toit en pente (2 ou 4 pans), un APPENTIS (un pan adossé à la façade de l'étage) quand la partie basse est
//     un rectangle simple adossé sur un côté entier, libre sur les trois autres, et assez peu profond pour qu'un pan
//     de pente raisonnable tienne sous les allèges de l'étage ; sinon, terrasse.
//   · réglage « Parties basses » (VISITE-NUIT-1) : automatique (ci-dessus), toit-terrasse partout, ou appentis partout
//     où c'est géométriquement possible (même sous un toit principal plat), terrasse ailleurs (etatPartiesBasses).
// Le dernier niveau garde sa toiture (exterieur.ts / noues.ts). Méthode : coordonnées compressées dans le repère du
// bâtiment — exacte pour un plan orthogonal (le cas courant), en marches d'escalier de 50 cm au plus sinon.
// =============================================================================

import { angleNiveau, type PartiesBasses, type ReglagesExterieur } from "./exterieur";
import { dansPolygone, estExterieure, estHumide, type Maquette, type Ouverture, type PieceMaquette, type Pt } from "./modele";

/** Rectangle de terrasse, dans le repère du bâtiment (u, v) et en plan (4 sommets, sens trigonométrique). */
export interface RectBas {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly poly: readonly Pt[];
}

/** Acrotère d'une terrasse basse : axe [a, b] en plan (bouts déjà raccordés), épaisseur, normale vers le dehors. */
export interface AcrotereBas {
  readonly a: Pt;
  readonly b: Pt;
  readonly ep: number;
  readonly dehors: Pt;
}

/** Appentis : un pan adossé à la façade de l'étage, de l'égout (côté libre opposé) au mur. */
export interface AppentisBas {
  /** Rectangle couvert, repère (u, v) du bâtiment. */
  readonly rect: RectBas;
  /** Côté adossé à l'étage : u0, u1 (pignons à v0 / v1) ou v0, v1 (pignons à u0 / u1). */
  readonly adosse: "u0" | "u1" | "v0" | "v1";
  /** Pente retenue (°) : celle des réglages, réduite pour que le haut du pan reste sous les allèges de l'étage. */
  readonly pente_deg: number;
  /** Retrait du haut du pan : demi-épaisseur de la façade de l'étage (le pan s'arrête sur son nu extérieur). */
  readonly epHaut: number;
  /** Épaisseur des façades du niveau : les pignons de l'appentis se posent sur leur nu extérieur. */
  readonly ep: number;
}

export interface ToitBas {
  readonly niveau: number;
  /** Haut des murs du niveau (dessous de la dalle de couverture). */
  readonly base: number;
  /** Plancher du niveau du dessus : niveau fini de la terrasse (avant dallage). */
  readonly sol: number;
  /** Repère du bâtiment : u = (cos θ, sin θ), v = (−sin θ, cos θ) en plan. */
  readonly theta: number;
  readonly rects: readonly RectBas[];
  /** Acrotères des bords extérieurs (vide pour un appentis). */
  readonly acroteres: readonly AcrotereBas[];
  readonly appentis: AppentisBas | null;
}

/** Épaisseur du dallage sur plots de la terrasse basse, posé sur le plancher du dessus (exterieur3d.ts). */
export const DALLAGE_TERRASSE_M = 0.03;
/** Rejingot : le seuil d'une porte-fenêtre sur terrasse dépasse le dallage fini de 2 cm (l'eau ne rentre pas). */
export const REJINGOT_M = 0.02;
/** Haut d'une fenêtre sans hauteur donnée (scene.ts : 2,15 m) et hauteur minimale d'un passage de porte-fenêtre. */
const HAUT_MENUISERIE_DEFAUT_M = 2.15;
const PASSAGE_MIN_M = 2.0;

/** Plus petite largeur gardée pour une terrasse basse : en deçà, c'est un écart d'épaisseur de mur, pas un retrait. */
export const LARGEUR_MIN_TERRASSE_M = 0.3;
/** Hauteur au-dessus du plancher de l'étage que le haut d'un appentis ne dépasse pas (couverture et solin compris, sous une allège de 90 cm). */
export const MONTEE_MAX_APPENTIS_M = 0.7;
/** Pente en dessous de laquelle un appentis n'est plus raisonnable (tuiles, ardoises) : on fait une terrasse. */
export const PENTE_MIN_APPENTIS_DEG = 12;

const EP_FACADE_DEFAUT = 0.22;
const SOUDURE_M = 0.05;
const PAS_OBLIQUE_M = 0.5;
const CELLULES_MAX = 200_000;
/** Largeur sous laquelle une bande hors des pièces, entre deux parties du bâtiment, est un mur et non un dehors. */
const FENTE_MAX_M = 0.45;

type Contour = readonly Pt[];

/** Épaisseur des façades d'un niveau : murs explicites, sinon 22 cm (murs déduits des pièces). */
function epaisseurFacade(m: Pick<Maquette, "murs">, niveau: number): number {
  const f = (m.murs ?? []).filter((x) => x.niveau === niveau && x.nature === "facade");
  return f.length ? Math.max(...f.map((x) => x.epaisseur_m)) : EP_FACADE_DEFAUT;
}

/** Coordonnées triées, soudées à 5 cm près (un bord d'étage à 4,00 m et un bord de RDC à 4,03 m font un seul bord). */
function souder(vals: number[]): number[] {
  vals.sort((a, b) => a - b);
  const out: number[] = [];
  let groupe: number[] = [];
  for (const v of vals) {
    if (groupe.length && v - groupe[groupe.length - 1] > SOUDURE_M) {
      out.push(groupe.reduce((s, x) => s + x, 0) / groupe.length);
      groupe = [];
    }
    groupe.push(v);
  }
  if (groupe.length) out.push(groupe.reduce((s, x) => s + x, 0) / groupe.length);
  return out;
}

/**
 * Toitures des parties basses : pour chaque niveau (hors dernier et hors sous-sols), la part de son emprise que le
 * niveau du dessus ne couvre pas. Emprise d'un niveau : pièces intérieures + dalles (contour du Studio) ; couverture par
 * le niveau du dessus : toutes ses pièces (balcons et terrasses compris : leur dalle couvre déjà) + ses dalles.
 * `r` : forme du toit (appentis possible en 2 / 4 pans) et pente. Aucun retrait : liste vide.
 */
export function toitsBas(
  m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">,
  r: Pick<ReglagesExterieur, "toit" | "pente_deg"> & { readonly partiesBasses?: PartiesBasses } = { toit: "plat", pente_deg: 35 },
): ToitBas[] {
  if (r.toit === "aucun") return [];
  const mode = r.partiesBasses ?? "auto";
  const essayerAppentis = mode === "appentis" || (mode === "auto" && (r.toit === "2pans" || r.toit === "4pans"));
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const out: ToitBas[] = [];
  for (let k = 0; k + 1 < niveaux.length; k++) {
    const info = niveaux[k];
    const dessus = niveaux[k + 1];
    // Sous-sol : sa partie qui déborde est sous le jardin, pas une terrasse.
    if (info.niveau < 0) continue;
    const bas: Contour[] = [
      ...m.pieces.filter((p) => p.niveau === info.niveau && !estExterieure(p) && p.polygone_m.length >= 3).map((p) => p.polygone_m),
      ...(m.dalles ?? []).filter((d) => d.niveau === info.niveau && d.nature !== "balcon" && d.polygone_m.length >= 3).map((d) => d.polygone_m),
    ];
    if (!bas.length) continue;
    const haut: Contour[] = [
      ...m.pieces.filter((p) => p.niveau === dessus.niveau && p.polygone_m.length >= 3).map((p) => p.polygone_m),
      ...(m.dalles ?? []).filter((d) => d.niveau === dessus.niveau && d.polygone_m.length >= 3).map((d) => d.polygone_m),
    ];
    const t = partieDecouverte(m, info.niveau, dessus.niveau, bas, haut);
    if (!t) continue;
    const base = info.altitude_m + info.hauteur_m;
    const sol = Math.max(base, dessus.altitude_m);
    const appentis = essayerAppentis ? appentisPossible(t, r.pente_deg, epaisseurFacade(m, dessus.niveau), epaisseurFacade(m, info.niveau)) : null;
    out.push({ niveau: info.niveau, base, sol, theta: t.theta, rects: t.rects, acroteres: appentis ? [] : t.acroteres, appentis });
  }
  return out;
}

interface Decouverte {
  readonly theta: number;
  readonly rects: RectBas[];
  readonly acroteres: AcrotereBas[];
  /** Pour chaque rectangle, nature des 4 côtés : « haut » (contre l'étage), « dehors », « mixte » (ou contre une autre terrasse). */
  readonly cotes: Map<RectBas, Record<"u0" | "u1" | "v0" | "v1", "haut" | "dehors" | "mixte">>;
}

function partieDecouverte(
  m: Pick<Maquette, "pieces" | "murs" | "dalles">, niveau: number, niveauDessus: number, bas: readonly Contour[], haut: readonly Contour[],
): Decouverte | null {
  const theta = angleNiveau(m, niveau);
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const versLoc = ([x, y]: Pt): Pt => [x * c + y * s, -x * s + y * c];
  const versPlan = (u: number, v: number): Pt => [u * c - v * s, u * s + v * c];
  const basL = bas.map((p) => p.map(versLoc));
  const hautL = haut.map((p) => p.map(versLoc));
  const dans = (polys: readonly Contour[], u: number, v: number): boolean => polys.some((p) => dansPolygone(u, v, p));

  // Grille : sommets des deux niveaux ; arêtes obliques (hors repère) → pas régulier de 50 cm sur l'emprise.
  const us: number[] = [];
  const vs: number[] = [];
  let oblique = false;
  for (const p of [...basL, ...hautL]) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      us.push(a[0]);
      vs.push(a[1]);
      if (Math.abs(b[0] - a[0]) > 0.02 && Math.abs(b[1] - a[1]) > 0.02) oblique = true;
    }
  }
  if (oblique) {
    const [umin, umax] = [Math.min(...us), Math.max(...us)];
    const [vmin, vmax] = [Math.min(...vs), Math.max(...vs)];
    for (let u = umin; u < umax; u += PAS_OBLIQUE_M) us.push(u);
    for (let v = vmin; v < vmax; v += PAS_OBLIQUE_M) vs.push(v);
  }
  const U = souder(us);
  const V = souder(vs);
  const nu = U.length - 1;
  const nv = V.length - 1;
  if (nu < 1 || nv < 1 || nu * nv > CELLULES_MAX) return null;

  // État de chaque cellule (centre) : 0 dehors, 1 sous l'étage, 2 découverte (niveau sans étage au-dessus).
  const etat: number[][] = [];
  let nDecouvertes = 0;
  for (let j = 0; j < nv; j++) {
    const ligne: number[] = [];
    const v = (V[j] + V[j + 1]) / 2;
    for (let i = 0; i < nu; i++) {
      const u = (U[i] + U[i + 1]) / 2;
      const e = dans(hautL, u, v) ? 1 : dans(basL, u, v) ? 2 : 0;
      if (e === 2) nDecouvertes++;
      ligne.push(e);
    }
    etat.push(ligne);
  }
  // Fentes étroites hors de toute pièce (murs entre des pièces dessinées au nu intérieur) : rattachées à leurs voisines
  // (sous l'étage si l'une l'est, découvertes sinon) — sans quoi un acrotère se dresserait sur chaque cloison.
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (etat[j][i] !== 0) continue;
    const paire = (a: number, b: number): number => (a && b ? (a === 1 || b === 1 ? 1 : 2) : 0);
    const enU = U[i + 1] - U[i] < FENTE_MAX_M && i > 0 && i + 1 < nu ? paire(etat[j][i - 1], etat[j][i + 1]) : 0;
    const enV = V[j + 1] - V[j] < FENTE_MAX_M && j > 0 && j + 1 < nv ? paire(etat[j - 1][i], etat[j + 1][i]) : 0;
    const e = enU || enV;
    if (e) { etat[j][i] = e; if (e === 2) nDecouvertes++; }
  }
  if (!nDecouvertes) return null;

  // Rectangles : bandes de cellules découvertes ligne par ligne, prolongées vers le haut tant que la bande est identique.
  const rectsGrille: { i0: number; i1: number; j0: number; j1: number }[] = [];
  let ouverts = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
  for (let j = 0; j < nv; j++) {
    const suivants = new Map<string, { i0: number; i1: number; j0: number; j1: number }>();
    for (let i = 0; i < nu; ) {
      if (etat[j][i] !== 2) { i++; continue; }
      let i1 = i;
      while (i1 + 1 < nu && etat[j][i1 + 1] === 2) i1++;
      const cle = `${i}:${i1}`;
      const r = ouverts.get(cle);
      if (r) { r.j1 = j; ouverts.delete(cle); suivants.set(cle, r); }
      else { const n = { i0: i, i1, j0: j, j1: j }; rectsGrille.push(n); suivants.set(cle, n); }
      i = i1 + 1;
    }
    ouverts = suivants;
  }
  // Bandes trop étroites (écart d'épaisseur de mur entre deux niveaux) : oubliées, et rendues « sous l'étage ».
  const gardes = rectsGrille.filter((g) => Math.min(U[g.i1 + 1] - U[g.i0], V[g.j1 + 1] - V[g.j0]) >= LARGEUR_MIN_TERRASSE_M);
  for (const g of rectsGrille) {
    if (gardes.includes(g)) continue;
    for (let j = g.j0; j <= g.j1; j++) for (let i = g.i0; i <= g.i1; i++) etat[j][i] = 1;
  }
  if (!gardes.length) return null;

  const rects: RectBas[] = gardes.map((g) => {
    const [u0, u1, v0, v1] = [U[g.i0], U[g.i1 + 1], V[g.j0], V[g.j1 + 1]];
    return { u0, v0, u1, v1, poly: [versPlan(u0, v0), versPlan(u1, v0), versPlan(u1, v1), versPlan(u0, v1)] };
  });
  const voisin = (i: number, j: number): number => (i < 0 || j < 0 || i >= nu || j >= nv ? 0 : etat[j][i]);

  // Nature des côtés de chaque rectangle (pour l'appentis).
  const cotes = new Map<RectBas, Record<"u0" | "u1" | "v0" | "v1", "haut" | "dehors" | "mixte">>();
  gardes.forEach((g, k) => {
    const nature = (cellules: [number, number][]): "haut" | "dehors" | "mixte" => {
      const e = cellules.map(([i, j]) => voisin(i, j));
      return e.every((x) => x === 1) ? "haut" : e.every((x) => x === 0) ? "dehors" : "mixte";
    };
    const col = (i: number): [number, number][] => Array.from({ length: g.j1 - g.j0 + 1 }, (_, d) => [i, g.j0 + d]);
    const lig = (j: number): [number, number][] => Array.from({ length: g.i1 - g.i0 + 1 }, (_, d) => [g.i0 + d, j]);
    cotes.set(rects[k], { u0: nature(col(g.i0 - 1)), u1: nature(col(g.i1 + 1)), v0: nature(lig(g.j0 - 1)), v1: nature(lig(g.j1 + 1)) });
  });

  // Bords extérieurs : arêtes de cellules découvertes dont la voisine est dehors (pas sous l'étage), fusionnées.
  const ep = epaisseurFacade(m, niveau);
  const epHaut = epaisseurFacade(m, niveauDessus);
  const facades = (m.murs ?? []).filter((x) => x.niveau === niveau && x.nature === "facade").map((x) => ({ ...x, a: versLoc(x.a), b: versLoc(x.b) }));
  const etatPoint = (u: number, v: number): number => {
    const i = U.findIndex((x, k) => k < nu && u >= x && u < U[k + 1]);
    const j = V.findIndex((x, k) => k < nv && v >= x && v < V[k + 1]);
    return i < 0 || j < 0 ? 0 : etat[j][i];
  };
  const acroteres: AcrotereBas[] = [];
  /** Un segment d'arête : le long de u (horizontal, à v = cste) ou de v ; `n` = normale dehors (±1). */
  const pousser = (le: "u" | "v", fixe: number, d0: number, d1: number, n: number): void => {
    // Murs de façade explicites : l'acrotère se pose sur l'axe du mur parallèle le plus proche (le contour peut être
    // un nu de mur), avec son épaisseur.
    let axe = fixe;
    let epA = ep;
    for (const f of facades) {
      const [fu0, fv0] = f.a;
      const [fu1, fv1] = f.b;
      const para = le === "u" ? Math.abs(fv1 - fv0) < 0.02 : Math.abs(fu1 - fu0) < 0.02;
      if (!para) continue;
      const pos = le === "u" ? (fv0 + fv1) / 2 : (fu0 + fu1) / 2;
      const [m0, m1] = le === "u" ? [Math.min(fu0, fu1), Math.max(fu0, fu1)] : [Math.min(fv0, fv1), Math.max(fv0, fv1)];
      if (Math.abs(pos - fixe) <= f.epaisseur_m && m1 > d0 + 0.05 && m0 < d1 - 0.05) {
        axe = pos;
        epA = f.epaisseur_m;
        break;
      }
    }
    // Bouts : angle de la terrasse (sortant ou rentrant) → les bords le long de u sont prolongés d'une demi-épaisseur
    // et ceux le long de v raccourcis d'autant (ni trou ni double épaisseur à l'angle) ; contre l'étage → raccourci de
    // la demi-épaisseur de sa façade (l'acrotère bute sur son nu extérieur, il ne la traverse pas).
    const bout = (x: number, sens: number): number => {
      const e = 0.05;
      const [pu, pv] = le === "u" ? [x + sens * e, fixe - n * e] : [fixe - n * e, x + sens * e];
      if (etatPoint(pu, pv) === 1) return x - sens * (epHaut / 2);
      return x + sens * (le === "u" ? epA / 2 : -epA / 2);
    };
    const a0 = bout(d0, -1);
    const a1 = bout(d1, 1);
    if (a1 - a0 < 0.05) return;
    const [a, b] = le === "u" ? [versPlan(a0, axe), versPlan(a1, axe)] : [versPlan(axe, a0), versPlan(axe, a1)];
    const dehors = le === "u" ? versPlan(0, n) : versPlan(n, 0);
    acroteres.push({ a, b, ep: epA, dehors });
  };
  // Arêtes à v = V[j] (le long de u) : cellule (i, j) découverte et (i, j − 1) dehors → normale −v, etc.
  for (let j = 0; j <= nv; j++) {
    for (const n of [-1, 1]) {
      let debut = -1;
      for (let i = 0; i <= nu; i++) {
        const dedans = i < nu && (n < 0 ? voisin(i, j) === 2 && voisin(i, j - 1) === 0 : voisin(i, j - 1) === 2 && voisin(i, j) === 0);
        if (dedans && debut < 0) debut = i;
        if (!dedans && debut >= 0) { pousser("u", V[j], U[debut], U[i], n); debut = -1; }
      }
    }
  }
  for (let i = 0; i <= nu; i++) {
    for (const n of [-1, 1]) {
      let debut = -1;
      for (let j = 0; j <= nv; j++) {
        const dedans = j < nv && (n < 0 ? voisin(i, j) === 2 && voisin(i - 1, j) === 0 : voisin(i - 1, j) === 2 && voisin(i, j) === 0);
        if (dedans && debut < 0) debut = j;
        if (!dedans && debut >= 0) { pousser("v", U[i], V[debut], V[j], n); debut = -1; }
      }
    }
  }
  return { theta, rects, acroteres, cotes };
}

/**
 * Appentis possible ? Un seul rectangle, adossé à l'étage sur un côté entier, libre (dehors) sur les trois autres ; pente
 * des réglages, réduite pour que le haut du pan (au nu de la façade de l'étage) reste à MONTEE_MAX_APPENTIS_M au-dessus
 * du plancher de l'étage ; en deçà de PENTE_MIN_APPENTIS_DEG, non (terrasse). Le pan part du haut des murs du niveau
 * (qui montent jusqu'au plancher du dessus : `sol`).
 */
function appentisPossible(t: Decouverte, pente_deg: number, epHaut: number, ep: number): AppentisBas | null {
  if (t.rects.length !== 1) return null;
  const rect = t.rects[0];
  const c = t.cotes.get(rect);
  if (!c) return null;
  const adosses = (Object.keys(c) as ("u0" | "u1" | "v0" | "v1")[]).filter((k) => c[k] === "haut");
  const libres = (Object.keys(c) as ("u0" | "u1" | "v0" | "v1")[]).filter((k) => c[k] === "dehors");
  if (adosses.length !== 1 || libres.length !== 3) return null;
  const adosse = adosses[0];
  const profondeur = (adosse[0] === "u" ? rect.u1 - rect.u0 : rect.v1 - rect.v0) - epHaut / 2;
  if (profondeur <= 0.5) return null;
  const max = (Math.atan(MONTEE_MAX_APPENTIS_M / profondeur) * 180) / Math.PI;
  const pente = Math.min(pente_deg, max);
  if (pente < PENTE_MIN_APPENTIS_DEG) return null;
  return { rect, adosse, pente_deg: pente, epHaut, ep };
}

/**
 * État des parties basses pour le panneau Extérieur (VISITE-NUIT-1) : y en a-t-il (le choix ne s'affiche que dans ce
 * cas), combien sont couvertes d'un appentis, et combien restent en terrasse alors que l'appentis est demandé (forme qui
 * ne s'y prête pas : message discret). Toit « aucun » : comme un toit plat (le choix reste visible, sans effet).
 */
export function etatPartiesBasses(
  m: Pick<Maquette, "pieces" | "murs" | "dalles" | "niveaux">,
  r: Pick<ReglagesExterieur, "toit" | "pente_deg" | "partiesBasses">,
): { readonly presentes: number; readonly appentis: number; readonly refusees: number } {
  const T = toitsBas(m, r.toit === "aucun" ? { ...r, toit: "plat" } : r);
  const appentis = T.filter((t) => t.appentis).length;
  return { presentes: T.length, appentis, refusees: r.partiesBasses === "appentis" ? T.length - appentis : 0 };
}

// ───────────────────────── Accès aux terrasses basses (VISITE-NUIT-1) ─────────────────────────

/** Pièce de vie (séjour, salon, salle à manger, chambre, bureau…) : une porte-fenêtre y donne accès à la terrasse. */
export function estPieceDeVie(p: Pick<PieceMaquette, "fonction" | "titre">): boolean {
  if (estExterieure(p) || estHumide(p)) return false;
  return /s[ée]jour|salon|living|salle (?:à|a) manger|chambre|\bch\.? ?\d|suite|bureau|pi[èe]ce de vie|biblioth[èe]que/i.test(`${p.fonction} ${p.titre}`);
}

/** Fenêtre changée en porte-fenêtre : indice dans `ouvertures`, pièce desservie, seuil retenu. */
export interface AccesTerrasse {
  readonly indice: number;
  readonly piece: string;
  readonly niveau: number;
  readonly seuil_m: number;
}

/**
 * Accès aux terrasses basses : quand une pièce de vie d'un étage a une façade qui donne sur une terrasse (toitsBas, sans
 * appentis), UNE fenêtre de cette façade — la plus large — devient une porte-fenêtre (« baie ») dont le seuil est au
 * dallage fini + rejingot, le haut restant celui de la fenêtre (2 m de passage au moins). Choix de l'utilisateur
 * respectés : si la pièce a déjà une porte ou une porte-fenêtre sur cette façade côté terrasse, rien ne change ; salles
 * de bains, WC, cuisines, celliers gardent leurs fenêtres. Rend les ouvertures (nouvelles, la maquette n'est pas
 * modifiée) et la liste des changements.
 */
export function accesTerrasses(
  m: Pick<Maquette, "pieces" | "ouvertures" | "niveaux">, toits: readonly ToitBas[],
): { readonly ouvertures: readonly Ouverture[]; readonly acces: readonly AccesTerrasse[] } {
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  const acces: AccesTerrasse[] = [];
  const out = [...m.ouvertures];
  for (const T of toits) {
    if (T.appentis || !T.rects.length) continue;
    const k = niveaux.findIndex((n) => n.niveau === T.niveau);
    const dessus = k >= 0 ? niveaux[k + 1] : undefined;
    if (!dessus) continue;
    const seuil = Math.max(0, T.sol + DALLAGE_TERRASSE_M - dessus.altitude_m) + REJINGOT_M;
    const surTerrasse = (x: number, y: number): boolean => T.rects.some((r) => dansPolygone(x, y, r.poly));
    // Ouvertures de l'étage qui donnent sur la terrasse : pièce intérieure d'un côté, terrasse de l'autre.
    const groupes = new Map<string, { piece: PieceMaquette; indices: number[]; acces: boolean }>();
    m.ouvertures.forEach((o, i) => {
      if (o.niveau !== dessus.niveau) return;
      const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
      if (L < 0.3) return;
      const [mx, my] = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
      const [nx, ny] = [-(o.b[1] - o.a[1]) / L, (o.b[0] - o.a[0]) / L];
      for (const sens of [1, -1]) {
        // Dehors à 40 cm du nu (mur de 30 cm au plus), pièce à 30 cm de l'autre côté.
        const [ox, oy] = [mx + sens * nx * 0.4, my + sens * ny * 0.4];
        const [ix, iy] = [mx - sens * nx * 0.3, my - sens * ny * 0.3];
        if (!surTerrasse(ox, oy)) continue;
        if (m.pieces.some((p) => p.niveau === dessus.niveau && dansPolygone(ox, oy, p.polygone_m))) continue;
        const piece = m.pieces.find((p) => p.niveau === dessus.niveau && !estExterieure(p) && dansPolygone(ix, iy, p.polygone_m));
        if (!piece) continue;
        // Façade : la pièce et la droite de l'ouverture (normale dehors, distance à l'origine arrondie à 10 cm).
        const [dx, dy] = [sens * nx, sens * ny];
        const cle = `${piece.id}|${Math.round(dx * 100)}|${Math.round(dy * 100)}|${Math.round((mx * dx + my * dy) * 10)}`;
        const g = groupes.get(cle) ?? { piece, indices: [], acces: false };
        if (o.type === "fenetre") g.indices.push(i);
        else g.acces = true;
        groupes.set(cle, g);
        break;
      }
    });
    for (const g of groupes.values()) {
      if (g.acces || !g.indices.length || !estPieceDeVie(g.piece)) continue;
      const largeur = (i: number): number => Math.hypot(m.ouvertures[i].b[0] - m.ouvertures[i].a[0], m.ouvertures[i].b[1] - m.ouvertures[i].a[1]);
      const i = g.indices.reduce((best, j) => (largeur(j) > largeur(best) + 1e-6 ? j : best), g.indices[0]);
      const o = m.ouvertures[i];
      const haut = o.hauteur_m !== undefined ? (o.allege_m ?? 0.9) + o.hauteur_m : HAUT_MENUISERIE_DEFAUT_M;
      const hauteur = Math.min(Math.max(PASSAGE_MIN_M, haut - seuil), Math.max(PASSAGE_MIN_M, dessus.hauteur_m - seuil - 0.05));
      out[i] = { niveau: o.niveau, type: "baie", a: o.a, b: o.b, allege_m: Math.round(seuil * 1000) / 1000, hauteur_m: Math.round(hauteur * 1000) / 1000 };
      acces.push({ indice: i, piece: g.piece.id, niveau: o.niveau, seuil_m: out[i].allege_m ?? seuil });
    }
  }
  return { ouvertures: out, acces };
}
