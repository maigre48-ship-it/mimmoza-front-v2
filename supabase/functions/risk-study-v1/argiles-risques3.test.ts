// supabase/functions/risk-study-v1/argiles-risques3.test.ts — RISQUES-3 : aléa argiles (/rga) indisponible ≠ « aléa nul ».
// Production 03/12, 17 h 15 (29 avenue Georges Mandel, Paris 16e) : « [ARGILES] SyntaxError: Unexpected end of JSON input ».
// Node : node --experimental-transform-types --no-warnings --import ./supabase/functions/copilot-chat/__outils__/deno-node.mjs --test <ce fichier>
import * as na from 'node:assert/strict';
import { argilesDepuisLecture } from './georisques.ts';
import { lireReponseGeorisques } from '../_shared/georisques/lecture.ts';
import { ficheRisques } from '../_shared/urbanisme/risques.ts';

const lire = (corps: string | null, status = 200, ct = 'application/json') => lireReponseGeorisques(new Response(corps, { status, headers: { 'content-type': ct } }));
const HTML = '<html><body>Erreur</body></html>';
const FONCTIONS = ['risk-study-v1', 'marchand-risques-v1', 'risks-refresh-v1', 'banque-risques-v1'] as const;
const source = (f: string) => Deno.readTextFileSync(new URL(`../${f}/index.ts`, import.meta.url));
/** Corps d'une fonction (de sa déclaration à la suivante), pour vérifier ce qu'elle lit. */
const corps = (src: string, nom: string) => {
  const i = src.search(new RegExp(`(async )?function ${nom}\\b`));
  na.ok(i >= 0, `fonction ${nom} introuvable`);
  const j = src.slice(i + 10).search(/\n(async )?function |\nserve\(/);
  return src.slice(i, j < 0 ? undefined : i + 10 + j);
};

Deno.test('RISQUES-3 — /rga en corps vide, 204, 404, HTML : aléa NON DISPONIBLE (inconnu), jamais « nul »', async () => {
  for (const [nom, l] of [['vide', await lire('')], ['204', await lire(null, 204)], ['404', await lire('{"message":"Not Found"}', 404)], ['html', await lire(HTML, 200, 'text/html')]] as const) {
    const a = argilesDepuisLecture(l);
    na.equal(a.disponible, false, nom);
    na.equal(a.risk_level, 'inconnu', nom);
    na.equal(a.niveau_alea, null, nom);
    na.notEqual(a.coverage, 'ok', nom);
    na.match(a.detail, /non disponible/, nom);
    na.doesNotMatch(a.detail, /\baucun\b|\bnul\b|conforme/i, nom);
  }
  na.equal(argilesDepuisLecture(await lire('')).coverage, 'no_data');
  na.equal(argilesDepuisLecture(await lire(HTML, 200, 'text/html')).coverage, 'error');
  const sansLibelle = argilesDepuisLecture(await lire('{}'));
  na.deepEqual([sansLibelle.disponible, sansLibelle.risk_level, sansLibelle.motif_indisponible], [false, 'inconnu', 'sans_libelle']);
});

Deno.test('RISQUES-3 — /rga en JSON valide (formes réelles du 03/12) : Ascain moyen, Montreuil fort', async () => {
  const ascain = argilesDepuisLecture(await lire('{"codeExposition":"2","exposition":"Exposition moyenne"}'));
  na.deepEqual([ascain.disponible, ascain.niveau_alea, ascain.code_exposition, ascain.risk_level, ascain.coverage], [true, 'Exposition moyenne', '2', 'moyen', 'ok']);
  const montreuil = argilesDepuisLecture(await lire('{"codeExposition":"3","exposition":"Exposition forte"}'));
  na.deepEqual([montreuil.risk_level, montreuil.code_exposition], ['fort', '3']);
  na.equal(argilesDepuisLecture(await lire('{"codeExposition":"1","exposition":"Exposition faible"}')).risk_level, 'faible');
});

Deno.test('RISQUES-3 — plus aucun res.json() nu sur Géorisques dans les quatre fonctions de risques', () => {
  const rs = source('risk-study-v1');
  for (const f of ['fetchGaspar', 'fetchRadon', 'fetchIcpe', 'fetchSis', 'fetchCavites', 'fetchMouvementsTerrain', 'fetchArgiles', 'fetchSeisme']) {
    const c = corps(rs, f);
    na.doesNotMatch(c, /\.json\(\)/, `risk-study-v1 ${f}`);
    na.match(c, /lireGeorisques\(/, `risk-study-v1 ${f}`);
  }
  na.doesNotMatch(corps(source('marchand-risques-v1'), 'safeFetch'), /\.json\(\)/, 'marchand safeFetch');
  na.doesNotMatch(corps(source('risks-refresh-v1'), 'fetchJsonWithRetryDetailed'), /\.json\(\)/, 'risks-refresh');
  na.match(source('banque-risques-v1'), /lireGeorisques\(c\.url/, 'banque : boucle Géorisques');
  for (const f of FONCTIONS) na.match(source(f), /_shared\/georisques\/lecture\.ts/, f);
});

Deno.test('RISQUES-3 — risks-refresh : argiles lues sur /rga (plus de « faible » en dur), ICPE par latlon', () => {
  const src = source('risks-refresh-v1');
  na.match(src, /key: "rga"/);
  na.match(corps(src, 'buildRisks16'), /base\.clay_shrinkage\.level =/);
  na.doesNotMatch(src, /installations_classees\?lat=/);
});

Deno.test('RISQUES-3 — marchand : source muette = « inconnu » / non disponible, jamais « non concerné » ni « 0 recensé »', () => {
  const src = source('marchand-risques-v1');
  for (const f of ['fetchArgiles', 'fetchIcpe', 'fetchSis', 'fetchCavites', 'fetchMvt', 'fetchGasparCatnat', 'fetchGasparRisques']) na.match(corps(src, f), /disponible: false/, f);
  na.match(corps(src, 'buildRisks'), /level: "inconnu"/);
  na.match(src, /v: 2, \/\/ RISQUES-3/);
});

Deno.test('RISQUES-3 — synthèse d’urbanisme : argiles absentes de Géorisques → « non vérifié », pas « non constaté »', () => {
  const f = ficheRisques({ dateConsultation: '2026-12-03T16:15:00.000Z', risques: { status: 'ok', source: 'Géorisques', data: { faits: { argiles: { niveau_alea: null, niveau_risque: 'inconnu' } } } } });
  const l = f.find((x) => x.sujet === 'argiles')!;
  na.equal(l.statut, 'non_verifie');
  na.doesNotMatch(l.detail, /\baucun\b|\bnul\b|conforme/i);
});
