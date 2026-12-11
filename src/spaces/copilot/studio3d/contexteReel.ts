// src/spaces/copilot/studio3d/contexteReel.ts
//
// CTX-02 (29/11/2026) — ENVIRONNEMENT RÉEL de l'Espace 3D : ce qui existe autour de la parcelle.
//
// Avant : la vue 3D du Dossier 3D (VolumeParcelle3D) ne montrait que le contour de la parcelle et le volume proposé,
// posés sur un plateau vide. On ne voyait ni les voisins, ni la rue : la maquette ne disait rien de l'insertion.
//
// Ici (PUR, testable sans navigateur ni réseau) :
//   · bâtiments BD TOPO® (IGN, WFS Géoplateforme) dans un rayon autour de la parcelle, en mètres locaux du volume
//     (même projection que `projeterParcelle`) ; hauteur MESURÉE (attribut `hauteur`), sinon ESTIMÉE d'après le nombre
//     d'étages, sinon INCONNUE (posée à 6 m, comptée et dite) ; le bâti existant SUR la parcelle n'est pas montré (le
//     projet le remplace) — compté et dit ;
//   · tronçons de route BD TOPO (largeur de chaussée si connue, sinon largeur type par nature, dite) ;
//   · photo aérienne BD ORTHO® (WMS-R) de la même emprise, pour le sol.
// Le chargement (fetch) est injecté. Rien n'est inventé : en échec, la vue reste celle d'avant et le motif est dit.
// Sources : IGN – Géoplateforme, Licence Ouverte Etalab 2.0. Mention : « © IGN – BD TOPO®, BD ORTHO® ».

import { dansPolygone, type PointLocal } from './volumeParcelle.ts';

export const RAYON_CONTEXTE_M = 150;
export const HAUTEUR_ETAGE_M = 3;
export const HAUTEUR_INCONNUE_M = 6;
export const MENTION_IGN = '© IGN – BD TOPO®, BD ORTHO® (Licence Ouverte Etalab 2.0)';
const WFS = 'https://data.geopf.fr/wfs/ows';
const WMS_R = 'https://data.geopf.fr/wms-r/wms';
const M_PAR_DEGRE = 111_320;

export type Origine = { lon: number; lat: number };
export type StatutHauteur = 'mesuree' | 'estimee' | 'inconnue';

export interface BatimentVoisin {
  id: string;
  /** Anneau extérieur, mètres locaux (x est, y nord), non refermé. */
  anneau: PointLocal[];
  hauteurM: number;
  statut: StatutHauteur;
}

export interface TronconRoute {
  /** Polyligne, mètres locaux. */
  points: PointLocal[];
  largeurM: number;
  largeurMesuree: boolean;
}

export interface ContexteReel {
  rayonM: number;
  batiments: BatimentVoisin[];
  routes: TronconRoute[];
  /** Photo aérienne : URL et emprise en mètres locaux [xmin, ymin, xmax, ymax]. */
  ortho: { url: string; emprise: [number, number, number, number] } | null;
  mention: string;
  /** Ce qui manque ou a été supposé, en clair (montré sous la vue). */
  notes: string[];
}

/** Emprise lon/lat d'un carré de demi-côté `rayonM` autour de l'origine. */
export function emprise(origine: Origine, rayonM: number): { lonMin: number; latMin: number; lonMax: number; latMax: number } {
  const dLat = rayonM / M_PAR_DEGRE;
  const dLon = rayonM / (M_PAR_DEGRE * Math.cos(origine.lat * Math.PI / 180));
  return { lonMin: origine.lon - dLon, latMin: origine.lat - dLat, lonMax: origine.lon + dLon, latMax: origine.lat + dLat };
}

const f6 = (v: number) => v.toFixed(7);

/** Requête WFS 2.0 (EPSG:4326 en URN : BBOX en lat,lon ; la géométrie GeoJSON revient en lon,lat). */
export function urlWfs(couche: 'BDTOPO_V3:batiment' | 'BDTOPO_V3:troncon_de_route', origine: Origine, rayonM: number, nombre = 1000): string {
  const e = emprise(origine, rayonM);
  const bbox = `${f6(e.latMin)},${f6(e.lonMin)},${f6(e.latMax)},${f6(e.lonMax)},urn:ogc:def:crs:EPSG::4326`;
  return `${WFS}?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=${couche}&OUTPUTFORMAT=application/json`
    + `&SRSNAME=EPSG:4326&BBOX=${encodeURIComponent(bbox)}&COUNT=${nombre}`;
}

