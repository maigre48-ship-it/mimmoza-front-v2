// src/lib/maquette3d/placementParcelle.ts
// =============================================================================
// Pose automatique de la maison sur la parcelle — module PUR, testé par placementParcelle.test.ts.
//
// Le plan d'un architecte n'est pas géoréférencé : la maison reste fixe dans son repère et c'est la parcelle qu'on
// tourne (rot_deg) et déplace (dx, dy) sous elle (voir parcelle.ts › contourPlace). On cherche le placement pour que
// l'emprise du rez-de-chaussée (pièces intérieures ET terrasses du plan) soit entière dans la parcelle avec un recul
// d'au moins `recul_m` (3 m par défaut) aux limites. Parmi les placements qui tiennent :
//   1. la façade de la porte d'entrée parallèle et tournée vers la limite la plus longue (à défaut de connaître la voie) ;
//   2. le jardin principal (séjour, baies) du côté où il reste le plus de terrain.
// Si rien ne tient : le meilleur placement (la plus petite part hors parcelle, puis le plus grand recul), dit clairement.
// La piscine n'entre pas dans l'emprise : « Aménager le jardin » la repose ensuite dans le contour.
// =============================================================================

import { dansPolygone, estExterieure, niveauRez, pieceSous, type Maquette, type Pt } from "./modele.ts";
import type { ReglageParcelle } from "./parcelle.ts";

export const RECUL_DEFAUT_M = 3;

type M = Pick<Maquette, "pieces" | "niveaux" | "ouvertures">;

export interface ResultatPlacement {
  readonly parcelle: ReglageParcelle;
  /** Toute l'emprise est dans la parcelle. */
  readonly dedans: boolean;
  /** Dedans ET recul respecté partout. */
  readonly reculRespecte: boolean;
  /** Plus petite distance de l'emprise aux limites (m), négative si une partie déborde. */
  readonly reculMin_m: number;
  /** Part des points de l'emprise hors de la parcelle (0 à 1). */
  readonly partHors: number;
  readonly porteVersLimiteLongue: boolean;
  readonly message: string;
}

const rad = (d: number): number => (d * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;
const tourner = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const norme = ([x, y]: Pt): Pt => { const L = Math.hypot(x, y) || 1; return [x / L, y / L]; };
const normaliserDeg = (d: number): number => Math.round((((d % 360) + 360) % 360) * 100) / 100;

/** Enveloppe convexe (chaîne monotone), sens trigonométrique. */
export function enveloppeConvexe(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const vect = (o: Pt, a: Pt, b: Pt): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas: Pt[] = [];
  for (const q of p) { while (bas.length >= 2 && vect(bas[bas.length - 2], bas[bas.length - 1], q) <= 0) bas.pop(); bas.push(q); }
  const haut: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (haut.length >= 2 && vect(haut[haut.length - 2], haut[haut.length - 1], q) <= 0) haut.pop(); haut.push(q); }
  return [...bas.slice(0, -1), ...haut.slice(0, -1)];
}

function distanceSegment([x, y]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1e-12;
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2));
  return Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y);
}

/** Distance signée d'un point au contour : positive dedans, négative dehors. */
export function distanceSignee(p: Pt, contour: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < contour.length; i++) d = Math.min(d, distanceSegment(p, contour[i], contour[(i + 1) % contour.length]));
  return dansPolygone(p[0], p[1], contour) ? d : -d;
}

/**
 * PLANCHES-CPU-1 (26/12/2026) — `distanceSignee` PRÉPARÉE pour un contour fixe, résultat IDENTIQUE au bit près :
 * mêmes expressions (projection, `Math.hypot` du même vecteur), mais `Math.hypot` (lent) n'est évalué que sur les côtés
 * dont le carré de la distance est à 1e-6 près du plus petit — le seul qui puisse donner le minimum (hypot et le carré
 * sont tous deux exacts à quelques ulp près, très en deçà de 1e-6). Valeur non finie rencontrée : calcul d'origine.
 * Utilisée par la recherche de pose de planPropose.ts (des centaines de milliers d'appels sur le même contour).
 */
