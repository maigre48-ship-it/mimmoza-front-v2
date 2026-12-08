#!/usr/bin/env node
// scripts/insee/evolution-population.mjs
// =============================================================================
// INSEE-POP-1 — Prépare l'alimentation de public.insee_socioeco_communes.evolution_population_5y
// (évolution de la population municipale, en %, « sur 5 ans »), SANS rien écrire en base.
//
// Entrées (téléchargées à la main sur insee.fr, voir docs/mon-petit-promoteur/INSEE-POP-1-journal.md) :
//   --population  base-pop-historiques-1876-2023.xlsx   (Insee, « Historique des populations communales »,
//                 géographie au 1er janvier 2025, colonnes PMUNaa = population municipale de l'année 20aa)
//   --passage     table_passage_annuelle_2025.xlsx      (Insee, « Tables de passage des communes », dézippée)
//   --codes       export CSV de la table (code_commune, annee, source), requête
//                 supabase/migrations_a_decider/20261208230000_insee_pop1_evolution_population.export-codes.sql
// Les trois fichiers peuvent aussi être des CSV (séparateur ; , ou tabulation).
//
// Sorties (dossier --sortie, par défaut ..\insee-pop-1-sortie, HORS du dépôt) :
//   <horodatage>_insee_pop1_evolution_population.sql  mise à jour par lots, gardée (à coller dans l'éditeur SQL)
//   <horodatage>_insee_pop1_valeurs.csv               une ligne par code de la table : valeur ou motif du NULL
//   <horodatage>_insee_pop1_rapport.md                contrôles de vraisemblance, à lire AVANT de coller le SQL
//
// Calcul (par défaut) : millésimes 2017 → 2023, « ramené à 5 ans » :
//   evolution = ((P2023 / P2017) ^ (5 / 6) − 1) × 100, arrondi à 2 décimales.
// Pourquoi pas 2018 → 2023 : l'Insee demande, à cause du report de l'enquête 2021, de comparer les millésimes
// 2019 à 2023 à des millésimes distants d'AU MOINS 6 ans. --methode brute --debut 2018 reste possible avec
// --forcer-comparabilite (décision à prendre par Albé, voir le journal).
//
// Fusions de communes : la base historique est en géographie 2025, la table Mimmoza dans une géographie plus
// ancienne (millésime détecté automatiquement grâce à la table de passage). Une commune absorbée après ce
// millésime (ou le chef-lieu dont le périmètre a changé) reste à NULL par défaut : sa population propre n'existe
// plus dans la source. Aucune valeur n'est inventée.
//
// Usage (PowerShell, depuis la racine du dépôt) :
//   node scripts/insee/evolution-population.mjs --population "$HOME\Downloads\base-pop-historiques-1876-2023.xlsx" `
//     --passage "$HOME\Downloads\table_passage_annuelle_2025\table_passage_annuelle_2025.xlsx" `
//     --codes "$HOME\Downloads\insee_socioeco_codes.csv"
// Aucun réseau, aucune clé, aucune écriture en base. Paquet utilisé : xlsx (déjà dans package.json).
// =============================================================================

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url));
export const RACINE_DEPOT = resolve(ICI, '..', '..');

export const SOURCES_TEST = ['TEST_ONLY', 'TEST', 'FIXTURE', 'DEMO'];
export const MOTIFS = Object.freeze({
  CALCULE: 'calcule',
  CALCULE_PERIMETRE_ACTUEL: 'calcule_perimetre_actuel',
  ABSENT_PASSAGE: 'absent_table_de_passage',
  SCISSION: 'scission',
  FUSION: 'fusion_posterieure',
  POPULATION_ABSENTE: 'population_absente',
  ARRONDISSEMENT_NON_COUVERT: 'arrondissement_non_couvert',
  CODE_INVALIDE: 'code_invalide',
});

const ARM_PARIS = /^751(0[1-9]|1[0-9]|20)$/;
const ARM_LYON_MARSEILLE = /^(6938[1-9]|132(0[1-9]|1[0-6]))$/;
const CODES_ARM_PARIS = Array.from({ length: 20 }, (_, i) => `751${String(i + 1).padStart(2, '0')}`);

