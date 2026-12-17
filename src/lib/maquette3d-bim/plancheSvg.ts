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
  aire, cadre, cadreMaquette, centre, estExterieure, estPartieCommune, libelleNiveau, surfaceHabitable, surfacePartiesCommunes, troncons,
  type Maquette, type Pt, type Troncon,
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

/** Repère papier : x à droite, y vers le bas (le plan est dessiné nord en haut, y de la maquette vers le haut). */
interface Repere { readonly k: number; readonly x0: number; readonly y1: number; readonly marge: number }
const px = (r: Repere, p: Pt): [number, number] => [r.marge + (p[0] - r.x0) * r.k, r.marge + (r.y1 - p[1]) * r.k];
const pts = (r: Repere, poly: readonly Pt[]): string => poly.map((p) => px(r, p).map(n2).join(",")).join(" ");

function texte(x: number, y: number, t: string, o: { taille?: number; ancre?: "start" | "middle" | "end"; gras?: boolean; rotation?: number } = {}): string {
  const rot = o.rotation ? ` transform="rotate(${o.rotation} ${n2(x)} ${n2(y)})"` : "";
  return `<text x="${n2(x)}" y="${n2(y)}" font-size="${o.taille ?? 2.5}" text-anchor="${o.ancre ?? "middle"}"${o.gras ? ' font-weight="bold"' : ""}${rot}>${echapperXml(t)}</text>`;
}

/**
 * Cote parallèle au segment papier [a, b], décalée de `decalage` mm du côté opposé à `loin` (le centre du bâtiment) :
 * ligne, traits d'extrémité à 45°, longueur réelle écrite au milieu, dans le sens du segment.
 */
function cote(a: [number, number], b: [number, number], longueurM: number, loin: [number, number], decalage = 7): string {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  let nx = -dy / l, ny = dx / l;
  const mx0 = (a[0] + b[0]) / 2, my0 = (a[1] + b[1]) / 2;
  if ((loin[0] - mx0) * nx + (loin[1] - my0) * ny > 0) { nx = -nx; ny = -ny; }
  const A: [number, number] = [a[0] + nx * decalage, a[1] + ny * decalage], B: [number, number] = [b[0] + nx * decalage, b[1] + ny * decalage];
  const ux = dx / l, uy = dy / l, t = 1.2;
  const tick = (p: [number, number]) => `M${n2(p[0] - (ux + nx) * t)},${n2(p[1] - (uy + ny) * t)} L${n2(p[0] + (ux + nx) * t)},${n2(p[1] + (uy + ny) * t)}`;
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle <= -90) angle += 180;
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

function nord(x: number, y: number, suppose: boolean): string {
  return `<g class="nord"><path d="M${n2(x)},${n2(y - 6)} l2.5,7 l-2.5,-1.8 l-2.5,1.8 z" fill="#1d1d1d"/>${texte(x, y - 7.5, "N", { taille: 3, gras: true })}`
    + `${suppose ? texte(x, y + 4.5, "nord supposé", { taille: 1.8 }) : ""}</g>`;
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
}

