// supabase/functions/_shared/marche/etudeMarche.ts
// =============================================================================
// MARCHE-1 (02/12/2026) — MOTEUR D'ÉTUDE DE MARCHÉ à partir des lignes DVF (format geo-dvf d'Etalab).
//
// Module PUR : aucune dépendance réseau, base, navigateur ni horloge (la date du jour est un PARAMÈTRE).
// Importable par les Edge Functions (Deno), le front (alias `@shared/marche/etudeMarche`) et Node (`node --test`).
//
// Zéro invention (cahier « Mon petit promoteur » § 9) :
//   · chaque chiffre est calculé sur des ventes réelles listées, et porte la source et la date de la donnée ;
//   · NEUF et ANCIEN sont séparés : neuf = ventes en VEFA (« Vente en l'état futur d'achèvement »), ancien = « Vente ».
//     Une référence du neuf absente des données est DITE absente : elle n'est jamais estimée (aucun coefficient) ;
//   · une statistique n'est publiée qu'au-dessus d'un effectif minimal (médiane ≥ 5 ventes, quartiles ≥ 8) ;
//   · un échantillon faible est signalé, l'élargissement (rayon puis période) est fait par le code et DÉCLARÉ.
// Nettoyage DVF :
//   · DOUBLONS : geo-dvf répète une même vente sur plusieurs lignes (une par parcelle, par lot, par dépendance) ; les
//     lignes sont regroupées par mutation et les locaux identiques fusionnés (comptés dans `exclusions.doublons_lignes`) ;
//   · VENTES GROUPÉES : la valeur foncière est celle de la MUTATION ENTIÈRE ; une mutation qui porte plusieurs logements
//     (ou logement + local d'activité) n'a pas de prix au m² calculable : elle est écartée et comptée ;
//   · BORNES : 500 – 25 000 €/m² (`_shared/dvf/stats.ts`) ;
//   · VALEURS ABERRANTES : par segment et type de bien, à partir de 8 ventes, au-delà de 1,5 écart interquartile des
//     quartiles calculés sur le LOGARITHME du prix au m² (écart multiplicatif, robuste aux marchés étalés).
// =============================================================================
import { DVF_PRIX_M2_MAX, DVF_PRIX_M2_MIN, quantileTrie } from '../dvf/stats.ts';

import { VERSION_ETUDE_MARCHE } from './version.ts';
export { VERSION_ETUDE_MARCHE };
export const NATURE_ANCIEN = 'Vente';
export const NATURE_VEFA = "Vente en l'état futur d'achèvement";

/** Effectifs minimaux (règles documentées, testées). */
export const SEUILS = Object.freeze({
  /** En dessous : ni médiane ni moyenne publiées (seulement la liste des ventes). */
  mediane: 5,
  /** En dessous : fourchette min – max au lieu de Q1 – Q3. */
  quartiles: 8,
  /** En dessous (après élargissement) : « échantillon faible ». Cible des élargissements. */
  robuste: 10,
  /** Confiance élevée : au moins ce nombre de ventes, sans élargissement. */
  eleve: 30,
  /** Évolution : ventes minimales dans CHACUNE des deux périodes de 12 mois. */
  evolution: 5,
  /** Évolution au-delà de laquelle la mesure est jugée aberrante (en %). */
  evolutionMaxPct: 50,
  /** Points de la carte et comparables. */
  points: 80,
  comparables: 10,
});

export type Segment = 'ancien' | 'neuf';
export type TypeBien = 'Appartement' | 'Maison';
export type Brut = string | number | null | undefined;
/** Ligne geo-dvf (noms de colonnes d'Etalab) : seules les colonnes lues sont typées. */
export type LigneDvf = Readonly<Record<string, Brut>>;

export type MotifEcart =
  | 'nature_non_retenue' | 'sans_logement' | 'vente_groupee' | 'sans_surface_ou_prix' | 'hors_type' | 'hors_bornes' | 'aberrant';
