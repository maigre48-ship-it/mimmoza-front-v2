// COPIE (tests seulement) de mimmozia-studio/tests/importPlans/aidePlanArchicad.ts — plans SYNTHÉTIQUES, aucun contenu de tiers.
// Ne pas modifier ici : modifier le Studio puis recopier (voir docs/mon-petit-promoteur/CALCULS-NAVIGATEUR-1-journal.md).
/* eslint-disable */
// deno-lint-ignore-file
/**
 * LOT LECTURE-PLANS-2 — PLANS SYNTHÉTIQUES « type export Archicad → PDF ». AUCUN contenu d'un tiers : tout est généré
 * ici, par programme, à partir de paramètres. Le générateur REPRODUIT les CARACTÉRISTIQUES observées sur de vrais
 * exports (rapport de test du 01/12/2026, mesures seulement) :
 *   · calques PDF (Optional Content) nommés « 210 - Murs structure », « 220 - Cloisons », « 500 - Murs rideaux »,
 *     « 900 - Zones », « 020 - Cotes », « 700 - Mobilier », « 060 - Hachures »… ;
 *   · murs et cloisons en POLYGONES REMPLIS dont les bords sont DÉCOUPÉS en traits de 4 à 16 cm (≈ 10 cm) ;
 *   · ZONES colorées (une par local) peintes sous le dessin ;
 *   · MURS-RIDEAUX à montants (un montant tous les 1,35 m, vitrage entre les montants) ;
 *   · étiquettes de local sur plusieurs lignes (code, nom sur une ou deux lignes, « 20,24 m » + EXPOSANT « 2 » séparé) ;
 *   · textes RECOUVERTS par un remplissage opaque peint après eux (« S: … m », « Surface programme … ») ;
 *   · CHAÎNES DE COTES contiguës, sans tirets (lignes d'attache seulement) ; mention d'échelle « 1/200 » ;
 *   · plus de 40 000 traits avec `ailes: 4` ; une PERSPECTIVE en image lourde dans la planche ;
 *   · plan de masse (1:500) : limite de site, cadastre, dalles des bâtiments, voirie, arbres.
 * Le PDF est écrit à la main (PDF 1.5, sans compression) et relu par pdf.js comme un vrai fichier.
 */

export interface P { x: number; y: number }
type Rgb = readonly [number, number, number];
export type Primitive =
  | { k: 'trait'; calque: string | null; pts: P[]; ferme?: boolean; lw: number; tirets?: boolean }
  | { k: 'remplir'; calque: string | null; anneaux: P[][]; trace?: boolean; couleur: Rgb; lw?: number }
  | { k: 'arc'; calque: string | null; c: P; r: number; a0: number; a1: number; lw: number }
  | { k: 'texte'; calque: string | null; p: P; taille: number; s: string }
  | { k: 'image'; p: P; w: number; h: number; px: number; py: number }
  /** LECTURE-PLANS-3 : contenu placé dans un FORMULAIRE PDF (XObject Form) de matrice « translation (dx, dy) » (mm) ; les
   *  primitives sont données en coordonnées de la FEUILLE (le formulaire les écrit décalées de −dx, −dy). */
  | { k: 'forme'; dx: number; dy: number; prims: Primitive[] };

export interface PieceVraie { readonly code: string; readonly nom: string; readonly surface: number; readonly anneauM: readonly P[] }
export interface VeritePlan {
  readonly denominateur: number;
  readonly pieces: readonly PieceVraie[];
  readonly portes: number;
  readonly fenetres: number;
  readonly mursRideaux: number;
  /** Passages sans porte (LECTURE-PLANS-3). */
  readonly baies?: number;
  readonly ouvertures: number;
  readonly titre: string;
}
export interface VeriteMasse { readonly denominateur: number; readonly limiteM2: number; readonly emprisesM2: readonly number[]; readonly parcelles: number }
export interface PlanSynthetique { readonly prims: Primitive[]; readonly largeur: number; readonly hauteur: number }

