// src/lib/maquette3d/amenagementAuto.ts
// =============================================================================
// « Meubler automatiquement » — module PUR, testé par amenagementAuto.test.ts.
//
// Chaque pièce est reconnue par son nom (séjour, cuisine, chambre, salle de bains, WC, bureau, entrée, dressing,
// balcon…) et reçoit un mobilier adapté, posé comme le ferait un architecte d'intérieur pressé :
//   * les meubles s'adossent aux murs (dos au mur), dans le repère de la pièce (pièces de biais comprises) ;
//   * jamais devant une porte ou une baie (zone de passage de 70 à 90 cm), jamais de meuble haut devant une fenêtre ;
//   * un dégagement est gardé devant chaque meuble (lit, armoire, cuisine…), aucun chevauchement ;
//   * le salon est composé : canapé contre un mur, table basse et tapis devant, meuble TV en face ;
//   * la chambre : tête de lit contre le mur le plus calme, chevets de part et d'autre, armoire ailleurs ;
//   * entre deux niveaux sans escalier, un escalier droit est proposé dans une circulation (ou l'entrée, le séjour),
//     là où il arrive aussi DANS une pièce de l'étage du dessus.
// Un meuble qui ne trouve pas de place est simplement omis (et compté) : rien n'est forcé.
// =============================================================================

import {
  arrondi, aire, dansPolygone, normaliserAngle, nouvelIdMeuble, troncons,
  type Maquette, type MeublePlace, type PieceMaquette, type Pt,
} from "./modele";
import { estEscalier, type ArticleCatalogue } from "./catalogue";

export type TypePiece =
  | "sejour" | "cuisine" | "sejour_cuisine" | "repas" | "chambre" | "chambre_enfant" | "sdb" | "sde" | "wc" | "bureau"
  | "entree" | "dressing" | "exterieur" | "circulation" | "service" | "inconnu";

const sansAccents = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Type de pièce d'après son nom ou sa fonction. */
export function typePiece(p: Pick<PieceMaquette, "titre" | "fonction">): TypePiece {
  const t = sansAccents(`${p.titre} ${p.fonction}`);
  const sej = /sejour|salon|living|piece (de|a) vi(e|vre)/.test(t);
  const cui = /cuisine|kitchenette/.test(t);
  if (sej && cui) return "sejour_cuisine";
  if (sej) return "sejour";
  if (cui) return "cuisine";
  if (/salle a manger|\brepas\b/.test(t)) return "repas";
  if (/chambre|\bch\.? ?\d|suite|parental/.test(t)) return /enfant|bebe/.test(t) ? "chambre_enfant" : "chambre";
  if (/salle de bains?|\bsdb\b|\bbains?\b/.test(t)) return "sdb";
  if (/salle d.?eau|\bsde\b|douche/.test(t)) return "sde";
  if (/\bwc\b|toilette/.test(t)) return "wc";
  if (/bureau|office/.test(t)) return "bureau";
  if (/entree|\bhall\b/.test(t)) return "entree";
  if (/dressing/.test(t)) return "dressing";
  if (/balcon|terrasse|loggia|jardin|patio/.test(t)) return "exterieur";
  if (/degagement|couloir|palier|circulation|\bdgt\b|escalier/.test(t)) return "circulation";
  if (/buanderie|cellier|cave|garage|local|placard|rangement|chaufferie|gaine/.test(t)) return "service";
  return "inconnu";
}

// ───────────────────────── Repère de la pièce ─────────────────────────

type Cote = "N" | "S" | "E" | "O";
interface Rect { x0: number; y0: number; x1: number; y1: number }
interface Ouv { cote: Cote; s0: number; s1: number; type: "porte" | "fenetre" | "baie" }

interface Repere {
  readonly theta: number; // radians
  readonly ox: number;
  readonly oy: number;
  readonly W: number;
  readonly D: number;
  readonly poly: Pt[]; // contour dans le repère local
  readonly versPlan: (x: number, y: number) => Pt;
  readonly versLocal: (x: number, y: number) => Pt;
}