export const LIBELLES_ECART: Readonly<Record<MotifEcart, string>> = {
  nature_non_retenue: 'mutation hors vente (adjudication, échange, expropriation, terrain à bâtir)',
  sans_logement: 'mutation sans logement (terrain, dépendance, local seul)',
  vente_groupee: 'vente groupée (plusieurs logements ou logement + local : prix global non ventilable)',
  sans_surface_ou_prix: 'surface bâtie ou valeur foncière non renseignée',
  hors_type: 'type de bien hors du filtre demandé',
  hors_bornes: 'prix au m² hors des bornes 500 – 25 000 €',
  aberrant: 'valeur aberrante (au-delà de 1,5 écart interquartile)',
};

export interface Vente {
  readonly id: string;
  readonly date: string;
  readonly segment: Segment;
  readonly type: TypeBien;
  readonly surfaceM2: number;
  readonly pieces: number | null;
  readonly valeurEur: number;
  readonly prixM2: number;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly commune: string | null;
  readonly adresse: string | null;
}
export interface VenteSituee extends Vente { readonly distanceM: number | null }

export type Exclusions = Record<MotifEcart, number> & { doublons_lignes: number };
const exclusionsVides = (): Exclusions => ({
  nature_non_retenue: 0, sans_logement: 0, vente_groupee: 0, sans_surface_ou_prix: 0, hors_type: 0, hors_bornes: 0, aberrant: 0, doublons_lignes: 0,
});

/* ───────────────────────── Lecture tolérante ───────────────────────── */

const nombre = (v: Brut): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || !v.trim()) return null;
  const n = Number(v.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const chaine = (v: Brut): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
};
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Dernier élément (sans `Array.prototype.at`, absent des cibles ES2020). */
const dernier = <T>(l: readonly T[]): T | null => (l.length ? l[l.length - 1] : null);

/** Distance (m) à vol d'oiseau. */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ───────────────────────── Lignes → ventes ───────────────────────── */

/**
 * Regroupe les lignes geo-dvf par mutation, fusionne les doublons, écarte ce qui n'a pas de prix au m² exploitable.
 * `typeFiltre` : ne garder qu'un type de bien (les autres sont comptés `hors_type`). Pure.
 */
