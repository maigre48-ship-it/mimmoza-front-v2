// src/lib/maquette3d-bim/plancheSvg.ts — PLANS-MOTEUR-1 (17/12/2026)
// =============================================================================
// PLANCHES 2D COTÉES de la maquette (module PUR, sans three.js ni DOM : une chaîne SVG, utilisable dans le navigateur
// comme dans une fonction Edge). Destiné au module M08 « plans » quand M07 livre la maquette PROPOSÉE (voir
// docs/mon-petit-promoteur/PLANS-MOTEUR-1.md) ; rien ne l'appelle tant que l'interrupteur COPILOT_MISSION_PLANS_MAQUETTE
// est éteint.
//
//   plancheNiveauSvg(maquette, niveau)  → plan d'un niveau au 1/100 (1 m = 10 mm à l'impression à 100 %) :
//       pièces (nom, logement, surface), murs à leur épaisseur, fenêtres / baies / portes / garde-corps, escaliers,
//       cote d'ensemble de chaque bâtiment (largeur × profondeur), flèche du nord, cartouche (titre, niveau, échelle,
//       surfaces du niveau, mention « proposition indicative »).
//   planMasseSvg(maquette)              → plan de masse au 1/500 : parcelle, emprise des bâtiments, distance mesurée
//       la plus courte entre les bâtiments et les limites.
//
// Ce sont des PLANS DE PRINCIPE : ni plans d'exécution, ni pièces de permis ; seules les valeurs de la maquette sont
// dessinées (aucune cote inventée).
// =============================================================================

import {
  aire, cadre, cadreMaquette, centre, estExterieure, geometrieDemiTournant, estPartieCommune, libelleNiveau, surfaceHabitable, surfacePartiesCommunes, troncons,
  type Escalier, type Maquette, type Pt, type Troncon,
} from "../maquette3d/modele.ts";

export const MENTION_PLANCHE = "Plan de principe tiré de la proposition indicative Mimmoza — ni plan d'exécution ni pièce de permis : à faire reprendre par un architecte.";
/** Millimètres de papier par mètre réel. */
export const ECHELLE_NIVEAU_MM_PAR_M = 10; // 1/100
export const ECHELLE_MASSE_MM_PAR_M = 2; // 1/500
const MARGE_MM = 25;
const CARTOUCHE_MM = 34;

export interface OptionsPlanche {
  /** Titre de l'opération (défaut : titre de la maquette). */
  readonly titre?: string;
  /** Date affichée dans le cartouche (AAAA-MM-JJ), fournie par l'appelant (module pur : pas d'horloge ici). */
  readonly date?: string | null;
  /**
   * PLANS-ORIENTATION-1 (interrupteur COPILOT_PLANS_REDRESSES, éteint : l'appelant ne passe rien) : plan de NIVEAU
   * redressé selon l'axe dominant des façades (angleRedressement), flèche du nord tournée d'autant. Absent ou false :
   * planche identique à l'octet (testé). Sans effet sur le plan de masse (nord en haut, superposable au cadastre).
   */
  readonly redresser?: boolean;
  /**
   * PLANCHES-FORMAT-1 (interrupteur COPILOT_PLANCHES_FORMAT_ISO, éteint : l'appelant ne passe rien) : planche posée sur
   * une feuille ISO A normalisée (A3, puis A2, puis A1 ; paysage avant portrait), à l'échelle 1/100 si elle y tient,
   * sinon 1/200 (plan de masse : 1/500, sinon 1/1000), écrite dans le cartouche. Plans de niveau : même cadre pour tous
   * les niveaux (feuilles superposables, position relative réelle des bâtiments) ; avec `redresser`, le redressement
   * retenu parmi les deux qui mettent les façades d'équerre (angle ou angle ± 90°) est celui qui tient sur la plus petite
   * feuille (une rangée de bâtiments à l'horizontale plutôt qu'en colonne). Absent : planche identique à l'octet (testé).
   */
  readonly formatIso?: boolean;
  /**
   * SURFACE-TERRAIN-1 (interrupteur COPILOT_SURFACE_TERRAIN_UNIQUE, éteint : l'appelant ne passe rien) — plan de masse
   * seulement : « Terrain » = surface de référence de la mission (contenance cadastrale, celle de M03), % d'emprise calculé
   * sur elle, et `note` (surface mesurée sur le plan, écart > 2 %) sur une ligne à part. Absent : planche identique à l'octet.
   */
  readonly terrainReference?: { readonly m2: number; readonly libelle: string; readonly note: string | null };
}

/** Texte sûr dans un SVG (contenu et attributs). */
export function echapperXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

const n2 = (v: number): string => String(Math.round(v * 100) / 100);
/** Longueur en mètres, à la française (« 24,40 m »). */
export function metres(v: number): string {
  return `${(Math.round(v * 100) / 100).toFixed(2).replace(".", ",")} m`;
}
const m2 = (v: number): string => `${(Math.round(v * 10) / 10).toFixed(1).replace(".", ",")} m²`;

