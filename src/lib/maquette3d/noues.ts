// src/lib/maquette3d/noues.ts — NOUE-TOIT-1 (11/12/2026)
// =============================================================================
// Toiture CONTINUE d'un plan à ailes (L, T, U) : noues dans les angles rentrants, arêtiers sur les angles saillants,
// faîtages qui se rejoignent. Géométrie pure (sans three) : la triangulation est faite par exterieur3d.ts.
//
// Principe : chaque aile est une fonction hauteur h_i(u, v) = min de ses plans de pan sur son rectangle (débord
// compris). La toiture est l'ENVELOPPE HAUTE max_i h_i : là où deux pans se rencontrent dans un angle rentrant, le
// max forme une noue (bissectrice à 45° pour une même pente) ; un 4 pans donne en plus l'arêtier de l'angle saillant.
// Chaque pan (polygone convexe) est diminué des régions où une autre aile passe au-dessus (différence de convexes par
// demi-plans) : aucun pan ne traverse un autre, aucun recouvrement, aucun trou.
// En 2 pans, l'aile la plus étroite (ou la seconde) s'ARRÊTE au faîtage de l'aile traversante : son faîtage, plus bas
// ou à la même hauteur, vient mourir dans le pan de la grande aile (pas de pignon enfermé, pas de croupe parasite).
//
// Repère commun (u, v) : rotation θ du premier cadre ; u = x·cos θ + y·sin θ, v = −x·sin θ + y·cos θ (x = est, y = nord).
// Hauteurs en mètres au-dessus du haut des murs (négatives sur le débord).
// =============================================================================

import type { CadreToit, ReglagesExterieur } from "./exterieur";
import type { Pt } from "./modele";

/** Débord de toiture (m) aux égouts et, pour un toit à ailes, aux pignons. */
export const DEBORD_AILES_M = 0.45;
/** Tolérance (m) pour juger qu'une aile est contenue dans la largeur d'une autre (arrêt au faîtage). */
const TOLERANCE_M = 0.3;

/** Plan de pan : h = a·u + b·v + c. */
export interface PlanPan { readonly a: number; readonly b: number; readonly c: number }
/** Rectangle [u0, u1] × [v0, v1] du repère commun. */
export interface RectUV { readonly u0: number; readonly u1: number; readonly v0: number; readonly v1: number }

export interface AileToiture {
  /** Emprise de l'aile (nu extérieur des murs), raccourcie au faîtage de l'aile traversante si elle s'y arrête. */
  readonly emprise: RectUV;
  /** Emprise + débords (aucun débord côté arrêt) : domaine de la fonction hauteur de l'aile. */
  readonly domaine: RectUV;
  /** Faîtage parallèle à u (sinon à v). */
  readonly faitageU: boolean;
  /** Bouts arrêtés contre une autre aile (côté min / max le long du faîtage) : ni pignon ni rive. */
  readonly arretMin: boolean;
  readonly arretMax: boolean;
  /** Plans de l'aile (2 en 2 pans, 4 en 4 pans) : h = min des plans sur le domaine. */
  readonly plans: readonly PlanPan[];
}

/** Morceau de pan visible : polygone convexe (sens trigonométrique en plan) et son plan. */
export interface MorceauPan {
  readonly aile: number;
  readonly plan: PlanPan;
  readonly poly: readonly Pt[];
}

/** Bout de faîtage d'une aile en 2 pans où poser pignon et rives. */
export interface BoutPignon { readonly aile: number; readonly cote: -1 | 1 }

/** Segment de gouttière (égout) dans le repère commun, à la hauteur de l'égout. */
export interface SegmentEgout { readonly a: Pt; readonly b: Pt }

export interface ToitureAiles {
  /** Rotation du repère commun (rad). */
  readonly theta: number;
  readonly altitude: number;
  /** Pente (tangente) commune à tous les pans. */
  readonly t: number;
  readonly ailes: readonly AileToiture[];
  readonly morceaux: readonly MorceauPan[];
  readonly pignons: readonly BoutPignon[];
  readonly egouts: readonly SegmentEgout[];
}

// ───────────────────────── Polygones convexes ─────────────────────────

/** Demi-plan a·u + b·v + c ≥ 0. */
type DemiPlan = readonly [number, number, number];

const EPS_AIRE = 1e-7;

