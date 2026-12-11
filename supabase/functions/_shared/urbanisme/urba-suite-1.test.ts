// supabase/functions/_shared/urbanisme/urba-suite-1.test.ts — URBA-SUITE-1
// 1) Couche « secteur-cc » lue en PRODUCTION (gpu-parcelle-v1 → vue « zonage » du chat → synthese.ts → rnu.ts), derrière
//    COPILOT_URBA_RNU (ÉTEINT par défaut) ; 2) bâtiments BD TOPO ajoutés à la collecte réelle (`bdtopo-batiments`).
// Données RÉELLES uniquement :
//   · fixtures/urba-suite-1/carte-communale-reel-20261202.json : réponses de la collecte réelle du 02/12/2026
//     (C:\Users\maigr\Dev\_urba-reel) pour Riguepeu 323430000D0002 (contour cadastral, municipality, zone-urba vide,
//     secteur-cc « ZN » TYPESECT 03) et Ladapeyre 23102000AW0034 (RNU) ; empreintes SHA-256 du manifeste recopiées ;
//   · fixtures/urba-ruptures-1 : contour réel de Paris BL0012 (02/12/2026) et bâtiments BD TOPO transcrits le 09/12/2026.
// Aucun réseau (fetch simulé qui rend ces réponses figées), aucun modèle, aucune dépense.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test supabase/functions/_shared/urbanisme/urba-suite-1.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  champsReponseSecteurCc, champsZonageSecteurCc, doitLireSecteurCc, INTERRUPTEUR_SECTEUR_CC, interrogationDuZonage,
  lireSecteursCc, phraseSecteurCc, secteurCcActif, secteursDepuisReponse, urlSecteurCc,
} from './secteurCc.ts';
import { construireSynthese } from './synthese.ts';
import { complementsDepuisBrut, entreeDepuisDossier, type DossierCollecte } from './rejeu.ts';
import { dossierRiguepeuReel } from './fixtures/reel-20261202.ts';
import { alerteTerrainBati } from './ruptures.ts';
import { geometrieValide } from '../../gpu-parcelle-v1/logique.ts';
import { anneauParcelle, contourEnLambert93, urlBatimentsParcelle } from '../extension/bdtopoParcelle.ts';
import { INTERRUPTEUR_URBA_RNU } from './rnu.ts';
import type { Geometrie } from './enveloppe.ts';

type Obj = Record<string, unknown>;
const FX = new URL('./fixtures/', import.meta.url);
const lire = <T = Obj>(chemin: string) => JSON.parse(readFileSync(new URL(chemin, FX), 'utf8')) as T;
const REEL = lire<Record<string, Obj>>('urba-suite-1/carte-communale-reel-20261202.json');
const RIG = REEL['323430000D0002'] as Record<string, Obj>;
const LAD = REEL['23102000AW0034'] as Record<string, Obj>;
const APICARTO = 'https://apicarto.ign.fr/api/gpu';
const RE_INTERDIT = /\bconformes?\b|\bpurg[ée]e?s?\b|norme bancaire/i;
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** Contour cadastral RÉEL de Riguepeu (réponse API Carto du 02/12/2026), validé comme dans gpu-parcelle-v1. */
const contourRiguepeu = () => geometrieValide(((RIG['cadastre-idu'].reponse as Obj).features as Obj[])[0].geometry)!;
/** Réponse « secteur-cc » figée (propriétés réelles, géométrie retirée : voir la fixture). */
const reponseSecteurRiguepeu = () => ({ type: 'FeatureCollection', features: (RIG['gpu-secteur-cc'].proprietes as Obj[]).map((p) => ({ type: 'Feature', geometry: null, properties: p })) });
const muni = (c: Record<string, Obj>) => (c['gpu-municipality'].proprietes as Obj[])[0];
const zonesReelles = (c: Record<string, Obj>) => ((c['gpu-zone-urba'].reponse as Obj).features as unknown[]);

/** fetch simulé : rend la réponse figée pour toute URL « secteur-cc », et note les URL demandées. */
function fetchFige(reponse: unknown, appels: string[], status = 200) {
  return (async (u: string | URL) => { appels.push(String(u)); return new Response(JSON.stringify(reponse), { status }); }) as unknown as typeof fetch;
}

