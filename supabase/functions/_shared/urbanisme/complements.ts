// supabase/functions/_shared/urbanisme/complements.ts
// =============================================================
// URBA-2 — COMPLÉMENTS de la synthèse d'urbanisme, interrogés par plu-reglement-v1 (action « synthese ») et JAMAIS
// par copilot-chat (limite de 5 Mo de sa source) : liste officielle des versions du document (API GPU), détails du
// document en vigueur (pièces écrites et graphiques), tronçons de route BD TOPO et parcelles voisines (façade sur rue,
// largeur de voie), rapport Géorisques à l'adresse. `fetch` injecté (tests sans réseau).
// Les URL sont celles de scripts/urbanisme/collecter-reel.mjs (rejeu hors ligne identique).
// Une source en échec rend `undefined` : la synthèse dit alors « non vérifié », elle n'invente rien.
// Le texte des pièces OAP n'est PAS lu ici (budget CPU d'une fonction Edge) : titre et lien seulement ; le rejeu hors
// ligne, lui, lit les pièces OAP collectées.
// =============================================================

import type { ComplementsUrbanisme } from './synthese.ts';
import type { Geometrie } from './enveloppe.ts';
// URBA-RUPTURES-1 : bâtiments BD TOPO de la parcelle (même requête que le Studio et l'extension de maison, X3).
import { anneauParcelle, contourEnLambert93, urlBatimentsParcelle } from '../extension/bdtopoParcelle.ts';

export type Recuperateur = (url: string, init?: RequestInit) => Promise<Response>;

export const urlDocumentsPartition = (partition: string) => `https://www.geoportail-urbanisme.gouv.fr/api/document?partition=${encodeURIComponent(partition)}`;
export const urlDetails = (id: string) => `https://www.geoportail-urbanisme.gouv.fr/api/document/${encodeURIComponent(id)}/details`;
export const urlRapportGeorisques = (lon: number, lat: number) => `https://georisques.gouv.fr/api/v1/resultats_rapport_risque?latlon=${lon},${lat}`;

/** Emprise (lon/lat) de la géométrie élargie de `margeM` mètres. */
export function emprise(g: Geometrie, margeM: number): [number, number, number, number] {
  const pts = g.type === 'Polygon' ? g.coordinates.flat() : g.coordinates.flat(2);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const dy = margeM / 110_574, dx = margeM / (111_320 * Math.cos(((y0 + y1) / 2) * Math.PI / 180));
  return [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
}

export const urlTronconsBdTopo = ([x0, y0, x1, y1]: [number, number, number, number]) =>
  `https://data.geopf.fr/wfs/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=BDTOPO_V3:troncon_de_route&bbox=${y0.toFixed(7)},${x0.toFixed(7)},${y1.toFixed(7)},${x1.toFixed(7)},urn:ogc:def:crs:EPSG::4326&outputFormat=application/json&count=200`;

export function urlParcellesVoisines([x0, y0, x1, y1]: [number, number, number, number]): string {
  const a = (n: number) => Math.round(n * 1e7) / 1e7;
  const poly = { type: 'Polygon', coordinates: [[[a(x0), a(y0)], [a(x1), a(y0)], [a(x1), a(y1)], [a(x0), a(y1)], [a(x0), a(y0)]]] };
  return `https://apicarto.ign.fr/api/cadastre/parcelle?geom=${encodeURIComponent(JSON.stringify(poly))}&_limit=500`;
}

async function lireJson(f: Recuperateur, url: string, ms: number): Promise<unknown | undefined> {
  try {
    const r = await f(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
    return r.ok ? await r.json() : undefined;
  } catch { return undefined; }
}

/** Interroge les compléments en parallèle (délai court par source : la synthèse ne doit pas attendre). */
export async function collecterComplements(p: {
  fetch: Recuperateur; partition: string | null; gpuId: string | null; lon: number; lat: number; geometrie: Geometrie | null; delaiMs?: number;
  /** URBA-RUPTURES-1 (interrupteur COPILOT_URBA_RUPTURES) : lire aussi les bâtiments BD TOPO. Absent : aucune requête de plus. */
  batiments?: boolean;
}): Promise<ComplementsUrbanisme> {
  const ms = p.delaiMs ?? 6_000;
  const bbox = p.geometrie ? emprise(p.geometrie, 40) : null;
  const [documents, troncons, voisines, rapport] = await Promise.all([
    p.partition ? lireJson(p.fetch, urlDocumentsPartition(p.partition), ms) : Promise.resolve(undefined),
    bbox ? lireJson(p.fetch, urlTronconsBdTopo(bbox), ms) : Promise.resolve(undefined),
    bbox ? lireJson(p.fetch, urlParcellesVoisines(bbox), ms) : Promise.resolve(undefined),
    lireJson(p.fetch, urlRapportGeorisques(p.lon, p.lat), ms),
  ]);
  let id = p.gpuId;
  if (!id && Array.isArray(documents)) {
    const prod = (documents as Array<Record<string, unknown>>).filter((d) => d?.status === 'document.production').sort((a, b) => String(b.uploadDate).localeCompare(String(a.uploadDate)))[0];
    id = typeof prod?.id === 'string' ? prod.id : null;
  }
  const details = id ? await lireJson(p.fetch, urlDetails(id), ms) : undefined;
  const sortie: ComplementsUrbanisme = { documents_partition: documents, details_document: details, troncons, parcelles_voisines: voisines, rapport_georisques: rapport };
  if (p.batiments === true) {
    const anneau = anneauParcelle(p.geometrie);
    sortie.batiments_bdtopo = anneau ? await lireJson(p.fetch, urlBatimentsParcelle(contourEnLambert93(anneau)), ms) : undefined;
  }
  return sortie;
}
