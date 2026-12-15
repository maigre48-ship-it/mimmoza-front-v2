#!/usr/bin/env node
// scripts/dvf/importer-dvf-brut.mjs
// =============================================================================
// DVF-IMPORT-A — import des « Demandes de valeurs foncières » au FORMAT BRUT DGFiP (fichier .txt, séparateur « | »)
// dans les tables texte public.dvf_2025_s1b, public.dvf_2025_s2 et public.dvf_2026_s1 (même schéma que
// public.dvf_2025_s1 : 43 colonnes text).
// DVF-IMPORT-A2 : dvf_2025_s1b reçoit le 1er semestre 2025 du fichier officiel (remplacement de dvf_2025_s1, qui
// contient des doublons massifs et des ventes manquantes — constat du 10/12/2026) ; la bascule s1b → s1 se fait
// ensuite par migration (M3), jamais par ce script.
// =============================================================================
// Node ≥ 22, AUCUN paquet (fetch, fs, TextDecoder natifs). Écriture par l'API REST de Supabase (PostgREST), par lots.
//
// Usage :
//   node scripts/dvf/importer-dvf-brut.mjs --essai    --fichier <ValeursFoncieres-2025.txt> --table dvf_2025_s2
//   node scripts/dvf/importer-dvf-brut.mjs            --fichier <ValeursFoncieres-2025.txt> --table dvf_2025_s2 [--lot 1000]
//   node scripts/dvf/importer-dvf-brut.mjs --verifier --fichier <ValeursFoncieres-2025.txt> --table dvf_2025_s2
//   node scripts/dvf/importer-dvf-brut.mjs --essai --distinctes --fichier <…> --table dvf_2025_s1b   (contrôle des doublons)
// Options : --depuis JJ/MM/AAAA  --jusqu-au JJ/MM/AAAA  (bornes INCLUSES, restreignent la période de la table)
//           --lot 100..1000 (défaut 1000)  --etat <chemin.json>  --encodage utf-8|latin1 (défaut : détection)
//           --distinctes (avec --essai) : lignes et lignes DISTINCTES par département sur la clé de 11 colonnes
//           (date, no_disposition, valeur, code_commune, section, no_plan, lot1, type_local, surface_reelle_bati,
//           surface_terrain, nature_culture) — à comparer à la base après import (aucun doublon introduit).
//
// Périodes autorisées par table (une ligne hors période n'est JAMAIS envoyée) :
//   dvf_2025_s1b : 01/01/2025 → 30/06/2025     (table neuve qui REMPLACERA dvf_2025_s1 à la bascule, migration M3)
//   dvf_2025_s2  : 01/07/2025 → 31/12/2025     dvf_2026_s1 : 01/01/2026 → 30/06/2026
//   dvf_2025_s1  : REFUSÉE (table lue par l'application ; jamais écrite par ce script, ni avant ni après la bascule).
//
// Variables d'environnement (JAMAIS en argument, JAMAIS écrites dans un fichier, JAMAIS affichées) :
//   SUPABASE_URL                URL du projet (https://<ref>.supabase.co) ;
//   SUPABASE_SERVICE_ROLE_KEY   clé service_role (import et --verifier ; --essai n'en a pas besoin).
//
// Valeurs : copiées À L'IDENTIQUE, en texte (dates JJ/MM/AAAA, virgule décimale, codes sans zéro de tête…) ; seul un
// champ VIDE devient NULL, comme dans dvf_2025_s1 (0 chaîne vide, valeurs absentes en NULL — constaté le 10/12/2026 ;
// indispensable : les vues *_typed font replace(valeur_fonciere, ',', '.')::numeric, qui échouerait sur '').
//
// Reprise : un fichier d'état (par défaut <fichier>.<table>.etat.json, à côté du .txt) garde le numéro de la dernière
// ligne du fichier dont le lot est confirmé en base, et le lot « en vol ». À la relance, le nombre de lignes en base
// (count exact) dit si le lot en vol est passé (PostgREST insère un lot en UNE transaction : tout ou rien).
// Premier lancement sans fichier d'état : la table doit être VIDE (sinon arrêt : pas de doublon possible).
// Erreurs : réseau, délai, 429 et 5xx → nouvel essai à délai croissant (1, 2, 4, 8, 16, 32 s) ; 4xx → arrêt net.
// =============================================================================