// ── Petites fonctions pures ──────────────────────────────────────────────────

/** Code commune Insee sur 5 caractères (01001, 2A004), ou null. Rajoute le 0 qu'Excel enlève parfois. */
export function normaliserCode(v) {
  if (v === null || v === undefined) return null;
  let s = String(v).trim().toUpperCase();
  if (/^\d{4}$/.test(s)) s = '0' + s;
  return /^(\d{5}|2[AB]\d{3})$/.test(s) ? s : null;
}

/** Nombre depuis 12345, "12 345", "12345,0" ; sinon null. */
export function nombre(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/[\s  ]/g, '').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

const arrondir2 = (x) => { const r = Math.round(x * 100) / 100; return Object.is(r, -0) ? 0 : r; };

/** Évolution en % : brute (fin/début − 1) ou ramenée à 5 ans ((fin/début)^(5/écart) − 1). */
export function evolutionPct(pDebut, pFin, ecartAnnees, methode) {
  if (!(pDebut > 0) || !(pFin >= 0) || !(ecartAnnees > 0)) return null;
  const ratio = pFin / pDebut;
  const x = methode === 'brute' ? ratio - 1 : Math.pow(ratio, 5 / ecartAnnees) - 1;
  return arrondir2(x * 100);
}

/** Refuse les couples de millésimes contraires à la méthode (null si tout va bien, sinon le message). */
export function verifierMillesimes({ debut, fin, methode, forcerComparabilite = false }) {
  if (!Number.isInteger(debut) || !Number.isInteger(fin) || fin <= debut) return `millésimes invalides : ${debut} → ${fin}`;
  if (methode !== 'brute' && methode !== 'ramenee') return `méthode inconnue : ${methode} (brute | ramenee)`;
  const ecart = fin - debut;
  if (ecart < 5) return `écart de ${ecart} an(s) : l'Insee ne compare les recensements que sur 5 ans au moins`;
  if (methode === 'brute' && ecart !== 5) return `méthode brute sur ${ecart} ans : la colonne est « 5 ans » (utiliser --methode ramenee)`;
  if (!forcerComparabilite && fin >= 2019 && fin <= 2023 && ecart < 6) {
    return `${debut} → ${fin} : l'Insee demande au moins 6 ans d'écart pour les millésimes 2019 à 2023 (report de l'enquête 2021). `
      + 'Utiliser --debut ' + (fin - 6) + ' --methode ramenee, ou --forcer-comparabilite (décision à tracer).';
  }
  return null;
}

// ── Lecture des fichiers ─────────────────────────────────────────────────────

