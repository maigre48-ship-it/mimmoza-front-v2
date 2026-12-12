#!/usr/bin/env node
// scripts/insee/importer-populations.mjs
// =============================================================================
// INSEE-POP-2 — import des populations municipales historiques de l'Insee (une ligne par commune et par année)
// dans public.insee_pop_historique (code_commune, annee, population, source ; clé primaire (code_commune, annee)).
// Cette table, vide en production (relevé du 12/12/2026), alimente ensuite :
//   - la migration 20261212210000_insee_pop2_evolution_population.sql (insee_socioeco_communes.evolution_population_5y) ;
//   - la fonction SQL get_population_trend (smartscore, une fois branchée).
// =============================================================================
// Node ≥ 22. AUCUN paquet nouveau : CSV lu en flux (natif) ; un .xlsx passe par le paquet « xlsx » DÉJÀ présent
// dans package.json (via scripts/insee/evolution-population.mjs d'INSEE-POP-1). Écriture par l'API REST de Supabase
// (PostgREST), par lots, avec reprise.
//
// Fichiers acceptés (téléchargés à la main par Albé dans C:\Users\maigr\Dev\_insee-brut\, voir INSEE-POP-2.md) :
//   A. Insee Melodi « DS_POPULATIONS_HISTORIQUES » (Populations municipales de 1968 à 2023, Licence Ouverte 2.0),
//      CSV dézippé, format « long » : colonnes GEO, TIME_PERIOD, OBS_VALUE (+ GEO_OBJECT et dimensions éventuelles) ;
//   B. Insee « base-pop-historiques-1876-2023.xlsx » (ou son export CSV), format « large » : CODGEO + PMUNaa/PMUNaaaa.
//   Les deux sont en géographie communale au 1er janvier 2025, France hors Mayotte.
//
// Usage (PowerShell, à la racine du dépôt) :
//   node scripts/insee/importer-populations.mjs --essai    --fichier <chemin>
//   node scripts/insee/importer-populations.mjs            --fichier <chemin> [--lot 1000]
//   node scripts/insee/importer-populations.mjs --verifier --fichier <chemin>
// Options : --depuis-annee 2006 (défaut ; séries annuelles depuis 2006)  --jusqu-a-annee AAAA (défaut : la dernière)
//           --lot 100..1000 (défaut 1000)  --etat <chemin.json>  --filtre COLONNE=VALEUR (répétable, format long)
//           --sans-somme-arrondissements (ne crée pas 75056 = somme des 20 arrondissements de Paris, etc.)
//
// Variables d'environnement (JAMAIS en argument, JAMAIS écrites dans un fichier, JAMAIS affichées) :
//   SUPABASE_URL                https://<ref>.supabase.co ;
//   SUPABASE_SERVICE_ROLE_KEY   clé service_role (import et --verifier ; --essai n'en a pas besoin et n'appelle
//                               pas le réseau).
//
// Normalisation des codes : 5 caractères Insee (01001, 2A004, 97411) ; un code numérique à 4 chiffres (Excel a mangé
// le 0) reçoit son 0 ; « 2025-COM-01001 » → 01001 ; lignes non communales (DEP, REG, EPCI…) écartées.
// Arrondissements : Paris, Lyon, Marseille — si la commune entière (75056, 69123, 13055) manque pour une année et
// que TOUS ses arrondissements sont là, une ligne « somme des arrondissements » est ajoutée (source
// INSEE_HIST_POP_2025_SOMME_ARM). La base historique n'a que Paris par arrondissement : 75056 est donc calculée.
//
// Reprise : fichier d'état (par défaut <fichier>.insee_pop_historique.etat.json, à côté du fichier) = nombre de
// lignes confirmées + lot « en vol ». À la relance, le nombre exact de lignes en base dit si le lot en vol est passé
// (PostgREST insère un lot en UNE transaction : tout ou rien). Premier lancement sans état : table VIDE exigée.
// Erreurs : réseau, délai, 429 et 5xx → nouvel essai à délai croissant (1, 2, 4, 8, 16, 32 s) ; 4xx → arrêt net.
// =============================================================================

import { createReadStream, existsSync, readFileSync, renameSync, statSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lireFeuilles, lirePopulations, normaliserCode, nombre } from './evolution-population.mjs';

