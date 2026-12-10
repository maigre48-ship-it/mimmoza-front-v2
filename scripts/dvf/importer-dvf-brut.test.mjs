// scripts/dvf/importer-dvf-brut.test.mjs
// DVF-IMPORT-A — tests de l'importeur au format brut DGFiP (Node ≥ 22, aucun paquet) :
//   node --test scripts/dvf/importer-dvf-brut.test.mjs
// Aucune base, aucun réseau : l'envoi passe par un PostgREST FACTICE en mémoire. Le fichier exemple
// __fixtures__/valeursfoncieres-exemple-fabrique.txt est INVENTÉ (communes, voies, montants fictifs).
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COLONNES, ENTETES_DGFIP, ErreurArret, analyserEntete, controlerTable, creerClient, dateVersNombre, detecterEncodage,
  essai, importer, lignesDepuisOctets, lignesFichier, lireArguments, lireConfiguration, lireEtat, normaliserEntete,
  parcourir, periodeEffective, principal, verifier, versObjet, decouper,
} from './importer-dvf-brut.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const EXEMPLE = join(ICI, '__fixtures__', 'valeursfoncieres-exemple-fabrique.txt');
const TEXTE_EXEMPLE = readFileSync(EXEMPLE, 'utf8');
const ENTETE_DGFIP_BRUT = TEXTE_EXEMPLE.split(/\r?\n/)[0];
const PERIODE_S2 = periodeEffective('dvf_2025_s2');
const CLE = 'eyJcle-de-test.factice.signature';
const BOM = String.fromCharCode(0xfeff);

// Colonnes de public.dvf_2025_s1 lues le 10/12/2026 (information_schema.columns, ordre ordinal_position).
const COLONNES_BASE_20261210 = 'identifiant_document, reference_document, articles_cgi_1, articles_cgi_2, articles_cgi_3, '
  + 'articles_cgi_4, articles_cgi_5, no_disposition, date_mutation, nature_mutation, valeur_fonciere, no_voie, btq, type_voie, '
  + 'code_voie, voie, code_postal, commune, code_departement, code_commune, prefixe_section, section, no_plan, no_volume, lot1, '
  + 'surface_carrez_lot1, lot2, surface_carrez_lot2, lot3, surface_carrez_lot3, lot4, surface_carrez_lot4, lot5, '
  + 'surface_carrez_lot5, nombre_lots, code_type_local, type_local, identifiant_local, surface_reelle_bati, '
  + 'nombre_pieces_principales, nature_culture, nature_culture_speciale, surface_terrain';

const depuisTexte = (t) => lignesDepuisOctets([Buffer.from(t, 'utf8')], 'utf-8');
const ligne = (o = {}) => { const v = Array(43).fill(''); for (const [k, x] of Object.entries(o)) v[k] = x; return v.join('|'); };
/** Fichier synthétique de n lignes (2e semestre 2025) + `horsPeriode` lignes de mars 2025 intercalées. */
function fichierSynthetique(n, { horsPeriode = 0 } = {}) {
  const l = [ENTETE_DGFIP_BRUT];
  for (let i = 0; i < n; i++) {
    if (i < horsPeriode) l.push(ligne({ 8: '15/03/2025', 9: 'Vente', 10: '1,00', 18: '01', 19: '1' }));
    l.push(ligne({ 7: String(i).padStart(6, '0'), 8: `${String(1 + (i % 28)).padStart(2, '0')}/${String(7 + (i % 6)).padStart(2, '0')}/2025`,
      9: 'Vente', 10: `${1000 + i},00`, 18: i % 3 ? '01' : '2A', 19: String(i % 900), 36: i % 2 ? 'Maison' : '' }));
  }
  return l.join('\n') + '\n';
}

