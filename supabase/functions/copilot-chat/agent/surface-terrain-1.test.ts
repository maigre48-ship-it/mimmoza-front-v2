// supabase/functions/copilot-chat/agent/surface-terrain-1.test.ts — SURFACE-TERRAIN-1 : UNE surface du terrain pour la
// mission (celle de M03, contenance cadastrale) dans la notice PC4 et le plan de masse PC2 de M19.
// Ascain SYNTHÉTIQUE (fixtures uniquement, aucun plan réel) ; mission-plans-v1 appelé EN MÉMOIRE, aucun réseau.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import type { ContexteExecution, ResultatModule } from '../../_shared/mission-carte/execution.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { produireLivrables } from '../../mission-plans-v1/production.ts';
import { preparerPiecesPermis, type EntreePiecesPermis } from '../../_shared/permis/piecesPermis.ts';
import { propositionEssai, USER_ESSAI } from '../../_shared/permis/__fixtures__/propositionEssai.ts';
import {
  INTERRUPTEUR_SURFACE_TERRAIN_UNIQUE, lireSurfaceReference, noteSurfaceMesuree, surfaceReferenceDeMission, surfaceTerrainUniqueActif,
} from '../../_shared/urbanisme/surfaceTerrain.ts';
import { executeurM19, executeursPermis, INTERRUPTEUR_MISSION_M10, INTERRUPTEUR_MISSION_M19, type ProduireComplements } from './mission-m10-m19.ts';

