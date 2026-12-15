// scripts/insee/importer-populations.test.mjs — INSEE-POP-2
// Lancer : node --test scripts/insee/importer-populations.test.mjs
// Fixtures FICTIVES écrites dans un dossier temporaire ; aucun réseau (fetch simulé), aucune clé réelle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  lireGeo, lireAnnee, analyserEntete, decouperLigne, lireArguments, lireConfiguration, preparer, construireLignes,
  controler, creerClient, importer, verifier, principal, ErreurArret, SOURCE, SOURCE_SOMME, PLM, TABLE,
} from './importer-populations.mjs';

const dossier = mkdtempSync(join(tmpdir(), 'insee-pop2-'));
const ecrire = (nom, texte) => { const p = join(dossier, nom); writeFileSync(p, texte, 'utf8'); return p; };
const CLE = 'sb_secret_FAUSSE_CLE_DE_TEST_0123456789';
const ENV = { SUPABASE_URL: 'https://exemple-fictif.supabase.co', SUPABASE_SERVICE_ROLE_KEY: CLE };

// Format large (base historique) : PMUN99 = 1999, PMUN17, PMUN18, PMUN23 ; code à 4 chiffres ; Paris en arrondissements.
function fixtureLarge() {
  const l = ['CODGEO;LIBGEO;PMUN23;PMUN18;PMUN17;PMUN99'];
  l.push('1001;Commune A;1 900;1850;1800;1500');
  l.push('2A004;Ajaccio fictive;70000;68000;67000;55000');
  l.push('64065;Ascain fictive;4658;4300;4194;3097');
  l.push('97411;Saint-Denis fictive;155634;150000;147931;130000');
  l.push('99999;Ligne vide;;;;');
  PLM[75056].forEach((c, i) => l.push(`${c};Paris ${i + 1};${1000 + i};${1010 + i};${1020 + i};${900 + i}`));
  l.push('69123;Lyon fictive;519127;518635;516092;445452');
  l.push('XX;Total;1;1;1;1');
  return ecrire('large.csv', `﻿${l.join('\r\n')}\r\n`);
}

// Format long « Melodi » : GEO préfixé, GEO_OBJECT, une dimension mesure à deux valeurs, champs entre guillemets.
function fixtureLong({ ambigu = false, conflit = false } = {}) {
  const l = ['"GEO";"GEO_OBJECT";"POPREF_MEASURE";"TIME_PERIOD";"OBS_VALUE";"OBS_STATUS"'];
  const m1 = ambigu ? 'MESURE_A' : 'PMUN', m2 = ambigu ? 'MESURE_B' : 'PTOT';
  for (const [geo, obj, v17, v23] of [
    ['2025-COM-01001', 'COM', 1800, 1900], ['2025-COM-69266', 'COM', 147712, 163684],
    ['2025-ARM-69386', 'ARM', 51777, 49385], ['2025-DEP-69', 'DEP', 1843319, 1900000], ['2025-COM-2B033', 'COM', 45000, 47000],
  ]) {
    l.push(`"${geo}";"${obj}";"${m1}";"2017";"${v17}";"A"`);
    l.push(`"${geo}";"${obj}";"${m1}";"2023";"${v23}";"A"`);
    l.push(`"${geo}";"${obj}";"${m2}";"2023";"${v23 + 100}";"A"`);
  }
  if (conflit) l.push(`"2025-COM-01001";"COM";"${m1}";"2023";"1999";"A"`);
  l.push('"2025-COM-01001";"COM";"' + m1 + '";"2005";"1700";"A"');
  return ecrire(`long${ambigu ? '-ambigu' : ''}${conflit ? '-conflit' : ''}.csv`, `${l.join('\n')}\n`);
}

/** Faux PostgREST en mémoire. `perdreReponse` : la n-ième insertion est enregistrée mais la réponse « se perd ». */
function fauxServeur({ lignesInitiales = [], perdreReponse = null, refuserCle = false } = {}) {
  const base = [...lignesInitiales];
  const appels = [];
  let inserts = 0;
  const fetchFn = async (url, { method, headers, body }) => {
    appels.push({ method, url });
    if (headers.apikey !== CLE) throw new Error('clé absente des en-têtes');
    if (refuserCle) return new Response(JSON.stringify({ message: `Invalid API key ${CLE}` }), { status: 401 });
    const u = new URL(url);
    if (method === 'HEAD') {
      const f = u.searchParams.get('annee');
      const n = f ? base.filter((l) => `eq.${l.annee}` === f).length : base.length;
      return new Response(null, { status: 200, headers: { 'content-range': `0-0/${n}` } });
    }
    if (method === 'GET') return new Response('[]', { status: 200 });
    if (method === 'POST') {
      const lot = JSON.parse(body);
      for (const l of lot) if (base.some((b) => b.code_commune === l.code_commune && b.annee === l.annee)) return new Response('{"code":"23505"}', { status: 409 });
      base.push(...lot);
      inserts++;
      if (perdreReponse === inserts) throw new Error('connexion coupée');
      return new Response(null, { status: 201 });
    }
    throw new Error(`méthode ${method}`);
  };
  return { base, appels, fetchFn };
}
const client = (srv) => creerClient({ url: ENV.SUPABASE_URL, cle: CLE, fetchFn: srv.fetchFn, attendreFn: async () => {}, journal: () => {} });
const muet = () => {};

