// src/lib/studio/film/camerasMaquette.ts
// =============================================================================
// FILM-1 (03/12/2026) — ANGLES DE CAMÉRA calculés sur la MAQUETTE (bâtiment dessiné, ModeleBatiment validé).
//
// Repère : celui du terrain du dessin, en mètres — x, y au sol (« avant » = côté rue = y min), z = altitude.
// Pour chaque plan extérieur dont le sujet est porté par la maquette (rue, façade, entrée, détail de matière, quartier,
// vue aérienne) : 5 poses (t = 0, ¼, ½, ¾, 1) position + point visé, focale, longueur du chemin et vitesse.
// Les pièces intérieures, la vue depuis la baie, le jardin, la terrasse et le balcon ne sont PAS décrits par la
// maquette du site (pas de pièces, pas d'abords) : `calcul: 'studio'` — la caméra est placée par le Studio sur le
// paquet publié (pièces réelles, obstacles), jamais inventée ici.
//
// Conventions reprises du Studio (VIS-47, VIS-50) : œil à 1,60 m, horizon droit (aucun roulis), focales par famille
// (sol 35–50 mm, drone 24–35, détail 50–85, intérieur 24–35 ; en 9:16 / 1:1 la plus courte), vitesse bornée
// (sol 1,8 m/s, drone 8 m/s, intérieur 0,7 m/s, rotation 12°/s) en réduisant l'ampleur du mouvement (dit), rue vue de
// biais (25°) à 12–19 m, approche de la porte de 8 m à 3 m. Une caméra qui tomberait dans un volume du bâtiment est
// reculée par pas de 2 m (dit). Pur, déterministe.
// =============================================================================
import {
  contourVolume, englobantTerrain, ouverturesPosees, pointDansPolygone, resoudreFacade, sommetVolume, volumePrincipal,
  type ModeleBatiment, type Point2,
} from '../modeleBatiment.ts';
import { LIBELLES_SUJET, type MouvementPlan, type ScenarioFilm, type SujetPlan } from '../scenarioFilm.ts';

export type Vec3 = [number, number, number];
export type FamilleCamera = 'sol' | 'drone' | 'detail' | 'interieur';
export interface PoseCamera { t: number; position: Vec3; cible: Vec3 }

export interface AngleCamera {
  planId: string;
  rang: number;
  sujet: SujetPlan;
  mouvement: MouvementPlan;
  duree_s: number;
  /** « maquette » : poses calculées ici ; « studio » : placées par le Studio sur le paquet publié (raison dans notes). */
  calcul: 'maquette' | 'studio';
  famille: FamilleCamera;
  focale_mm: number;
  /** Vide quand `calcul` vaut « studio ». */
  poses: PoseCamera[];
  longueur_m: number;
  vitesse_m_s: number;
  notes: string[];
}

/** Réglage d'un plan par l'utilisateur (tout est borné et la correction est dite). */
export interface ReglageAngle { focale_mm?: number | null; hauteur_m?: number | null; recul_m?: number | null }

export const OEIL_M = 1.6;
export const FOCALES: Readonly<Record<FamilleCamera, { min: number; max: number; defaut: number; vertical: number }>> = {
  sol: { min: 35, max: 50, defaut: 35, vertical: 35 },
  drone: { min: 24, max: 35, defaut: 28, vertical: 24 },
  detail: { min: 50, max: 85, defaut: 70, vertical: 50 },
  interieur: { min: 24, max: 35, defaut: 24, vertical: 24 },
};
export const VITESSE_MAX_M_S: Readonly<Record<FamilleCamera, number>> = { sol: 1.8, drone: 8, detail: 1.8, interieur: 0.7 };
export const ROTATION_MAX_DEG_S = 12;
export const HAUTEUR_MIN_M = 0.5;
export const HAUTEUR_MAX_M = 150;
export const RECUL_MIN_M = -20;
export const RECUL_MAX_M = 100;
/** Demi-largeur du capteur plein format (36 mm) : champ horizontal = 2·atan(18 / focale). */
const DEMI_CAPTEUR_MM = 18;

