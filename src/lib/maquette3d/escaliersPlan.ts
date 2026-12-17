// src/lib/maquette3d/escaliersPlan.ts
// =============================================================================
// Escaliers d'un plan lu (PlanReconnu) → escaliers de la maquette 3D. Module PUR, testé par escaliersPlan.test.ts.
//
// Le paquet importPlans reconnaît les volées (nez de marche, flèche de montée, emprise) ; leur passage dans le
// `PlanReconnu` (`niveaux[i].escaliers`, ou une liste `escaliers` à la racine avec un numéro de niveau) est ajouté
// ailleurs. Cette lecture est donc TOLÉRANTE : elle accepte plusieurs noms raisonnables pour chaque champ, les
// nombres nus ou enveloppés (`Valeur<T>` du paquet : { valeur, nature, source }), les points { x, y } ou [x, y].
// Contrat complet et exemples : RAPPORT.md de la mission ESCALIERS-PLAN-1.
//
// Champs lus (premier nom présent retenu) :
//   forme      forme | type | genre             « droit », « quart tournant » (± « gauche » / « droite »), « hélicoïdal »
//   départ     depart | depart_m | origine | debut | pied        point : MILIEU du bord de départ de la volée
//                                                                (comme le paquet : sur l'axe, au pied de la 1re marche)
//   montée     montee | direction | sens | dir | orientation     vecteur, angle en degrés (depuis l'axe x, sens trigo),
//                                                                ou « haut / bas / gauche / droite / nord / sud / est / ouest »
//   arrivée    arrivee_point | arrivee | fin | sommet             point d'arrivée (déduit montée et longueur d'une volée droite)
//   largeur    largeur | largeur_m | emmarchement | largeur_volee
//   longueur   longueur | longueur_m | reculement | longueur_volee
//   marches    marches | nb_marches | nombre_marches | nbMarches  (nombre, ou liste des marches : sa longueur)
//   emprise    emprise | emprise_m | polygone | polygone_m | contour   (prioritaire sur départ + dimensions)
//   tournant   tournant | virage | cote | sens_virage | sens_rotation  « gauche » / « droite » (quart tournant, vu en montant)
//   hélice     centre | centre_m ; rayon | rayon_m | diametre | diametre_m ; rotation | sens_rotation (« horaire » / « trigo »)
//   descente   descend: true, monte: false, ou sens « descend(ante) / descente » : volée vue depuis l'étage, qui DESCEND
//              vers le niveau du dessous (elle y est rattachée, montée inversée).
//
// Rien n'est inventé en silence : une largeur ou une longueur manquante est supposée et dite ; un escalier sans
// position, sans sens de montée, ou aux dimensions hors d'échelle (cm, mm…) est écarté avec un motif.
//
// Contrat du paquet importPlans (LECTURE-ESCALIERS-1, branche site lecture-site-3) : chaque entrée de
// `niveaux[i].escaliers` dont `version` commence par « mimmoza.plan-reconnu.escalier/ » est UNE VOLÉE :
//   { version, id, depart {x,y} (milieu du bord de départ), montee {x,y} unitaire, sens { nature, source },
//     largeur, longueur, marches, giron : Valeur<number>, forme : Valeur<"droite"|"quart-tournant"|"demi-tournant"|
//     "helicoidale"|null>, voleesLiees : ids des volées du même niveau reliées par un palier, superposeeA : ids des
//     volées d'AUTRES niveaux de même emprise, emprise : 4 points, confiance 0..1, preuves }
// en mètres, dans le repère des murs du niveau (x à droite, y vers le haut). Sa `forme` décrit l'ASSEMBLAGE des volées
// liées, pas la volée : lireEscaliersListe regroupe donc les volées liées en un seul escalier (droit, droit à palier,
// quart tournant, demi-tournant) avant de le placer.
// =============================================================================

import { centre, type Escalier, type Pt } from "./modele.ts";

type Obj = Record<string, unknown>;

/** Escalier lu, en coordonnées du PLAN (avant superposition des niveaux), sans numéro de niveau. */
export type EscalierPlan = Omit<Escalier, "niveau">;

export type LectureEscalier =
  | {
    readonly ok: true; readonly escalier: EscalierPlan; readonly descend: boolean; readonly notes: readonly string[]; readonly niveau: number | null;
    /** Volées du paquet : identifiants des volées assemblées, et des volées d'autres niveaux de même emprise. */
    readonly ids?: readonly string[]; readonly superposeeA?: readonly string[];
  }
  | { readonly ok: false; readonly motif: string };