/**
 * Repère papier : x à droite, y vers le bas (le plan est dessiné nord en haut, y de la maquette vers le haut).
 * PLANS-ORIENTATION-1 : `cos` / `sin` (facultatifs) = rotation de MISE EN PAGE appliquée aux points de la maquette avant
 * la mise à l'échelle (plan redressé) ; la maquette elle-même n'est jamais modifiée. Absents : repère d'avant.
 */
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number; readonly cos?: number; readonly sin?: number; readonly ox?: number; readonly oy?: number }
const tourner = (r: Pick<Repere, "cos" | "sin">, p: Pt): Pt => (r.cos === undefined || r.sin === undefined ? p : [p[0] * r.cos - p[1] * r.sin, p[0] * r.sin + p[1] * r.cos]);
// PLANCHES-FORMAT-1 : `ox` / `oy` (facultatifs) = origine du dessin sur une feuille ISO (dessin centré) ; absents : marge.
const px = (r: Repere, p0: Pt): [number, number] => { const p = tourner(r, p0); return [(r.ox ?? r.marge) + (p[0] - r.x0) * r.k, (r.oy ?? r.marge) + (r.y1 - p[1]) * r.k]; };
const pts = (r: Repere, poly: readonly Pt[]): string => poly.map((p) => px(r, p).map(n2).join(",")).join(" ");

function texte(x: number, y: number, t: string, o: { taille?: number; ancre?: "start" | "middle" | "end"; gras?: boolean; rotation?: number } = {}): string {
  const rot = o.rotation ? ` transform="rotate(${o.rotation} ${n2(x)} ${n2(y)})"` : "";
  return `<text x="${n2(x)}" y="${n2(y)}" font-size="${o.taille ?? 2.5}" text-anchor="${o.ancre ?? "middle"}"${o.gras ? ' font-weight="bold"' : ""}${rot}>${echapperXml(t)}</text>`;
}

/**
 * Cote parallèle au segment papier [a, b], décalée de `decalage` mm du côté opposé à `loin` (le centre du bâtiment) :
 * ligne, traits d'extrémité à 45°, longueur réelle écrite au milieu, dans le sens du segment.
 */
function cote(a: [number, number], b: [number, number], longueurM: number, loin: [number, number], decalage = 7, iso = false): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  let nx = -dy / l, ny = dx / l;
  const mx0 = (a[0] + b[0]) / 2, my0 = (a[1] + b[1]) / 2;
  if ((loin[0] - mx0) * nx + (loin[1] - my0) * ny > 0) { nx = -nx; ny = -ny; }
  const A: [number, number] = [a[0] + nx * decalage, a[1] + ny * decalage], B: [number, number] = [b[0] + nx * decalage, b[1] + ny * decalage];
  const ux = dx / l, uy = dy / l, t = 1.2;
  const tick = (p: [number, number]) => `M${n2(p[0] - (ux + nx) * t)},${n2(p[1] - (uy + ny) * t)} L${n2(p[0] + (ux + nx) * t)},${n2(p[1] + (uy + ny) * t)}`;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (iso) {
    // PLANS-ORIENTATION-1 (plan redressé) : angle arrondi au dixième PUIS ramené dans [−90°, 90°[ — une cote verticale
    // se lit de la droite (de bas en haut, usage NF EN ISO 129), et toutes les cotes verticales dans le même sens
    // (pas de 89,99° / −89,99° dus aux arrondis de la rotation).
    angle = Math.round(angle * 10) / 10;
    while (angle >= 90) angle -= 180;
    while (angle < -90) angle += 180;
  } else {
    if (angle > 90) angle -= 180;
    if (angle <= -90) angle += 180;
  }
  const tx = (A[0] + B[0]) / 2 + nx * 1.4, ty = (A[1] + B[1]) / 2 + ny * 1.4;
  return `<g class="cote"><line x1="${n2(A[0])}" y1="${n2(A[1])}" x2="${n2(B[0])}" y2="${n2(B[1])}" stroke="#333" stroke-width="0.18"/>`
    + `<path d="${tick(A)} ${tick(B)}" stroke="#333" stroke-width="0.3"/>${texte(tx, ty + 0.8, metres(longueurM), { taille: 2.2, rotation: Math.round(angle * 10) / 10 })}</g>`;
}

function trait(r: Repere, t: Troncon): string {
  const [ax, ay] = px(r, t.a), [bx, by] = px(r, t.b);
  const ep = (t.epaisseur ?? (t.exterieur ? 0.22 : 0.11)) * r.k;
  const l = `x1="${n2(ax)}" y1="${n2(ay)}" x2="${n2(bx)}" y2="${n2(by)}"`;
  switch (t.type) {
    case "plein": return `<line ${l} stroke="#1d1d1d" stroke-width="${n2(ep)}" stroke-linecap="square"/>`;
    case "fenetre":
    case "baie": return `<line ${l} stroke="#ffffff" stroke-width="${n2(ep)}"/><line ${l} stroke="#3a6ea5" stroke-width="${t.type === "baie" ? 0.5 : 0.35}"/>`;
    case "porte": return `<line ${l} stroke="#ffffff" stroke-width="${n2(ep)}"/><line ${l} stroke="#8a6d3b" stroke-width="0.25" stroke-dasharray="0.8 0.6"/>`;
    case "garde_corps": return `<line ${l} stroke="#555" stroke-width="0.3" stroke-dasharray="1.2 0.8"/>`;
  }
}