function aireSignee(p: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Sutherland–Hodgman : partie du polygone convexe dans le demi-plan. */
function couper(poly: readonly Pt[], [a, b, c]: DemiPlan): Pt[] {
  const out: Pt[] = [];
  const f = ([u, v]: Pt): number => a * u + b * v + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const k = fp / (fp - fq);
      out.push([p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])]);
    }
  }
  // Sommets confondus (coupe passant par un sommet) : dédoublonnés.
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return out.length < 2 || Math.abs(p[0] - q[0]) > 1e-9 || Math.abs(p[1] - q[1]) > 1e-9;
  });
}

const rectPoly = (r: RectUV): Pt[] => [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]];
const demiPlansRect = (r: RectUV): DemiPlan[] => [[1, 0, -r.u0], [-1, 0, r.u1], [0, 1, -r.v0], [0, -1, r.v1]];

/**
 * Morceaux convexes de `morceaux` hors du convexe C = ⋂ demi-plans. Demi-plan dégénéré (a = b = 0) : toujours vrai
 * s'il est ≥ 0 (ignoré), sinon C est vide (rien à retirer).
 */
function soustraire(morceaux: readonly Pt[][], C: readonly DemiPlan[]): Pt[][] {
  const utiles: DemiPlan[] = [];
  for (const h of C) {
    if (Math.abs(h[0]) + Math.abs(h[1]) < 1e-12) {
      if (h[2] < 0) return [...morceaux];
      continue;
    }
    utiles.push(h);
  }
  const out: Pt[][] = [];
  for (const P of morceaux) {
    let reste: Pt[] | null = P;
    for (const h of utiles) {
      const dehors = couper(reste, [-h[0], -h[1], -h[2]]);
      if (dehors.length >= 3 && Math.abs(aireSignee(dehors)) > EPS_AIRE) out.push(dehors);
      reste = couper(reste, h);
      if (reste.length < 3 || Math.abs(aireSignee(reste)) <= EPS_AIRE) { reste = null; break; }
    }
    // reste = P ∩ C : retiré.
  }
  return out;
}

// ───────────────────────── Ailes ─────────────────────────

/** Hauteur d'une aile en (u, v) : min de ses plans ; null hors de son domaine. */
export function hauteurAile(a: AileToiture, u: number, v: number): number | null {
  const d = a.domaine;
  if (u < d.u0 || u > d.u1 || v < d.v0 || v > d.v1) return null;
  return Math.min(...a.plans.map((p) => p.a * u + p.b * v + p.c));
}

/** Hauteur de l'enveloppe (max des ailes) en (u, v) ; null hors de toute aile. */
export function hauteurToiture(t: Pick<ToitureAiles, "ailes">, u: number, v: number): number | null {
  let h: number | null = null;
  for (const a of t.ailes) {
    const x = hauteurAile(a, u, v);
    if (x !== null && (h === null || x > h)) h = x;
  }
  return h;
}

function plansAile(e: RectUV, faitageU: boolean, quatre: boolean, t: number): PlanPan[] {
  const um = (e.u0 + e.u1) / 2;
  const vm = (e.v0 + e.v1) / 2;
  const su = (e.u1 - e.u0) / 2;
  const sv = (e.v1 - e.v0) / 2;
  // h = t · (demi-portée − distance au faîtage) : un plan de chaque côté.
  const lesV: PlanPan[] = [{ a: 0, b: t, c: t * (sv - vm) }, { a: 0, b: -t, c: t * (sv + vm) }];
  const lesU: PlanPan[] = [{ a: t, b: 0, c: t * (su - um) }, { a: -t, b: 0, c: t * (su + um) }];
  if (quatre) return [...lesV, ...lesU];
  return faitageU ? lesV : lesU;
}

/**
 * Toiture continue des ailes (au moins deux cadres, toit 2 ou 4 pans). Les cadres viennent de cadresToit (même angle
 * à 90° près, même altitude) ; l'ordre est refait : la plus large portée d'abord (elle « traverse »), puis la plus grande.
 */