import { closeSync, createReadStream, existsSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// ── Colonnes : public.dvf_2025_s1, information_schema.columns, ordre ordinal_position (lu le 10/12/2026) ──────────
export const COLONNES = Object.freeze([
  'identifiant_document', 'reference_document', 'articles_cgi_1', 'articles_cgi_2', 'articles_cgi_3', 'articles_cgi_4',
  'articles_cgi_5', 'no_disposition', 'date_mutation', 'nature_mutation', 'valeur_fonciere', 'no_voie', 'btq',
  'type_voie', 'code_voie', 'voie', 'code_postal', 'commune', 'code_departement', 'code_commune', 'prefixe_section',
  'section', 'no_plan', 'no_volume', 'lot1', 'surface_carrez_lot1', 'lot2', 'surface_carrez_lot2', 'lot3',
  'surface_carrez_lot3', 'lot4', 'surface_carrez_lot4', 'lot5', 'surface_carrez_lot5', 'nombre_lots',
  'code_type_local', 'type_local', 'identifiant_local', 'surface_reelle_bati', 'nombre_pieces_principales',
  'nature_culture', 'nature_culture_speciale', 'surface_terrain',
]);

// En-tête du fichier DGFiP « Valeurs foncières » (notice descriptive), APRÈS normalisation (voir normaliserEntete),
// dans l'ordre du fichier ; la i-ème entrée correspond à COLONNES[i].
export const ENTETES_DGFIP = Object.freeze([
  'identifiant de document', 'reference document', '1 articles cgi', '2 articles cgi', '3 articles cgi',
  '4 articles cgi', '5 articles cgi', 'no disposition', 'date mutation', 'nature mutation', 'valeur fonciere',
  'no voie', 'b t q', 'type de voie', 'code voie', 'voie', 'code postal', 'commune', 'code departement',
  'code commune', 'prefixe de section', 'section', 'no plan', 'no volume', '1er lot', 'surface carrez du 1er lot',
  '2eme lot', 'surface carrez du 2eme lot', '3eme lot', 'surface carrez du 3eme lot', '4eme lot',
  'surface carrez du 4eme lot', '5eme lot', 'surface carrez du 5eme lot', 'nombre de lots', 'code type local',
  'type local', 'identifiant local', 'surface reelle bati', 'nombre pieces principales', 'nature culture',
  'nature culture speciale', 'surface terrain',
]);

export const PERIODES = Object.freeze({
  dvf_2025_s1b: Object.freeze({ depuis: 20250101, jusqu_au: 20250630 }),
  dvf_2025_s2: Object.freeze({ depuis: 20250701, jusqu_au: 20251231 }),
  dvf_2026_s1: Object.freeze({ depuis: 20260101, jusqu_au: 20260630 }),
});
export const TABLES_REFUSEES = Object.freeze(['dvf_2025_s1']);
const LOT_DEFAUT = 1000;
const LOT_MIN = 100;
const LOT_MAX = 1000;
const ATTENTES_MS = [1000, 2000, 4000, 8000, 16000, 32000];
const DELAI_REQUETE_MS = 60000;
const BOM = String.fromCharCode(0xfeff);
const SANS_BOM = (t) => (t.startsWith(BOM) ? t.slice(1) : t);
const DIACRITIQUES = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, 'g');
const CAR_REMPLACEMENT = String.fromCharCode(0xfffd);

