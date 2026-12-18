// supabase/functions/copilot-chat/agent/plans-multi-1.test.ts
// PLANS-MULTI-1 (18/12/2026) — M08 / M12a / M12b sur une UNITÉ FONCIÈRE de 2 parcelles contiguës (cas de la mission
// 911ef322 d'Ascain, reproduit sur une fixture SYNTHÉTIQUE : grand rectangle + petite parcelle accolée). mission-plans-v1
// appelée EN PROCESSUS (traitement HTTP réel, dépôt en mémoire). Aucun réseau : cadastre simulé, sorties FICTIVES.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --import ./scripts/crochets-tests.mjs --test <ce fichier>
import assert from 'node:assert/strict';
import test from 'node:test';
import type { CodeModule } from '../../_shared/billing/catalogue.ts';
import { validerBloc } from '../../_shared/conversation/blocs.ts';
import { PanneModule, type ContexteExecution, type ResultatModule } from '../../_shared/mission-carte/execution.ts';
import type { Chercher } from '../../_shared/mission-carte/parcelle-cadastrale.ts';
import { VERSION_CHIFFRES } from '../../_shared/urbanisme/chiffres.ts';
import { traiterPlans } from '../../mission-plans-v1/logique.ts';
import { produireLivrables } from '../../mission-plans-v1/production.ts';
import { executeurM07Maquette } from './mission-m07-maquette.ts';
import { RESERVE_PROPRIETAIRE_PLANS, executeursPlansMaquette, noteUnitePlans, produirePlansDistant, refusUnitePlans } from './mission-plans-maquette.ts';

const USER = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e';
const GRANDE_IDU = '64065000AI0002', PETITE_IDU = '64065000AI0001';
const T0 = Date.UTC(2026, 11, 18, 10, 0, 0);
const lon0 = -1.58, lat0 = 43.31, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
const wgs = (pts: readonly (readonly [number, number])[]) => [...pts, pts[0]].map(([x, y]) => [lon0 + x / kx, lat0 + y / ky]);
/** Grande parcelle 48 × 47,5 m (2 280 m²) et petite parcelle 6 × 11 m (66 m²) accolée : 2 346 m² d'un seul tenant. */
const CONTOURS: Record<string, { pts: [number, number][]; contenance: number }> = {
  '0002': { pts: [[0, 0], [48, 0], [48, 47.5], [0, 47.5]], contenance: 2280 },
  '0001': { pts: [[48, 0], [54, 0], [54, 11], [48, 11]], contenance: 66 },
};

/** Cadastre simulé : la parcelle demandée (numéro lu dans l'adresse de l'API Carto). */
const cadastre: Chercher = (async (url: string) => {
  const n = new URL(url).searchParams.get('numero')!.padStart(4, '0');
  const c = CONTOURS[n];
  return { ok: true, status: 200, json: async () => ({ features: c ? [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [wgs(c.pts)] }, properties: { idu: `64065000AI${n}`, nom_com: 'Ascain', contenance: c.contenance, section: 'AI', numero: n } }] : [] }) };
}) as Chercher;

const SRC = { document: 'PLU (fictif)', article: 'UC 10', page: 1, extrait: 'fictif', lien: null };
const CHIFFRES = {
  version: VERSION_CHIFFRES, mention: 'fictif', non_chiffres: [],
  hauteur_max_m: { valeur: 7, source: SRC, origine: 'regle_extraite', reserves: [], reference: 'egout', mesure_citee: '7 m à l’égout' },
  niveaux_max: null, emprise_max_pct: { valeur: 40, source: SRC, origine: 'regle_extraite', reserves: [] }, recul_voie_m: null,
  recul_limites_m: { valeur: 3, type: 'fixe', formule: null, prospect: null, mesure: null, source: SRC, origine: 'regle_extraite', reserves: [] },
  cos: null, pleine_terre_pct: { valeur: 35, source: SRC, origine: 'regle_extraite', reserves: [] },
};
const livre = (donnees: Record<string, unknown>): ResultatModule => ({ blocs: [{ type: 'texte', markdown: 'fictif', resume: 'fictif' }], artefacts: ['fictif'], donnees });
const ctx = (livres: Map<CodeModule, ResultatModule>): ContexteExecution => ({ ligne: {} as never, livres, montrerPartiel: async () => undefined });

