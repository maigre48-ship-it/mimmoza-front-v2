// supabase/functions/_shared/dvf/geoDvf.ts
// =============================================================================
// DVF-IMPORT-1 — lecture et mise en forme des fichiers geo-dvf (Etalab, Licence Ouverte 2.0)
// =============================================================================
// Module PUR (aucun accès réseau, aucune dépendance) partagé par :
//   · scripts/dvf/importer-dvf.mjs (Node ≥ 22.18, suppression native des types) ;
//   · _shared/dvf/depotDvf.ts (Deno, repli sur les CSV en ligne).
// Syntaxe « effaçable » uniquement (pas d'enum, pas de namespace) : Node exécute ce fichier sans compilation.
//
// Format source : https://files.data.gouv.fr/geo-dvf/latest/csv/<année>/departements/<dep>.csv.gz
// 40 colonnes, séparateur virgule, sans guillemets en pratique (vérifié sur les 15 fichiers de `_dvf-reel`),
// mais le découpage gère quand même les guillemets RFC 4180 par prudence.
// Une ligne = une mutation × une disposition × une parcelle × un local (ou une nature de culture) : une même
// mutation occupe donc souvent plusieurs lignes, et des lignes STRICTEMENT identiques existent (127 doublons
// exacts dans Lyon 3e, 1er semestre 2025) — d'où la clé « empreinte de la ligne + rang d'occurrence ».
// =============================================================================

/** En-tête attendu des fichiers geo-dvf (ordre officiel). */
export const COLONNES_GEO_DVF = [
  'id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere',
  'adresse_numero', 'adresse_suffixe', 'adresse_nom_voie', 'adresse_code_voie', 'code_postal',
  'code_commune', 'nom_commune', 'code_departement', 'ancien_code_commune', 'ancien_nom_commune',
  'id_parcelle', 'ancien_id_parcelle', 'numero_volume',
  'lot1_numero', 'lot1_surface_carrez', 'lot2_numero', 'lot2_surface_carrez', 'lot3_numero', 'lot3_surface_carrez',
  'lot4_numero', 'lot4_surface_carrez', 'lot5_numero', 'lot5_surface_carrez', 'nombre_lots',
  'code_type_local', 'type_local', 'surface_reelle_bati', 'nombre_pieces_principales',
  'code_nature_culture', 'nature_culture', 'code_nature_culture_speciale', 'nature_culture_speciale',
  'surface_terrain', 'longitude', 'latitude',
] as const;

/** Colonnes indispensables : sans elles le fichier n'est pas un geo-dvf exploitable. */
export const COLONNES_REQUISES = [
  'id_mutation', 'date_mutation', 'nature_mutation', 'valeur_fonciere', 'code_commune', 'code_departement',
  'type_local', 'surface_reelle_bati', 'longitude', 'latitude',
] as const;

/** Ligne de la table public.dvf_mutations (hors colonne générée `geog`). */
export interface MutationDvf {
  cle: string;                       // uuid déterministe (empreinte de la ligne brute + rang d'occurrence)
  millesime: number;                 // année du FICHIER (clé de partition)
  code_departement: string;
  id_mutation: string;
  date_mutation: string;             // AAAA-MM-JJ
  nature_mutation: string | null;
  valeur_fonciere: number | null;
  nombre_lots: number | null;
  code_commune: string;
  nom_commune: string | null;
  code_postal: string | null;
  adresse: string | null;
  id_parcelle: string | null;
  type_local: string | null;
  surface_reelle_bati: number | null;
  nombre_pieces_principales: number | null;
  lot1_surface_carrez: number | null;
  lot2_surface_carrez: number | null;
  lot3_surface_carrez: number | null;
  lot4_surface_carrez: number | null;
  lot5_surface_carrez: number | null;
  surface_terrain: number | null;
  longitude: number | null;
  latitude: number | null;
}

export type MotifRejet = 'colonnes' | 'id_mutation' | 'date' | 'commune' | 'departement';

/**
 * Découpe une ligne CSV (virgule) en champs. Gère les champs entre guillemets et les guillemets doublés.
 * Retourne aussi `ouverte = true` si la ligne se termine dans un champ entre guillemets (saut de ligne
 * dans une valeur) : l'appelant doit alors lui recoller la ligne suivante.
 */