export const LARGEUR_DEFAUT_M = 0.9;
export const GIRON_DEFAUT_M = 0.25;
const LARGEUR_MIN = 0.5, LARGEUR_MAX = 3;
const LONGUEUR_MIN = 0.6, LONGUEUR_MAX = 12;
const RAYON_MIN = 0.4, RAYON_MAX = 2.5;

const estObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Valeur nue, ou `Valeur<T>` du paquet ({ valeur, … }). */
function deballer(v: unknown): unknown {
  return estObj(v) && "valeur" in v ? v["valeur"] : v;
}

/** Nombre : 0.9, "0,90", { valeur: 0.9 }. */
export function lireNombre(v: unknown): number | null {
  const x = deballer(v);
  if (fini(x)) return x;
  if (typeof x === "string" && /^\s*-?\d+([.,]\d+)?\s*(m)?\s*$/i.test(x)) return Number(x.trim().replace(/m$/i, "").replace(",", "."));
  return null;
}

/** Point : { x, y }, [x, y], { valeur: … }. */
export function lirePt(v: unknown): Pt | null {
  const x = deballer(v);
  if (Array.isArray(x) && x.length >= 2 && fini(x[0]) && fini(x[1])) return [x[0], x[1]];
  if (estObj(x) && fini(x["x"]) && fini(x["y"])) return [x["x"], x["y"]];
  return null;
}

function lirePoly(v: unknown): Pt[] | null {
  const x = deballer(v);
  if (!Array.isArray(x)) return null;
  // Polygone éventuellement imbriqué une fois ([[pts]] : anneau extérieur).
  const liste = x.length === 1 && Array.isArray(x[0]) && Array.isArray(x[0][0]) ? (x[0] as unknown[]) : x;
  const pts = liste.map(lirePt);
  if (pts.length < 3 || !pts.every((p): p is Pt => !!p)) return null;
  return aireSignee(pts) === 0 ? null : (pts as Pt[]);
}

/** Texte normalisé : minuscules, sans accents, séparateurs → « _ ». */
function mot(v: unknown): string | null {
  const x = deballer(v);
  if (typeof x !== "string" || !x.trim()) return null;
  return x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[\s\-/]+/g, "_");
}

const premier = (o: Obj, noms: readonly string[]): unknown => {
  for (const n of noms) if (o[n] !== undefined && o[n] !== null) return o[n];
  return undefined;
};

function unitaire(x: number, y: number): Pt | null {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? [x / l, y / l] : null;
}

/** Direction en plan : vecteur, angle (degrés), ou mot (haut = +y, comme le plan : y vers le haut). */
export function lireDirection(v: unknown): Pt | null {
  const p = lirePt(v);
  if (p) return unitaire(p[0], p[1]);
  const n = lireNombre(v);
  if (n !== null && Math.abs(n) <= 360) {
    const a = (n * Math.PI) / 180;
    return [Math.round(Math.cos(a) * 1e9) / 1e9, Math.round(Math.sin(a) * 1e9) / 1e9];
  }
  const m = mot(v);
  if (!m) return null;
  if (/^(haut|nord|n|up|y\+|\+y)$/.test(m)) return [0, 1];
  if (/^(bas|sud|s|down|y-|-y)$/.test(m)) return [0, -1];
  if (/^(droite|est|e|right|x\+|\+x)$/.test(m)) return [1, 0];
  if (/^(gauche|ouest|o|w|left|x-|-x)$/.test(m)) return [-1, 0];
  return null;
}