export const CALQUES = {
  cadre: '010 - Cadre', cotes: '020 - Cotes', textes: '040 - Textes', hachures: '060 - Hachures', dalles: '100 - Dalles',
  murs: '210 - Murs structure', cloisons: '220 - Cloisons', portes: '230 - Portes', fenetres: '250 - Fenetres',
  poteaux: '310 - Poteaux', rideaux: '500 - Murs rideaux', escaliers: '600 - Escaliers', mobilier: '700 - Mobilier',
  zones: '900 - Zones', limite: '950 - Limite site', cadastre: '960 - Cadastre', voirie: '970 - Voirie', arbres: '980 - Arbres',
} as const;

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function alea(graine: number): () => number {
  let a = graine >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Largeur d'une chaîne en Helvetica (unités de 1/1000 du corps), table réduite. */
const LARG: Record<string, number> = { ' ': 278, ',': 278, '.': 278, ':': 278, m: 833, '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, S: 667, B: 667 };
export const largeurTexte = (s: string, taille: number): number => [...s].reduce((w, c) => w + (LARG[c] ?? 556), 0) * taille / 1000;
const f2 = (v: number): string => v.toFixed(2).replace('.', ',');

/** Découpe un anneau en bords de 4 à 16 cm (réels) : polygone « Archicad » aux bords fragmentés. */
function fragmenter(r: readonly P[], pasMin: number, pasMax: number, rnd: () => number): P[] {
  const out: P[] = [];
  for (let i = 0; i < r.length; i += 1) {
    const a = r[i]!, b = r[(i + 1) % r.length]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    let s = 0;
    out.push(a);
    for (;;) { s += pasMin + (pasMax - pasMin) * rnd(); if (s >= L - pasMin / 2) break; out.push({ x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L }); }
  }
  return out;
}

const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

export interface OptionsPlanNiveau {
  /** Nombre d'ailes (≈ 22 locaux et 9 000 traits chacune). */
  readonly ailes?: number;
  /** Longueur d'une aile (m). */
  readonly longueur?: number;
  readonly denominateur?: number;
  /** Perspective en image (octets du flux image) ; 0 = aucune. */
  readonly octetsImage?: number;
  readonly graine?: number;
  /** Bords des murs découpés (défaut oui). */
  readonly fragmente?: boolean;
  /**
   * LECTURE-PLANS-3 : DIFFICULTÉS mesurées sur un vrai plan (chiffres seulement) — poteaux pochés aux angles et dans
   * les façades (murs arrêtés à leurs faces), porte contre un pignon (bout de mur libre), porte double à deux arcs,
   * arc décalé par le dormant, dressing ouvert par un passage sans porte (compté dans la surface de la chambre),
   * mur-rideau inséré dans une façade maçonnée. Défaut : non (planche de LECTURE-PLANS-2 inchangée).
   */
  readonly difficultes?: boolean;
  /** LECTURE-PLANS-3 : origine du dessin sur la feuille (mm), titre de la vue, façade dessinée sous le plan (défaut oui). */
  readonly origine?: P;
  readonly titre?: string;
  readonly facade?: boolean;
}

/** Plan de niveau R+2 de bureaux et d'enseignement, au 1/200 par défaut. */
export function planNiveauArchicad(o: OptionsPlanNiveau = {}): PlanSynthetique & { verite: VeritePlan } {
  const den = o.denominateur ?? 200, W = o.longueur ?? 60, nA = o.ailes ?? 1;
  const rnd = alea(o.graine ?? 7);
  const D = 19.3, ECART = 13; // profondeur d'une aile, cour entre deux ailes (m)
  const largeur = 1189, hauteur = 841; // A0 paysage (mm)
  const OX = o.origine?.x ?? 120, OY = o.origine?.y ?? 160; // origine du dessin sur la feuille (mm)
  const TITRE = o.titre ?? 'Plan du R+2';
  const k = 1000 / den;
  const M = (x: number, y: number): P => ({ x: OX + x * k, y: OY + y * k });
  const MR = (r: readonly P[]): P[] => r.map((p) => M(p.x, p.y));
  const frag = (r: P[]): P[] => (o.fragmente === false ? r : fragmenter(r, 0.04, 0.16, rnd));
  const zones: Primitive[] = [], murs: Primitive[] = [], menus: Primitive[] = [], mob: Primitive[] = [], cotes: Primitive[] = [], caches: Primitive[] = [], textes: Primitive[] = [], divers: Primitive[] = [];
  const pieces: PieceVraie[] = [];
  let portes = 0, fenetres = 0, rideaux = 0, nCode = 0, baies = 0;
  const DIF = o.difficultes === true;
  const poteau = (r: P[]): void => { murs.push({ k: 'remplir', calque: CALQUES.poteaux, anneaux: [MR(frag(r))], trace: true, couleur: [0.15, 0.15, 0.15], lw: 0.13 }); };
  const NOMS: readonly string[][] = [['Bureau'], ['Salle de réunion', '10 places'], ['Salle de cours'], ['Réserve RDC'], ['Salle informatique', '24 postes'], ['Sanitaires'], ['Palier d\'étage'], ['Bureau direction'], ['Local ménage'], ['Salle polyvalente']];
  const mur = (r: P[], calque: string): void => { murs.push({ k: 'remplir', calque, anneaux: [MR(frag(r))], trace: true, couleur: calque === CALQUES.murs ? [0.25, 0.25, 0.25] : [0.6, 0.6, 0.6], lw: 0.13 }); };
  const etiquette = (code: string, nom: string[], surf: number, cx: number, cy: number): void => {
    const T = 2.5; // corps (mm papier)
    const lignes = [code, ...nom];
    const pas = 1.45 * T;
    const y0 = M(cx, cy).y + (pas * lignes.length) / 2;
    // Textes MASQUÉS (peints, puis recouverts par un remplissage opaque peint après eux).
    const cachesTx = [`S: ${f2(surf)} m`, `Surface programme ${Math.round(surf)} m²`];
    let yy = M(cx, cy).y + 0.8;
    let lmax = 0;
    for (const s of cachesTx) { const w = largeurTexte(s, T * 0.8); lmax = Math.max(lmax, w); caches.push({ k: 'texte', calque: CALQUES.zones, p: { x: M(cx, cy).x - w / 2, y: yy }, taille: T * 0.8, s }); yy -= 1.3 * T; }
    const mx = M(cx, cy).x;
    caches.push({ k: 'remplir', calque: CALQUES.zones, anneaux: [rect(mx - lmax / 2 - 1, yy - 0.2, mx + lmax / 2 + 1, M(cx, cy).y + 0.8 + T)], couleur: [1, 1, 1] });
    lignes.forEach((s, i) => { const t = i === 0 ? T * 1.1 : T; const w = largeurTexte(s, t); textes.push({ k: 'texte', calque: CALQUES.zones, p: { x: mx - w / 2, y: y0 - pas * (i + 1) }, taille: t, s }); });
    const s = `${f2(surf)} m`;
    const w = largeurTexte(s, T);
    const ys = y0 - pas * (lignes.length + 1);
    textes.push({ k: 'texte', calque: CALQUES.zones, p: { x: mx - w / 2, y: ys }, taille: T, s });
    textes.push({ k: 'texte', calque: CALQUES.zones, p: { x: mx - w / 2 + w + 0.1, y: ys + 0.45 * T }, taille: T * 0.6, s: '2' });
  };
  const local = (x0: number, y0: number, x1: number, y1: number, nom: string[], couleur: Rgb): void => {
    const surf = Math.round((x1 - x0) * (y1 - y0) * 100) / 100;
    nCode += 1;
    const code = `B2.${String(nCode).padStart(2, '0')}`;
    zones.push({ k: 'remplir', calque: CALQUES.zones, anneaux: [MR(rect(x0, y0, x1, y1))], couleur });
    pieces.push({ code, nom: nom.join(' '), surface: surf, anneauM: rect(x0, y0, x1, y1).map((p) => ({ x: (OX + p.x * k) * (den / 1000), y: (OY + p.y * k) * (den / 1000) })) });
    // Mobilier : tables 1,60 × 0,80 et chaises 0,45 × 0,45 (paires de traits parallèles à 45 cm : de faux « murs »).
    const n = Math.floor(((x1 - x0) * (y1 - y0)) / 14);
    for (let i = 0; i < n; i += 1) {
      const tx = x0 + 0.9 + ((i * 2.3) % Math.max(0.5, x1 - x0 - 2.6)), ty = y0 + 1.2 + Math.floor((i * 2.3) / Math.max(0.5, x1 - x0 - 2.6)) * 2.2;
      if (ty + 1.5 > y1 || tx + 1.7 > x1) continue;
      mob.push({ k: 'trait', calque: CALQUES.mobilier, pts: MR(rect(tx, ty, tx + 1.6, ty + 0.8)), ferme: true, lw: 0.1 });
      for (const [cx, cy] of [[tx + 0.2, ty - 0.55], [tx + 0.95, ty - 0.55], [tx + 0.2, ty + 0.9], [tx + 0.95, ty + 0.9]] as const) mob.push({ k: 'trait', calque: CALQUES.mobilier, pts: MR(rect(cx, cy, cx + 0.45, cy + 0.45)), ferme: true, lw: 0.1 });
    }
    etiquette(code, nom, surf, (x0 + x1) / 2, (y0 + y1) / 2);
  };
  const porte = (xh: number, yFace: number, sens: 1 | -1, double: boolean, genre: 'simple' | 'double2' | 'dormant' = 'simple'): void => {
    if (genre === 'double2') {
      // Porte DOUBLE de 1,60 : deux vantaux de 0,80, un arc par tableau (LECTURE-PLANS-3).
      const [a0, a1] = sens < 0 ? [-Math.PI / 2, 0] : [0, Math.PI / 2];
      const [b0, b1] = sens < 0 ? [Math.PI, (3 * Math.PI) / 2] : [Math.PI / 2, Math.PI];
      menus.push({ k: 'arc', calque: CALQUES.portes, c: M(xh, yFace), r: 0.8 * k, a0, a1, lw: 0.1 });
      menus.push({ k: 'arc', calque: CALQUES.portes, c: M(xh + 1.6, yFace), r: 0.8 * k, a0: b0, a1: b1, lw: 0.1 });
      menus.push({ k: 'trait', calque: CALQUES.portes, pts: [M(xh, yFace), M(xh, yFace + sens * 0.8)], lw: 0.13 });
      menus.push({ k: 'trait', calque: CALQUES.portes, pts: [M(xh + 1.6, yFace), M(xh + 1.6, yFace + sens * 0.8)], lw: 0.13 });
      portes += 1;
      return;
    }
    // Dormant (LECTURE-PLANS-3) : l'arc est centré 6 cm DANS la baie et son rayon est la largeur moins les dormants.
    const dx = genre === 'dormant' ? 0.06 : 0, rr = genre === 'dormant' ? 0.78 : 0.9;
    // Arc de battement (quart de cercle, rayon 0,90) centré sur le tableau, côté local ; vantail ouvert.
    const c = M(xh + dx, yFace), r = rr * k;
    const [a0, a1] = sens < 0 ? [-Math.PI / 2, 0] : [0, Math.PI / 2];
    menus.push({ k: 'arc', calque: CALQUES.portes, c, r, a0, a1, lw: 0.1 });
    if (double) menus.push({ k: 'arc', calque: CALQUES.portes, c, r, a0, a1, lw: 0.1 });
    menus.push({ k: 'trait', calque: CALQUES.portes, pts: [c, M(xh + dx, yFace + sens * rr)], lw: 0.13 });
    portes += 1;
  };
  const COUL: Rgb[] = [[0.98, 0.85, 0.6], [0.7, 0.85, 0.95], [0.8, 0.95, 0.75], [0.95, 0.75, 0.8], [0.85, 0.8, 0.95]];
  for (let a = 0; a < nA; a += 1) {
    const oy = a * (D + ECART);
    const Y = (y: number): number => oy + y;
    // Murs de structure (0,30) : pignons, façade sud (percée de fenêtres).
    if (DIF) {
      // Poteaux d'angle 0,50 × 0,50 (trop épais pour un mur) : le pignon et la façade s'arrêtent à leurs faces.
      poteau(rect(0, Y(0), 0.5, Y(0.5))); poteau(rect(W - 0.5, Y(0), W, Y(0.5)));
      mur(rect(0, Y(0.5), 0.3, Y(D)), CALQUES.murs);
      mur(rect(W - 0.3, Y(0.5), W, Y(D)), CALQUES.murs);
    } else {
      mur(rect(0, Y(0), 0.3, Y(D)), CALQUES.murs);
      mur(rect(W - 0.3, Y(0), W, Y(D)), CALQUES.murs);
    }
    // Locaux sud et nord : axes des cloisons.
    const axes = (cycle: number[]): number[] => { const xs = [0.3]; let x = 0.3; let i = a; while (x + cycle[i % cycle.length]! < W - 0.3 - 2.5) { x += cycle[i % cycle.length]!; xs.push(x); i += 1; } xs.push(W - 0.3); return xs; };
    const sud = axes([3.6, 4.2, 5.4, 3.0, 7.2, 4.8, 3.6, 6.0]), nord = axes([4.8, 3.6, 6.6, 3.0, 4.2, 5.4, 7.8]);
    // Façade sud : fenêtres 1,80 (ou 1,20) au milieu de chaque local.
    let xg = DIF ? 0.5 : 0.3;
    // Segment de façade maçonnée ; avec les difficultés, un poteau de 0,60 au milieu des trumeaux de plus de 1,8 m.
    const trumeau = (x0: number, x1: number): void => {
      if (DIF && x1 - x0 > 1.8) { const xm2 = (x0 + x1) / 2; mur(rect(x0, Y(0), xm2 - 0.3, Y(0.3)), CALQUES.murs); poteau(rect(xm2 - 0.3, Y(0), xm2 + 0.3, Y(0.3))); mur(rect(xm2 + 0.3, Y(0), x1, Y(0.3)), CALQUES.murs); }
      else mur(rect(x0, Y(0), x1, Y(0.3)), CALQUES.murs);
    };
    for (let i = 0; i + 1 < sud.length; i += 1) {
      const xa = sud[i]!, xb = sud[i + 1]!, lf = xb - xa >= 3.3 ? 1.8 : 1.2, xm = (xa + xb) / 2;
      if (DIF && xb - xa >= 6.9) {
        // Mur-rideau de 4,05 m inséré dans la façade maçonnée (montants tous les 1,35 m).
        const r0 = xm - 2.025, r1 = xm + 2.025;
        trumeau(xg, r0);
        for (let xq = r0; xq < r1 - 0.01; xq += 1.35) {
          menus.push({ k: 'remplir', calque: CALQUES.rideaux, anneaux: [MR(rect(xq, Y(0.1), xq + 0.06, Y(0.2)))], trace: true, couleur: [0.2, 0.2, 0.2], lw: 0.1 });
          menus.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(xq + 0.06, Y(0.135)), M(Math.min(xq + 1.35, r1), Y(0.135))], lw: 0.08 });
          menus.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(xq + 0.06, Y(0.165)), M(Math.min(xq + 1.35, r1), Y(0.165))], lw: 0.08 });
        }
        menus.push({ k: 'remplir', calque: CALQUES.rideaux, anneaux: [MR(rect(r1 - 0.06, Y(0.1), r1, Y(0.2)))], trace: true, couleur: [0.2, 0.2, 0.2], lw: 0.1 });
        rideaux += 1;
        xg = r1;
        continue;
      }
      trumeau(xg, xm - lf / 2);
      menus.push({ k: 'trait', calque: CALQUES.fenetres, pts: [M(xm - lf / 2, Y(0.12)), M(xm + lf / 2, Y(0.12))], lw: 0.1 });
      menus.push({ k: 'trait', calque: CALQUES.fenetres, pts: [M(xm - lf / 2, Y(0.18)), M(xm + lf / 2, Y(0.18))], lw: 0.1 });
      fenetres += 1;
      xg = xm + lf / 2;
    }
    trumeau(xg, DIF ? W - 0.5 : W - 0.3);
    // Cloisons des locaux sud (de la façade au couloir) et nord (du couloir au mur-rideau).
    for (let i = 1; i + 1 < sud.length; i += 1) mur(rect(sud[i]! - 0.05, Y(0.3), sud[i]! + 0.05, Y(8.0)), CALQUES.cloisons);
    for (let i = 1; i + 1 < nord.length; i += 1) mur(rect(nord[i]! - 0.05, Y(10.2), nord[i]! + 0.05, Y(D - 0.1)), CALQUES.cloisons);
    // Cloisons du couloir, percées d'une porte de 0,90 par local.
    const couloir = (yb: number, yh: number, xs: number[], sens: 1 | -1): void => {
      let x = 0.3;
      for (let i = 0; i + 1 < xs.length; i += 1) {
        const dernier = i + 2 === xs.length;
        // Difficultés : la porte du dernier local est CONTRE le pignon (le mur du couloir s'arrête à son tableau).
        if (DIF && dernier && sens < 0) { const xp2 = W - 0.3 - 0.9; mur(rect(x, Y(yb), xp2, Y(yh)), CALQUES.cloisons); porte(xp2, Y(yb), sens, false); x = W - 0.3; continue; }
        const genre = DIF && i === 1 ? 'double2' : DIF && i === 2 ? 'dormant' : 'simple';
        const xp = xs[i]! + (i === 0 ? 0.45 : 0.5);
        mur(rect(x, Y(yb), xp, Y(yh)), CALQUES.cloisons);
        porte(xp, sens < 0 ? Y(yb) : Y(yh), sens, !DIF && i % 3 === 0, genre);
        x = xp + (genre === 'double2' ? 1.6 : 0.9);
      }
      if (x < W - 0.3 - 1e-9) mur(rect(x, Y(yb), W - 0.3, Y(yh)), CALQUES.cloisons);
    };
    couloir(8.0, 8.1, sud, -1);
    if (DIF) {
      // Dressing au fond du 4e local sud : cloison de 7 cm sur la largeur du local, à 1,40 m du couloir, ouverte par un
      // PASSAGE de 0,90 sans porte (tableaux dessinés) ; la zone du local (sa surface écrite) comprend le dressing.
      const xa = sud[3]! + 0.05, xb = sud[4]! - 0.05, yd = 8.0 - 1.4;
      const xp = xa + 0.6;
      mur(rect(xa, Y(yd - 0.07), xp, Y(yd)), CALQUES.cloisons);
      mur(rect(xp + 0.9, Y(yd - 0.07), xb, Y(yd)), CALQUES.cloisons);
      baies += 1;
    }
    couloir(10.1, 10.2, nord, 1);
    // Mur-rideau nord : montants 0,06 × 0,10 tous les 1,35 m, deux vitrages entre les montants.
    const yr0 = Y(D - 0.1), yr1 = Y(D);
    let xm = 0.3;
    while (xm < W - 0.3 - 0.01) {
      const xe = Math.min(xm + 0.06, W - 0.3);
      menus.push({ k: 'remplir', calque: CALQUES.rideaux, anneaux: [MR(rect(xm, yr0, xe, yr1))], trace: true, couleur: [0.2, 0.2, 0.2], lw: 0.1 });
      const xs = Math.min(xm + 1.35, W - 0.3);
      if (xs - xe > 0.05) {
        menus.push({ k: 'remplir', calque: CALQUES.rideaux, anneaux: [MR(rect(xe, yr0 + 0.035, xs, yr0 + 0.065))], couleur: [0.75, 0.88, 0.97] });
        menus.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(xe, yr0 + 0.035), M(xs, yr0 + 0.035)], lw: 0.08 });
        menus.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(xe, yr0 + 0.065), M(xs, yr0 + 0.065)], lw: 0.08 });
      }
      xm = xs;
    }
    rideaux += 1;
    // Locaux.
    for (let i = 0; i + 1 < sud.length; i += 1) local(sud[i]! + (i === 0 ? 0 : 0.05), Y(0.3), sud[i + 1]! - (i + 2 === sud.length ? 0 : 0.05), Y(8.0), NOMS[(i + a) % NOMS.length]!, COUL[i % COUL.length]!);
    for (let i = 0; i + 1 < nord.length; i += 1) local(nord[i]! + (i === 0 ? 0 : 0.05), Y(10.2), nord[i + 1]! - (i + 2 === nord.length ? 0 : 0.05), Y(D - 0.1), NOMS[(i + a + 3) % NOMS.length]!, COUL[(i + 2) % COUL.length]!);
    local(0.3, Y(8.1), W - 0.3, Y(10.1), ['Circulation'], [0.92, 0.92, 0.92]);
    // Hachures décoratives d'une terrasse à l'est (traits obliques courts).
    for (let hx = 0; hx < 6; hx += 0.3) for (let hy = 0; hy < 8; hy += 0.6) divers.push({ k: 'trait', calque: CALQUES.hachures, pts: [M(W + 2 + hx, Y(2 + hy)), M(W + 2.4 + hx, Y(2.4 + hy))], lw: 0.05 });
    // Chaîne de cotes contiguë sous l'aile (axes des cloisons sud), lignes d'attache seulement, sans tirets.
    if (a === 0) {
      const yc = -3;
      const pts = [0, ...sud.slice(1, -1), W];
      for (const x of pts) cotes.push({ k: 'trait', calque: CALQUES.cotes, pts: [M(x, yc - 0.25), M(x, -0.6)], lw: 0.08 });
      for (let i = 0; i + 1 < pts.length; i += 1) {
        cotes.push({ k: 'trait', calque: CALQUES.cotes, pts: [M(pts[i]!, yc), M(pts[i + 1]!, yc)], lw: 0.08 });
        const s = f2(pts[i + 1]! - pts[i]!), t = 2.5, w = largeurTexte(s, t);
        cotes.push({ k: 'texte', calque: CALQUES.cotes, p: { x: M((pts[i]! + pts[i + 1]!) / 2, 0).x - w / 2, y: M(0, yc).y + 0.6 }, taille: t, s });
      }
    }
  }
  // Titre de la vue, mention d'échelle, façade (sans calque) sous le plan.
  textes.push({ k: 'texte', calque: CALQUES.textes, p: M(0, -7.5), taille: 6, s: TITRE });
  textes.push({ k: 'texte', calque: CALQUES.textes, p: M(14, -7.5), taille: 4, s: `1/${den}` });
  // FAÇADE en élévation sous le plan, PLUS LARGE que lui (comme sur une planche réelle) : contour et baies SANS calque,
  // mur-rideau dessiné sur le calque des murs-rideaux (montants doubles verticaux, traverses à chaque niveau),
  // niveaux nommés « RDC », « R+1 »… avec leurs cotes de niveau (ce ne sont pas des titres de vue).
  const yf = -30, WF = W * 1.5, HN = 4.4;
  if (o.facade !== false) {
  divers.push({ k: 'trait', calque: null, pts: MR(rect(0, yf, WF, yf + 3 * HN)), ferme: true, lw: 0.2 });
  for (let x = 1.5; x + 1.8 < WF / 2; x += 4.5) for (let z = 0; z < 3; z += 1) divers.push({ k: 'trait', calque: null, pts: MR(rect(x, yf + z * HN + 1, x + 1.8, yf + z * HN + 2.6)), ferme: true, lw: 0.1 });
  for (let x = WF / 2; x <= WF + 1e-9; x += 1.35) for (const dx of [0, 0.06]) divers.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(x + dx, yf), M(x + dx, yf + 3 * HN)], lw: 0.08 });
  for (let z = 0; z <= 3; z += 1) for (const dz of [0, 0.08]) divers.push({ k: 'trait', calque: CALQUES.rideaux, pts: [M(WF / 2, yf + z * HN + dz), M(WF, yf + z * HN + dz)], lw: 0.08 });
  ['RDC', 'R+1', 'R+2', 'R+3'].forEach((s, z) => {
    divers.push({ k: 'trait', calque: CALQUES.cotes, pts: [M(WF + 1, yf + z * HN), M(WF + 6, yf + z * HN)], lw: 0.08, tirets: true });
    textes.push({ k: 'texte', calque: CALQUES.textes, p: M(WF + 2, yf + z * HN + 0.4), taille: 2.5, s });
    textes.push({ k: 'texte', calque: CALQUES.cotes, p: M(WF + 4, yf + z * HN + 0.4), taille: 2.5, s: z === 0 ? '±0,00' : `+${f2(z * HN)}` });
  });
  textes.push({ k: 'texte', calque: CALQUES.textes, p: M(0, yf - 4), taille: 5, s: 'Façade sud' });
  }
  if (o.octetsImage) { const px = 1000, py = Math.max(1, Math.round(o.octetsImage / px)); divers.push({ k: 'image', p: { x: 700, y: 520 }, w: 420, h: 260, px, py }); }
  const prims = [...zones, ...murs, ...menus, ...mob, ...divers, ...cotes, ...caches, ...textes];
  return { prims, largeur, hauteur, verite: { denominateur: den, pieces, portes, fenetres, mursRideaux: rideaux, baies, ouvertures: portes + fenetres + rideaux + baies, titre: TITRE } };
}