function fondPiece(p: { readonly fonction: string; readonly titre: string }): string {
  if (estExterieure(p)) return "#eef5e6";
  if (estPartieCommune(p)) return "#e6edf5";
  return "#faf6ee";
}

/** Nom court d'une pièce (« Séjour · L1 (T3) » → « Séjour », « L1 (T3) »). */
export function nomPiece(titre: string): { nom: string; logement: string | null } {
  const [nom, ...reste] = titre.split("·").map((s) => s.trim());
  return { nom: (nom || titre).slice(0, 40), logement: reste.length ? reste.join(" · ").slice(0, 30) : null };
}

function nord(x: number, y: number, suppose: boolean, angleDeg = 0): string {
  if (!angleDeg) {
    return `<g class="nord"><path d="M${n2(x)},${n2(y - 6)} l2.5,7 l-2.5,-1.8 l-2.5,1.8 z" fill="#1d1d1d"/>${texte(x, y - 7.5, "N", { taille: 3, gras: true })}`
      + `${suppose ? texte(x, y + 4.5, "nord supposé", { taille: 1.8 }) : ""}</g>`;
  }
  // PLANS-ORIENTATION-1 : même flèche, tournée de `angleDeg` (sens trigonométrique, 0 = nord en haut) autour de son
  // centre ; le « N » reste droit (jamais à l'envers), posé au-delà de la pointe. Coordonnées absolues (M / L / Z) :
  // le PDF n'a pas à lire de transformation.
  const a = (angleDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cy = y - 2.5;
  // (dx, dy) papier (y vers le bas) → tourné de angleDeg sens trigo VU SUR LA FEUILLE.
  const q = (dx: number, dy: number): string => `${n2(x + dx * c + dy * s)},${n2(cy - dx * s + dy * c)}`;
  const [tx, ty] = [x - 6.3 * s, cy - 6.3 * c];
  return `<g class="nord" data-angle="${n2(angleDeg)}"><path d="M${q(0, -3.5)} L${q(2.5, 3.5)} L${q(0, 1.7)} L${q(-2.5, 3.5)} Z" fill="#1d1d1d"/>`
    + `${texte(tx, ty + 1, "N", { taille: 3, gras: true })}`
    + texte(x, y + 4.5, `plan redressé de ${(Math.round(Math.abs(angleDeg) * 10) / 10).toFixed(1).replace(".", ",")}°`, { taille: 1.6 })
    + `${suppose ? texte(x, y + 6.8, "nord supposé", { taille: 1.8 }) : ""}</g>`;
}

/** Seuils du redressement : en deçà, le plan reste nord en haut (sortie d'avant) ; au-delà de la dispersion, idem. */
export const ANGLE_REDRESSEMENT_MIN_DEG = 0.05;
export const COHERENCE_REDRESSEMENT_MIN = 0.6;

/**
 * PLANS-ORIENTATION-1 — angle (degrés, sens trigonométrique, dans ]−45°, 45°]) de l'axe dominant des façades : moyenne
 * des directions des côtés des dalles (contour extérieur des bâtiments, tous niveaux, balcons exclus) pondérée par leur
 * longueur, modulo 90° (un côté et son perpendiculaire votent pour le même axe ; calcul sur 4θ). Repli sur les murs de
 * façade, puis sur tous les murs explicites. 0 si rien n'est mesurable, si l'écart est négligeable
 * (< ANGLE_REDRESSEMENT_MIN_DEG) ou si les façades ne s'accordent pas sur un axe (cohérence < COHERENCE_REDRESSEMENT_MIN,
 * plusieurs bâtiments orientés différemment : nord en haut, comme avant). Pur.
 * Redresser le plan = le tourner de −angle : les façades deviennent horizontales / verticales sur la feuille.
 */
export function angleRedressement(m: Pick<Maquette, "dalles" | "murs">): number {
  const segments: [Pt, Pt][] = [];
  for (const d of (m.dalles ?? []).filter((x) => x.nature !== "balcon")) {
    for (let i = 0; i < d.polygone_m.length; i++) segments.push([d.polygone_m[i], d.polygone_m[(i + 1) % d.polygone_m.length]]);
  }
  if (!segments.length) {
    const murs = m.murs ?? [];
    const facades = murs.filter((x) => x.nature === "facade");
    for (const x of facades.length ? facades : murs) segments.push([x.a, x.b]);
  }
  let sx = 0, sy = 0, total = 0;
  for (const [a, b] of segments) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(l > 0.01)) continue;
    const t4 = 4 * Math.atan2(b[1] - a[1], b[0] - a[0]);
    sx += l * Math.cos(t4); sy += l * Math.sin(t4); total += l;
  }
  if (!(total > 0) || Math.hypot(sx, sy) / total < COHERENCE_REDRESSEMENT_MIN) return 0;
  let deg = (Math.atan2(sy, sx) / 4) * (180 / Math.PI);
  if (deg <= -45) deg += 90;
  if (deg > 45) deg -= 90;
  deg = Math.round(deg * 100) / 100;
  return Math.abs(deg) < ANGLE_REDRESSEMENT_MIN_DEG ? 0 : deg;
}

