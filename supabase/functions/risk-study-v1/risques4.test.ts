// supabase/functions/risk-study-v1/risques4.test.ts — RISQUES-4 (04/12/2026), constats en production après la MEP-9 :
//   1. Paris 16e (75116000DT0032) : « aucun PPRI, niveau nul », « 0 arrêté CatNat » → GASPAR interrogé avec 75116 ;
//   2. Paris : « Risques géotechniques 100/100 — Nul » avec l'aléa argiles NON DISPONIBLE ;
//   3. Ascain AI 0001 : « formellement incluse dans deux périmètres PPR ».
// Réponses Géorisques RÉELLES du 04/12 : ../_shared/georisques/fixtures/reel-risques4-20261204.ts.
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { codeCommune, codesInseeGeorisques, communeDeArrondissement, estArrondissementPlm, premierCodeNonVide } from '../_shared/georisques/insee.ts';
import { evaluerInondation, estPprInondation, listeV1, ppriAuPoint, pprDepuisGaspar } from './georisques.ts';
import { syntheseCategorie } from './scores.ts';
import { itemsPpr, phrasePerimetrePpr } from '../ppr-detail-v1/logique.ts';
import * as R from '../_shared/georisques/fixtures/reel-risques4-20261204.ts';
import { GASPAR_PPRN_POINT_ASCAIN } from '../_shared/urbanisme/fixtures/reel-urba3-20261202.ts';