function aireSignee(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Polygone dans le sens trigonométrique (aire positive). */
export function sensTrigo(poly: readonly Pt[]): Pt[] {
  return aireSignee(poly) < 0 ? [...poly].reverse() : [...poly];
}

/** Arrondi au millimètre (et jamais « −0 »). */
const arr = (v: number): number => Math.round(v * 1000) / 1000 || 0;
const arrPt = (p: Pt): Pt => [arr(p[0]), arr(p[1])];
const gauche = (u: Pt): Pt => [-u[1], u[0]];

type Forme = "droit" | "quart_tournant" | "helicoidal" | "inconnue";

function lireForme(v: unknown): { forme: Forme | null; tournant: "gauche" | "droite" | null; brut: string | null } {
  const m = mot(v);
  if (!m) return { forme: null, tournant: null, brut: null };
  const tournant = /(^|_)gauche($|_)/.test(m) ? "gauche" : /(^|_)droite($|_)/.test(m) ? "droite" : null;
  if (/helic|colimacon|spiral|vis($|_)|circulaire/.test(m)) return { forme: "helicoidal", tournant: null, brut: m };
  if (/quart|1_4|(^|_)l($|_)|equerre|angle|(^|_)90/.test(m)) return { forme: "quart_tournant", tournant, brut: m };
  if (/demi|1_2|(^|_)u($|_)|180|balance/.test(m)) return { forme: "inconnue", tournant, brut: m };
  if (/droit|rectiligne|volee|simple/.test(m)) return { forme: "droit", tournant: null, brut: m };
  return { forme: "inconnue", tournant, brut: m };
}

function lireCote(v: unknown): "gauche" | "droite" | null {
  const m = mot(v);
  if (!m) return null;
  if (/gauche|left|anti_?horaire|trigo/.test(m)) return "gauche";
  if (/droite|right|horaire/.test(m)) return "droite";
  return null;
}

function lireRotation(v: unknown): "trigo" | "horaire" | null {
  const m = mot(v);
  if (!m) return null;
  if (/anti_?horaire|trigo|gauche|ccw/.test(m)) return "trigo";
  if (/horaire|droite|cw/.test(m)) return "horaire";
  return null;
}

/** Repère (u = montée, d = second axe) : étendue de la projection d'un polygone. */
function etendue(poly: readonly Pt[], u: Pt, d: Pt): { s0: number; s1: number; q0: number; q1: number } {
  const s = poly.map((p) => p[0] * u[0] + p[1] * u[1]);
  const q = poly.map((p) => p[0] * d[0] + p[1] * d[1]);
  return { s0: Math.min(...s), s1: Math.max(...s), q0: Math.min(...q), q1: Math.max(...q) };
}

/** Axe du plus long côté d'un polygone (direction sans signe). */
function axePrincipal(poly: readonly Pt[]): Pt | null {
  let best: Pt | null = null;
  let lmax = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > lmax + 1e-9) { lmax = l; best = unitaire(b[0] - a[0], b[1] - a[1]); }
  }
  return best;
}

/** Vrai si le champ dit que la volée DESCEND depuis ce niveau. */
function lireDescente(o: Obj): boolean {
  if (o["descend"] === true || o["monte"] === false) return true;
  for (const n of ["sens", "sens_vertical", "montee", "direction"]) {
    const m = mot(o[n]);
    if (m && /^(descend|descente|descendant|vers_le_bas|down_stairs)/.test(m)) return true;
  }
  return false;
}

/** Statut « lu » / supposé d'un champ du paquet ({ statut } ou { nature }). */
function suppose(v: unknown): boolean {
  if (!estObj(v)) return false;
  const s = v["statut"] ?? v["nature"];
  return typeof s === "string" && s !== "lu";
}

/**
 * Lit UN escalier du plan. `niveau` : numéro de niveau porté par l'escalier (liste à la racine), sinon null.
 * Coordonnées du plan, mètres, x à droite, y vers le haut.
 */