/** Photo aérienne BD ORTHO® (WMS-R 1.3.0, CRS:84 : BBOX en lon,lat), carrée, `px` de côté. */
export function urlOrtho(origine: Origine, rayonM: number, px = 1024): string {
  const e = emprise(origine, rayonM);
  return `${WMS_R}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS.BDORTHO&STYLES=&CRS=CRS:84`
    + `&BBOX=${f6(e.lonMin)},${f6(e.latMin)},${f6(e.lonMax)},${f6(e.latMax)}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/jpeg`;
}

/** lon/lat → mètres locaux (même formule que `projeterParcelle`). */
export function versLocal(lon: number, lat: number, origine: Origine): PointLocal {
  return { x: (lon - origine.lon) * M_PAR_DEGRE * Math.cos(origine.lat * Math.PI / 180), y: (lat - origine.lat) * M_PAR_DEGRE };
}

/** Une coordonnée GeoJSON est-elle en lon,lat (sinon lat,lon) ? Décidé par la proximité de l'origine. */
function lonLat(c: unknown, origine: Origine): [number, number] | null {
  if (!Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') return null;
  const [a, b] = c as [number, number];
  return Math.abs(a - origine.lon) + Math.abs(b - origine.lat) <= Math.abs(b - origine.lon) + Math.abs(a - origine.lat) ? [a, b] : [b, a];
}

/** Anneaux extérieurs d'une géométrie Polygon / MultiPolygon. */
function anneauxExterieurs(g: unknown): unknown[][] {
  const geo = g as { type?: string; coordinates?: unknown } | null;
  if (!geo || !Array.isArray(geo.coordinates)) return [];
  if (geo.type === 'Polygon') return [((geo.coordinates as unknown[][])[0] ?? []) as unknown[]];
  if (geo.type === 'MultiPolygon') return (geo.coordinates as unknown[][][]).map((p) => (p?.[0] ?? []) as unknown[]);
  return [];
}

function lignes(g: unknown): unknown[][] {
  const geo = g as { type?: string; coordinates?: unknown } | null;
  if (!geo || !Array.isArray(geo.coordinates)) return [];
  if (geo.type === 'LineString') return [geo.coordinates as unknown[]];
  if (geo.type === 'MultiLineString') return geo.coordinates as unknown[][];
  return [];
}

const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

const centre = (a: PointLocal[]): PointLocal => ({ x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length });

/** Bâtiments voisins. `parcelle` : anneaux du volume (mètres locaux). Rend aussi le nombre de bâtis sur la parcelle. */
export function lireBatiments(json: unknown, origine: Origine, parcelle: PointLocal[][], rayonM = RAYON_CONTEXTE_M): { batiments: BatimentVoisin[]; surParcelle: number; inconnues: number } {
  const feats = Array.isArray((json as { features?: unknown })?.features) ? (json as { features: unknown[] }).features : [];
  const batiments: BatimentVoisin[] = [];
  let surParcelle = 0, inconnues = 0;
  const vus = new Set<string>();
  for (const brut of feats) {
    const f = brut as { id?: unknown; properties?: Record<string, unknown>; geometry?: unknown };
    const p = f?.properties ?? {};
    if (p['construction_legere'] === true) continue;
    const etat = String(p['etat_de_l_objet'] ?? 'En service');
    if (/projet|construction|ruine/i.test(etat)) continue;
    for (const [k, an] of anneauxExterieurs(f.geometry).entries()) {
      const pts = an.map((c) => lonLat(c, origine)).filter((c): c is [number, number] => !!c).map(([lon, lat]) => versLocal(lon, lat, origine));
      if (pts.length >= 4 && pts[0]!.x === pts[pts.length - 1]!.x && pts[0]!.y === pts[pts.length - 1]!.y) pts.pop();
      if (pts.length < 3) continue;
      const c = centre(pts);
      if (Math.hypot(c.x, c.y) > rayonM * 1.05) continue;
      if (parcelle.length && dansPolygone(parcelle, c.x, c.y)) { surParcelle += 1; continue; }
      const id = `${String(p['cleabs'] ?? f.id ?? batiments.length)}#${k}`;
      if (vus.has(id)) continue;
      vus.add(id);
      const h = nombre(p['hauteur']);
      const n = nombre(p['nombre_d_etages']);
      let hauteurM: number, statut: StatutHauteur;
      if (h !== null && h > 1) { hauteurM = h; statut = 'mesuree'; }
      else if (n !== null && n > 0) { hauteurM = n * HAUTEUR_ETAGE_M + 1; statut = 'estimee'; }
      else { hauteurM = HAUTEUR_INCONNUE_M; statut = 'inconnue'; inconnues += 1; }
      batiments.push({ id, anneau: pts, hauteurM: Math.round(hauteurM * 10) / 10, statut });
    }
  }
  return { batiments, surParcelle, inconnues };
}

/** Largeur type d'une chaussée selon la nature BD TOPO (quand `largeur_de_chaussee` manque). */
export function largeurType(nature: string): number {
  if (/autoroute|quasi/i.test(nature)) return 14;
  if (/chauss[ée]e s[ée]par[ée]e|deux chauss/i.test(nature)) return 10;
  if (/rond-point/i.test(nature)) return 8;
  if (/route [àa] 1 chauss/i.test(nature)) return 6;
  if (/empierr|chemin|sentier|piste/i.test(nature)) return 3;
  return 5;
}

export function lireRoutes(json: unknown, origine: Origine, rayonM = RAYON_CONTEXTE_M): { routes: TronconRoute[]; supposees: number } {
  const feats = Array.isArray((json as { features?: unknown })?.features) ? (json as { features: unknown[] }).features : [];
  const routes: TronconRoute[] = [];
  let supposees = 0;
  for (const brut of feats) {
    const f = brut as { properties?: Record<string, unknown>; geometry?: unknown };
    const p = f?.properties ?? {};
    const nature = String(p['nature'] ?? '');
    if (/sentier|escalier|bac|piste cyclable/i.test(nature)) continue;
    const pos = nombre(p['position_par_rapport_au_sol']);
    if (pos !== null && pos < 0) continue; // tunnel
    const l = nombre(p['largeur_de_chaussee']);
    for (const ligne of lignes(f.geometry)) {
      const pts = ligne.map((c) => lonLat(c, origine)).filter((c): c is [number, number] => !!c).map(([lon, lat]) => versLocal(lon, lat, origine));
      if (pts.length < 2 || !pts.some((q) => Math.hypot(q.x, q.y) <= rayonM * 1.1)) continue;
      const mesuree = l !== null && l > 1;
      if (!mesuree) supposees += 1;
      routes.push({ points: pts, largeurM: mesuree ? l! : largeurType(nature), largeurMesuree: mesuree });
    }
  }
  return { routes, supposees };
}

export type LireJson = (url: string) => Promise<unknown>;

/** Charge tout le contexte. Chaque couche est facultative : un échec est dit, jamais remplacé par une invention. */
export async function chargerContexte(origine: Origine, parcelle: PointLocal[][], lire: LireJson, rayonM = RAYON_CONTEXTE_M): Promise<ContexteReel> {
  const notes: string[] = [];
  let batiments: BatimentVoisin[] = [];
  let routes: TronconRoute[] = [];
  const [rb, rr] = await Promise.allSettled([lire(urlWfs('BDTOPO_V3:batiment', origine, rayonM)), lire(urlWfs('BDTOPO_V3:troncon_de_route', origine, rayonM))]);
  if (rb.status === 'fulfilled') {
    const l = lireBatiments(rb.value, origine, parcelle, rayonM);
    batiments = l.batiments;
    if (l.surParcelle) notes.push(`${l.surParcelle} bâtiment(s) existant(s) sur la parcelle non montré(s) : le projet les remplace.`);
    if (l.inconnues) notes.push(`${l.inconnues} voisin(s) sans hauteur connue, montré(s) à ${HAUTEUR_INCONNUE_M} m.`);
    const est = l.batiments.filter((b) => b.statut === 'estimee').length;
    if (est) notes.push(`${est} hauteur(s) estimée(s) d'après le nombre d'étages.`);
  } else notes.push('Bâtiments voisins non chargés (service IGN injoignable) : la vue ne les montre pas.');
  if (rr.status === 'fulfilled') {
    const l = lireRoutes(rr.value, origine, rayonM);
    routes = l.routes;
    if (l.supposees) notes.push(`${l.supposees} tronçon(s) de route à largeur type (largeur de chaussée non renseignée).`);
  } else notes.push('Routes non chargées (service IGN injoignable).');
  const e = emprise(origine, rayonM);
  const a = versLocal(e.lonMin, e.latMin, origine), b = versLocal(e.lonMax, e.latMax, origine);
  return { rayonM, batiments, routes, ortho: { url: urlOrtho(origine, rayonM), emprise: [a.x, a.y, b.x, b.y] }, mention: MENTION_IGN, notes };
}

const cache = new Map<string, Promise<ContexteReel>>();

/** Lecteur navigateur avec cache de session par origine (une parcelle = un seul chargement). */
export function contexteEnCache(origine: Origine, parcelle: PointLocal[][], lire?: LireJson): Promise<ContexteReel> {
  const cle = `${origine.lon.toFixed(6)},${origine.lat.toFixed(6)}`;
  const deja = cache.get(cle);
  if (deja) return deja;
  const lecteur: LireJson = lire ?? (async (url) => {
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });
  const p = chargerContexte(origine, parcelle, lecteur);
  cache.set(cle, p);
  p.catch(() => cache.delete(cle));
  return p;
}