export function preparerDistanceSignee(contour: readonly Pt[]): (x: number, y: number) => number {
  const n = contour.length;
  const ax = new Float64Array(n), ay = new Float64Array(n), ex = new Float64Array(n), ey = new Float64Array(n), l2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [x0, y0] = contour[i], [x1, y1] = contour[(i + 1) % n];
    ax[i] = x0; ay[i] = y0; ex[i] = x1 - x0; ey[i] = y1 - y0;
    l2[i] = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1e-12;
  }
  const rx = new Float64Array(n), ry = new Float64Array(n), q = new Float64Array(n);
  return (x: number, y: number): number => {
    let m2 = Infinity;
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, Math.min(1, ((x - ax[i]) * ex[i] + (y - ay[i]) * ey[i]) / l2[i]));
      const px = ax[i] + t * ex[i] - x, py = ay[i] + t * ey[i] - y, d2 = px * px + py * py;
      if (!(d2 < Infinity)) return distanceSignee([x, y], contour);
      rx[i] = px; ry[i] = py; q[i] = d2;
      if (d2 < m2) m2 = d2;
    }
    const seuil = m2 * (1 + 1e-6) + 1e-300;
    let d = Infinity;
    for (let i = 0; i < n; i++) if (q[i] <= seuil) d = Math.min(d, Math.hypot(rx[i], ry[i]));
    return dansPolygone(x, y, contour) ? d : -d;
  };
}

/** Distance du point `o` au contour, le long de la direction `u` (rayon) ; Infinity si aucun bord. */
function rayon(o: Pt, u: Pt, contour: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = u[0] * ey - u[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - o[0]) * ey - (a[1] - o[1]) * ex) / den;
    const s = ((a[0] - o[0]) * u[1] - (a[1] - o[1]) * u[0]) / den;
    if (t > 1e-6 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.min(best, t);
  }
  return best;
}

/** Points de l'emprise du rez-de-chaussée (pièces intérieures et terrasses du plan). */
export function empriseRdc(m: Pick<Maquette, "pieces" | "niveaux">): Pt[] {
  const n0 = niveauRez(m.niveaux);
  return m.pieces.filter((p) => p.niveau === n0).flatMap((p) => p.polygone_m);
}

/** Échantillons de l'enveloppe : sommets et points tous les `pas` mètres sur les côtés. */
function echantillons(env: readonly Pt[], pas = 1.5): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < env.length; i++) {
    const a = env[i];
    const b = env[(i + 1) % env.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / pas));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Normale sortante de la porte d'entrée (repère de la maison), si le plan en a une en façade. */
export function directionPorteEntree(m: M, env: readonly Pt[], centreMaison: Pt): Pt | null {
  const n0 = niveauRez(m.niveaux);
  let meilleure: { n: Pt; note: number } | null = null;
  for (const o of m.ouvertures) {
    if (o.niveau !== n0 || o.type !== "porte") continue;
    const mid: Pt = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    let dBord = Infinity;
    for (let i = 0; i < env.length; i++) dBord = Math.min(dBord, distanceSegment(mid, env[i], env[(i + 1) % env.length]));
    if (dBord > 0.8) continue; // porte intérieure
    let n: Pt = norme([-(o.b[1] - o.a[1]), o.b[0] - o.a[0]]);
    if (n[0] * (mid[0] - centreMaison[0]) + n[1] * (mid[1] - centreMaison[1]) < 0) n = [-n[0], -n[1]];
    const dedans = pieceSous(m, n0, mid[0] - n[0] * 0.45, mid[1] - n[1] * 0.45);
    const note = (dedans && /entr|hall|vestibule|accueil/i.test(`${dedans.fonction} ${dedans.titre}`) ? 2 : 0) + (dedans && estExterieure(dedans) ? -1 : 0) + Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) * 0.01;
    if (!meilleure || note > meilleure.note) meilleure = { n, note };
  }
  return meilleure?.n ?? null;
}

/** Direction du jardin principal : côté des baies du rez-de-chaussée (normale sortante moyenne), sinon côté du séjour. */
export function directionJardin(m: M, centreMaison: Pt): Pt | null {
  const n0 = niveauRez(m.niveaux);
  let sx = 0;
  let sy = 0;
  for (const o of m.ouvertures) {
    if (o.niveau !== n0 || o.type !== "baie") continue;
    const mid: Pt = [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2];
    const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
    let n: Pt = norme([-(o.b[1] - o.a[1]), o.b[0] - o.a[0]]);
    if (n[0] * (mid[0] - centreMaison[0]) + n[1] * (mid[1] - centreMaison[1]) < 0) n = [-n[0], -n[1]];
    sx += n[0] * L;
    sy += n[1] * L;
  }
  if (Math.hypot(sx, sy) > 0.5) return norme([sx, sy]);
  const sejour = m.pieces.find((p) => p.niveau === n0 && /s[ée]jour|salon|living|pi[eè]ce de vie/i.test(`${p.fonction} ${p.titre}`));
  if (!sejour) return null;
  const pts = sejour.polygone_m;
  const c: Pt = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const v: Pt = [c[0] - centreMaison[0], c[1] - centreMaison[1]];
  return Math.hypot(v[0], v[1]) > 0.5 ? norme(v) : null;
}