/** Ce que fait gpu-parcelle-v1 (index.ts) puis la vue « zonage » du chat (summarizeGpu), avec les mêmes fonctions. */
async function zonageProduction(o: { actif: boolean; parcelle: boolean; appels: string[]; reponse?: unknown }) {
  const commune = { nom: String(muni(RIG).name), code_insee: String(muni(RIG).insee), au_rnu: muni(RIG).is_rnu === true, commune_littorale: muni(RIG).is_coastline === true };
  const zonesRaw = zonesReelles(RIG);
  const pt = RIG.point_retenu as { lon: number; lat: number };
  const lecture = doitLireSecteurCc({ actif: o.actif, auRnu: commune.au_rnu, zonesInterrogees: true, zones: zonesRaw })
    ? await lireSecteursCc({ fetch: fetchFige(o.reponse ?? reponseSecteurRiguepeu(), o.appels), base: APICARTO, lon: pt.lon, lat: pt.lat, parcelle: o.parcelle ? contourRiguepeu() : null })
    : null;
  const sc = champsReponseSecteurCc(lecture);
  const stats: Obj = { commune, zone_principale: null, nb_zones: 0, ...sc.stats };
  const items = { zones: [], prescriptions: [], informations: [], ...sc.items };
  const data = { commune: stats.commune, couches_en_echec: [], source: "Géoportail de l'urbanisme via API Carto (IGN)", empty: true, zone_principale: null, zones: [], ...champsZonageSecteurCc(stats, items) };
  return { lecture, stats, items, zonage: { status: 'ok' as const, source: 'gpu-parcelle-v1', data } };
}

// ── 1. Interrupteur et décision ────────────────────────────────────────────────────────────────────────────

test('US1-1 · interrupteur : le secteur n’est lu qu’avec COPILOT_URBA_RNU=actif (le même que la synthèse RNU)', () => {
  assert.equal(INTERRUPTEUR_SECTEUR_CC, INTERRUPTEUR_URBA_RNU);
  assert.equal(secteurCcActif(() => undefined), false);
  for (const v of ['', 'oui', 'true', '1', 'ACTIF', ' actif']) assert.equal(secteurCcActif(() => v), false, v);
  assert.equal(secteurCcActif((k) => (k === 'COPILOT_URBA_RNU' ? 'actif' : undefined)), true);
});

test('US1-2 · décision sur données réelles : Riguepeu (hors RNU, zone-urba vide) → lu ; Ladapeyre (RNU) → non ; éteint → jamais', () => {
  assert.equal(muni(RIG).is_rnu, false);
  assert.deepEqual(zonesReelles(RIG), [], 'zone-urba réelle de Riguepeu : 0 objet');
  assert.equal(doitLireSecteurCc({ actif: true, auRnu: false, zonesInterrogees: true, zones: zonesReelles(RIG) }), true);
  assert.equal(doitLireSecteurCc({ actif: false, auRnu: false, zonesInterrogees: true, zones: zonesReelles(RIG) }), false, 'éteint');
  assert.equal(muni(LAD).is_rnu, true);
  assert.equal(doitLireSecteurCc({ actif: true, auRnu: true, zonesInterrogees: true, zones: zonesReelles(LAD) }), false, 'RNU : rien à lire');
  assert.equal(doitLireSecteurCc({ actif: true, auRnu: false, zonesInterrogees: false, zones: [] }), false, 'vue « prescriptions » : zone-urba non interrogée');
  assert.equal(doitLireSecteurCc({ actif: true, auRnu: false, zonesInterrogees: true, zones: null }), false, 'zone-urba en échec : rien conclu');
  assert.equal(doitLireSecteurCc({ actif: true, auRnu: false, zonesInterrogees: true, zones: [{ properties: { libelle: 'UC' } }] }), false, 'PLU : zone lue');
});

// ── 2. URL et lecture (réponses réelles figées) ────────────────────────────────────────────────────────────

test('US1-3 · URL : au point, IDENTIQUE à celle de la collecte du 02/12/2026 ; sur la parcelle, contour réel (MultiPolygon)', () => {
  const pt = RIG.point_retenu as { lon: number; lat: number };
  assert.equal(urlSecteurCc(APICARTO, pt.lon, pt.lat, null), String(RIG['gpu-secteur-cc'].url));
  assert.equal(urlSecteurCc(APICARTO, 2.05, 46.25, null), String(LAD['gpu-secteur-cc'].url));
  const u = decodeURIComponent(urlSecteurCc(APICARTO, pt.lon, pt.lat, contourRiguepeu()));
  assert.ok(u.startsWith(`${APICARTO}/secteur-cc?geom={"type":"MultiPolygon"`), u.slice(0, 120));
  assert.equal((JSON.parse(u.split('geom=')[1]) as { coordinates: number[][][][] }).coordinates[0][0].length, 23, '23 points (22 sommets + fermeture)');
});

