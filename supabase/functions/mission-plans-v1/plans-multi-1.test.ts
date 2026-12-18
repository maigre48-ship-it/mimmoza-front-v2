// supabase/functions/mission-plans-v1/plans-multi-1.test.ts — PLANS-MULTI-1 (18/12/2026) : plans / chiffrage / DPGF
// d'une UNITÉ FONCIÈRE de 2 parcelles contiguës (fixture SYNTHÉTIQUE : un grand rectangle et une petite parcelle
// accolée, ni le cadastre réel ni les plans d'un promoteur). Aucun réseau, dépôt simulé.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import { traiterPlans } from './logique.ts';
import { RESERVE_PROPRIETAIRE_UF, produireLivrables, terrainReuni } from './production.ts';
import { calculerUniteFonciere } from '../_shared/mission-carte/unite-fonciere.ts';
import { dossierDepuisProposition } from '../../../src/lib/maquette3d-bim/dossierProposition.ts';
import { lirePropositionMission } from '../../../src/lib/maquette3d/convergence.ts';
import { ASSIETTE_ASCAIN } from '../../../src/lib/maquette3d/__fixtures__/convergence-3d/ascain.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const wgs = (pts: readonly (readonly [number, number])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const feature = (idu: string, pts: readonly (readonly [number, number])[]) => ({ type: 'Feature', properties: { idu }, geometry: { type: 'Polygon', coordinates: [wgs(pts)] } });

/** Grande parcelle 48 × 47,5 m (2 280 m²) et petite parcelle 6 × 11 m (66 m²) accolée sur 11 m de limite commune. */
const GRANDE: [number, number][] = [[0, 0], [48, 0], [48, 47.5], [0, 47.5]];
const PETITE: [number, number][] = [[48, 0], [54, 0], [54, 11], [48, 11]];
const PETITE_ECARTEE: [number, number][] = PETITE.map(([x, y]) => [x + 5, y]);
const PETITE_COIN: [number, number][] = [[48, 47.5], [54, 47.5], [54, 58.5], [48, 58.5]];

const proposition = (geo: unknown[], parcelles = ['64065000AI0002', '64065000AI0001'], o: Record<string, unknown> = {}) => ({
  version: 'm07-maquette/1', titre: `Proposition Mimmoza — Ascain, parcelles ${parcelles.join(' + ')}`, parcelles, commune: 'Ascain', code_insee: '64065',
  parcelles_geo: geo,
  regles: { hauteur_max_m: 7, point_mesure: 'egout', niveaux_max: null, emprise_sol_max_pct: 40, recul_voie_m: null, recul_limites_m: 3, pleine_terre_min_pct: 35, mixite_sociale_pct: null },
  programme: { nb_logements: 12, typologies: null, niveaux: null, nb_lls: null }, sources: [], ...o,
});
const DEUX = () => proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0001', PETITE)]);
const requete = (corps: unknown) => new Request('https://x/functions/v1/mission-plans-v1', { method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify(corps) });
const deps = () => {
  const depot = new Map<string, Uint8Array>();
  return { depot, estService: (r: Request) => r.headers.get('authorization') === 'Bearer cle', deposer: async (c: string, o: Uint8Array) => { depot.set(c, o); } };
};

test('terrainReuni : 2 parcelles contiguës → UN contour (limites communes retirées), le MÊME que calculerUniteFonciere de M03', () => {
  const t = terrainReuni(lirePropositionMission(DEUX())!);
  assert.ok(t.ok && t.terrain);
  if (!t.ok || !t.terrain) return;
  const u = calculerUniteFonciere([
    { idu: '64065000AI0002', contenance_m2: null, geometrie: DEUX().parcelles_geo[0].geometry as never },
    { idu: '64065000AI0001', contenance_m2: null, geometrie: DEUX().parcelles_geo[1].geometry as never },
  ]);
  assert.deepEqual(t.terrain.geo.geometry, u.geometrie, 'géométrie identique à celle de l’enveloppe d’urbanisme');
  assert.equal(t.terrain.geo.geometry.type, 'Polygon');
  assert.equal((t.terrain.geo.geometry.coordinates as number[][][]).length, 1, 'un seul anneau, sans trou');
  // 7 sommets (dont (48, 0), aligné, et (48, 11), posé sur la limite de la grande parcelle) + fermeture.
  assert.equal((t.terrain.geo.geometry.coordinates as number[][][])[0].length, 8);
  assert.equal(t.terrain.aire_contour_m2, 2346);
  assert.deepEqual(t.terrain.parcelles, ['64065000AI0002', '64065000AI0001']);
  assert.ok(t.terrain.constat.includes(RESERVE_PROPRIETAIRE_UF));
  // Une seule parcelle : rien à réunir (chemin d'avant).
  assert.deepEqual(terrainReuni({ parcelles: ['64065000AI0002'], parcelles_geo: [feature('64065000AI0002', GRANDE)] }), { ok: true, terrain: null });
});

