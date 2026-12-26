// src/lib/maquette3d-bim/__fixtures__/bandeCourbe.ts — PLANCHES-CPU-1 (26/12/2026)
// Fixture SYNTHÉTIQUE (ni cadastre réel, ni plans d'un promoteur) qui reproduit le coût de calcul de l'incident du
// 26/12 (mission Ascain, 2 parcelles, 3 bâtiments, 12 logements : mission-plans-v1 coupée à « CPU Time exceeded ») :
// une bande de terrain COURBE d'environ 26 m de large sur 100 m, inclinée, à 28 sommets, coupée en 2 parcelles
// contiguës. Le contour à nombreux côtés multiplie les angles essayés par la recherche de pose (planPropose.ts).
// Règles et programme de la mission (7 m à l'égout, emprise 40 %, recul 4 m, 12 logements).

const lon0 = -1.62, lat0 = 43.348, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const wgs = (pts: readonly (readonly number[])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const feature = (idu: string, pts: readonly (readonly number[])[]) => ({ type: "Feature", properties: { idu }, geometry: { type: "Polygon", coordinates: [wgs(pts)] } });

/** Contours locaux (m) des 2 parcelles : bords gauche et droit de la bande, limite commune au 7/10 de la longueur. */
export function contoursBandeCourbe(n = 14, demiLargeur = 13): [number, number][][] {
  const axe = (t: number): [number, number] => [70 * t + 10 * Math.sin(Math.PI * t), 100 * t];
  const g: [number, number][] = [], d: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), [x, y] = axe(t), [x2, y2] = axe(t + 1e-3);
    const l = Math.hypot(x2 - x, y2 - y), nx = -(y2 - y) / l, ny = (x2 - x) / l, w = demiLargeur * (1 + 0.15 * Math.sin(3 * t * Math.PI));
    g.push([x + nx * w, y + ny * w]); d.push([x - nx * w, y - ny * w]);
  }
  const r = (p: [number, number]) => p.map((v) => Math.round(v * 100) / 100) as [number, number];
  const k = Math.floor(n * 0.7);
  return [[...d.slice(0, k + 1), ...g.slice(0, k + 1).reverse()].map(r), [...d.slice(k), ...g.slice(k).reverse()].map(r)];
}

/** Proposition `m07-maquette/1` sur la bande courbe (2 parcelles contiguës). */
export function BANDE_COURBE() {
  const [p1, p2] = contoursBandeCourbe();
  return {
    version: "m07-maquette/1", titre: "Bande courbe synthétique", parcelles: ["64065000ZZ0001", "64065000ZZ0002"], commune: "Ascain", code_insee: "64065",
    parcelles_geo: [feature("64065000ZZ0001", p1), feature("64065000ZZ0002", p2)],
    regles: { hauteur_max_m: 7, point_mesure: "egout", niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 4, pleine_terre_min_pct: null, mixite_sociale_pct: null },
    programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [],
  };
}