export const TABLE = 'insee_pop_historique';
export const COLONNES = Object.freeze(['code_commune', 'annee', 'population', 'source']);
export const SOURCE = 'INSEE_HIST_POP_2025';
export const SOURCE_SOMME = 'INSEE_HIST_POP_2025_SOMME_ARM';
export const PLM = Object.freeze({
  75056: Array.from({ length: 20 }, (_, i) => `751${String(i + 1).padStart(2, '0')}`),
  69123: Array.from({ length: 9 }, (_, i) => `6938${i + 1}`),
  13055: Array.from({ length: 16 }, (_, i) => `132${String(i + 1).padStart(2, '0')}`),
});
const TOUS_ARM = new Set(Object.values(PLM).flat());
export const TEMOINS = Object.freeze({
  75116: 'Paris 16e', 75056: 'Paris', 64065: 'Ascain', 69386: 'Lyon 6e', 69123: 'Lyon', 69266: 'Villeurbanne',
  97411: 'Saint-Denis (La Réunion)', 97209: 'Fort-de-France', '2A004': 'Ajaccio',
});
const ANNEE_MIN_DEFAUT = 2006;
const LOT_DEFAUT = 1000, LOT_MIN = 100, LOT_MAX = 1000;
const ATTENTES_MS = [1000, 2000, 4000, 8000, 16000, 32000];
const DELAI_REQUETE_MS = 60000;
const BOM = String.fromCharCode(0xfeff);

// ── Codes géographiques ───────────────────────────────────────────────────────
/**
 * Valeur GEO → { code, objet } ou null. Accepte « 01001 », « 1001 », « 2A004 », « 2025-COM-01001 », « COM-01001 ».
 * `objet` vaut COM / ARM / autre (DEP, REG…) quand il se lit dans la valeur, sinon null.
 */
export function lireGeo(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (!s) return null;
  const simple = normaliserCode(s);
  if (simple) return { code: simple, objet: null };
  const m = /^(?:\d{4}[-_])?([A-Z]+)[-_]([0-9A-Z]+)$/.exec(s);
  if (!m) return null;
  const code = normaliserCode(m[2]);
  if (!code) return { code: null, objet: m[1] };
  return { code, objet: m[1] };
}

export const estObjetCommunal = (o) => o == null || o === 'COM' || o === 'ARM';

/** Année depuis « 2023 », « 2023-01-01 », 2023 ; sinon null. */
export function lireAnnee(v) {
  const m = /^(\d{4})/.exec(String(v ?? '').trim());
  if (!m) return null;
  const a = Number(m[1]);
  return a >= 1800 && a <= 2100 ? a : null;
}

// ── CSV en flux ───────────────────────────────────────────────────────────────
/** Découpe une ligne CSV (guillemets doublés gérés ; pas de saut de ligne dans un champ). */
export function decouperLigne(ligne, sep) {
  const champs = [];
  let champ = '', g = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (g) {
      if (c === '"' && ligne[i + 1] === '"') { champ += '"'; i++; } else if (c === '"') g = false; else champ += c;
    } else if (c === '"') g = true;
    else if (c === sep) { champs.push(champ); champ = ''; } else champ += c;
  }
  champs.push(champ);
  return champs;
}

export function detecterSeparateur(entete) {
  const compte = (c) => entete.split(c).length - 1;
  return [';', '\t', ','].sort((a, b) => compte(b) - compte(a))[0];
}

export function detecterEncodage(octets) {
  if (octets.length >= 3 && octets[0] === 0xef && octets[1] === 0xbb && octets[2] === 0xbf) return 'utf-8';
  let b = octets;
  const fin = b.lastIndexOf(0x0a);
  if (fin > 0 && fin < b.length - 1) b = b.subarray(0, fin + 1);
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return 'utf-8'; } catch { return 'latin1'; }
}

function echantillon(chemin, taille = 1 << 20) {
  const fd = openSync(chemin, 'r');
  try { const b = Buffer.alloc(taille); const n = readSync(fd, b, 0, taille, 0); return b.subarray(0, n); } finally { closeSync(fd); }
}

/** Itérable asynchrone de Buffer → lignes de texte (sans \r, BOM retiré). */
export async function* lignesDepuisOctets(octets, encodage = 'utf-8') {
  const dec = new TextDecoder(encodage === 'latin1' ? 'latin1' : 'utf-8');
  let reste = '';
  let premiere = true;
  for await (const morceau of octets) {
    reste += dec.decode(morceau, { stream: true });
    let i;
    while ((i = reste.indexOf('\n')) >= 0) {
      let t = reste.slice(0, i);
      reste = reste.slice(i + 1);
      if (t.endsWith('\r')) t = t.slice(0, -1);
      if (premiere) { t = t.startsWith(BOM) ? t.slice(1) : t; premiere = false; }
      yield t;
    }
  }
  reste += dec.decode();
  if (reste.endsWith('\r')) reste = reste.slice(0, -1);
  if (premiere && reste.startsWith(BOM)) reste = reste.slice(1);
  if (reste.length) yield reste;
}

