// scripts/dvf/importer-dvf.test.mjs
// DVF-IMPORT-1 — tests de l'importeur (Node ≥ 22.18, aucun paquet) :
//   node --test scripts/dvf/importer-dvf.test.mjs
// Parseur et mise en forme sur les VRAIS fichiers geo-dvf de C:\Users\maigr\Dev\_dvf-reel (variable DVF_REEL pour un
// autre dossier ; absent → tests marqués « ignorés », jamais « réussis ») et sur l'extrait commité (Ascain 2024).
// Idempotence et reprise : contre un PostgREST FACTICE en mémoire (aucune base, aucun réseau).
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import {
  cleLigne, creerClientRest, importerLot, lireArguments, lireConfiguration, parcourirFichier, lignesDepuisFlux,
} from './importer-dvf.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, '..', '..');
const FIXTURE = join(RACINE, 'supabase/functions/_shared/dvf/__fixtures__/geo-dvf-64065-2024.csv');
const REEL = process.env.DVF_REEL ?? resolve(RACINE, '..', '_dvf-reel');
const fichiersReels = existsSync(REEL) ? readdirSync(REEL).filter((f) => /^\d{5}-\d{4}\.csv$/.test(f)).sort() : [];

const lignesDe = (texte) => Readable.from(texte.split('\n'));
const avecFin = (texte) => texte.endsWith('\n') ? texte : texte + '\n';

// ── PostgREST factice ─────────────────────────────────────────────────────────
function baseFactice({ echouerAuLot = null } = {}) {
  const mutations = new Map();  // `${dep}|${millesime}|${cle}` → ligne
  const imports = [];
  let id = 0, lotsRecus = 0;
  const appels = [];
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const methode = init.method ?? 'GET';
    const chemin = u.pathname.replace('/rest/v1/', '');
    appels.push(`${methode} ${chemin}`);
    assert.equal(init.headers?.apikey, 'cle-de-test', 'la clé passe en en-tête, jamais dans l\'URL');
    assert.ok(!url.includes('cle-de-test'));
    const corps = init.body ? JSON.parse(init.body) : null;
    if (chemin === 'dvf_mutations' && methode === 'POST') {
      lotsRecus++;
      if (echouerAuLot != null && lotsRecus === echouerAuLot) return json({ message: 'coupure simulée' }, 400);
      assert.equal(u.searchParams.get('on_conflict'), 'code_departement,millesime,cle');
      assert.match(init.headers.Prefer, /resolution=ignore-duplicates/);
      for (const l of corps) { const k = `${l.code_departement}|${l.millesime}|${l.cle}`; if (!mutations.has(k)) mutations.set(k, l); }
      return new Response(null, { status: 201 });
    }
    if (chemin === 'dvf_imports' && methode === 'POST') {
      const rows = corps.map((r) => ({ ...r, id: ++id, debut: new Date().toISOString(), fin: r.fin ?? null }));
      imports.push(...rows);
      return json(rows, 201);
    }
    if (chemin === 'dvf_imports' && methode === 'PATCH') {
      const cible = imports.find((r) => `id=eq.${r.id}` === u.search.slice(1));
      Object.assign(cible, corps);
      return new Response(null, { status: 204 });
    }
    if (chemin === 'dvf_imports' && methode === 'GET') {
      const p = u.searchParams;
      const statuts = (p.get('statut') ?? '').replace(/^in\.\(|\)$/g, '').split(',');
      const r = imports.filter((x) => `eq.${x.millesime}` === p.get('millesime') && `eq.${x.code_departement}` === p.get('code_departement') && statuts.includes(x.statut))
        .sort((a, b) => String(b.fin).localeCompare(String(a.fin)));
      return json(r.slice(0, 1));
    }
    if (chemin === 'rpc/dvf_cles_lot') {
      const cles = [...mutations.values()].filter((l) => l.code_departement === corps.p_departement && l.millesime === corps.p_millesime)
        .map((l) => l.cle).sort().filter((k) => corps.p_apres == null || k > corps.p_apres).slice(0, corps.p_limite);
      return json(cles);
    }
    if (chemin === 'rpc/dvf_supprimer_cles') {
      let n = 0;
      for (const c of corps.p_cles) if (mutations.delete(`${corps.p_departement}|${corps.p_millesime}|${c}`)) n++;
      return json(n);
    }
    if (chemin === 'rpc/dvf_comptages') {
      const parM = {};
      for (const l of mutations.values()) if (l.code_departement === corps.p_departement) parM[l.millesime] = (parM[l.millesime] ?? 0) + 1;
      return json(Object.entries(parM).map(([m, n]) => ({ millesime: Number(m), nb_lignes: n })));
    }
    return json({ message: `route factice inconnue ${methode} ${chemin}` }, 404);
  };
  return { fetchFn, mutations, imports, appels, client: creerClientRest({ url: 'https://exemple.supabase.co', cle: 'cle-de-test', fetchFn }) };
}

