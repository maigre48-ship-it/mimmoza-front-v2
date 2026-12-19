// src/lib/maquette3d/modele.ts
// =============================================================================
// Maquette 3D « façon Bayut » (vue maison de poupée) — module PUR, testé par
// modele.test.ts (node --test). Aucune dépendance à three.js ni au DOM.
//
// Deux sources possibles, dans le dossier public d'une visite (visites/<id>/) :
//   1. maquette-3d.json (format mimmozia.maquette-3d v1, écrit par le Studio) :
//      niveaux, pièces, ouvertures (portes, fenêtres, baies), escaliers, meubles ;
//   2. à défaut, visite-interactive.json (VIS-69) : on reprend ses pièces
//      (polygones + surfaces) et on monte les murs sur leurs contours.
//
// Conventions (identiques au manifeste de visite) : plan x = est, y = nord, en
// mètres ; niveau 0 = rez-de-chaussée. Repère three.js : X = est, Z = −nord.
// =============================================================================

import { lireFinitions, type Finitions } from "./finitions.ts";

export const FORMAT_MAQUETTE = "mimmozia.maquette-3d";
export const FICHIER_MAQUETTE = "maquette-3d.json";
export const HAUTEUR_DEFAUT_M = 2.5;
export const DALLE_DEFAUT_M = 0.25;

export type Pt = readonly [number, number];

export interface NiveauMaquette {
  readonly niveau: number;
  readonly libelle: string;
  readonly altitude_m: number;
  readonly hauteur_m: number;
}

export interface PieceMaquette {
  readonly id: string;
  readonly titre: string;
  readonly fonction: string;
  readonly niveau: number;
  readonly surface_m2: number;
  readonly polygone_m: readonly Pt[];
}

export type TypeOuverture = "porte" | "fenetre" | "baie";

export interface Ouverture {
  readonly niveau: number;
  readonly type: TypeOuverture;
  readonly a: Pt;
  readonly b: Pt;
  /** Hauteur d'allège et hauteur de l'ouverture (m), si le plan les donne. */
  readonly allege_m?: number;
  readonly hauteur_m?: number;
}

export type NatureMur = "facade" | "refend" | "cloison";

/** Mur explicite (axe du mur), quand la source les donne (plan lu, Studio) : prioritaire sur les contours des pièces. */
export interface MurMaquette {
  readonly niveau: number;
  readonly a: Pt;
  readonly b: Pt;
  readonly epaisseur_m: number;
  readonly nature: NatureMur;
}

/** Dalle d'un niveau (contour extérieur du bâtiment) : posée sous les sols des pièces. */
export interface DalleMaquette {
  readonly niveau: number;
  readonly polygone_m: readonly Pt[];
  /** Trémies du modèle (export du Studio) : percées dans la dalle et les sols de ce niveau. */
  readonly trous_m?: readonly (readonly Pt[])[];
  readonly nature?: "balcon";
}

/** Escalier : emprise au sol sur son niveau de départ ; `montee` = direction (unitaire) de la montée en plan. */
export interface Escalier {
  readonly niveau: number;
  readonly polygone_m: readonly Pt[];
  readonly montee: Pt;
  /** Compléments du Studio (facultatifs) : hélice (centre, rayon), nombre de marches, hauteurs de départ et d'arrivée
   *  au-dessus du sol fini du niveau (une volée peut s'arrêter à un palier intermédiaire).
   *  Quart tournant (escaliers lus sur un plan) : première volée selon `montee`, palier d'angle au bout, seconde volée
   *  vers la `tournant` (gauche / droite, vu en montant) ; `largeur_m` = largeur des volées.
   *  Demi-tournant (deux volées parallèles de sens opposés, palier au bout de la première) : première volée selon
   *  `montee` du côté opposé à `tournant`, seconde volée en sens inverse du côté `tournant`. */
  readonly forme?: "droit" | "quart_tournant" | "demi_tournant" | "helicoidal";
  readonly tournant?: "gauche" | "droite";
  readonly largeur_m?: number;
  /** Hélice : sens de rotation en montant, vu de dessus (sinon déduit de `montee`). */
  readonly rotation?: "trigo" | "horaire";
  readonly marches?: number;
  /**
   * PLANS-CONFORMES-2 — demi-tournant DESSINÉ (proposition Mimmoza) : profondeur du palier intermédiaire (m). Présent, il
   * fixe la convention « volées égales » (contremarches réparties moitié-moitié, le palier au niveau de la dernière
   * marche de la première volée) ; absent, la convention de lecture des plans importés s'applique (voir
   * geometrieDemiTournant).
   */
  readonly palier_m?: number;
  readonly depart_m?: number;
  readonly arrivee_m?: number;
  readonly centre_m?: Pt;
  readonly rayon_m?: number;
}

/**
 * Direction (unitaire, en plan) dans laquelle on ARRIVE en haut de l'escalier : celle de la montée pour une volée
 * droite, celle de la seconde volée pour un quart tournant, l'inverse de la montée pour un demi-tournant ; null pour
 * une hélice (arrivée tangente, côté inconnu).
 */
export function arriveeEscalier(e: Pick<Escalier, "montee" | "forme" | "tournant">): Pt | null {
  if (e.forme === "helicoidal") return null;
  if (e.forme === "demi_tournant") return [0 - e.montee[0], 0 - e.montee[1]];
  if (e.forme === "quart_tournant") {
    const [ux, uy] = e.montee;
    return e.tournant === "droite" ? [uy, 0 - ux] : [0 - uy, ux];
  }
  return e.montee;
}

/** Une marche (ou le palier) d'un escalier, en plan : bloc de `giron` × `largeur` centré, orienté selon `direction`. */
export interface BlocEscalier {
  readonly centre: Pt;
  /** Direction (unitaire) de la montée sur ce bloc. */
  readonly direction: Pt;
  readonly giron: number;
  readonly largeur: number;
  /** Rang du bloc en contremarches depuis le départ : son dessus est à rang × (hauteur ÷ contremarches). */
  readonly rang: number;
}