test('US1-4 · lecture sur la parcelle : réponse réelle → « ZN », TYPESECT 03 ; échecs → « echec », jamais d’exception', async () => {
  const appels: string[] = [];
  const pt = RIG.point_retenu as { lon: number; lat: number };
  const l = await lireSecteursCc({ fetch: fetchFige(reponseSecteurRiguepeu(), appels), base: APICARTO, lon: pt.lon, lat: pt.lat, parcelle: contourRiguepeu() });
  assert.equal(appels.length, 1);
  assert.equal(l.statut, 'lu');
  assert.equal(l.interrogation, 'parcelle');
  assert.deepEqual(l.secteurs, [{ libelle: 'ZN', libelong: null, typesect: '03' }]);
  assert.equal(phraseSecteurCc(l), 'Carte communale : secteur(s) lu(s) sur la parcelle : ZN (TYPESECT 03).');
  // Contrôle (fixture) : les 22 sommets du contour sont dans le polygone réel du secteur.
  const cc = RIG['gpu-secteur-cc'].controle_contour as { sommets_distincts: number; sommets_dans_le_secteur: number };
  assert.equal(cc.sommets_dans_le_secteur, cc.sommets_distincts);
  // Ladapeyre : réponse réelle vide (lue au point le 02/12) → liste vide.
  assert.deepEqual(secteursDepuisReponse(LAD['gpu-secteur-cc'].reponse), []);
  // Échecs.
  const ko = await lireSecteursCc({ fetch: fetchFige({}, [], 500), base: APICARTO, lon: 0, lat: 0, parcelle: null });
  assert.deepEqual([ko.statut, ko.secteurs, ko.interrogation], ['echec', null, 'point']);
  const casse = await lireSecteursCc({ fetch: (async () => { throw new Error('réseau'); }) as unknown as typeof fetch, base: APICARTO, lon: 0, lat: 0, parcelle: null });
  assert.equal(casse.statut, 'echec');
  assert.equal((await lireSecteursCc({ fetch: fetchFige({ pas: 'de features' }, []), base: APICARTO, lon: 0, lat: 0, parcelle: null })).statut, 'echec');
  assert.match(phraseSecteurCc(ko), /non lue faute de réponse : constructibilité à vérifier en mairie/);
});

// ── 3. Chaîne de production simulée jusqu'à la synthèse ────────────────────────────────────────────────────

test('US1-5 · production (interrupteur allumé) : gpu-parcelle-v1 → zonage du chat → synthese.rnu « non ouvert », lu SUR LA PARCELLE', async () => {
  const appels: string[] = [];
  const p = await zonageProduction({ actif: true, parcelle: true, appels });
  assert.equal(appels.length, 1);
  assert.deepEqual(p.stats.secteur_cc, { statut: 'lu', interrogation: 'parcelle' });
  assert.deepEqual(p.zonage.data.secteurs_cc, [{ libelle: 'ZN', libelong: null, typesect: '03' }]);
  assert.equal(p.zonage.data.interrogation_secteur, 'parcelle');
  const s = json(construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuReel()).entree, zonage: p.zonage, urbaRnu: true }));
  const c = s.rnu!.constructibilite;
  assert.equal(s.regime, 'carte_communale');
  assert.equal(c.statut, 'non_ouvert_a_la_construction');
  assert.equal(c.secteur!.interrogation, 'parcelle');
  assert.match(c.explication, /sur l’emprise de la parcelle : ZN \(TYPESECT 03 : Secteur non ouvert à la construction, sauf exceptions prévues par la loi\)/);
  assert.ok(!RE_INTERDIT.test(JSON.stringify(s)));
  // Contour non disponible : lu au point, et c'est dit.
  const auPoint = await zonageProduction({ actif: true, parcelle: false, appels: [] });
  const s2 = json(construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuReel()).entree, zonage: auPoint.zonage, urbaRnu: true }));
  assert.equal(s2.rnu!.constructibilite.secteur!.interrogation, 'point');
  assert.match(s2.rnu!.constructibilite.explication, /au point interrogé \(le reste de la parcelle peut relever d’un autre secteur\)/);
  // Couche en échec : secteur « non lu », à vérifier en mairie (M06 posera la question, pas d'arrêt).
  const echec = await zonageProduction({ actif: true, parcelle: true, appels: [], reponse: { erreur: 'x' } });
  assert.equal(echec.zonage.data.secteurs_cc, undefined);
  assert.equal(json(construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuReel()).entree, zonage: echec.zonage, urbaRnu: true })).rnu!.constructibilite.statut, 'non_lu');
});