/** Analyse CSV minimale (guillemets, BOM, séparateur ; , ou tabulation détecté). */
export function analyserCsv(texte) {
  const t = texte.replace(/^﻿/, '');
  const premiere = t.split(/\r?\n/).find((l) => l.trim() !== '') ?? '';
  const compte = (c) => premiere.split(c).length - 1;
  const sep = [';', '\t', ','].sort((a, b) => compte(b) - compte(a))[0];
  const lignes = [];
  let ligne = [], champ = '', guillemets = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (guillemets) {
      if (c === '"' && t[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') guillemets = false;
      else champ += c;
    } else if (c === '"') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      ligne.push(champ); lignes.push(ligne); ligne = []; champ = '';
    } else champ += c;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes.filter((l) => l.some((c) => String(c).trim() !== ''));
}

/** Lit un CSV ou un classeur Excel : [{ nom, lignes: tableau de tableaux }]. */
export function lireFeuilles(chemin) {
  if (!existsSync(chemin)) throw new Error(`fichier introuvable : ${chemin}`);
  const ext = extname(chemin).toLowerCase();
  if (ext === '.zip') throw new Error(`${basename(chemin)} est un zip : le dézipper d'abord (Expand-Archive), puis donner le .xlsx`);
  if (ext === '.xlsx' || ext === '.xls') {
    const require = createRequire(resolve(RACINE_DEPOT, 'package.json'));
    let XLSX;
    try { XLSX = require('xlsx'); } catch { throw new Error('paquet « xlsx » introuvable : lancer « npm install » à la racine du dépôt, ou enregistrer le fichier en CSV'); }
    const classeur = XLSX.read(readFileSync(chemin), { type: 'buffer', dense: true });
    return classeur.SheetNames.map((nom) => ({
      nom, lignes: XLSX.utils.sheet_to_json(classeur.Sheets[nom], { header: 1, raw: true, defval: '', blankrows: false }),
    }));
  }
  return [{ nom: basename(chemin), lignes: analyserCsv(readFileSync(chemin, 'utf8')) }];
}

const entete = (c) => String(c ?? '').trim().toUpperCase();

function chercherEntete(feuilles, predicat, quoi) {
  for (const f of feuilles) {
    const max = Math.min(f.lignes.length, 60);
    for (let i = 0; i < max; i++) {
      const cellules = (f.lignes[i] ?? []).map(entete);
      if (predicat(cellules)) return { feuille: f, index: i, cellules };
    }
  }
  throw new Error(`en-tête introuvable (${quoi}) dans : ${feuilles.map((f) => f.nom).join(', ')}`);
}

/** Base historique : Map code → Map(année → population municipale). Colonnes CODGEO + PMUNaa (ou PMUNaaaa). */
export function lirePopulations(feuilles) {
  const { feuille, index, cellules } = chercherEntete(
    feuilles, (c) => c.includes('CODGEO') && c.some((x) => /^PMUN\d{2}(\d{2})?$/.test(x)), 'CODGEO + PMUNaa');
  const iCode = cellules.indexOf('CODGEO');
  const colonnes = [];
  cellules.forEach((x, i) => {
    const m = /^PMUN(\d{2}|\d{4})$/.exec(x);
    if (m) colonnes.push({ i, annee: m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]) });
  });
  const pops = new Map();
  let ignorees = 0;
  for (const l of feuille.lignes.slice(index + 1)) {
    const code = normaliserCode(l[iCode]);
    if (!code) { ignorees++; continue; }
    const parAnnee = new Map();
    for (const { i, annee } of colonnes) { const n = nombre(l[i]); if (n !== null) parAnnee.set(annee, n); }
    pops.set(code, parAnnee);
  }
  return { pops, annees: colonnes.map((c) => c.annee).sort((a, b) => a - b), feuille: feuille.nom, ignorees };
}

/** Table de passage annuelle : colonnes CODGEO_aaaa ; renvoie les années et, par ligne, { année: code }. */
export function lirePassage(feuilles) {
  const { feuille, index, cellules } = chercherEntete(
    feuilles, (c) => c.filter((x) => /^CODGEO_\d{4}$/.test(x)).length >= 2, 'au moins deux colonnes CODGEO_aaaa');
  const colonnes = [];
  cellules.forEach((x, i) => { const m = /^CODGEO_(\d{4})$/.exec(x); if (m) colonnes.push({ i, annee: Number(m[1]) }); });
  const lignes = [];
  for (const l of feuille.lignes.slice(index + 1)) {
    const o = {};
    for (const { i, annee } of colonnes) { const c = normaliserCode(l[i]); if (c) o[annee] = c; }
    if (Object.keys(o).length) lignes.push(o);
  }
  return { annees: colonnes.map((c) => c.annee).sort((a, b) => a - b), lignes, feuille: feuille.nom };
}

/** Export de la table : [{ code, annee, source }] (colonne code_commune obligatoire). */
export function lireCodesTable(feuilles) {
  const { feuille, index, cellules } = chercherEntete(feuilles, (c) => c.includes('CODE_COMMUNE'), 'code_commune');
  const iCode = cellules.indexOf('CODE_COMMUNE');
  const iAnnee = cellules.indexOf('ANNEE');
  const iSource = cellules.indexOf('SOURCE');
  const lignes = [];
  const invalides = [];
  for (const l of feuille.lignes.slice(index + 1)) {
    const brut = l[iCode];
    const code = normaliserCode(brut);
    if (!code) { if (String(brut ?? '').trim() !== '') invalides.push(String(brut)); continue; }
    lignes.push({ code, annee: iAnnee >= 0 ? nombre(l[iAnnee]) : null, source: iSource >= 0 ? String(l[iSource] ?? '').trim() : '' });
  }
  return { lignes, invalides };
}