export interface GeometrieDemiTournant {
  /** Largeur de chaque volée (m), profondeur du palier intermédiaire (m), longueur en plan de chaque volée (m). */
  readonly largeurVolee: number;
  readonly palier: number;
  readonly longueurVolee: number;
  /** Nombre de contremarches de l'étage (palier compris dans la convention des plans importés). */
  readonly contremarches: number;
  readonly marches1: number;
  readonly marches2: number;
  readonly giron1: number;
  readonly giron2: number;
  readonly blocs: readonly BlocEscalier[];
  /** Le palier intermédiaire (bloc de `palier` × largeur totale). */
  readonly blocPalier: BlocEscalier;
  /** true : convention « volées égales » (palier_m donné) ; false : convention des plans importés. */
  readonly explicite: boolean;
}

/**
 * PLANS-CONFORMES-2 — géométrie d'un escalier DEMI-TOURNANT (deux volées parallèles de sens opposés, palier au bout de la
 * première), lue par la 3D (scene.ts), l'IFC (ifcMaquette.ts) et le contrôle PMR M10 (controlePmr.ts) : une seule source.
 * Emprise : `polygone_m` (rectangle), longueur L selon `montee`, largeur W ; première volée du côté opposé à `tournant`,
 * seconde volée du côté `tournant` ; volées de largeur w = min(largeur_m ?? 1, W ÷ 2).
 *   · `palier_m` donné (proposition Mimmoza) : palier de cette profondeur ; n contremarches réparties ⌈n/2⌉ + ⌊n/2⌋,
 *     chaque volée de longueur L − palier ; une marche par giron, la dernière au nez du palier (même convention que la
 *     volée droite d'ESCALIER-1) : 8 + 8 marches de 0,28 m pour 16 contremarches ;
 *   · sinon (plans importés, comportement de la 3D d'avant) : palier = min(w, L ÷ 3) ; n1 = round((n − 1) ÷ 2) marches,
 *     le palier compte pour une contremarche, n2 = n − 1 − n1, giron de la seconde volée borné à celui de la première.
 */
export function geometrieDemiTournant(
  e: Pick<Escalier, "polygone_m" | "montee" | "tournant" | "largeur_m" | "marches" | "palier_m">, hauteur: number,
): GeometrieDemiTournant {
  const l = Math.hypot(e.montee[0], e.montee[1]) || 1;
  const u: Pt = [e.montee[0] / l, e.montee[1] / l];
  const d: Pt = e.tournant === "droite" ? [u[1], 0 - u[0]] : [0 - u[1], u[0]];
  const s = e.polygone_m.map((p) => p[0] * u[0] + p[1] * u[1]);
  const q = e.polygone_m.map((p) => p[0] * d[0] + p[1] * d[1]);
  const [s0, s1, q0, q1] = [Math.min(...s), Math.max(...s), Math.min(...q), Math.max(...q)];
  const L = s1 - s0;
  const W = q1 - q0;
  const w = Math.max(0.5, Math.min(e.largeur_m ?? 1, W / 2));
  const vers = (sv: number, qv: number): Pt => [u[0] * sv + d[0] * qv, u[1] * sv + d[1] * qv];
  const inv: Pt = [0 - u[0], 0 - u[1]];
  const explicite = e.palier_m !== undefined && e.palier_m > 0 && e.palier_m < L - 0.5;
  let wp: number, n: number, n1: number, n2: number, rangPalier: number, g1: number, g2: number;
  if (explicite) {
    wp = e.palier_m as number;
    n = e.marches ?? Math.max(4, Math.ceil(hauteur / 0.17 - 1e-9));
    n1 = Math.ceil(n / 2);
    n2 = Math.max(1, n - n1);
    rangPalier = n1;
    g1 = (L - wp) / n1;
    g2 = (L - wp) / n2;
  } else {
    wp = Math.min(w, L / 3);
    n = e.marches ?? Math.max(6, Math.round(hauteur / 0.18));
    n1 = Math.max(1, Math.round((n - 1) / 2));
    n2 = Math.max(1, n - 1 - n1);
    rangPalier = n1 + 1;
    g1 = (L - wp) / n1;
    g2 = Math.min(g1, (L - wp) / n2);
  }
  const lv = L - wp;
  const blocs: BlocEscalier[] = [];
  for (let i = 0; i < n1; i++) blocs.push({ centre: vers(s0 + (i + 0.5) * g1, q0 + w / 2), direction: u, giron: g1, largeur: w, rang: i + 1 });
  const blocPalier: BlocEscalier = { centre: vers(s1 - wp / 2, (q0 + q1) / 2), direction: u, giron: wp, largeur: W, rang: rangPalier };
  for (let j = 0; j < n2; j++) blocs.push({ centre: vers(s1 - wp - (j + 0.5) * g2, q1 - w / 2), direction: inv, giron: g2, largeur: w, rang: rangPalier + 1 + j });
  return {
    largeurVolee: w, palier: wp, longueurVolee: lv, contremarches: explicite ? n1 + n2 : n1 + 1 + n2, marches1: n1, marches2: n2,
    giron1: g1, giron2: g2, blocs, blocPalier, explicite,
  };
}

/** Gaine d'ascenseur (export du Studio) : vide vertical sur ce niveau. */
export interface GaineMaquette {
  readonly niveau: number;
  readonly polygone_m: readonly Pt[];
  readonly reservee?: boolean;
}

export interface MeublePlace {
  readonly id: string;
  /** Identifiant de l'article du catalogue de meubles. */
  readonly catalogue: string;
  readonly niveau: number;
  readonly x: number;
  readonly y: number;
  /** Rotation autour de la verticale, sens trigonométrique vu de dessus. */
  readonly rotation_deg: number;
}