export function lireEscalierPlan(brut: unknown): LectureEscalier {
  if (!estObj(brut)) return { ok: false, motif: "escalier illisible" };
  const o = brut;
  const notes: string[] = [];
  const niveau = lireNombre(premier(o, ["niveau", "niveauIndex", "niveau_index", "indexNiveau", "niveauDepart", "niveau_depart"]));

  const f = lireForme(premier(o, ["forme", "type", "genre", "typologie"]));
  const centreH = lirePt(premier(o, ["centre", "centre_m", "axe_helice"]));
  const rayonLu = lireNombre(premier(o, ["rayon", "rayon_m"]));
  const diametre = lireNombre(premier(o, ["diametre", "diametre_m"]));
  let tournant = f.tournant ?? lireCote(premier(o, ["tournant", "virage", "cote", "cote_virage", "sens_virage"]));
  const forme: Forme = f.forme ?? (centreH && (rayonLu !== null || diametre !== null) ? "helicoidal" : tournant ? "quart_tournant" : "droit");
  if (forme === "quart_tournant" && !tournant) tournant = lireCote(premier(o, ["sens_rotation", "rotation"]));
  if (forme === "inconnue") {
    return { ok: false, motif: `forme d'escalier non prise en charge (« ${f.brut} »)` };
  }

  const descend = lireDescente(o);
  // Premier champ de direction LISIBLE (le `sens` du paquet peut n'être qu'un statut { statut, source }).
  let u: Pt | null = null;
  for (const n of ["montee", "direction", "sens", "dir", "orientation", "angle", "angle_deg", "orientation_deg"]) {
    u = lireDirection(o[n]);
    if (u) break;
  }
  const depart = lirePt(premier(o, ["depart", "depart_m", "origine", "debut", "pied", "point_depart"]));
  const arriveePt = lirePt(premier(o, ["arrivee_point", "point_arrivee", "arrivee", "fin", "sommet"]));
  const emprise = lirePoly(premier(o, ["emprise", "emprise_m", "polygone", "polygone_m", "contour"]));
  if (suppose(o["sens"]) || suppose(o["montee"])) notes.push("sens de montée supposé par la lecture du plan");

  let marches = lireNombre(premier(o, ["marches", "nb_marches", "nombre_marches", "nbMarches", "nombreMarches", "contremarches"]));
  const listeMarches = premier(o, ["marches"]);
  if (marches === null && Array.isArray(listeMarches)) marches = listeMarches.length;
  const marchesOk = marches !== null && marches >= 2 && marches <= 40 ? Math.round(marches) : undefined;
  if (marches !== null && marchesOk === undefined) notes.push(`nombre de marches ignoré (${marches})`);

  let largeur = lireNombre(premier(o, ["largeur", "largeur_m", "emmarchement", "largeur_volee", "largeurVolee"]));
  let longueur = lireNombre(premier(o, ["longueur", "longueur_m", "reculement", "longueur_volee", "longueurVolee", "longueur_totale"]));
  const horsEchelle = (v: number | null, min: number, max: number) => v !== null && (v < min || v > max);
  if (horsEchelle(largeur, LARGEUR_MIN, LARGEUR_MAX)) return { ok: false, motif: `largeur hors d'échelle (${largeur} m)` };
  if (horsEchelle(longueur, LONGUEUR_MIN, LONGUEUR_MAX)) return { ok: false, motif: `longueur hors d'échelle (${longueur} m)` };

  // ───── hélice ─────
  if (forme === "helicoidal") {
    const c = centreH ?? (emprise ? (centre(emprise) as Pt) : null);
    let r = rayonLu ?? (diametre !== null ? diametre / 2 : null);
    if (r === null && emprise && c) {
      const [x0, x1] = [Math.min(...emprise.map((p) => p[0])), Math.max(...emprise.map((p) => p[0]))];
      const [y0, y1] = [Math.min(...emprise.map((p) => p[1])), Math.max(...emprise.map((p) => p[1]))];
      r = Math.min(x1 - x0, y1 - y0) / 2;
    }
    if (r === null && largeur !== null) { r = largeur / 2; notes.push("rayon de l'hélice pris à la moitié de la largeur"); }
    if (!c) return { ok: false, motif: "escalier hélicoïdal sans centre ni emprise" };
    if (r === null || r < RAYON_MIN || r > RAYON_MAX) return { ok: false, motif: r === null ? "escalier hélicoïdal sans rayon" : `rayon hors d'échelle (${r} m)` };
    let rotation = lireRotation(premier(o, ["rotation", "sens_rotation", "sens_helice", "tournant", "virage"]));
    if (!rotation && depart && u) {
      // Sens déduit du départ et de la direction de la première marche : tangente trigo en ce point = gauche(rayon).
      const rad = unitaire(depart[0] - c[0], depart[1] - c[1]);
      if (rad) { const t = gauche(rad); rotation = t[0] * u[0] + t[1] * u[1] >= 0 ? "trigo" : "horaire"; }
    }
    if (!rotation) { rotation = "trigo"; notes.push("sens de rotation de l'hélice supposé (trigonométrique)"); }
    if (descend) rotation = rotation === "trigo" ? "horaire" : "trigo";
    // Montée : tangente au point de départ (s'il est donné), sinon tangente au point le plus à l'est.
    const rad = (depart ? unitaire(depart[0] - c[0], depart[1] - c[1]) : null) ?? [1, 0];
    const t = gauche(rad);
    const montee: Pt = rotation === "trigo" ? t : [-t[0], -t[1]];
    const poly = emprise ?? [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]];
    return {
      ok: true, descend, notes, niveau,
      escalier: {
        polygone_m: sensTrigo(poly).map(arrPt), montee: arrPt(montee), forme: "helicoidal", rotation,
        centre_m: arrPt(c), rayon_m: arr(r), ...(marchesOk !== undefined ? { marches: marchesOk } : {}),
      },
    };
  }

  // ───── volée droite ou quart tournant : direction de montée ─────
  if (!u && depart && arriveePt && forme === "droit") {
    u = unitaire(arriveePt[0] - depart[0], arriveePt[1] - depart[1]);
    if (u && longueur === null) longueur = Math.hypot(arriveePt[0] - depart[0], arriveePt[1] - depart[1]);
  }
  if (!u && emprise && depart) {
    // Axe : le plus long côté de l'emprise, orienté du départ vers le centre de l'emprise.
    const ax = axePrincipal(emprise);
    const [cx, cy] = centre(emprise);
    if (ax) {
      const sgn = (cx - depart[0]) * ax[0] + (cy - depart[1]) * ax[1] >= 0 ? 1 : -1;
      u = [ax[0] * sgn, ax[1] * sgn];
      notes.push("sens de montée déduit du départ et de l'emprise");
    }
  }
  if (!u) return { ok: false, motif: "sens de montée inconnu" };
  if (!depart && !emprise) return { ok: false, motif: "escalier sans départ ni emprise" };

  if (forme === "quart_tournant" && !tournant) {
    tournant = "gauche";
    notes.push("côté du quart tournant supposé (à gauche en montant)");
  }

  let poly: Pt[];
  let largeurVolee: number;
  if (emprise) {
    poly = emprise;
    const d: Pt = forme === "quart_tournant" && tournant === "droite" ? [u[1], -u[0]] : gauche(u);
    const e = etendue(poly, u, d);
    if (horsEchelle(e.s1 - e.s0, LONGUEUR_MIN, LONGUEUR_MAX) || horsEchelle(e.q1 - e.q0, LARGEUR_MIN, LONGUEUR_MAX)) {
      return { ok: false, motif: "emprise hors d'échelle" };
    }
    largeurVolee = largeur ?? (forme === "quart_tournant" ? Math.min(1, (e.q1 - e.q0) / 2, (e.s1 - e.s0) / 2) : e.q1 - e.q0);
  } else {
    const p0 = depart as Pt;
    if (largeur === null) { largeur = LARGEUR_DEFAUT_M; notes.push(`largeur non lue : ${LARGEUR_DEFAUT_M.toFixed(2).replace(".", ",")} m supposée`); }
    if (longueur === null) {
      if (marchesOk === undefined) return { ok: false, motif: "escalier sans longueur, sans nombre de marches ni emprise" };
      longueur = GIRON_DEFAUT_M * marchesOk;
      notes.push(`longueur non lue : ${marchesOk} marches × ${GIRON_DEFAUT_M.toFixed(2).replace(".", ",")} m supposées`);
      if (horsEchelle(longueur, LONGUEUR_MIN, LONGUEUR_MAX)) return { ok: false, motif: "longueur supposée hors d'échelle" };
    }
    largeurVolee = largeur;
    if (forme === "quart_tournant") {
      // Emprise : longueur selon la montée (palier compris), largeur totale vers le côté du virage.
      const d: Pt = tournant === "droite" ? [u[1], -u[0]] : gauche(u);
      let W = lireNombre(premier(o, ["largeur_totale", "largeur_emprise", "longueur2", "longueur_arrivee", "longueur_seconde_volee"]));
      if (W === null || W < largeur + 0.3 || W > LONGUEUR_MAX) {
        W = Math.max(2 * largeur, Math.min(longueur, 2.5));
        notes.push(`seconde volée non mesurée : emprise de ${W.toFixed(2).replace(".", ",")} m supposée`);
      }
      const a: Pt = [p0[0] - d[0] * largeur / 2, p0[1] - d[1] * largeur / 2];
      const b: Pt = [a[0] + u[0] * longueur, a[1] + u[1] * longueur];
      poly = [a, b, [b[0] + d[0] * W, b[1] + d[1] * W], [a[0] + d[0] * W, a[1] + d[1] * W]];
    } else {
      const v = gauche(u);
      const h = largeur / 2;
      const a: Pt = [p0[0] - v[0] * h, p0[1] - v[1] * h];
      const b: Pt = [p0[0] + v[0] * h, p0[1] + v[1] * h];
      poly = [a, [a[0] + u[0] * longueur, a[1] + u[1] * longueur], [b[0] + u[0] * longueur, b[1] + u[1] * longueur], b];
    }
  }

  // Descente : même emprise, montée inversée (quart tournant : on part de la seconde volée, le virage change de côté).
  let montee: Pt = u;
  if (descend) {
    if (forme === "quart_tournant") {
      const d: Pt = tournant === "droite" ? [u[1], -u[0]] : gauche(u);
      montee = [-d[0], -d[1]];
      tournant = tournant === "droite" ? "gauche" : "droite";
    } else montee = [-u[0], -u[1]];
  }

  return {
    ok: true, descend, notes, niveau,
    escalier: {
      polygone_m: sensTrigo(poly).map(arrPt), montee: arrPt(montee), forme,
      ...(forme === "quart_tournant" ? { tournant: tournant as "gauche" | "droite", largeur_m: arr(largeurVolee) } : {}),
      ...(marchesOk !== undefined ? { marches: marchesOk } : {}),
    },
  };
}

