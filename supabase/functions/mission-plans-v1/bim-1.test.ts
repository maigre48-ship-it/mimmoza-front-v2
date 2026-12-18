// supabase/functions/mission-plans-v1/bim-1.test.ts — M09-M11-BIM-1 : livrables `ifc` (M09) et `structure` (M11) de
// mission-plans-v1, derrière COPILOT_MISSION_M09_IFC / COPILOT_MISSION_M11_STRUCTURE (éteints : refusés comme avant).
// Aucun réseau, dépôt simulé. Assiette d'Ascain = fixture CONVERGENCE-3D (synthétique).
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { INTERRUPTEUR_M09_IFC, INTERRUPTEUR_M11_STRUCTURE, traiterPlans, type DependancesPlans } from './logique.ts';
import { produireLivrables } from './production.ts';
import { controlerIfc } from '../../../src/lib/maquette3d-bim/ifcControle.ts';
import { ASSIETTE_ASCAIN } from '../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const proposition = {
  version: 'm07-maquette/1', titre: 'Proposition Mimmoza — Ascain, parcelle 64065000AI0002', parcelles: ['64065000AI0002'], commune: 'Ascain', code_insee: '64065',
  parcelles_geo: [{ type: 'Feature', properties: { idu: '64065000AI0002' }, geometry: { type: 'Polygon', coordinates: [anneau] } }],
  regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
  programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [],
};
const EMIS = '2026-12-18T10:00:00.000Z';
const requete = (livrables: string[]) => new Request('https://x/functions/v1/mission-plans-v1', {
  method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify({ user_id: USER, proposition, livrables, emis_le: EMIS }),
});
function deps(lire: (k: string) => string | undefined): DependancesPlans & { depot: Map<string, { octets: Uint8Array; mime: string }> } {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  return { depot, lire, estService: (r) => r.headers.get('authorization') === 'Bearer cle', deposer: async (c, o, m) => { depot.set(c, { octets: o, mime: m }); } };
}
const ETEINT = () => undefined;
const ALLUME = (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? `${INTERRUPTEUR_M09_IFC}, ${INTERRUPTEUR_M11_STRUCTURE}` : undefined);

test('éteints (ou valeur ≠ « actif ») : `ifc` et `structure` refusés comme avant (« livrables absents »), rien déposé', async () => {
  for (const lire of [ETEINT, (k: string) => (k === INTERRUPTEUR_M09_IFC || k === INTERRUPTEUR_M11_STRUCTURE ? 'oui' : undefined)]) {
    const d = deps(lire);
    const r = await traiterPlans(requete(['ifc', 'structure']), d);
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { ok: false, raison: 'livrables absents' });
    assert.equal(d.depot.size, 0);
  }
});

test('éteints : les livrables d’avant sont produits à l’identique (sans champ ifc ni structure)', async () => {
  const a = await (await traiterPlans(requete(['chiffrage', 'dpgf']), deps(ETEINT))).json() as Record<string, any>;
  const b = await (await traiterPlans(requete(['chiffrage', 'dpgf', 'ifc', 'structure']), deps(ETEINT))).json() as Record<string, any>;
  delete a.resultat.duree_ms; delete b.resultat.duree_ms;
  assert.deepEqual(b, a);
  assert.equal(a.resultat.ifc, undefined);
  assert.equal(a.resultat.structure, undefined);
});

test('M09 allumé : IFC 4 déposé (application/x-step) au dossier de la maquette, contrôle passé, chiffrage d’Ascain INCHANGÉ', async () => {
  const d = deps(ALLUME);
  const r = await traiterPlans(requete(['ifc']), d);
  assert.equal(r.status, 200);
  const j = await r.json() as { ok: true; resultat: Record<string, any> };
  const f = j.resultat.fichiers as { livrable: string; nature: string; chemin: string; octets: number; sha256: string }[];
  assert.equal(f.length, 1);
  assert.equal(f[0].livrable, 'ifc');
  assert.equal(f[0].nature, 'ifc');
  assert.match(f[0].chemin, new RegExp(`^${USER}/missions/plans-maquette/fnv1a32-[0-9a-f]+/maquette-bim\\.ifc$`));
  const dep = d.depot.get(f[0].chemin)!;
  assert.equal(dep.mime, 'application/x-step');
  assert.equal(dep.octets.length, f[0].octets);
  const c = controlerIfc(new TextDecoder().decode(dep.octets));
  assert.equal(c.valide, true);
  assert.equal(j.resultat.ifc.valide, true);
  assert.equal(j.resultat.ifc.schema, 'IFC4');
  assert.equal(j.resultat.ifc.entites, c.entites);
  assert.equal(j.resultat.ifc.logements, 12);
  assert.equal(j.resultat.ifc.niveaux, 2);
  assert.match(j.resultat.ifc.reserve, /LOD 200, à reprendre par un BET \/ architecte/);
  // Le total de chiffrage d'Ascain ne bouge pas.
  assert.equal(j.resultat.chiffrage.total_ht, 1_599_341.19);
  // Même maquette → même fichier à l'octet (même empreinte sha256).
  const d2 = deps(ALLUME);
  const j2 = await (await traiterPlans(requete(['ifc']), d2)).json() as { resultat: Record<string, any> };
  assert.equal(j2.resultat.fichiers[0].sha256, f[0].sha256);
});

test('M11 allumé : prédimensionnement rendu sans fichier, hypothèses sourcées, chiffrage inchangé', async () => {
  const d = deps(ALLUME);
  const j = await (await traiterPlans(requete(['structure']), d)).json() as { ok: true; resultat: Record<string, any> };
  assert.equal(j.ok, true);
  assert.equal(d.depot.size, 0);
  assert.deepEqual(j.resultat.fichiers, []);
  const s = j.resultat.structure;
  assert.equal(s.version, 'predim-structure/1');
  assert.deepEqual(s.batiments.map((b: any) => b.nom), ['Bâtiment A', 'Bâtiment B', 'Bâtiment C']);
  assert.ok(s.batiments.every((b: any) => b.dalle_m >= 0.2 && b.fondation.lineique_els_kn_m > 0 && b.charges.length === 2));
  assert.match(s.mention, /bureau d'études structure/);
  assert.equal(j.resultat.chiffrage.total_ht, 1_599_341.19);
});

test('production directe : livrables d’avant inchangés quand ifc / structure ne sont pas demandés', () => {
  const a = produireLivrables({ proposition, livrables: ['chiffrage'], emisLe: EMIS });
  assert.ok(a.ok);
  assert.equal(a.production.ifc, undefined);
  assert.equal(a.production.structure, undefined);
  assert.equal(a.production.chiffrage.total_ht, 1_599_341.19);
});