const norm = (s) => String(s ?? '').trim().toUpperCase();
const COL_GEO = ['GEO', 'CODGEO', 'CODE_COMMUNE', 'COM', 'CODE_INSEE', 'DEPCOM'];
const COL_TEMPS = ['TIME_PERIOD', 'ANNEE', 'YEAR', 'MILLESIME'];
const COL_VALEUR = ['OBS_VALUE', 'POPULATION', 'VALEUR', 'VALUE', 'PMUN'];
const COL_OBJET = ['GEO_OBJECT', 'NIVGEO', 'NIVEAU_GEO', 'TYPGEO'];
const PMUN = /^PMUN(\d{2}|\d{4})$/;
/** Colonnes d'attributs (statut, qualité, unité…) jamais utilisées comme filtre. */
const ATTRIBUT = /^(OBS_|CONF_|UNIT_MULT|DECIMALS|LIBGEO|LIB|NOM|NCC|TITLE)/;

/** Repère la structure d'un en-tête : { format: 'long'|'large', ... } ou une erreur parlante. */
export function analyserEntete(cellules) {
  const c = cellules.map(norm);
  const idx = (noms) => { for (const n of noms) { const i = c.indexOf(n); if (i >= 0) return i; } return -1; };
  const iGeo = idx(COL_GEO);
  const annees = [];
  c.forEach((x, i) => { const m = PMUN.exec(x); if (m) annees.push({ i, annee: m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]) }); });
  if (iGeo >= 0 && annees.length) {
    // Format large : PMUNaa ; les années 2 chiffres > l'année courante sont du XXe siècle (PMUN99 → 1999).
    const an = new Date().getFullYear();
    for (const a of annees) if (a.annee > an) a.annee -= 100;
    return { format: 'large', iGeo, annees };
  }
  const iTemps = idx(COL_TEMPS), iValeur = idx(COL_VALEUR), iObjet = idx(COL_OBJET);
  if (iGeo >= 0 && iTemps >= 0 && iValeur >= 0) {
    const dims = [];
    c.forEach((x, i) => { if (![iGeo, iTemps, iValeur, iObjet].includes(i) && x && !ATTRIBUT.test(x)) dims.push({ i, nom: x }); });
    return { format: 'long', iGeo, iTemps, iValeur, iObjet, dims };
  }
  throw new Error(`en-tête non reconnu : « ${cellules.slice(0, 15).join(' | ')} » — attendu GEO + TIME_PERIOD + OBS_VALUE (Melodi) ou CODGEO + PMUNaa (base historique)`);
}

// ── Collecte ──────────────────────────────────────────────────────────────────
/** Accumulateur de valeurs : clé code|année → population ; compte doublons et conflits. */
export function creerCollecte({ depuis = ANNEE_MIN_DEFAUT, jusqua = null } = {}) {
  const valeurs = new Map();
  const c = { lues: 0, retenues: 0, hors_annees: 0, non_communales: 0, codes_invalides: 0, valeurs_vides: 0,
    non_entieres: 0, negatives: 0, doublons_identiques: 0, conflits: 0, exemples_conflits: [], exemples_codes_invalides: [] };
  return {
    c, valeurs,
    ajouter(geo, annee, brut) {
      c.lues++;
      if (!geo || !geo.code) {
        if (geo && !estObjetCommunal(geo.objet)) c.non_communales++;
        else { c.codes_invalides++; if (c.exemples_codes_invalides.length < 5) c.exemples_codes_invalides.push(String(geo?.brut ?? '')); }
        return;
      }
      if (!estObjetCommunal(geo.objet)) { c.non_communales++; return; }
      if (annee == null || annee < depuis || (jusqua != null && annee > jusqua) || annee > new Date().getFullYear()) { c.hors_annees++; return; }
      const n = nombre(brut);
      if (n === null) { c.valeurs_vides++; return; }
      if (n < 0) { c.negatives++; return; }
      if (!Number.isInteger(n)) { c.non_entieres++; return; }
      const k = `${geo.code}|${annee}`;
      if (valeurs.has(k)) {
        if (valeurs.get(k) === n) c.doublons_identiques++;
        else { c.conflits++; if (c.exemples_conflits.length < 5) c.exemples_conflits.push(`${k} : ${valeurs.get(k)} ≠ ${n}`); }
        return;
      }
      valeurs.set(k, n);
      c.retenues++;
    },
  };
}

/**
 * Lit le fichier (CSV en flux, ou xlsx via le paquet du dépôt) et remplit la collecte.
 * `filtres` : { COLONNE: VALEUR } imposés (format long). Sans filtre, une dimension à plusieurs valeurs est
 * résolue si UNE seule valeur ressemble à la population municipale (PMUN / POP_MUN / MUNICIP) ; sinon arrêt.
 */
