// src/lib/maquette3d/unionParcelles.ts
// =============================================================================
// Union de plusieurs parcelles cadastrales en un seul contour (PARCELLES-CHAMP-1, 12/12/2026). Module PUR (turf).
//   · le calcul reste en degrés WGS84 : le résultat est une Feature GeoJSON comme celle d'une parcelle seule, qui
//     passe ensuite par parcelleMimmoza (conversion en mètres, centre WGS84 pour Unreal) sans rien changer en aval ;
//     turf.buffer travaille en mètres (projection azimutale autour de la forme), la tolérance est donc juste ;
//   · cadastre imparfait : deux parcelles voisines peuvent laisser une fente ou se chevaucher de quelques centimètres.
//     Fermeture morphologique : chaque parcelle est élargie de 0,30 m, l'union est rétrécie de 0,30 m, puis réunie aux
//     parcelles d'origine (les angles saillants restent exacts ; les fentes de moins de 0,60 m sont comblées) ;
//   · parcelles NON contiguës : on n'invente pas de contour. On garde l'ensemble contigu qui contient la PREMIÈRE
//     parcelle (celle déjà en place, ou la première saisie) ; les autres sont refusées avec un message.
//     « Contiguës » = frontière commune d'au moins 1 m (un simple coin commun ne suffit pas).
// =============================================================================
import { area, buffer, featureCollection, intersect, union } from "@turf/turf";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { contourDepuisGeoJSON } from "./parcelle";

/** Tolérance de recollement (mètres) : demi-largeur de la plus grande fente comblée. */
export const TOLERANCE_M = 0.3;
/** Longueur minimale de frontière commune (mètres) pour dire que deux parcelles se touchent. */
export const FRONTIERE_MIN_M = 1;

export interface ParcelleAUnir {
  /** Libellé court (« AI 0002 »), pour les messages. */
  readonly libelle: string;
  readonly geo: Feature<Polygon | MultiPolygon>;
}

export interface ResultatUnion {
  /** Contour réuni (Polygon ou, exceptionnellement, MultiPolygon), en degrés ; null si aucune parcelle lisible. */
  readonly geo: Feature<Polygon | MultiPolygon> | null;
  /** Indices (dans l'entrée) des parcelles réunies, dans l'ordre d'entrée. */
  readonly retenues: readonly number[];
  /** Parcelles écartées (non contiguës ou géométrie illisible) et la raison, prête à afficher. */
  readonly refusees: readonly { readonly libelle: string; readonly raison: string }[];
  /** Aire de l'union (m²), calculée comme celle de la parcelle posée (contourDepuisGeoJSON, plus grand anneau). */
  readonly surface_m2: number;
}

const estSurface = (f: Feature | null | undefined): f is Feature<Polygon | MultiPolygon> =>
  !!f?.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon");

const surface = (f: Feature<Polygon | MultiPolygon>): number => contourDepuisGeoJSON(f)?.surface_m2 ?? 0;

const elargir = (f: Feature<Polygon | MultiPolygon>, m: number): Feature<Polygon | MultiPolygon> | null => {
  const b = buffer(f, m, { units: "meters" });
  return estSurface(b) ? b : null;
};

/** Union des parcelles contiguës à la première ; les autres sont refusées (voir l'en-tête). */
export function unirParcelles(parcelles: readonly ParcelleAUnir[]): ResultatUnion {
  const refusees: { libelle: string; raison: string }[] = [];
  const lisibles: { i: number; geo: Feature<Polygon | MultiPolygon>; large: Feature<Polygon | MultiPolygon> }[] = [];
  parcelles.forEach((p, i) => {
    const large = estSurface(p.geo) ? elargir(p.geo, TOLERANCE_M) : null;
    if (large) lisibles.push({ i, geo: p.geo, large });
    else refusees.push({ libelle: p.libelle, raison: `${p.libelle} n'a pas de contour lisible au cadastre : non ajoutée.` });
  });
  if (!lisibles.length) return { geo: null, retenues: [], refusees, surface_m2: 0 };

  // Contiguïté : les bandes de 0,30 m autour de deux parcelles se recouvrent sur ≥ 1 m de long (≈ 0,6 m² par mètre
  // de frontière ; un coin commun ne donne que quelques dixièmes de m²).
  const seuil = 2 * TOLERANCE_M * FRONTIERE_MIN_M;
  const touche = (a: number, b: number): boolean => {
    const x = intersect(featureCollection([lisibles[a].large, lisibles[b].large]));
    return !!x && area(x) >= seuil;
  };
  // Ensemble contigu de la première parcelle lisible (parcours en largeur).
  const dans = new Set<number>([0]);
  const file = [0];
  while (file.length) {
    const a = file.shift()!;
    for (let b = 0; b < lisibles.length; b++) if (!dans.has(b) && touche(a, b)) { dans.add(b); file.push(b); }
  }
  const premiere = parcelles[lisibles[0].i].libelle;
  const ecartees = lisibles.filter((_, k) => !dans.has(k)).map((l) => parcelles[l.i].libelle);
  for (const libelle of ecartees) {
    refusees.push({ libelle, raison: `${libelle} ne touche pas ${dans.size > 1 ? "les autres parcelles" : premiere} : non ajoutée.` });
  }
  const gardees = lisibles.filter((_, k) => dans.has(k));

  let geo: Feature<Polygon | MultiPolygon>;
  if (gardees.length === 1) {
    geo = gardees[0].geo;
  } else {
    const large = union(featureCollection(gardees.map((g) => g.large)));
    const ferme = large ? elargir(large, -TOLERANCE_M) : null;
    const tout = union(featureCollection([...gardees.map((g) => g.geo), ...(ferme ? [ferme] : [])]));
    if (!estSurface(tout)) return { geo: gardees[0].geo, retenues: [gardees[0].i], refusees, surface_m2: surface(gardees[0].geo) };
    geo = tout;
  }
  return { geo, retenues: gardees.map((g) => g.i), refusees, surface_m2: surface(geo) };
}

/** Message court pour les parcelles écartées (une phrase par parcelle). */
export function messageRefus(r: Pick<ResultatUnion, "refusees">): string {
  return r.refusees.map((x) => x.raison).join(" ");
}