test('US1-6 · interrupteur ÉTEINT : aucune requête, aucun champ, synthèse IDENTIQUE à celle d’avant (rejeu de Riguepeu)', async () => {
  const appels: string[] = [];
  const p = await zonageProduction({ actif: false, parcelle: true, appels });
  assert.equal(appels.length, 0, 'aucune requête secteur-cc');
  assert.equal(p.lecture, null);
  assert.deepEqual(champsReponseSecteurCc(null), { stats: {}, items: {} });
  assert.deepEqual(champsZonageSecteurCc({ commune: {} }, { zones: [] }), {});
  assert.ok(!('secteurs_cc' in p.zonage.data) && !('interrogation_secteur' in p.zonage.data));
  assert.ok(!('secteur_cc' in p.stats) && !('secteurs_cc' in p.items));
  // Synthèse : même objet avec la vue « zonage » de production éteinte qu'avec celle du chat d'avant (sans champ).
  const { secteurs_cc: _s, interrogation_secteur: _i, ...avant } = p.zonage.data as Obj;
  const base = entreeDepuisDossier(dossierRiguepeuReel()).entree;
  assert.deepEqual(json(construireSynthese({ ...base, zonage: p.zonage })), json(construireSynthese({ ...base, zonage: { ...p.zonage, data: avant } })));
  // Rejeu (collecte, secteur au point) : interrogation toujours « point » → sortie des tests d'avant inchangée.
  assert.equal(interrogationDuZonage(entreeDepuisDossier(dossierRiguepeuReel()).entree.zonage?.data), 'point');
  assert.equal(interrogationDuZonage({ interrogation_secteur: 'parcelle' }), 'parcelle');
  assert.equal(interrogationDuZonage(null), 'point');
});