export async function lireFichier({ ouvrirLignes, feuilles = null, collecte, filtres = {} }) {
  if (feuilles) {
    const { pops } = lirePopulations(feuilles);
    // PMUNaa : evolution-population.mjs lit « 99 » comme 2099 ; une année future est du XXe siècle (1999).
    const an = new Date().getFullYear();
    for (const [code, parAnnee] of pops) for (const [annee, n] of parAnnee) collecte.ajouter({ code, objet: null }, annee > an ? annee - 100 : annee, n);
    return { format: 'large (xlsx)', filtres: {} };
  }
  // 1er passage : en-tête et, au format long, valeurs distinctes des dimensions.
  let entete = null, sep = null, structure = null;
  const distinctes = new Map();
  for await (const t of ouvrirLignes()) {
    if (!entete) { if (!t.trim()) continue; sep = detecterSeparateur(t); entete = decouperLigne(t, sep); structure = analyserEntete(entete); if (structure.format === 'large') break; continue; }
    if (!t.trim()) continue;
    const ch = decouperLigne(t, sep);
    if (structure.iObjet >= 0 && !estObjetCommunal(norm(ch[structure.iObjet]))) continue;
    for (const d of structure.dims) {
      let s = distinctes.get(d.nom);
      if (!s) { s = new Set(); distinctes.set(d.nom, s); }
      if (s.size < 60) s.add(String(ch[d.i] ?? '').trim());
    }
  }
  if (!structure) throw new Error('fichier vide (pas d\'en-tête)');
  const choisis = {};
  if (structure.format === 'long') {
    const f = Object.fromEntries(Object.entries(filtres).map(([k, v]) => [norm(k), String(v)]));
    for (const k of Object.keys(f)) if (!structure.dims.some((d) => d.nom === k)) throw new Error(`--filtre ${k}=… : colonne absente (colonnes : ${structure.dims.map((d) => d.nom).join(', ') || 'aucune'})`);
    for (const d of structure.dims) {
      const vals = [...(distinctes.get(d.nom) ?? [])];
      if (f[d.nom] != null) {
        if (!vals.includes(f[d.nom])) throw new Error(`--filtre ${d.nom}=${f[d.nom]} : valeur absente (valeurs : ${vals.join(', ')})`);
        choisis[d.nom] = f[d.nom];
      } else if (vals.length > 1) {
        const pmun = vals.filter((v) => /PMUN|POP_?MUN|MUNICIP/i.test(v));
        if (pmun.length !== 1) throw new Error(`la colonne ${d.nom} a plusieurs valeurs (${vals.slice(0, 20).join(', ')}) : préciser la population municipale avec --filtre ${d.nom}=<valeur>`);
        choisis[d.nom] = pmun[0];
      }
    }
  }
  // 2e passage : valeurs.
  let vu = false;
  for await (const t of ouvrirLignes()) {
    if (!vu) { if (!t.trim()) continue; vu = true; continue; }
    if (!t.trim()) continue;
    const ch = decouperLigne(t, sep);
    if (structure.format === 'large') {
      const g = lireGeo(ch[structure.iGeo]);
      const geo = g ? { ...g, brut: ch[structure.iGeo] } : { code: null, objet: null, brut: ch[structure.iGeo] };
      for (const { i, annee } of structure.annees) collecte.ajouter(geo, annee, ch[i]);
    } else {
      if (Object.entries(choisis).some(([nom, v]) => String(ch[structure.dims.find((d) => d.nom === nom).i] ?? '').trim() !== v)) continue;
      const g = lireGeo(ch[structure.iGeo]);
      const objet = structure.iObjet >= 0 ? norm(ch[structure.iObjet]) : (g?.objet ?? null);
      const geo = g ? { code: g.code, objet, brut: ch[structure.iGeo] } : { code: null, objet, brut: ch[structure.iGeo] };
      collecte.ajouter(geo, lireAnnee(ch[structure.iTemps]), ch[structure.iValeur]);
    }
  }
  return { format: structure.format, separateur: sep, filtres: choisis };
}

/** Lignes à importer, triées (code, année), + sommes d'arrondissements. */
export function construireLignes(valeurs, { sommeArrondissements = true } = {}) {
  const parCode = new Map();
  for (const [k, n] of valeurs) {
    const [code, a] = k.split('|');
    if (!parCode.has(code)) parCode.set(code, new Map());
    parCode.get(code).set(Number(a), n);
  }
  const lignes = [];
  for (const [code, m] of parCode) for (const [annee, population] of m) lignes.push({ code_commune: code, annee, population, source: SOURCE });
  const sommes = [];
  if (sommeArrondissements) {
    for (const [parent, arms] of Object.entries(PLM)) {
      const annees = new Set(arms.flatMap((a) => [...(parCode.get(a)?.keys() ?? [])]));
      for (const annee of annees) {
        if (parCode.get(parent)?.has(annee)) continue;
        if (!arms.every((a) => parCode.get(a)?.has(annee))) continue;
        const population = arms.reduce((s, a) => s + parCode.get(a).get(annee), 0);
        sommes.push({ code_commune: parent, annee, population, source: SOURCE_SOMME });
      }
    }
  }
  lignes.push(...sommes);
  lignes.sort((x, y) => (x.code_commune < y.code_commune ? -1 : x.code_commune > y.code_commune ? 1 : x.annee - y.annee));
  return { lignes, sommes: sommes.length };
}

