// supabase/functions/copilot-chat/agent/urba-suite-1.test.ts — URBA-SUITE-1
// Mission à la carte RÉELLE (harnais de mission-m06-1 : executeursReels, prealablesReels, executerMission, port de
// facturation en mémoire) sur Riguepeu 323430000D0002, avec une synthèse calculée par le VRAI construireSynthese à partir
// de la vue « zonage » telle que la produit désormais gpu-parcelle-v1 en production (couche secteur-cc lue sur la
// parcelle : fonctions de _shared/urbanisme/secteurCc.ts, réponse réelle figée du 02/12/2026).
//   1. TYPESECT 03 (réel, « ZN ») → M06 arrêté avec le motif, remboursé, M13 retiré : en CONDITIONS RÉELLES.
//   2. TYPESECT 02 (décision D-M06-3) → M06 arrêté « secteur réservé aux activités : logement non admis, à vérifier en
//      mairie », remboursé. VARIANTE DE TEST : aucune carte communale réelle à TYPESECT 02 n'a été collectée ; seul le
//      code du secteur réel de Riguepeu est remplacé (« ZA », « 02 »), et c'est écrit dans le test.
//   3. Interrupteurs éteints → sortie d'avant (eteint-avant.json, figée sur 7b779372).
// Aucun réseau, aucun modèle, aucune dépense.
//   node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CAS, ICI, rejouer, type Cas } from './__fixtures__/mission-m06-1/harnais.ts';
import { CHAMP_REGLES_DECLAREES } from './mission-carte-saisie.ts';
import { construireSynthese } from '../../_shared/urbanisme/synthese.ts';
import { entreeDepuisDossier } from '../../_shared/urbanisme/rejeu.ts';
import { dossierRiguepeuReel } from '../../_shared/urbanisme/fixtures/reel-20261202.ts';
import { champsReponseSecteurCc, champsZonageSecteurCc, doitLireSecteurCc, lireSecteursCc } from '../../_shared/urbanisme/secteurCc.ts';
import { geometrieValide } from '../../gpu-parcelle-v1/logique.ts';

type Obj = Record<string, unknown>;
const RACINE = resolve(ICI, '../../../../../..');
const AVANT = JSON.parse(readFileSync(join(ICI, 'eteint-avant.json'), 'utf8')).missions as Record<string, unknown>;
const REEL = JSON.parse(readFileSync(resolve(ICI, '../../../../_shared/urbanisme/fixtures/urba-suite-1/carte-communale-reel-20261202.json'), 'utf8')) as Record<string, Record<string, Obj>>;
const RIG = REEL['323430000D0002'];
const riguepeu = (): Cas => CAS().find((c) => c.cle === 'riguepeu-0D0002')!;
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const INTERDITS = /conforme|purgé|norme bancaire/i;
if (typeof process !== 'undefined') { delete process.env.COPILOT_MISSION_M06_QUESTION; delete process.env.COPILOT_URBA_RNU; }

type Ligne = { code: string; statut: string; raison: string | null; jetonsDebites: number };
const lignes = (r: { premier: Obj }) => (r.premier.bilan as { lignes: Ligne[] }).lignes;

/** Vue « zonage » de production (gpu-parcelle-v1 + summarizeGpu), secteur lu sur le contour réel ; `typesect` = variante. */
async function zonageProduction(actif: boolean, variante?: { libelle: string; typesect: string }) {
  const props = (RIG['gpu-secteur-cc'].proprietes as Obj[]).map((p) => (variante ? { ...p, ...variante } : p));
  const reponse = { type: 'FeatureCollection', features: props.map((p) => ({ type: 'Feature', geometry: null, properties: p })) };
  const m = (RIG['gpu-municipality'].proprietes as Obj[])[0];
  const commune = { nom: String(m.name), code_insee: String(m.insee), au_rnu: m.is_rnu === true, commune_littorale: m.is_coastline === true };
  const pt = RIG.point_retenu as { lon: number; lat: number };
  const contour = geometrieValide((((RIG['cadastre-idu'].reponse as Obj).features as Obj[])[0]).geometry);
  const zonesRaw = ((RIG['gpu-zone-urba'].reponse as Obj).features as unknown[]);
  const lecture = doitLireSecteurCc({ actif, auRnu: commune.au_rnu, zonesInterrogees: true, zones: zonesRaw })
    ? await lireSecteursCc({ fetch: (async () => new Response(JSON.stringify(reponse))) as unknown as typeof fetch, base: 'https://apicarto.ign.fr/api/gpu', lon: pt.lon, lat: pt.lat, parcelle: contour })
    : null;
  const sc = champsReponseSecteurCc(lecture);
  const stats = { commune, ...sc.stats };
  const items = { zones: [], ...sc.items };
  return { status: 'ok' as const, source: 'gpu-parcelle-v1', data: { commune, couches_en_echec: [], empty: true, zone_principale: null, zones: [], ...champsZonageSecteurCc(stats, items) } };
}