/** Plan d'un niveau au 1/100. Erreur si le niveau n'a ni pièce ni dalle. */
export function plancheNiveauSvg(m: Maquette, niveau: number, o: OptionsPlanche = {}): PlancheSvg {
  const pieces = m.pieces.filter((p) => p.niveau === niveau);
  const dalles = (m.dalles ?? []).filter((d) => d.niveau === niveau && d.nature !== "balcon");
  if (!pieces.length && !dalles.length) throw new Error(`niveau ${niveau} absent de la maquette`);
  const [x0, y0, x1, y1] = cadreMaquette(m, niveau);
  const k = ECHELLE_NIVEAU_MM_PAR_M;
  const r: Repere = { k, x0, y1, marge: MARGE_MM };
  const largeur = (x1 - x0) * k + 2 * MARGE_MM;
  const hauteur = (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
  const libelle = m.niveaux.find((n) => n.niveau === niveau)?.libelle ?? libelleNiveau(niveau);
  const titre = (o.titre ?? m.titre).slice(0, 120);
  const morceaux: string[] = [];
  // Pièces : fond, nom, logement, surface.
  for (const p of pieces) {
    morceaux.push(`<polygon points="${pts(r, p.polygone_m)}" fill="${fondPiece(p)}" stroke="none"/>`);
  }
  // Escaliers : contour et ligne de foulée.
  for (const e of m.escaliers.filter((x) => x.niveau === niveau)) {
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
      morceaux.push(cote(px(r, a), px(r, b), Math.hypot(b[0] - a[0], b[1] - a[1]), c));
    }
  }
  morceaux.push(nord(largeur - 10, 14, !!m.nordSource));
  const shab = surfaceHabitable(m, niveau), communs = surfacePartiesCommunes(m, niveau);
  const logements = new Set(pieces.filter((p) => !estPartieCommune(p) && !estExterieure(p)).map((p) => nomPiece(p.titre).logement).filter((x): x is string => !!x)).size;
  morceaux.push(cartouche(MARGE_MM, hauteur - CARTOUCHE_MM, Math.max(165, largeur - 2 * MARGE_MM), [
    `${libelle} — échelle 1/100 (imprimer à 100 %, format ${formatPapier(largeur, hauteur)})${o.date ? ` — ${o.date}` : ""}`,
    `Surface habitable du niveau ${m2(shab)}${communs > 0 ? ` ; parties communes ${m2(communs)}` : ""}${logements ? ` ; ${logements} logement(s)` : ""}`,
    "Surfaces mesurées au nu intérieur des murs sur la maquette ; cotes des bâtiments au nu extérieur des façades (contour de la dalle).",
    MENTION_PLANCHE,
  ], titre));
  const fichier = `plan-${niveau === 0 ? "RDC" : niveau < 0 ? `SS${-niveau}` : `R+${niveau}`}.svg`;
  return { niveau, libelle, fichier, svg: enveloppe(largeur, hauteur, morceaux.join(""), `${titre} — ${libelle}`), largeurMm: Math.round(largeur), hauteurMm: Math.round(hauteur) };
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
  const k = ECHELLE_MASSE_MM_PAR_M;
  const r: Repere = { k, x0, y1, marge: MARGE_MM };
  const largeur = Math.max((x1 - x0) * k + 2 * MARGE_MM, 215);
  const hauteur = (y1 - y0) * k + 2 * MARGE_MM + CARTOUCHE_MM;
  const titre = (o.titre ?? m.titre).slice(0, 120);
  const emprise = dalles.reduce((s, d) => s + aire(d.polygone_m), 0), terrain = aire(parc);
  const recul = reculMinimalMesure(m);
  const niveaux = m.niveaux.filter((n) => n.niveau >= 0).length;
  const corps = [
    `<polygon points="${pts(r, parc)}" fill="#f3f7ee" stroke="#2f6b2f" stroke-width="0.4" stroke-dasharray="2 1"/>`,
    ...dalles.map((d) => `<polygon points="${pts(r, d.polygone_m)}" fill="#d9d2c3" stroke="#1d1d1d" stroke-width="0.35"/>`),
    ...dalles.map((d, i) => { const [cx, cy] = px(r, centre(d.polygone_m)); return texte(cx, cy + 0.8, `Bât. ${i + 1} — R+${Math.max(0, niveaux - 1)}`, { taille: 2.2, gras: true }); }),
    nord(largeur - 10, 14, !!m.nordSource),
    cartouche(MARGE_MM, hauteur - CARTOUCHE_MM, Math.max(165, largeur - 2 * MARGE_MM), [
      `Plan de masse — échelle 1/500 (imprimer à 100 %, format ${formatPapier(largeur, hauteur)})${o.date ? ` — ${o.date}` : ""}`,
      `Terrain ${m2(terrain)} ; emprise des bâtiments ${m2(emprise)} (${terrain > 0 ? (Math.round((emprise / terrain) * 1000) / 10).toFixed(1).replace(".", ",") : "?"} %)${recul !== null ? ` ; recul mesuré le plus court ${metres(recul)}` : ""}`,
      "Voirie, stationnement, réseaux et accès non dessinés : à étudier.",
      MENTION_PLANCHE,
    ], titre),
  ].join("");
  return { niveau: 0, libelle: "Plan de masse", fichier: "plan-de-masse.svg", svg: enveloppe(largeur, hauteur, corps, `${titre} — plan de masse`), largeurMm: Math.round(largeur), hauteurMm: Math.round(hauteur) };
}