// ── Calcul ───────────────────────────────────────────────────────────────────

export const estArrondissement = (c) => ARM_PARIS.test(c) || ARM_LYON_MARSEILLE.test(c);

/** Millésime du COG de la table : la colonne CODGEO_aaaa qui reconnaît le plus de codes (hors arrondissements). */
export function detecterMillesime(codes, passage) {
  const communes = [...new Set(codes)].filter((c) => !estArrondissement(c));
  const scores = passage.annees.map((annee) => {
    const connus = new Set(passage.lignes.map((l) => l[annee]).filter(Boolean));
    return { annee, trouves: communes.filter((c) => connus.has(c)).length };
  });
  // À égalité, le plus récent (les codes n'ont pas changé entre ces millésimes).
  scores.sort((a, b) => b.trouves - a.trouves || b.annee - a.annee);
  return { annee: scores[0]?.annee ?? null, taux: communes.length ? (scores[0]?.trouves ?? 0) / communes.length : 0, scores, total: communes.length };
}

/**
 * Calcule l'évolution pour chaque code de la table.
 * @returns {{ resultats: Array<{code, evolution, motif, cible, popDebut, popFin}>, nationale }}
 */
export function calculer({ pops, passage, codes, millesimeTable, cogCible, debut, fin, methode, fusions = 'nul' }) {
  const ecart = fin - debut;
  const popsCalc = new Map(pops);
  // Paris : la base ne donne que les arrondissements ; la commune 75056 = leur somme (même périmètre).
  if (!popsCalc.has('75056') && CODES_ARM_PARIS.every((c) => pops.has(c))) {
    const somme = new Map();
    for (const a of [debut, fin]) {
      if (CODES_ARM_PARIS.every((c) => pops.get(c).has(a))) somme.set(a, CODES_ARM_PARIS.reduce((s, c) => s + pops.get(c).get(a), 0));
    }
    popsCalc.set('75056', somme);
  }
  const avant = new Map(); // code au millésime de la table → Set(code cible)
  const apres = new Map(); // code cible → Set(code au millésime de la table)
  for (const l of passage.lignes) {
    const a = l[millesimeTable], c = l[cogCible];
    if (!a || !c) continue;
    if (!avant.has(a)) avant.set(a, new Set());
    avant.get(a).add(c);
    if (!apres.has(c)) apres.set(c, new Set());
    apres.get(c).add(a);
  }
  const popsDe = (cible) => {
    const p = popsCalc.get(cible);
    const d = p?.get(debut), f = p?.get(fin);
    return d > 0 && f >= 0 ? { d, f } : null;
  };
  const resultats = [];
  for (const code of [...new Set(codes)].sort()) {
    const r = { code, evolution: null, motif: null, cible: null, popDebut: null, popFin: null };
    resultats.push(r);
    if (!normaliserCode(code)) { r.motif = MOTIFS.CODE_INVALIDE; continue; }
    let cible = null;
    let motifOk = MOTIFS.CALCULE;
    if (ARM_LYON_MARSEILLE.test(code)) { r.motif = MOTIFS.ARRONDISSEMENT_NON_COUVERT; continue; }
    if (ARM_PARIS.test(code)) cible = code;
    else {
      const cibles = avant.get(code);
      if (!cibles) { r.motif = MOTIFS.ABSENT_PASSAGE; continue; }
      if (cibles.size > 1) { r.motif = MOTIFS.SCISSION; continue; }
      cible = [...cibles][0];
      if (apres.get(cible).size > 1) {
        if (fusions !== 'perimetre-actuel') { r.motif = MOTIFS.FUSION; r.cible = cible; continue; }
        motifOk = MOTIFS.CALCULE_PERIMETRE_ACTUEL;
      }
    }
    r.cible = cible;
    const p = popsDe(cible);
    if (!p) { r.motif = MOTIFS.POPULATION_ABSENTE; continue; }
    r.popDebut = p.d; r.popFin = p.f;
    r.evolution = evolutionPct(p.d, p.f, ecart, methode);
    r.motif = r.evolution === null ? MOTIFS.POPULATION_ABSENTE : motifOk;
  }
  // Repère national : toutes les communes de la base (hors arrondissements de Paris, déjà dans 75056).
  let sd = 0, sf = 0;
  for (const [code, p] of pops) {
    if (estArrondissement(code)) continue;
    const d = p.get(debut), f = p.get(fin);
    if (d > 0 && f >= 0) { sd += d; sf += f; }
  }
  if (!pops.has('75056')) for (const c of CODES_ARM_PARIS) { const p = pops.get(c); if (p?.get(debut) > 0 && p?.get(fin) >= 0) { sd += p.get(debut); sf += p.get(fin); } }
  return { resultats, nationale: { popDebut: sd, popFin: sf, evolution: sd > 0 ? evolutionPct(sd, sf, ecart, methode) : null } };
}