export function decouperLigneCsv(ligne: string): { champs: string[]; ouverte: boolean } {
  if (ligne.indexOf('"') === -1) return { champs: ligne.split(','), ouverte: false };
  const champs: string[] = [];
  let courant = '';
  let dansGuillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (dansGuillemets) {
      if (c === '"') {
        if (ligne[i + 1] === '"') { courant += '"'; i++; } else dansGuillemets = false;
      } else courant += c;
    } else if (c === '"') dansGuillemets = true;
    else if (c === ',') { champs.push(courant); courant = ''; }
    else courant += c;
  }
  champs.push(courant);
  return { champs, ouverte: dansGuillemets };
}

/**
 * Assemble des lignes physiques en enregistrements logiques (une valeur entre guillemets peut contenir un saut
 * de ligne). Sans état global : l'appelant garde `reste` entre deux appels.
 */
export function* enregistrementsCsv(lignes: Iterable<string>): Generator<{ brute: string; champs: string[] }> {
  let attente: string | null = null;
  for (const l0 of lignes) {
    const l = l0.endsWith('\r') ? l0.slice(0, -1) : l0;
    const brute: string = attente == null ? l : attente + '\n' + l;
    const { champs, ouverte } = decouperLigneCsv(brute);
    if (ouverte) { attente = brute; continue; }
    attente = null;
    if (brute.trim() === '') continue;
    yield { brute, champs };
  }
  if (attente != null) {
    const { champs } = decouperLigneCsv(attente);
    yield { brute: attente, champs };
  }
}

/** Index des colonnes à partir de l'en-tête ; lève si une colonne requise manque. */
export function indexEnTete(champs: readonly string[]): Record<string, number> {
  const idx: Record<string, number> = {};
  champs.forEach((h, i) => { idx[h.trim().replace(/^\uFEFF/, '')] = i; });
  const manquantes = COLONNES_REQUISES.filter((c) => !(c in idx));
  if (manquantes.length) throw new Error(`En-tête geo-dvf invalide : colonnes manquantes ${manquantes.join(', ')}`);
  return idx;
}