function repere(poly: readonly Pt[]): Repere {
  // Orientation du plus long côté, ramenée dans [−45°, 45°[ : une pièce droite garde θ = 0.
  let best = 0;
  let theta = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L > best) { best = L; theta = Math.atan2(y2 - y1, x2 - x1); }
  }
  const q = Math.PI / 2;
  theta = ((((theta + Math.PI / 4) % q) + q) % q) - Math.PI / 4;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const rot = (x: number, y: number): Pt => [x * c + y * s, -x * s + y * c];
  const tourne = poly.map(([x, y]) => rot(x, y));
  const ox = Math.min(...tourne.map((p) => p[0]));
  const oy = Math.min(...tourne.map((p) => p[1]));
  const W = Math.max(...tourne.map((p) => p[0])) - ox;
  const D = Math.max(...tourne.map((p) => p[1])) - oy;
  return {
    theta, ox, oy, W, D,
    poly: tourne.map(([x, y]) => [x - ox, y - oy] as Pt),
    versPlan: (x, y) => { const X = x + ox; const Y = y + oy; return [X * c - Y * s, X * s + Y * c]; },
    versLocal: (x, y) => { const [a, b] = rot(x, y); return [a - ox, b - oy]; },
  };
}

const longueurCote = (r: Repere, c: Cote): number => (c === "N" || c === "S" ? r.W : r.D);
const oppose: Record<Cote, Cote> = { N: "S", S: "N", E: "O", O: "E" };
/** Rotation (repère local) d'un meuble adossé au côté c : sa face regarde l'intérieur de la pièce. */
const rotationCote: Record<Cote, number> = { N: 0, S: 180, O: 90, E: 270 };

const chevauche = (a: Rect, b: Rect, marge = 0): boolean =>
  a.x0 < b.x1 + marge && b.x0 < a.x1 + marge && a.y0 < b.y1 + marge && b.y0 < a.y1 + marge;

// ───────────────────────── Contexte d'une pièce ─────────────────────────

interface Pose { article: ArticleCatalogue; cx: number; cy: number; rot: number; rect: Rect }

class Piece {
  readonly r: Repere;
  readonly ouvertures: Ouv[] = [];
  /** Zones déjà prises : meubles posés et passages devant les portes. */
  readonly pris: Rect[] = [];
  readonly passages: Rect[] = [];
  readonly poses: Pose[] = [];
  readonly retrait: number;
  readonly aire: number;

  readonly p: PieceMaquette;

  constructor(p: PieceMaquette, maquette: Pick<Maquette, "pieces" | "ouvertures" | "murs">, existants: readonly Rect[], retrait: number) {
    this.p = p;
    this.r = repere(p.polygone_m);
    this.retrait = retrait;
    this.aire = p.surface_m2 > 0 ? p.surface_m2 : aire(p.polygone_m);
    const tol = 0.4;
    for (const t of troncons(maquette, p.niveau)) {
      if (t.type === "plein" || t.type === "garde_corps") continue;
      const a = this.r.versLocal(t.a[0], t.a[1]);
      const b = this.r.versLocal(t.b[0], t.b[1]);
      const cote: Cote | null =
        Math.abs(a[1]) < tol && Math.abs(b[1]) < tol ? "S"
        : Math.abs(a[1] - this.r.D) < tol && Math.abs(b[1] - this.r.D) < tol ? "N"
        : Math.abs(a[0]) < tol && Math.abs(b[0]) < tol ? "O"
        : Math.abs(a[0] - this.r.W) < tol && Math.abs(b[0] - this.r.W) < tol ? "E" : null;
      if (!cote) continue;
      const horiz = cote === "N" || cote === "S";
      const s0 = Math.min(horiz ? a[0] : a[1], horiz ? b[0] : b[1]);
      const s1 = Math.max(horiz ? a[0] : a[1], horiz ? b[0] : b[1]);
      if (s1 < 0 || s0 > longueurCote(this.r, cote)) continue;
      this.ouvertures.push({ cote, s0, s1, type: t.type as Ouv["type"] });
      if (t.type !== "fenetre") {
        const prof = t.type === "porte" ? 0.9 : 0.7;
        this.passages.push(this.bande(cote, s0 - 0.1, s1 + 0.1, prof));
      }
    }
    this.pris.push(...existants);
  }

  /** Rectangle local le long d'un côté : de s0 à s1, sur `prof` mètres vers l'intérieur. */
  bande(c: Cote, s0: number, s1: number, prof: number, depuis = 0): Rect {
    const { W, D } = this.r;
    if (c === "S") return { x0: s0, x1: s1, y0: depuis, y1: depuis + prof };
    if (c === "N") return { x0: s0, x1: s1, y0: D - depuis - prof, y1: D - depuis };
    if (c === "O") return { x0: depuis, x1: depuis + prof, y0: s0, y1: s1 };
    return { x0: W - depuis - prof, x1: W - depuis, y0: s0, y1: s1 };
  }