/** Synthèse par le vrai code : entrée du rejeu réel de Riguepeu, vue « zonage » de production ; interrupteurs d'urbanisme. */
async function synthese(o: { actif: boolean; variante?: { libelle: string; typesect: string } }) {
  const zonage = await zonageProduction(o.actif, o.variante);
  return json(construireSynthese({ ...entreeDepuisDossier(dossierRiguepeuReel()).entree, zonage, ...(o.actif ? { urbaRnu: true, urbaRuptures: true } : {}) })) as unknown as Obj;
}

Deno.test('US1 · Riguepeu, conditions réelles (secteur-cc lu sur la parcelle par gpu-parcelle-v1) : ZN TYPESECT 03 → M06 arrêté, remboursé, M13 retiré', async () => {
  const s = await synthese({ actif: true });
  const c = (s.rnu as { constructibilite: { statut: string; secteur: { interrogation: string; secteurs: Obj[] } } }).constructibilite;
  assertEquals(c.statut, 'non_ouvert_a_la_construction');
  assertEquals(c.secteur.interrogation, 'parcelle');
  assertEquals([c.secteur.secteurs[0].libelle, c.secteur.secteurs[0].typesect], ['ZN', '03']);
  const r = await rejouer(RACINE, riguepeu(), { question: true, synthese: () => s });
  assertEquals(r.statut, 'terminee');
  assertEquals(r.m03?.rnu_secteur, 'ZN, TYPESECT 03');
  const l = lignes(r);
  const m06 = l.find((x) => x.code === 'M06')!;
  assertEquals(m06.jetonsDebites, 0);
  assert(/non ouvert à la construction \(ZN, TYPESECT 03\)/.test(String(m06.raison)) && /mairie/.test(String(m06.raison)), String(m06.raison));
  assertEquals(l.find((x) => x.code === 'M13')!.statut, 'retire');
  for (const code of ['M01', 'M03']) assertEquals(l.find((x) => x.code === code)!.statut, 'livre', code);
  assert(r.saisie === null, 'aucune question : arrêt motivé');
  assert(!INTERDITS.test(JSON.stringify(r.premier)));
});

Deno.test('US1 · TYPESECT 02 (D-M06-3 ; VARIANTE DE TEST du secteur réel) : M06 arrêté « secteur réservé aux activités : logement non admis, à vérifier en mairie », remboursé', async () => {
  const s = await synthese({ actif: true, variante: { libelle: 'ZA', typesect: '02' } });
  assertEquals((s.rnu as { constructibilite: { statut: string } }).constructibilite.statut, 'reserve_aux_activites');
  const r = await rejouer(RACINE, riguepeu(), { question: true, synthese: () => s });
  assertEquals(r.statut, 'terminee');
  assertEquals(r.m03?.rnu_statut, 'reserve_aux_activites');
  assertEquals(r.m03?.rnu_secteur, 'ZA, TYPESECT 02');
  const l = lignes(r);
  const m06 = l.find((x) => x.code === 'M06')!;
  assertEquals(m06.jetonsDebites, 0, 'remboursé');
  assert(String(m06.raison).includes('secteur réservé aux activités : logement non admis, à vérifier en mairie'), String(m06.raison));
  assert(/remboursé/.test(String(m06.raison)), String(m06.raison));
  assert(/ZA, TYPESECT 02/.test(String(m06.raison)) && /R161-5/.test(String(m06.raison)), String(m06.raison));
  assertEquals(l.find((x) => x.code === 'M13')!.statut, 'retire');
  assert(r.saisie === null, 'aucune question de hauteur');
  assert(!INTERDITS.test(JSON.stringify(r.premier)));
});

Deno.test('US1 · TYPESECT 01 (VARIANTE DE TEST) : comportement d’avant gardé, la question des règles est posée', async () => {
  const s = await synthese({ actif: true, variante: { libelle: 'ZC', typesect: '01' } });
  const r = await rejouer(RACINE, riguepeu(), { question: true, synthese: () => s });
  assertEquals(r.statut, 'en_attente_saisie');
  assertEquals(r.saisie?.champ, CHAMP_REGLES_DECLAREES);
});

Deno.test('US1 · TYPESECT 02 avec COPILOT_MISSION_M06_QUESTION éteint : champ rnu ignoré, sortie d’avant (eteint-avant)', async () => {
  const s = await synthese({ actif: true, variante: { libelle: 'ZA', typesect: '02' } });
  const off = await rejouer(RACINE, riguepeu(), { question: false, synthese: () => s });
  const base = await rejouer(RACINE, riguepeu(), { question: false });
  assertEquals(JSON.stringify(json(base.premier)), JSON.stringify(AVANT['riguepeu-0D0002']));
  const v = (x: typeof off) => lignes(x).map((l) => [l.code, l.statut, l.jetonsDebites]);
  assertEquals(v(off), v(base));
  assertEquals(off.statut, base.statut);
});

Deno.test('US1 · TOUS interrupteurs éteints : aucun secteur lu, synthèse sans rnu, mission identique à l’octet à eteint-avant', async () => {
  const z = await zonageProduction(false);
  assertEquals('secteurs_cc' in z.data, false);
  const s = await synthese({ actif: false });
  assertEquals(s.rnu, undefined);
  assertEquals(s.alertes, undefined);
  const r = await rejouer(RACINE, riguepeu(), {});
  assertEquals(JSON.stringify(json(r.premier)), JSON.stringify(AVANT['riguepeu-0D0002']));
});