export function ventesDepuisLignes(lignes: readonly LigneDvf[], typeFiltre: TypeBien | null = null): { ventes: Vente[]; exclusions: Exclusions; vefaSansSurface: number } {
  const exclusions = exclusionsVides();
  let vefaSansSurface = 0;
  const groupes = new Map<string, LigneDvf[]>();
  for (const l of lignes) {
    const cle = chaine(l.id_mutation) ?? `${chaine(l.date_mutation) ?? '?'}|${chaine(l.valeur_fonciere) ?? '?'}|${chaine(l.id_parcelle) ?? '?'}`;
    const g = groupes.get(cle);
    if (g) g.push(l); else groupes.set(cle, [l]);
  }
  const ventes: Vente[] = [];
  for (const [id, g] of groupes) {
    const premiere = g[0];
    const nature = chaine(premiere.nature_mutation) ?? '';
    const segment: Segment | null = nature === NATURE_ANCIEN ? 'ancien' : nature === NATURE_VEFA ? 'neuf' : null;
    if (!segment) { exclusions.nature_non_retenue++; continue; }
    // Locaux distincts de la mutation (une ligne par parcelle ou par lot répète le même local).
    const locaux = new Map<string, LigneDvf>();
    for (const l of g) {
      const type = chaine(l.type_local);
      if (!type || type === 'Dépendance') continue;
      const cle = `${type}|${nombre(l.surface_reelle_bati) ?? ''}|${nombre(l.nombre_pieces_principales) ?? ''}|${chaine(l.lot1_numero) ?? ''}`;
      if (locaux.has(cle)) exclusions.doublons_lignes++; else locaux.set(cle, l);
    }
    const habitables = [...locaux.values()].filter((l) => l.type_local === 'Appartement' || l.type_local === 'Maison');
    const autres = locaux.size - habitables.length;
    if (habitables.length === 0) {
      // Une VEFA est souvent déclarée sans local ni surface : elle ne donne aucun prix du neuf exploitable.
      if (segment === 'neuf') vefaSansSurface++;
      exclusions.sans_logement++; continue;
    }
    if (habitables.length > 1 || autres > 0) { exclusions.vente_groupee++; continue; }
    const h = habitables[0];
    const surface = nombre(h.surface_reelle_bati);
    const valeur = nombre(premiere.valeur_fonciere);
    const date = chaine(premiere.date_mutation);
    if (surface === null || surface <= 0 || valeur === null || valeur <= 0 || !date || !RE_DATE.test(date)) {
      if (segment === 'neuf') vefaSansSurface++;
      exclusions.sans_surface_ou_prix++; continue;
    }
    const type = h.type_local as TypeBien;
    if (typeFiltre && type !== typeFiltre) { exclusions.hors_type++; continue; }
    const prixM2 = Math.round(valeur / surface);
    if (prixM2 < DVF_PRIX_M2_MIN || prixM2 > DVF_PRIX_M2_MAX) { exclusions.hors_bornes++; continue; }
    const lat = nombre(h.latitude) ?? nombre(premiere.latitude);
    const lon = nombre(h.longitude) ?? nombre(premiere.longitude);
    const adresse = [chaine(h.adresse_numero), chaine(h.adresse_suffixe), chaine(h.adresse_nom_voie)].filter(Boolean).join(' ') || null;
    const piecesBrut = nombre(h.nombre_pieces_principales);
    ventes.push({
      id, date, segment, type, surfaceM2: surface, pieces: piecesBrut !== null && piecesBrut > 0 ? Math.round(piecesBrut) : null,
      valeurEur: valeur, prixM2, lat: lat !== null && lat !== 0 ? lat : null, lon: lon !== null && lon !== 0 ? lon : null,
      commune: chaine(h.nom_commune) ?? chaine(premiere.nom_commune), adresse,
    });
  }
  return { ventes, exclusions, vefaSansSurface };
}

/** Écarte les valeurs aberrantes par (segment, type) à partir de SEUILS.quartiles ventes. Pure. */
export function sansAberrants(ventes: readonly Vente[]): { gardees: Vente[]; aberrantes: Vente[] } {
  const groupes = new Map<string, Vente[]>();
  for (const v of ventes) {
    const k = `${v.segment}|${v.type}`;
    const g = groupes.get(k);
    if (g) g.push(v); else groupes.set(k, [v]);
  }
  const ecartes = new Set<string>();
  for (const g of groupes.values()) {
    if (g.length < SEUILS.quartiles) continue;
    const logs = g.map((v) => Math.log(v.prixM2)).sort((a, b) => a - b);
    const q1 = quantileTrie(logs, 0.25)!, q3 = quantileTrie(logs, 0.75)!;
    const iqr = q3 - q1;
    for (const v of g) {
      const x = Math.log(v.prixM2);
      if (x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr) ecartes.add(v.id);
    }
  }
  return { gardees: ventes.filter((v) => !ecartes.has(v.id)), aberrantes: ventes.filter((v) => ecartes.has(v.id)) };
}

/* ───────────────────────── Statistiques ───────────────────────── */

export interface StatsSegment {
  readonly segment: Segment;
  readonly transactions: number;
  /** Médiane et moyenne publiées seulement à partir de SEUILS.mediane ventes. */
  readonly mediane: number | null;
  readonly moyenne: number | null;
  readonly fourchette: { readonly nature: 'q1_q3' | 'min_max'; readonly bas: number; readonly haut: number } | null;
  readonly surfaceMediane: number | null;
  readonly surfaceMoyenne: number | null;
  readonly derniereVente: string | null;
  /** Pourquoi rien n'est publié (effectif insuffisant, aucune vente). */
  readonly motif: string | null;
}

const LIBELLE_SEGMENT: Readonly<Record<Segment, string>> = { ancien: 'ancien', neuf: 'neuf (VEFA)' };

