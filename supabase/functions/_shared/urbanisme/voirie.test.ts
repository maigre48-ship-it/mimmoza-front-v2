// supabase/functions/_shared/urbanisme/voirie.test.ts — URBA-2 : façade sur rue et largeur de voie (géométries FICTIVES).
import * as na from 'node:assert/strict';
import { identifierVoirie } from './voirie.ts';
import { rectangle } from './fixtures/jeux.ts';

const LAT = 43.35, LON = -1.62;
const kx = 111_320 * Math.cos((LAT * Math.PI) / 180), ky = 110_574;
const ll = (x: number, y: number) => [LON + x / kx, LAT + y / ky];
// Parcelle 20 × 30 m (x vers l'est, y vers le nord). Rue au SUD, axe à y = −6 m, chaussée 6 m. Parcelle d'en face : y ≤ −12 m.
const parcelle = rectangle(LAT, LON, 20, 30);
const route = (y: number, props: Record<string, unknown> = {}) => ({ type: 'Feature', properties: { nature: 'Route à 1 chaussée', largeur_de_chaussee: 6, nom_voie_ban_gauche: 'Rue Fictive', ...props }, geometry: { type: 'LineString', coordinates: [ll(-30, y), ll(60, y)] } });
const enFace = { type: 'Feature', properties: { idu: '99999000AA0002' }, geometry: { type: 'Polygon', coordinates: [[ll(-10, -40), ll(40, -40), ll(40, -12), ll(-10, -12), ll(-10, -40)]] } };
const elle = { type: 'Feature', properties: { idu: '99999000AA0001' }, geometry: parcelle };

Deno.test('façade sud identifiée ; largeur entre alignements par la parcelle d’en face (12 m)', () => {
  const v = identifierVoirie({ geometrie: parcelle, troncons: { features: [route(-6)] }, voisines: { features: [enFace, elle] }, idu: '99999000AA0001' });
  na.equal(v.statut, 'identifiee'); na.equal(v.facades.length, 1);
  const f = v.facades[0];
  na.equal(f.arete, 0); na.equal(f.longueur_m, 20); na.equal(f.voie, 'Rue Fictive');
  na.equal(f.distance_axe_m, 6); na.equal(f.largeur_alignements_m, 12); na.equal(f.methode_largeur, 'alignement_oppose_cadastre');
  na.equal(v.principale, 0);
});

Deno.test('sans parcelle d’en face : chaussée BD TOPO, dite MINORANTE', () => {
  const v = identifierVoirie({ geometrie: parcelle, troncons: { features: [route(-6)] }, voisines: { features: [] } });
  na.equal(v.facades[0].methode_largeur, 'chaussee_bdtopo_minorante'); na.equal(v.facades[0].largeur_retenue_m, 6);
  na.ok(v.hypotheses.some((h) => /MINORE/.test(h)));
});

Deno.test('route trop loin, perpendiculaire, sentier ou souterraine → pas de façade ; pas de voirie → non vérifiée', () => {
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: { features: [route(-25)] } }).statut, 'non_identifiee');
  const perp = { type: 'Feature', properties: { nature: 'Route à 1 chaussée', largeur_de_chaussee: 6 }, geometry: { type: 'LineString', coordinates: [ll(10, -50), ll(10, -5)] } };
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: { features: [perp] } }).statut, 'non_identifiee');
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: { features: [route(-6, { nature: 'Sentier' })] } }).statut, 'non_identifiee');
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: { features: [route(-6, { position_par_rapport_au_sol: '-1' })] } }).statut, 'non_identifiee');
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: null }).statut, 'non_verifiee');
});

Deno.test('axe à l’intérieur de la parcelle (côté intérieur de l’arête) : jamais une façade', () => {
  na.equal(identifierVoirie({ geometrie: parcelle, troncons: { features: [route(4)] } }).facades.some((f) => f.arete === 0), false);
});