// ── Ascain synthétique : unité foncière de 2 parcelles, contour réuni ≈ 2 490 m², contenances 2 290 + 58 = 2 348 m² ──
const IDUS = ['64065000AI0002', '64065000AI0001'];
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const wgs = (pts: readonly (readonly [number, number])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
const feature = (idu: string, pts: readonly (readonly [number, number])[]) => ({ type: 'Feature', properties: { idu }, geometry: { type: 'Polygon', coordinates: [wgs(pts)] } });
const GRANDE: [number, number][] = [[0, 0], [48, 0], [48, 50.75], [0, 50.75]]; // 2 436 m²
const PETITE: [number, number][] = [[48, 0], [54, 0], [54, 9], [48, 9]]; // 54 m²
const ASCAIN_UF = () => propositionEssai({ titre: `Proposition Mimmoza — Ascain, parcelles ${IDUS.join(' + ')}`, parcelles: IDUS, parcelles_geo: [feature(IDUS[0], GRANDE), feature(IDUS[1], PETITE)] });
const M01_UF = { idu: IDUS[0], contenance_m2: 2290, unite_fonciere: { parcelles: [{ idu: IDUS[0], contenance_m2: 2290 }, { idu: IDUS[1], contenance_m2: 58 }], reference: IDUS[0], verdict: 'un_seul_tenant', union_faite: true, surface_totale_m2: 2348, aire_contours_m2: 2490 } };
const M03_UF = { zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939, surface_terrain_m2: 2348, unite_fonciere: { appliquee: true, motif: null, parcelles: IDUS, zones: [] } };
const REF = { m2: 2348, source: 'somme des contenances cadastrales des 2 parcelles', contenance: true } as const;

const env = (liste: string) => (k: string) => (k === 'COPILOT_INTERRUPTEURS' ? liste : undefined);

test('interrupteur : éteint par défaut, « actif » seulement (secret individuel ou liste COPILOT_INTERRUPTEURS)', () => {
  assert.equal(INTERRUPTEUR_SURFACE_TERRAIN_UNIQUE, 'COPILOT_SURFACE_TERRAIN_UNIQUE');
  assert.equal(surfaceTerrainUniqueActif(() => undefined), false);
  assert.equal(surfaceTerrainUniqueActif(env('COPILOT_SURFACE_TERRAIN_UNIQUE')), true);
  assert.equal(surfaceTerrainUniqueActif(env('COPILOT_SURFACE_TERRAIN_UNIQUE=oui')), false);
  assert.equal(surfaceTerrainUniqueActif((k) => (k === 'COPILOT_SURFACE_TERRAIN_UNIQUE' ? 'actif' : undefined)), true);
});

test('surface de référence = celle de M03, nommée d’après M01 (contenance, somme des contenances, sinon « retenue par M03 »)', () => {
  assert.deepEqual(surfaceReferenceDeMission(M03_UF, M01_UF), REF);
  assert.deepEqual(surfaceReferenceDeMission({ surface_terrain_m2: 2349 }, { contenance_m2: 2349 }), { m2: 2349, source: 'contenance cadastrale', contenance: true });
  // M03 a dû se rabattre sur l'aire du contour (contenance non publiée) : jamais appelée « contenance ».
  assert.deepEqual(surfaceReferenceDeMission({ surface_terrain_m2: 2490 }, { contenance_m2: null }), { m2: 2490, source: 'surface retenue par la synthèse d’urbanisme (M03)', contenance: false });
  assert.deepEqual(surfaceReferenceDeMission({ ...M03_UF, unite_fonciere: { appliquee: false } }, M01_UF)?.contenance, false, 'unité non appliquée par M03');
  assert.equal(surfaceReferenceDeMission({ surface_terrain_m2: null }, M01_UF), null);
  assert.equal(surfaceReferenceDeMission({}, {}), null);
  // Lecture sans confiance côté mission-plans-v1.
  assert.deepEqual(lireSurfaceReference(REF), REF);
  for (const x of [null, 'x', { m2: -1, source: 's' }, { m2: 2348 }, { m2: Number.NaN, source: 's' }, { m2: 2348, source: '  ' }]) assert.equal(lireSurfaceReference(x), null);
  assert.equal(lireSurfaceReference({ m2: 2348, source: 's', contenance: 'oui' })?.contenance, false);
  // Note : seulement au-delà de 2 % d'écart.
  assert.equal(noteSurfaceMesuree(REF, 2490), 'surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale');
  assert.equal(noteSurfaceMesuree(REF, 2390), null, '1,8 % : pas de note');
  assert.equal(noteSurfaceMesuree(REF, 2302), null, '2,0 % (en dessous) : pas de note');
  assert.equal(noteSurfaceMesuree(REF, 2400), 'surface mesurée sur le plan : 2 400 m², écart de 2,2 % avec la contenance cadastrale');
  assert.equal(noteSurfaceMesuree(REF, null), null);
  assert.match(noteSurfaceMesuree({ ...REF, contenance: false }, 2600)!, /avec la surface de référence$/);
});

// ── Notice PC4 (pure) : le cas de la mission du 28/12, chiffres reproduits sur fixture ──
const entree = (o: Partial<EntreePiecesPermis> = {}): EntreePiecesPermis => ({
  titre: 'Essai', commune: 'Ascain', parcelles: IDUS,
  bilan: { logements: 12, niveaux: 2, hauteur_egout_m: 5.4, emprise_m2: 605, emprise_pct: 24.3, surface_parcelle_m2: 2490, sdp_approchee_m2: 1095, shab_m2: 855, recul_min_mesure_m: 5.82 },
  urbanisme: { zone: 'UC', hauteur_max_m: 7, emprise_max_m2: 939, regle_emprise: { pct: 40, m2: 939, reference: null } },
  situations: { abords_mh: 'non_constate', site: 'non_constate', spr: 'non_constate', ppr: 'non_constate' },
  pmr: null, perspective: false, ...o,
});
const notice = (e: EntreePiecesPermis) => Object.fromEntries(preparerPiecesPermis(e).notice.map((l) => [l.libelle, l]));

test('notice PC4 allumée : 605 m² = 25,8 % des 2 348 m² (contenance), même surface que les 40 % de M03, note d’écart une fois', () => {
  assert.equal(Math.round((605 / 2348) * 1000) / 10, 25.8, 'vérification du chiffre');
  assert.equal(Math.floor(0.4 * 2348), 939, 'les 939 m² de M03 sont bien 40 % de 2 348 m²');
  const n = notice(entree({ surface_reference: REF }));
  assert.equal(n['Terrain'].valeur, 'unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 348 m² (somme des contenances cadastrales des 2 parcelles), surface de référence de toute la mission ; surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale');
  assert.equal(n['Terrain'].source, 'M01 / M03 (cadastre)');
  assert.equal(n['Emprise au sol'].valeur, '605 m² (25,8 % des 2 348 m² du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² — c’est aussi le plafond retenu par Mimmoza');
  const tout = preparerPiecesPermis(entree({ surface_reference: REF })).notice.map((l) => l.valeur).join(' | ');
  assert.equal(tout.match(/2 490/g)?.length, 1, 'la surface mesurée n’est dite qu’une fois');
  assert.ok(!/24,3/.test(tout), 'plus de % calculé sur le contour');
  // Écart ≤ 2 % : aucune note.
  assert.ok(!/mesurée sur le plan/.test(notice(entree({ surface_reference: REF, bilan: { ...entree().bilan, surface_parcelle_m2: 2350 } }))['Terrain'].valeur));
});

test('notice PC4 éteinte (aucune surface transmise) : lignes d’avant, à l’identique', () => {
  const n = notice(entree());
  assert.equal(n['Terrain'].valeur, 'unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 490 m² mesurés sur le contour cadastral');
  assert.equal(n['Terrain'].source, 'M01 / cadastre');
  assert.equal(n['Emprise au sol'].valeur, '605 m² (24,3 % du terrain) ; règle lue au PLU : 40 % du terrain, soit 939 m² — c’est aussi le plafond retenu par Mimmoza');
  assert.deepEqual(preparerPiecesPermis(entree()), preparerPiecesPermis(entree({ surface_reference: null })));
});

// ── Chaîne complète : M19 (copilot-chat) → mission-plans-v1 en mémoire ──
const requetes: Record<string, unknown>[] = [];
const depot = new Map<string, Uint8Array>();
const enMemoire: ProduireComplements = async (d) => {
  const corps = { user_id: d.userId, proposition: d.proposition, livrables: d.livrables, emis_le: d.emisLe, ...(d.permis ? { permis: d.permis } : {}) };
  requetes.push(corps);
  const r = await traiterPlans(new Request('https://x/functions/v1/mission-plans-v1', { method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify(corps) }),
    { estService: () => true, deposer: async (c, o) => { depot.set(c, o); } });
  const j = await r.json() as { ok: boolean; resultat?: unknown; raison?: string };
  return j.ok ? { ok: true, resultat: j.resultat } : { ok: false, raison: j.raison ?? '?' };
};
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }] as never, artefacts: ['fictif'], donnees });
function ctx(proposition: Record<string, unknown>, m01: Record<string, unknown>, m03: Record<string, unknown>): ContexteExecution {
  const p0 = produireLivrables({ proposition, livrables: ['plans'], emisLe: '2026-12-28' });
  if (!p0.ok) throw new Error(p0.raison);
  const l = new Map<CodeModule, ResultatModule>([
    ['M01', livre(m01)], ['M03', livre(m03)], ['M07', livre({ maquette_3d: { proposition } })],
    ['M08', livre({ plans: { travail_id: `maquette:${p0.production.empreinte}`, planches: 3, source: 'maquette_proposee' } })], ['M10', livre({ pmr: {} })],
  ]);
  return { ligne: {} as never, livres: l, montrerPartiel: async () => undefined };
}
const OPT = { userId: USER_ESSAI, produire: enMemoire, horloge: () => Date.UTC(2026, 11, 28, 10) };
const md = (r: ResultatModule) => r.blocs.filter((b) => b.type === 'texte').map((b) => (b as { markdown: string }).markdown).join('\n');

