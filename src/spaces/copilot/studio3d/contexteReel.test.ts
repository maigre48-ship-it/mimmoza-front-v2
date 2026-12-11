import assert from 'node:assert/strict';
import test from 'node:test';
import { chargerContexte, HAUTEUR_INCONNUE_M, largeurType, lireBatiments, lireRoutes, urlOrtho, urlWfs, versLocal } from './contexteReel.ts';

const O = { lon: -1.621, lat: 43.3478 };
const kx = 111_320 * Math.cos(O.lat * Math.PI / 180);
/** Carré de côté c (m) centré en (x, y) locaux, en lon/lat GeoJSON refermé. */
function carre(x: number, y: number, c: number): number[][] {
  const pts = [[x - c / 2, y - c / 2], [x + c / 2, y - c / 2], [x + c / 2, y + c / 2], [x - c / 2, y + c / 2], [x - c / 2, y - c / 2]];
  return pts.map(([a, b]) => [O.lon + a! / kx, O.lat + b! / 111_320]);
}
const bat = (id: string, x: number, y: number, props: Record<string, unknown>) => ({
  type: 'Feature', id, properties: { cleabs: id, etat_de_l_objet: 'En service', ...props },
  geometry: { type: 'MultiPolygon', coordinates: [[carre(x, y, 10)]] },
});
const PARCELLE = [[{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }]];
const FC = { type: 'FeatureCollection', features: [
  bat('MESURE', 30, 0, { hauteur: 12.4 }),
  bat('ETAGES', -30, 20, { nombre_d_etages: 3 }),
  bat('RIEN', 0, -40, {}),
  bat('SUR', 0, 0, { hauteur: 7 }),
  bat('LOIN', 400, 0, { hauteur: 9 }),
  bat('PROJET', 50, 50, { etat_de_l_objet: 'En projet' }),
  { ...bat('ABRI', 60, -60, {}), properties: { cleabs: 'ABRI', construction_legere: true } },
] };

test('voisins en mètres locaux : hauteur mesurée, estimée, inconnue ; parcelle et hors rayon écartés', () => {
  const l = lireBatiments(FC, O, PARCELLE);
  const par = Object.fromEntries(l.batiments.map((b) => [b.id.split('#')[0], b]));
  assert.deepEqual(Object.keys(par).sort(), ['ETAGES', 'MESURE', 'RIEN']);
  assert.equal(par['MESURE']!.statut, 'mesuree');
  assert.equal(par['MESURE']!.hauteurM, 12.4);
  assert.equal(par['ETAGES']!.hauteurM, 10);
  assert.equal(par['RIEN']!.hauteurM, HAUTEUR_INCONNUE_M);
  assert.equal(l.surParcelle, 1);
  assert.equal(l.inconnues, 1);
  const c = par['MESURE']!.anneau;
  assert.equal(c.length, 4);
  assert.ok(Math.abs(c.reduce((s, p) => s + p.x, 0) / 4 - 30) < 0.01);
});

test('coordonnées reçues en lat,lon : remises en lon,lat', () => {
  const inverse = { features: [{ ...bat('INV', 30, 0, { hauteur: 5 }), geometry: { type: 'Polygon', coordinates: [carre(30, 0, 10).map(([a, b]) => [b, a])] } }] };
  const l = lireBatiments(inverse, O, PARCELLE);
  assert.equal(l.batiments.length, 1);
  assert.ok(Math.abs(l.batiments[0]!.anneau[0]!.x - 25) < 0.01);
});

test('routes : largeur mesurée, sinon largeur type ; tunnels écartés', () => {
  const ligne = (y: number) => [[O.lon - 50 / kx, O.lat + y / 111_320], [O.lon + 50 / kx, O.lat + y / 111_320]];
  const json = { features: [
    { properties: { nature: 'Route à 1 chaussée', largeur_de_chaussee: 7.5 }, geometry: { type: 'LineString', coordinates: ligne(-20) } },
    { properties: { nature: 'Route à 1 chaussée' }, geometry: { type: 'LineString', coordinates: ligne(30) } },
    { properties: { nature: 'Route à 1 chaussée', position_par_rapport_au_sol: '-1' }, geometry: { type: 'LineString', coordinates: ligne(40) } },
    { properties: { nature: 'Sentier' }, geometry: { type: 'LineString', coordinates: ligne(50) } },
  ] };
  const r = lireRoutes(json, O);
  assert.equal(r.routes.length, 2);
  assert.equal(r.routes[0]!.largeurM, 7.5);
  assert.equal(r.routes[1]!.largeurM, largeurType('Route à 1 chaussée'));
  assert.equal(r.supposees, 1);
});

test('URL WFS (BBOX lat,lon en URN) et WMS (CRS:84 lon,lat)', () => {
  const w = decodeURIComponent(urlWfs('BDTOPO_V3:batiment', O, 150));
  assert.match(w, /BBOX=43\.34\d+,-1\.62\d+,43\.34\d+,-1\.61\d+,urn:ogc:def:crs:EPSG::4326/);
  assert.match(urlOrtho(O, 150), /CRS=CRS:84&BBOX=-1\.62\d+,43\.34\d+,-1\.61\d+,43\.34\d+/);
  const p = versLocal(O.lon + 100 / kx, O.lat, O);
  assert.ok(Math.abs(p.x - 100) < 1e-6 && Math.abs(p.y) < 1e-9);
});

test('chargement : une couche en panne est dite, jamais inventée', async () => {
  const c = await chargerContexte(O, PARCELLE, async (url) => {
    if (url.includes('troncon')) throw new Error('hors ligne');
    return FC;
  });
  assert.equal(c.batiments.length, 3);
  assert.equal(c.routes.length, 0);
  assert.ok(c.notes.some((n) => /Routes non chargées/.test(n)));
  assert.ok(c.notes.some((n) => /existant\(s\) sur la parcelle/.test(n)));
  assert.ok(c.ortho && c.ortho.emprise[0] < -149 && c.ortho.emprise[2] > 149);
});