/**
 * LECTURE-PLANS-3 (D14, D15) — PLANCHE À TROIS CADRES : « Plan du R+2 » au 1/200 (aile de 40 m), sa FAÇADE (niveaux
 * « RDC… R+3 » et leurs altitudes ±0,00 / +4,40 / +8,80 / +13,20, « HSP 2,70 ») et « Plan du R+1 » au 1/100 (aile de
 * 30 m) ; chaque vue dans son cadre tracé ; un cartouche hors cadre.
 */
export function plancheTroisVues(): PlanSynthetique & { verite: { r2: VeritePlan; r1: VeritePlan; altitudes: Record<number, number>; hsp: number } } {
  const a = planNiveauArchicad({ ailes: 1, longueur: 40, origine: { x: 120, y: 200 }, titre: 'Plan du R+2' });
  const b = planNiveauArchicad({ ailes: 1, longueur: 30, denominateur: 100, origine: { x: 520, y: 260 }, titre: 'Plan du R+1', facade: false });
  const cadre = (x0: number, y0: number, x1: number, y1: number): Primitive => ({ k: 'trait', calque: CALQUES.cadre, pts: rect(x0, y0, x1, y1), ferme: true, lw: 0.5 });
  const prims: Primitive[] = [...a.prims, ...b.prims,
    cadre(100, 150, 340, 310), cadre(100, 20, 480, 140), cadre(500, 170, 840, 470),
    { k: 'texte', calque: CALQUES.textes, p: { x: 150, y: 125 }, taille: 4, s: '1/200' },
    { k: 'texte', calque: CALQUES.textes, p: { x: 200, y: 125 }, taille: 3, s: 'HSP 2,70' },
    // Cartouche hors cadre.
    { k: 'trait', calque: CALQUES.cadre, pts: [{ x: 900, y: 20 }, { x: 1150, y: 20 }], lw: 0.3 },
    { k: 'texte', calque: CALQUES.textes, p: { x: 900, y: 30 }, taille: 4, s: 'Indice B' }];
  return { prims, largeur: 1189, hauteur: 841, verite: { r2: a.verite, r1: b.verite, altitudes: { 0: 0, 1: 4.4, 2: 8.8, 3: 13.2 }, hsp: 2.7 } };
}