export interface Maquette {
  readonly titre: string;
  readonly niveaux: readonly NiveauMaquette[];
  readonly pieces: readonly PieceMaquette[];
  readonly ouvertures: readonly Ouverture[];
  readonly escaliers: readonly Escalier[];
  readonly meubles: readonly MeublePlace[];
  /** Murs explicites (facultatif) : s'ils existent pour un niveau, ils remplacent les murs déduits des pièces. */
  readonly murs?: readonly MurMaquette[];
  readonly dalles?: readonly DalleMaquette[];
  readonly gaines?: readonly GaineMaquette[];
  /** Avertissements écrits par le Studio dans le fichier (limites de l'export). */
  readonly avertissementsSource?: readonly string[];
  /** Le nord est-il supposé (parcelle non géoréférencée) ? Texte du Studio (repere.nord). */
  readonly nordSource?: string;
  /** Sols et murs choisis, par pièce (catalogue src/lib/maquette3d/finitions.ts). */
  readonly finitions?: Finitions;
  /** Parcelle du projet en mètres, dans le repère de la maquette (export du Studio). */
  readonly parcelle_m?: readonly Pt[];
  /** Réglages de l'extérieur, bruts : lus par lireExterieur (src/lib/maquette3d/exterieur.ts). */
  readonly exterieur?: Readonly<Record<string, unknown>>;
  /** « maquette » : maquette-3d.json ; « visite » : pièces de la visite interactive ; « plan » : plan lu (PDF, DXF). */
  readonly source: "maquette" | "visite" | "plan";
}

export type LectureMaquette =
  | { readonly ok: true; readonly maquette: Maquette; readonly avertissements: readonly string[] }
  | { readonly ok: false; readonly erreur: string };

type J = Record<string, unknown>;
const estObjet = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);
const estNombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const estTexte = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const texte = (v: unknown, defaut: string, max = 80): string => (estTexte(v) ? v.trim().slice(0, max) : defaut);

function lirePoint(v: unknown): Pt | null {
  return Array.isArray(v) && v.length >= 2 && estNombre(v[0]) && estNombre(v[1]) ? [v[0], v[1]] : null;
}