/** Contrôles de vraisemblance sur les valeurs calculées. */
export function controler(resultats, nationale) {
  const v = resultats.filter((r) => r.evolution !== null).map((r) => r.evolution).sort((a, b) => a - b);
  const q = (p) => v.length ? v[Math.min(v.length - 1, Math.floor(p * (v.length - 1)))] : null;
  const motifs = {};
  for (const r of resultats) motifs[r.motif] = (motifs[r.motif] ?? 0) + 1;
  const alertes = [];
  const taux = resultats.length ? v.length / resultats.length : 0;
  if (taux < 0.95) alertes.push(`seulement ${(taux * 100).toFixed(1)} % des codes ont une valeur (attendu ≥ 95 %)`);
  if (nationale.evolution === null || nationale.evolution < -3 || nationale.evolution > 8) alertes.push(`évolution nationale invraisemblable : ${nationale.evolution} %`);
  if (v.length && (v[0] < -80 || v[v.length - 1] > 300)) alertes.push(`valeurs extrêmes : min ${v[0]} %, max ${v[v.length - 1]} %`);
  const extremes = resultats.filter((r) => r.evolution !== null && Math.abs(r.evolution) >= 25)
    .sort((a, b) => Math.abs(b.evolution) - Math.abs(a.evolution)).slice(0, 30);
  return {
    total: resultats.length, renseignes: v.length, taux, motifs, alertes, extremes, nationale,
    min: v[0] ?? null, p01: q(0.01), mediane: q(0.5), p99: q(0.99), max: v[v.length - 1] ?? null,
    moyenne: v.length ? arrondir2(v.reduce((s, x) => s + x, 0) / v.length) : null,
  };
}

// ── Production du SQL ────────────────────────────────────────────────────────

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Nombre de lignes de la table (hors sources de test) que la mise à jour doit toucher. */
export function lignesAttendues(lignesTable, codesRenseignes) {
  const set = new Set(codesRenseignes);
  return lignesTable.filter((l) => set.has(l.code) && !SOURCES_TEST.includes(l.source)).length;
}