  dedans(rect: Rect): boolean {
    const pts: Pt[] = [[rect.x0, rect.y0], [rect.x1, rect.y0], [rect.x1, rect.y1], [rect.x0, rect.y1], [(rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2]];
    return pts.every(([x, y]) => dansPolygone(x, y, this.r.poly));
  }

  libre(rect: Rect, degagement: Rect | null): boolean {
    if (!this.dedans(rect)) return false;
    if (this.pris.some((o) => chevauche(rect, o, 0.02)) || this.passages.some((o) => chevauche(rect, o))) return false;
    if (degagement && this.pris.some((o) => chevauche(degagement, o))) return false;
    return true;
  }

  fenetreDevant(c: Cote, s0: number, s1: number): boolean {
    return this.ouvertures.some((o) => o.cote === c && o.type !== "porte" && o.s0 < s1 && s0 < o.s1);
  }

  aDesOuvertures(c: Cote, types: readonly Ouv["type"][]): boolean {
    return this.ouvertures.some((o) => o.cote === c && types.includes(o.type));
  }

  poser(article: ArticleCatalogue, cx: number, cy: number, rot: number, rect: Rect): Pose {
    const pose = { article, cx, cy, rot, rect };
    this.pris.push(rect);
    this.poses.push(pose);
    return pose;
  }

  /**
   * Adosse l'article à l'un des côtés (dans l'ordre donné), au plus près de `ancre` (0 → début du côté, 0,5 → milieu,
   * 1 → fin, ou une abscisse en mètres si `ancreM`). `long` : l'article est posé dans sa longueur le long du mur
   * (escalier). `marges` : place à garder de part et d'autre (chevets d'un lit double).
   */
  adosser(article: ArticleCatalogue, cotes: readonly Cote[], o: { ancre?: number; ancreM?: number; degagement?: number; haut?: boolean; long?: boolean; marges?: number; sens?: 1 | -1 } = {}): Pose | null {
    const [l0, p0] = article.dimensions_m;
    const l = o.long ? p0 : l0;
    const p = o.long ? l0 : p0;
    const marge = o.marges ?? 0;
    const e = this.retrait;
    for (const c of cotes) {
      const L = longueurCote(this.r, c);
      const min = e + l / 2 + marge;
      const max = L - e - l / 2 - marge;
      if (max < min) continue;
      const cible = o.ancreM ?? (o.ancre ?? 0.5) * L;
      const positions: number[] = [];
      for (let s = min; s <= max + 1e-6; s += 0.05) positions.push(s);
      positions.sort((a, b) => Math.abs(a - cible) - Math.abs(b - cible));
      for (const s of positions) {
        const rect = this.bande(c, s - l / 2, s + l / 2, p, e);
        const largeur = this.bande(c, s - l / 2 - marge, s + l / 2 + marge, p, e);
        const deg = o.degagement ? this.bande(c, s - l / 2, s + l / 2, o.degagement, e + p) : null;
        if (o.haut && this.fenetreDevant(c, s - l / 2, s + l / 2)) continue;
        if (!this.libre(largeur, deg)) continue;
        if (deg && !this.dedans(deg)) continue;
        const cx = (rect.x0 + rect.x1) / 2;
        const cy = (rect.y0 + rect.y1) / 2;
        const rot = rotationCote[c] + (o.long ? (o.sens === -1 ? 270 : 90) : 0);
        return this.poser(article, cx, cy, rot, rect);
      }
    }
    return null;
  }

  /** Pose libre (table, tapis, fauteuil) au plus près d'un point local, rotation locale donnée. */
  libreAutour(article: ArticleCatalogue, x0: number, y0: number, rot: number, o: { degagement?: number; sansCollision?: boolean } = {}): Pose | null {
    const [l, p] = article.dimensions_m;
    const tourne = Math.abs(((rot % 180) + 180) % 180 - 90) < 1;
    const hx = (tourne ? p : l) / 2;
    const hy = (tourne ? l : p) / 2;
    const g = o.degagement ?? 0;
    for (let k = 0; k <= 30; k++) {
      for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
        const x = x0 + i * 0.1;
        const y = y0 + j * 0.1;
        const rect = { x0: x - hx, x1: x + hx, y0: y - hy, y1: y + hy };
        const avecG = { x0: rect.x0 - g, x1: rect.x1 + g, y0: rect.y0 - g, y1: rect.y1 + g };
        if (o.sansCollision) { if (this.dedans(rect)) return { article, cx: x, cy: y, rot, rect }; continue; }
        if (!this.dedans(rect) || !this.libre(rect, null)) continue;
        if (g && this.pris.some((q) => chevauche(avecG, q))) continue;
        return this.poser(article, x, y, rot, rect);
      }
    }
    return null;
  }