// ── PostgREST factice ─────────────────────────────────────────────────────────
function baseFactice({ tables = { dvf_2025_s2: [] }, pannes = {} } = {}) {
  const appels = [];
  let posts = 0;
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const methode = init.method ?? 'GET';
    const table = u.pathname.replace('/rest/v1/', '');
    appels.push({ methode, table, prefer: init.headers?.Prefer ?? null, n: init.body ? JSON.parse(init.body).length : null });
    assert.equal(init.headers?.apikey, CLE, 'la clé passe en en-tête apikey');
    assert.equal(init.headers?.Authorization, `Bearer ${CLE}`);
    assert.ok(!url.includes(CLE), 'jamais de clé dans l\'URL');
    if (!tables[table]) return new Response(JSON.stringify({ code: '42P01', message: `relation "public.${table}" does not exist` }), { status: 404 });
    const lignes = tables[table];
    if (methode === 'HEAD') {
      assert.equal(init.headers.Prefer, 'count=exact');
      const f = u.searchParams.get('code_departement');
      const n = f == null ? lignes.length
        : f === 'is.null' ? lignes.filter((l) => l.code_departement == null).length
          : lignes.filter((l) => l.code_departement === f.replace(/^eq\./, '')).length;
      return new Response(null, { status: 200, headers: { 'content-range': `0-0/${n}` } });
    }
    if (methode === 'GET') {
      assert.deepEqual(u.searchParams.get('select').split(','), [...COLONNES]);
      return new Response('[]', { status: 200 });
    }
    if (methode === 'POST') {
      posts++;
      assert.equal(init.headers.Prefer, 'return=minimal');
      const p = pannes[posts];
      if (p === 'reseau') throw new TypeError('fetch failed (coupure simulée)');
      if (p === 503) return new Response('{"message":"service indisponible"}', { status: 503 });
      if (p === 401) return new Response(`{"message":"Invalid API key ${CLE}"}`, { status: 401 });
      lignes.push(...JSON.parse(init.body));
      if (p === 'apres-commit-504') return new Response('passerelle', { status: 504 });
      return new Response(null, { status: 201 });
    }
    throw new Error(`appel inattendu ${methode} ${url}`);
  };
  return { fetchFn, tables, appels, posts: () => posts };
}
const client = (b, journal = () => {}) => creerClient({ url: 'https://exemple.supabase.co', cle: CLE, fetchFn: b.fetchFn, attendreFn: async () => {}, journal, attentes: [10, 20, 40] });

function dossierTemp() {
  const d = mkdtempSync(join(tmpdir(), 'dvf-a-test-'));
  return { d, fin: () => rmSync(d, { recursive: true, force: true }) };
}

// ── En-tête ───────────────────────────────────────────────────────────────────
test('colonnes : identiques à information_schema de dvf_2025_s1 (43, même ordre) et 1 en-tête DGFiP par colonne', () => {
  assert.equal(COLONNES.join(', '), COLONNES_BASE_20261210);
  assert.equal(COLONNES.length, 43);
  assert.equal(ENTETES_DGFIP.length, 43);
  assert.equal(new Set(ENTETES_DGFIP).size, 43);
});

test('en-tête : l\'en-tête DGFiP est reconnu (aussi avec BOM, CRLF retiré, « | » final, casse et accents)', () => {
  assert.equal(analyserEntete(ENTETE_DGFIP_BRUT).ok, true);
  assert.equal(analyserEntete(`${BOM}${ENTETE_DGFIP_BRUT}`).ok, true);
  assert.equal(analyserEntete(`${ENTETE_DGFIP_BRUT}|`).ok, true);
  assert.equal(analyserEntete(ENTETE_DGFIP_BRUT.toUpperCase().replace('Reference', 'Référence')).ok, true);
  assert.equal(normaliserEntete('B/T/Q'), 'b t q');
  assert.equal(normaliserEntete('Surface Carrez du 1er lot'), 'surface carrez du 1er lot');
  assert.equal(normaliserEntete('Surface réelle bâti'), 'surface reelle bati');
});

test('en-tête : colonne manquante, inversée ou en trop → refus avec la position', () => {
  const champs = ENTETE_DGFIP_BRUT.split('|');
  const manquante = analyserEntete(champs.filter((c) => c !== 'No Volume').join('|'));
  assert.equal(manquante.ok, false);
  assert.equal(manquante.ecarts[0].position, 24);
  assert.equal(manquante.ecarts[0].colonne, 'no_volume');
  const inv = [...champs]; [inv[16], inv[17]] = [inv[17], inv[16]];
  const r = analyserEntete(inv.join('|'));
  assert.deepEqual(r.ecarts.map((e) => e.position), [17, 18]);
  assert.equal(analyserEntete(`${ENTETE_DGFIP_BRUT}|Colonne nouvelle`).ok, false);
});

test('en-tête inattendu : le parcours s\'arrête avant toute ligne', async () => {
  const vu = [];
  await assert.rejects(parcourir(depuisTexte('a|b|c\n' + ligne({ 8: '01/07/2025' })), { surLigne: (o) => vu.push(o) }), /en-tête inattendu \(3 champs pour 43\)/);
  assert.equal(vu.length, 0);
});

// ── Valeurs ───────────────────────────────────────────────────────────────────
test('valeurs : texte à l\'identique, seul le champ vide devient NULL', () => {
  const o = versObjet(decouper(ligne({ 7: '000001', 8: '09/01/2025', 10: '183000,00', 16: '1170', 18: '01', 19: '173', 14: 'B005', 13: ' ' })));
  assert.equal(o.no_disposition, '000001');
  assert.equal(o.valeur_fonciere, '183000,00');
  assert.equal(o.code_postal, '1170');
  assert.equal(o.code_commune, '173');
  assert.equal(o.code_departement, '01');
  assert.equal(o.type_voie, ' ', 'pas de trim');
  assert.equal(o.btq, null);
  assert.equal(Object.keys(o).length, 43);
});