export function genererSql({ resultats, attendues, meta, tailleLot = 1000 }) {
  const valeurs = resultats.filter((r) => r.evolution !== null);
  const testsSql = SOURCES_TEST.map(lit).join(', ');
  const out = [];
  out.push(`-- INSEE-POP-1 — Alimentation de public.insee_socioeco_communes.evolution_population_5y`);
  out.push(`-- FICHIER GÉNÉRÉ par scripts/insee/evolution-population.mjs le ${meta.genereLe} — NE PAS MODIFIER À LA MAIN.`);
  out.push(`-- Source : Insee, ${meta.source} (géographie au 1er janvier ${meta.cogCible}).`);
  out.push(`-- Millésimes : ${meta.debut} → ${meta.fin}, méthode « ${meta.methode} »${meta.methode === 'ramenee' ? ` : ((P${meta.fin}/P${meta.debut})^(5/${meta.fin - meta.debut}) − 1) × 100` : ` : (P${meta.fin}/P${meta.debut} − 1) × 100`}, 2 décimales.`);
  out.push(`-- Géographie de la table détectée : ${meta.millesimeTable}. Fusions : ${meta.fusions}.`);
  out.push(`-- ${valeurs.length} codes renseignés sur ${resultats.length} ; ${attendues} lignes de la table attendues (sources de test exclues).`);
  out.push(`-- À coller UNE FOIS dans l'éditeur SQL, APRÈS la vérification « avant ». Tout ou rien : la moindre garde`);
  out.push(`-- en échec annule l'ensemble. Retour arrière : 20261208230000_insee_pop1_evolution_population.rollback.sql`);
  out.push(`-- Note : le déclencheur trg_insee_socioeco_updated_at met updated_at à jour sur les lignes touchées.`);
  out.push('');
  out.push('begin;');
  out.push(`set local lock_timeout = '5s';`);
  out.push('');
  out.push(`-- Garde 1 : la colonne doit être entièrement vide (sinon le retour arrière ne serait plus exact).`);
  out.push(`do $$ begin`);
  out.push(`  if exists (select 1 from public.insee_socioeco_communes where evolution_population_5y is not null) then`);
  out.push(`    raise exception 'INSEE-POP-1 : evolution_population_5y contient déjà des valeurs — rien n''est modifié';`);
  out.push(`  end if;`);
  out.push(`end $$;`);
  out.push('');
  out.push(`create temp table ip1_evolution (code_commune text primary key, evolution numeric(9,2) not null) on commit drop;`);
  for (let i = 0; i < valeurs.length; i += tailleLot) {
    const lot = valeurs.slice(i, i + tailleLot);
    out.push(`-- lot ${i / tailleLot + 1} (${lot.length} valeurs)`);
    out.push(`insert into ip1_evolution (code_commune, evolution) values`);
    out.push(lot.map((r) => `(${lit(r.code)},${r.evolution.toFixed(2)})`).join(',\n') + ';');
  }
  out.push('');
  out.push(`-- Garde 2 : toutes les valeurs sont chargées ; Garde 3 : le nombre de lignes mises à jour est celui attendu.`);
  out.push(`do $$`);
  out.push(`declare n bigint;`);
  out.push(`begin`);
  out.push(`  select count(*) into n from ip1_evolution;`);
  out.push(`  if n <> ${valeurs.length} then raise exception 'INSEE-POP-1 : % valeurs chargées au lieu de ${valeurs.length}', n; end if;`);
  out.push(`  update public.insee_socioeco_communes t`);
  out.push(`     set evolution_population_5y = e.evolution`);
  out.push(`    from ip1_evolution e`);
  out.push(`   where t.code_commune = e.code_commune`);
  out.push(`     and coalesce(t.source, '') not in (${testsSql});`);
  out.push(`  get diagnostics n = row_count;`);
  out.push(`  if n <> ${attendues} then raise exception 'INSEE-POP-1 : % lignes mises à jour au lieu de ${attendues} — tout est annulé', n; end if;`);
  out.push(`  raise notice 'INSEE-POP-1 : % lignes mises à jour', n;`);
  out.push(`end $$;`);
  out.push('');
  out.push('commit;');
  out.push('');
  out.push(`-- Contrôle immédiat (attendu : renseignees = ${attendues}).`);
  out.push(`select count(*) as lignes, count(evolution_population_5y) as renseignees, min(evolution_population_5y), max(evolution_population_5y)`);
  out.push(`  from public.insee_socioeco_communes;`);
  return out.join('\n') + '\n';
}

export function genererCsvValeurs(resultats) {
  const l = ['code_commune;evolution_population_5y;motif;code_cog_cible;pop_debut;pop_fin'];
  for (const r of resultats) l.push([r.code, r.evolution ?? '', r.motif, r.cible ?? '', r.popDebut ?? '', r.popFin ?? ''].join(';'));
  return l.join('\n') + '\n';
}