  versMeuble(pose: Pose): MeublePlace {
    const [x, y] = this.r.versPlan(pose.cx, pose.cy);
    return {
      id: nouvelIdMeuble(), catalogue: pose.article.id, niveau: this.p.niveau,
      x: arrondi(x, 0.01), y: arrondi(y, 0.01),
      rotation_deg: normaliserAngle(pose.rot + (this.r.theta * 180) / Math.PI),
    };
  }
}

// ───────────────────────── Règles par type de pièce ─────────────────────────

type Cat = (id: string) => ArticleCatalogue | undefined;

/** Côtés triés : ceux sans porte ni baie d'abord, puis par longueur décroissante. */
function cotesCalmes(pc: Piece, aussiSansFenetre = false): Cote[] {
  const tous: Cote[] = ["N", "S", "E", "O"];
  const note = (c: Cote): number =>
    (pc.aDesOuvertures(c, ["porte", "baie"]) ? 100 : 0) + (aussiSansFenetre && pc.aDesOuvertures(c, ["fenetre"]) ? 50 : 0) - longueurCote(pc.r, c);
  return tous.sort((a, b) => note(a) - note(b));
}

function salon(pc: Piece, cat: Cat): void {
  const canape = cat(pc.aire >= 16 ? "canape-3p" : "canape-2p");
  if (!canape) return;
  const cotes = cotesCalmes(pc).filter((c) => longueurCote(pc.r, c) >= canape.dimensions_m[0] + 0.4);
  // Profondeur utile en face du canapé : au moins 2,4 m pour la table basse et le passage.
  const profondeur = (c: Cote): number => (c === "N" || c === "S" ? pc.r.D : pc.r.W);
  const choix = cotes.filter((c) => profondeur(c) >= 2.6);
  const sofa = pc.adosser(canape, choix.length ? choix : cotes, { degagement: 1.2 });
  if (!sofa) return;
  const cote = (Object.keys(rotationCote) as Cote[]).find((c) => rotationCote[c] === sofa.rot) ?? "N";
  const nx = cote === "O" ? 1 : cote === "E" ? -1 : 0;
  const ny = cote === "S" ? 1 : cote === "N" ? -1 : 0;
  const tb = cat("table-basse");
  const front = (d: number): [number, number] => [sofa.cx + nx * d, sofa.cy + ny * d];
  const dTable = canape.dimensions_m[1] / 2 + 0.4 + (tb?.dimensions_m[1] ?? 0.6) / 2;
  const tapis = cat("tapis-salon");
  if (tapis) {
    const [x, y] = front(dTable - 0.1);
    const t = pc.libreAutour(tapis, x, y, sofa.rot, { sansCollision: true });
    if (t) pc.poses.push(t); // posé sous la table : n'occupe pas la place des autres meubles
  }
  if (tb) { const [x, y] = front(dTable); pc.libreAutour(tb, x, y, sofa.rot); }
  const tv = cat("meuble-tv");
  if (tv) {
    const s = cote === "N" || cote === "S" ? sofa.cx : sofa.cy;
    pc.adosser(tv, [oppose[cote]], { ancreM: s, degagement: 0.8 }) ?? pc.adosser(tv, cotesCalmes(pc), { degagement: 0.8 });
  }
  if (pc.aire >= 20) {
    const f = cat("fauteuil");
    if (f) {
      // À côté de la table basse, tourné vers elle.
      const ox = ny !== 0 ? 1.4 : 0;
      const oy = nx !== 0 ? 1.4 : 0;
      const [x, y] = front(dTable);
      pc.libreAutour(f, x + ox, y + oy, normaliserAngle((Math.atan2(-ox, oy) * 180) / Math.PI), { degagement: 0.15 });
    }
  }
  const plante = cat("plante-grande");
  if (plante) pc.adosser(plante, cotesCalmes(pc), { ancre: 0 }) ?? pc.adosser(plante, cotesCalmes(pc), { ancre: 1 });
}

function tableRepas(pc: Piece, cat: Cat, prefere?: [number, number]): void {
  const t = cat(pc.aire >= 14 ? "table-repas-6" : "table-repas-4");
  if (!t) return;
  const rot = pc.r.W >= pc.r.D ? 0 : 90;
  const [x, y] = prefere ?? [pc.r.W / 2, pc.r.D / 2];
  // Chaises comprises dans l'article : 70 cm de passage autour.
  pc.libreAutour(t, x, y, rot, { degagement: 0.35 });
}