export function statsSegment(segment: Segment, ventes: readonly Vente[]): StatsSegment {
  const v = ventes.filter((x) => x.segment === segment);
  const n = v.length;
  const prix = v.map((x) => x.prixM2).sort((a, b) => a - b);
  const surfaces = v.map((x) => x.surfaceM2).sort((a, b) => a - b);
  const derniere = v.length ? dernier(v.map((x) => x.date).sort()) : null;
  if (n === 0) {
    return { segment, transactions: 0, mediane: null, moyenne: null, fourchette: null, surfaceMediane: null, surfaceMoyenne: null, derniereVente: null, motif: `aucune vente ${LIBELLE_SEGMENT[segment]} exploitable` };
  }
  const publie = n >= SEUILS.mediane;
  const r = (x: number | null) => (x === null ? null : Math.round(x));
  const fourchette = n >= SEUILS.quartiles
    ? { nature: 'q1_q3' as const, bas: r(quantileTrie(prix, 0.25))!, haut: r(quantileTrie(prix, 0.75))! }
    : n >= 2 ? { nature: 'min_max' as const, bas: prix[0], haut: prix[n - 1] } : null;
  return {
    segment, transactions: n,
    mediane: publie ? r(quantileTrie(prix, 0.5)) : null,
    moyenne: publie ? Math.round(prix.reduce((a, b) => a + b, 0) / n) : null,
    fourchette,
    surfaceMediane: publie ? r(quantileTrie(surfaces, 0.5)) : null,
    surfaceMoyenne: publie ? Math.round(surfaces.reduce((x, y) => x + y, 0) / n) : null,
    derniereVente: derniere,
    motif: publie ? null : `${n} vente(s) ${LIBELLE_SEGMENT[segment]} seulement : moins de ${SEUILS.mediane}, aucune médiane publiée`,
  };
}

export interface Typologie {
  readonly cle: string;
  readonly libelle: string;
  readonly type: TypeBien;
  readonly transactions: number;
  /** Part des ventes retenues, en % (une décimale). */
  readonly partPct: number;
  readonly mediane: number | null;
}

function classePieces(p: number | null): { cle: string; libelle: string } {
  if (p === null) return { cle: 'nc', libelle: 'pièces non renseignées' };
  if (p >= 5) return { cle: 't5', libelle: '5 pièces et plus' };
  return { cle: `t${p}`, libelle: `${p} pièce${p > 1 ? 's' : ''}` };
}

/** Répartition par type de bien et nombre de pièces (T1 … T5+). Médiane par typologie à partir de SEUILS.mediane. */
export function typologies(ventes: readonly Vente[]): Typologie[] {
  const groupes = new Map<string, { libelle: string; type: TypeBien; prix: number[] }>();
  for (const v of ventes) {
    const c = classePieces(v.pieces);
    const cle = `${v.type === 'Appartement' ? 'appartement' : 'maison'}-${c.cle}`;
    const g = groupes.get(cle) ?? { libelle: `${v.type} — ${c.libelle}`, type: v.type, prix: [] };
    g.prix.push(v.prixM2);
    groupes.set(cle, g);
  }
  const total = ventes.length;
  return [...groupes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cle, g]) => {
    const tri = g.prix.slice().sort((a, b) => a - b);
    return {
      cle, libelle: g.libelle, type: g.type, transactions: tri.length,
      partPct: total ? Math.round((tri.length / total) * 1000) / 10 : 0,
      mediane: tri.length >= SEUILS.mediane ? Math.round(quantileTrie(tri, 0.5)!) : null,
    };
  });
}

/* ───────────────────────── Périmètre et élargissement ───────────────────────── */

export interface Etape { readonly rayonM: number | null; readonly mois: number }