function enveloppe(largeur: number, hauteur: number, corps: string, titreDoc: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(largeur)}mm" height="${n2(hauteur)}mm" viewBox="0 0 ${n2(largeur)} ${n2(hauteur)}" font-family="Helvetica, Arial, sans-serif">`
    + `<title>${echapperXml(titreDoc)}</title><rect x="0" y="0" width="${n2(largeur)}" height="${n2(hauteur)}" fill="#ffffff"/>${corps}</svg>`;
}

function cartouche(x: number, y: number, largeur: number, lignes: readonly string[], titre: string): string {
  const h = CARTOUCHE_MM - 6;
  return `<g class="cartouche"><rect x="${n2(x)}" y="${n2(y)}" width="${n2(largeur)}" height="${h}" fill="none" stroke="#1d1d1d" stroke-width="0.35"/>`
    + texte(x + 3, y + 5.5, titre, { taille: 3.4, ancre: "start", gras: true })
    + lignes.map((l, i) => texte(x + 3, y + 10.5 + i * 4, l, { taille: 2.3, ancre: "start" })).join("")
    + "</g>";
}

export interface PlancheSvg {
  readonly niveau: number;
  readonly libelle: string;
  /** Nom de fichier proposé (« plan-R+1.svg »). */
  readonly fichier: string;
  readonly svg: string;
  /** Format papier en mm (largeur, hauteur) — pour le choix A3 / A2 à l'impression. */
  readonly largeurMm: number;
  readonly hauteurMm: number;
  /**
   * PLANS-ORIENTATION-1 : présent SEULEMENT sur un plan redressé — angle (degrés, sens trigonométrique, 0 = nord en
   * haut) de la flèche du nord sur la feuille ; un bâtiment tourné de +35° donne −35°.
   */
  readonly nordDeg?: number;
  /** PLANCHES-FORMAT-1 : présent SEULEMENT avec `formatIso` — feuille ISO retenue et échelle (dénominateur : 100 → 1/100). */
  readonly feuille?: FeuilleIso;
}

/** PLANCHES-FORMAT-1 — feuille normalisée retenue pour une planche. */
export interface FeuilleIso {
  readonly format: "A3" | "A2" | "A1";
  readonly orientation: "paysage" | "portrait";
  readonly largeurMm: number;
  readonly hauteurMm: number;
  /** Dénominateur de l'échelle (100 → 1/100). */
  readonly echelle: number;
}

/** Feuilles essayées, dans l'ordre de préférence (A3 paysage d'abord). */
export const FEUILLES_ISO: readonly Omit<FeuilleIso, "echelle">[] = [
  { format: "A3", orientation: "paysage", largeurMm: 420, hauteurMm: 297 }, { format: "A3", orientation: "portrait", largeurMm: 297, hauteurMm: 420 },
  { format: "A2", orientation: "paysage", largeurMm: 594, hauteurMm: 420 }, { format: "A2", orientation: "portrait", largeurMm: 420, hauteurMm: 594 },
  { format: "A1", orientation: "paysage", largeurMm: 841, hauteurMm: 594 }, { format: "A1", orientation: "portrait", largeurMm: 594, hauteurMm: 841 },
];
/** Marge autour du dessin sur une feuille ISO (cotes à 7 mm du bâtiment + leur texte ; bandeau du PDF à 9 mm du haut). */
export const MARGE_ISO_MM = 20;
export const ECHELLES_NIVEAU_ISO: readonly number[] = [100, 200];
export const ECHELLES_MASSE_ISO: readonly number[] = [500, 1000];

/**
 * PLANCHES-FORMAT-1 — plus petite feuille ISO (ordre de FEUILLES_ISO) où tient un dessin de `largeurM` × `hauteurM`
 * mètres plus le cartouche, à la première échelle possible de `echelles` ; null si rien ne tient (A1 au 1/200 dépassé :
 * la planche garde alors sa taille libre d'avant). Pur.
 */
export function choisirFeuilleIso(largeurM: number, hauteurM: number, echelles: readonly number[]): FeuilleIso | null {
  for (const echelle of echelles) {
    const k = 1000 / echelle;
    for (const f of FEUILLES_ISO) {
      if (largeurM * k + 2 * MARGE_ISO_MM <= f.largeurMm + 1e-6 && hauteurM * k + 2 * MARGE_ISO_MM + CARTOUCHE_MM <= f.hauteurMm + 1e-6) return { ...f, echelle };
    }
  }
  return null;
}