export const empreinte = (lignes) => createHash('sha256')
  .update(lignes.map((l) => `${l.code_commune}|${l.annee}|${l.population}|${l.source}`).join('\n')).digest('hex');

/** Contrôles de vraisemblance : codes par année, total national, témoins, alertes. */
export function controler(lignes) {
  const parAnnee = new Map();
  for (const l of lignes) {
    let e = parAnnee.get(l.annee);
    if (!e) { e = { codes: 0, total: 0, arm: 0 }; parAnnee.set(l.annee, e); }
    e.codes++;
    if (TOUS_ARM.has(l.code_commune)) e.arm++;
    else e.total += l.population; // les communes entières (dont 75056 calculée) ; pas les arrondissements
  }
  const annees = [...parAnnee.keys()].sort((a, b) => a - b);
  const alertes = [];
  const fin = annees[annees.length - 1];
  if (!annees.length) alertes.push('aucune ligne retenue');
  for (const a of annees) {
    const e = parAnnee.get(a);
    if (a >= 2006 && (e.total < 60e6 || e.total > 72e6)) alertes.push(`${a} : total ${e.total} hors de 60–72 millions (France hors Mayotte attendue ≈ 63–68 M)`);
    if (a >= 2006 && e.codes < 34000) alertes.push(`${a} : ${e.codes} codes seulement (attendu ≈ 34 900)`);
  }
  if (fin != null && fin < 2023) alertes.push(`dernière année ${fin} : la base attendue va jusqu'à 2023`);
  if (annees.length && !annees.includes(2017)) alertes.push('année 2017 absente : la migration INSEE-POP-2 en a besoin (2017 → 2023)');
  const temoins = {};
  for (const [code, nom] of Object.entries(TEMOINS)) {
    const s = lignes.filter((l) => l.code_commune === code && (l.annee === 2017 || l.annee === 2018 || l.annee === fin));
    temoins[`${code} ${nom}`] = Object.fromEntries(s.map((l) => [l.annee, l.population]));
  }
  return {
    annees: annees.length ? `${annees[0]} → ${fin} (${annees.length} années)` : '(aucune)',
    par_annee: Object.fromEntries(annees.map((a) => [a, parAnnee.get(a)])), temoins, alertes,
  };
}

// ── Arguments et configuration ────────────────────────────────────────────────
const RESSEMBLE_A_UNE_CLE = /^(eyJ[\w-]{10,}\.|sb_secret_|sb_publishable_)/;

export function lireArguments(argv) {
  for (const a of argv) {
    if (RESSEMBLE_A_UNE_CLE.test(String(a)) || /^--(cle|key|service|apikey|token)/i.test(String(a))) {
      throw new Error('une clé ne se passe JAMAIS en argument : la saisir dans $env:SUPABASE_SERVICE_ROLE_KEY (Read-Host -AsSecureString)');
    }
  }
  const o = { mode: 'import', fichier: null, depuis: ANNEE_MIN_DEFAUT, jusqua: null, lot: LOT_DEFAUT, etat: null, filtres: {}, sommeArrondissements: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const suivant = () => { const v = argv[++i]; if (v == null || String(v).startsWith('--')) throw new Error(`valeur manquante après ${a}`); return v; };
    const annee = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1800 || n > 2100) throw new Error(`${a} : année attendue (ex. 2006)`); return n; };
    if (a === '--essai') o.mode = 'essai';
    else if (a === '--verifier') o.mode = 'verifier';
    else if (a === '--fichier') o.fichier = suivant();
    else if (a === '--depuis-annee') o.depuis = annee(suivant());
    else if (a === '--jusqu-a-annee') o.jusqua = annee(suivant());
    else if (a === '--etat') o.etat = suivant();
    else if (a === '--sans-somme-arrondissements') o.sommeArrondissements = false;
    else if (a === '--filtre') {
      const v = suivant(); const m = /^([^=]+)=(.*)$/.exec(v);
      if (!m) throw new Error('--filtre COLONNE=VALEUR');
      o.filtres[m[1].trim()] = m[2].trim();
    } else if (a === '--lot') {
      const n = Number(suivant());
      if (!Number.isInteger(n) || n < LOT_MIN || n > LOT_MAX) throw new Error(`--lot : entier entre ${LOT_MIN} et ${LOT_MAX}`);
      o.lot = n;
    } else if (a === '--aide' || a === '--help' || a === '-h') o.mode = 'aide';
    else throw new Error(`argument inconnu : ${a}`);
  }
  if (o.jusqua != null && o.jusqua < o.depuis) throw new Error('--jusqu-a-annee antérieure à --depuis-annee');
  return o;
}