export function genererRapport({ controle, meta, detection, attendues }) {
  const c = controle;
  const lignes = [
    `# INSEE-POP-1 — rapport de préparation (${meta.genereLe})`, '',
    `- Source : Insee, ${meta.source}, géographie au 1er janvier ${meta.cogCible}`,
    `- Millésimes ${meta.debut} → ${meta.fin}, méthode « ${meta.methode} », fusions : ${meta.fusions}`,
    `- Géographie de la table détectée : **${detection.annee}** (${(detection.taux * 100).toFixed(2)} % des ${detection.total} codes communes reconnus)`,
    `  - scores par millésime : ${detection.scores.slice(0, 6).map((s) => `${s.annee}=${s.trouves}`).join(', ')}`,
    `- Codes distincts de la table : ${c.total} ; renseignés : **${c.renseignes}** (${(c.taux * 100).toFixed(2)} %)`,
    `- Lignes de la table que le SQL doit mettre à jour : **${attendues}**`, '',
    '## Motifs', '', '| motif | nombre |', '|---|---|',
    ...Object.entries(c.motifs).sort((a, b) => b[1] - a[1]).map(([m, n]) => `| ${m} | ${n} |`), '',
    '## Vraisemblance', '',
    `- Évolution nationale (même méthode, toutes communes de la base) : **${c.nationale.evolution} %** (${c.nationale.popDebut} → ${c.nationale.popFin} habitants)`,
    `- min ${c.min} % · 1er centile ${c.p01} % · médiane ${c.mediane} % · 99e centile ${c.p99} % · max ${c.max} % · moyenne simple ${c.moyenne} %`, '',
    c.alertes.length ? `**ALERTES — ne pas coller le SQL avant d'avoir compris :**\n${c.alertes.map((a) => `- ${a}`).join('\n')}` : 'Aucune alerte.', '',
    '## Valeurs les plus fortes (|évolution| ≥ 25 %, 30 premières)', '', '| code | évolution % | pop début | pop fin |', '|---|---|---|---|',
    ...c.extremes.map((r) => `| ${r.code} | ${r.evolution} | ${r.popDebut} | ${r.popFin} |`), '',
  ];
  return lignes.join('\n');
}

// ── Ligne de commande ────────────────────────────────────────────────────────

export function lireArguments(argv) {
  const a = { debut: 2017, fin: 2023, methode: 'ramenee', fusions: 'nul', cogCible: null, millesimeTable: null,
    sortie: resolve(RACINE_DEPOT, '..', 'insee-pop-1-sortie'), forcerComparabilite: false, horodatage: null };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    const pris = () => { i++; return v; };
    switch (k) {
      case '--population': a.population = pris(); break;
      case '--passage': a.passage = pris(); break;
      case '--codes': a.codes = pris(); break;
      case '--debut': a.debut = Number(pris()); break;
      case '--fin': a.fin = Number(pris()); break;
      case '--methode': a.methode = pris(); break;
      case '--fusions': a.fusions = pris(); break;
      case '--cog-cible': a.cogCible = Number(pris()); break;
      case '--millesime-table': a.millesimeTable = Number(pris()); break;
      case '--sortie': a.sortie = resolve(pris()); break;
      case '--horodatage': a.horodatage = pris(); break;
      case '--forcer-comparabilite': a.forcerComparabilite = true; break;
      default: throw new Error(`argument inconnu : ${k}`);
    }
  }
  for (const k of ['population', 'passage', 'codes']) if (!a[k]) throw new Error(`--${k} <fichier> est obligatoire`);
  if (!['nul', 'perimetre-actuel'].includes(a.fusions)) throw new Error(`--fusions : nul | perimetre-actuel`);
  const err = verifierMillesimes(a);
  if (err) throw new Error(err);
  return a;
}

const horodater = (d) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