test('M19 Ascain (unité de 2 parcelles) allumé : la surface de M03 est transmise, notice et plan de masse sur 2 348 m², note d’écart', async () => {
  requetes.length = 0;
  const c = ctx(ASCAIN_UF(), M01_UF, M03_UF);
  const r = await executeurM19({ ...OPT, surfaceUnique: true })(c);
  assert.deepEqual((requetes[0].permis as Record<string, unknown>).surface_terrain, REF);
  const texte = md(r);
  const terrain = /- Terrain : (.*)/.exec(texte)![1];
  const emprise = /- Emprise au sol : (.*)/.exec(texte)![1];
  // Fixture calée sur la mission du 28/12 : contour réuni 2 490 m², emprise dessinée 605 m² (24,3 % avant).
  assert.equal(terrain, 'unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 348 m² (somme des contenances cadastrales des 2 parcelles), surface de référence de toute la mission ; surface mesurée sur le plan : 2 490 m², écart de 6 % avec la contenance cadastrale');
  assert.equal(emprise, '605 m² (25,8 % des 2 348 m² du terrain) ; plafond calculé par Mimmoza : 939 m² (synthèse d’urbanisme, règles combinées) ; valeur calculée, ce n’est pas la règle écrite du PLU');
  assert.equal(texte.match(/mesurée sur le plan/g)?.length, 1, 'note d’écart une seule fois');
  // Plan de masse PC2 du PDF : redessiné sur la surface de référence.
  const fichiers = [...depot.entries()].filter(([k]) => k.endsWith('pieces-preparatoires-permis.pdf'));
  assert.ok(fichiers.length >= 1);
});