// ───────────────────────── volées du paquet importPlans (mimmoza.plan-reconnu.escalier/1) ─────────────────────────

/** Préfixe de version des volées du paquet (une future « escalier/2 » est lue de la même façon). */
export const PREFIXE_VOLEE_PAQUET = "mimmoza.plan-reconnu.escalier/";
/** Distance maximale entre l'arrivée d'une volée et le départ de la suivante, au-delà des demi-largeurs (comme le paquet). */
const TOLERANCE_PALIER_M = 0.4;

/** Vrai pour une volée au format du paquet importPlans. */
export function estVoleePaquet(v: unknown): boolean {
  return estObj(v) && typeof v["version"] === "string" && v["version"].startsWith(PREFIXE_VOLEE_PAQUET);
}

interface VoleePaquet {
  readonly id: string;
  readonly brut: Obj;
  readonly depart: Pt;
  readonly u: Pt;
  readonly largeur: number;
  readonly longueur: number;
  readonly marches: number | null;
  readonly forme: string | null;
  readonly liees: readonly string[];
  readonly superposeeA: readonly string[];
  readonly emprise: readonly Pt[];
}

const textesDe = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function lireVoleePaquet(o: Obj, rang: number): VoleePaquet | null {
  const depart = lirePt(o["depart"]);
  const m = lirePt(o["montee"]);
  const u = m ? unitaire(m[0], m[1]) : null;
  const largeur = lireNombre(o["largeur"]);
  const longueur = lireNombre(o["longueur"]);
  if (!depart || !u || largeur === null || longueur === null) return null;
  if (largeur < LARGEUR_MIN || largeur > LARGEUR_MAX || longueur < LONGUEUR_MIN || longueur > LONGUEUR_MAX) return null;
  const v = gauche(u);
  const h = largeur / 2;
  const a: Pt = [depart[0] - v[0] * h, depart[1] - v[1] * h];
  const b: Pt = [depart[0] + v[0] * h, depart[1] + v[1] * h];
  const emprise = lirePoly(o["emprise"]) ?? [a, [a[0] + u[0] * longueur, a[1] + u[1] * longueur], [b[0] + u[0] * longueur, b[1] + u[1] * longueur], b];
  const n = lireNombre(o["marches"]);
  return {
    id: typeof o["id"] === "string" && o["id"] ? o["id"] : `volee-${rang + 1}`,
    brut: o, depart, u, largeur, longueur,
    marches: n !== null && n >= 1 && n <= 40 ? Math.round(n) : null,
    forme: mot(o["forme"]), liees: textesDe(o["voleesLiees"]), superposeeA: textesDe(o["superposeeA"]), emprise,
  };
}

