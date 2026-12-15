// CONVERGENCE-3D-1 — assiette d'Ascain (AI0001 + AI0002, 2 349 m²), géométrie SYNTHÉTIQUE de même surface :
// AI0002 (quadrilatère, 2 283 m²) et AI0001 (6 × 11 m = 66 m², accolée au côté est). Le contour réel du cadastre n'est pas
// dans le dépôt (apicarto non joignable depuis la machine de l'agent) ; la proposition réelle part du GeoJSON de la conception.
import type { Pt } from "../../modele.ts";
import type { EntreePlanPropose } from "../../planPropose.ts";

export const ASSIETTE_ASCAIN: Pt[] = [
  [0, 0], [57.19, 0], [57.19, 10], [63.19, 10], [63.19, 21], [57.19, 21], [57.19, 41.14], [2.01, 40.14],
];

/** Zone UC : 7 m à l'égout (→ R+1), emprise 40 %, pleine terre 35 %, recul 3 m ; 12 logements dont 8 LLS (art. UC 2 : 60 % de 12 = 7,2, arrondi à l'entier supérieur). */
export const ENTREE_ASCAIN: EntreePlanPropose = {
  contour_m: ASSIETTE_ASCAIN,
  titre: "Ascain — assiette AI0001 + AI0002",
  regles: { hauteur_max_m: 7, point_mesure: "egout", emprise_sol_max_pct: 40, pleine_terre_min_pct: 35, recul_limites_m: 3, recul_voie_m: null, mixite_sociale_pct: 60 },
  programme: { nb_logements: 12, typologies: { T2: 3, T3: 6, T4: 3 }, nb_lls: 8 },
};