test('US1-7 · câblage : gpu-parcelle-v1 et le chat ne lisent/transmettent le secteur que derrière secteurCcActif', () => {
  const gpu = readFileSync(fileURLToPath(new URL('../../gpu-parcelle-v1/index.ts', import.meta.url)), 'utf8');
  assert.match(gpu, /doitLireSecteurCc\(\{\s*actif: secteurCcActif\(\(k\) => Deno\.env\.get\(k\)\)/);
  assert.match(gpu, /\.\.\.secteurCc\.stats/);
  assert.match(gpu, /\.\.\.secteurCc\.items/);
  assert.equal((gpu.match(/lireSecteursCc\(/g) ?? []).length, 1, 'une seule lecture, dans la branche allumée');
  const chat = readFileSync(fileURLToPath(new URL('../../copilot-chat/index.ts', import.meta.url)), 'utf8');
  assert.match(chat, /if \(vue === 'zonage' && secteurCcActif\(\(k\) => Deno\.env\.get\(k\)\)\) \{/);
  assert.match(chat, /\.\.\.champsZonageSecteurCc\(stats, items\),/);
});

// ── 4. Collecte réelle : bâtiments BD TOPO (`bdtopo-batiments`) ───────────────────────────────────────────

const PARIS = lire<{ geometrie: Geometrie }>('urba-ruptures-1/paris-BL0012-enveloppe.json');
/** Script de collecte (Node, .mjs) : chargé dynamiquement, avec sa forme déclarée ici. */
const COLLECTE = '../../../../scripts/urbanisme/collecter-reel.mjs';
type Collecte = {
  urlBatimentsBdTopo(g: unknown): Promise<string | null>;
  collecterParcelle(p: { cle: string; idu: string; lon: number; lat: number }, o: { sortie: string; sansPdf: boolean }): Promise<{ reponses: Obj[] }>;
};
const collecte = async () => await import(COLLECTE) as Collecte;
const BD_PARIS = lire<Obj>('urba-ruptures-1/bdtopo-batiments-75111000BL0012.json');

test('US1-8 · collecte : URL `bdtopo-batiments` = celle de plu-reglement-v1 en production (complements.ts), contour réel de Paris BL0012', async () => {
  const { urlBatimentsBdTopo } = await collecte();
  const u = (await urlBatimentsBdTopo(PARIS.geometrie))!;
  assert.equal(u, urlBatimentsParcelle(contourEnLambert93(anneauParcelle(PARIS.geometrie)!)));
  const { collecterComplements } = await import('./complements.ts');
  const appels: string[] = [];
  await collecterComplements({ fetch: (async (x: string) => { appels.push(x); return new Response('{}'); }) as never, partition: null, gpuId: null, lon: 2.379, lat: 48.859, geometrie: PARIS.geometrie, batiments: true });
  assert.ok(appels.includes(u), 'même URL que la production');
  // Rectangle de la transcription du 09/12 (arrondi au mètre) : même emprise.
  assert.match(decodeURIComponent(u), /BBOX=654420\.\d\d,6862279\.\d\d,654449\.\d\d,6862309\.\d\d,urn:ogc:def:crs:EPSG::2154/);
  assert.equal(await urlBatimentsBdTopo({ type: 'Point', coordinates: [2.379, 48.859] }), null, 'contour illisible : pas de requête');
});

test('US1-9 · collecte complète (fetch simulé, réponses figées) : `bdtopo-batiments` enregistrée, puis rejouée → terrain déjà bâti (2 bâtiments)', async () => {
  const { collecterParcelle, urlBatimentsBdTopo } = await collecte();
  const sortie = mkdtempSync(join(tmpdir(), 'urba-suite-1-'));
  const avant = globalThis.fetch;
  const vues: string[] = [];
  const cadastre = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: PARIS.geometrie, properties: { idu: '75111000BL0012', contenance: 184 } }] };
  globalThis.fetch = (async (x: string | URL) => {
    const u = String(x);
    vues.push(u);
    const corps = /apicarto\.ign\.fr\/api\/cadastre\/parcelle\?(code_insee|geom=%7B%22type%22%3A%22Point)/.test(u) ? cadastre
      : /TYPENAMES=BDTOPO_V3%3Abatiment/.test(u) ? BD_PARIS
      : /tabular-api|merimee|data\.gouv/.test(u) ? { data: [], meta: { total: 0 } }
      : { type: 'FeatureCollection', features: [] };
    return new Response(JSON.stringify(corps), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const log = console.log;
  console.log = () => {};
  try {
    const m = await collecterParcelle({ cle: 'paris-ug', idu: '75111000BL0012', lon: 2.379, lat: 48.859 }, { sortie, sansPdf: true });
    const r = m.reponses.find((x) => x.nom === 'bdtopo-batiments')!;
    assert.ok(r, 'réponse enregistrée');
    assert.equal(r.url, await urlBatimentsBdTopo(PARIS.geometrie));
    assert.equal(r.erreur, null);
    assert.equal(r.statut_http, 200);
    assert.match(String(r.sha256), /^[0-9a-f]{64}$/);
    assert.equal(r.source, 'BD TOPO® (IGN, Géoplateforme WFS)');
    assert.equal(vues.filter((u) => /BDTOPO_V3%3Abatiment/.test(u)).length, 1);
    // Rejeu du dossier écrit par la collecte : la clé passe dans les compléments, puis l'alerte de terrain bâti.
    const dir = join(sortie, '75111000BL0012');
    const manifeste = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Obj;
    const jsonLus: Obj = {};
    for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'manifest.json') jsonLus[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const d: DossierCollecte = { manifeste, json: jsonLus, pdf: {} };
    const comp = complementsDepuisBrut(d);
    assert.deepEqual(comp.batiments_bdtopo, BD_PARIS);
    const a = alerteTerrainBati({ batimentsWfs: comp.batiments_bdtopo, geometrie: PARIS.geometrie, dateConsultation: '2026-12-09T22:20:20.002Z' });
    assert.equal(a?.code, 'terrain_deja_bati');
    assert.match(a!.message, /^Terrain déjà bâti : 2 bâtiment\(s\) de la BD TOPO sur la parcelle/);
    // Collecte d'avant (sans la clé) : compléments inchangés (clé absente).
    const { 'bdtopo-batiments': _b, ...sans } = jsonLus;
    const comp2 = complementsDepuisBrut({ manifeste: { ...manifeste, reponses: (manifeste.reponses as Obj[]).filter((x) => x.nom !== 'bdtopo-batiments') }, json: sans, pdf: {} });
    assert.ok(!('batiments_bdtopo' in comp2));
  } finally {
    globalThis.fetch = avant;
    console.log = log;
    rmSync(sortie, { recursive: true, force: true });
  }
});