/** Rang d'une feuille (échelle d'abord, puis format) : plus petit = meilleur. */
const rangFeuille = (f: FeuilleIso | null, echelles: readonly number[]): number => (f ? echelles.indexOf(f.echelle) * 100 + FEUILLES_ISO.findIndex((x) => x.format === f.format && x.orientation === f.orientation) : Infinity);

/** « A1 paysage, 1/100, 841 × 594 mm » (écrit dans le livrable M08). */
export function libelleFeuille(f: FeuilleIso): string {
  return `${f.format} ${f.orientation}, 1/${f.echelle}, ${f.largeurMm} × ${f.hauteurMm} mm`;
}

/** Origine papier d'un dessin centré dans la zone utile d'une feuille ISO (au-dessus du cartouche). */
function origineCentree(f: FeuilleIso, largeurM: number, hauteurM: number): { ox: number; oy: number } {
  const k = 1000 / f.echelle;
  return {
    ox: MARGE_ISO_MM + (f.largeurMm - 2 * MARGE_ISO_MM - largeurM * k) / 2,
    oy: MARGE_ISO_MM + (f.hauteurMm - 2 * MARGE_ISO_MM - CARTOUCHE_MM - hauteurM * k) / 2,
  };
}

/**
 * PLANCHES-FORMAT-1 — mise en page COMMUNE à tous les niveaux : rotation de mise en page (degrés, sens trigonométrique ;
 * 0 = nord en haut), cadre de TOUTE la maquette dans ce repère, feuille ISO. Avec `redresser` et un angle non nul, deux
 * rotations mettent les façades d'équerre (−angle, et −angle ± 90° ramené dans [−90°, 90°]) : on garde celle qui tient
 * sur la meilleure feuille (égalité : −angle, comme PLANS-ORIENTATION-1).
 */
function miseEnPageIso(m: Maquette, redresser: boolean): { rotDeg: number; cadre: [number, number, number, number]; feuille: FeuilleIso | null } {
  const tousPts = pointsDuCadre(m, Number.NaN);
  const angle = redresser ? angleRedressement(m) : 0;
  const essais = angle ? [-angle, -angle + (angle > 0 ? 90 : -90)] : [0];
  let meilleur: { rotDeg: number; cadre: [number, number, number, number]; feuille: FeuilleIso | null } | null = null;
  for (const rotDeg of essais) {
    const rot = rotDeg ? { cos: Math.cos((rotDeg * Math.PI) / 180), sin: Math.sin((rotDeg * Math.PI) / 180) } : null;
    const c = cadre(rot ? tousPts.map((p) => tourner(rot, p)) : tousPts) as [number, number, number, number];
    const feuille = choisirFeuilleIso(c[2] - c[0], c[3] - c[1], ECHELLES_NIVEAU_ISO);
    if (!meilleur || rangFeuille(feuille, ECHELLES_NIVEAU_ISO) < rangFeuille(meilleur.feuille, ECHELLES_NIVEAU_ISO)) meilleur = { rotDeg, cadre: c, feuille };
  }
  return meilleur!;
}

/**
 * PMR-OUVERTURE-1 — symbole d'un escalier demi-tournant (géométrie partagée geometrieDemiTournant, la même que la 3D,
 * l'IFC et M10) : contour, une ligne par marche sur chaque volée, palier intermédiaire, ligne de foulée (rond au départ,
 * flèche de montée à l'arrivée) passant par le palier.
 */