function cuisine(pc: Piece, cat: Cat, avecTable: boolean): void {
  const cotes = cotesCalmes(pc, true);
  const lin = cat("cuisine-240");
  const court = cat("cuisine-180");
  let k = null as Pose | null;
  for (const a of [lin, court]) {
    if (!a || k) continue;
    k = pc.adosser(a, cotes, { ancre: 0.3, degagement: 1.0, haut: true }) ?? pc.adosser(a, cotes, { ancre: 0.3, degagement: 1.0 });
  }
  const frigo = cat("refrigerateur");
  if (frigo && k) {
    const cote = (Object.keys(rotationCote) as Cote[]).find((c) => rotationCote[c] === k!.rot) ?? "N";
    const s = cote === "N" || cote === "S" ? k.rect.x1 : k.rect.y1;
    pc.adosser(frigo, [cote], { ancreM: s + 0.35, degagement: 0.9, haut: true }) ?? pc.adosser(frigo, cotes, { ancre: 1, degagement: 0.9, haut: true });
  }
  if (avecTable && pc.aire >= 10) tableRepas(pc, cat);
  else if (pc.aire >= 18 && cat("ilot")) pc.libreAutour(cat("ilot")!, pc.r.W / 2, pc.r.D / 2, pc.r.W >= pc.r.D ? 0 : 90, { degagement: 0.9 });
}

function chambre(pc: Piece, cat: Cat, enfant: boolean): void {
  const id = enfant || pc.aire < 9 ? "lit-90" : pc.aire < 11.5 ? "lit-140" : "lit-160";
  const lit = cat(id);
  if (!lit) return;
  const double = id !== "lit-90";
  const cotes = cotesCalmes(pc, true);
  const pose = pc.adosser(lit, cotes, { degagement: 0.6, marges: double ? 0.5 : 0.1 }) ?? pc.adosser(lit, cotes, { degagement: 0.5 });
  const chevet = cat("chevet");
  if (pose && chevet) {
    const cote = (Object.keys(rotationCote) as Cote[]).find((c) => rotationCote[c] === pose.rot) ?? "N";
    const horiz = cote === "N" || cote === "S";
    const s = horiz ? pose.cx : pose.cy;
    for (const k of double ? [-1, 1] : [1]) pc.adosser(chevet, [cote], { ancreM: s + k * (lit.dimensions_m[0] / 2 + 0.24) });
  }
  const armoire = cat(pc.aire >= 12 ? "armoire-160" : "armoire-100");
  if (armoire) pc.adosser(armoire, cotesCalmes(pc, true), { ancre: 0, degagement: 0.7, haut: true }) ?? pc.adosser(armoire, cotesCalmes(pc, true), { ancre: 1, degagement: 0.7, haut: true });
  if (pc.aire >= 13 && cat("commode")) pc.adosser(cat("commode")!, cotesCalmes(pc), { ancre: 0.5, degagement: 0.6 });
  if (enfant && cat("bureau")) pc.adosser(cat("bureau")!, cotesCalmes(pc), { degagement: 0.7 });
}

function bains(pc: Piece, cat: Cat, avecBaignoire: boolean, avecWc: boolean): void {
  const cotes = cotesCalmes(pc);
  const bain = avecBaignoire && pc.aire >= 4.2 ? cat("baignoire") : cat("douche");
  if (bain) pc.adosser(bain, cotes, { ancre: 0, degagement: 0.6, long: false }) ?? pc.adosser(bain, cotes, { ancre: 1, degagement: 0.6 });
  const vasque = cat("vasque");
  if (vasque) pc.adosser(vasque, cotes, { ancre: 1, degagement: 0.6 }) ?? pc.adosser(vasque, cotes, { ancre: 0.5, degagement: 0.6 });
  if (avecWc && cat("wc")) pc.adosser(cat("wc")!, cotes, { ancre: 1, degagement: 0.6 });
}