let telechargements = 0;
const ouvrirTexte = (texte, etag) => async () => ({
  statut: 200, signature: { etag, last_modified: 'Tue, 01 Oct 2026 00:00:00 GMT', taille: null },
  ouvrirFlux: async () => { telechargements++; return Readable.from([gzipSync(Buffer.from(texte, 'utf8'))]); },
});
const silencieux = () => {};

// ── 1. Parseur et mise en forme ───────────────────────────────────────────────
test('1.1 extrait commité (Ascain 2024, réel) : 177 lignes retenues, 0 rejet, clés uniques et stables', async () => {
  const texte = readFileSync(FIXTURE, 'utf8');
  const cles = [];
  const c = await parcourirFichier(lignesDe(texte), 2024, (l) => { cles.push(l.cle); });
  assert.equal(c.lignes_fichier, 177);
  assert.equal(c.retenues, 177);
  assert.deepEqual(c.rejets, {});
  assert.equal(new Set(cles).size, 177);
  const cles2 = [];
  await parcourirFichier(lignesDe(texte), 2024, (l) => { cles2.push(l.cle); });
  assert.deepEqual(cles2, cles, 'mêmes clés au second passage');
  assert.equal(cles[0], cleLigne(texte.split('\n')[1], 1), 'clé = SHA-256 de la ligne brute');
});

test('1.2 mise en forme d\'une ligne réelle (types, adresse, Carrez, point)', async () => {
  const texte = readFileSync(FIXTURE, 'utf8');
  const lignes = [];
  await parcourirFichier(lignesDe(texte), 2024, (l) => { lignes.push(l); });
  for (const l of lignes) {
    assert.equal(l.millesime, 2024);
    assert.equal(l.code_departement, '64');
    assert.equal(l.code_commune, '64065');
    assert.match(l.date_mutation, /^2024-\d\d-\d\d$/);
    assert.ok(l.valeur_fonciere == null || typeof l.valeur_fonciere === 'number');
    assert.ok((l.longitude == null) === (l.latitude == null));
    if (l.longitude != null) { assert.ok(l.longitude > -1.8 && l.longitude < -1.5); assert.ok(l.latitude > 43.2 && l.latitude < 43.5); }
  }
  assert.equal(Object.keys(lignes[0]).length, 24, '24 colonnes envoyées (geog est calculée par la base)');
});

test('1.3 lignes strictement identiques : clés distinctes (rang d\'occurrence)', async () => {
  const [entete, l1] = readFileSync(FIXTURE, 'utf8').split('\n');
  const cles = [];
  const c = await parcourirFichier(lignesDe([entete, l1, l1, l1].join('\n')), 2024, (l) => { cles.push(l.cle); });
  assert.equal(c.retenues, 3);
  assert.equal(new Set(cles).size, 3);
  assert.equal(cles[0], cleLigne(l1, 1));
  assert.equal(cles[2], cleLigne(l1, 3));
});

test('1.4 gzip en flux + empreinte SHA-256 des octets compressés', async () => {
  const texte = readFileSync(FIXTURE, 'utf8');
  const gz = gzipSync(Buffer.from(texte));
  const { lignes, fin } = lignesDepuisFlux(Readable.from([gz]));
  let n = 0;
  const c = await parcourirFichier(lignes, 2024, () => { n++; });
  const { sha256, octets } = await fin;
  assert.equal(n, 177); assert.equal(c.retenues, 177);
  assert.equal(octets, gz.length);
  assert.match(sha256, /^[0-9a-f]{64}$/);
});