interface Candidat { a: number; t: Pt; hors: number; dmin: number; pref: number }

/**
 * Cherche rot_deg, dx, dy pour la parcelle (source « mimmoza » ; une parcelle « maquette » est déjà à sa place).
 * `recul_m` : recul minimal voulu aux limites.
 */
export function placerMaisonSurParcelle(
  m: M, p: ReglageParcelle,
  options: { readonly recul_m?: number; /** Profondeur voulue devant la porte d'entrée (garage + accès : ~8 m). */ readonly devant_m?: number } = {},
): ResultatPlacement {
  const recul = Math.max(0, options.recul_m ?? RECUL_DEFAUT_M);
  const devant = Math.max(0, options.devant_m ?? 0);
  const contour = p.polygone_m;
  const env = enveloppeConvexe(empriseRdc(m));
  if (p.source !== "mimmoza" || env.length < 3 || contour.length < 3) {
    return { parcelle: p, dedans: true, reculRespecte: true, reculMin_m: 0, partHors: 0, porteVersLimiteLongue: false, message: "" };
  }
  const xs = env.map((q) => q[0]);
  const ys = env.map((q) => q[1]);
  const cM: Pt = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const ech = echantillons(env).map(([x, y]) => [x - cM[0], y - cM[1]] as Pt);
  const porte = directionPorteEntree(m, env, cM);
  const jardin = directionJardin(m, cM);

  // Côtés de la parcelle (sens trigonométrique : normale sortante = (ey, −ex)).
  const cotes = contour.map((a, i) => {
    const b = contour[(i + 1) % contour.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { L, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), n: norme([b[1] - a[1], -(b[0] - a[0])]) };
  });
  const plusLong = cotes.reduce((x, y) => (y.L > x.L ? y : x));
  const aire = Math.abs(contour.reduce((s, a, i) => { const b = contour[(i + 1) % contour.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
  const echelle = Math.sqrt(aire) || 1;

  // Angles candidats : tous les 5°, plus les alignements d'un côté de la maison sur un côté de la parcelle.
  const angles = new Set<number>();
  for (let d = 0; d < 360; d += 5) angles.add(d);
  const cotesMaison = env.map((a, i) => { const b = env[(i + 1) % env.length]; return { L: Math.hypot(b[0] - a[0], b[1] - a[1]), ang: Math.atan2(b[1] - a[1], b[0] - a[0]) }; })
    .sort((x, y) => y.L - x.L).slice(0, 4);
  for (const c of [...cotes].sort((x, y) => y.L - x.L).slice(0, 6)) {
    for (const h of cotesMaison) for (let k = 0; k < 4; k++) angles.add(normaliserDeg(Math.round(deg(c.ang - h.ang + (k * Math.PI) / 2) * 2) / 2));
  }
  if (porte) {
    // Porte face à la limite la plus longue : n_porte tournée = n_limite.
    const a = Math.atan2(plusLong.n[1], plusLong.n[0]) - Math.atan2(porte[1], porte[0]);
    angles.add(normaliserDeg(Math.round(deg(a) * 2) / 2));
  }

  const [px0, py0, px1, py1] = [Math.min(...contour.map((q) => q[0])), Math.min(...contour.map((q) => q[1])), Math.max(...contour.map((q) => q[0])), Math.max(...contour.map((q) => q[1]))];

  const envC = env.map(([x, y]) => [x - cM[0], y - cM[1]] as Pt);
  const evaluer = (a: number, t: Pt, q: readonly Pt[], qEnv: readonly Pt[]): Candidat => {
    let hors = 0;
    let dmin = Infinity;
    for (const s of q) {
      const d = distanceSignee([s[0] + t[0], s[1] + t[1]], contour);
      if (d < 0) hors++;
      if (d < dmin) dmin = d;
    }
    // Parcelle non convexe : un angle rentrant de la limite ne doit pas entrer dans la maison entre deux échantillons.
    for (const v of contour) {
      const l: Pt = [v[0] - t[0], v[1] - t[1]];
      if (dansPolygone(l[0], l[1], qEnv)) {
        hors++;
        let d = Infinity;
        for (let i = 0; i < qEnv.length; i++) d = Math.min(d, distanceSegment(l, qEnv[i], qEnv[(i + 1) % qEnv.length]));
        dmin = Math.min(dmin, -d);
      }
    }
    let pref = 0;
    if (porte) {
      const n = tourner(porte, a);
      pref += 2 * (n[0] * plusLong.n[0] + n[1] * plusLong.n[1]);
      if (devant > 0) {
        // Devant de la maison assez profond pour le garage et son accès.
        let demiP = 0;
        for (const s of q) demiP = Math.max(demiP, s[0] * n[0] + s[1] * n[1]);
        const r = rayon(t, n, contour);
        const prof = Number.isFinite(r) ? r - demiP : Infinity;
        pref -= (3 * Math.max(0, devant - prof)) / echelle;
      }
    }
    if (jardin) {
      const g = tourner(jardin, a);
      let demi = 0;
      for (const s of q) demi = Math.max(demi, s[0] * g[0] + s[1] * g[1]);
      const r = rayon(t, g, contour);
      if (Number.isFinite(r)) pref += Math.max(0, r - demi) / echelle;
    } else {
      pref += Math.max(0, dmin) / echelle;
    }
    return { a, t, hors: hors / q.length, dmin, pref };
  };
  /** Meilleur : moins hors parcelle, puis recul (plafonné au recul voulu), puis préférences, puis recul. */
  const meilleur = (x: Candidat, y: Candidat): Candidat => {
    if (Math.abs(x.hors - y.hors) > 1e-9) return x.hors < y.hors ? x : y;
    const rx = Math.min(x.dmin, recul);
    const ry = Math.min(y.dmin, recul);
    if (Math.abs(rx - ry) > 1e-3) return rx > ry ? x : y;
    if (Math.abs(x.pref - y.pref) > 1e-4) return x.pref > y.pref ? x : y;
    return x.dmin >= y.dmin ? x : y;
  };

  // 1. Grille grossière.
  const pas = Math.max(1, echelle / 15);
  let haut: Candidat[] = [];
  for (const d of angles) {
    const a = rad(d);
    const q = ech.map((s) => tourner(s, a));
    const qEnv = envC.map((s) => tourner(s, a));
    let best: Candidat | null = null;
    for (let x = px0; x <= px1 + 1e-9; x += pas) {
      for (let y = py0; y <= py1 + 1e-9; y += pas) {
        if (!dansPolygone(x, y, contour)) continue;
        const c = evaluer(a, [x, y], q, qEnv);
        best = best ? meilleur(best, c) : c;
      }
    }
    if (best) haut.push(best);
  }
  if (!haut.length) haut.push(evaluer(0, [0, 0], ech, envC));
  haut.sort((x, y) => (meilleur(x, y) === x ? -1 : 1));
  haut = haut.slice(0, 6);

  // 2. Affinage autour des meilleurs (±2° par 1°, ±pas par pas/4).
  let final = haut[0];
  for (const h of haut) {
    for (let dd = -2; dd <= 2; dd++) {
      const a = h.a + rad(dd);
      const q = ech.map((s) => tourner(s, a));
      const qEnv = envC.map((s) => tourner(s, a));
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        const t: Pt = [h.t[0] + (i * pas) / 4, h.t[1] + (j * pas) / 4];
        final = meilleur(final, evaluer(a, t, q, qEnv));
      }
    }
  }

  // Repère : point parcelle = R(α)(h − cM) + t ⇔ contourPlace(rot = −α, d = cM − R(−α) t).
  const rot = normaliserDeg(-deg(final.a));
  const tr = tourner(final.t, -final.a);
  const parcelle: ReglageParcelle = { ...p, pose: "auto", rot_deg: rot, dx: Math.round((cM[0] - tr[0]) * 100) / 100, dy: Math.round((cM[1] - tr[1]) * 100) / 100 };
  const dedans = final.hors === 0;
  const reculRespecte = dedans && final.dmin >= recul - 0.05;
  const porteOk = !!porte && Math.hypot(...((): Pt => { const n = tourner(porte, final.a); return [n[0] - plusLong.n[0], n[1] - plusLong.n[1]]; })()) < 0.3;
  const r1 = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  const message = reculRespecte
    ? `Maison posée sur la parcelle : recul minimal ${r1(final.dmin)} m aux limites${porteOk ? ", porte d'entrée face à la limite la plus longue" : ""}${jardin ? ", jardin du côté du séjour" : ""}.`
    : dedans
      ? `La maison tient dans la parcelle, mais à ${r1(Math.max(0, final.dmin))} m seulement d'une limite (recul voulu : ${r1(recul)} m).`
      : `La maison ne tient pas dans la parcelle : meilleur placement trouvé, ${Math.round(final.hors * 100)} % de l'emprise dépasse. Corrigez avec les flèches si besoin.`;
  return { parcelle, dedans, reculRespecte, reculMin_m: Math.round(final.dmin * 100) / 100, partHors: final.hors, porteVersLimiteLongue: porteOk, message };
}