const arriveeVolee = (v: VoleePaquet): Pt => [v.depart[0] + v.u[0] * v.longueur, v.depart[1] + v.u[1] * v.longueur];
const dist = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Groupes de volées liées (`voleesLiees`, lu dans les deux sens), dans l'ordre de la liste. */
function groupesLies(volees: readonly VoleePaquet[]): VoleePaquet[][] {
  const parId = new Map(volees.map((v) => [v.id, v]));
  const vu = new Set<VoleePaquet>();
  const groupes: VoleePaquet[][] = [];
  for (const v0 of volees) {
    if (vu.has(v0)) continue;
    const g: VoleePaquet[] = [];
    const pile = [v0];
    vu.add(v0);
    while (pile.length) {
      const v = pile.pop() as VoleePaquet;
      g.push(v);
      const voisins = [...v.liees.map((id) => parId.get(id)), ...volees.filter((x) => x.liees.includes(v.id))];
      for (const x of voisins) if (x && !vu.has(x)) { vu.add(x); pile.push(x); }
    }
    groupes.push(volees.filter((v) => g.includes(v)));
  }
  return groupes;
}

/**
 * Ordre de montée des volées liées : chaque volée est suivie de celle dont le départ est le plus proche de son arrivée
 * (palier) ; la première est celle qu'aucune ne précède. `suppose` : ordre non tranché par la géométrie (ex. demi-tournant
 * à volées égales, dont les deux sens sont possibles) — l'ordre de la liste est gardé.
 */