test('1.5 en-tête invalide → erreur explicite', async () => {
  await assert.rejects(parcourirFichier(lignesDe('a,b,c\n1,2,3\n'), 2024, () => {}), /En-tête geo-dvf invalide/);
});

test('1.6 option --sans-dependances : les lignes « Dépendance » sont écartées et comptées', async () => {
  const texte = readFileSync(FIXTURE, 'utf8');
  const c = await parcourirFichier(lignesDe(texte), 2024, () => {}, { sansDependances: true });
  assert.ok(c.rejets.dependance > 0);
  assert.equal(c.retenues + c.rejets.dependance, 177);
});

test(`1.7 les ${fichiersReels.length} CSV réels de _dvf-reel : 0 rejet, clés uniques, millésime = année des dates`, { skip: fichiersReels.length === 0 ? `dossier absent : ${REEL}` : false }, async () => {
  let total = 0;
  for (const f of fichiersReels) {
    const annee = Number(f.slice(6, 10));
    const texte = readFileSync(join(REEL, f), 'utf8');
    const attendu = avecFin(texte).split('\n').filter((l) => l.trim()).length - 1;
    const cles = new Set();
    const c = await parcourirFichier(lignesDe(texte), annee, (l) => {
      cles.add(l.cle);
      assert.equal(l.date_mutation.slice(0, 4), String(annee), `${f} : date hors millésime`);
      assert.equal(l.code_commune, f.slice(0, 5));
    });
    assert.equal(c.lignes_fichier, attendu, f);
    assert.equal(c.retenues, attendu, f);
    assert.deepEqual(c.rejets, {}, f);
    assert.equal(cles.size, attendu, `${f} : clés uniques`);
    total += attendu;
  }
  assert.ok(total > 0);
});

// ── 2. Idempotence et reprise (PostgREST factice) ─────────────────────────────
const TEXTE = readFileSync(FIXTURE, 'utf8');

test('2.1 premier import : toutes les lignes, suivi « termine », compte vérifié', async () => {
  const b = baseFactice();
  const r = await importerLot({ client: b.client, millesime: 2024, dep: '64', url: 'u', ouvrir: ouvrirTexte(TEXTE, '"v1"'), journal: silencieux, options: { lot: 50, paralleles: 3 } });
  assert.equal(r.statut, 'termine');
  assert.equal(b.mutations.size, 177);
  assert.equal(r.inserees, 177);
  const suivi = b.imports.at(-1);
  assert.equal(suivi.statut, 'termine');
  assert.equal(suivi.nb_en_base, 177);
  assert.match(suivi.empreinte_sha256, /^[0-9a-f]{64}$/);
  assert.equal(b.appels.filter((a) => a === 'POST dvf_mutations').length, 4, '177 lignes en lots de 50 → 4 envois');
});

test('2.2 relance, fichier inchangé (même ETag) : sauté sans rien écrire', async () => {
  const b = baseFactice();
  const o = { client: b.client, millesime: 2024, dep: '64', url: 'u', journal: silencieux, options: { lot: 50 } };
  await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"') });
  const n = b.appels.length;
  const t = telechargements;
  const r = await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"') });
  assert.equal(r.statut, 'inchange');
  assert.equal(telechargements, t, 'fichier inchangé : rien n\'est téléchargé');
  assert.equal(b.mutations.size, 177);
  assert.deepEqual(b.appels.slice(n), ['GET dvf_imports'], 'une seule lecture du suivi');
});

test('2.3 relance forcée du même fichier : 0 insertion, 0 suppression, aucun doublon (idempotence)', async () => {
  const b = baseFactice();
  const o = { client: b.client, millesime: 2024, dep: '64', url: 'u', journal: silencieux };
  await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"'), options: { lot: 50 } });
  const r = await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"'), options: { lot: 50, forcer: true } });
  assert.equal(r.statut, 'termine');
  assert.equal(r.inserees, 0);
  assert.equal(r.supprimees, 0);
  assert.equal(b.mutations.size, 177);
});