function lirePolygone(v: unknown): Pt[] | null {
  if (!Array.isArray(v)) return null;
  const pts: Pt[] = [];
  for (const p of v) {
    const q = lirePoint(p);
    if (!q) return null;
    pts.push(q);
  }
  // Un polygone fermé répète parfois son premier point : on le retire.
  if (pts.length > 3 && distance(pts[0], pts[pts.length - 1]) < 1e-6) pts.pop();
  return pts.length >= 3 ? pts : null;
}

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** Aire (m²) d'un polygone simple, formule du lacet. */
export function aire(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** Centre de gravité d'un polygone (repli sur la moyenne des sommets s'il est dégénéré). */
export function centre(poly: readonly Pt[]): [number, number] {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = poly.length || 1;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function cadre(points: readonly Pt[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

/** Espace extérieur (pas de murs pleins sur ses bords libres : garde-corps). */
export function estExterieure(p: Pick<PieceMaquette, "fonction" | "titre">): boolean {
  return /balcon|terrasse|loggia|jardin|patio/i.test(`${p.fonction} ${p.titre}`);
}

/** Pièce humide ou de service : carrelage. */
export function estHumide(p: Pick<PieceMaquette, "fonction" | "titre">): boolean {
  return /bain|douche|salle d.?eau|\bsdb\b|\bsde\b|\bwc\b|toilette|buanderie|cellier|cuisine/i.test(`${p.fonction} ${p.titre}`);
}

/**
 * Niveau du rez-de-chaussée (VISITE-NUIT-1) : le plus bas des niveaux hors sol (≥ 0) ; sans niveau hors sol, le plus
 * bas. Avant, « le niveau le plus bas » servait de rez-de-chaussée partout : avec un sous-sol, le jardin descendait à
 * −2,80 m (le sous-sol sortait de terre), la pose sur la parcelle visait la cave, les baies du rez recevaient des balcons.
 */
export function niveauRez(niveaux: readonly { readonly niveau: number }[]): number {
  const hors = niveaux.filter((n) => n.niveau >= 0).map((n) => n.niveau);
  if (hors.length) return Math.min(...hors);
  return niveaux.length ? Math.min(...niveaux.map((n) => n.niveau)) : 0;
}

export function libelleNiveau(n: number): string {
  if (n === 0) return "Rez-de-chaussée";
  if (n < 0) return n === -1 ? "Sous-sol" : `Sous-sol ${-n}`;
  return n === 1 ? "1er étage" : `${n}e étage`;
}

export function libelleCourtNiveau(n: number): string {
  return n === 0 ? "RDC" : n < 0 ? `SS${n === -1 ? "" : -n}` : `R+${n}`;
}

function niveauxParDefaut(nums: readonly number[], hauteur = HAUTEUR_DEFAUT_M): NiveauMaquette[] {
  return [...new Set(nums)].sort((a, b) => a - b).map((n) => ({
    niveau: n, libelle: libelleNiveau(n), altitude_m: n * (hauteur + DALLE_DEFAUT_M), hauteur_m: hauteur,
  }));
}

/** Lit maquette-3d.json : refuse ce qui empêcherait l'affichage, écarte (avec avertissement) le reste. */
export function lireMaquette(brut: unknown): LectureMaquette {
  if (!estObjet(brut)) return { ok: false, erreur: "maquette illisible" };
  if (brut["format"] !== FORMAT_MAQUETTE) return { ok: false, erreur: "format de maquette inconnu" };
  if (brut["version"] !== 1) return { ok: false, erreur: `version de maquette non prise en charge (${String(brut["version"])})` };
  const avert: string[] = [];

  const pieces: PieceMaquette[] = [];
  const brutsPieces = Array.isArray(brut["pieces"]) ? brut["pieces"] : [];
  brutsPieces.forEach((p, i) => {
    const poly = estObjet(p) ? lirePolygone(p["polygone_m"]) : null;
    if (!estObjet(p) || !poly) {
      avert.push(`pièce ${i + 1} ignorée (contour invalide)`);
      return;
    }
    pieces.push({
      id: texte(p["id"], `piece-${i + 1}`, 60),
      titre: texte(p["titre"], "Pièce"),
      fonction: texte(p["fonction"], ""),
      niveau: estNombre(p["niveau"]) ? Math.round(p["niveau"]) : 0,
      surface_m2: estNombre(p["surface_m2"]) && p["surface_m2"] > 0 ? p["surface_m2"] : Math.round(aire(poly) * 10) / 10,
      polygone_m: poly,
    });
  });
  if (!pieces.length) return { ok: false, erreur: "aucune pièce exploitable" };

  const declares: NiveauMaquette[] = [];
  for (const n of Array.isArray(brut["niveaux"]) ? brut["niveaux"] : []) {
    if (!estObjet(n) || !estNombre(n["niveau"])) continue;
    const num = Math.round(n["niveau"]);
    const hauteur = estNombre(n["hauteur_m"]) && n["hauteur_m"] > 1.8 && n["hauteur_m"] < 8 ? n["hauteur_m"] : HAUTEUR_DEFAUT_M;
    declares.push({
      niveau: num,
      libelle: texte(n["libelle"], libelleNiveau(num)),
      altitude_m: estNombre(n["altitude_m"]) ? n["altitude_m"] : num * (hauteur + DALLE_DEFAUT_M),
      hauteur_m: hauteur,
    });
  }
  const parNum = new Map(declares.map((n) => [n.niveau, n]));
  for (const d of niveauxParDefaut(pieces.map((p) => p.niveau))) if (!parNum.has(d.niveau)) parNum.set(d.niveau, d);
  const niveaux = [...parNum.values()].filter((n) => pieces.some((p) => p.niveau === n.niveau)).sort((a, b) => a.niveau - b.niveau);

  const ouvertures: Ouverture[] = [];
  for (const o of Array.isArray(brut["ouvertures"]) ? brut["ouvertures"] : []) {
    const a = estObjet(o) ? lirePoint(o["a"]) : null;
    const b = estObjet(o) ? lirePoint(o["b"]) : null;
    const type = estObjet(o) ? o["type"] : null;
    if (!a || !b || (type !== "porte" && type !== "fenetre" && type !== "baie") || distance(a, b) < 0.3) {
      avert.push("ouverture ignorée (type ou extrémités invalides)");
      continue;
    }
    const allege = estObjet(o) && estNombre(o["allege_m"]) && o["allege_m"] >= 0 && o["allege_m"] < 3 ? o["allege_m"] : undefined;
    const haut = estObjet(o) && estNombre(o["hauteur_m"]) && o["hauteur_m"] > 0.3 && o["hauteur_m"] < 6 ? o["hauteur_m"] : undefined;
    ouvertures.push({
      niveau: estObjet(o) && estNombre(o["niveau"]) ? Math.round(o["niveau"]) : 0, type, a, b,
      ...(allege !== undefined ? { allege_m: allege } : {}), ...(haut !== undefined ? { hauteur_m: haut } : {}),
    });
  }

  const murs: MurMaquette[] = [];
  for (const x of Array.isArray(brut["murs"]) ? brut["murs"] : []) {
    const a = estObjet(x) ? lirePoint(x["a"]) : null;
    const b = estObjet(x) ? lirePoint(x["b"]) : null;
    if (!estObjet(x) || !a || !b || distance(a, b) < 0.05) continue;
    const nature = x["nature"] === "facade" || x["nature"] === "refend" ? x["nature"] : "cloison";
    const ep = estNombre(x["epaisseur_m"]) ? Math.min(0.8, Math.max(0.04, x["epaisseur_m"])) : nature === "cloison" ? 0.1 : 0.2;
    murs.push({ niveau: estNombre(x["niveau"]) ? Math.round(x["niveau"]) : 0, a, b, epaisseur_m: ep, nature });
  }
  const dalles: DalleMaquette[] = [];
  for (const x of Array.isArray(brut["dalles"]) ? brut["dalles"] : []) {
    const poly = estObjet(x) ? lirePolygone(x["polygone_m"]) : null;
    if (!estObjet(x) || !poly) continue;
    const trous = (Array.isArray(x["trous_m"]) ? x["trous_m"] : []).map(lirePolygone).filter((t): t is Pt[] => !!t);
    dalles.push({
      niveau: estNombre(x["niveau"]) ? Math.round(x["niveau"]) : 0, polygone_m: poly,
      ...(trous.length ? { trous_m: trous } : {}), ...(x["nature"] === "balcon" ? { nature: "balcon" as const } : {}),
    });
  }
  const gaines: GaineMaquette[] = [];
  for (const x of Array.isArray(brut["gaines"]) ? brut["gaines"] : []) {
    const poly = estObjet(x) ? lirePolygone(x["polygone_m"]) : null;
    if (estObjet(x) && poly) gaines.push({ niveau: estNombre(x["niveau"]) ? Math.round(x["niveau"]) : 0, polygone_m: poly, ...(x["reservee"] === true ? { reservee: true } : {}) });
  }

  const escaliers: Escalier[] = [];
  for (const e of Array.isArray(brut["escaliers"]) ? brut["escaliers"] : []) {
    const poly = estObjet(e) ? lirePolygone(e["polygone_m"]) : null;
    const m = estObjet(e) ? lirePoint(e["montee"]) : null;
    if (!estObjet(e) || !poly || !m || Math.hypot(m[0], m[1]) < 1e-6) {
      avert.push("escalier ignoré");
      continue;
    }
    const l = Math.hypot(m[0], m[1]);
    const centre = lirePoint(e["centre_m"]);
    const helice = e["forme"] === "helicoidal" && !!centre && estNombre(e["rayon_m"]) && e["rayon_m"] > 0.3 && e["rayon_m"] < 3;
    const hauteur = (v: unknown): number | undefined => (estNombre(v) && v >= 0 && v < 8 ? v : undefined);
    const depart = hauteur(e["depart_m"]);
    const arrivee = hauteur(e["arrivee_m"]);
    const quart = (e["forme"] === "quart_tournant" || e["forme"] === "demi_tournant") && (e["tournant"] === "gauche" || e["tournant"] === "droite");
    escaliers.push({
      niveau: estNombre(e["niveau"]) ? Math.round(e["niveau"]) : 0, polygone_m: poly, montee: [m[0] / l, m[1] / l],
      ...(helice
        ? { forme: "helicoidal" as const, centre_m: centre, rayon_m: e["rayon_m"] as number, ...(e["rotation"] === "trigo" || e["rotation"] === "horaire" ? { rotation: e["rotation"] } : {}) }
        : quart
          ? { forme: e["forme"] as "quart_tournant" | "demi_tournant", tournant: e["tournant"] as "gauche" | "droite", ...(estNombre(e["largeur_m"]) && e["largeur_m"] >= 0.5 && e["largeur_m"] <= 3 ? { largeur_m: e["largeur_m"] } : {}) }
          : e["forme"] === "droit" ? { forme: "droit" as const } : {}),
      ...(estNombre(e["marches"]) && e["marches"] >= 2 && e["marches"] <= 40 ? { marches: Math.round(e["marches"]) } : {}),
      ...(quart && e["forme"] === "demi_tournant" && estNombre(e["palier_m"]) && e["palier_m"] >= 0.5 && e["palier_m"] <= 3 ? { palier_m: e["palier_m"] } : {}),
      ...(depart !== undefined ? { depart_m: depart } : {}),
      ...(arrivee !== undefined && arrivee > (depart ?? 0) + 0.2 ? { arrivee_m: arrivee } : {}),
    });
  }

  return {
    ok: true,
    maquette: {
      titre: texte(brut["titre"], "Maquette 3D", 120),
      niveaux, pieces, ouvertures, escaliers,
      meubles: lireMeubles(brut["meubles"]),
      ...(murs.length ? { murs } : {}),
      ...(dalles.length ? { dalles } : {}),
      ...(gaines.length ? { gaines } : {}),
      ...(Array.isArray(brut["avertissements"]) && brut["avertissements"].some(estTexte)
        ? { avertissementsSource: brut["avertissements"].filter(estTexte).slice(0, 20).map((t) => t.slice(0, 300)) }
        // MENAGE-2 : maquette de l'application relue (appareil, compte) : ses champs portent leur nom en mémoire. Avant, la
        // mention « Proposition indicative Mimmoza — ni plan d'architecte… » était perdue à chaque réouverture.
        : Array.isArray(brut["avertissementsSource"]) && brut["avertissementsSource"].some(estTexte)
          ? { avertissementsSource: brut["avertissementsSource"].filter(estTexte).slice(0, 20).map((t) => t.slice(0, 300)) } : {}),
      ...(estObjet(brut["repere"]) && estTexte(brut["repere"]["nord"]) ? { nordSource: brut["repere"]["nord"].slice(0, 200) }
        : estTexte(brut["nordSource"]) ? { nordSource: brut["nordSource"].slice(0, 200) } : {}),
      ...(Object.keys(lireFinitions(brut["finitions"])).length ? { finitions: lireFinitions(brut["finitions"]) } : {}),
      ...(estObjet(brut["exterieur"]) ? { exterieur: brut["exterieur"] } : {}),
      // Parcelle du projet, en mètres dans le repère de la maquette (facultatif) : « parcelle_m » ou « parcelle.polygone_m ».
      ...((() => {
        const brutP = brut["parcelle_m"] ?? (estObjet(brut["parcelle"]) ? brut["parcelle"]["polygone_m"] : undefined);
        const poly = brutP === undefined ? null : lirePolygone(brutP);
        return poly && poly.length >= 3 ? { parcelle_m: poly } : {};
      })()),
      source: "maquette",
    },
    avertissements: avert,
  };
}

/** Pièces de la visite interactive (VIS-69) → maquette sans ouvertures ni meubles. */
export function maquetteDepuisPieces(
  titre: string,
  pieces: readonly { id: string; titre: string; fonction: string; niveau: number; surface_m2: number; polygone_m: readonly (readonly [number, number])[] }[],
): Maquette | null {
  const retenues: PieceMaquette[] = [];
  for (const p of pieces) {
    const poly = lirePolygone(p.polygone_m);
    if (!poly) continue;
    retenues.push({ id: p.id, titre: p.titre, fonction: p.fonction, niveau: p.niveau, surface_m2: p.surface_m2 > 0 ? p.surface_m2 : aire(poly), polygone_m: poly });
  }
  if (!retenues.length) return null;
  return {
    titre, niveaux: niveauxParDefaut(retenues.map((p) => p.niveau)), pieces: retenues,
    ouvertures: [], escaliers: [], meubles: [], source: "visite",
  };
}

// ───────────────────────── Meubles placés ─────────────────────────

const RE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

/** Liste de meubles placés (maquette publiée ou sauvegarde locale) : les entrées invalides sont écartées. */
export function lireMeubles(brut: unknown): MeublePlace[] {
  if (!Array.isArray(brut)) return [];
  const vus = new Set<string>();
  const out: MeublePlace[] = [];
  for (const m of brut) {
    if (!estObjet(m) || !estTexte(m["id"]) || !estTexte(m["catalogue"]) || !estNombre(m["x"]) || !estNombre(m["y"])) continue;
    const id = m["id"].trim();
    const cat = m["catalogue"].trim();
    if (!RE_ID.test(id) || !RE_ID.test(cat) || vus.has(id)) continue;
    vus.add(id);
    out.push({
      id, catalogue: cat,
      niveau: estNombre(m["niveau"]) ? Math.round(m["niveau"]) : 0,
      x: arrondi(m["x"]), y: arrondi(m["y"]),
      rotation_deg: estNombre(m["rotation_deg"]) ? normaliserAngle(m["rotation_deg"]) : 0,
    });
  }
  return out;
}

export function normaliserAngle(deg: number): number {
  const r = ((deg % 360) + 360) % 360;
  return Math.round(r * 10) / 10;
}

/** Arrondi au centimètre (évite les dérives de flottants dans les sauvegardes). */
export function arrondi(v: number, pas = 0.01): number {
  const r = Number((Math.round(v / pas) * pas).toFixed(3));
  return r === 0 ? 0 : r; // jamais −0 dans une sauvegarde
}

export function nouvelIdMeuble(aleatoire: () => number = Math.random): string {
  return `m-${Date.now().toString(36)}-${Math.floor(aleatoire() * 1e6).toString(36)}`;
}

/** Clé de sauvegarde locale de l'aménagement d'une visite (une par visite et par navigateur). */
export function cleAmenagement(visiteId: string): string {
  return `mimmoza.maquette3d.v1.${visiteId}`;
}

/** Pièce qui contient le point (x, y) du plan au niveau donné, ou null. */
export function pieceSous(m: Pick<Maquette, "pieces">, niveau: number, x: number, y: number): PieceMaquette | null {
  for (const p of m.pieces) {
    if (p.niveau === niveau && dansPolygone(x, y, p.polygone_m)) return p;
  }
  return null;
}

/**
 * Côté « dehors » d'un mur de façade : normale unitaire tournée vers le côté où il n'y a PAS de pièce intérieure.
 * Sondes à `ep/2 + 0,2 m` de l'axe, au quart, à la moitié et aux trois quarts du mur (une sonde peut tomber dans une
 * baie ou un angle) ; une pièce extérieure (terrasse, balcon) compte comme dehors. Sans pièce d'un côté ni de l'autre
 * (mur de cour, pignon), les mêmes sondes regardent la dalle du niveau (contour du bâtiment lu sur le plan). Juste
 * aussi côté COUR d'un bâtiment en peigne ou en U, contrairement à « à l'opposé du centre ». null si rien ne tranche.
 */
export function normaleDehors(m: Pick<Maquette, "pieces" | "dalles">, niveau: number, a: Pt, b: Pt, ep: number): Pt | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 0.05) return null;
  const nx = -dy / L;
  const ny = dx / L;
  const d = ep / 2 + 0.2;
  const dedans = (x: number, y: number): boolean => {
    const p = pieceSous(m, niveau, x, y);
    return !!p && !estExterieure(p);
  };
  const dalles = (m.dalles ?? []).filter((x) => x.niveau === niveau);
  const sousDalle = (x: number, y: number): boolean => dalles.some((x0) => dansPolygone(x, y, x0.polygone_m));
  const voter = (test: (x: number, y: number) => boolean): number => {
    let score = 0; // > 0 : le côté +n est dehors
    for (const t of [0.25, 0.5, 0.75]) {
      const x = a[0] + dx * t;
      const y = a[1] + dy * t;
      score += (test(x - nx * d, y - ny * d) ? 1 : 0) - (test(x + nx * d, y + ny * d) ? 1 : 0);
    }
    return score;
  };
  const score = voter(dedans) || (dalles.length ? voter(sousDalle) : 0);
  return score > 0 ? [nx, ny] : score < 0 ? [-nx, -ny] : null;
}

export function dansPolygone(x: number, y: number, poly: readonly Pt[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/**
 * Trémie à percer dans un sol (ou une dalle) : la trémie elle-même si tous ses sommets sont dans le polygone ; sinon,
 * pour un escalier posé contre un mur (bord de la trémie SUR le nu du mur, donc sur le bord du sol de la pièce), la
 * trémie resserrée de `retrait` m vers son centre si elle y tient alors ; sinon null (trémie à cheval sur deux pièces).
 */
export function tremieDans(trou: readonly Pt[], poly: readonly Pt[], retrait = 0.015): Pt[] | null {
  if (trou.every(([x, y]) => dansPolygone(x, y, poly))) return [...trou];
  const [cx, cy] = centre(trou);
  const serre = trou.map(([x, y]): Pt => {
    const l = Math.hypot(cx - x, cy - y);
    return l > retrait * 2 ? [x + ((cx - x) * retrait) / l, y + ((cy - y) * retrait) / l] : [x, y];
  });
  return serre.every(([x, y]) => dansPolygone(x, y, poly)) ? serre : null;
}

// ───────────────────────── Placement d'un nouveau meuble ─────────────────────────

/** Emprise au sol (rectangle aligné sur les axes) d'un meuble l × p tourné de `deg`. */
export interface Emprise {
  readonly x: number;
  readonly y: number;
  readonly hx: number;
  readonly hy: number;
}

export function emprise(x: number, y: number, l: number, p: number, deg: number): Emprise {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { x, y, hx: (l / 2) * c + (p / 2) * s, hy: (l / 2) * s + (p / 2) * c };
}

const chevauche = (a: Emprise, b: Emprise, marge: number): boolean =>
  Math.abs(a.x - b.x) < a.hx + b.hx + marge && Math.abs(a.y - b.y) < a.hy + b.hy + marge;

/**
 * Premier emplacement libre pour un meuble l × p (sans rotation) autour de (x0, y0) :
 * entièrement dans une pièce du niveau (à 12 cm des murs) et sans chevaucher les
 * meubles déjà posés. Recherche en spirale carrée par pas de 25 cm ; à défaut, (x0, y0).
 */
export function emplacementLibre(
  pieces: readonly PieceMaquette[], niveau: number, occupees: readonly Emprise[],
  l: number, p: number, x0: number, y0: number, pas = 0.25, rayonMax = 6,
): [number, number] {
  const duNiveau = pieces.filter((q) => q.niveau === niveau);
  const depart = duNiveau.find((q) => dansPolygone(x0, y0, q.polygone_m)) ?? null;
  const libre = (x: number, y: number, piece: PieceMaquette | null): boolean => {
    const e = emprise(x, y, l + 0.24, p + 0.24, 0);
    const coins: Pt[] = [[e.x - e.hx, e.y - e.hy], [e.x + e.hx, e.y - e.hy], [e.x + e.hx, e.y + e.hy], [e.x - e.hx, e.y + e.hy]];
    const contenante = duNiveau.find((q) => dansPolygone(x, y, q.polygone_m));
    if (!contenante || (piece && contenante !== piece)) return false;
    if (!coins.every(([cx, cy]) => dansPolygone(cx, cy, contenante.polygone_m))) return false;
    const moi = emprise(x, y, l, p, 0);
    return occupees.every((o) => !chevauche(moi, o, 0.05));
  };
  const n = Math.round(rayonMax / pas);
  // D'abord dans la pièce de départ, puis n'importe où à l'étage si elle est pleine.
  for (const piece of depart ? [depart, null] : [null]) {
    for (let k = 0; k <= n; k++) {
      for (let i = -k; i <= k; i++) {
        for (let j = -k; j <= k; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
          const x = arrondi(x0 + i * pas, 0.05);
          const y = arrondi(y0 + j * pas, 0.05);
          if (libre(x, y, piece)) return [x, y];
        }
      }
    }
  }
  return [arrondi(x0, 0.05), arrondi(y0, 0.05)];
}

// ───────────────────────── Murs ─────────────────────────

export type TypeTroncon = "plein" | TypeOuverture | "garde_corps";

export interface Troncon {
  readonly a: Pt;
  readonly b: Pt;
  readonly type: TypeTroncon;
  /** Mur de façade (épais) ; faux pour une cloison entre deux pièces. */
  readonly exterieur: boolean;
  /** Épaisseur réelle (murs explicites) ; sinon 22 cm en façade, 11 cm en cloison. */
  readonly epaisseur?: number;
  readonly allege?: number;
  readonly hauteur?: number;
}

const EPS = 0.02;
const cleNombre = (v: number): string => (Math.round(v * 100) / 100).toFixed(2);
const clePoint = (p: Pt): string => `${cleNombre(p[0])},${cleNombre(p[1])}`;

/** Paramètre t de la projection de p sur [a, b] et distance de p à la droite (a, b). */
function projection(p: Pt, a: Pt, b: Pt): { t: number; d: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  const d = Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / Math.sqrt(l2);
  return { t, d };
}

/**
 * Murs d'un niveau, déduits des contours des pièces : chaque bord est découpé aux
 * sommets des autres pièces qui le touchent, les bords communs à deux pièces ne
 * donnent qu'une cloison, les bords d'une seule pièce intérieure sont des façades,
 * les bords libres d'un balcon ou d'une terrasse deviennent des garde-corps.
 * Les ouvertures du niveau découpent ensuite les murs (porte, fenêtre, baie).
 */
export function troncons(m: Pick<Maquette, "pieces" | "ouvertures" | "murs">, niveau: number): Troncon[] {
  const explicites = (m.murs ?? []).filter((x) => x.niveau === niveau);
  if (explicites.length) return tronconsExplicites(explicites, m.ouvertures.filter((o) => o.niveau === niveau));
  const pieces = m.pieces.filter((p) => p.niveau === niveau);
  const sommets = pieces.flatMap((p) => p.polygone_m);

  interface Brin { a: Pt; b: Pt; interieurs: Set<number>; exterieurs: Set<number> }
  const brins = new Map<string, Brin>();
  pieces.forEach((p, ip) => {
    const ext = estExterieure(p);
    const poly = p.polygone_m;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      const L = distance(a, b);
      if (L < EPS) continue;
      const ts = [0, 1];
      for (const s of sommets) {
        const { t, d } = projection(s, a, b);
        if (d < EPS && t * L > EPS && (1 - t) * L > EPS) ts.push(t);
      }
      ts.sort((u, v) => u - v);
      for (let i = 0; i < ts.length - 1; i++) {
        if ((ts[i + 1] - ts[i]) * L < EPS) continue;
        const pa: Pt = [a[0] + (b[0] - a[0]) * ts[i], a[1] + (b[1] - a[1]) * ts[i]];
        const pb: Pt = [a[0] + (b[0] - a[0]) * ts[i + 1], a[1] + (b[1] - a[1]) * ts[i + 1]];
        const ka = clePoint(pa);
        const kb = clePoint(pb);
        const cle = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        let brin = brins.get(cle);
        if (!brin) {
          brin = ka < kb ? { a: pa, b: pb, interieurs: new Set(), exterieurs: new Set() } : { a: pb, b: pa, interieurs: new Set(), exterieurs: new Set() };
          brins.set(cle, brin);
        }
        (ext ? brin.exterieurs : brin.interieurs).add(ip);
      }
    }
  });

  const ouv = m.ouvertures.filter((o) => o.niveau === niveau);
  const out: Troncon[] = [];
  for (const brin of brins.values()) {
    const ni = brin.interieurs.size;
    if (ni === 0) {
      if (brin.exterieurs.size === 1) out.push({ a: brin.a, b: brin.b, type: "garde_corps", exterieur: true });
      continue;
    }
    out.push(...decouper(brin.a, brin.b, ni === 1, undefined, ouv, 0.15));
  }
  return out;
}

/** Découpe un mur [a, b] par les ouvertures posées dessus (tolérance `tol` en m de part et d'autre de l'axe). */
function decouper(a: Pt, b: Pt, exterieur: boolean, epaisseur: number | undefined, ouv: readonly Ouverture[], tol: number): Troncon[] {
  const L = distance(a, b);
  const base = epaisseur !== undefined ? { exterieur, epaisseur } : { exterieur };
  const coupes: { t0: number; t1: number; o: Ouverture }[] = [];
  for (const o of ouv) {
    const pa = projection(o.a, a, b);
    const pb = projection(o.b, a, b);
    if (pa.d > tol || pb.d > tol) continue;
    const t0 = Math.max(0, Math.min(pa.t, pb.t));
    const t1 = Math.min(1, Math.max(pa.t, pb.t));
    if ((t1 - t0) * L > 0.05) coupes.push({ t0, t1, o });
  }
  coupes.sort((u, v) => u.t0 - v.t0);
  const point = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const out: Troncon[] = [];
  let t = 0;
  for (const c of coupes) {
    const t0 = Math.max(c.t0, t);
    if (c.t1 <= t0) continue;
    if ((t0 - t) * L > EPS) out.push({ a: point(t), b: point(t0), type: "plein", ...base });
    out.push({
      a: point(t0), b: point(c.t1), type: c.o.type, ...base,
      ...(c.o.allege_m !== undefined ? { allege: c.o.allege_m } : {}),
      ...(c.o.hauteur_m !== undefined ? { hauteur: c.o.hauteur_m } : {}),
    });
    t = c.t1;
  }
  if ((1 - t) * L > EPS) out.push({ a: point(t), b: point(1), type: "plein", ...base });
  return out;
}

/** Murs explicites d'un niveau, découpés par leurs ouvertures (tolérance : la demi-épaisseur du mur). */
function tronconsExplicites(murs: readonly MurMaquette[], ouv: readonly Ouverture[]): Troncon[] {
  return murs.flatMap((m) => (distance(m.a, m.b) < EPS ? [] : decouper(m.a, m.b, m.nature === "facade", m.epaisseur_m, ouv, Math.max(0.08, m.epaisseur_m / 2 + 0.03))));
}

/** Cadre de vue d'un niveau (ou de toute la maquette) : [xmin, ymin, xmax, ymax]. */
export function cadreMaquette(m: Pick<Maquette, "pieces" | "murs" | "dalles">, niveau?: number): [number, number, number, number] {
  const du = (n: number) => niveau === undefined || n === niveau;
  const tous = (filtre: (n: number) => boolean): Pt[] => [
    ...m.pieces.filter((p) => filtre(p.niveau)).flatMap((p) => p.polygone_m),
    ...(m.murs ?? []).filter((x) => filtre(x.niveau)).flatMap((x) => [x.a, x.b]),
    ...(m.dalles ?? []).filter((x) => filtre(x.niveau)).flatMap((x) => x.polygone_m),
  ];
  const pts = tous(du);
  return cadre(pts.length ? pts : tous(() => true));
}

/**
 * Partie commune d'un immeuble (hall, palier, circulation, cage d'escalier… marqués « commun(e)(s) »), ou plateau non
 * affecté : hors surface habitable. CONVERGENCE-3D-2 — le « Hall » d'une maison (sans « commun ») reste habitable.
 */
export function estPartieCommune(p: Pick<PieceMaquette, "fonction" | "titre">): boolean {
  const t = `${p.fonction} ${p.titre}`;
  // (« salle commune », ancien nom du séjour, reste habitable.)
  return /\b(hall|palier|circulation|couloir|cage d.?escalier|d[ée]gagement|local|locaux)\b[^·]*\bcommun(e|s|es)?\b|parties? communes?|non affect[ée]/i.test(t);
}

/** Surface habitable d'un niveau (ou de toute la maquette) : hors balcons et terrasses, hors parties communes. */
export function surfaceHabitable(m: Pick<Maquette, "pieces">, niveau?: number): number {
  return m.pieces
    .filter((p) => (niveau === undefined || p.niveau === niveau) && !estExterieure(p) && !estPartieCommune(p))
    .reduce((s, p) => s + p.surface_m2, 0);
}

/** Surface des parties communes (halls, paliers… marqués « commun ») et plateaux non affectés : hors surface habitable. */
export function surfacePartiesCommunes(m: Pick<Maquette, "pieces">, niveau?: number): number {
  return m.pieces
    .filter((p) => (niveau === undefined || p.niveau === niveau) && !estExterieure(p) && estPartieCommune(p))
    .reduce((s, p) => s + p.surface_m2, 0);
}

/**
 * Usage déduit des fonctions et noms des pièces (la maquette n'a pas de champ « usage ») — VISITE-RESTES-1, 11/12/2026.
 * Logement dès qu'une pièce de vie est reconnue (chambre, séjour, salon…), même avec un « bureau » (maison avec bureau) ;
 * tertiaire si des locaux de bureaux / commerce sont reconnus sans aucune pièce de vie. Pièces sans nom reconnu :
 * logement (cas de la visite immobilière, comportement d'avant).
 */
export function usageMaquette(m: Pick<Maquette, "pieces">): "logement" | "tertiaire" {
  const textes = m.pieces.map((p) => `${p.fonction} ${p.titre}`);
  const vie = /chambre|s[ée]jour|salon|living|salle (à|a) manger|pi[èe]ce (principale|de vie)|suite parentale|dressing/i;
  const tertiaire = /bureau|open.?space|plateau|r[ée]union|accueil|commerce|boutique|showroom|atelier|entrep[ôo]t|stockage|archives|salle de pause/i;
  if (textes.some((t) => vie.test(t))) return "logement";
  return textes.some((t) => tertiaire.test(t)) ? "tertiaire" : "logement";
}

/** Libellé du total des surfaces : « habitables » pour du logement seulement, « de surface utile » sinon (bureaux…). */
export function libelleSurfaceTotale(m: Pick<Maquette, "pieces">): string {
  return usageMaquette(m) === "logement" ? "habitables" : "de surface utile";
}

export function formatSurface(v: number): string {
  return `${v.toFixed(1).replace(".", ",")} m²`;
}