function ordreMontee(g: readonly VoleePaquet[]): { ordre: VoleePaquet[]; suppose: boolean } | null {
  const suivante = new Map<VoleePaquet, VoleePaquet>();
  for (const a of g) {
    let best: VoleePaquet | null = null;
    let dmin = Infinity;
    for (const b of g) {
      if (b === a) continue;
      const dd = dist(arriveeVolee(a), b.depart);
      if (dd <= (a.largeur + b.largeur) / 2 + TOLERANCE_PALIER_M && dd < dmin - 1e-6) { dmin = dd; best = b; }
    }
    if (best) suivante.set(a, best);
  }
  const precedees = new Set(suivante.values());
  const premieres = g.filter((v) => !precedees.has(v));
  const suppose = premieres.length !== 1;
  const ordre: VoleePaquet[] = [];
  let v: VoleePaquet | undefined = premieres[0] ?? g[0];
  while (v && !ordre.includes(v)) { ordre.push(v); v = suivante.get(v); }
  return ordre.length === g.length ? { ordre, suppose } : null;
}

/**
 * Assemble des volées liées du paquet en UN escalier de la maquette : la forme est tranchée par la géométrie (angle
 * entre la première et la dernière volée), pas par l'étiquette `forme` du paquet (qui range sous « demi-tournant » deux
 * volées parallèles, de même sens ou non).
 */
function assemblerVolees(g: readonly VoleePaquet[], niveau: number | null): LectureEscalier {
  const o = ordreMontee(g);
  if (!o) return { ok: false, motif: `${g.length} volées liées sans enchaînement lisible (${g.map((v) => v.id).join(", ")})` };
  const { ordre } = o;
  // Identifiants dans l'ordre de la montée.
  const ids = ordre.map((v) => v.id);
  const superposeeA = [...new Set(ordre.flatMap((v) => v.superposeeA))];
  const notes: string[] = [];
  if (o.suppose) notes.push("ordre des volées supposé (premier départ non tranché par le dessin)");
  const prem = ordre[0];
  const dern = ordre[ordre.length - 1];
  const u = prem.u;
  const c = u[0] * dern.u[0] + u[1] * dern.u[1];
  const coins = g.flatMap((v) => v.emprise);
  const largeur = Math.max(...g.map((v) => v.largeur));
  const marchesConnues = g.every((v) => v.marches !== null);
  // Le palier compte pour une marche (comme le rendu du quart tournant).
  const marches = marchesConnues ? g.reduce((s, v) => s + (v.marches as number), 0) + (g.length - 1) : null;
  if (g.some((v) => suppose(v.brut["sens"]))) notes.push("sens de montée supposé par la lecture du plan");
  let forme: "droit" | "quart_tournant" | "demi_tournant";
  let d: Pt;
  if (Math.abs(c) < 0.17) {
    forme = "quart_tournant";
    d = dern.u;
  } else if (c < -0.98) {
    forme = "demi_tournant";
    // Côté du virage : de l'axe de la première volée vers celui de la dernière.
    const w: Pt = [dern.depart[0] - prem.depart[0], dern.depart[1] - prem.depart[1]];
    const ps = w[0] * u[0] + w[1] * u[1];
    const perp = unitaire(w[0] - u[0] * ps, w[1] - u[1] * ps);
    if (!perp) return { ok: false, motif: `volées opposées superposées (${ids.join(", ")})` };
    d = perp;
  } else if (c > 0.98) {
    forme = "droit";
    d = gauche(u);
  } else {
    return { ok: false, motif: `volées liées à angle non droit (${ids.join(", ")})` };
  }
  const e = etendue(coins, u, d);
  let s1 = e.s1;
  if (forme === "demi_tournant") {
    // Palier NON lu par le paquet : au bout des volées, profondeur = largeur des volées (supposée, et dite).
    const bout = Math.max(...[arriveeVolee(prem), dern.depart].map((p) => p[0] * u[0] + p[1] * u[1]));
    if (s1 < bout + largeur - 1e-6) { s1 = bout + largeur; notes.push("palier non dessiné : profondeur égale à la largeur des volées supposée"); }
  }
  const L = s1 - e.s0;
  const W = e.q1 - e.q0;
  if (L > LONGUEUR_MAX || W > LONGUEUR_MAX) return { ok: false, motif: "emprise hors d'échelle" };
  const vers = (sv: number, qv: number): Pt => [u[0] * sv + d[0] * qv, u[1] * sv + d[1] * qv];
  const poly: Pt[] = [vers(e.s0, e.q0), vers(s1, e.q0), vers(s1, e.q1), vers(e.s0, e.q1)];
  const tournant: "gauche" | "droite" = u[0] * d[1] - u[1] * d[0] > 0 ? "gauche" : "droite";
  if (forme === "droit" && g.length > 1) notes.push("volées dans le même axe : escalier droit à palier intermédiaire");
  return {
    ok: true, descend: false, notes, niveau, ids, superposeeA,
    escalier: {
      polygone_m: sensTrigo(poly).map(arrPt), montee: arrPt(u), forme,
      ...(forme !== "droit" ? { tournant, largeur_m: arr(Math.min(...g.map((v) => v.largeur))) } : {}),
      ...(marches !== null && marches >= 2 && marches <= 40 ? { marches } : {}),
    },
  };
}