function texte(v: string | undefined): string | null {
  if (v == null) return null;
  const s = v.trim();
  return s === '' ? null : s;
}
function nombre(v: string | undefined): number | null {
  const s = texte(v);
  if (s == null) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function entier(v: string | undefined): number | null {
  const n = nombre(v);
  return n == null ? null : Math.round(n);
}
function decimal2(v: string | undefined): number | null {
  const n = nombre(v);
  return n == null ? null : Math.round(n * 100) / 100;
}

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_COMMUNE = /^(\d{5}|2[AB]\d{3})$/;
const RE_DEP = /^(\d{2}|2[AB]|97\d)$/;

/** Département déduit d'un code commune INSEE (97x pour l'outre-mer, 2A/2B pour la Corse). */
export function departementDeCommune(codeCommune: string): string {
  return codeCommune.startsWith('97') ? codeCommune.slice(0, 3) : codeCommune.slice(0, 2);
}

/**
 * Met en forme un enregistrement geo-dvf. Ne calcule PAS la clé (le hachage dépend de l'environnement :
 * node:crypto côté importeur) : la clé est passée par l'appelant.
 */
export function mapperEnregistrement(
  champs: readonly string[],
  idx: Record<string, number>,
  ctx: { millesime: number; cle: string },
): { ligne: MutationDvf } | { rejet: MotifRejet } {
  const v = (nom: string): string | undefined => (nom in idx ? champs[idx[nom]] : undefined);
  if (champs.length < COLONNES_REQUISES.length) return { rejet: 'colonnes' };
  const idMutation = texte(v('id_mutation'));
  if (!idMutation) return { rejet: 'id_mutation' };
  const date = texte(v('date_mutation'));
  if (!date || !RE_DATE.test(date)) return { rejet: 'date' };
  const commune = texte(v('code_commune'));
  if (!commune || !RE_COMMUNE.test(commune)) return { rejet: 'commune' };
  const dep = texte(v('code_departement')) ?? departementDeCommune(commune);
  if (!RE_DEP.test(dep)) return { rejet: 'departement' };

  const adresse = [texte(v('adresse_numero')), texte(v('adresse_suffixe')), texte(v('adresse_nom_voie'))]
    .filter(Boolean).join(' ') || null;
  let lon = nombre(v('longitude'));
  let lat = nombre(v('latitude'));
  // Coordonnées hors bornes (ou une seule des deux) : on garde la vente, sans position.
  if (lon == null || lat == null || Math.abs(lon) > 180 || Math.abs(lat) > 90) { lon = null; lat = null; }

  return {
    ligne: {
      cle: ctx.cle,
      millesime: ctx.millesime,
      code_departement: dep,
      id_mutation: idMutation,
      date_mutation: date,
      nature_mutation: texte(v('nature_mutation')),
      valeur_fonciere: decimal2(v('valeur_fonciere')),
      nombre_lots: entier(v('nombre_lots')),
      code_commune: commune,
      nom_commune: texte(v('nom_commune')),
      code_postal: texte(v('code_postal')),
      adresse,
      id_parcelle: texte(v('id_parcelle')),
      type_local: texte(v('type_local')),
      surface_reelle_bati: entier(v('surface_reelle_bati')),
      nombre_pieces_principales: entier(v('nombre_pieces_principales')),
      lot1_surface_carrez: decimal2(v('lot1_surface_carrez')),
      lot2_surface_carrez: decimal2(v('lot2_surface_carrez')),
      lot3_surface_carrez: decimal2(v('lot3_surface_carrez')),
      lot4_surface_carrez: decimal2(v('lot4_surface_carrez')),
      lot5_surface_carrez: decimal2(v('lot5_surface_carrez')),
      surface_terrain: entier(v('surface_terrain')),
      longitude: lon,
      latitude: lat,
    },
  };
}

/** Met en forme 32 caractères hexadécimaux en uuid (8-4-4-4-12). */
export function hexVersUuid(hex: string): string {
  const h = hex.slice(0, 32).toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(h)) throw new Error('empreinte hexadécimale invalide');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/**
 * Lit un CSV geo-dvf COMPLET (texte déjà en mémoire, cas d'un fichier communal) et le met en forme.
 * `cleDe(brute, rang)` fournit la clé ; par défaut une clé non cryptographique suffisante pour un usage en
 * mémoire (repli du dépôt) — l'importeur, lui, passe une empreinte SHA-256.
 */
export function lireCsvGeoDvf(
  texteCsv: string,
  millesime: number,
  cleDe: (brute: string, rang: number) => string = cleMemoire,
): { lignes: MutationDvf[]; rejets: Record<string, number> } {
  const iter = enregistrementsCsv(texteCsv.split('\n'));
  const premier = iter.next();
  if (premier.done) return { lignes: [], rejets: {} };
  const idx = indexEnTete(premier.value.champs);
  const vus = new Map<string, number>();
  const lignes: MutationDvf[] = [];
  const rejets: Record<string, number> = {};
  for (const { brute, champs } of iter) {
    const rang = (vus.get(brute) ?? 0) + 1;
    vus.set(brute, rang);
    const r = mapperEnregistrement(champs, idx, { millesime, cle: cleDe(brute, rang) });
    if ('ligne' in r) lignes.push(r.ligne);
    else rejets[r.rejet] = (rejets[r.rejet] ?? 0) + 1;
  }
  return { lignes, rejets };
}

/** Clé en mémoire (FNV-1a 2 × 64 bits) : déterministe, sans dépendance, NON utilisée pour la base. */
export function cleMemoire(brute: string, rang: number): string {
  const s = `${rang}#${brute}`;
  let h1 = 0xcbf29ce484222325n, h2 = 0x84222325cbf29ce4n;
  const p = 0x100000001b3n, m = (1n << 64n) - 1n;
  for (let i = 0; i < s.length; i++) {
    const c = BigInt(s.charCodeAt(i));
    h1 = ((h1 ^ c) * p) & m;
    h2 = ((h2 ^ (c + 7n)) * p) & m;
  }
  return hexVersUuid(h1.toString(16).padStart(16, '0') + h2.toString(16).padStart(16, '0'));
}

/** Distance orthodromique en mètres (sphère de 6 371 km, comme dvf-comparables-v1). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Liste officielle des départements DVF (hors Alsace-Moselle 57/67/68, absente de DVF ; Mayotte incluse). */
export function departementsDvf(): string[] {
  const deps: string[] = [];
  for (let i = 1; i <= 95; i++) {
    if (i === 20) { deps.push('2A', '2B'); continue; }
    if (i === 57 || i === 67 || i === 68) continue;
    deps.push(String(i).padStart(2, '0'));
  }
  deps.push('971', '972', '973', '974', '976');
  return deps;
}