test('2 parcelles contiguës : plans + chiffrage + DPGF produits (200) sur le contour réuni, réserve « même propriétaire » dans les constats et le classeur', async () => {
  const d = deps();
  const r = await traiterPlans(requete({ user_id: USER, proposition: DEUX(), livrables: ['plans', 'chiffrage', 'dpgf'], emis_le: '2026-12-18T10:00:00.000Z' }), d);
  assert.equal(r.status, 200);
  const j = await r.json() as { ok: true; resultat: { chiffrage: { total_ht: number; corps_etat: { montant_ht: number }[] }; bilan: { surface_parcelle_m2: number; logements: number }; fichiers: { nom: string }[]; constats: string[]; unite_fonciere: { parcelles: string[]; aire_contour_m2: number; reserve: string } } };
  assert.deepEqual(j.resultat.fichiers.map((f) => f.nom).filter((n) => !n.startsWith('plan-R')), ['plans-de-principe.pdf', 'plan-de-masse.svg', 'dpgf.xlsx']);
  assert.ok(j.resultat.fichiers.some((f) => f.nom === 'plan-RDC.svg'));
  assert.ok(Math.abs(j.resultat.bilan.surface_parcelle_m2 - 2346) < 1, `terrain dessiné = union (${j.resultat.bilan.surface_parcelle_m2} m²)`);
  assert.ok(j.resultat.chiffrage.total_ht > 0);
  const somme = j.resultat.chiffrage.corps_etat.reduce((s, l) => s + Math.round(l.montant_ht * 100), 0);
  assert.equal(somme, Math.round(j.resultat.chiffrage.total_ht * 100), 'Σ lots = total au centime');
  assert.match(j.resultat.constats[0], /^Terrain : unité foncière de 2 parcelles contiguës \(64065000AI0002 \+ 64065000AI0001\)/);
  assert.ok(j.resultat.constats[0].includes('Mimmoza ne le vérifie pas — à valider par un professionnel'));
  assert.deepEqual(j.resultat.unite_fonciere, { parcelles: ['64065000AI0002', '64065000AI0001'], aire_contour_m2: 2346, reserve: RESERVE_PROPRIETAIRE_UF });
  const xlsx = new TextDecoder().decode([...d.depot].find(([c]) => c.endsWith('/dpgf.xlsx'))![1]);
  assert.ok(xlsx.includes('même propriétaire'), 'réserve dans l’onglet « Constats » du classeur');
  // Déterministe ; et identique au dossier du site dessiné avec le même contour réuni.
  const p = lirePropositionMission(DEUX())!;
  const t = terrainReuni(p);
  assert.ok(t.ok && t.terrain);
  const site = dossierDepuisProposition(p, { emisLe: '2026-12-18', reunir: () => (t.ok && t.terrain ? t.terrain.geo : null) });
  assert.ok(site.ok);
  if (site.ok) assert.equal(site.dossier.chiffrage.total_ht, j.resultat.chiffrage.total_ht);
});