/**
 * Lit la liste d'escaliers d'un niveau (ou de la racine) : volées du paquet regroupées par `voleesLiees` et assemblées ;
 * toute autre entrée lue une à une par lireEscalierPlan (formes anciennes, Studio, saisies).
 */
export function lireEscaliersListe(liste: readonly unknown[]): LectureEscalier[] {
  const out: LectureEscalier[] = [];
  const volees: VoleePaquet[] = [];
  liste.forEach((brut, i) => {
    if (!estVoleePaquet(brut)) { out.push(lireEscalierPlan(brut)); return; }
    const v = lireVoleePaquet(brut as Obj, i);
    if (v) volees.push(v);
    else out.push(lireEscalierPlan(brut)); // volée incomplète : le motif de lireEscalierPlan l'explique
  });
  for (const g of groupesLies(volees)) {
    const niveau = lireNombre(premier(g[0].brut, ["niveau", "niveauIndex", "niveau_index", "indexNiveau"]));
    if (g.length === 1) {
      // Volée seule : droite (ou hélicoïdale, centre et rayon tirés de l'emprise). Une volée « quart-tournant » ou
      // « demi-tournant » dont la volée liée manque (écartée, ou d'un autre niveau) est placée droite, et c'est dit.
      const v = g[0];
      const helice = /helic/.test(v.forme ?? "");
      const orpheline = !helice && v.forme !== null && !/droit/.test(v.forme);
      const r = lireEscalierPlan(helice ? v.brut : { ...v.brut, forme: "droit" });
      if (r.ok) {
        const notes = [...r.notes];
        if (orpheline) notes.push(`volée « ${(v.forme ?? "").replace(/_/g, "-")} » sans sa volée liée : placée comme volée droite`);
        out.push({ ...r, notes, ids: [v.id], superposeeA: [...v.superposeeA] });
      } else out.push(r);
      continue;
    }
    out.push(assemblerVolees(g, niveau));
  }
  return out;
}

/** Liste d'escaliers d'un niveau ou de la racine : tableau, ou objet { liste | elements | items }. */
export function listeEscaliers(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (estObj(v)) for (const k of ["liste", "elements", "items", "valeur"]) if (Array.isArray(v[k])) return v[k] as unknown[];
  return [];
}

/** Déplace un escalier du plan (superposition des niveaux). */
export function translaterEscalier(e: EscalierPlan, t: (p: Pt) => Pt): EscalierPlan {
  return { ...e, polygone_m: e.polygone_m.map(t), ...(e.centre_m ? { centre_m: t(e.centre_m) } : {}) };
}

/** Deux emprises se recouvrent (centre de l'une dans l'autre, ou recouvrement des cadres ≥ 50 % de la plus petite). */
export function memeEmprise(a: readonly Pt[], b: readonly Pt[]): boolean {
  const cadre = (p: readonly Pt[]) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  const [ax0, ay0, ax1, ay1] = cadre(a);
  const [bx0, by0, bx1, by1] = cadre(b);
  const ix = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0));
  const iy = Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
  const petite = Math.min((ax1 - ax0) * (ay1 - ay0), (bx1 - bx0) * (by1 - by0));
  return petite > 0 && (ix * iy) / petite >= 0.5;
}