const source = (f: string) => Deno.readTextFileSync(new URL(`../${f}/index.ts`, import.meta.url));
const corps = (src: string, nom: string) => {
  const i = src.search(new RegExp(`(async )?function ${nom}\\b`));
  na.ok(i >= 0, `fonction ${nom} introuvable`);
  const j = src.slice(i + 10).search(/\n(async )?function |\nserve\(|\nDeno\.serve\(/);
  return src.slice(i, j < 0 ? undefined : i + 10 + j);
};
/** Faux Géorisques : réponses réelles du 04/12, indexées par chemin + code. */
const REPONSES: Record<string, unknown> = {
  'gaspar/catnat:75116': R.CATNAT_75116, 'gaspar/catnat:75056': R.CATNAT_75056_P1,
  'gaspar/pprn:75116': R.PPRN_75116, 'gaspar/pprn:75056': R.PPRN_75056,
  'gaspar/risques:75116': R.RISQUES_75116, 'gaspar/risques:75056': R.RISQUES_75056,
  'radon:75116': R.RADON_75116, 'radon:75056': R.RADON_75056,
  'zonage_sismique:75116': R.SISMIQUE_75116, 'zonage_sismique:75056': R.SISMIQUE_75056,
};
const appels: string[] = [];
const geo = (chemin: string) => async (code: string) => { appels.push(`${chemin}:${code}`); return REPONSES[`${chemin}:${code}`]; };
const nonVide = (j: unknown) => listeV1(j).length > 0;

Deno.test('RISQUES-4 — module unique arrondissement → commune : bornes exactes Paris / Lyon / Marseille', () => {
  for (const [a, c] of [['75101', '75056'], ['75116', '75056'], ['75120', '75056'], ['69381', '69123'], ['69389', '69123'], ['13201', '13055'], ['13216', '13055']]) {
    na.equal(communeDeArrondissement(a), c, a); na.equal(estArrondissementPlm(a), true, a); na.equal(codeCommune(a), c, a);
  }
  for (const x of ['75100', '75121', '75056', '69380', '69123', '13200', '13217', '13055', '64065', '2A004', '', null]) {
    na.equal(communeDeArrondissement(x), null, String(x));
  }
  na.equal(codeCommune('64065'), '64065');
  // Table par jeu, issue des appels réels (INDEXATION_CONSTATEE_20261204).
  na.deepEqual(codesInseeGeorisques('75116', 'gaspar'), ['75056', '75116']);
  na.deepEqual(codesInseeGeorisques('75116', 'radon'), ['75116', '75056']);
  na.deepEqual(codesInseeGeorisques('75116', 'sismique'), ['75116', '75056']);
  na.deepEqual(codesInseeGeorisques('69383', 'sismique'), ['69123', '69383']);
  na.deepEqual(codesInseeGeorisques('13208', 'sismique'), ['13055', '13208']);
  na.deepEqual(codesInseeGeorisques('64065', 'gaspar'), ['64065']);
  na.deepEqual(codesInseeGeorisques('75056', 'gaspar'), ['75056']);
  const I = R.INDEXATION_CONSTATEE_20261204;
  na.ok(I['gaspar/catnat']['75116'] === 0 && I['gaspar/catnat']['75056'] > 0 && I.radon['75116'] > 0 && I.radon['75056'] === 0);
  na.ok(I.zonage_sismique['75116'] > 0 && I.zonage_sismique['69383'] === 0 && I.zonage_sismique['13055'] > 0);
});

Deno.test('RISQUES-4 — Paris 75116 : GASPAR lu sur 75056 (réponses réelles), radon et sismique sur 75116', async () => {
  // AVANT : un seul appel avec 75116 → 0 arrêté, 0 PPR.
  na.equal(listeV1(R.CATNAT_75116).length, 0); na.equal(listeV1(R.PPRN_75116).length, 0);
  appels.length = 0;
  const cat = await premierCodeNonVide(codesInseeGeorisques('75116', 'gaspar'), geo('gaspar/catnat'), nonVide);
  na.equal(cat.code, '75056'); na.equal(listeV1(cat.resultat).length, 10); na.equal(appels[0], 'gaspar/catnat:75056');
  const ppr = await premierCodeNonVide(codesInseeGeorisques('75116', 'gaspar'), geo('gaspar/pprn'), nonVide);
  na.equal(ppr.code, '75056'); na.equal(listeV1(ppr.resultat).length, 3);
  const radon = await premierCodeNonVide(codesInseeGeorisques('75116', 'radon'), geo('radon'), nonVide);
  na.equal(radon.code, '75116'); na.equal(radon.repli, false);
  const sism = await premierCodeNonVide(codesInseeGeorisques('75116', 'sismique'), geo('zonage_sismique'), nonVide);
  na.equal(sism.code, '75116');
  // Tout vide : on rend la première réponse (pas d'invention), exception d'un essai = pas de réponse.
  const vide = await premierCodeNonVide(['75116'], geo('gaspar/catnat'), nonVide);
  na.equal(vide.code, '75116'); na.equal(listeV1(vide.resultat).length, 0);
  const panne = await premierCodeNonVide(['A', 'B'], async (c) => { if (c === 'A') throw new Error('réseau'); return { data: [1] }; }, nonVide);
  na.equal(panne.code, 'B'); na.equal(panne.repli, true);
});

Deno.test('RISQUES-4 — inondation Paris : PPRI « PPRN-I » reconnu, jamais « nul » ; au point non retourné = non aggravant, pas « hors zone »', () => {
  const ppr = pprDepuisGaspar([{ famille: 'pprn', json: R.PPRN_75056 }]).liste;
  const pprPpri = ppr.find((p) => p.code === '75DGPR20130001')!;
  // AVANT (fetchInondations) : libellé « inondation » ou identifiant « ppri » seulement → le PPRI de Paris n'était pas vu.
  const ancienneRegle = (p: { libelle: string; code: string }) => p.libelle.toLowerCase().includes('inondation') || p.code.toLowerCase().includes('ppri');
  na.equal(ancienneRegle(pprPpri), false);
  na.equal(pprPpri.modele, 'PPRN-I'); na.equal(estPprInondation(pprPpri), true);
  const catnat = (R.CATNAT_75056_P1.data as Array<{ libelle_risque_jo: string }>).map((e) => ({ libelle_risque: e.libelle_risque_jo }));
  // AVANT (75116) : listes vides, couverture ok → « nul ».
  na.equal(evaluerInondation({ coverage: 'ok', ppr_list: [], catnat_events: [] }).risk_level, 'nul');
  const auPoint = ppriAuPoint(R.PPRN_POINT_PARIS_MANDEL);
  na.equal(auPoint, false);
  const e = evaluerInondation({ coverage: 'ok', ppr_list: ppr, catnat_events: catnat, ppri_au_point: auPoint, code_insee_interroge: '75056' });
  na.equal(e.ppri, true); na.equal(e.ppri_au_point, false); na.equal(e.nb_arretes_inondation, 9); na.equal(e.zone_inondable, true);
  na.equal(e.risk_level, 'moyen');
  na.match(e.detail, /NON retourné par la recherche au point/); na.match(e.detail, /75056/);
  na.doesNotMatch(e.detail, /\baucun PPR|hors zone|\bconforme\b/i);
  na.equal(evaluerInondation({ coverage: 'ok', ppr_list: ppr, catnat_events: catnat }).risk_level, 'fort'); // point non testé
  na.equal(ppriAuPoint(null), null);
  na.equal(evaluerInondation({ coverage: 'error', ppr_list: [], catnat_events: [] }).risk_level, 'inconnu');
  na.match(evaluerInondation({ coverage: 'error', ppr_list: [], catnat_events: [] }).detail, /non disponible/);
});

Deno.test('RISQUES-4 — catégorie partiellement mesurée : jamais « Nul 100/100 » ; un critère « faible » interdit « nul »', () => {
  // Paris 16e : argiles non disponibles (corps vide /rga, RISQUES-3), cavités : aucune.
  const geo = syntheseCategorie('Risques Géotechniques', [
    { name: 'Argiles (RGA)', level: 'inconnu', detail: 'non disponible' },
    { name: 'Cavités souterraines', level: 'nul', detail: '0 cavités' },
  ]);
  na.equal(geo.score, null); na.equal(geo.level, 'inconnu'); na.equal(geo.mesure, 'partielle'); na.equal(geo.coverage, 'partial');
  na.deepEqual(geo.criteres_non_mesures, ['Argiles (RGA)']); na.equal(geo.niveau_minimal, 'nul'); na.equal(geo.score_partiel, 100);
  na.match(geo.libelle, /partiellement mesuré \(1\/2/); na.match(geo.libelle, /non disponible : Argiles/);
  na.doesNotMatch(geo.libelle, /100\/100/);
  const nat = syntheseCategorie('Risques Naturels', [
    { name: 'Inondation', level: 'nul', detail: '' }, { name: 'Séisme', level: 'nul', detail: '' },
    { name: 'Feux de forêt', level: 'nul', detail: '' }, { name: 'Mouvements de terrain', level: 'faible', detail: '4 événements' },
  ]);
  na.equal(nat.level, 'faible'); na.equal(nat.score, 94); na.equal(nat.mesure, 'complete');
  const vide = syntheseCategorie('Pollution', [{ name: 'SIS', level: 'inconnu', detail: '' }, { name: 'Radon', level: 'inconnu', detail: '' }]);
  na.equal(vide.score, null); na.equal(vide.mesure, 'aucune'); na.match(vide.libelle, /non disponible/); na.doesNotMatch(vide.libelle, /\baucun risque/i);
  // risk-study-v1 : catégories et sous-scores viennent de syntheseCategorie (AVANT : toSecurity(geo.score) sur la moyenne mesurée).
  const src = corps(source('risk-study-v1'), 'computeRiskScores');
  na.match(src, /syntheseCategorie\(/);
  na.doesNotMatch(src, /geotechniques:\s*toSecurity\(geo\.score\)/);
  na.match(src, /categories_partielles/);
});

Deno.test('RISQUES-4 — Ascain AI 0001 (réel) : les deux PPR retournés au point ; la phrase dit « point testé », pas « parcelle incluse »', () => {
  const items = itemsPpr({ commune: { pprn: R.PPRN_64065 }, point: { pprn: R.PPRN_POINT_ASCAIN_AI0001, pprt: { content: [] }, pprm: { content: [] } }, insee: '64065' });
  na.equal(items.length, 2);
  na.ok(items.every((i) => i.recherche_au_point === 'retourne' && i.parcelle_dans_perimetre === true));
  const p = phrasePerimetrePpr(items, { pointFourni: true, pointRepondu: true });
  na.match(p, /point testé \(centre de la parcelle\)/); na.match(p, /périmètre numérisé de 2 PPR/);
  na.match(p, /zone réglementaire/); na.match(p, /PPRi - ASCAIN \(révision\) \(révision en cours, non opposable/);
  na.match(p, /PPR - ASCAIN \([^)]*en cours de révision\)/);
  na.doesNotMatch(p, /formellement|\bconforme\b|parcelle est (incluse|dans)/i); na.doesNotMatch(p, /DANS le périmètre/);
  // AP 0350 (fixture URBA-3 du 02/12) : seule la révision est retournée ; l'ancien PPR n'est pas « exclu ».
  const ap = itemsPpr({ commune: { pprn: R.PPRN_64065 }, point: { pprn: GASPAR_PPRN_POINT_ASCAIN, pprt: { content: [] }, pprm: { content: [] } }, insee: '64065' });
  na.equal(ap.find((i) => i.id_gaspar === '64DDTM19870003')!.parcelle_dans_perimetre, null);
  na.match(phrasePerimetrePpr(ap, { pointFourni: true, pointRepondu: true }), /de ce PPR : PPRi - ASCAIN/);
  na.match(phrasePerimetrePpr(ap, { pointFourni: true, pointRepondu: false }), /non testé/);
  // ppr-detail-v1 n'écrit plus « La parcelle est DANS le périmètre ».
  const src = source('ppr-detail-v1');
  na.doesNotMatch(src, /La parcelle est DANS le périmètre/); na.match(src, /phrasePerimetrePpr\(/);
});

Deno.test('RISQUES-4 — les quatre fonctions passent par _shared/georisques/insee.ts ; banque lit risques_detail', () => {
  const rs = source('risk-study-v1');
  na.match(corps(rs, 'fetchGaspar'), /codesInseeGeorisques\(codeInsee, 'gaspar'\)/);
  na.match(corps(rs, 'fetchRadon'), /codesInseeGeorisques\(codeInsee, 'radon'\)/);
  na.match(corps(rs, 'fetchSeisme'), /codesInseeGeorisques\(codeInsee, 'sismique'\)/);
  na.match(rs, /fetchPprnAuPoint\(lat, lon\)/);
  for (const f of ['marchand-risques-v1', 'risks-refresh-v1', 'banque-risques-v1', 'ppr-detail-v1']) na.match(source(f), /_shared\/georisques\/insee\.ts/, f);
  const m = source('marchand-risques-v1');
  for (const n of ['fetchGasparCatnat', 'fetchGasparRisques', 'fetchGasparPpr']) na.match(corps(m, n), /'gaspar'/, n);
  na.match(corps(m, 'fetchRadon'), /'radon'/); na.match(corps(m, 'fetchZonageSismique'), /'sismique'/);
  const b = source('banque-risques-v1');
  na.match(corps(b, 'buildCandidates'), /urlPprCommune\(f, codeGaspar\)/);
  na.match(corps(b, 'scoreRisksV1'), /risques_detail/);
  na.match(b, /v: 10/);
  const r = source('risks-refresh-v1');
  na.match(corps(r, 'fetchGeoRisques'), /codesInseeGeorisques\(code_insee, 'radon'\)/);
  na.match(corps(r, 'fetchGeoRisques'), /codesInseeGeorisques\(code_insee, 'gaspar'\)/);
  // Une seule table de bornes PLM dans ces fonctions : celle du module commun (ppr-detail délègue).
  na.match(corps(source('ppr-detail-v1'), 'communeGlobaleDArrondissement'), /communeDeArrondissement\(code\)/);
});

Deno.test('RISQUES-4 — risques-v1 : PPR à la commune 75056 pour l’arrondissement 75116 (radon inchangé)', async () => {
  const { buildV1Endpoints } = await import('../risques-v1/logique.ts');
  const u = buildV1Endpoints({ lat: 48.8638, lon: 2.2797, commune_insee: '75116', radius_m: 500 });
  na.ok(u.ppr_commune.every((x: string) => x.includes('codeInsee=75056')), JSON.stringify(u.ppr_commune));
  na.match(u.radon, /code_insee=75116/);
  na.ok(buildV1Endpoints({ lat: 43.35, lon: -1.62, commune_insee: '64065', radius_m: 500 }).ppr_commune[0].includes('codeInsee=64065'));
});