/** Plan de masse au 1:500 : limite de site, parcelles cadastrales, dalles de bâtiments, voirie, arbres. */
export function planMasseArchicad(): PlanSynthetique & { verite: VeriteMasse } {
  const den = 500, k = 1000 / den, OX = 80, OY = 80;
  const M = (x: number, y: number): P => ({ x: OX + x * k, y: OY + y * k });
  const prims: Primitive[] = [];
  // Parcelles cadastrales (grille 3 × 2) et limite de site (deux parcelles), tiretée.
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 2; j += 1) prims.push({ k: 'trait', calque: CALQUES.cadastre, pts: [M(i * 60, j * 50), M(i * 60 + 60, j * 50), M(i * 60 + 60, j * 50 + 50), M(i * 60, j * 50 + 50)], ferme: true, lw: 0.1 });
  const lim = [M(60, 0), M(180, 0), M(180, 50), M(60, 50)];
  for (let i = 0; i < 4; i += 1) prims.push({ k: 'trait', calque: CALQUES.limite, pts: [lim[i]!, lim[(i + 1) % 4]!], lw: 0.35, tirets: true });
  // Bâtiments (dalles) : 40 × 18 et 25 × 30 (L), et un RDC dessiné dedans avec des étiquettes.
  const b1 = [M(70, 10), M(110, 10), M(110, 28), M(70, 28)];
  const b2 = [M(120, 8), M(170, 8), M(170, 20), M(145, 20), M(145, 40), M(120, 40)];
  prims.push({ k: 'remplir', calque: CALQUES.dalles, anneaux: [b1], trace: true, couleur: [0.85, 0.85, 0.85], lw: 0.2 });
  prims.push({ k: 'remplir', calque: CALQUES.dalles, anneaux: [b2], trace: true, couleur: [0.85, 0.85, 0.85], lw: 0.2 });
  // Voirie et stationnements, arbres.
  prims.push({ k: 'trait', calque: CALQUES.voirie, pts: [M(0, -8), M(180, -8)], lw: 0.2 });
  prims.push({ k: 'trait', calque: CALQUES.voirie, pts: [M(0, -2), M(180, -2)], lw: 0.2 });
  for (let x = 62; x < 178; x += 2.5) prims.push({ k: 'trait', calque: CALQUES.voirie, pts: [M(x, 43), M(x, 48)], lw: 0.1 });
  for (let x = 65; x < 178; x += 9) prims.push({ k: 'arc', calque: CALQUES.arbres, c: M(x, 3), r: 2 * k, a0: 0, a1: 2 * Math.PI, lw: 0.1 });
  // Étiquettes du RDC dessiné dans les bâtiments : des noms qui contiennent « RDC » ou « étage » (pas des titres).
  for (const [s, x, y] of [['Hall RDC', 80, 18], ['Palier d\'étage', 95, 18], ['Local vélos RDC', 130, 14]] as const) prims.push({ k: 'texte', calque: CALQUES.zones, p: M(x, y), taille: 2, s });
  prims.push({ k: 'texte', calque: CALQUES.textes, p: M(60, -20), taille: 6, s: 'Plan de masse' });
  prims.push({ k: 'texte', calque: CALQUES.textes, p: M(110, -20), taille: 4, s: '1:500' });
  return { prims, largeur: 594, hauteur: 841, verite: { denominateur: den, limiteM2: 120 * 50, emprisesM2: [40 * 18, 50 * 12 + 25 * 20], parcelles: 6 } };
}