function meublerPiece(pc: Piece, type: TypePiece, cat: Cat, ctx: { cuisineSeparee: boolean; repasSepare: boolean }): void {
  switch (type) {
    // Une seule table à manger par niveau : dans la salle à manger, sinon la cuisine, sinon le séjour.
    case "sejour": salon(pc, cat); if (!ctx.repasSepare && !ctx.cuisineSeparee && pc.aire >= 26) tableRepas(pc, cat); break;
    case "sejour_cuisine": cuisine(pc, cat, false); salon(pc, cat); tableRepas(pc, cat); break;
    case "cuisine": cuisine(pc, cat, !ctx.repasSepare); break;
    case "repas": tableRepas(pc, cat); break;
    case "chambre": chambre(pc, cat, false); break;
    case "chambre_enfant": chambre(pc, cat, true); break;
    case "sdb": bains(pc, cat, true, pc.aire >= 5.5); break;
    case "sde": bains(pc, cat, false, false); break;
    case "wc": {
      const w = cat("wc");
      if (w) pc.adosser(w, cotesCalmes(pc), { degagement: 0.55 }) ?? pc.adosser(w, ["N", "S", "E", "O"], { degagement: 0.4 });
      // Lave-mains obligatoire dans un WC séparé : sur un autre mur, le plus près possible de la porte.
      const lm = cat("lave-main");
      if (lm) pc.adosser(lm, cotesCalmes(pc), { ancre: 1, degagement: 0.45 }) ?? pc.adosser(lm, cotesCalmes(pc), { ancre: 0, degagement: 0.45 });
      break;
    }
    case "bureau": {
      const b = cat("bureau");
      if (b) pc.adosser(b, cotesCalmes(pc), { degagement: 0.8 });
      const bib = cat("bibliotheque");
      if (bib) pc.adosser(bib, cotesCalmes(pc, true), { ancre: 0, degagement: 0.6, haut: true });
      break;
    }
    case "entree": {
      if (pc.aire >= 4 && cat("commode")) pc.adosser(cat("commode")!, cotesCalmes(pc), { degagement: 0.9 });
      if (cat("plante-petite")) pc.adosser(cat("plante-petite")!, cotesCalmes(pc), { ancre: 0 });
      break;
    }
    case "dressing": {
      const a = cat("armoire-100");
      if (a) for (let i = 0; i < 4; i++) if (!pc.adosser(a, cotesCalmes(pc), { ancre: 0, degagement: 0.65 })) break;
      break;
    }
    case "exterieur": {
      if (pc.aire >= 8) tableRepas(pc, cat);
      else if (pc.aire >= 3 && cat("chaise")) { for (let i = 0; i < 2; i++) pc.adosser(cat("chaise")!, cotesCalmes(pc), { ancre: i ? 0.65 : 0.35 }); }
      if (cat("plante-grande")) pc.adosser(cat("plante-grande")!, cotesCalmes(pc), { ancre: 1 });
      break;
    }
    case "circulation": if (pc.aire >= 4 && cat("plante-petite")) pc.adosser(cat("plante-petite")!, cotesCalmes(pc), { ancre: 1 }); break;
    default: break;
  }
}

// ───────────────────────── Espace PMR (cercle de 1,50 m) ─────────────────────────

const PIECES_PMR = new Set<TypePiece>(["wc", "sdb", "sde"]);
const REQUIS: Record<string, readonly (readonly string[])[]> = {
  wc: [["wc"]],
  sdb: [["baignoire", "douche"], ["vasque"]],
  sde: [["douche"], ["vasque"]],
};

/**
 * WC et salles de bains : on garde libre un carré de 1,50 m (le cercle de giration y tient) et on meuble autour ;
 * plusieurs emplacements du carré sont essayés, du centre vers les bords, jusqu'à ce que les équipements
 * indispensables trouvent leur place. Pièce trop petite : meublée sans réserve (le repère PMR le signalera).
 */
function meublerAvecCerclePMR(p: PieceMaquette, type: TypePiece, initial: Piece, neuve: () => Piece, cat: Cat, ctx: { cuisineSeparee: boolean; repasSepare: boolean }): Piece {
  const d = 1.5;
  const { W, D } = initial.r;
  const e = initial.retrait;
  const requis = REQUIS[type] ?? [];
  const complet = (pc: Piece): boolean => requis.every((ids) => pc.poses.some((x) => ids.includes(x.article.id)));
  if (W - 2 * e >= d && D - 2 * e >= d) {
    const centres: [number, number][] = [];
    for (let x = e + d / 2; x <= W - e - d / 2 + 1e-6; x += 0.1) for (let y = e + d / 2; y <= D - e - d / 2 + 1e-6; y += 0.1) centres.push([x, y]);
    centres.sort((a, b) => Math.hypot(a[0] - W / 2, a[1] - D / 2) - Math.hypot(b[0] - W / 2, b[1] - D / 2));
    for (const [cx, cy] of centres.filter((_, i) => i % 3 === 0).slice(0, 40)) {
      const pc = neuve();
      const reserve = { x0: cx - d / 2, x1: cx + d / 2, y0: cy - d / 2, y1: cy + d / 2 };
      if (!pc.dedans(reserve)) continue;
      pc.passages.push(reserve);
      meublerPiece(pc, type, cat, ctx);
      if (complet(pc)) return pc;
    }
  }
  meublerPiece(initial, type, cat, ctx);
  return initial;
}

// ───────────────────────── Escaliers proposés ─────────────────────────