test('M19 éteint : aucune surface transmise, requête et PDF d’avant (identiques à l’octet à un appel sans le champ)', async () => {
  requetes.length = 0; depot.clear();
  const c = ctx(ASCAIN_UF(), M01_UF, M03_UF);
  // Interrupteur lu par executeursPermis : liste sans COPILOT_SURFACE_TERRAIN_UNIQUE → éteint.
  const PLANS = 'COPILOT_M07_MAQUETTE, COPILOT_MAQUETTE_3D, COPILOT_MISSION_M08, COPILOT_MISSION_PLANS_MAQUETTE';
  const eteint = executeursPermis(env(`${PLANS}, ${INTERRUPTEUR_MISSION_M10}, ${INTERRUPTEUR_MISSION_M19}`), OPT);
  const r0 = await eteint.M19!(c);
  assert.equal('surface_terrain' in (requetes[0].permis as Record<string, unknown>), false);
  const pdf0 = [...depot.values()].at(-1)!;
  const texte0 = md(r0);
  assert.match(texte0, /- Terrain : unité foncière de 2 parcelles 64065000AI0002, 64065000AI0001 à Ascain — 2 490 m² mesurés sur le contour cadastral\n/);
  assert.match(texte0, /- Emprise au sol : 605 m² \(24,3 % du terrain\) ; /);
  assert.ok(!/surface de référence/.test(texte0));
  // Même appel par l'exécutant direct sans option : mêmes octets.
  depot.clear();
  const r1 = await executeurM19(OPT)(c);
  assert.equal(md(r1), texte0);
  assert.deepEqual([...depot.values()].at(-1), pdf0);
  // Allumé par la liste : le champ part.
  requetes.length = 0;
  const allume = executeursPermis(env(`${PLANS}, ${INTERRUPTEUR_MISSION_M10}, ${INTERRUPTEUR_MISSION_M19}, ${INTERRUPTEUR_SURFACE_TERRAIN_UNIQUE}`), OPT);
  await allume.M19!(c);
  assert.deepEqual((requetes[0].permis as Record<string, unknown>).surface_terrain, REF);
});

test('mission-plans-v1 : plan de masse PC2 du dossier sur la surface de référence ; champ absent ou illisible → PDF d’avant', async () => {
  const corps = (permis: Record<string, unknown>) => ({ user_id: USER_ESSAI, proposition: ASCAIN_UF(), livrables: ['permis'], emis_le: '2026-12-28T10:00:00.000Z', permis: { zone: 'UC', emprise_max_m2: 939, ...permis } });
  const appel = async (permis: Record<string, unknown>) => {
    const dep = new Map<string, Uint8Array>();
    const r = await traiterPlans(new Request('https://x/functions/v1/mission-plans-v1', { method: 'POST', headers: { authorization: 'Bearer cle' }, body: JSON.stringify(corps(permis)) }),
      { estService: () => true, deposer: async (c, o) => { dep.set(c, o); } });
    const j = await r.json() as { ok: boolean; resultat: { permis: { notice: { libelle: string; valeur: string }[] } } };
    assert.equal(j.ok, true);
    return { notice: j.resultat.permis.notice, pdf: [...dep.values()][0] };
  };
  const avant = await appel({});
  const illisible = await appel({ surface_terrain: { m2: 'beaucoup', source: 'x' } });
  assert.deepEqual(illisible.pdf, avant.pdf, 'champ illisible : ignoré, PDF identique');
  const apres = await appel({ surface_terrain: REF });
  assert.notDeepEqual(apres.pdf, avant.pdf);
  assert.match(apres.notice.find((l) => l.libelle === 'Terrain')!.valeur, /2 348 m² \(somme des contenances/);
  // Le cartouche du plan de masse (SVG de la planche) porte la même surface : vérifié sur la planche elle-même.
  const { planMasseSvg } = await import('../../../../src/lib/maquette3d-bim/plancheSvg.ts');
  const { dossierDepuisProposition } = await import('../../../../src/lib/maquette3d-bim/dossierProposition.ts');
  const { lirePropositionMission } = await import('../../../../src/lib/maquette3d/convergence.ts');
  const { terrainReuni } = await import('../../mission-plans-v1/production.ts');
  const p = lirePropositionMission(ASCAIN_UF())!;
  const t = terrainReuni(p);
  assert.ok(t.ok && t.terrain);
  const geo = t.terrain.geo;
  const d = dossierDepuisProposition(p, { emisLe: '2026-12-28', reunir: () => geo });
  assert.ok(d.ok);
  const masse = planMasseSvg(d.dossier.maquette, { titre: p.titre, date: '2026-12-28', terrainReference: { m2: 2348, libelle: 'contenance cadastrale', note: noteSurfaceMesuree(REF, d.dossier.bilan.surface_parcelle_m2) } }).svg;
  assert.match(masse, /Terrain 2348,0 m² \(contenance cadastrale\) ; emprise des bâtiments [\d,]+ m² \([\d,]+ % du terrain\)/);
  assert.match(masse, /Surface mesurée sur le plan : 2 4\d\d m², écart de 6(,\d)? % avec la contenance cadastrale/);
  assert.equal(planMasseSvg(d.dossier.maquette, { titre: p.titre, date: '2026-12-28' }).svg, d.dossier.planches.find((x) => x.libelle === 'Plan de masse')!.svg, 'sans option : planche de M08 à l’octet');
});