export function toitureAiles(cadres: readonly CadreToit[], r: Pick<ReglagesExterieur, "toit" | "pente_deg" | "faitageLong">): ToitureAiles {
  const theta = cadres[0]?.theta ?? 0;
  const altitude = cadres[0]?.altitude ?? 0;
  const t = Math.tan((r.pente_deg * Math.PI) / 180);
  const quatre = r.toit === "4pans";
  const long = r.faitageLong || quatre;
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const d = DEBORD_AILES_M;

  // 1. Cadres → rectangles du repère commun, sens du faîtage.
  const bruts = cadres.map((c) => {
    const u = c.cx * ct + c.cy * st;
    const v = -c.cx * st + c.cy * ct;
    const tourne = Math.abs(Math.sin(c.theta - theta)) > 0.5;
    const lu = tourne ? c.D : c.W;
    const lv = tourne ? c.W : c.D;
    // Faîtage le long du grand côté W (ou du petit si !faitageLong) : W est le long de u sauf si l'aile est tournée.
    const faitageU = tourne !== long;
    const portee = faitageU ? lv : lu;
    return { e: { u0: u - lu / 2, u1: u + lu / 2, v0: v - lv / 2, v1: v + lv / 2 } as RectUV, faitageU, portee, aireE: lu * lv };
  });
  bruts.sort((x, y) => (Math.abs(y.portee - x.portee) > 1e-6 ? y.portee - x.portee : y.aireE - x.aireE));

  // 2. 2 pans : une aile perpendiculaire, contenue dans la longueur d'une aile précédente et qui n'en sort que d'un
  //    côté, s'arrête au faîtage de celle-ci.
  const ailesP = bruts.map((b) => ({ ...b, arretMin: false, arretMax: false, coupees: [] as number[] }));
  if (!quatre) {
    for (let i = 1; i < ailesP.length; i++) {
      const A = ailesP[i];
      for (let j = 0; j < i; j++) {
        const B = ailesP[j];
        if (A.faitageU === B.faitageU) continue;
        const ea = A.e;
        const eb = B.e;
        if (!(ea.u0 < eb.u1 - 1e-6 && eb.u0 < ea.u1 - 1e-6 && ea.v0 < eb.v1 - 1e-6 && eb.v0 < ea.v1 - 1e-6)) continue;
        // Axe du faîtage de A (= travers de B) : a0..a1 ; travers de A (= axe de B) : w0..w1.
        const [a0, a1, b0, b1, w0, w1, x0, x1] = A.faitageU
          ? [ea.u0, ea.u1, eb.u0, eb.u1, ea.v0, ea.v1, eb.v0, eb.v1]
          : [ea.v0, ea.v1, eb.v0, eb.v1, ea.u0, ea.u1, eb.u0, eb.u1];
        if (w0 < x0 - TOLERANCE_M || w1 > x1 + TOLERANCE_M) continue; // A déborde de la longueur de B : croisement
        const sortMin = a0 < b0 - TOLERANCE_M;
        const sortMax = a1 > b1 + TOLERANCE_M;
        if (sortMin === sortMax) continue; // traverse (croix) ou contenue : on laisse l'enveloppe faire
        const faitageB = (b0 + b1) / 2;
        let n0 = a0;
        let n1 = a1;
        if (sortMax) { n0 = Math.max(a0, Math.min(faitageB, a1)); A.arretMin = true; } else { n1 = Math.min(a1, Math.max(faitageB, a0)); A.arretMax = true; }
        A.e = A.faitageU ? { ...ea, u0: n0, u1: n1 } : { ...ea, v0: n0, v1: n1 };
        A.coupees.push(j);
      }
    }
  }

  // 3. Domaines (débords) et plans.
  const ailes: AileToiture[] = ailesP.map((A) => {
    const e = A.e;
    const dMinU = A.faitageU && A.arretMin ? 0 : d;
    const dMaxU = A.faitageU && A.arretMax ? 0 : d;
    const dMinV = !A.faitageU && A.arretMin ? 0 : d;
    const dMaxV = !A.faitageU && A.arretMax ? 0 : d;
    const domaine = { u0: e.u0 - dMinU, u1: e.u1 + dMaxU, v0: e.v0 - dMinV, v1: e.v1 + dMaxV };
    return { emprise: e, domaine, faitageU: A.faitageU, arretMin: A.arretMin, arretMax: A.arretMax, plans: plansAile(e, A.faitageU, quatre, t) };
  });

  // 4. Pans visibles : pan k de l'aile i = {plan k minimal} ∩ domaine, moins les régions où une autre aile est plus haute.
  const morceaux: MorceauPan[] = [];
  ailes.forEach((A, i) => {
    for (const P of A.plans) {
      let polys: Pt[][] = [rectPoly(A.domaine)];
      for (const Q of A.plans) if (Q !== P) polys = polys.map((p) => couper(p, [Q.a - P.a, Q.b - P.b, Q.c - P.c])).filter((p) => p.length >= 3 && Math.abs(aireSignee(p)) > EPS_AIRE);
      ailes.forEach((B, j) => {
        if (j === i || !polys.length) return;
        // Égalité (pans coplanaires) : l'aile d'avant l'emporte.
        const e = j < i ? -1e-7 : 1e-7;
        const C: DemiPlan[] = [...demiPlansRect(B.domaine), ...B.plans.map((Q): DemiPlan => [Q.a - P.a, Q.b - P.b, Q.c - P.c - e])];
        polys = soustraire(polys, C);
      });
      // Aile arrêtée : pas de débord qui dépasse le domaine de l'aile traversante dans la bande de celle-ci.
      for (const j of ailesP[i].coupees) {
        const D = ailes[j].domaine;
        const bande: DemiPlan[] = A.faitageU ? [[1, 0, -D.u0], [-1, 0, D.u1]] : [[0, 1, -D.v0], [0, -1, D.v1]];
        const [lo, hi]: [DemiPlan, DemiPlan] = A.faitageU ? [[0, -1, D.v0], [0, 1, -D.v1]] : [[-1, 0, D.u0], [1, 0, -D.u1]];
        polys = soustraire(soustraire(polys, [bande[0], bande[1], lo]), [bande[0], bande[1], hi]);
      }
      for (const p of polys) morceaux.push({ aile: i, plan: P, poly: aireSignee(p) < 0 ? [...p].reverse() : p });
    }
  });

  // 5. Pignons (2 pans) : bouts non arrêtés et non enfermés dans une autre aile.
  const dedans = (r: RectUV, u: number, v: number, e: number): boolean => u > r.u0 - e && u < r.u1 + e && v > r.v0 - e && v < r.v1 + e;
  const pignons: BoutPignon[] = [];
  if (!quatre) {
    ailes.forEach((A, i) => {
      for (const cote of [-1, 1] as const) {
        if ((cote < 0 && A.arretMin) || (cote > 0 && A.arretMax)) continue;
        const e = A.emprise;
        const [u, v] = A.faitageU ? [cote < 0 ? e.u0 : e.u1, (e.v0 + e.v1) / 2] : [(e.u0 + e.u1) / 2, cote < 0 ? e.v0 : e.v1];
        if (ailes.some((B, j) => j !== i && dedans(B.emprise, u, v, j < i ? 1e-6 : -1e-6))) continue;
        pignons.push({ aile: i, cote });
      }
    });
  }

  // 6. Égouts : côtés du domaine parallèles au faîtage (tous en 4 pans), moins les parties dans une autre aile.
  const egouts: SegmentEgout[] = [];
  ailes.forEach((A, i) => {
    const D = A.domaine;
    const cotes: [boolean, number, number, number][] = []; // [le long de u ?, coordonnée fixe, début, fin]
    if (quatre || A.faitageU) cotes.push([true, D.v0, D.u0, D.u1], [true, D.v1, D.u0, D.u1]);
    if (quatre || !A.faitageU) cotes.push([false, D.u0, D.v0, D.v1], [false, D.u1, D.v0, D.v1]);
    for (const [selonU, k, s0, s1] of cotes) {
      let morceauxS: [number, number][] = [[s0, s1]];
      ailes.forEach((B, j) => {
        if (j === i) return;
        const e = j < i ? 1e-6 : -1e-6;
        const R = B.domaine;
        const [k0, k1, m0, m1] = selonU ? [R.v0, R.v1, R.u0, R.u1] : [R.u0, R.u1, R.v0, R.v1];
        if (!(k > k0 - e && k < k1 + e)) return;
        morceauxS = morceauxS.flatMap(([p, q]): [number, number][] => {
          const out: [number, number][] = [];
          if (Math.min(q, m0 - e) - p > 1e-3) out.push([p, Math.min(q, m0 - e)]);
          if (q - Math.max(p, m1 + e) > 1e-3) out.push([Math.max(p, m1 + e), q]);
          return out;
        });
      });
      for (const [p, q] of morceauxS) egouts.push(selonU ? { a: [p, k], b: [q, k] } : { a: [k, p], b: [k, q] });
    }
  });

  return { theta, altitude, t, ailes, morceaux, pignons, egouts };
}