function proposerEscaliers(
  m: Pick<Maquette, "pieces" | "ouvertures" | "murs" | "niveaux" | "escaliers">, meubles: readonly MeublePlace[], cat: Cat,
  pieces: Map<string, Piece>, nouveaux: MeublePlace[], creerPiece: (p: PieceMaquette) => Piece, reserves: { niveau: number; coins: Pt[] }[],
): string[] {
  const notes: string[] = [];
  // Escalier droit d'abord ; s'il ne tient nulle part, quart tournant (plus compact en longueur).
  const articles = [cat("escalier-droit"), cat("escalier-quart")].filter((a): a is ArticleCatalogue => !!a);
  if (!articles.length) return notes;
  const niveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  for (let i = 0; i + 1 < niveaux.length; i++) {
    const n = niveaux[i].niveau;
    const haut = niveaux[i + 1].niveau;
    const deja = m.escaliers.some((e) => e.niveau === n) || [...meubles, ...nouveaux].some((x) => {
      const a = cat(x.catalogue);
      return x.niveau === n && !!a && estEscalier(a);
    });
    if (deja) continue;
    const ordre: TypePiece[] = ["circulation", "entree", "sejour", "sejour_cuisine", "repas"];
    const candidates = m.pieces
      .filter((p) => p.niveau === n && ordre.includes(typePiece(p)))
      .sort((a, b) => ordre.indexOf(typePiece(a)) - ordre.indexOf(typePiece(b)) || b.surface_m2 - a.surface_m2);
    const dessus = m.pieces.filter((p) => p.niveau === haut);
    let pose: MeublePlace | null = null;
    for (const esc of articles) for (const p of candidates) {
      if (pose) break;
      const pc = pieces.get(p.id) ?? creerPiece(p);
      pieces.set(p.id, pc);
      // On essaie les côtés et les deux sens de montée ; l'arrivée doit tomber entière dans une pièce de l'étage.
      for (const c of ["N", "S", "E", "O"] as Cote[]) {
        for (const sens of [1, -1] as const) {
          for (const ancre of [0, 1, 0.5]) {
            const essai = pc.adosser(esc, [c], { long: true, ancre, sens, degagement: 0.2 });
            if (!essai) continue;
            const coins: Pt[] = [[essai.rect.x0, essai.rect.y0], [essai.rect.x1, essai.rect.y0], [essai.rect.x1, essai.rect.y1], [essai.rect.x0, essai.rect.y1]]
              .map(([x, y]) => pc.r.versPlan(x, y));
            if (dessus.some((q) => coins.every(([x, y]) => dansPolygone(x, y, q.polygone_m)))) {
              pose = pc.versMeuble(essai);
              reserves.push({ niveau: haut, coins }); // trémie : rien ne sera posé dessus à l'étage
              break;
            }
            // Refusé : on libère la place prise par l'essai.
            pc.pris.splice(pc.pris.indexOf(essai.rect), 1);
            pc.poses.splice(pc.poses.indexOf(essai), 1);
          }
          if (pose) break;
        }
        if (pose) break;
      }
      if (pose) break;
    }
    if (pose) { nouveaux.push(pose); notes.push(`Escalier proposé entre ${niveaux[i].libelle.toLowerCase()} et ${niveaux[i + 1].libelle.toLowerCase()} : vérifiez sa position.`); }
    else notes.push(`Pas de place trouvée pour un escalier entre ${niveaux[i].libelle.toLowerCase()} et ${niveaux[i + 1].libelle.toLowerCase()} : ajoutez-le avec « Aménager ».`);
  }
  return notes;
}

// ───────────────────────── Entrée ─────────────────────────

export interface ResultatAmenagement {
  /** Meubles ajoutés (les meubles déjà posés ne sont pas touchés). */
  readonly meubles: readonly MeublePlace[];
  readonly piecesMeublees: readonly string[];
  readonly piecesIgnorees: readonly string[];
  readonly notes: readonly string[];
}

/**
 * Meuble les pièces de la maquette. `seulementVides` : les pièces qui ont déjà un meuble sont laissées telles quelles.
 * Les meubles existants sont pris en compte (pas de chevauchement). Les escaliers manquants sont proposés.
 */