/** Mission jusqu'à M07 réel, M03 ayant appliqué (ou non) l'unité foncière. */
async function mission(uniteM03: Record<string, unknown>): Promise<Map<CodeModule, ResultatModule>> {
  const l = new Map<CodeModule, ResultatModule>([
    ['M01', livre({ idu: GRANDE_IDU, commune: 'Ascain', code_insee: '64065', lat: 43.31, lng: -1.58, contenance_m2: 2280, adresse: 'Ascain',
      unite_fonciere: { parcelles: [{ idu: GRANDE_IDU }, { idu: PETITE_IDU }], reference: GRANDE_IDU, verdict: 'un_seul_tenant', union_faite: true, surface_totale_m2: 2346 } })],
    ['M03', livre({ hauteur_max_m: 7, emprise_max_m2: 938, surface_terrain_m2: 2346, chiffres: CHIFFRES, niveaux: 2, unite_fonciere: { parcelles: [GRANDE_IDU, PETITE_IDU], ...uniteM03 } })],
    ['M06', livre({ sdp_m2: 1095, shab_m2: 855, logements: 12, niveaux_lus: 2, niveaux: 2 })],
  ]);
  l.set('M07', await executeurM07Maquette(cadastre)(ctx(l)));
  return l;
}
const APPLIQUEE = { appliquee: true, motif: null, zones: [{ idu: GRANDE_IDU, zone: 'UC' }, { idu: PETITE_IDU, zone: 'UC' }] };

function service() {
  const depot = new Map<string, { octets: Uint8Array; mime: string }>();
  const appels: string[][] = [];
  const fetchLocal = (async (url: string, init: RequestInit) => {
    appels.push((JSON.parse(String(init.body)) as { livrables: string[] }).livrables);
    return traiterPlans(new Request(url, init), {
      estService: (r) => r.headers.get('authorization') === 'Bearer cle-de-service-de-test-0123456789',
      deposer: async (chemin, octets, mime) => { depot.set(chemin, { octets, mime }); },
    });
  }) as unknown as typeof fetch;
  return { depot, appels, produire: produirePlansDistant({ url: 'https://projet.supabase.co/', cle: 'cle-de-service-de-test-0123456789', fetch: fetchLocal }) };
}

test('BOUT EN BOUT 2 parcelles contiguës, même zone (unité appliquée par M03) : M08 PDF, M12a chiffrage, M12b XLSX — sur le contour réuni, réserve dite', async () => {
  const livres = await mission(APPLIQUEE);
  const proposition = (livres.get('M07')!.donnees!.maquette_3d as { proposition: { parcelles: string[]; parcelles_geo: unknown[] } }).proposition;
  assert.deepEqual(proposition.parcelles, [GRANDE_IDU, PETITE_IDU]);
  assert.equal(proposition.parcelles_geo.length, 2, 'M07 livre un contour par parcelle');
  const s = service();
  const ex = executeursPlansMaquette({ userId: USER, produire: s.produire, horloge: () => T0 });

  const a = await ex.M12a(ctx(livres));
  const ch = a.donnees!.chiffrage as { total_ht: number; corps_etat: { montant_ht: number }[] };
  const attendu = produireLivrables({ proposition, livrables: ['chiffrage'], emisLe: new Date(T0).toISOString() });
  assert.ok(attendu.ok);
  if (!attendu.ok) return;
  assert.equal(ch.total_ht, attendu.production.chiffrage.total_ht, 'total du service = dossier sur le contour réuni');
  assert.ok(Math.abs(attendu.production.bilan.surface_parcelle_m2 - 2346) < 1, 'terrain dessiné : les 2 parcelles réunies');
  const mdA = (a.blocs[0] as { markdown: string }).markdown;
  assert.ok(mdA.includes(`**Terrain : unité foncière de 2 parcelles contiguës** (\`${GRANDE_IDU}\` + \`${PETITE_IDU}\`)`));
  assert.ok(mdA.includes(RESERVE_PROPRIETAIRE_PLANS));
  assert.ok(RESERVE_PROPRIETAIRE_PLANS.includes('Mimmoza ne le vérifie pas — à valider par un professionnel'));

  const p8 = await ex.M08(ctx(livres));
  assert.deepEqual(p8.blocs.map((b) => b.type), ['texte', 'liste_documents', 'apercu_plan']);
  for (const [i, b] of p8.blocs.entries()) assert.equal(validerBloc(b, i).erreur, null, `bloc ${b.type}`);
  const md8 = (p8.blocs[0] as { markdown: string }).markdown;
  assert.ok(md8.includes(RESERVE_PROPRIETAIRE_PLANS));
  assert.match(md8, /Terrain : unité foncière de 2 parcelles contiguës/, 'constat du service repris dans « À savoir »');
  const pdf = [...s.depot].find(([c]) => c.endsWith('/plans-de-principe.pdf'))!;
  assert.equal(new TextDecoder().decode(pdf[1].octets.slice(0, 8)), '%PDF-1.4');

  const b = await ex.M12b(ctx(livres));
  const dp = b.donnees!.dpgf as { total_ht: number; fichiers: { format: string }[] };
  assert.equal(dp.total_ht, ch.total_ht);
  assert.deepEqual(dp.fichiers.map((f) => f.format), ['XLSX']);
  assert.ok((b.blocs[0] as { markdown: string }).markdown.includes(RESERVE_PROPRIETAIRE_PLANS));
  const xlsx = new TextDecoder().decode([...s.depot].find(([c]) => c.endsWith('/dpgf.xlsx'))![1].octets);
  assert.ok(xlsx.includes('même propriétaire'));
  assert.deepEqual(s.appels, [['chiffrage'], ['plans'], ['chiffrage', 'dpgf']]);
});