// ── Dates et périodes ─────────────────────────────────────────────────────────
test('dates : JJ/MM/AAAA strict, dates impossibles refusées', () => {
  assert.equal(dateVersNombre('01/07/2025'), 20250701);
  assert.equal(dateVersNombre('31/12/2025'), 20251231);
  assert.equal(dateVersNombre('31/02/2025'), null);
  assert.equal(dateVersNombre('2025-07-01'), null);
  assert.equal(dateVersNombre(''), null);
});

test('périodes : défaut = période de la table, options incluses dans la période, sinon refus', () => {
  assert.deepEqual(periodeEffective('dvf_2025_s2'), { depuis: 20250701, jusqu_au: 20251231 });
  assert.deepEqual(periodeEffective('dvf_2026_s1'), { depuis: 20260101, jusqu_au: 20260630 });
  assert.deepEqual(periodeEffective('dvf_2025_s2', '01/07/2025'), { depuis: 20250701, jusqu_au: 20251231 });
  assert.deepEqual(periodeEffective('dvf_2025_s2', '01/09/2025', '30/09/2025'), { depuis: 20250901, jusqu_au: 20250930 });
  assert.throws(() => periodeEffective('dvf_2025_s2', '01/06/2025'), /hors de celle de dvf_2025_s2/);
  assert.throws(() => periodeEffective('dvf_2026_s1', null, '01/07/2026'), /hors de celle/);
  assert.throws(() => periodeEffective('dvf_2025_s2', '1/7/2025'), /JJ\/MM\/AAAA/);
  assert.throws(() => periodeEffective('dvf_2025_s2', '01/10/2025', '01/09/2025'), /postérieur/);
  assert.deepEqual(periodeEffective(null, '01/07/2025'), { depuis: 20250701, jusqu_au: 99991231 });
});

test('filtrage : bornes incluses, lignes hors période comptées et jamais transmises', async () => {
  const vus = [];
  const c = await parcourir(depuisTexte(TEXTE_EXEMPLE), { periode: PERIODE_S2, surLigne: (o) => vus.push(o.date_mutation) });
  assert.equal(c.lignes_donnees, 8);
  assert.equal(c.retenues, 6);
  assert.equal(c.hors_periode, 2);
  assert.ok(vus.includes('01/07/2025') && vus.includes('31/12/2025'));
  assert.ok(!vus.includes('30/06/2025') && !vus.includes('15/03/2025'));
});

// ── Table refusée ─────────────────────────────────────────────────────────────
test('refus de dvf_2025_s1 sous toutes ses graphies, et de toute table inconnue', () => {
  for (const t of ['dvf_2025_s1', 'public.dvf_2025_s1', 'DVF_2025_S1', ' dvf_2025_s1 ']) assert.throws(() => controlerTable(t), /REFUS/);
  assert.throws(() => controlerTable('dvf_mutations'), /non prise en charge/);
  assert.throws(() => controlerTable(null), /--table obligatoire/);
  assert.equal(controlerTable('public.dvf_2026_s1'), 'dvf_2026_s1');
});

test('refus de dvf_2025_s1 par le point d\'entrée : aucun appel réseau', async () => {
  let appels = 0;
  await assert.rejects(principal(['--fichier', EXEMPLE, '--table', 'dvf_2025_s1'], {
    env: { SUPABASE_URL: 'https://exemple.supabase.co', SUPABASE_SERVICE_ROLE_KEY: CLE }, fetchFn: async () => { appels++; }, journal: () => {},
  }), /REFUS/);
  assert.equal(appels, 0);
});

// ── Arguments et configuration ────────────────────────────────────────────────
test('arguments : lot borné à 100..1000, clé en argument refusée', () => {
  assert.equal(lireArguments(['--lot', '500']).lot, 500);
  assert.equal(lireArguments([]).lot, 1000);
  assert.throws(() => lireArguments(['--lot', '5000']), /entre 100 et 1000/);
  assert.throws(() => lireArguments(['--lot', '50']), /entre 100 et 1000/);
  assert.throws(() => lireArguments(['--cle', 'x']), /JAMAIS en argument/);
  assert.throws(() => lireArguments(['--fichier', 'eyJhbGciOiJIUzI1NiJ9.e30.x']), /JAMAIS en argument/);
  assert.throws(() => lireArguments(['sb_secret_abcdef']), /JAMAIS en argument/);
  assert.equal(lireArguments(['--jusqu-au', '31/12/2025']).jusquAu, '31/12/2025');
});

