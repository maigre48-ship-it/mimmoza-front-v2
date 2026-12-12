// MULTI-PARCELLES-1 — parcelles FICTIVES pour les tests de l'unité foncière. AUCUNE de ces parcelles n'existe : commune
// fictive 99101, section ZY, contours RECTANGULAIRES construits ici (mètres → degrés), réponses au format d'API Carto
// cadastre (FeatureCollection, propriétés idu / contenance / nom_com / section / numero / com_abs). Aucun réseau.
//
//   y=50  +--------+   +-----------+
//         | ZY0005 |   |  ZY0003   |
//   y=30  +--------+---+-----------+        +---------+
//         |   ZY0001   |  ZY0002   |  voie  | ZY0004  |
//   y=0   +------------+-----------+        +---------+
//         x=0   25    40          70        90      110
//
// ZY0001 / ZY0002 : 30 m de limite commune. ZY0002 / ZY0003 : 30 m. ZY0001 / ZY0003 : un seul point (40, 30).
// ZY0005 est posée sur ZY0001 sans sommet commun en x = 25 (jonction en T). ZY0004 est séparée de 20 m.
import type { Chercher } from '../parcelle-cadastrale.ts';

export const LAT0 = 43.35, LON0 = -1.62;
const KX = 111_320 * Math.cos((LAT0 * Math.PI) / 180), KY = 110_574;
const pt = (x: number, y: number) => [LON0 + x / KX, LAT0 + y / KY];
/** Rectangle (mètres) ; `horaire` : sens de parcours inversé (le cadastre ne garantit pas le sens). */
export function rect(x0: number, y0: number, x1: number, y1: number, horaire = false) {
  const a = [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1), pt(x0, y0)];
  return { type: 'Polygon' as const, coordinates: [horaire ? [...a].reverse() : a] };
}
export const INSEE_FICTIF = '99101';
export const idu = (n: number, insee = INSEE_FICTIF) => `${insee}000ZY${String(n).padStart(4, '0')}`;

export const PARCELLES_FICTIVES: Record<string, { contenance: number | null; geometrie: ReturnType<typeof rect> | { type: 'MultiPolygon'; coordinates: number[][][][] } }> = {
  [idu(1)]: { contenance: 1200, geometrie: rect(0, 0, 40, 30) },
  [idu(2)]: { contenance: 900, geometrie: { type: 'MultiPolygon', coordinates: [rect(40, 0, 70, 30, true).coordinates] } },
  [idu(3)]: { contenance: 600, geometrie: rect(40, 30, 70, 50) },
  [idu(4)]: { contenance: 600, geometrie: rect(90, 0, 110, 30) },
  [idu(5)]: { contenance: 500, geometrie: rect(0, 30, 25, 50, true) },
  [idu(6)]: { contenance: null, geometrie: rect(70, 0, 80, 30) },
};

/** Faux cadastre (API Carto) : rend la parcelle fictive demandée ; `journal` reçoit les URL. */
export function cadastreFictif(journal: string[] = [], o: { introuvables?: string[] } = {}): Chercher {
  return (url) => {
    journal.push(url);
    const u = new URL(url);
    const id = `${u.searchParams.get('code_insee')}${u.searchParams.get('com_abs') ?? '000'}${u.searchParams.get('section')}${String(u.searchParams.get('numero')).padStart(4, '0')}`;
    const p = o.introuvables?.includes(id) ? undefined : PARCELLES_FICTIVES[id];
    const features = p ? [{ type: 'Feature', geometry: p.geometrie, properties: { idu: id, contenance: p.contenance, nom_com: 'Villefictive (FICTIF)', section: 'ZY', numero: id.slice(-4), com_abs: '000', code_insee: INSEE_FICTIF } }] : [];
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ type: 'FeatureCollection', features }) });
  };
}