export function executer(argv, journal = console.log) {
  const a = lireArguments(argv);
  journal(`Lecture de la base historique : ${a.population}`);
  const base = lirePopulations(lireFeuilles(a.population));
  for (const an of [a.debut, a.fin]) if (!base.annees.includes(an)) throw new Error(`millésime ${an} absent de la base (présents : ${base.annees.join(', ')})`);
  journal(`  ${base.pops.size} codes, millésimes ${base.annees[0]}–${base.annees[base.annees.length - 1]} (feuille « ${base.feuille} »)`);
  journal(`Lecture de la table de passage : ${a.passage}`);
  const passage = lirePassage(lireFeuilles(a.passage));
  const cogCible = a.cogCible ?? passage.annees[passage.annees.length - 1];
  if (!passage.annees.includes(cogCible)) throw new Error(`colonne CODGEO_${cogCible} absente de la table de passage`);
  journal(`  ${passage.lignes.length} lignes, géographies ${passage.annees[0]}–${passage.annees[passage.annees.length - 1]}, cible ${cogCible}`);
  const codesBase = [...base.pops.keys()].filter((c) => !estArrondissement(c));
  const connusCible = new Set(passage.lignes.map((l) => l[cogCible]).filter(Boolean));
  const absentsCible = codesBase.filter((c) => !connusCible.has(c));
  if (codesBase.length && absentsCible.length / codesBase.length > 0.01) {
    throw new Error(`la base historique n'est pas en géographie ${cogCible} (${absentsCible.length} codes inconnus, ex. ${absentsCible.slice(0, 5).join(', ')}) : prendre la table de passage du même millésime`);
  }
  journal(`Lecture de l'export de la table : ${a.codes}`);
  const table = lireCodesTable(lireFeuilles(a.codes));
  if (table.invalides.length) journal(`  ATTENTION : ${table.invalides.length} codes illisibles ignorés (ex. ${table.invalides.slice(0, 5).join(', ')})`);
  const codes = [...new Set(table.lignes.filter((l) => !SOURCES_TEST.includes(l.source)).map((l) => l.code))];
  const detection = detecterMillesime(codes, passage);
  const millesimeTable = a.millesimeTable ?? detection.annee;
  journal(`  ${table.lignes.length} lignes, ${codes.length} codes ; géographie détectée ${detection.annee} (${(detection.taux * 100).toFixed(2)} %)`);
  if (!a.millesimeTable && detection.taux < 0.98) throw new Error(`géographie de la table incertaine (${(detection.taux * 100).toFixed(2)} % au mieux) : préciser --millesime-table`);
  const { resultats, nationale } = calculer({ pops: base.pops, passage, codes, millesimeTable, cogCible, debut: a.debut, fin: a.fin, methode: a.methode, fusions: a.fusions });
  const controle = controler(resultats, nationale);
  const attendues = lignesAttendues(table.lignes, resultats.filter((r) => r.evolution !== null).map((r) => r.code));
  const genereLe = new Date().toISOString();
  const meta = { genereLe, source: `Historique des populations communales (${basename(a.population)})`, cogCible, debut: a.debut, fin: a.fin,
    methode: a.methode, fusions: a.fusions, millesimeTable };
  const h = a.horodatage ?? horodater(new Date());
  mkdirSync(a.sortie, { recursive: true });
  const fSql = resolve(a.sortie, `${h}_insee_pop1_evolution_population.sql`);
  const fCsv = resolve(a.sortie, `${h}_insee_pop1_valeurs.csv`);
  const fMd = resolve(a.sortie, `${h}_insee_pop1_rapport.md`);
  writeFileSync(fSql, genererSql({ resultats, attendues, meta }));
  writeFileSync(fCsv, genererCsvValeurs(resultats));
  writeFileSync(fMd, genererRapport({ controle, meta, detection, attendues }));
  journal(`Renseignés : ${controle.renseignes}/${controle.total} codes, ${attendues} lignes à mettre à jour ; nationale ${nationale.evolution} %`);
  for (const al of controle.alertes) journal(`ALERTE : ${al}`);
  journal(`Écrit :\n  ${fSql}\n  ${fCsv}\n  ${fMd}`);
  return { fSql, fCsv, fMd, controle, attendues, detection };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { executer(process.argv); }
  catch (e) { console.error(`ERREUR : ${e.message}`); process.exit(1); }
}