test('configuration : uniquement les variables d\'environnement ; clé publique refusée', () => {
  assert.throws(() => lireConfiguration({}), /SUPABASE_URL absente/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co' }), /SUPABASE_SERVICE_ROLE_KEY absente/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_x' }), /PUBLIQUE/);
  assert.throws(() => lireConfiguration({ SUPABASE_URL: 'x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }), /https/);
  assert.deepEqual(lireConfiguration({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'k' }), { url: 'https://x.supabase.co', cle: 'k' });
});

// ── Encodage ──────────────────────────────────────────────────────────────────
test('encodage : UTF-8 et latin-1 détectés ; latin-1 décodé correctement', async () => {
  assert.equal(detecterEncodage(Buffer.from('Dépendance|x\n', 'utf8')), 'utf-8');
  assert.equal(detecterEncodage(Buffer.from('Dépendance|x\n', 'latin1')), 'latin1');
  assert.equal(detecterEncodage(Buffer.from(`${BOM}abc\n`, 'utf8')), 'utf-8');
  // échantillon coupé au milieu d'un caractère UTF-8 : toujours UTF-8
  const b = Buffer.from('a\néé', 'utf8');
  assert.equal(detecterEncodage(b.subarray(0, b.length - 1)), 'utf-8');
  const l = [];
  for await (const x of lignesDepuisOctets([Buffer.from('Vente en l\'état futur d\'achèvement\r\nDépendance', 'latin1')], 'latin1')) l.push(x.texte);
  assert.deepEqual(l, ['Vente en l\'état futur d\'achèvement', 'Dépendance']);
});

test('encodage : caractère UTF-8 coupé entre deux morceaux, CRLF retiré, octet latin-1 en UTF-8 → arrêt avec n° de ligne', async () => {
  const u = Buffer.from('en-tête\r\nDépendance\r\n', 'utf8');
  const i = u.indexOf(0xc3, 10);
  const l = [];
  for await (const x of lignesDepuisOctets([u.subarray(0, i + 1), u.subarray(i + 1)], 'utf-8')) l.push(x);
  assert.deepEqual(l.map((x) => x.texte), ['en-tête', 'Dépendance']);
  assert.deepEqual(l.map((x) => x.numero), [1, 2]);
  const mauvais = Buffer.concat([Buffer.from('a\nb\n', 'utf8'), Buffer.from('Dépendance\n', 'latin1')]);
  await assert.rejects((async () => { for await (const _ of lignesDepuisOctets([mauvais], 'utf-8')); })(), /vers la ligne 3 : relancer avec --encodage latin1/);
});

// ── Mode --essai ──────────────────────────────────────────────────────────────
test('--essai sur le fichier exemple fabriqué : comptes, dates, départements, formats', async () => {
  const r = await essai({ ouvrirLignes: () => lignesFichier(EXEMPLE, 'utf-8'), periode: PERIODE_S2, encodage: 'utf-8', origine: EXEMPLE, table: 'dvf_2025_s2' });
  assert.equal(r.lignes_donnees, 8);
  assert.equal(r.retenues, 6);
  assert.equal(r.hors_periode, 2);
  assert.equal(r.dates_fichier, '15/03/2025 → 31/12/2025');
  assert.equal(r.dates_retenues, '01/07/2025 → 31/12/2025');
  assert.deepEqual(r.par_departement, { 'dep 01': 2, 'dep 2A': 1, 'dep 75': 2, 'dep 971': 1 });
  assert.deepEqual(r.formats.valeur_fonciere, { virgule_2_decimales: 5, vide: 1, autre: 0 });
  assert.deepEqual(r.formats.longueur_code_postal, { 4: 2, 5: 4 });
  assert.equal(r.formats.type_local['Dépendance'], 1);
  assert.equal(r.echantillon.length, 3);
  assert.equal(r.echantillon[0].date_mutation, '01/07/2025');
  assert.equal(r.lots_a_envoyer, 1);
  assert.deepEqual(r.erreurs, []);
});

test('--essai : la copie latin-1 du fichier exemple donne exactement le même résultat (point d\'entrée, détection)', async () => {
  const t = dossierTemp();
  try {
    const f = join(t.d, 'exemple-latin1.txt');
    writeFileSync(f, Buffer.from(TEXTE_EXEMPLE, 'latin1'));
    const sorties = [];
    const code = await principal(['--essai', '--fichier', f, '--table', 'dvf_2025_s2'], { env: {}, fetchFn: async () => { throw new Error('aucun réseau en essai'); }, journal: (s) => sorties.push(s) });
    assert.equal(code, 0);
    const r = JSON.parse(sorties[0]);
    assert.equal(r.encodage, 'latin1');
    const u = await essai({ ouvrirLignes: () => lignesFichier(EXEMPLE, 'utf-8'), periode: PERIODE_S2 });
    for (const k of ['retenues', 'hors_periode', 'par_departement', 'formats', 'echantillon']) assert.deepEqual(r[k], JSON.parse(JSON.stringify(u[k])), k);
  } finally { t.fin(); }
});

test('--essai : lignes mal formées et dates illisibles comptées (l\'import, lui, s\'arrête)', async () => {
  const t = `${ENTETE_DGFIP_BRUT}\n${ligne({ 8: '01/07/2025' })}\na|b\n${ligne({ 8: '2025-07-01' })}\n`;
  const r = await essai({ ouvrirLignes: () => depuisTexte(t), periode: PERIODE_S2 });
  assert.equal(r.retenues, 1);
  assert.equal(r.mal_formees, 1);
  assert.equal(r.dates_illisibles, 1);
  assert.deepEqual(r.erreurs.map((e) => e.ligne), [3, 4]);
  await assert.rejects(parcourir(depuisTexte(t), { periode: PERIODE_S2 }), /ligne 3 : 2 champs au lieu de 43/);
});

// ── Envoi simulé : lots ───────────────────────────────────────────────────────
test('envoi : découpage en lots (250 lignes, lots de 100 → 100 + 100 + 50), hors période jamais envoyées', async () => {
  const b = baseFactice();
  const t = dossierTemp();
  try {
    const texte = fichierSynthetique(250, { horsPeriode: 7 });
    const r = await importer({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 100, ouvrirLignes: () => depuisTexte(texte),
      identite: { fichier: 'synth.txt', taille: texte.length }, cheminEtat: join(t.d, 'etat.json'), journal: () => {} });
    assert.deepEqual(b.appels.filter((a) => a.methode === 'POST').map((a) => a.n), [100, 100, 50]);
    assert.equal(b.tables.dvf_2025_s2.length, 250);
    assert.equal(r.en_base, 250);
    assert.ok(b.tables.dvf_2025_s2.every((l) => l.date_mutation.endsWith('/2025') && !l.date_mutation.includes('/03/')));
    assert.equal(lireEtat(join(t.d, 'etat.json')).termine, true);
  } finally { t.fin(); }
});

test('envoi : le fichier exemple arrive en base à l\'identique (texte), vide → NULL', async () => {
  const b = baseFactice();
  const t = dossierTemp();
  try {
    await importer({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 4, ouvrirLignes: () => lignesFichier(EXEMPLE, 'utf-8'),
      identite: { fichier: 'exemple.txt', taille: 1 }, cheminEtat: join(t.d, 'e.json'), journal: () => {} });
    const s2 = b.tables.dvf_2025_s2;
    assert.deepEqual(b.appels.filter((a) => a.methode === 'POST').map((a) => a.n), [4, 2]);
    assert.equal(s2.length, 6);
    const paris = s2.find((l) => l.date_mutation === '31/12/2025');
    assert.equal(paris.valeur_fonciere, null);
    assert.equal(paris.nature_mutation, 'Vente en l\'état futur d\'achèvement');
    const ain = s2.find((l) => l.date_mutation === '01/07/2025');
    assert.equal(ain.valeur_fonciere, '123456,78');
    assert.equal(ain.code_postal, '1999');
    assert.equal(ain.no_disposition, '000001');
    assert.equal(ain.surface_carrez_lot1, '45,50');
    assert.deepEqual(Object.keys(ain), [...COLONNES]);
  } finally { t.fin(); }
});

// ── Envoi simulé : erreurs et reprise ─────────────────────────────────────────
test('5xx : nouvel essai à délai croissant puis succès', async () => {
  const b = baseFactice({ pannes: { 1: 503, 2: 503 } });
  const attentes = [];
  const c = creerClient({ url: 'https://exemple.supabase.co', cle: CLE, fetchFn: b.fetchFn, attendreFn: async (ms) => { attentes.push(ms); }, journal: () => {} });
  await c.inserer('dvf_2025_s2', [versObjet(decouper(ligne({ 8: '01/07/2025' })))]);
  assert.deepEqual(attentes, [1000, 2000]);
  assert.equal(b.tables.dvf_2025_s2.length, 1);
});

test('4xx : arrêt net au premier refus, message clair, clé jamais affichée', async () => {
  const b = baseFactice({ pannes: { 1: 401 } });
  const journaux = [];
  const e = await client(b, (s) => journaux.push(s)).inserer('dvf_2025_s2', [{}]).catch((x) => x);
  assert.ok(e instanceof ErreurArret);
  assert.match(e.message, /HTTP 401 — clé refusée/);
  assert.ok(!e.message.includes(CLE), 'clé masquée');
  assert.match(e.message, /\*\*\*/);
  assert.equal(b.posts(), 1, 'aucun nouvel essai sur 4xx');
  const absente = await client(baseFactice({ tables: {} })).compter('dvf_2026_s1').catch((x) => x);
  assert.match(absente.message, /HTTP 404 — table introuvable : migration non appliquée \(M2/);
});

test('reprise : coupure réseau persistante au 2e lot → arrêt ; relance → reprend au 2e lot, aucun doublon', async () => {
  const texte = fichierSynthetique(250);
  const t = dossierTemp();
  try {
    const etat = join(t.d, 'etat.json');
    const b = baseFactice({ pannes: { 2: 'reseau', 3: 'reseau', 4: 'reseau', 5: 'reseau' } });
    const args = { table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 100, ouvrirLignes: () => depuisTexte(texte), identite: { fichier: 's.txt', taille: texte.length }, cheminEtat: etat, journal: () => {} };
    await assert.rejects(importer({ client: client(b), ...args }), /abandon après 4 essais/);
    const e = lireEtat(etat);
    assert.equal(e.envoyees, 100);
    assert.equal(e.en_vol.n, 100);
    assert.equal(b.tables.dvf_2025_s2.length, 100);
    // relance : même base (les pannes sont épuisées)
    const r = await importer({ client: client(b), ...args });
    assert.equal(r.en_base, 250);
    assert.equal(new Set(b.tables.dvf_2025_s2.map((l) => l.no_disposition)).size, 250, 'aucun doublon');
    const relance = await importer({ client: client(b), ...args });
    assert.equal(relance.deja_termine, true);
  } finally { t.fin(); }
});

test('reprise : lot enregistré mais réponse perdue (504 après écriture) → détecté par comptage, pas de renvoi', async () => {
  const texte = fichierSynthetique(150);
  const t = dossierTemp();
  try {
    const b = baseFactice({ pannes: { 1: 'apres-commit-504' } });
    const r = await importer({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 100, ouvrirLignes: () => depuisTexte(texte),
      identite: { fichier: 's.txt', taille: 1 }, cheminEtat: join(t.d, 'e.json'), journal: () => {} });
    assert.equal(r.en_base, 150);
    assert.equal(b.posts(), 2, '1er lot non renvoyé');
  } finally { t.fin(); }
});

test('reprise : arrêt brutal pendant un lot (état « en vol ») déjà écrit en base → la relance l\'enjambe', async () => {
  const texte = fichierSynthetique(250);
  const t = dossierTemp();
  try {
    const etat = join(t.d, 'etat.json');
    const b = baseFactice();
    const args = { table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 100, ouvrirLignes: () => depuisTexte(texte), identite: { fichier: 's.txt', taille: 1 }, cheminEtat: etat, journal: () => {} };
    await importer({ client: client(b), ...args });
    // On simule : le processus est tué juste après l'écriture du 2e lot, avant la mise à jour de l'état.
    b.tables.dvf_2025_s2.length = 200;
    writeFileSync(etat, JSON.stringify({ ...lireEtat(etat), ligne: 101, envoyees: 100, en_vol: { jusqu_a: 201, n: 100 }, termine: false }));
    const r = await importer({ client: client(b), ...args });
    assert.equal(r.en_base, 250);
    assert.equal(new Set(b.tables.dvf_2025_s2.map((l) => l.no_disposition)).size, 250);
  } finally { t.fin(); }
});

test('sécurité : table non vide sans fichier d\'état → refus ; état d\'un autre fichier → refus ; incohérence → refus', async () => {
  const texte = fichierSynthetique(10);
  const t = dossierTemp();
  try {
    const etat = join(t.d, 'etat.json');
    const b = baseFactice({ tables: { dvf_2025_s2: [{ code_departement: '01' }] } });
    const args = { table: 'dvf_2025_s2', periode: PERIODE_S2, lot: 100, ouvrirLignes: () => depuisTexte(texte), identite: { fichier: 's.txt', taille: 1 }, cheminEtat: etat, journal: () => {} };
    await assert.rejects(importer({ client: client(b), ...args }), /contient déjà 1 lignes/);
    assert.equal(existsSync(etat), false);
    writeFileSync(etat, JSON.stringify({ fichier: 'autre.txt', taille: 1, table: 'dvf_2025_s2', depuis: 20250701, jusqu_au: 20251231, ligne: 1, envoyees: 0 }));
    await assert.rejects(importer({ client: client(b), ...args }), /« fichier » = autre\.txt/);
    writeFileSync(etat, JSON.stringify({ fichier: 's.txt', taille: 1, table: 'dvf_2025_s2', depuis: 20250701, jusqu_au: 20251231, ligne: 1, envoyees: 0, en_vol: null }));
    await assert.rejects(importer({ client: client(b), ...args }), /incohérence : 1 lignes en base pour 0/);
  } finally { t.fin(); }
});

// ── --verifier ────────────────────────────────────────────────────────────────
test('--verifier : comptes par département et total, fichier ↔ base', async () => {
  const b = baseFactice();
  const t = dossierTemp();
  try {
    const ouvrirLignes = () => lignesFichier(EXEMPLE, 'utf-8');
    await importer({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, ouvrirLignes, identite: { fichier: 'e', taille: 1 }, cheminEtat: join(t.d, 'e.json'), journal: () => {} });
    const ok = await verifier({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, ouvrirLignes, journal: () => {} });
    assert.equal(ok.ecarts, 0);
    assert.equal(ok.total_base, 6);
    assert.deepEqual(ok.departements.map((d) => `${d.dep}:${d.base}`), ['01:2', '2A:1', '75:2', '971:1']);
    b.tables.dvf_2025_s2.pop();
    const ko = await verifier({ client: client(b), table: 'dvf_2025_s2', periode: PERIODE_S2, ouvrirLignes, journal: () => {} });
    assert.equal(ko.ecarts, 2, '1 département + le total');
  } finally { t.fin(); }
});

// ══ DVF-IMPORT-A2 : table dvf_2025_s1b (remplacement du 1er semestre 2025) et contrôle des doublons ══════════════
// Tests AJOUTÉS (les 26 tests ci-dessus sont inchangés). Import placé ici : les déclarations import sont remontées.
import { CLE_DISTINCTE, PERIODES, TABLES_REFUSEES, empreinteCle, resumerDistinctes } from './importer-dvf-brut.mjs';

const PERIODE_S1B = periodeEffective('dvf_2025_s1b');

test('A2 · période de dvf_2025_s1b imposée : 01/01/2025 → 30/06/2025, options incluses seulement', () => {
  assert.deepEqual(Object.keys(PERIODES), ['dvf_2025_s1b', 'dvf_2025_s2', 'dvf_2026_s1']);
  assert.deepEqual(PERIODE_S1B, { depuis: 20250101, jusqu_au: 20250630 });
  assert.deepEqual(periodeEffective('dvf_2025_s1b', '01/03/2025', '31/03/2025'), { depuis: 20250301, jusqu_au: 20250331 });
  assert.throws(() => periodeEffective('dvf_2025_s1b', null, '01/07/2025'), /hors de celle de dvf_2025_s1b/);
  assert.throws(() => periodeEffective('dvf_2025_s1b', '31/12/2024'), /hors de celle de dvf_2025_s1b/);
  assert.equal(controlerTable('public.DVF_2025_S1B'), 'dvf_2025_s1b');
  assert.equal(controlerTable(' dvf_2025_s1b '), 'dvf_2025_s1b');
});

test('A2 · refus de dvf_2025_s1 maintenu (toutes graphies, tous modes) ; la sauvegarde dvf_2025_s1_ancienne non plus', async () => {
  assert.deepEqual([...TABLES_REFUSEES], ['dvf_2025_s1']);
  assert.throws(() => controlerTable('dvf_2025_s1'), /REFUS.*dvf_2025_s1b/);
  for (const t of ['dvf_2025_s1_ancienne', 'public.dvf_2025_s1_ancienne', 'dvf_2025_s1_typed', 'dvf_all', 'dvf']) {
    assert.throws(() => controlerTable(t), /non prise en charge/, t);
  }
  let appels = 0;
  const env = { SUPABASE_URL: 'https://exemple.supabase.co', SUPABASE_SERVICE_ROLE_KEY: CLE };
  const fetchFn = async () => { appels++; return new Response(null, { status: 201 }); };
  for (const mode of [[], ['--verifier'], ['--essai']]) {
    await assert.rejects(principal([...mode, '--fichier', EXEMPLE, '--table', 'DVF_2025_S1'], { env, fetchFn, journal: () => {} }), /REFUS/, mode.join(' '));
  }
  assert.equal(appels, 0, 'aucun appel réseau');
});

test('A2 · filtrage s1b sur le fichier exemple : 15/03 et 30/06 retenues, 01/07 et suivantes exclues', async () => {
  const vus = [];
  const c = await parcourir(depuisTexte(TEXTE_EXEMPLE), { periode: PERIODE_S1B, surLigne: (o) => vus.push(o.date_mutation) });
  assert.equal(c.lignes_donnees, 8);
  assert.equal(c.retenues, 2);
  assert.equal(c.hors_periode, 6);
  assert.deepEqual(vus.sort(), ['15/03/2025', '30/06/2025']);
  assert.deepEqual(c.par_departement, { '01': 1, 75: 1 });
});

test('A2 · import vers dvf_2025_s1b : seules les lignes du 1er semestre partent, et uniquement vers s1b', async () => {
  const b = baseFactice({ tables: { dvf_2025_s1b: [] } });
  const t = dossierTemp();
  try {
    const r = await importer({ client: client(b), table: 'dvf_2025_s1b', periode: PERIODE_S1B, lot: 100, ouvrirLignes: () => lignesFichier(EXEMPLE, 'utf-8'),
      identite: { fichier: 'exemple.txt', taille: 1 }, cheminEtat: join(t.d, 's1b.json'), journal: () => {} });
    assert.equal(r.en_base, 2);
    assert.deepEqual(b.tables.dvf_2025_s1b.map((l) => l.date_mutation).sort(), ['15/03/2025', '30/06/2025']);
    assert.ok(b.appels.every((a) => a.table === 'dvf_2025_s1b'), 'aucun appel vers une autre table');
    const v = await verifier({ client: client(b), table: 'dvf_2025_s1b', periode: PERIODE_S1B, ouvrirLignes: () => lignesFichier(EXEMPLE, 'utf-8'), journal: () => {} });
    assert.equal(v.ecarts, 0);
    assert.equal(v.total_fichier, 2);
  } finally { t.fin(); }
});

/** Fichier du 1er semestre 2025 avec doublons légitimes (lignes strictement identiques) et quasi-doublons. */
function fichierAvecDoublons() {
  const vente = { 7: '000001', 8: '10/02/2025', 9: 'Vente', 10: '300000,00', 18: '92', 19: '51', 21: 'AB', 22: '12', 36: 'Appartement', 38: '40' };
  const l = [ENTETE_DGFIP_BRUT];
  l.push(ligne(vente), ligne(vente), ligne(vente));                       // 3 lignes identiques (même mutation) → 1 distincte
  l.push(ligne({ ...vente, 11: '7', 15: 'RUE X' }));                       // diffère hors clé (no_voie, voie) → même clé
  l.push(ligne({ ...vente, 24: '5' }));                                     // lot1 différent → nouvelle clé
  l.push(ligne({ ...vente, 38: '' }));                                      // surface vide (NULL) ≠ 40 → nouvelle clé
  l.push(ligne({ ...vente, 18: '75', 19: '116' }), ligne({ ...vente, 18: '75', 19: '116' })); // Paris 16e : 2 identiques
  l.push(ligne({ ...vente, 8: '01/07/2025' }));                             // hors période s1b
  return l.join('\n') + '\n';
}

test('A2 · --distinctes : lignes et distinctes par département sur la clé de 11 colonnes (NULL ≡ NULL)', async () => {
  assert.deepEqual([...CLE_DISTINCTE], ['date_mutation', 'no_disposition', 'valeur_fonciere', 'code_commune', 'section', 'no_plan', 'lot1',
    'type_local', 'surface_reelle_bati', 'surface_terrain', 'nature_culture']);
  for (const k of CLE_DISTINCTE) assert.ok(COLONNES.includes(k), k);
  const r = await essai({ ouvrirLignes: () => depuisTexte(fichierAvecDoublons()), periode: PERIODE_S1B, distinctes: true });
  assert.equal(r.retenues, 8);
  assert.equal(r.hors_periode, 1);
  assert.deepEqual(r.distinctes.par_departement, { 75: [2, 1], 92: [6, 3] });
  assert.deepEqual(r.distinctes.total, [8, 4]);
  const sans = await essai({ ouvrirLignes: () => depuisTexte(fichierAvecDoublons()), periode: PERIODE_S1B });
  assert.equal(sans.distinctes, undefined, 'calcul seulement sur demande');
  assert.notEqual(empreinteCle({ surface_reelle_bati: null }), empreinteCle({ surface_reelle_bati: '0' }));
  assert.equal(empreinteCle({ lot1: null, voie: 'A' }), empreinteCle({ lot1: null, voie: 'B' }), 'colonnes hors clé ignorées');
  assert.equal(resumerDistinctes(null), null);
});

test('A2 · l\'import reproduit les doublons du fichier À L\'IDENTIQUE (ni dédoublonnage, ni ligne en plus)', async () => {
  const b = baseFactice({ tables: { dvf_2025_s1b: [] } });
  const t = dossierTemp();
  try {
    const texte = fichierAvecDoublons();
    await importer({ client: client(b), table: 'dvf_2025_s1b', periode: PERIODE_S1B, lot: 100, ouvrirLignes: () => depuisTexte(texte),
      identite: { fichier: 'doublons.txt', taille: texte.length }, cheminEtat: join(t.d, 'd.json'), journal: () => {} });
    const base = b.tables.dvf_2025_s1b;
    const parDep = {};
    for (const o of base) {
      const e = (parDep[o.code_departement] ??= { lignes: 0, cles: new Set() });
      e.lignes++;
      e.cles.add(empreinteCle(o));
    }
    assert.deepEqual(Object.fromEntries(Object.entries(parDep).map(([k, e]) => [k, [e.lignes, e.cles.size]])), { 75: [2, 1], 92: [6, 3] },
      'base = fichier : mêmes lignes, mêmes distinctes');
  } finally { t.fin(); }
});

test('A2 · --distinctes : seulement avec --essai ; sortie JSON du point d\'entrée', async () => {
  assert.equal(lireArguments(['--essai', '--distinctes']).distinctes, true);
  assert.throws(() => lireArguments(['--distinctes']), /ne va qu'avec --essai/);
  assert.throws(() => lireArguments(['--verifier', '--distinctes']), /ne va qu'avec --essai/);
  const sorties = [];
  const code = await principal(['--essai', '--distinctes', '--fichier', EXEMPLE, '--table', 'dvf_2025_s1b'],
    { env: {}, fetchFn: async () => { throw new Error('aucun réseau en essai'); }, journal: (s) => sorties.push(s) });
  assert.equal(code, 0);
  const r = JSON.parse(sorties[0]);
  assert.equal(r.periode, '01/01/2025 → 30/06/2025');
  assert.deepEqual(r.distinctes.par_departement, { '01': [1, 1], 75: [1, 1] });
});