function symboleDemiTournant(r: Repere, e: Escalier, hauteur: number): string {
  const g = geometrieDemiTournant(e, hauteur);
  const t = (c: Pt, v: Pt, k: number): Pt => [c[0] + v[0] * k, c[1] + v[1] * k];
  const rect = (c: Pt, dir: Pt, giron: number, largeur: number): Pt[] => {
    const q: Pt = [-dir[1], dir[0]];
    return [t(t(c, dir, -giron / 2), q, -largeur / 2), t(t(c, dir, giron / 2), q, -largeur / 2), t(t(c, dir, giron / 2), q, largeur / 2), t(t(c, dir, -giron / 2), q, largeur / 2)];
  };
  const trait = "fill=\"none\" stroke=\"#555\"";
  const out = [`<g class="escalier demi-tournant"><polygon points="${pts(r, e.polygone_m)}" ${trait} stroke-width="0.25"/>`];
  for (const b of g.blocs) out.push(`<polygon points="${pts(r, rect(b.centre, b.direction, b.giron, b.largeur))}" ${trait} stroke-width="0.13"/>`);
  const p = g.blocPalier;
  out.push(`<polygon points="${pts(r, rect(p.centre, p.direction, p.giron, p.largeur))}" ${trait} stroke-width="0.2"/>`);
  const v1 = g.blocs.slice(0, g.marches1), v2 = g.blocs.slice(g.marches1);
  if (v1.length && v2.length) {
    const u = v1[0].direction;
    const depart = t(v1[0].centre, u, -v1[0].giron / 2);
    const palier1 = t(v1[v1.length - 1].centre, u, v1[v1.length - 1].giron / 2 + g.palier / 2);
    const palier2 = t(v2[0].centre, u, v2[0].giron / 2 + g.palier / 2);
    const arrivee = t(v2[v2.length - 1].centre, v2[0].direction, v2[v2.length - 1].giron / 2);
    const f = [depart, palier1, palier2, arrivee].map((x) => px(r, x));
    out.push(`<polyline class="foulee" points="${f.map(([x, y]) => `${n2(x)},${n2(y)}`).join(" ")}" ${trait} stroke-width="0.25"/>`);
    out.push(`<circle cx="${n2(f[0][0])}" cy="${n2(f[0][1])}" r="0.6" ${trait} stroke-width="0.25"/>`);
    // Flèche de montée : pointe à l'arrivée, dans le sens de la seconde volée.
    const [ax, ay] = f[3], [bx, by] = f[2], L = Math.hypot(ax - bx, ay - by) || 1, ux = (ax - bx) / L, uy = (ay - by) / L;
    const a1: [number, number] = [ax - ux * 1.8 - uy * 0.9, ay - uy * 1.8 + ux * 0.9], a2: [number, number] = [ax - ux * 1.8 + uy * 0.9, ay - uy * 1.8 - ux * 0.9];
    out.push(`<polygon class="montee" points="${n2(ax)},${n2(ay)} ${n2(a1[0])},${n2(a1[1])} ${n2(a2[0])},${n2(a2[1])}" fill="#555" stroke="none"/>`);
  }
  out.push("</g>");
  return out.join("");
}