// ── En-tête ───────────────────────────────────────────────────────────────────
/** « Surface Carrez du 1er lot » → « surface carrez du 1er lot » ; « B/T/Q » → « b t q » ; accents retirés. */
export function normaliserEntete(s) {
  return String(s ?? '').normalize('NFD').replace(DIACRITIQUES, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Vérifie que la première ligne du fichier correspond EXACTEMENT aux 43 colonnes, dans l'ordre.
 * Retourne { ok, nbChamps, ecarts: [{ position, attendu, lu }] } ; un « | » final (champ vide en trop) est toléré.
 */
export function analyserEntete(ligne) {
  const champs = decouper(SANS_BOM(String(ligne)));
  const ecarts = [];
  const n = Math.max(champs.length, ENTETES_DGFIP.length);
  for (let i = 0; i < n; i++) {
    const lu = champs[i] == null ? null : normaliserEntete(champs[i]);
    if (lu !== (ENTETES_DGFIP[i] ?? null)) {
      ecarts.push({ position: i + 1, attendu: ENTETES_DGFIP[i] ?? '(rien)', colonne: COLONNES[i] ?? null, lu: champs[i] ?? '(rien)' });
    }
  }
  return { ok: ecarts.length === 0, nbChamps: champs.length, ecarts };
}

/** Découpe une ligne sur « | » (le format DGFiP n'a ni guillemets ni échappement) ; « | » final toléré. */
export function decouper(ligne) {
  const champs = ligne.split('|');
  if (champs.length === COLONNES.length + 1 && champs[champs.length - 1] === '') champs.pop();
  return champs;
}

/** Ligne de données → objet { colonne: texte | null } (champ vide → null, tout le reste à l'identique). */
export function versObjet(champs) {
  const o = {};
  for (let i = 0; i < COLONNES.length; i++) o[COLONNES[i]] = champs[i] === '' || champs[i] == null ? null : champs[i];
  return o;
}

/**
 * Clé de 11 colonnes utilisée par le constat du 10/12/2026 pour compter les lignes distinctes (même clé que la requête
 * SQL count(distinct (date_mutation, no_disposition, valeur_fonciere, code_commune, section, no_plan, lot1, type_local,
 * surface_reelle_bati, surface_terrain, nature_culture)) des fichiers .controle-import.sql). NULL ≡ NULL, comme en SQL.
 */
export const CLE_DISTINCTE = Object.freeze(['date_mutation', 'no_disposition', 'valeur_fonciere', 'code_commune', 'section',
  'no_plan', 'lot1', 'type_local', 'surface_reelle_bati', 'surface_terrain', 'nature_culture']);
const NUL = String.fromCharCode(0);
export const empreinteCle = (o) => createHash('md5')
  .update(CLE_DISTINCTE.map((k) => (o[k] == null ? NUL : `=${o[k]}`)).join('|')).digest('base64');

// ── Dates ─────────────────────────────────────────────────────────────────────
/** « 09/01/2025 » → 20250109 ; null si le texte n'est pas une date JJ/MM/AAAA valide. */
export function dateVersNombre(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const j = Number(m[1]), mo = Number(m[2]), a = Number(m[3]);
  const d = new Date(Date.UTC(a, mo - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
  return a * 10000 + mo * 100 + j;
}
export const nombreVersDate = (n) => (n == null ? null
  : `${String(n % 100).padStart(2, '0')}/${String(Math.floor(n / 100) % 100).padStart(2, '0')}/${Math.floor(n / 10000)}`);

/** Période effective = période de la table ∩ options --depuis / --jusqu-au. Erreur si l'option sort de la période. */
export function periodeEffective(table, depuis, jusquAu) {
  const p = table ? PERIODES[table] : { depuis: 0, jusqu_au: 99991231 };
  const d = depuis == null ? p.depuis : dateVersNombre(depuis);
  const f = jusquAu == null ? p.jusqu_au : dateVersNombre(jusquAu);
  if (d == null) throw new Error(`--depuis « ${depuis} » : date attendue au format JJ/MM/AAAA`);
  if (f == null) throw new Error(`--jusqu-au « ${jusquAu} » : date attendue au format JJ/MM/AAAA`);
  if (d < p.depuis || f > p.jusqu_au) {
    throw new Error(`période ${nombreVersDate(d)} → ${nombreVersDate(f)} hors de celle de ${table} (${nombreVersDate(p.depuis)} → ${nombreVersDate(p.jusqu_au)})`);
  }
  if (d > f) throw new Error(`--depuis (${nombreVersDate(d)}) postérieur à --jusqu-au (${nombreVersDate(f)})`);
  return { depuis: d, jusqu_au: f };
}

// ── Table cible ───────────────────────────────────────────────────────────────
export function controlerTable(table, { obligatoire = true } = {}) {
  if (table == null) {
    if (obligatoire) throw new Error(`--table obligatoire : ${Object.keys(PERIODES).join(', ')}`);
    return null;
  }
  const t = String(table).trim().replace(/^public\./i, '').toLowerCase();
  if (TABLES_REFUSEES.includes(t)) {
    throw new Error(`REFUS : ${t} est la table du 1er semestre 2025 lue par l'application ; ce script n'y écrit jamais — le 1er semestre 2025 s'importe dans dvf_2025_s1b, puis la migration M3 fait la bascule (cibles : ${Object.keys(PERIODES).join(', ')})`);
  }
  if (!PERIODES[t]) throw new Error(`table « ${table} » non prise en charge (cibles : ${Object.keys(PERIODES).join(', ')})`);
  return t;
}

// ── Arguments et configuration ────────────────────────────────────────────────
const RESSEMBLE_A_UNE_CLE = /^(eyJ[\w-]{10,}\.|sb_secret_|sb_publishable_)/;

export function lireArguments(argv) {
  const o = { mode: 'import', fichier: null, table: null, depuis: null, jusquAu: null, lot: LOT_DEFAUT, etat: null, encodage: null, distinctes: false };
  for (const a of argv) {
    if (RESSEMBLE_A_UNE_CLE.test(String(a)) || /^--(cle|key|service|apikey)/i.test(String(a))) {
      throw new Error('une clé ne se passe JAMAIS en argument : définir $env:SUPABASE_SERVICE_ROLE_KEY dans la session');
    }
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const suivant = () => { const v = argv[++i]; if (v == null || String(v).startsWith('--')) throw new Error(`valeur manquante après ${a}`); return v; };
    if (a === '--essai') o.mode = 'essai';
    else if (a === '--verifier') o.mode = 'verifier';
    else if (a === '--distinctes') o.distinctes = true;
    else if (a === '--fichier') o.fichier = suivant();
    else if (a === '--table') o.table = suivant();
    else if (a === '--depuis') o.depuis = suivant();
    else if (a === '--jusqu-au' || a === '--jusquau') o.jusquAu = suivant();
    else if (a === '--etat') o.etat = suivant();
    else if (a === '--encodage') {
      const e = suivant().toLowerCase().replace('_', '-');
      if (!['utf-8', 'utf8', 'latin1', 'latin-1', 'iso-8859-1', 'windows-1252'].includes(e)) throw new Error(`--encodage « ${e} » : utf-8 ou latin1`);
      o.encodage = e.startsWith('utf') ? 'utf-8' : 'latin1';
    } else if (a === '--lot') {
      const n = Number(suivant());
      if (!Number.isInteger(n) || n < LOT_MIN || n > LOT_MAX) throw new Error(`--lot : entier entre ${LOT_MIN} et ${LOT_MAX}`);
      o.lot = n;
    } else if (a === '--aide' || a === '--help' || a === '-h') o.mode = 'aide';
    else throw new Error(`argument inconnu : ${a}`);
  }
  if (o.distinctes && o.mode !== 'essai') throw new Error('--distinctes ne va qu\'avec --essai (aucune écriture)');
  return o;
}

/** URL et clé : UNIQUEMENT les variables d'environnement. */
export function lireConfiguration(env = process.env) {
  const url = String(env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const cle = String(env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url) throw new Error('variable d\'environnement SUPABASE_URL absente (voir PLAN-DVF-IMPORT-A.md, étape « variables »)');
  if (!/^https:\/\/[^/]+$/.test(url)) throw new Error('SUPABASE_URL doit être de la forme https://<ref>.supabase.co');
  if (!cle) throw new Error('variable d\'environnement SUPABASE_SERVICE_ROLE_KEY absente (elle ne doit JAMAIS être écrite dans un fichier)');
  if (cle.startsWith('sb_publishable_')) throw new Error('SUPABASE_SERVICE_ROLE_KEY contient une clé PUBLIQUE : il faut la clé service_role (secrète)');
  return { url, cle };
}

// ── Lecture du fichier (encodage, lignes) ─────────────────────────────────────
/** UTF-8 si l'échantillon se décode strictement en UTF-8 (BOM ou non), sinon latin-1. */
export function detecterEncodage(octets) {
  let b = octets;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return 'utf-8';
  // Ne pas couper un caractère multi-octets en fin d'échantillon : on s'arrête au dernier saut de ligne.
  const fin = b.lastIndexOf(0x0a);
  if (fin > 0 && fin < b.length - 1) b = b.subarray(0, fin + 1);
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return 'utf-8'; } catch { return 'latin1'; }
}

export function echantillonFichier(chemin, taille = 1 << 20) {
  const fd = openSync(chemin, 'r');
  try {
    const b = Buffer.alloc(taille);
    const n = readSync(fd, b, 0, taille, 0);
    return b.subarray(0, n);
  } finally { closeSync(fd); }
}

/**
 * Flux d'octets (itérable asynchrone de Buffer) → lignes { numero (1 = en-tête), texte } décodées.
 * En UTF-8 le décodage est STRICT : un octet invalide arrête tout avec le numéro de ligne.
 */
export async function* lignesDepuisOctets(octets, encodage) {
  const dec = new TextDecoder(encodage === 'latin1' ? 'latin1' : 'utf-8', { fatal: encodage !== 'latin1' });
  let reste = '';
  let numero = 0;
  const decoder = (b, stream) => {
    try { return dec.decode(b, { stream }); } catch {
      // Numéro de ligne : lignes complètes déjà rendues + sauts de ligne avant le premier octet invalide.
      const t = b ? new TextDecoder('utf-8').decode(b) : '';
      const k = t.indexOf(CAR_REMPLACEMENT);
      const avant = reste + (k >= 0 ? t.slice(0, k) : t);
      const sauts = (avant.match(/\n/g) ?? []).length;
      throw new Error(`octets non UTF-8 vers la ligne ${numero + sauts + 1} : relancer avec --encodage latin1`);
    }
  };
  for await (const morceau of octets) {
    const bloc = reste + decoder(morceau, true);
    let debut = 0;
    let i;
    while ((i = bloc.indexOf('\n', debut)) >= 0) {
      let t = bloc.slice(debut, i);
      debut = i + 1;
      if (t.endsWith('\r')) t = t.slice(0, -1);
      numero++;
      if (numero === 1) t = SANS_BOM(t);
      yield { numero, texte: t };
    }
    reste = bloc.slice(debut);
  }
  reste += decoder(undefined, false);
  if (reste.endsWith('\r')) reste = reste.slice(0, -1);
  if (reste.length) { numero++; yield { numero, texte: numero === 1 ? SANS_BOM(reste) : reste }; }
}

export function lignesFichier(chemin, encodage) {
  return lignesDepuisOctets(createReadStream(chemin, { highWaterMark: 1 << 20 }), encodage);
}

// ── Parcours ──────────────────────────────────────────────────────────────────
const incr = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

/**
 * Parcourt les lignes : contrôle l'en-tête, découpe, filtre sur la période, appelle `surLigne(objet, numero)` pour
 * chaque ligne retenue dont le numéro est > `apresLigne`. `strict` : arrêt à la 1re ligne mal formée ou à date
 * illisible (import) ; sinon on compte (essai). Retourne les compteurs.
 */
export async function parcourir(lignes, { periode, surLigne = null, apresLigne = 1, strict = true, echantillons = 0, distinctes = false } = {}) {
  const c = {
    lignes_donnees: 0, retenues: 0, hors_periode: 0, deja_traitees: 0, mal_formees: 0, dates_illisibles: 0,
    date_min_fichier: null, date_max_fichier: null, date_min_retenue: null, date_max_retenue: null,
    par_departement: {}, erreurs: [], derniere_ligne: 0,
    formats: {
      valeur_fonciere: { virgule_2_decimales: 0, vide: 0, autre: 0 },
      longueur_code_postal: {}, longueur_code_commune: {}, longueur_code_departement: {}, nature_mutation: {}, type_local: {},
    },
    echantillon: [],
    distinctes: distinctes ? new Map() : null, // département → { lignes, cles: Set(empreinte) }
  };
  let entete = false;
  const signaler = (numero, message) => {
    if (strict) throw new Error(`ligne ${numero} : ${message}`);
    if (c.erreurs.length < 20) c.erreurs.push({ ligne: numero, message });
  };
  for await (const { numero, texte } of lignes) {
    c.derniere_ligne = numero;
    if (!entete) {
      const e = analyserEntete(texte);
      if (!e.ok) {
        const detail = e.ecarts.slice(0, 5).map((x) => `n° ${x.position} attendu « ${x.attendu} » (${x.colonne ?? '—'}), lu « ${x.lu} »`).join(' ; ');
        throw new Error(`en-tête inattendu (${e.nbChamps} champs pour ${COLONNES.length}) : ${detail}${e.ecarts.length > 5 ? ` … (+${e.ecarts.length - 5})` : ''}`);
      }
      entete = true;
      continue;
    }
    if (texte === '') continue; // ligne vide (fin de fichier)
    c.lignes_donnees++;
    const champs = decouper(texte);
    if (champs.length !== COLONNES.length) { c.mal_formees++; signaler(numero, `${champs.length} champs au lieu de ${COLONNES.length}`); continue; }
    const date = dateVersNombre(champs[8]);
    if (date == null) { c.dates_illisibles++; signaler(numero, `date_mutation illisible « ${champs[8]} »`); continue; }
    if (c.date_min_fichier == null || date < c.date_min_fichier) c.date_min_fichier = date;
    if (c.date_max_fichier == null || date > c.date_max_fichier) c.date_max_fichier = date;
    if (periode && (date < periode.depuis || date > periode.jusqu_au)) { c.hors_periode++; continue; }
    c.retenues++;
    if (c.date_min_retenue == null || date < c.date_min_retenue) c.date_min_retenue = date;
    if (c.date_max_retenue == null || date > c.date_max_retenue) c.date_max_retenue = date;
    const o = versObjet(champs);
    incr(c.par_departement, o.code_departement ?? '∅');
    if (c.distinctes) {
      const dep = o.code_departement ?? '∅';
      let e = c.distinctes.get(dep);
      if (!e) { e = { lignes: 0, cles: new Set() }; c.distinctes.set(dep, e); }
      e.lignes++;
      e.cles.add(empreinteCle(o));
    }
    const f = c.formats;
    if (o.valeur_fonciere == null) f.valeur_fonciere.vide++;
    else if (/^\d+,\d{2}$/.test(o.valeur_fonciere)) f.valeur_fonciere.virgule_2_decimales++;
    else f.valeur_fonciere.autre++;
    incr(f.longueur_code_postal, String(o.code_postal?.length ?? '∅'));
    incr(f.longueur_code_commune, String(o.code_commune?.length ?? '∅'));
    incr(f.longueur_code_departement, String(o.code_departement?.length ?? '∅'));
    incr(f.nature_mutation, o.nature_mutation ?? '∅');
    incr(f.type_local, o.type_local ?? '∅');
    if (c.echantillon.length < echantillons) c.echantillon.push({ ligne: numero, ...o });
    if (numero <= apresLigne) { c.deja_traitees++; continue; }
    if (surLigne) await surLigne(o, numero);
  }
  if (!entete) throw new Error('fichier vide (pas d\'en-tête)');
  return c;
}

// ── Client PostgREST ──────────────────────────────────────────────────────────
export class ErreurArret extends Error {}

function messageHttp(statut, corps, quoi) {
  let detail = corps;
  try { const j = JSON.parse(corps); detail = [j.code, j.message, j.details, j.hint].filter(Boolean).join(' · '); } catch { /* texte brut */ }
  const aide = {
    400: 'requête refusée (colonne inconnue ou valeur invalide)',
    401: 'clé refusée : vérifier SUPABASE_SERVICE_ROLE_KEY (clé service_role du bon projet)',
    403: 'droit refusé : la clé n\'est pas la clé service_role, ou la table n\'accorde pas ce droit',
    404: 'table introuvable : migration non appliquée (M2 pour dvf_2026_s1, M1 pour dvf_2025_s1b), bascule M3 déjà faite (dvf_2025_s1b renommée en dvf_2025_s1) ou nom de table erroné',
    409: 'conflit',
    413: 'lot trop gros : relancer avec --lot 500',
  }[statut] ?? 'erreur côté client';
  return `${quoi} : HTTP ${statut} — ${aide}${detail ? ` — ${String(detail).slice(0, 400)}` : ''}`;
}

/**
 * Client minimal. La clé ne sort jamais de cet objet et est masquée dans tout message d'erreur.
 * `attendreFn` est injectable (tests).
 */
export function creerClient({ url, cle, fetchFn = fetch, attendreFn = (ms) => new Promise((r) => setTimeout(r, ms)), journal = console.error, attentes = ATTENTES_MS }) {
  const masquer = (s) => (cle ? String(s).split(cle).join('***') : String(s));
  const entetes = (extra = {}) => ({
    apikey: cle,
    ...(cle.startsWith('eyJ') ? { Authorization: `Bearer ${cle}` } : {}), // clé JWT historique ; une sb_secret_ passe par apikey seule
    ...extra,
  });
  async function requete(methode, chemin, { headers = {}, body, quoi, avantReessai = null }) {
    let derniere = null;
    for (let k = 0; k <= attentes.length; k++) {
      if (k > 0) {
        journal(`  nouvel essai ${k}/${attentes.length} dans ${attentes[k - 1] / 1000} s (${masquer(derniere)})`);
        await attendreFn(attentes[k - 1]);
        // Écriture : la réponse a pu se perdre APRÈS l'enregistrement (coupure, 502/504 de la passerelle) ;
        // avant de renvoyer, on demande à l'appelant si le lot est déjà en base (comptage exact).
        if (avantReessai && await avantReessai()) return null;
      }
      let r;
      try {
        r = await fetchFn(`${url}/rest/v1/${chemin}`, {
          method: methode, headers: entetes(headers), body, signal: AbortSignal.timeout(DELAI_REQUETE_MS),
        });
      } catch (e) {
        derniere = `réseau/délai : ${e?.name === 'TimeoutError' ? `pas de réponse en ${DELAI_REQUETE_MS / 1000} s` : e?.message ?? e}`;
        continue;
      }
      if (r.status === 429 || r.status >= 500) {
        const t = await r.text().catch(() => '');
        derniere = `HTTP ${r.status}${/57014/.test(t) ? ' (délai de requête dépassé : envisager --lot 500)' : ''} ${t.slice(0, 200)}`;
        continue;
      }
      if (r.status >= 400) throw new ErreurArret(masquer(messageHttp(r.status, await r.text().catch(() => ''), quoi)));
      return r;
    }
    throw new Error(masquer(`${quoi} : abandon après ${attentes.length + 1} essais — ${derniere}`));
  }
  return {
    /** Nombre exact de lignes (HEAD + Prefer: count=exact → Content-Range « …/N »). */
    async compter(table, filtre = '') {
      const r = await requete('HEAD', `${table}?select=code_departement${filtre ? `&${filtre}` : ''}`, {
        headers: { Prefer: 'count=exact', 'Range-Unit': 'items', Range: '0-0' }, quoi: `comptage ${table}`,
      });
      const cr = r.headers.get('content-range') ?? '';
      const n = Number(cr.split('/')[1]);
      if (!Number.isFinite(n)) throw new Error(`comptage ${table} : Content-Range illisible « ${cr} »`);
      return n;
    },
    /** Vérifie que les 43 colonnes existent dans la table (sinon HTTP 400 → arrêt). */
    async verifierColonnes(table) {
      await requete('GET', `${table}?select=${COLONNES.join(',')}&limit=1`, { quoi: `colonnes de ${table}` });
    },
    /** `dejaEnBase()` (facultatif) : appelé avant chaque nouvel essai ; vrai → le lot est passé, on ne renvoie pas. */
    async inserer(table, lignes, { dejaEnBase = null } = {}) {
      await requete('POST', table, {
        headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(lignes),
        quoi: `envoi ${table}`, avantReessai: dejaEnBase,
      });
    },
  };
}

// ── État de reprise ───────────────────────────────────────────────────────────
export const cheminEtatDefaut = (fichier, table) => `${resolve(fichier)}.${table}.etat.json`;

export function lireEtat(chemin) {
  if (!existsSync(chemin)) return null;
  return JSON.parse(readFileSync(chemin, 'utf8'));
}
export function ecrireEtat(chemin, etat) {
  const tmp = `${chemin}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...etat, maj: new Date().toISOString() }, null, 2), 'utf8');
  renameSync(tmp, chemin);
}

// ── Import ────────────────────────────────────────────────────────────────────
/**
 * Import avec reprise. `ouvrirLignes()` rend un nouvel itérable de lignes (le fichier est relu à chaque appel).
 * `identite` décrit le fichier (nom, taille) : une reprise sur un autre fichier ou une autre période est refusée.
 */
export async function importer({ client, table, periode, lot = LOT_DEFAUT, ouvrirLignes, identite, cheminEtat, journal = console.log }) {
  controlerTable(table);
  const ref = { ...identite, table, depuis: periode.depuis, jusqu_au: periode.jusqu_au };
  await client.verifierColonnes(table);
  const enBase = await client.compter(table);
  let etat = lireEtat(cheminEtat);
  if (!etat) {
    if (enBase !== 0) {
      throw new ErreurArret(`${table} contient déjà ${enBase} lignes et aucun fichier d'état n'existe (${cheminEtat}) : arrêt pour éviter les doublons. `
        + 'Si c\'est un essai raté, vider la table (voir le plan, « retour arrière ») puis relancer.');
    }
    etat = { ...ref, ligne: 1, envoyees: 0, en_vol: null, termine: false };
    ecrireEtat(cheminEtat, etat);
  } else {
    for (const k of Object.keys(ref)) {
      if (etat[k] !== ref[k]) throw new ErreurArret(`fichier d'état ${cheminEtat} : « ${k} » = ${etat[k]} ≠ ${ref[k]} (autre fichier ou autre période) — arrêt`);
    }
    if (etat.termine) {
      journal(`Déjà terminé d'après ${cheminEtat} : ${etat.envoyees} lignes envoyées, ${enBase} en base.`);
      return { envoyees: etat.envoyees, en_base: enBase, deja_termine: true };
    }
    if (etat.en_vol) {
      if (enBase === etat.envoyees + etat.en_vol.n) {
        journal(`Reprise : le lot en vol (lignes jusqu'à ${etat.en_vol.jusqu_a}) est bien en base.`);
        etat = { ...etat, ligne: etat.en_vol.jusqu_a, envoyees: enBase, en_vol: null };
      } else if (enBase === etat.envoyees) {
        journal('Reprise : le lot en vol n\'est pas en base, il sera renvoyé.');
        etat = { ...etat, en_vol: null };
      } else {
        throw new ErreurArret(`incohérence : ${enBase} lignes en base, ${etat.envoyees} confirmées + ${etat.en_vol.n} en vol — arrêt (voir le plan, « retour arrière »)`);
      }
      ecrireEtat(cheminEtat, etat);
    } else if (enBase !== etat.envoyees) {
      throw new ErreurArret(`incohérence : ${enBase} lignes en base pour ${etat.envoyees} confirmées par ${cheminEtat} — arrêt`);
    }
    journal(`Reprise après la ligne ${etat.ligne} du fichier (${etat.envoyees} lignes déjà en base).`);
  }

  const t0 = Date.now();
  let tampon = [];
  let dernierNumero = etat.ligne;
  let lotsDepuisJournal = 0;
  const envoyer = async () => {
    if (!tampon.length) return;
    const n = tampon.length;
    etat = { ...etat, en_vol: { jusqu_a: dernierNumero, n } };
    ecrireEtat(cheminEtat, etat);
    const avant = etat.envoyees;
    await client.inserer(table, tampon, {
      dejaEnBase: async () => {
        const nb = await client.compter(table);
        if (nb === avant + n) { journal('  le lot était déjà enregistré (réponse perdue) : pas de renvoi'); return true; }
        if (nb === avant) return false;
        throw new ErreurArret(`incohérence pendant l'envoi : ${nb} lignes en base, ${avant} attendues avant ce lot de ${n}`);
      },
    });
    etat = { ...etat, ligne: dernierNumero, envoyees: avant + n, en_vol: null };
    ecrireEtat(cheminEtat, etat);
    tampon = [];
    if (++lotsDepuisJournal >= 50) {
      lotsDepuisJournal = 0;
      const s = (Date.now() - t0) / 1000;
      journal(`  ${etat.envoyees} lignes en base · ligne ${etat.ligne} du fichier · ${Math.round(s)} s`);
    }
  };
  const c = await parcourir(ouvrirLignes(), {
    periode, apresLigne: etat.ligne, strict: true,
    surLigne: async (o, numero) => {
      tampon.push(o);
      dernierNumero = numero;
      if (tampon.length >= lot) await envoyer();
    },
  });
  await envoyer();
  const final = await client.compter(table);
  etat = { ...etat, ligne: c.derniere_ligne, termine: final === c.retenues };
  ecrireEtat(cheminEtat, etat);
  const bilan = { table, retenues_fichier: c.retenues, hors_periode: c.hors_periode, envoyees: etat.envoyees, en_base: final, duree_s: Math.round((Date.now() - t0) / 1000) };
  if (final !== c.retenues) throw new ErreurArret(`écart final : ${final} lignes en base pour ${c.retenues} retenues dans le fichier — ${JSON.stringify(bilan)}`);
  journal(`Terminé : ${JSON.stringify(bilan)}`);
  return bilan;
}

// ── Vérification fichier ↔ base ───────────────────────────────────────────────
export async function verifier({ client, table, periode, ouvrirLignes, journal = console.log }) {
  controlerTable(table);
  const c = await parcourir(ouvrirLignes(), { periode, strict: false });
  const total = await client.compter(table);
  const lignes = [];
  let ecarts = 0;
  for (const dep of Object.keys(c.par_departement).sort()) {
    const attendu = c.par_departement[dep];
    const n = dep === '∅' ? await client.compter(table, 'code_departement=is.null')
      : await client.compter(table, `code_departement=eq.${encodeURIComponent(dep)}`);
    if (n !== attendu) ecarts++;
    lignes.push({ dep, fichier: attendu, base: n, ok: n === attendu });
  }
  if (total !== c.retenues) ecarts++;
  journal('dép   fichier     base');
  for (const l of lignes) journal(`${l.dep.padEnd(5)} ${String(l.fichier).padEnd(11)} ${String(l.base).padEnd(11)}${l.ok ? '' : ' ← ÉCART'}`);
  journal(`TOTAL fichier ${c.retenues} (période ${nombreVersDate(periode.depuis)} → ${nombreVersDate(periode.jusqu_au)}) · base ${total}${total === c.retenues ? '' : ' ← ÉCART'}`);
  journal(ecarts ? `${ecarts} écart(s).` : 'Aucun écart.');
  return { total_fichier: c.retenues, total_base: total, ecarts, departements: lignes, erreurs_fichier: c.erreurs };
}

// ── Essai (aucun réseau, aucune clé) ──────────────────────────────────────────
/** Résumé { cle, total: [lignes, distinctes], par_departement: { dep: [lignes, distinctes] } } (distinctes au sein du département). */
export function resumerDistinctes(m) {
  if (!m) return null;
  const tous = new Set();
  let lignes = 0;
  const par = {};
  for (const [dep, e] of [...m].sort(([a], [b]) => a.localeCompare(b))) {
    par[dep] = [e.lignes, e.cles.size];
    lignes += e.lignes;
    for (const k of e.cles) tous.add(k);
  }
  return { cle: CLE_DISTINCTE.join(', '), total: [lignes, tous.size], par_departement: par };
}

export async function essai({ ouvrirLignes, periode, lot = LOT_DEFAUT, encodage, origine, table, distinctes = false }) {
  const t0 = Date.now();
  const c = await parcourir(ouvrirLignes(), { periode, strict: false, echantillons: 3, distinctes });
  const d = (n) => nombreVersDate(n);
  return {
    mode: 'essai (aucune écriture, aucun appel réseau)', origine, table: table ?? '(aucune)', encodage,
    periode: periode ? `${d(periode.depuis)} → ${d(periode.jusqu_au)}` : 'toutes dates',
    entete: `OK (${COLONNES.length} colonnes)`,
    lignes_donnees: c.lignes_donnees, retenues: c.retenues, hors_periode: c.hors_periode,
    mal_formees: c.mal_formees, dates_illisibles: c.dates_illisibles, erreurs: c.erreurs,
    dates_fichier: `${d(c.date_min_fichier)} → ${d(c.date_max_fichier)}`,
    dates_retenues: `${d(c.date_min_retenue)} → ${d(c.date_max_retenue)}`,
    lots_a_envoyer: Math.ceil(c.retenues / lot), taille_lot: lot,
    nb_departements: Object.keys(c.par_departement).length,
    par_departement: Object.fromEntries(Object.entries(c.par_departement).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [`dep ${k}`, v])),
    formats: c.formats, echantillon: c.echantillon,
    ...(distinctes ? { distinctes: resumerDistinctes(c.distinctes) } : {}),
    duree_s: Math.round((Date.now() - t0) / 100) / 10,
  };
}

// ── Point d'entrée ────────────────────────────────────────────────────────────
export async function principal(argv = process.argv.slice(2), { env = process.env, fetchFn = fetch, journal = console.log } = {}) {
  const o = lireArguments(argv);
  if (o.mode === 'aide') { journal(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(3, 43).join('\n')); return 0; }
  if (!o.fichier) throw new Error('--fichier <chemin du .txt DGFiP> obligatoire');
  const chemin = resolve(o.fichier);
  if (!existsSync(chemin)) throw new Error(`fichier introuvable : ${chemin}`);
  if (/\.zip$/i.test(chemin)) throw new Error('fichier .zip : le décompresser d\'abord (Expand-Archive), puis donner le .txt');
  const table = controlerTable(o.table, { obligatoire: o.mode !== 'essai' });
  const periode = table || o.depuis || o.jusquAu ? periodeEffective(table, o.depuis, o.jusquAu) : null;
  const encodage = o.encodage ?? detecterEncodage(echantillonFichier(chemin));
  const ouvrirLignes = () => lignesFichier(chemin, encodage);
  if (o.mode === 'essai') {
    journal(JSON.stringify(await essai({ ouvrirLignes, periode, lot: o.lot, encodage, origine: chemin, table, distinctes: o.distinctes }), null, 2));
    return 0;
  }
  const client = creerClient({ ...lireConfiguration(env), fetchFn });
  if (o.mode === 'verifier') {
    const r = await verifier({ client, table, periode, ouvrirLignes, journal });
    return r.ecarts ? 1 : 0;
  }
  const st = statSync(chemin);
  journal(`DVF-IMPORT-A — ${basename(chemin)} (${encodage}) → ${table} · période ${nombreVersDate(periode.depuis)} → ${nombreVersDate(periode.jusqu_au)} · lots de ${o.lot}`);
  await importer({
    client, table, periode, lot: o.lot, ouvrirLignes, journal,
    identite: { fichier: basename(chemin), taille: st.size },
    cheminEtat: o.etat ? resolve(o.etat) : cheminEtatDefaut(chemin, table),
  });
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().then((code) => { process.exitCode = code; }, (e) => {
    console.error(`ERREUR${e instanceof ErreurArret ? ' (arrêt net)' : ''} : ${e?.message ?? e}`);
    process.exitCode = 2;
  });
}