test('lireGeo : codes simples, préfixés, non communaux', () => {
  assert.deepEqual(lireGeo('01001'), { code: '01001', objet: null });
  assert.deepEqual(lireGeo('1001'), { code: '01001', objet: null });
  assert.deepEqual(lireGeo(' 2a004 '), { code: '2A004', objet: null });
  assert.deepEqual(lireGeo('2025-COM-97411'), { code: '97411', objet: 'COM' });
  assert.deepEqual(lireGeo('ARM-75116'), { code: '75116', objet: 'ARM' });
  assert.deepEqual(lireGeo('2025-DEP-69'), { code: null, objet: 'DEP' });
  assert.equal(lireGeo('XX'), null);
  assert.equal(lireGeo(''), null);
});

test('lireAnnee et découpage CSV', () => {
  assert.equal(lireAnnee('2023'), 2023);
  assert.equal(lireAnnee('2023-01-01'), 2023);
  assert.equal(lireAnnee('abc'), null);
  assert.deepEqual(decouperLigne('"a;b";"c""d";e', ';'), ['a;b', 'c"d', 'e']);
});

test('analyserEntete : long, large, inconnu', () => {
  assert.equal(analyserEntete(['GEO', 'GEO_OBJECT', 'FREQ', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS']).format, 'long');
  const l = analyserEntete(['GEO', 'GEO_OBJECT', 'FREQ', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS']);
  assert.deepEqual(l.dims.map((d) => d.nom), ['FREQ']);
  const g = analyserEntete(['CODGEO', 'LIBGEO', 'PMUN23', 'PMUN2017', 'PMUN99']);
  assert.equal(g.format, 'large');
  assert.deepEqual(g.annees.map((a) => a.annee), [2023, 2017, 1999]);
  assert.throws(() => analyserEntete(['A', 'B']), /en-tête non reconnu/);
});

test('format large : normalisation, filtre d\'années, somme de Paris, lignes vides', async () => {
  const p = await preparer({ chemin: fixtureLarge(), depuis: 2006, jusqua: null, filtres: {}, sommeArrondissements: true });
  const get = (c, a) => p.lignes.find((l) => l.code_commune === c && l.annee === a);
  assert.equal(get('01001', 2023).population, 1900, '« 1 900 » lu, code 1001 → 01001');
  assert.equal(get('01001', 1999), undefined, 'PMUN99 = 1999 < 2006 : écarté');
  assert.equal(get('2A004', 2017).population, 67000);
  const somme23 = PLM[75056].reduce((s, _, i) => s + 1000 + i, 0);
  assert.deepEqual(get('75056', 2023), { code_commune: '75056', annee: 2023, population: somme23, source: SOURCE_SOMME });
  assert.equal(get('75116', 2023).source, SOURCE);
  assert.equal(get('69381', 2023), undefined, 'pas d\'arrondissement de Lyon inventé');
  assert.equal(p.sommes, 3, '75056 pour 2017, 2018, 2023');
  assert.equal(p.compteurs.valeurs_vides, 3);
  assert.equal(p.compteurs.codes_invalides, 4, 'compté par valeur : la ligne XX a 4 colonnes PMUN');
  assert.equal(p.compteurs.hors_annees, 26, 'les 26 valeurs de 1999 non vides');
  const tri = p.lignes.map((l) => `${l.code_commune}|${l.annee}`);
  assert.deepEqual(tri, [...tri].sort());
});

test('format long (Melodi) : objets non communaux écartés, mesure PMUN choisie seule, ARM gardés', async () => {
  const p = await preparer({ chemin: fixtureLong(), depuis: 2006, jusqua: null, filtres: {}, sommeArrondissements: true });
  assert.deepEqual(p.lecture.filtres, { POPREF_MEASURE: 'PMUN' });
  assert.equal(p.compteurs.non_communales, 2, 'les 2 lignes DEP retenues par la mesure');
  assert.equal(p.compteurs.hors_annees, 1, '2005 écartée');
  const v = Object.fromEntries(p.lignes.map((l) => [`${l.code_commune}|${l.annee}`, l.population]));
  assert.equal(v['69266|2023'], 163684);
  assert.equal(v['69386|2017'], 51777);
  assert.equal(v['2B033|2023'], 47000);
  assert.equal(v['69123|2023'], undefined, '1 arrondissement sur 9 : pas de somme');
  assert.equal(p.lignes.length, 8);
});

test('format long : dimension ambiguë → arrêt, puis --filtre', async () => {
  const chemin = fixtureLong({ ambigu: true });
  await assert.rejects(preparer({ chemin, depuis: 2006, filtres: {} }), /POPREF_MEASURE a plusieurs valeurs.*--filtre/);
  const p = await preparer({ chemin, depuis: 2006, filtres: { POPREF_MEASURE: 'MESURE_A' } });
  assert.equal(p.lignes.length, 8);
  await assert.rejects(preparer({ chemin, depuis: 2006, filtres: { POPREF_MEASURE: 'X' } }), /valeur absente/);
});

test('conflit de valeurs : essai en échec (code 1), import refusé sans réseau', async () => {
  const chemin = fixtureLong({ conflit: true });
  const sortie = [];
  const jamais = async () => { throw new Error('aucun appel réseau attendu'); };
  assert.equal(await principal(['--essai', '--fichier', chemin], { env: {}, fetchFn: jamais, journal: (s) => sortie.push(s) }), 1);
  assert.match(sortie.join('\n'), /"conflits": 1/);
  await assert.rejects(principal(['--fichier', chemin], { env: ENV, fetchFn: jamais, journal: muet }), /fichier incohérent/);
});

test('essai : aucun appel réseau, aucune clé nécessaire ; alertes de vraisemblance bloquent l\'import', async () => {
  const sortie = [];
  const jamais = async () => { throw new Error('aucun appel réseau attendu'); };
  assert.equal(await principal(['--essai', '--fichier', fixtureLarge()], { env: {}, fetchFn: jamais, journal: (s) => sortie.push(s) }), 0);
  const r = JSON.parse(sortie[0]);
  assert.match(r.mode, /aucune écriture/);
  assert.ok(r.alertes.length > 0, 'jeu fictif minuscule : alertes « codes » et « total »');
  assert.equal(r.temoins['64065 Ascain'][2023], 4658);
  await assert.rejects(principal(['--fichier', fixtureLarge()], { env: ENV, fetchFn: jamais, journal: muet }), /alertes de vraisemblance/);
});

test('arguments : clé refusée en argument, lot borné, options', () => {
  assert.throws(() => lireArguments(['--fichier', 'x', CLE]), /JAMAIS en argument/);
  assert.throws(() => lireArguments(['--cle', 'abc']), /JAMAIS en argument/);
  assert.throws(() => lireArguments(['eyJhbGciOiJIUzI1NiIsInR5cCI6.abc']), /JAMAIS en argument/);
  assert.throws(() => lireArguments(['--lot', '5000']), /--lot/);
  assert.throws(() => lireArguments(['--inconnu']), /argument inconnu/);
  const o = lireArguments(['--essai', '--fichier', 'f.csv', '--depuis-annee', '2010', '--filtre', 'POPREF_MEASURE=PMUN', '--sans-somme-arrondissements']);
  assert.equal(o.mode, 'essai'); assert.equal(o.depuis, 2010); assert.equal(o.sommeArrondissements, false);
  assert.deepEqual(o.filtres, { POPREF_MEASURE: 'PMUN' });
});

test('configuration : variables d\'environnement uniquement, clé publique refusée', () => {
  assert.throws(() => lireConfiguration({}), /SUPABASE_URL absente/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'http://x' }), /https/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co' }), /SERVICE_ROLE_KEY absente/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_x' }), /PUBLIQUE/);
  assert.deepEqual(lireConfiguration(ENV), { url: ENV.SUPABASE_URL, cle: CLE });
});

const lignesTest = (n) => Array.from({ length: n }, (_, i) => ({ code_commune: String(10000 + Math.floor(i / 3)).padStart(5, '0'), annee: 2021 + (i % 3), population: i + 1, source: SOURCE }));
const identite = { fichier: 'f.csv', taille: 1, depuis: 2006, jusqua: null };

test('import : table vide, lots, état terminé, relance sans effet', async () => {
  const srv = fauxServeur();
  const etat = join(dossier, 'e1.json');
  const lignes = lignesTest(250);
  const b = await importer({ client: client(srv), lignes, lot: 100, identite, cheminEtat: etat, journal: muet });
  assert.equal(b.en_base, 250);
  assert.equal(srv.appels.filter((a) => a.method === 'POST').length, 3);
  assert.equal(JSON.parse(readFileSync(etat, 'utf8')).termine, true);
  const r = await importer({ client: client(srv), lignes, lot: 100, identite, cheminEtat: etat, journal: muet });
  assert.equal(r.deja_termine, true);
  assert.equal(srv.base.length, 250);
});

test('import : table non vide sans fichier d\'état → arrêt net', async () => {
  const srv = fauxServeur({ lignesInitiales: [{ code_commune: '01001', annee: 2023, population: 1, source: 'X' }] });
  await assert.rejects(importer({ client: client(srv), lignes: lignesTest(10), lot: 100, identite, cheminEtat: join(dossier, 'e2.json'), journal: muet }),
    (e) => e instanceof ErreurArret && /contient déjà 1 lignes/.test(e.message));
});

test('import : réponse perdue après enregistrement → pas de doublon', async () => {
  const srv = fauxServeur({ perdreReponse: 2 });
  const b = await importer({ client: client(srv), lignes: lignesTest(300), lot: 100, identite, cheminEtat: join(dossier, 'e3.json'), journal: muet });
  assert.equal(b.en_base, 300);
  assert.equal(srv.base.length, 300);
});

test('import : reprise après coupure (lot en vol non enregistré), autre fichier refusé', async () => {
  const srv = fauxServeur();
  const lignes = lignesTest(300);
  const etat = join(dossier, 'e4.json');
  // 1er passage interrompu : on simule un état « 100 envoyées + 100 en vol » avec 100 lignes en base.
  srv.base.push(...lignes.slice(0, 100));
  const { empreinte } = await import('./importer-populations.mjs');
  writeFileSync(etat, JSON.stringify({ ...identite, table: TABLE, lignes: 300, empreinte: empreinte(lignes), envoyees: 100, en_vol: 100, termine: false }));
  const b = await importer({ client: client(srv), lignes, lot: 100, identite, cheminEtat: etat, journal: muet });
  assert.equal(b.en_base, 300);
  await assert.rejects(importer({ client: client(srv), lignes, lot: 100, identite: { ...identite, taille: 2 }, cheminEtat: etat, journal: muet }), /autre fichier/);
});

test('vérification : aucun écart après import, écart signalé sinon', async () => {
  const srv = fauxServeur();
  const lignes = lignesTest(30);
  await importer({ client: client(srv), lignes, lot: 100, identite, cheminEtat: join(dossier, 'e5.json'), journal: muet });
  assert.equal((await verifier({ client: client(srv), lignes, journal: muet })).ecarts, 0);
  srv.base.pop();
  assert.ok((await verifier({ client: client(srv), lignes, journal: muet })).ecarts >= 1);
});

test('la clé n\'apparaît jamais dans un message d\'erreur', async () => {
  const srv = fauxServeur({ refuserCle: true });
  await assert.rejects(client(srv).compter(), (e) => { assert.ok(!e.message.includes(CLE)); assert.match(e.message, /401/); return true; });
});

test('controler : témoins et absence de 2017 signalée', () => {
  const { lignes } = construireLignes(new Map([['64065|2023', 4658], ['64065|2018', 4300]]));
  const c = controler(lignes);
  assert.ok(c.alertes.some((a) => /2017 absente/.test(a)));
  assert.deepEqual(c.temoins['64065 Ascain'], { 2018: 4300, 2023: 4658 });
  assert.ok(!existsSync(join(dossier, 'jamais.json')));
});

test('classeur Excel (base historique) : lu via le paquet xlsx du dépôt (ignoré s\'il n\'est pas installé)', async (t) => {
  const { createRequire } = await import('node:module');
  let XLSX;
  try { XLSX = createRequire(new URL('../../package.json', import.meta.url))('xlsx'); } catch { t.skip('paquet xlsx non installé (npm install non lancé)'); return; }
  const doc = XLSX.utils.aoa_to_sheet([['Documentation fictive'], ['Variable', 'Libellé']]);
  const donnees = XLSX.utils.aoa_to_sheet([['Note fictive'], [], ['CODGEO', 'REG', 'LIBGEO', 'PMUN2023', 'PMUN2017', 'PMUN1999'],
    [1001, '84', 'A', 1900, 1800, 1500], ['64065', '75', 'Ascain fictive', 4658, 4194, 3097]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, doc, 'Documentation');
  XLSX.utils.book_append_sheet(wb, donnees, 'Donnees');
  const chemin = join(dossier, 'base.xlsx');
  XLSX.writeFile(wb, chemin);
  const p = await preparer({ chemin, depuis: 2006, filtres: {}, sommeArrondissements: true });
  assert.deepEqual(p.lignes.map((l) => `${l.code_commune}|${l.annee}|${l.population}`),
    ['01001|2017|1800', '01001|2023|1900', '64065|2017|4194', '64065|2023|4658']);
});