test('même terrain que la maquette ouverte sur /maquette-3d (réunion turf du site) : même dessin, même total au centime', async () => {
  let unirParcelles: typeof import('../../../src/lib/maquette3d/unionParcelles.ts').unirParcelles;
  try {
    ({ unirParcelles } = await import('../../../src/lib/maquette3d/unionParcelles.ts'));
  } catch (e) {
    console.log('[plans-multi-1] réunion turf du site non chargeable ici :', e instanceof Error ? e.message : e);
    return;
  }
  const p = lirePropositionMission(DEUX())!;
  const u = unirParcelles(p.parcelles_geo.map((g, i) => ({ libelle: `partie ${i + 1}`, geo: g as never })));
  assert.ok(u.geo);
  const site = dossierDepuisProposition(p, { emisLe: '2026-12-18', reunir: () => u.geo });
  const serveur = produireLivrables({ proposition: DEUX(), livrables: ['chiffrage'], emisLe: '2026-12-18' });
  assert.ok(site.ok && serveur.ok);
  if (!site.ok || !serveur.ok) return;
  assert.ok(Math.abs(site.dossier.bilan.surface_parcelle_m2 - serveur.production.bilan.surface_parcelle_m2) < 0.5, 'même surface de terrain');
  assert.equal(serveur.production.bilan.logements, site.dossier.bilan.logements_places);
  assert.equal(serveur.production.chiffrage.total_ht, site.dossier.chiffrage.total_ht, 'même total au centime que la maquette du site');
});

test('refus motivés (422, rien déposé) : parcelles NON contiguës, contact par un seul coin, contour manquant', async () => {
  const raison = async (prop: unknown) => {
    const d = deps();
    const r = await traiterPlans(requete({ user_id: USER, proposition: prop, livrables: ['plans', 'chiffrage', 'dpgf'], emis_le: '2026-12-18' }), d);
    assert.equal(r.status, 422);
    assert.equal(d.depot.size, 0);
    return ((await r.json()) as { raison: string }).raison;
  };
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0001', PETITE_ECARTEE)])),
    /^plusieurs parcelles NON contiguës d’après les contours du cadastre \(64065000AI0002 \| 64065000AI0001, 5 m au plus près\) : pas d’unité foncière d’un seul tenant, plans et DPGF non produits$/);
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0001', PETITE_COIN)])), /^plusieurs parcelles NON contiguës/);
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE)])), /^plusieurs parcelles : 2 parcelle\(s\) désignée\(s\) mais 1 contour\(s\) cadastral\(aux\) reçu\(s\)/);
  // Le même contour deux fois, ou un contour d'une autre parcelle : pas de réunion.
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0002', GRANDE)])), /^plusieurs parcelles : les contours reçus ne correspondent pas une à une aux parcelles désignées/);
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0009', PETITE)])), /^plusieurs parcelles : les contours reçus ne correspondent pas une à une/);
  // Deux parcelles superposées (contours identiques) : elles « se touchent » mais aucun contour unique cohérent.
  assert.match(await raison(proposition([feature('64065000AI0002', GRANDE), feature('64065000AI0001', GRANDE)])), /^plusieurs parcelles : elles se touchent, mais leurs contours ne se raccordent pas en un contour unique/);
});

test('une seule parcelle : sortie STRICTEMENT celle d’avant (Ascain 1 599 341,19 € HT, aucun champ unite_fonciere, constats inchangés)', () => {
  const anneau = [...ASSIETTE_ASCAIN, ASSIETTE_ASCAIN[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
  const p1 = proposition([{ type: 'Feature', properties: { idu: '64065000AI0002' }, geometry: { type: 'Polygon', coordinates: [anneau] } }], ['64065000AI0002']);
  const r = produireLivrables({ proposition: p1, livrables: ['chiffrage'], emisLe: '2026-12-17' });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.production.chiffrage.total_ht, 1_599_341.19);
  assert.equal('unite_fonciere' in r.production, false);
  assert.ok(!r.production.constats.some((c) => c.startsWith('Terrain : unité foncière')));
  const d = dossierDepuisProposition(lirePropositionMission(p1)!, { emisLe: '2026-12-17' });
  assert.ok(d.ok);
  if (d.ok) assert.deepEqual(r.production.constats, d.dossier.constats.map((c) => c.replace(/\s*\(le Studio [^)]*\)/g, '').replace(/\bStudio\b/g, 'moteur 3D')));
});