test('2.4 nouvelle publication (10 lignes retirées, 1 ajoutée, 1 doublée) : +2 −10, base = fichier', async () => {
  const b = baseFactice();
  const o = { client: b.client, millesime: 2024, dep: '64', url: 'u', journal: silencieux, options: { lot: 40 } };
  await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"') });
  const lignes = TEXTE.split('\n');
  const nouvelle = lignes[5].replace(/^[^,]+,/, '2024-999999,');
  const modifie = [lignes[0], ...lignes.slice(11).filter((l) => l.trim()), nouvelle, lignes[20]].join('\n');
  const r = await importerLot({ ...o, ouvrir: ouvrirTexte(modifie, '"v2"') });
  assert.equal(r.statut, 'termine');
  assert.equal(r.inserees, 2);
  assert.equal(r.supprimees, 10);
  assert.equal(b.mutations.size, 177 - 10 + 2);
  const attendues = new Set();
  await parcourirFichier(lignesDe(modifie), 2024, (l) => { attendues.add(l.cle); });
  assert.deepEqual(new Set([...b.mutations.values()].map((l) => l.cle)), attendues);
});

test('2.5 coupure au 3e envoi : suivi « echec », la relance termine sans doublon', async () => {
  const b = baseFactice({ echouerAuLot: 3 });
  const o = { client: b.client, millesime: 2024, dep: '64', url: 'u', journal: silencieux, options: { lot: 30, paralleles: 1 } };
  await assert.rejects(importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"') }), /coupure simulée/);
  assert.equal(b.imports.at(-1).statut, 'echec');
  assert.ok(b.mutations.size > 0 && b.mutations.size < 177, `import partiel : ${b.mutations.size}`);
  const partiel = b.mutations.size;
  const r = await importerLot({ ...o, ouvrir: ouvrirTexte(TEXTE, '"v1"') });
  assert.equal(r.statut, 'termine');
  assert.equal(r.inserees, 177 - partiel, 'seules les lignes manquantes sont envoyées');
  assert.equal(b.mutations.size, 177);
});

test('2.6 fichier absent (404, ex. Alsace-Moselle) : « absent » noté une seule fois', async () => {
  const b = baseFactice();
  const ouvrir = async () => ({ statut: 404, signature: {}, ouvrirFlux: null });
  const o = { client: b.client, millesime: 2024, dep: '57', url: 'u', ouvrir, journal: silencieux };
  assert.equal((await importerLot(o)).statut, 'absent');
  assert.equal((await importerLot(o)).statut, 'absent');
  assert.equal(b.imports.filter((x) => x.statut === 'absent').length, 1);
});

test('2.7 deux départements, deux millésimes : lots indépendants', async () => {
  const b = baseFactice();
  const o = { client: b.client, url: 'u', journal: silencieux, options: { lot: 100 } };
  await importerLot({ ...o, millesime: 2024, dep: '64', ouvrir: ouvrirTexte(TEXTE, '"a"') });
  await importerLot({ ...o, millesime: 2023, dep: '64', ouvrir: ouvrirTexte(TEXTE.replaceAll(',2024-', ',2023-'), '"b"') });
  assert.equal(b.mutations.size, 354);
  const r = await importerLot({ ...o, millesime: 2024, dep: '64', ouvrir: ouvrirTexte(TEXTE.split('\n').slice(0, 51).join('\n'), '"c"') });
  assert.equal(r.supprimees, 127);
  assert.equal(b.mutations.size, 354 - 127, 'le millésime 2023 n\'est pas touché');
});

// ── 3. Arguments et configuration ─────────────────────────────────────────────
test('3.1 arguments', () => {
  assert.deepEqual(lireArguments(['--essai', '--departement', '2a', '--annee', '2024']).departement, '2A');
  assert.equal(lireArguments(['--verifier']).mode, 'verifier');
  assert.deepEqual(lireArguments(['--annees', '2021,2022']).annees, [2021, 2022]);
  assert.equal(lireArguments(['--lot', '999999']).lot, 5000);
  assert.equal(lireArguments(['--sans-dependances']).sansDependances, true);
  assert.throws(() => lireArguments(['--inconnu']), /argument inconnu/);
});

test('3.2 configuration : clé lue dans l\'environnement seulement, erreur claire sinon', () => {
  const c = lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co/' }, ICI);
  assert.equal(c.url, 'https://x.supabase.co');
  assert.equal(c.cle, '');
  assert.throws(() => creerClientRest(c), /SUPABASE_SERVICE_ROLE_KEY absente/);
});