const r2 = (x: number): number => Math.round(x * 100) / 100;
const r1 = (x: number): number => Math.round(x * 10) / 10;
const borne = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const ajoute = (p: Point2, v: Point2, s: number): Point2 => [p[0] + v[0] * s, p[1] + v[1] * s];
const unitaire = (v: Point2): Point2 => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const tourne = (v: Point2, deg: number): Point2 => { const a = (deg * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const v3 = (p: Point2, z: number): Vec3 => [r2(p[0]), r2(p[1]), r2(z)];
const virgule = (x: number): string => String(x).replace('.', ',');

/* ───────────────────────── Géométrie du projet ───────────────────────── */

export interface GeometrieProjet {
  /** Centre de l'emprise (boîte englobante de tous les volumes). */
  centre: Point2;
  /** Sommet le plus haut (faîtage compris), m. */
  hauteur: number;
  /** Diagonale de l'emprise, m. */
  diagonale: number;
  /** Façade côté rue du volume principal : milieu, normale sortante, direction gauche → droite, longueur. */
  facade: { milieu: Point2; normale: Point2; tangente: Point2; longueur: number };
  porte: { point: Point2; normale: Point2; supposee: boolean };
  /** Contours de tous les volumes (pour écarter les caméras qui tomberaient dedans). */
  contours: Point2[][];
  notes: string[];
}

export function geometrieProjet(m: ModeleBatiment): GeometrieProjet {
  const notes: string[] = [];
  const contours = m.volumes.map((v) => contourVolume(v));
  const e = englobantTerrain(contours.flat());
  const centre: Point2 = [(e.minX + e.maxX) / 2, (e.minY + e.maxY) / 2];
  const hauteur = Math.max(...m.volumes.map((v) => sommetVolume(v)));
  const diagonale = Math.hypot(e.maxX - e.minX, e.maxY - e.minY);
  const vp = volumePrincipal(m);
  const f = resoudreFacade(vp, 'avant');
  let facade: GeometrieProjet['facade'];
  if (f) {
    facade = { milieu: [(f.gauche[0] + f.droite[0]) / 2, (f.gauche[1] + f.droite[1]) / 2], normale: unitaire(f.normale), tangente: unitaire([f.droite[0] - f.gauche[0], f.droite[1] - f.gauche[1]]), longueur: f.longueur };
  } else {
    facade = { milieu: [centre[0], e.minY], normale: [0, -1], tangente: [1, 0], longueur: e.maxX - e.minX };
    notes.push('façade côté rue introuvable sur le volume principal : bord avant de l’emprise retenu');
  }
  const portes = ouverturesPosees(m).filter((o) => o.type === 'porte');
  const p = portes.find((o) => o.facade.cote === 'avant') ?? portes[0];
  let porte: GeometrieProjet['porte'];
  if (p) {
    const t = unitaire([p.facade.droite[0] - p.facade.gauche[0], p.facade.droite[1] - p.facade.gauche[1]]);
    porte = { point: ajoute(p.facade.gauche, t, p.centre), normale: unitaire(p.facade.normale), supposee: false };
  } else {
    porte = { point: facade.milieu, normale: facade.normale, supposee: true };
    notes.push('aucune porte dessinée : entrée supposée au milieu de la façade côté rue');
  }
  return { centre, hauteur, diagonale, facade, porte, contours, notes };
}

/* ───────────────────────── Ancre d'un sujet ───────────────────────── */

interface Ancre { A: Point2; N: Point2; T: Point2; L: number; d: number; zc: number; famille: FamilleCamera; biais: number }

const SUJETS_STUDIO: Readonly<Partial<Record<SujetPlan, string>>> = {
  sejour: 'pièce intérieure', cuisine: 'pièce intérieure', chambre: 'pièce intérieure', salle_de_bain: 'pièce intérieure',
  vue_depuis_baie: 'vue depuis l’intérieur', jardin: 'abords du bâtiment', terrasse: 'abords du bâtiment', balcon: 'balcon',
};

function ancre(sujet: SujetPlan, g: GeometrieProjet, focale: number): Ancre | null {
  const { milieu: M, normale: N, tangente: T, longueur: L } = g.facade;
  switch (sujet) {
    case 'exterieur_rue': return { A: M, N, T, L, d: 15, zc: Math.min(g.hauteur / 2, 4), famille: 'sol', biais: 25 };
    case 'facade': return { A: M, N, T, L, d: borne(((L * 1.2) / 2) / (DEMI_CAPTEUR_MM / focale), 8, 60), zc: g.hauteur * 0.45, famille: 'sol', biais: 0 };
    case 'entree': return { A: g.porte.point, N: g.porte.normale, T: [-g.porte.normale[1], g.porte.normale[0]], L: 3, d: 6, zc: 1.2, famille: 'sol', biais: 0 };
    case 'detail_matiere': return { A: ajoute(M, T, -L / 6), N, T, L: 2, d: 2.5, zc: OEIL_M, famille: 'detail', biais: 0 };
    case 'quartier': return { A: g.centre, N, T, L: g.diagonale, d: Math.max(30, 2 * g.diagonale), zc: g.hauteur / 2, famille: 'drone', biais: 0 };
    case 'aerien': return { A: g.centre, N, T, L: g.diagonale, d: Math.max(20, 1.5 * g.diagonale), zc: g.hauteur / 2, famille: 'drone', biais: 0 };
    default: return null;
  }
}

const familleParDefaut = (sujet: SujetPlan): FamilleCamera => (sujet === 'detail_matiere' ? 'detail' : sujet === 'quartier' || sujet === 'aerien' ? 'drone' : SUJETS_STUDIO[sujet] === 'pièce intérieure' || sujet === 'vue_depuis_baie' ? 'interieur' : 'sol');

/* ───────────────────────── Trajectoires ───────────────────────── */

/** Position et point visé au temps t ∈ [0, 1] pour un mouvement d'ampleur k ∈ ]0, 1]. */
function poseAu(m: MouvementPlan, a: Ancre, H: number, zBase: number, k: number, t: number): { p: Vec3; c: Vec3 } {
  const s = 2 * t - 1; // −1 → 1
  const cible = v3(a.A, a.zc);
  const dir = a.biais ? tourne(a.N, a.biais) : a.N;
  switch (m) {
    case 'fixe': return { p: v3(ajoute(a.A, a.N, a.d), zBase), c: cible };
    case 'travelling_avant': return { p: v3(ajoute(a.A, dir, a.d * (0.9 + 0.45 * k * (1 - t))), zBase), c: cible };
    case 'travelling_lateral': {
      const decal = a.L * 0.3 * k * s;
      return { p: v3(ajoute(ajoute(a.A, a.N, a.d), a.T, decal), zBase), c: v3(ajoute(a.A, a.T, decal), a.zc) };
    }
    case 'orbite': {
      const dirT = tourne(a.N, 30 * k * s);
      return { p: v3(ajoute(a.A, dirT, a.d), a.famille === 'drone' ? zBase : zBase + 1.4), c: cible };
    }
    case 'panoramique': return { p: v3(ajoute(a.A, a.N, a.d), zBase), c: v3(ajoute(a.A, a.T, a.L * 0.35 * k * s), a.zc) };
    case 'drone_montee': return { p: v3(ajoute(a.A, a.N, a.d * (1.1 + 0.3 * k * t)), 3 + (H + 17) * k * t), c: cible };
    case 'drone_survol': return { p: v3(ajoute(ajoute(a.A, a.N, a.d * (1.5 - 0.7 * k * t)), a.T, a.d * 0.4 * k * s), Math.max(zBase, H + 25)), c: cible };
    case 'grue': return { p: v3(ajoute(a.A, a.N, a.d), 1.1 + (H + 0.4) * k * t), c: cible };
    case 'approche_porte': return { p: v3(ajoute(a.A, a.N, 3 + 5 * k * (1 - t)), zBase), c: cible };
  }
}

const ECHANTILLONS = 16;
const cap = (p: Vec3, c: Vec3): number => (Math.atan2(c[1] - p[1], c[0] - p[0]) * 180) / Math.PI;
const ecartAngle = (a: number, b: number): number => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d; };

function mesurer(m: MouvementPlan, a: Ancre, H: number, zBase: number, k: number): { longueur: number; rotation: number } {
  let longueur = 0; let rotation = 0;
  let prec = poseAu(m, a, H, zBase, k, 0);
  for (let i = 1; i <= ECHANTILLONS; i++) {
    const cour = poseAu(m, a, H, zBase, k, i / ECHANTILLONS);
    longueur += Math.hypot(cour.p[0] - prec.p[0], cour.p[1] - prec.p[1], cour.p[2] - prec.p[2]);
    rotation += ecartAngle(cap(cour.p, cour.c), cap(prec.p, prec.c));
    prec = cour;
  }
  return { longueur, rotation };
}

const dansUnVolume = (p: Vec3, g: GeometrieProjet): boolean => p[2] < g.hauteur && g.contours.some((c) => pointDansPolygone([p[0], p[1]], c));

export interface OptionsAngles { reglages?: Readonly<Record<string, ReglageAngle>> }

/** Angles de caméra de tous les plans d'un scénario, sur la maquette validée. */
export function calculerAngles(m: ModeleBatiment, s: ScenarioFilm, options: OptionsAngles = {}): { angles: AngleCamera[]; notes: string[] } {
  const g = geometrieProjet(m);
  const vertical = s.format !== '16:9';
  const angles = s.plans.map((plan, i): AngleCamera => {
    const notes: string[] = [];
    const reglage = options.reglages?.[plan.id] ?? {};
    const famille0 = familleParDefaut(plan.sujet);
    const bornesF = FOCALES[famille0];
    let focale = vertical ? bornesF.vertical : bornesF.defaut;
    if (typeof reglage.focale_mm === 'number' && Number.isFinite(reglage.focale_mm)) {
      focale = borne(Math.round(reglage.focale_mm), bornesF.min, bornesF.max);
      if (focale !== Math.round(reglage.focale_mm)) notes.push(`focale ${virgule(reglage.focale_mm)} mm ramenée à ${focale} mm (${bornesF.min} à ${bornesF.max} mm pour ce plan)`);
    }
    const base = { planId: plan.id, rang: i + 1, sujet: plan.sujet, mouvement: plan.mouvement, duree_s: plan.duree_s, famille: famille0, focale_mm: focale };
    const a = ancre(plan.sujet, g, focale);
    if (!a) {
      return { ...base, calcul: 'studio', poses: [], longueur_m: 0, vitesse_m_s: 0, notes: [...notes, `${LIBELLES_SUJET[plan.sujet]} (${SUJETS_STUDIO[plan.sujet] ?? 'sujet'}) : absent de la maquette du site — caméra placée au rendu sur le projet publié (pièces réelles, abords)`] };
    }
    if (plan.sujet === 'entree' && g.porte.supposee) notes.push('porte d’entrée supposée au milieu de la façade côté rue');
    let zBase = a.famille === 'drone' ? g.hauteur + 15 : OEIL_M;
    if (typeof reglage.hauteur_m === 'number' && Number.isFinite(reglage.hauteur_m)) {
      zBase = borne(reglage.hauteur_m, HAUTEUR_MIN_M, HAUTEUR_MAX_M);
      if (zBase !== reglage.hauteur_m) notes.push(`hauteur ${virgule(reglage.hauteur_m)} m ramenée à ${virgule(zBase)} m`);
    }
    if (typeof reglage.recul_m === 'number' && Number.isFinite(reglage.recul_m)) {
      const r = borne(reglage.recul_m, RECUL_MIN_M, RECUL_MAX_M);
      if (r !== reglage.recul_m) notes.push(`recul ${virgule(reglage.recul_m)} m ramené à ${virgule(r)} m`);
      a.d = Math.max(2, a.d + r);
    }
    // Caméra dans un volume du bâtiment : recul par pas de 2 m (10 pas au plus).
    for (let pas = 0; pas < 10; pas++) {
      const dedans = [0, 0.25, 0.5, 0.75, 1].some((t) => dansUnVolume(poseAu(plan.mouvement, a, g.hauteur, zBase, 1, t).p, g));
      if (!dedans) break;
      a.d += 2;
      if (pas === 0) notes.push('caméra reculée : elle tombait dans un volume du bâtiment');
    }
    // Vitesse et rotation bornées : ampleur réduite (jamais la durée).
    const vmax = VITESSE_MAX_M_S[a.famille];
    let k = 1;
    for (let tour = 0; tour < 6; tour++) {
      const { longueur, rotation } = mesurer(plan.mouvement, a, g.hauteur, zBase, k);
      const f = Math.min(1, (vmax * plan.duree_s) / (longueur || 1), (ROTATION_MAX_DEG_S * plan.duree_s) / (rotation || 1));
      if (f >= 0.999) break;
      k *= f;
    }
    if (k < 0.999) notes.push(`mouvement réduit à ${Math.round(k * 100)} % (vitesse limitée à ${virgule(vmax)} m/s et ${ROTATION_MAX_DEG_S}°/s)`);
    const poses = [0, 0.25, 0.5, 0.75, 1].map((t) => { const x = poseAu(plan.mouvement, a, g.hauteur, zBase, k, t); return { t, position: x.p, cible: x.c }; });
    const { longueur } = mesurer(plan.mouvement, a, g.hauteur, zBase, k);
    return { ...base, famille: a.famille, calcul: 'maquette', poses, longueur_m: r1(longueur), vitesse_m_s: r2(longueur / plan.duree_s), notes };
  });
  return { angles, notes: g.notes };
}
