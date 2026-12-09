// scripts/insee/evolution-population.test.mjs
// INSEE-POP-1 — tests du préparateur sur des fichiers SYNTHÉTIQUES (aucun réseau, aucune base) :
//   node --test scripts/insee/evolution-population.test.mjs
// Le test « classeur Excel » a besoin du paquet xlsx (déjà dans package.json) ; absent → test marqué ignoré.
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOTIFS, analyserCsv, calculer, controler, detecterMillesime, evolutionPct, genererSql, lignesAttendues,
  lireArguments, lireCodesTable, lireFeuilles, lirePassage, lirePopulations, nombre, normaliserCode, verifierMillesimes,
} from './evolution-population.mjs';

const ICI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(ICI, 'evolution-population.mjs');
const RACINE = resolve(ICI, '..', '..');
const feuille = (texte, nom = 'synthetique.csv') => [{ nom, lignes: analyserCsv(texte) }];

// ── Jeu synthétique ──────────────────────────────────────────────────────────
// 01002 (2025) = fusion en 2024 de 01002 et 01003 ; 01005 renuméroté 01004 en 2023 ; 01009 scindé en 01008 + 01010.
const ARM = Array.from({ length: 20 }, (_, i) => `751${String(i + 1).padStart(2, '0')}`);
const BASE = [
  'Historique des populations communales;;;;;;;;',
  'Source : Insee, synthétique;;;;;;;;',
  '',
  'CODGEO;REG;DEP;LIBGEO;PMUN23;PMUN22;PMUN18;PMUN17;PSDC99',
  '01001;84;01;Alpha;1100;1090;1050;1000;900',
  '01002;84;01;Commune nouvelle;3300;3200;3100;3000;2000',
  '01004;84;01;Renumérotée;"1 900";1950;1980;2000;2100',
  '01006;84;01;Vide en 2017;50;50;40;0;10',
  '01007;84;01;Sans 2017;80;80;80;;70',
  '01008;84;01;Scission A;500;500;500;500;500',
  '01010;84;01;Scission B;500;500;500;500;500',
  '2A004;94;2A;Ajaccio;72000;71000;70000;69000;60000',
  '69123;84;69;Lyon;520000;518000;515000;513000;445000',
  '13055;93;13;Marseille;877000;873000;868000;863000;798000',
  ...ARM.map((c) => `${c};11;75;Paris ${c};900;920;950;1000;1100`),
].join('\n');

const PASSAGE = [
  'Table de passage annuelle — synthétique;;;;',
  'CODGEO_2025;LIBGEO_2025;CODGEO_2024;CODGEO_2023;CODGEO_2022',
  '01001;Alpha;01001;01001;01001',
  '01002;Commune nouvelle;01002;01002;01002',
  '01002;Commune nouvelle;01002;01003;01003',
  '01004;Renumérotée;01004;01004;01005',
  '01006;Vide;01006;01006;01006',
  '01007;Sans 2017;01007;01007;01007',
  '01008;Scission A;01008;01008;01009',
  '01010;Scission B;01010;01010;01009',
  '2A004;Ajaccio;2A004;2A004;2A004',
  '69123;Lyon;69123;69123;69123',
  '13055;Marseille;13055;13055;13055',
  '75056;Paris;75056;75056;75056',
].join('\n');

const CODES_TABLE = ['code_commune,annee,source',
  ...['01001', '01002', '01003', '01005', '01006', '01007', '01009', '01099', '2A004', '69123', '69381', '13055', '13201', '75056', ...ARM]
    .map((c) => `${c},2021,FILOSOFI`),
  '64065,2022,TEST_ONLY',
].join('\n');

const base = () => lirePopulations(feuille(BASE));
const passage = () => lirePassage(feuille(PASSAGE));
const codesTable = () => lireCodesTable(feuille(CODES_TABLE));
const codesSansTest = () => [...new Set(codesTable().lignes.filter((l) => l.source !== 'TEST_ONLY').map((l) => l.code))];
const calc = (o = {}) => calculer({ pops: base().pops, passage: passage(), codes: codesSansTest(), millesimeTable: 2022,
  cogCible: 2025, debut: 2017, fin: 2023, methode: 'ramenee', ...o });
const parCode = (r) => Object.fromEntries(r.resultats.map((x) => [x.code, x]));

// ── Tests ────────────────────────────────────────────────────────────────────