export function amenagerAutomatiquement(
  m: Pick<Maquette, "pieces" | "ouvertures" | "murs" | "niveaux" | "escaliers">,
  existants: readonly MeublePlace[],
  catalogue: readonly ArticleCatalogue[],
  o: { seulementVides?: boolean } = {},
): ResultatAmenagement {
  const parId = new Map(catalogue.map((a) => [a.id, a]));
  const cat: Cat = (id) => parId.get(id);
  const retrait = (niveau: number): number => ((m.murs ?? []).some((x) => x.niveau === niveau) ? 0.03 : 0.12);

  const creerPiece = (p: PieceMaquette): Piece => {
    const r = repere(p.polygone_m);
    const rects: Rect[] = [];
    for (const x of existants) {
      const a = cat(x.catalogue);
      if (!a || x.niveau !== p.niveau || a.dimensions_m[2] < 0.05) continue;
      // Emprise du meuble existant dans le repère de la pièce (rectangle englobant de ses 4 coins).
      const rad = (x.rotation_deg * Math.PI) / 180;
      const [l, q] = a.dimensions_m;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      const coins = [[-l / 2, -q / 2], [l / 2, -q / 2], [l / 2, q / 2], [-l / 2, q / 2]].map(([u, v]) => r.versLocal(x.x + u * c + v * s, x.y - (-u * s + v * c)));
      rects.push({ x0: Math.min(...coins.map((k) => k[0])), x1: Math.max(...coins.map((k) => k[0])), y0: Math.min(...coins.map((k) => k[1])), y1: Math.max(...coins.map((k) => k[1])) });
    }
    for (const res of reserves) {
      if (res.niveau !== p.niveau) continue;
      const loc = res.coins.map(([x, y]) => r.versLocal(x, y));
      rects.push({ x0: Math.min(...loc.map((k) => k[0])), x1: Math.max(...loc.map((k) => k[0])), y0: Math.min(...loc.map((k) => k[1])) - 0.6, y1: Math.max(...loc.map((k) => k[1])) + 0.6 });
    }
    return new Piece(p, m, rects, retrait(p.niveau));
  };

  const meublees: string[] = [];
  const ignorees: string[] = [];
  const nouveaux: MeublePlace[] = [];
  const pieces = new Map<string, Piece>();
  const reserves: { niveau: number; coins: Pt[] }[] = [];
  // Escaliers de la maquette (plan lu, Studio) : rien n'est posé sur leur emprise, ni sur la trémie qu'ils ouvrent
  // dans le niveau du dessus (une volée arrêtée à un palier intermédiaire n'ouvre pas le plancher).
  const ordreNiveaux = [...m.niveaux].sort((a, b) => a.niveau - b.niveau);
  for (const e of m.escaliers) {
    reserves.push({ niveau: e.niveau, coins: [...e.polygone_m] });
    const i = ordreNiveaux.findIndex((n) => n.niveau === e.niveau);
    const haut = i >= 0 ? ordreNiveaux[i + 1] : undefined;
    const franchit = haut && (e.arrivee_m === undefined || e.arrivee_m >= haut.altitude_m - ordreNiveaux[i].altitude_m - 0.3);
    if (haut && franchit) reserves.push({ niveau: haut.niveau, coins: [...e.polygone_m] });
  }
  // Les escaliers d'abord : ils fixent la circulation et la trémie de l'étage, les meubles s'organisent autour.
  const notes = proposerEscaliers(m, existants, cat, pieces, nouveaux, creerPiece, reserves);
  const types = new Map(m.pieces.map((p) => [p.id, typePiece(p)]));
  const ctxNiveau = (n: number) => ({
    cuisineSeparee: m.pieces.some((p) => p.niveau === n && types.get(p.id) === "cuisine"),
    repasSepare: m.pieces.some((p) => p.niveau === n && types.get(p.id) === "repas"),
  });

  for (const p of m.pieces) {
    const type = types.get(p.id) ?? "inconnu";
    if (type === "inconnu" || type === "service") { ignorees.push(p.titre); continue; }
    const occupee = existants.some((x) => x.niveau === p.niveau && dansPolygone(x.x, x.y, p.polygone_m));
    if (o.seulementVides && occupee) continue;
    const initial = pieces.get(p.id) ?? creerPiece(p);
    const avant = initial.poses.length;
    let pc = initial;
    if (PIECES_PMR.has(type)) pc = meublerAvecCerclePMR(p, type, initial, () => creerPiece(p), cat, ctxNiveau(p.niveau));
    else meublerPiece(pc, type, cat, ctxNiveau(p.niveau));
    pieces.set(p.id, pc);
    const debut = pc === initial ? avant : 0;
    if (pc.poses.length > debut) {
      meublees.push(p.titre);
      nouveaux.push(...pc.poses.slice(debut).map((x) => pc.versMeuble(x)));
    }
  }
  return { meubles: nouveaux, piecesMeublees: meublees, piecesIgnorees: ignorees, notes };
}