/** Plan d'un niveau au 1/100. Erreur si le niveau n'a ni pièce ni dalle. */
export function plancheNiveauSvg(m: Maquette, niveau: number, o: OptionsPlanche = {}): PlancheSvg {
  const pieces = m.pieces.filter((p) => p.niveau === niveau);
  const dalles = (m.dalles ?? []).filter((d) => d.niveau === niveau && d.nature !== "balcon");
  if (!pieces.length && !dalles.length) throw new Error(`niveau ${niveau} absent de la maquette`);
  // PLANCHES-FORMAT-1 : feuille ISO et rotation communes à tous les niveaux (option absente : rien de calculé ici).
  const iso = o.formatIso ? miseEnPageIso(m, !!o.redresser) : null;
  const feuille = iso?.feuille ?? null;
  // PLANS-ORIENTATION-1 : angle de redressement calculé sur TOUTE la maquette (même orientation pour chaque niveau).
  const redressement = iso ? -iso.rotDeg : o.redresser ? angleRedressement(m) : 0;
  const rot = redressement ? { cos: Math.cos((-redressement * Math.PI) / 180), sin: Math.sin((-redressement * Math.PI) / 180) } : null;
  const [x0, y0, x1, y1] = iso && feuille ? iso.cadre : rot ? cadre(pointsDuCadre(m, niveau).map((p) => tourner(rot, p))) : cadreMaquette(m, niveau);
  const k = feuille ? 1000 / feuille.echelle : ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = { k, x0, y1, marge: MARGE_MM, ...(rot ?? {}), ...(feuille ? origineCentree(feuille, x1 - x0, y1 - y0) : {}) };
  const largeur = feuille ? feuille.largeurMm : (x1 - x0) * k + 2 * MARGE_MM;
  const hauteur = feuille ? feuille.hauteurMm : (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
  const libelle = m.niveaux.find((n) => n.niveau === niveau)?.libelle ?? libelleNiveau(niveau);
  const titre = (o.titre ?? m.titre).slice(0, 120);
  const morceaux: string[] = [];
  // Pièces : fond, nom, logement, surface.
  for (const p of pieces) {
    morceaux.push(`<polygon points="${pts(r, p.polygone_m)}" fill="${fondPiece(p)}" stroke="none"/>`);
  }
  // Escaliers : contour et ligne de foulée.
  for (const e of m.escaliers.filter((x) => x.niveau === niveau)) {
    // PMR-OUVERTURE-1 : demi-tournant DESSINÉ (palier_m donné, variante de planPropose) : symbole à deux volées. Sinon
    // (volée droite, demi-tournant importé sans palier_m) : dessin d'avant, inchangé.
    if (e.forme === "demi_tournant" && e.palier_m !== undefined) {
      morceaux.push(symboleDemiTournant(r, e, m.niveaux.find((n) => n.niveau === niveau)?.hauteur_m ?? 2.7));
      continue;
    }
    const c = centre(e.polygone_m);
    const [ax, ay] = px(r, [c[0] - e.montee[0] * 1.2, c[1] - e.montee[1] * 1.2]), [bx, by] = px(r, [c[0] + e.montee[0] * 1.2, c[1] + e.montee[1] * 1.2]);
    morceaux.push(`<polygon points="${pts(r, e.polygone_m)}" fill="none" stroke="#555" stroke-width="0.25"/><line x1="${n2(ax)}" y1="${n2(ay)}" x2="${n2(bx)}" y2="${n2(by)}" stroke="#555" stroke-width="0.25"/>`);
  }
  // Murs et ouvertures.
  for (const t of troncons(m, niveau)) morceaux.push(trait(r, t));
  // Étiquettes des pièces (après les murs, pour rester lisibles).
  for (const p of pieces) {
    const [cx, cy] = px(r, centre(p.polygone_m));
    const { nom, logement } = nomPiece(p.titre);
    const petite = aire(p.polygone_m) < 6;
    morceaux.push(texte(cx, cy - (logement ? 1.6 : 0.6), nom, { taille: petite ? 1.7 : 2.3, gras: !petite }));
    if (logement && !petite) morceaux.push(texte(cx, cy + 1.4, logement, { taille: 1.8 }));
    morceaux.push(texte(cx, cy + (logement && !petite ? 4.2 : 2.4), m2(p.surface_m2), { taille: petite ? 1.6 : 2 }));
  }
  // Cotes de chaque bâtiment (dalle du niveau), le long de deux côtés consécutifs : longueur et profondeur réelles,
  // même pour un bâtiment tourné (orientation selon les côtés de la parcelle).
  for (const d of dalles) {
    const poly = d.polygone_m;
    if (poly.length < 3) continue;
    const c = px(r, centre(poly));
    for (const i of [0, 1]) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      morceaux.push(rot ? cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c, 7, true) : cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c));
    }
  }
  morceaux.push(nord(largeur - 10, 14, !!m.nordSource, -redressement));
  const shab = surfaceHabitable(m, niveau), communs = surfacePartiesCommunes(m, niveau);
  const logements = new Set(pieces.filter((p) => !estPartieCommune(p) && !estExterieure(p)).map((p) => nomPiece(p.titre).logement).filter((x): x is string => !!x)).size;
  const margeC = feuille ? MARGE_ISO_MM : MARGE_MM;
  morceaux.push(cartouche(margeC, hauteur - CARTOUCHE_MM, Math.max(165, largeur - 2 * margeC), [
    feuille
      ? `${libelle} — échelle 1/${feuille.echelle} (imprimer à 100 %, format ${feuille.format} ${feuille.orientation})${o.date ? ` — ${o.date}` : ""}`
      : `${libelle} — échelle 1/100 (imprimer à 100 %, format ${formatPapier(largeur, hauteur)})${o.date ? ` — ${o.date}` : ""}`,
    `Surface habitable du niveau ${m2(shab)}${communs > 0 ? ` ; parties communes ${m2(communs)}` : ""}${logements ? ` ; ${logements} logement(s)` : ""}`,
    "Surfaces mesurées au nu intérieur des murs sur la maquette ; cotes des bâtiments au nu extérieur des façades (contour de la dalle).",
    MENTION_PLANCHE,
  ], titre));
  const fichier = `plan-${niveau === 0 ? "RDC" : niveau < 0 ? `SS${-niveau}` : `R+${niveau}`}.svg`;
  return { niveau, libelle, fichier, svg: enveloppe(largeur, hauteur, morceaux.join(""), `${titre} — ${libelle}`), largeurMm: Math.round(largeur), hauteurMm: Math.round(hauteur), ...(redressement ? { nordDeg: -redressement } : {}), ...(feuille ? { feuille } : {}) };
}

/** Points servant au cadre d'un niveau : les mêmes que cadreMaquette (pièces, murs, dalles ; toute la maquette en repli). */
function pointsDuCadre(m: Maquette, niveau: number): Pt[] {
  // (niveau NaN : aucun niveau ne correspond → toute la maquette, utilisé par la mise en page ISO commune.)
  const tous = (f: (n: number) => boolean): Pt[] => [
    ...m.pieces.filter((p) => f(p.niveau)).flatMap((p) => p.polygone_m),
    ...(m.murs ?? []).filter((x) => f(x.niveau)).flatMap((x) => [x.a, x.b]),
    ...(m.dalles ?? []).filter((x) => f(x.niveau)).flatMap((x) => x.polygone_m),
  ];
  const pts = tous((n) => n === niveau);
  return pts.length ? pts : tous(() => true);
}

/** Plus petit format ISO A (A4…A0, portrait ou paysage) qui contient la planche ; « hors A0 » sinon. */
export function formatPapier(largeurMm: number, hauteurMm: number): string {
  const formats: [string, number, number][] = [["A4", 210, 297], ["A3", 297, 420], ["A2", 420, 594], ["A1", 594, 841], ["A0", 841, 1189]];
  const [a, b] = [Math.min(largeurMm, hauteurMm), Math.max(largeurMm, hauteurMm)];
  return formats.find(([, l, h]) => a <= l && b <= h)?.[0] ?? "hors A0";
}