export function lireConfiguration(env = process.env) {
  const url = String(env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const cle = String(env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url) throw new Error('variable d\'environnement SUPABASE_URL absente (voir INSEE-POP-2.md, étape « variables »)');
  if (!/^https:\/\/[^/]+$/.test(url)) throw new Error('SUPABASE_URL doit être de la forme https://<ref>.supabase.co');
  if (!cle) throw new Error('variable d\'environnement SUPABASE_SERVICE_ROLE_KEY absente (elle ne doit JAMAIS être écrite dans un fichier)');
  if (cle.startsWith('sb_publishable_')) throw new Error('SUPABASE_SERVICE_ROLE_KEY contient une clé PUBLIQUE : il faut la clé service_role (secrète)');
  return { url, cle };
}

// ── Client PostgREST (la clé ne sort jamais de cet objet ; masquée dans tout message) ──
export class ErreurArret extends Error {}

function messageHttp(statut, corps, quoi) {
  let detail = corps;
  try { const j = JSON.parse(corps); detail = [j.code, j.message, j.details, j.hint].filter(Boolean).join(' · '); } catch { /* texte brut */ }
  const aide = {
    400: 'requête refusée (colonne inconnue ou valeur invalide)',
    401: 'clé refusée : vérifier SUPABASE_SERVICE_ROLE_KEY (clé service_role du bon projet)',
    403: 'droit refusé : la clé n\'est pas la clé service_role',
    404: `table ${TABLE} introuvable`,
    409: 'conflit de clé (code_commune, annee) : la ligne existe déjà — la table n\'était pas dans l\'état attendu',
    413: 'lot trop gros : relancer avec --lot 500',
  }[statut] ?? 'erreur côté client';
  return `${quoi} : HTTP ${statut} — ${aide}${detail ? ` — ${String(detail).slice(0, 400)}` : ''}`;
}

export function creerClient({ url, cle, fetchFn = fetch, attendreFn = (ms) => new Promise((r) => setTimeout(r, ms)), journal = console.error, attentes = ATTENTES_MS }) {
  const masquer = (s) => (cle ? String(s).split(cle).join('***') : String(s));
  const entetes = (extra = {}) => ({ apikey: cle, ...(cle.startsWith('eyJ') ? { Authorization: `Bearer ${cle}` } : {}), ...extra });
  async function requete(methode, chemin, { headers = {}, body, quoi, avantReessai = null }) {
    let derniere = null;
    for (let k = 0; k <= attentes.length; k++) {
      if (k > 0) {
        journal(`  nouvel essai ${k}/${attentes.length} dans ${attentes[k - 1] / 1000} s (${masquer(derniere)})`);
        await attendreFn(attentes[k - 1]);
        if (avantReessai && await avantReessai()) return null;
      }
      let r;
      try {
        r = await fetchFn(`${url}/rest/v1/${chemin}`, { method: methode, headers: entetes(headers), body, signal: AbortSignal.timeout(DELAI_REQUETE_MS) });
      } catch (e) {
        derniere = `réseau/délai : ${e?.name === 'TimeoutError' ? `pas de réponse en ${DELAI_REQUETE_MS / 1000} s` : e?.message ?? e}`;
        continue;
      }
      if (r.status === 429 || r.status >= 500) { derniere = `HTTP ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`; continue; }
      if (r.status >= 400) throw new ErreurArret(masquer(messageHttp(r.status, await r.text().catch(() => ''), quoi)));
      return r;
    }
    throw new Error(masquer(`${quoi} : abandon après ${attentes.length + 1} essais — ${derniere}`));
  }
  return {
    async compter(filtre = '') {
      const r = await requete('HEAD', `${TABLE}?select=code_commune${filtre ? `&${filtre}` : ''}`, {
        headers: { Prefer: 'count=exact', 'Range-Unit': 'items', Range: '0-0' }, quoi: `comptage ${TABLE}`,
      });
      const cr = r.headers.get('content-range') ?? '';
      const n = Number(cr.split('/')[1]);
      if (!Number.isFinite(n)) throw new Error(`comptage ${TABLE} : Content-Range illisible « ${cr} »`);
      return n;
    },
    async verifierColonnes() { await requete('GET', `${TABLE}?select=${COLONNES.join(',')}&limit=1`, { quoi: `colonnes de ${TABLE}` }); },
    async inserer(lignes, { dejaEnBase = null } = {}) {
      await requete('POST', TABLE, {
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(lignes),
        quoi: `envoi ${TABLE}`, avantReessai: dejaEnBase,
      });
    },
  };
}

// ── État de reprise ───────────────────────────────────────────────────────────
export const cheminEtatDefaut = (fichier) => `${resolve(fichier)}.${TABLE}.etat.json`;
export function lireEtat(chemin) { return existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : null; }
export function ecrireEtat(chemin, etat) {
  const tmp = `${chemin}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...etat, maj: new Date().toISOString() }, null, 2), 'utf8');
  renameSync(tmp, chemin);
}

// ── Import ────────────────────────────────────────────────────────────────────
export async function importer({ client, lignes, lot = LOT_DEFAUT, identite, cheminEtat, journal = console.log }) {
  if (!lignes.length) throw new ErreurArret('aucune ligne à importer');
  const ref = { ...identite, table: TABLE, lignes: lignes.length, empreinte: empreinte(lignes) };
  await client.verifierColonnes();
  const enBase = await client.compter();
  let etat = lireEtat(cheminEtat);
  if (!etat) {
    if (enBase !== 0) throw new ErreurArret(`${TABLE} contient déjà ${enBase} lignes et aucun fichier d'état n'existe (${cheminEtat}) : arrêt (pas de doublon possible). Voir INSEE-POP-2.md, « retour arrière ».`);
    etat = { ...ref, envoyees: 0, en_vol: null, termine: false };
    ecrireEtat(cheminEtat, etat);
  } else {
    for (const k of Object.keys(ref)) if (etat[k] !== ref[k]) throw new ErreurArret(`fichier d'état ${cheminEtat} : « ${k} » = ${etat[k]} ≠ ${ref[k]} (autre fichier ou autres options) — arrêt`);
    if (etat.termine && enBase === etat.envoyees) { journal(`Déjà terminé d'après ${cheminEtat} : ${enBase} lignes en base.`); return { envoyees: enBase, en_base: enBase, deja_termine: true }; }
    if (etat.en_vol) {
      if (enBase === etat.envoyees + etat.en_vol) { journal('Reprise : le lot en vol est bien en base.'); etat = { ...etat, envoyees: enBase, en_vol: null }; }
      else if (enBase === etat.envoyees) { journal('Reprise : le lot en vol n\'est pas en base, il sera renvoyé.'); etat = { ...etat, en_vol: null }; }
      else throw new ErreurArret(`incohérence : ${enBase} lignes en base, ${etat.envoyees} confirmées + ${etat.en_vol} en vol — arrêt`);
      ecrireEtat(cheminEtat, etat);
    } else if (enBase !== etat.envoyees) throw new ErreurArret(`incohérence : ${enBase} lignes en base pour ${etat.envoyees} confirmées par ${cheminEtat} — arrêt`);
    journal(`Reprise à la ligne ${etat.envoyees + 1} sur ${lignes.length}.`);
  }
  const t0 = Date.now();
  let lots = 0;
  while (etat.envoyees < lignes.length) {
    const avant = etat.envoyees;
    const tranche = lignes.slice(avant, avant + lot);
    etat = { ...etat, en_vol: tranche.length };
    ecrireEtat(cheminEtat, etat);
    await client.inserer(tranche, {
      dejaEnBase: async () => {
        const nb = await client.compter();
        if (nb === avant + tranche.length) { journal('  le lot était déjà enregistré (réponse perdue) : pas de renvoi'); return true; }
        if (nb === avant) return false;
        throw new ErreurArret(`incohérence pendant l'envoi : ${nb} lignes en base, ${avant} attendues avant ce lot de ${tranche.length}`);
      },
    });
    etat = { ...etat, envoyees: avant + tranche.length, en_vol: null };
    ecrireEtat(cheminEtat, etat);
    if (++lots % 50 === 0) journal(`  ${etat.envoyees} / ${lignes.length} lignes · ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  const final = await client.compter();
  etat = { ...etat, termine: final === lignes.length };
  ecrireEtat(cheminEtat, etat);
  const bilan = { table: TABLE, lignes_fichier: lignes.length, en_base: final, duree_s: Math.round((Date.now() - t0) / 1000) };
  if (final !== lignes.length) throw new ErreurArret(`écart final : ${final} lignes en base pour ${lignes.length} préparées — ${JSON.stringify(bilan)}`);
  journal(`Terminé : ${JSON.stringify(bilan)}`);
  return bilan;
}

// ── Vérification fichier ↔ base (lecture seule) ───────────────────────────────
export async function verifier({ client, lignes, journal = console.log }) {
  const parAnnee = new Map();
  for (const l of lignes) parAnnee.set(l.annee, (parAnnee.get(l.annee) ?? 0) + 1);
  let ecarts = 0;
  journal('année  fichier   base');
  for (const a of [...parAnnee.keys()].sort((x, y) => x - y)) {
    const n = await client.compter(`annee=eq.${a}`);
    const ok = n === parAnnee.get(a);
    if (!ok) ecarts++;
    journal(`${a}   ${String(parAnnee.get(a)).padEnd(9)} ${n}${ok ? '' : ' ← ÉCART'}`);
  }
  const total = await client.compter();
  if (total !== lignes.length) ecarts++;
  journal(`TOTAL  ${lignes.length} · base ${total}${total === lignes.length ? '' : ' ← ÉCART'}`);
  journal(ecarts ? `${ecarts} écart(s).` : 'Aucun écart.');
  return { ecarts, total_fichier: lignes.length, total_base: total };
}

// ── Préparation commune aux trois modes ───────────────────────────────────────
export async function preparer({ chemin, depuis, jusqua, filtres, sommeArrondissements }) {
  const ext = extname(chemin).toLowerCase();
  if (ext === '.zip') throw new Error('fichier .zip : le décompresser d\'abord (Expand-Archive), puis donner le .csv ou le .xlsx');
  const collecte = creerCollecte({ depuis, jusqua });
  let lecture, encodage = null;
  if (ext === '.xlsx' || ext === '.xls') {
    lecture = await lireFichier({ feuilles: lireFeuilles(chemin), collecte });
  } else {
    encodage = detecterEncodage(echantillon(chemin));
    lecture = await lireFichier({ ouvrirLignes: () => lignesDepuisOctets(createReadStream(chemin, { highWaterMark: 1 << 20 }), encodage), collecte, filtres });
  }
  const { lignes, sommes } = construireLignes(collecte.valeurs, { sommeArrondissements });
  return { lignes, sommes, compteurs: collecte.c, lecture, encodage };
}

// ── Point d'entrée ────────────────────────────────────────────────────────────
export async function principal(argv = process.argv.slice(2), { env = process.env, fetchFn = fetch, journal = console.log } = {}) {
  const o = lireArguments(argv);
  if (o.mode === 'aide') { journal(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(2, 44).join('\n')); return 0; }
  if (!o.fichier) throw new Error('--fichier <chemin du fichier Insee> obligatoire');
  const chemin = resolve(o.fichier);
  if (!existsSync(chemin)) throw new Error(`fichier introuvable : ${chemin}`);
  const t0 = Date.now();
  const p = await preparer({ chemin, depuis: o.depuis, jusqua: o.jusqua, filtres: o.filtres, sommeArrondissements: o.sommeArrondissements });
  const ctrl = controler(p.lignes);
  const bloquant = p.compteurs.conflits > 0 || p.compteurs.non_entieres > 0 || p.compteurs.negatives > 0;
  if (o.mode === 'essai') {
    journal(JSON.stringify({
      mode: 'essai (aucune écriture, aucun appel réseau)', fichier: chemin, encodage: p.encodage, lecture: p.lecture,
      compteurs: p.compteurs, lignes_a_importer: p.lignes.length, dont_sommes_arrondissements: p.sommes,
      lots: Math.ceil(p.lignes.length / o.lot), taille_lot: o.lot, empreinte: empreinte(p.lignes), ...ctrl,
      verdict: bloquant || ctrl.alertes.length ? 'À REGARDER avant import (voir compteurs et alertes)' : 'OK pour import',
      duree_s: Math.round((Date.now() - t0) / 100) / 10,
    }, null, 2));
    return bloquant ? 1 : 0;
  }
  if (bloquant) throw new ErreurArret(`fichier incohérent (conflits ${p.compteurs.conflits}, non entières ${p.compteurs.non_entieres}, négatives ${p.compteurs.negatives}) : lancer --essai et regarder`);
  if (ctrl.alertes.length) throw new ErreurArret(`alertes de vraisemblance, import refusé : ${ctrl.alertes.join(' ; ')}`);
  const client = creerClient({ ...lireConfiguration(env), fetchFn });
  if (o.mode === 'verifier') return (await verifier({ client, lignes: p.lignes, journal })).ecarts ? 1 : 0;
  const st = statSync(chemin);
  journal(`INSEE-POP-2 — ${basename(chemin)} → ${TABLE} · ${p.lignes.length} lignes (${ctrl.annees}) · lots de ${o.lot}`);
  await importer({
    client, lignes: p.lignes, lot: o.lot, journal,
    identite: { fichier: basename(chemin), taille: st.size, depuis: o.depuis, jusqua: o.jusqua },
    cheminEtat: o.etat ? resolve(o.etat) : cheminEtatDefaut(chemin),
  });
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().then((code) => { process.exitCode = code; }, (e) => {
    console.error(`ERREUR${e instanceof ErreurArret ? ' (arrêt net)' : ''} : ${e?.message ?? e}`);
    process.exitCode = 2;
  });
}