/** Étapes d'élargissement, dans l'ordre : rayon ×2, puis période ≥ 36 mois, puis commune entière sur 60 mois. Pure. */
export function etapesElargissement(rayonM: number | null, mois: number, avecCentre: boolean): Etape[] {
  const brutes: Etape[] = avecCentre && rayonM !== null
    ? [{ rayonM, mois }, { rayonM: rayonM * 2, mois }, { rayonM: rayonM * 2, mois: Math.max(mois, 36) }, { rayonM: null, mois: Math.max(mois, 60) }]
    : [{ rayonM: null, mois }, { rayonM: null, mois: Math.max(mois, 36) }, { rayonM: null, mois: Math.max(mois, 60) }];
  const vues = new Set<string>();
  return brutes.filter((e) => { const k = `${e.rayonM}|${e.mois}`; if (vues.has(k)) return false; vues.add(k); return true; });
}

/** Date ISO (AAAA-MM-JJ) `mois` mois avant `jour`. Pure. */
export function moisAvant(jour: string, mois: number): string {
  const [a, m, j] = jour.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - mois, 1));
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(j, dernier));
  return d.toISOString().slice(0, 10);
}

const libelleRayon = (r: number | null) => (r === null ? 'commune entière' : r >= 1000 ? `${String(Math.round(r / 100) / 10).replace('.', ',')} km` : `${Math.round(r)} m`);
export const libelleEtape = (e: Etape): string => `${libelleRayon(e.rayonM)}, ${e.mois} mois`;

/* ───────────────────────── Étude complète ───────────────────────── */

export interface SourceEtude {
  readonly nom: string;
  readonly url: string | null;
  readonly licence: string | null;
  /** Millésimes (années de fichier) effectivement lus. */
  readonly millesimes: readonly number[];
  /** Date de lecture de la source (AAAA-MM-JJ). */
  readonly luLe: string;
  /** Date de la vente la plus récente du périmètre retenu : « données jusqu'au … ». */
  readonly donneesJusquau: string | null;
}

export interface ParametresEtude {
  readonly centre: { readonly lat: number; readonly lon: number } | null;
  /** Précision du centre : parcelle / coordonnées transmises, ou centre de la commune. */
  readonly centreOrigine: 'point' | 'centre_commune' | null;
  readonly rayonM: number;
  readonly mois: number;
  /** Date du jour (AAAA-MM-JJ), injectée : le module ne lit pas l'horloge. */
  readonly aujourdhui: string;
  /** Mois réellement couverts par les lignes fournies (les étapes plus longues sont sautées). */
  readonly moisDisponibles: number;
  readonly typeBien?: TypeBien | null;
  readonly commune?: { readonly insee: string | null; readonly nom: string | null } | null;
  readonly source: { readonly nom: string; readonly url: string | null; readonly licence: string | null; readonly millesimes: readonly number[] };
}

export interface PointCarte { readonly lat: number; readonly lon: number; readonly prixM2: number; readonly segment: Segment; readonly date: string; readonly type: TypeBien }

export interface EtudeMarcheDvf {
  readonly version: typeof VERSION_ETUDE_MARCHE;
  readonly statut: 'ok' | 'vide';
  readonly perimetre: {
    readonly centre: { readonly lat: number; readonly lon: number } | null;
    readonly centreOrigine: 'point' | 'centre_commune' | null;
    readonly commune: { readonly insee: string | null; readonly nom: string | null } | null;
    readonly demande: Etape;
    readonly retenu: Etape;
    readonly depuis: string;
    readonly libelle: string;
    readonly elargissements: readonly string[];
  };
  readonly transactions: number;
  readonly segments: { readonly ancien: StatsSegment; readonly neuf: StatsSegment };
  readonly typologies: readonly Typologie[];
  readonly evolution: {
    readonly pct: number | null;
    readonly recente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
    readonly precedente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
    readonly motif: string | null;
  };
  /** Médiane annuelle de l'ancien (années d'au moins SEUILS.mediane ventes). */
  readonly serie: readonly { readonly annee: number; readonly mediane: number; readonly n: number }[];
  readonly comparables: readonly VenteSituee[];
  readonly carte: { readonly centre: { readonly lat: number; readonly lon: number } | null; readonly rayonM: number | null; readonly points: readonly PointCarte[]; readonly sansCoordonnees: number };
  readonly exclusions: Exclusions;
  readonly sources: readonly SourceEtude[];
  readonly manques: readonly string[];
  readonly avertissements: readonly string[];
  readonly echantillonFaible: boolean;
  readonly confiance: 'elevee' | 'moyenne' | 'faible';
  readonly synthese: string;
}

