// supabase/functions/_shared/permis/__fixtures__/propositionEssai.ts — M10-M19-PERMIS-1 : proposition M07 SYNTHÉTIQUE
// (même assiette d'essai que mission-plans-v1/logique.test.ts ; aucun plan réel). R+1, 12 logements.
import { ASSIETTE_ASCAIN } from '../../../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);

export const USER_ESSAI = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';

export function propositionEssai(o: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 'm07-maquette/1', titre: 'Proposition Mimmoza — essai', parcelles: ['64065000AI0002'], commune: 'Ascain', code_insee: '64065',
    parcelles_geo: [{ type: 'Feature', properties: { idu: '64065000AI0002' }, geometry: { type: 'Polygon', coordinates: [anneau] } }],
    regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
    programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [], ...o,
  };
}