test('unité NON appliquée par M03 (plusieurs zones, non contiguës, M03 muet) → panne AVANT affichage (remboursé), motif de M03 dit, service jamais appelé', async () => {
  const s = service();
  const ex = executeursPlansMaquette({ userId: USER, produire: s.produire, horloge: () => T0 });
  const zones = await mission({ appliquee: false, motif: 'unité à cheval sur 2 zones du PLU (UC, UB)' });
  await assert.rejects(ex.M08(ctx(zones)), (e: unknown) => e instanceof PanneModule
    && e.message === 'M08 impossible ici : plusieurs parcelles qui ne forment pas un terrain d’un seul tenant dans une même zone du PLU (unité à cheval sur 2 zones du PLU (UC, UB)) — les plans et la DPGF ne sont produits que sur une unité foncière contiguë, dans une seule zone');
  const separees = await mission({ appliquee: false, motif: 'parcelles non contiguës d’après les contours du cadastre' });
  await assert.rejects(ex.M12a(ctx(separees)), /M12a impossible ici : plusieurs parcelles .*\(parcelles non contiguës d’après les contours du cadastre\)/);
  const muet = await mission({});
  muet.set('M03', livre({ hauteur_max_m: 7 }));
  await assert.rejects(ex.M12b(ctx(muet)), /M12b impossible ici : plusieurs parcelles .*\(unité foncière non vérifiée par l’urbanisme \(M03 ne l’a pas appliquée\)\)/);
  assert.equal(s.appels.length, 0, 'aucun appel du service');
});

test('garde défensive : M03 dit « appliquée » mais les contours ne se touchent pas → le SERVICE refuse (422), panne relayée', async () => {
  const livres = await mission(APPLIQUEE);
  const m07 = livres.get('M07')!;
  const p = (m07.donnees!.maquette_3d as { proposition: Record<string, unknown> }).proposition;
  const loin = { type: 'Feature', properties: { idu: PETITE_IDU }, geometry: { type: 'Polygon', coordinates: [wgs([[60, 0], [66, 0], [66, 11], [60, 11]])] } };
  const l2 = new Map(livres);
  l2.set('M07', { ...m07, donnees: { maquette_3d: { ...(m07.donnees!.maquette_3d as object), proposition: { ...p, parcelles_geo: [(p.parcelles_geo as unknown[])[0], loin] } } } });
  const s = service();
  await assert.rejects(executeursPlansMaquette({ userId: USER, produire: s.produire, horloge: () => T0 }).M08(ctx(l2)),
    (e: unknown) => e instanceof PanneModule && /^M08 non produit : plusieurs parcelles NON contiguës d’après les contours du cadastre/.test(e.message));
  assert.equal(s.depot.size, 0);
});

test('fonctions pures : une parcelle → ni refus ni note (sortie d’avant) ; contour manquant → refus', () => {
  const une = new Map<CodeModule, ResultatModule>([['M07', livre({ maquette_3d: { proposition: { parcelles: [GRANDE_IDU] } } })]]);
  assert.equal(refusUnitePlans({ livres: une }, { parcelles: [GRANDE_IDU], parcelles_geo: [{}] }), null);
  assert.equal(noteUnitePlans({ livres: une }), null);
  assert.equal(refusUnitePlans({ livres: new Map() }, { parcelles: [GRANDE_IDU, PETITE_IDU], parcelles_geo: [{}] }), 'contour cadastral lu pour 1 parcelle(s) sur 2');
  const m03 = new Map<CodeModule, ResultatModule>([['M03', livre({ unite_fonciere: { appliquee: true } })]]);
  assert.equal(refusUnitePlans({ livres: m03 }, { parcelles: [GRANDE_IDU, PETITE_IDU], parcelles_geo: [{}, {}] }), null);
});