test('1. utilitaires : codes, nombres, CSV', () => {
  assert.equal(normaliserCode('1001'), '01001');
  assert.equal(normaliserCode(1001), '01001');
  assert.equal(normaliserCode(' 2a004 '), '2A004');
  assert.equal(normaliserCode('7510'), '07510');
  assert.equal(normaliserCode('ABC'), null);
  assert.equal(normaliserCode(''), null);
  assert.equal(nombre('1 900'), 1900);
  assert.equal(nombre('12,5'), 12.5);
  assert.equal(nombre(''), null);
  assert.equal(nombre('n.d.'), null);
  assert.deepEqual(analyserCsv('﻿a;b\r\n"x;y";"z""q"\n\n'), [['a', 'b'], ['x;y', 'z"q']]);
  assert.deepEqual(analyserCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('2. évolution : brute et ramenée à 5 ans', () => {
  assert.equal(evolutionPct(1000, 1100, 5, 'brute'), 10);
  assert.equal(evolutionPct(1000, 1100, 6, 'ramenee'), Math.round((Math.pow(1.1, 5 / 6) - 1) * 10000) / 100);
  assert.equal(evolutionPct(1000, 1100, 6, 'ramenee'), 8.27);
  assert.equal(evolutionPct(1000, 1000, 6, 'ramenee'), 0);
  assert.equal(evolutionPct(0, 10, 6, 'ramenee'), null, 'population de départ nulle → pas de valeur');
  assert.equal(evolutionPct(null, 10, 6, 'ramenee'), null);
  assert.ok(!Object.is(evolutionPct(1000, 999.99999, 5, 'brute'), -0));
});

test('3. millésimes : règle Insee des 6 ans pour 2019–2023, colonne « 5 ans »', () => {
  assert.equal(verifierMillesimes({ debut: 2017, fin: 2023, methode: 'ramenee' }), null);
  assert.match(verifierMillesimes({ debut: 2018, fin: 2023, methode: 'ramenee' }), /au moins 6 ans/);
  assert.match(verifierMillesimes({ debut: 2018, fin: 2023, methode: 'brute' }), /au moins 6 ans/);
  assert.equal(verifierMillesimes({ debut: 2018, fin: 2023, methode: 'brute', forcerComparabilite: true }), null);
  assert.match(verifierMillesimes({ debut: 2017, fin: 2023, methode: 'brute' }), /5 ans/);
  assert.match(verifierMillesimes({ debut: 2020, fin: 2023, methode: 'ramenee', forcerComparabilite: true }), /écart de 3/);
  assert.equal(verifierMillesimes({ debut: 2013, fin: 2018, methode: 'brute' }), null);
  assert.match(verifierMillesimes({ debut: 2017, fin: 2023, methode: 'autre' }), /méthode inconnue/);
  assert.throws(() => lireArguments(['n', 's', '--population', 'a', '--passage', 'b', '--codes', 'c', '--debut', '2018']), /6 ans/);
  assert.throws(() => lireArguments(['n', 's', '--passage', 'b', '--codes', 'c']), /--population/);
  const a = lireArguments(['n', 's', '--population', 'a', '--passage', 'b', '--codes', 'c']);
  assert.deepEqual([a.debut, a.fin, a.methode, a.fusions], [2017, 2023, 'ramenee', 'nul']);
});

test('4. lecture : en-têtes après des lignes de notes, PMUNaa → années', () => {
  const b = base();
  assert.deepEqual(b.annees, [2017, 2018, 2022, 2023]);
  assert.equal(b.pops.get('01004').get(2023), 1900);
  assert.equal(b.pops.get('01007').has(2017), false);
  const p = passage();
  assert.deepEqual(p.annees, [2022, 2023, 2024, 2025]);
  assert.equal(p.lignes.length, 12);
  const t = codesTable();
  assert.equal(t.lignes.length, 35);
  assert.equal(t.lignes.find((l) => l.code === '64065').source, 'TEST_ONLY');
});

test('5. géographie de la table détectée par la table de passage', () => {
  const d = detecterMillesime(codesSansTest(), passage());
  assert.equal(d.annee, 2022);
  assert.equal(d.scores[0].trouves, 11); // 12 communes hors arrondissements, 01099 inconnue
  assert.equal(d.total, 12);
  assert.equal(d.scores.find((s) => s.annee === 2023).trouves, 9, 'en 2023, 01005 était déjà 01004 et 01009 déjà scindée');
});

test('6. calcul : correspondances, fusions, scissions, arrondissements, Paris', () => {
  const r = parCode(calc());
  const ram = (d, f) => evolutionPct(d, f, 6, 'ramenee');
  assert.equal(r['01001'].evolution, 8.27);
  assert.equal(r['01001'].motif, MOTIFS.CALCULE);
  assert.equal(r['01005'].evolution, ram(2000, 1900), 'code renuméroté 01005 → 01004');
  assert.equal(r['01005'].cible, '01004');
  for (const c of ['01002', '01003']) { assert.equal(r[c].evolution, null, c); assert.equal(r[c].motif, MOTIFS.FUSION, c); }
  assert.equal(r['01009'].motif, MOTIFS.SCISSION);
  assert.equal(r['01099'].motif, MOTIFS.ABSENT_PASSAGE);
  assert.equal(r['01006'].motif, MOTIFS.POPULATION_ABSENTE);
  assert.equal(r['01007'].motif, MOTIFS.POPULATION_ABSENTE);
  assert.equal(r['69381'].motif, MOTIFS.ARRONDISSEMENT_NON_COUVERT);
  assert.equal(r['13201'].motif, MOTIFS.ARRONDISSEMENT_NON_COUVERT);
  assert.equal(r['75101'].evolution, ram(1000, 900));
  assert.equal(r['75056'].evolution, ram(20000, 18000), 'Paris = somme des 20 arrondissements');
  assert.equal(r['75056'].popDebut, 20000);
  assert.equal(r['2A004'].evolution, ram(69000, 72000));
  assert.equal(r['69123'].evolution, ram(513000, 520000));
  assert.equal(r['64065'], undefined, 'la ligne TEST_ONLY n\'est pas traitée');
  // aucune valeur inventée : tout NULL a un motif, toute valeur vient de deux populations lues
  for (const x of Object.values(r)) {
    if (x.evolution === null) assert.notEqual(x.motif, MOTIFS.CALCULE);
    else assert.ok(x.popDebut > 0 && x.popFin >= 0);
  }
});

test('7. option --fusions perimetre-actuel : valeur de la commune nouvelle, marquée', () => {
  const r = parCode(calc({ fusions: 'perimetre-actuel' }));
  for (const c of ['01002', '01003']) {
    assert.equal(r[c].evolution, evolutionPct(3000, 3300, 6, 'ramenee'), c);
    assert.equal(r[c].motif, MOTIFS.CALCULE_PERIMETRE_ACTUEL, c);
  }
  assert.equal(r['01009'].evolution, null, 'une scission reste NULL');
});

test('8. vraisemblance : repère national, motifs, alertes', () => {
  const c = calc();
  const k = controler(c.resultats, c.nationale);
  assert.equal(k.total, 34);
  assert.equal(k.renseignes, 26); // 01001, 01005, 2A004, 69123, 13055, 75056 + 20 arrondissements de Paris
  assert.equal(k.motifs[MOTIFS.FUSION], 2);
  assert.ok(k.alertes.some((a) => /des codes ont une valeur/.test(a)), 'taux < 95 % signalé');
  // national = communes de la base + Paris par ses arrondissements, comptés une fois
  const d = 1000 + 3000 + 2000 + 500 + 500 + 69000 + 513000 + 863000 + 20000; // 01006 (0) et 01007 (vide) exclus
  assert.equal(c.nationale.popDebut, d);
});

test('9. SQL : gardes, lots, nombre de lignes attendu, aucun NULL écrit', () => {
  const c = calc();
  const renseignes = c.resultats.filter((r) => r.evolution !== null);
  const attendues = lignesAttendues(codesTable().lignes, renseignes.map((r) => r.code));
  assert.equal(attendues, 26);
  const sql = genererSql({ resultats: c.resultats, attendues, tailleLot: 10, meta: {
    genereLe: 'T', source: 'synthétique', cogCible: 2025, debut: 2017, fin: 2023, methode: 'ramenee', fusions: 'nul', millesimeTable: 2022 } });
  assert.equal((sql.match(/insert into ip1_evolution/g) ?? []).length, 3);
  assert.equal((sql.match(/^\('[0-9AB]{5}',-?\d+\.\d{2}\)[,;]$/gm) ?? []).length, 26);
  assert.match(sql, /^begin;$/m);
  assert.equal((sql.match(/^commit;$/gm) ?? []).length, 1);
  assert.match(sql, /evolution_population_5y is not null\) then/);
  assert.match(sql, /if n <> 26 then raise exception/);
  assert.match(sql, /if n <> 26 then raise exception 'INSEE-POP-1 : % lignes/);
  assert.match(sql, /not in \('TEST_ONLY', 'TEST', 'FIXTURE', 'DEMO'\)/);
  assert.ok(!/'01002'|'01003'|'69381'|'01099'/.test(sql), 'les codes sans valeur ne figurent pas dans le SQL');
  assert.ok(!/\bdelete\b|\btruncate\b|\bdrop table\b|\balter\b/i.test(sql), 'aucune instruction destructive');
  assert.ok(/\('75056',-8\.41\)/.test(sql));
});

test('10. ligne de commande de bout en bout (fichiers CSV synthétiques)', () => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'ip1-test-'));
  writeFileSync(join(dir, 'base.csv'), BASE);
  writeFileSync(join(dir, 'passage.csv'), PASSAGE);
  writeFileSync(join(dir, 'codes.csv'), CODES_TABLE);
  const r = spawnSync(process.execPath, [SCRIPT, '--population', join(dir, 'base.csv'), '--passage', join(dir, 'passage.csv'),
    '--codes', join(dir, 'codes.csv'), '--sortie', join(dir, 'sortie'), '--horodatage', '20990101000000', '--millesime-table', '2022'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /géographie détectée 2022/);
  assert.match(r.stdout, /ALERTE/);
  const sql = readFileSync(join(dir, 'sortie', '20990101000000_insee_pop1_evolution_population.sql'), 'utf8');
  assert.match(sql, /if n <> 26 then/);
  const csv = readFileSync(join(dir, 'sortie', '20990101000000_insee_pop1_valeurs.csv'), 'utf8').trim().split('\n');
  assert.equal(csv.length, 35);
  assert.ok(csv.includes('01002;;fusion_posterieure;01002;;'));
  assert.ok(existsSync(join(dir, 'sortie', '20990101000000_insee_pop1_rapport.md')));
  // refus : millésime absent de la base, et 2018 → 2023 sans --forcer-comparabilite
  const r2 = spawnSync(process.execPath, [SCRIPT, '--population', join(dir, 'base.csv'), '--passage', join(dir, 'passage.csv'),
    '--codes', join(dir, 'codes.csv'), '--sortie', join(dir, 's2'), '--debut', '2016'], { encoding: 'utf8' });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /millésime 2016 absent/);
  const r3 = spawnSync(process.execPath, [SCRIPT, '--population', join(dir, 'base.csv'), '--passage', join(dir, 'passage.csv'),
    '--codes', join(dir, 'codes.csv'), '--debut', '2018'], { encoding: 'utf8' });
  assert.equal(r3.status, 1);
  assert.match(r3.stderr, /au moins 6 ans/);
  // refus : base dans une autre géographie que la table de passage
  const passageAutre = PASSAGE.split('\n').map((l, i) => (i >= 2 ? l.replace(/^[^;]+/, '09999') : l)).join('\n');
  writeFileSync(join(dir, 'passage-autre.csv'), passageAutre);
  const r4 = spawnSync(process.execPath, [SCRIPT, '--population', join(dir, 'base.csv'), '--passage', join(dir, 'passage-autre.csv'),
    '--codes', join(dir, 'codes.csv'), '--sortie', join(dir, 's4')], { encoding: 'utf8' });
  assert.equal(r4.status, 1);
  assert.match(r4.stderr, /n'est pas en géographie 2025/);
  assert.ok(!existsSync(join(dir, 's4')), 'rien n\'est écrit en cas de refus');
  // refus : géographie de la table incertaine (< 98 %) sans --millesime-table
  const r5 = spawnSync(process.execPath, [SCRIPT, '--population', join(dir, 'base.csv'), '--passage', join(dir, 'passage.csv'),
    '--codes', join(dir, 'codes.csv'), '--sortie', join(dir, 's5')], { encoding: 'utf8' });
  assert.equal(r5.status, 1);
  assert.match(r5.stderr, /géographie de la table incertaine \(91\.67 %/);
  assert.ok(!existsSync(join(dir, 's5')));
});

let XLSX = null;
try { XLSX = createRequire(join(RACINE, 'package.json'))('xlsx'); } catch { /* paquet absent */ }

test('11. classeur Excel synthétique (onglet de documentation + codes numériques)', { skip: XLSX ? false : 'paquet xlsx absent' }, () => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'ip1-xlsx-'));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Documentation'], ['PMUN : population municipale']]), 'Documentation');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Historique des populations communales'], [],
    ['CODGEO', 'REG', 'DEP', 'LIBGEO', 'PMUN23', 'PMUN17'],
    [1001, '84', '01', 'Alpha', 1100, 1000],
    ['2A004', '94', '2A', 'Ajaccio', 72000, 69000],
  ]), 'Données');
  const f = join(dir, 'base.xlsx');
  XLSX.writeFile(wb, f);
  const b = lirePopulations(lireFeuilles(f));
  assert.equal(b.feuille, 'Données');
  assert.deepEqual(b.annees, [2017, 2023]);
  assert.equal(b.pops.get('01001').get(2017), 1000, 'code numérique 1001 → 01001');
  assert.equal(b.pops.get('2A004').get(2023), 72000);
  assert.throws(() => lireFeuilles(join(dir, 'table.zip')), /introuvable/);
  writeFileSync(join(dir, 'table.zip'), 'x');
  assert.throws(() => lireFeuilles(join(dir, 'table.zip')), /dézipper/);
});