/** Espace simple pour les milliers (lisible partout, même dans un PDF à police standard). */
export function grouper(n: number): string {
  const s = Math.round(Math.abs(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (n < 0 ? '-' : '') + s;
}
const eurM2 = (n: number) => `${grouper(n)} €/m²`;
const pct = (n: number) => `${n > 0 ? '+' : ''}${String(n).replace('.', ',')} %`;
const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function situer(v: Vente, centre: { lat: number; lon: number } | null): VenteSituee {
  return { ...v, distanceM: centre && v.lat !== null && v.lon !== null ? Math.round(distanceM(centre.lat, centre.lon, v.lat, v.lon)) : null };
}

function dansEtape(v: VenteSituee, e: Etape, aujourdhui: string): boolean {
  if (v.date < moisAvant(aujourdhui, e.mois)) return false;
  if (e.rayonM === null) return true;
  return v.distanceM !== null && v.distanceM <= e.rayonM;
}

const medianeDe = (prix: readonly number[]): number | null => {
  if (prix.length < SEUILS.mediane) return null;
  return Math.round(quantileTrie(prix.slice().sort((a, b) => a - b), 0.5)!);
};

/**
 * Étude de marché complète, déterministe, à partir des lignes geo-dvf d'une commune. Pure.
 * L'élargissement s'arrête à la première étape qui atteint SEUILS.robuste ventes (neuf + ancien) ; il est déclaré.
 */
export function construireEtudeMarche(lignes: readonly LigneDvf[], p: ParametresEtude): EtudeMarcheDvf {
  const lues = ventesDepuisLignes(lignes, p.typeBien ?? null);
  const nettoyees = sansAberrants(lues.ventes);
  const exclusions: Exclusions = { ...lues.exclusions, aberrant: nettoyees.aberrantes.length };
  const situees = nettoyees.gardees.map((v) => situer(v, p.centre));

  const etapes = etapesElargissement(p.rayonM, p.mois, p.centre !== null);
  const jouables = etapes.filter((e, i) => i === 0 || e.mois <= p.moisDisponibles);
  let retenue = jouables[0];
  let selection = situees.filter((v) => dansEtape(v, retenue, p.aujourdhui));
  for (const e of jouables.slice(1)) {
    if (selection.length >= SEUILS.robuste) break;
    const s = situees.filter((v) => dansEtape(v, e, p.aujourdhui));
    if (s.length > selection.length) { retenue = e; selection = s; }
  }
  const demande = etapes[0];
  const elargissements: string[] = [];
  if (retenue !== demande) {
    elargissements.push(`Moins de ${SEUILS.robuste} ventes sur ${libelleEtape(demande)} : périmètre élargi à ${libelleEtape(retenue)}.`);
    if (retenue.rayonM === null && demande.rayonM !== null) elargissements.push('Le rayon est limité à la commune : les ventes des communes voisines ne sont pas lues.');
  }

  const ancien = statsSegment('ancien', selection);
  const neuf = statsSegment('neuf', selection);

  // Évolution de l'ancien : 12 derniers mois de données contre les 12 précédents, sur le périmètre retenu
  // (toutes dates). Référence = vente la plus récente disponible (DVF est publié avec plusieurs mois de retard).
  const perimetreToutesDates = situees.filter((v) => v.segment === 'ancien' && (retenue.rayonM === null || (v.distanceM !== null && v.distanceM <= retenue.rayonM)));
  const derniere = dernier(perimetreToutesDates.map((v) => v.date).sort());
  let evolution: EtudeMarcheDvf['evolution'];
  if (!derniere) {
    evolution = { pct: null, recente: { du: '', au: '', n: 0, mediane: null }, precedente: { du: '', au: '', n: 0, mediane: null }, motif: 'aucune vente dans l’ancien : évolution non calculable' };
  } else {
    const coupure = moisAvant(derniere, 12), debut = moisAvant(derniere, 24);
    const rec = perimetreToutesDates.filter((v) => v.date > coupure && v.date <= derniere).map((v) => v.prixM2);
    const pre = perimetreToutesDates.filter((v) => v.date > debut && v.date <= coupure).map((v) => v.prixM2);
    const mRec = medianeDe(rec), mPre = medianeDe(pre);
    let valeur: number | null = null, motif: string | null = null;
    if (rec.length < SEUILS.evolution || pre.length < SEUILS.evolution || mRec === null || mPre === null) {
      motif = `évolution non calculée : ${rec.length} vente(s) sur les 12 derniers mois et ${pre.length} sur les 12 précédents (minimum ${SEUILS.evolution} dans chacun)`;
    } else {
      const brut = Math.round(((mRec - mPre) / mPre) * 1000) / 10;
      if (Math.abs(brut) > SEUILS.evolutionMaxPct) motif = `évolution de ${pct(brut)} jugée aberrante (au-delà de ${SEUILS.evolutionMaxPct} %) : non publiée`;
      else valeur = brut;
    }
    if (p.moisDisponibles < 24 && valeur === null && !motif) motif = 'moins de 24 mois de données lus : évolution non calculable';
    evolution = { pct: valeur, recente: { du: coupure, au: derniere, n: rec.length, mediane: mRec }, precedente: { du: debut, au: coupure, n: pre.length, mediane: mPre }, motif };
  }

  // Série annuelle de l'ancien (années pleines ou partielles d'au moins SEUILS.mediane ventes).
  const parAnnee = new Map<number, number[]>();
  for (const v of perimetreToutesDates) {
    const a = Number(v.date.slice(0, 4));
    const l = parAnnee.get(a) ?? [];
    l.push(v.prixM2); parAnnee.set(a, l);
  }
  const serie = [...parAnnee.entries()].sort(([a], [b]) => a - b)
    .filter(([, l]) => l.length >= SEUILS.mediane).map(([annee, l]) => ({ annee, mediane: medianeDe(l)!, n: l.length }));

  const triees = selection.slice().sort((a, b) => (a.distanceM !== null && b.distanceM !== null ? a.distanceM - b.distanceM : b.date.localeCompare(a.date)));
  const comparables = triees.slice(0, SEUILS.comparables);
  const avecCoord = triees.filter((v) => v.lat !== null && v.lon !== null);
  const points: PointCarte[] = avecCoord.slice(0, SEUILS.points).map((v) => ({
    lat: Math.round(v.lat! * 1e5) / 1e5, lon: Math.round(v.lon! * 1e5) / 1e5, prixM2: v.prixM2, segment: v.segment, date: v.date, type: v.type,
  }));

  const donneesJusquau = dernier(selection.map((v) => v.date).sort());
  const sources: SourceEtude[] = [{ ...p.source, millesimes: [...p.source.millesimes].sort((a, b) => a - b), luLe: p.aujourdhui, donneesJusquau }];

  const manques: string[] = [];
  if (neuf.transactions === 0) {
    manques.push(`Prix du neuf : aucune vente en VEFA exploitable dans DVF sur ce périmètre${lues.vefaSansSurface ? ` (${lues.vefaSansSurface} VEFA sans surface bâtie déclarée, inexploitables)` : ''}. Aucune référence du neuf n’est publiée et Mimmoza ne l’estime pas.`);
  } else if (neuf.mediane === null) {
    manques.push(`Prix du neuf : ${neuf.transactions} vente(s) en VEFA seulement, moins de ${SEUILS.mediane} : aucune médiane du neuf publiée, et aucune estimation.`);
  }
  if (ancien.transactions > 0 && ancien.mediane === null) manques.push(`Ancien : ${ancien.transactions} vente(s) seulement, moins de ${SEUILS.mediane} : aucune médiane publiée.`);
  if (evolution.motif) manques.push(`Évolution des prix : ${evolution.motif}.`);
  const sansCoord = selection.length - avecCoord.length;
  if (sansCoord > 0) manques.push(`${sansCoord} vente(s) sans coordonnées : absentes de la carte.`);
  if (selection.some((v) => v.pieces === null)) manques.push('Nombre de pièces non renseigné sur une partie des ventes (typologie « pièces non renseignées »).');

  const avertissements: string[] = [...elargissements];
  const echantillonFaible = selection.length < SEUILS.robuste;
  if (selection.length > 0 && echantillonFaible) {
    avertissements.unshift(`Échantillon faible : ${selection.length} vente(s) sur ${libelleEtape(retenue)}, même après élargissement. Les chiffres sont indicatifs.`);
  }
  const ecartees = (Object.keys(LIBELLES_ECART) as MotifEcart[]).filter((m) => m !== 'nature_non_retenue' && m !== 'sans_logement' && m !== 'hors_type' && exclusions[m] > 0);
  if (ecartees.length || exclusions.doublons_lignes) {
    avertissements.push(`Nettoyage DVF : ${[
      ...ecartees.map((m) => `${exclusions[m]} ${LIBELLES_ECART[m]}`),
      ...(exclusions.doublons_lignes ? [`${exclusions.doublons_lignes} ligne(s) en double fusionnée(s)`] : []),
    ].join(' ; ')}.`);
  }
  if (p.centreOrigine === 'centre_commune' && retenue.rayonM !== null) avertissements.push('Rayon centré sur le centre de la commune (aucune parcelle ni coordonnée transmise).');

  const confiance: EtudeMarcheDvf['confiance'] = selection.length >= SEUILS.eleve && retenue === demande ? 'elevee' : selection.length >= SEUILS.robuste ? 'moyenne' : 'faible';
  const libelle = `${libelleEtape(retenue)} (ventes depuis le ${dateFr(moisAvant(p.aujourdhui, retenue.mois))})`;

  const phrases: string[] = [];
  if (selection.length === 0) {
    phrases.push(`Aucune vente de logement exploitable dans DVF sur ${libelleEtape(retenue)}, même après élargissement.`);
  } else {
    phrases.push(ancien.mediane !== null
      ? `Ancien : médiane ${eurM2(ancien.mediane)} sur ${ancien.transactions} ventes (${libelle}).`
      : `Ancien : ${ancien.transactions} vente(s), trop peu pour une médiane (${libelle}).`);
    phrases.push(neuf.mediane !== null
      ? `Neuf (VEFA) : médiane ${eurM2(neuf.mediane)} sur ${neuf.transactions} ventes.`
      : neuf.transactions > 0 ? `Neuf (VEFA) : ${neuf.transactions} vente(s), trop peu pour une référence.` : 'Neuf : aucune vente en VEFA dans DVF, référence absente (non estimée).');
    if (evolution.pct !== null) phrases.push(`Évolution de l’ancien sur un an : ${pct(evolution.pct)}.`);
    if (donneesJusquau) phrases.push(`Données DVF jusqu’au ${dateFr(donneesJusquau)}.`);
  }

  return {
    version: VERSION_ETUDE_MARCHE,
    statut: selection.length ? 'ok' : 'vide',
    perimetre: { centre: p.centre, centreOrigine: p.centreOrigine, commune: p.commune ?? null, demande, retenu: retenue, depuis: moisAvant(p.aujourdhui, retenue.mois), libelle, elargissements },
    transactions: selection.length,
    segments: { ancien, neuf },
    typologies: typologies(selection),
    evolution, serie, comparables,
    carte: { centre: p.centre, rayonM: retenue.rayonM, points, sansCoordonnees: sansCoord },
    exclusions, sources, manques, avertissements, echantillonFaible, confiance,
    synthese: phrases.join(' '),
  };
}