/* ------------------------------------------------------------------ */
/* Écriture PDF (1.5, flux non compressés, calques OCG, Helvetica)     */
/* ------------------------------------------------------------------ */

const PT = 72 / 25.4;
const n3 = (v: number): string => (Math.round(v * PT * 1000) / 1000).toString();
const echapper = (s: string): string => s.replace(/[\\()]/g, (c) => `\\${c}`);

/** Écrit la planche en PDF ; chaque calque est un groupe de contenu optionnel (OCG) nommé. */
export function ecrirePdf(plan: PlanSynthetique): Uint8Array {
  const aplatir = (ps: readonly Primitive[]): Primitive[] => ps.flatMap((p) => (p.k === 'forme' ? aplatir(p.prims) : [p]));
  const calques = [...new Set(aplatir(plan.prims).map((p) => ('calque' in p ? p.calque : null)).filter((c): c is string => !!c))];
  const idOc = new Map(calques.map((c, i) => [c, `OC${i + 1}`] as const));
  let c: string[] = [];
  let courant: string | null = null;
  const formes: { contenu: string; dx: number; dy: number }[] = [];
  const decaler = (p: Primitive, dx: number, dy: number): Primitive => {
    const d = (q: P): P => ({ x: q.x - dx, y: q.y - dy });
    if (p.k === 'trait') return { ...p, pts: p.pts.map(d) };
    if (p.k === 'remplir') return { ...p, anneaux: p.anneaux.map((r) => r.map(d)) };
    if (p.k === 'arc') return { ...p, c: d(p.c) };
    if (p.k === 'texte' || p.k === 'image') return { ...p, p: d(p.p) };
    return { ...p, prims: p.prims.map((x) => decaler(x, dx, dy)) };
  };
  const ouvrir = (cal: string | null): void => {
    if (cal === courant) return;
    if (courant) c.push('EMC');
    if (cal) c.push(`/OC /${idOc.get(cal)} BDC`);
    courant = cal;
  };
  let image: { px: number; py: number } | null = null;
  const emettre = (prims: readonly Primitive[]): void => { for (const p of prims) {
    if (p.k === 'forme') {
      ouvrir(null);
      const sauve = c;
      c = [];
      emettre(p.prims.map((x) => decaler(x, p.dx, p.dy)));
      ouvrir(null);
      formes.push({ contenu: c.join('\n'), dx: p.dx, dy: p.dy });
      c = sauve;
      c.push(`/Fm${formes.length} Do`);
      continue;
    }
    if (p.k === 'image') { ouvrir(null); c.push(`q ${n3(p.w)} 0 0 ${n3(p.h)} ${n3(p.p.x)} ${n3(p.p.y)} cm /Im1 Do Q`); image = { px: p.px, py: p.py }; continue; }
    ouvrir(p.calque);
    if (p.k === 'trait') {
      c.push(`${n3(p.lw)} w ${p.tirets ? '[3 2] 0 d' : '[] 0 d'} 0 0 0 RG`);
      c.push(`${p.pts.map((q, i) => `${n3(q.x)} ${n3(q.y)} ${i ? 'l' : 'm'}`).join(' ')}${p.ferme ? ' h' : ''} S`);
    } else if (p.k === 'remplir') {
      c.push(`${p.couleur.join(' ')} rg${p.trace ? ` ${n3(p.lw ?? 0.1)} w [] 0 d 0 0 0 RG` : ''}`);
      c.push(`${p.anneaux.map((r) => `${r.map((q, i) => `${n3(q.x)} ${n3(q.y)} ${i ? 'l' : 'm'}`).join(' ')} h`).join(' ')} ${p.trace ? 'B' : 'f'}`);
    } else if (p.k === 'arc') {
      c.push(`${n3(p.lw)} w [] 0 d 0 0 0 RG`);
      // Béziers par quarts de cercle au plus.
      const n = Math.max(1, Math.ceil((p.a1 - p.a0) / (Math.PI / 2) - 1e-9));
      const da = (p.a1 - p.a0) / n, kk = (4 / 3) * Math.tan(da / 4);
      const pt = (a: number): P => ({ x: p.c.x + p.r * Math.cos(a), y: p.c.y + p.r * Math.sin(a) });
      let s = `${n3(pt(p.a0).x)} ${n3(pt(p.a0).y)} m`;
      for (let i = 0; i < n; i += 1) {
        const a = p.a0 + i * da, b = a + da, A = pt(a), B = pt(b);
        const c1 = { x: A.x - kk * p.r * Math.sin(a), y: A.y + kk * p.r * Math.cos(a) }, c2 = { x: B.x + kk * p.r * Math.sin(b), y: B.y - kk * p.r * Math.cos(b) };
        s += ` ${n3(c1.x)} ${n3(c1.y)} ${n3(c2.x)} ${n3(c2.y)} ${n3(B.x)} ${n3(B.y)} c`;
      }
      c.push(`${s} S`);
    } else {
      c.push(`0 0 0 rg BT /F1 ${n3(p.taille)} Tf 1 0 0 1 ${n3(p.p.x)} ${n3(p.p.y)} Tm (${echapper(p.s)}) Tj ET`);
    }
  }
  };
  emettre(plan.prims);
  const imageLue = image as { px: number; py: number } | null;
  ouvrir(null);
  const contenu = latin1(c.join('\n'));
  const objets: Uint8Array[] = [];
  const nOcg = calques.length;
  // 1 catalogue, 2 pages, 3 page, 4 contenu, 5 police, 6 image, 7.. OCG
  const ocgRefs = calques.map((_, i) => `${7 + i} 0 R`).join(' ');
  objets.push(latin1(`<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [${ocgRefs}] /D << /ON [${ocgRefs}] /Order [${ocgRefs}] >> >> >>`));
  objets.push(latin1('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  const props = calques.map((cal, i) => `/${idOc.get(cal)} ${7 + i} 0 R`).join(' ');
  objets.push(latin1(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n3(plan.largeur)} ${n3(plan.hauteur)}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /Properties << ${props} >>${imageLue || formes.length ? ` /XObject << ${imageLue ? '/Im1 6 0 R ' : ''}${formes.map((_, i) => `/Fm${i + 1} ${7 + calques.length + i} 0 R`).join(' ')} >>` : ''} >> >>`));
  objets.push(concat(latin1(`<< /Length ${contenu.length} >>\nstream\n`), contenu, latin1('\nendstream')));
  objets.push(latin1('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  if (imageLue) {
    const n = imageLue.px * imageLue.py, data = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) data[i] = (i * 31 + ((i / imageLue.px) | 0) * 17) & 255;
    objets.push(concat(latin1(`<< /Type /XObject /Subtype /Image /Width ${imageLue.px} /Height ${imageLue.py} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${n} >>\nstream\n`), data, latin1('\nendstream')));
  } else objets.push(latin1('<< >>'));
  calques.forEach((cal) => objets.push(latin1(`<< /Type /OCG /Name (${echapper(cal)}) >>`)));
  for (const f of formes) {
    const ct = latin1(f.contenu);
    objets.push(concat(latin1(`<< /Type /XObject /Subtype /Form /BBox [-100000 -100000 100000 100000] /Matrix [1 0 0 1 ${n3(f.dx)} ${n3(f.dy)}] /Resources << /Font << /F1 5 0 R >> /Properties << ${props} >> >> /Length ${ct.length} >>\nstream\n`), ct, latin1('\nendstream')));
  }
  void nOcg;
  const morceaux: Uint8Array[] = [latin1('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n')];
  const offsets: number[] = [];
  let pos = morceaux[0]!.length;
  objets.forEach((o, i) => { offsets.push(pos); const t = concat(latin1(`${i + 1} 0 obj\n`), o, latin1('\nendobj\n')); morceaux.push(t); pos += t.length; });
  const xref = [`xref\n0 ${objets.length + 1}\n0000000000 65535 f \n`, ...offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`)].join('');
  morceaux.push(latin1(`${xref}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return concat(...morceaux);
}

function latin1(s: string): Uint8Array {
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    // WinAnsi : « ² » (U+00B2) et les lettres accentuées latines tiennent sur un octet ; « ’ » → apostrophe.
    o[i] = ch < 256 ? ch : ch === 0x2019 ? 0x27 : 0x3f;
  }
  return o;
}
function concat(...xs: Uint8Array[]): Uint8Array {
  const n = xs.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n);
  let p = 0;
  for (const x of xs) { o.set(x, p); p += x.length; }
  return o;
}

/* ------------------------------------------------------------------ */
/* Évaluation d'une lecture contre la vérité du plan synthétique      */
/* ------------------------------------------------------------------ */

interface PlanLuMin {
  readonly echelle: { readonly denominateur: number | null; readonly metresParUnite: { readonly valeur: number | null; readonly nature: string } };
  readonly niveaux: readonly { readonly libelle: string; readonly murs: readonly unknown[]; readonly ouvertures: readonly { readonly type: { readonly valeur: string | null } }[];
    readonly pieces: readonly { readonly nom: { readonly valeur: string | null }; readonly contour: readonly P[] | null; readonly surfaceEcrite: { readonly valeur: number | null } | null }[] }[];
}
const aireP = (r: readonly P[]): number => { let s = 0; for (let i = 0; i < r.length; i += 1) { const a = r[i]!, b = r[(i + 1) % r.length]!; s += a.x * b.y - b.x * a.y; } return Math.abs(s / 2); };
function dansP(q: P, r: readonly P[]): boolean { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i]!, b = r[j]!; if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; }

export interface MesuresLecture {
  readonly pieces: number; readonly surfacesLues: number; readonly tauxSurfaces: number; readonly airesJustes10: number; readonly tauxAires: number;
  readonly airesGeometriques10: number; readonly nomsJustes: number; readonly ouvertures: number; readonly ouverturesVraies: number; readonly ecartOuvertures: number;
  readonly denominateur: number | null; readonly murs: number; readonly piecesLues: number; readonly niveaux: number;
}
export function evaluerLecture(plan: PlanLuMin, v: VeritePlan): MesuresLecture {
  const ps = plan.niveaux.flatMap((n) => n.pieces);
  let lues = 0, justes = 0, geo = 0, noms = 0;
  for (const t of v.pieces) {
    const memes = ps.filter((p) => p.surfaceEcrite?.valeur !== null && p.surfaceEcrite !== null && Math.abs(p.surfaceEcrite.valeur! - t.surface) < 0.006);
    // Une même surface peut revenir d'une aile à l'autre : la pièce lue doit être à sa place (contour contenant le
    // centre du local), ou sans contour.
    const c0 = { x: t.anneauM.reduce((s, q) => s + q.x, 0) / t.anneauM.length, y: t.anneauM.reduce((s, q) => s + q.y, 0) / t.anneauM.length };
    const ici = memes.filter((p) => !p.contour || dansP(c0, p.contour));
    memes.length = 0; memes.push(...ici);
    if (memes.length) lues += 1;
    if (memes.some((p) => p.contour && Math.abs(aireP(p.contour) - t.surface) <= 0.1 * t.surface)) justes += 1;
    if (memes.some((p) => (p.nom.valeur ?? '').includes(t.nom))) noms += 1;
    const c = { x: t.anneauM.reduce((s, q) => s + q.x, 0) / t.anneauM.length, y: t.anneauM.reduce((s, q) => s + q.y, 0) / t.anneauM.length };
    if (ps.some((p) => p.contour && dansP(c, p.contour) && Math.abs(aireP(p.contour) - t.surface) <= 0.1 * t.surface)) geo += 1;
  }
  const nO = plan.niveaux.reduce((s, n) => s + n.ouvertures.length, 0);
  return {
    pieces: v.pieces.length, surfacesLues: lues, tauxSurfaces: lues / v.pieces.length, airesJustes10: justes, tauxAires: justes / v.pieces.length, airesGeometriques10: geo, nomsJustes: noms,
    ouvertures: nO, ouverturesVraies: v.ouvertures, ecartOuvertures: (nO - v.ouvertures) / v.ouvertures,
    denominateur: plan.echelle.denominateur, murs: plan.niveaux.reduce((s, n) => s + n.murs.length, 0), piecesLues: ps.length, niveaux: plan.niveaux.length,
  };
}

/** Même planche SANS calques (PDF « à plat », sans contenu optionnel). */
export function sansCalques<T extends PlanSynthetique>(p: T): T {
  return { ...p, prims: p.prims.map((x) => ('calque' in x ? { ...x, calque: null } : x)) as Primitive[] };
}