/** Distance d'un point à un segment (m). */
function distSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Plus courte distance mesurée entre les coins des bâtiments du rez et les limites de la parcelle (m) ; null sans parcelle. */
export function reculMinimalMesure(m: Pick<Maquette, "parcelle_m" | "dalles">, niveau = 0): number | null {
  const parc = m.parcelle_m ?? [];
  const coins = (m.dalles ?? []).filter((d) => d.niveau === niveau && d.nature !== "balcon").flatMap((d) => d.polygone_m);
  if (parc.length < 3 || !coins.length) return null;
  let min = Infinity;
  for (const c of coins) for (let i = 0; i < parc.length; i++) min = Math.min(min, distSegment(c, parc[i], parc[(i + 1) % parc.length]));
  return Math.round(min * 100) / 100;
}

/** Plan de masse au 1/500 (parcelle + emprise des bâtiments). Erreur si la maquette n'a pas de parcelle. */
export function planMasseSvg(m: Maquette, o: OptionsPlanche = {}): PlancheSvg {
  const parc = m.parcelle_m ?? [];
  if (parc.length < 3) throw new Error("plan de masse impossible : la maquette ne porte pas le contour de la parcelle");
  const dalles = (m.dalles ?? []).filter((d) => d.niveau === 0 && d.nature !== "balcon");
  const [x0, y0, x1, y1] = cadre([...parc, ...dalles.flatMap((d) => d.polygone_m)]);
  // PLANCHES-FORMAT-1 : feuille ISO (1/500, sinon 1/1000) seulement avec l'option ; absente : taille libre d'avant.
  const feuille = o.formatIso ? choisirFeuilleIso(x1 - x0, y1 - y0, ECHELLES_MASSE_ISO) : null;
  const k = feuille ? 1000 / feuille.echelle : ECHELLE_MASSE_MM_PAR_M;
  const r: Repere = feuille ? { k, x0, y1, marge: MARGE_MM, ...origineCentree(feuille, x1 - x0, y1 - y0) } : { k, x0, y1, marge: MARGE_MM };
  const largeur = feuille ? feuille.largeurMm : Math.max((x1 - x0) * k + 2 * MARGE_MM, 215);
  const hauteur = feuille ? feuille.hauteurMm : (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
  const margeC = feuille ? MARGE_ISO_MM : MARGE_MM;
  const titre = (o.titre ?? m.titre).slice(0, 120);
  const emprise = dalles.reduce((s, d) => s + aire(d.polygone_m), 0), terrain = aire(parc);
  const recul = reculMinimalMesure(m);
  const niveaux = m.niveaux.filter((n) => n.niveau >= 0).length;
  const corps = [
    `<polygon points="${pts(r, parc)}" fill="#f3f7ee" stroke="#2f6b2f" stroke-width="0.4" stroke-dasharray="2 1"/>`,
    ...dalles.map((d) => `<polygon points="${pts(r, d.polygone_m)}" fill="#d9d2c3" stroke="#1d1d1d" stroke-width="0.35"/>`),
    ...dalles.map((d, i) => { const [cx, cy] = px(r, centre(d.polygone_m)); return texte(cx, cy + 0.8, `Bât. ${i + 1} — R+${Math.max(0, niveaux - 1)}`, { taille: 2.2, gras: true }); }),
    nord(largeur - 10, 14, !!m.nordSource),
    cartouche(margeC, hauteur - CARTOUCHE_MM, Math.max(165, largeur - 2 * margeC), [
      feuille
        ? `Plan de masse — échelle 1/${feuille.echelle} (imprimer à 100 %, format ${feuille.format} ${feuille.orientation})${o.date ? ` — ${o.date}` : ""}`
        : `Plan de masse — échelle 1/500 (imprimer à 100 %, format ${formatPapier(largeur, hauteur)})${o.date ? ` — ${o.date}` : ""}`,
      ...(o.terrainReference ? [
        `Terrain ${m2(o.terrainReference.m2)} (${o.terrainReference.libelle}) ; emprise des bâtiments ${m2(emprise)} (${(Math.round((emprise / o.terrainReference.m2) * 1000) / 10).toFixed(1).replace(".", ",")} % du terrain)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`,
        ...(o.terrainReference.note ? [o.terrainReference.note.charAt(0).toUpperCase() + o.terrainReference.note.slice(1)] : []),
      ] : [`Terrain ${m2(terrain)} ; emprise des bâtiments ${m2(emprise)} (${terrain > 0 ? (Math.round((emprise / terrain) * 1000) / 10).toFixed(1).replace(".", ",") : "?"} %)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`]),
      "Voirie, stationnement, réseaux et accès non dessinés : à étudier.",
      MENTION_PLANCHE,
    ], titre),
  ].join("");
  return { niveau: 0, libelle: "Plan de masse", fichier: "plan-de-masse.svg", svg: enveloppe(largeur, hauteur, corps, `${titre} — plan de masse`), largeurMm: Math.round(largeur), hauteurMm: Math.round(hauteur), ...(feuille ? { feuille } : {}) };
}
