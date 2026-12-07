// supabase/functions/_shared/marche/etudeMarche.ts
// =============================================================================
// MARCHE-1 (02/12/2026), corrigé par MARCHE-2 (02/12/2026, premier essai sur DVF RÉELLES : Ascain, Lyon 3e, Bayonne).
// MOTEUR D'ÉTUDE DE MARCHÉ à partir de ventes DVF.
//
// Module PUR : aucune dépendance réseau, base, navigateur ni horloge (la date du jour est un PARAMÈTRE).
// Importable par les Edge Functions (Deno), le front (alias `@shared/marche/etudeMarche`) et Node (`node --test`).
// INDÉPENDANT DE LA SOURCE : `etudeDepuisVentes` prend une liste de ventes (et d'écarts) quelle qu'en soit la
// provenance (CSV geo-dvf en ligne, table `dvf_mutations`, jeu de test). `ventesDepuisLignes` n'est que l'adaptateur
// des lignes au format geo-dvf d'Etalab ; `construireEtudeMarche` = adaptateur + étude.
//
// Zéro invention (cahier « Mon petit promoteur » § 9) :
//   · chaque chiffre est calculé sur des ventes réelles listées, et porte la source et la date de la donnée ;
//   · NEUF et ANCIEN sont séparés : neuf = ventes en VEFA (« Vente en l'état futur d'achèvement »), ancien = « Vente » ;
//     APPARTEMENTS et MAISONS sont séparés (médianes par type ; la référence suit le type du projet s'il est connu) ;
//     une référence absente des données est DITE absente : elle n'est jamais estimée (aucun coefficient) ;
//   · une statistique n'est publiée qu'au-dessus d'un effectif minimal (médiane ≥ 5 ventes, quartiles ≥ 8) ;
//   · un échantillon faible est signalé, l'élargissement est fait par le code (ou proposé) et DÉCLARÉ.
// Période (MARCHE-2) : ancrée sur la DERNIÈRE DATE DES DONNÉES (DVF est publiée avec plusieurs mois de retard), jamais
// sur la date du jour ; le décalage de publication est dit.
// Surface (MARCHE-2) : `surface_reelle_bati` ; à défaut, surface CARREZ du lot unique de la mutation (cas des VEFA, que
// DVF déclare souvent sans local ni surface bâtie avant achèvement). La source de la surface est gardée et comptée.
// Nettoyage DVF :
//   · DOUBLONS : geo-dvf répète une même vente sur plusieurs lignes ; les lignes sont regroupées par mutation et les
//     locaux identiques fusionnés (lignes comptées dans `exclusions.doublons_lignes`, ce ne sont pas des ventes écartées) ;
//   · VENTES GROUPÉES : la valeur foncière est celle de la MUTATION ENTIÈRE ; une mutation qui porte plusieurs logements
//     (ou logement + local d'activité, ou plusieurs lots Carrez) n'a pas de prix au m² ventilable : écartée, comptée ;
//   · BORNES : 500 – 25 000 €/m² (`_shared/dvf/stats.ts`) ;
//   · VALEURS ABERRANTES : DANS LE PÉRIMÈTRE RETENU, par segment (neuf / ancien) × type (appartement / maison), à partir
//     de 10 ventes, au-delà de 3 écarts interquartiles (sur le logarithme du prix au m²). MARCHE-1 calculait 1,5 écart
//     interquartile sur toute la commune et cinq ans : sur Ascain, 18 ventes plausibles (2 000 – 2 700 €/m²) écartées.
// =============================================================================
import { DVF_PRIX_M2_MAX, DVF_PRIX_M2_MIN, quantileTrie } from '../dvf/stats.ts';

import { VERSION_ETUDE_MARCHE } from './version.ts';
export { VERSION_ETUDE_MARCHE };
export const NATURE_ANCIEN = 'Vente';
export const NATURE_VEFA = "Vente en l'état futur d'achèvement";

/** Effectifs minimaux et règles (documentés, testés). */
export const SEUILS = Object.freeze({
  /** En dessous : ni médiane ni moyenne publiées (seulement la liste des ventes). */
  mediane: 5,
  /** En dessous : fourchette min – max au lieu de Q1 – Q3. */
  quartiles: 8,
  /** En dessous (après élargissement) : « échantillon faible ». Cible des élargissements, aussi par type. */
  robuste: 10,
  /** Confiance élevée : au moins ce nombre de ventes, sans élargissement. */
  eleve: 30,
  /** Évolution : ventes minimales dans CHACUNE des deux périodes de 12 mois (sinon : non calculée). */
  evolution: 5,
  /** Évolution : en dessous de ce nombre de ventes dans l'une des deux périodes, elle est publiée « indicative ». */
  evolutionFiable: 20,
  /** Évolution au-delà de laquelle la mesure est jugée aberrante (en %). */
  evolutionMaxPct: 50,
  /** Valeurs aberrantes : effectif minimal d'un groupe (segment × type) pour appliquer le filtre. */
  aberrants: 10,
  /** Valeurs aberrantes : nombre d'écarts interquartiles (log du prix au m²) au-delà des quartiles. */
  ecartsInterquartiles: 3,
  /** Points de la carte et comparables. */
  points: 80,
  comparables: 10,
  /** Détail des ventes écartées gardé dans l'étude (justification, borne de taille). */
  detailEcarts: 60,
  /** VEFA lue par la surface Carrez (type non déclaré) : en dessous, le lot n'est vraisemblablement pas un logement. */
  carrezSurfaceMin: 9,
  /** VEFA lue par la surface Carrez : prix au m² plancher (sous le seul coût de construction d'un logement neuf). */
  carrezPrixM2Min: 1500,
});

export type Segment = 'ancien' | 'neuf';
export type TypeBien = 'Appartement' | 'Maison';
export const TYPES_BIEN: readonly TypeBien[] = ['Appartement', 'Maison'];
export type TypeProjet = 'collectif' | 'individuel';
export type SourceSurface = 'surface_reelle_bati' | 'carrez';
export type Brut = string | number | null | undefined;
/** Ligne geo-dvf (noms de colonnes d'Etalab) : seules les colonnes lues sont typées. */
export type LigneDvf = Readonly<Record<string, Brut>>;

export type MotifEcart =
  | 'nature_non_retenue' | 'sans_logement' | 'vente_groupee' | 'sans_surface_ou_prix' | 'hors_type' | 'hors_bornes' | 'aberrant';
export const LIBELLES_ECART: Readonly<Record<MotifEcart, string>> = {
  nature_non_retenue: 'mutation hors vente (adjudication, échange, expropriation, terrain à bâtir)',
  sans_logement: 'mutation sans logement (terrain, dépendance, local seul)',
  vente_groupee: 'vente groupée (plusieurs logements ou lots, ou logement + local : prix global non ventilable)',
  sans_surface_ou_prix: 'surface (bâtie ou Carrez) ou valeur foncière non renseignée',
  hors_type: 'type de bien hors du filtre demandé',
  hors_bornes: 'prix au m² hors des bornes 500 – 25 000 €',
  aberrant: `valeur aberrante (au-delà de ${SEUILS.ecartsInterquartiles} écarts interquartiles de son segment et de son type)`,
};

export interface Vente {
  readonly id: string;
  readonly date: string;
  readonly segment: Segment;
  readonly type: TypeBien;
  /** Faux quand le type n'est pas déclaré par DVF (VEFA : lot unique de copropriété avec surface Carrez → appartement). */
  readonly typeDeclare: boolean;
  readonly surfaceM2: number;
  readonly sourceSurface: SourceSurface;
  readonly pieces: number | null;
  readonly valeurEur: number;
  readonly prixM2: number;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly commune: string | null;
  readonly adresse: string | null;
  /** Lignes DVF fusionnées dans cette vente (doublons). */
  readonly lignesFusionnees: number;
}
export interface VenteSituee extends Vente { readonly distanceM: number | null }

/** Mutation écartée, avec ce qu'il faut pour la situer (date, coordonnées) et la justifier. */
export interface VenteEcartee {
  readonly id: string;
  readonly date: string | null;
  readonly segment: Segment | null;
  readonly motif: MotifEcart;
  readonly detail: string;
  readonly prixM2: number | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly lignesFusionnees: number;
}

export type Exclusions = Record<MotifEcart, number> & { doublons_lignes: number };
const exclusionsVides = (): Exclusions => ({
  nature_non_retenue: 0, sans_logement: 0, vente_groupee: 0, sans_surface_ou_prix: 0, hors_type: 0, hors_bornes: 0, aberrant: 0, doublons_lignes: 0,
});

/** Entrée du moteur, indépendante de la source. */
export interface LectureVentes {
  readonly ventes: readonly Vente[];
  readonly ecartees: readonly VenteEcartee[];
  /** Date de la mutation la plus récente des données lues (toutes natures) : fin de la période. */
  readonly finDonnees: string | null;
}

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
const coord = (v: Brut): number | null => { const n = nombre(v); return n !== null && n !== 0 ? n : null; };

/** Distance (m) à vol d'oiseau. */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ───────────────────────── Lignes geo-dvf → ventes (adaptateur) ───────────────────────── */

/** Lots (parcelle × numéro de lot) d'une mutation portant une surface Carrez > 0 (colonnes lot1 … lot5). */
function lotsCarrez(g: readonly LigneDvf[]): Map<string, number> {
  const lots = new Map<string, number>();
  for (const l of g) {
    for (let i = 1; i <= 5; i++) {
      const num = chaine(l[`lot${i}_numero`]);
      const s = nombre(l[`lot${i}_surface_carrez`]);
      if (num && s !== null && s > 0) lots.set(`${chaine(l.id_parcelle) ?? ''}|${num}`, s);
    }
  }
  return lots;
}

/**
 * Regroupe les lignes geo-dvf par mutation, fusionne les doublons, écarte (en le justifiant) ce qui n'a pas de prix au
 * m² exploitable. `typeFiltre` : ne garder qu'un type de bien (les autres sont comptés `hors_type`). Pure.
 * `exclusions` et `vefaSansSurface` couvrent TOUTES les lignes lues (commune, toutes dates) ; l'étude recompte les
 * écarts dans le périmètre retenu.
 */
export function ventesDepuisLignes(lignes: readonly LigneDvf[], typeFiltre: TypeBien | null = null): LectureVentes & { exclusions: Exclusions; vefaSansSurface: number } {
  const exclusions = exclusionsVides();
  let vefaSansSurface = 0;
  let finDonnees: string | null = null;
  const groupes = new Map<string, LigneDvf[]>();
  for (const l of lignes) {
    const cle = chaine(l.id_mutation) ?? `${chaine(l.date_mutation) ?? '?'}|${chaine(l.valeur_fonciere) ?? '?'}|${chaine(l.id_parcelle) ?? '?'}`;
    const g = groupes.get(cle);
    if (g) g.push(l); else groupes.set(cle, [l]);
    const d = chaine(l.date_mutation);
    if (d && RE_DATE.test(d) && (finDonnees === null || d > finDonnees)) finDonnees = d;
  }
  const ventes: Vente[] = [];
  const ecartees: VenteEcartee[] = [];
  for (const [id, g] of groupes) {
    const premiere = g[0];
    const nature = chaine(premiere.nature_mutation) ?? '';
    const segment: Segment | null = nature === NATURE_ANCIEN ? 'ancien' : nature === NATURE_VEFA ? 'neuf' : null;
    const dateBrute = chaine(premiere.date_mutation);
    const date = dateBrute && RE_DATE.test(dateBrute) ? dateBrute : null;
    const valeur = nombre(premiere.valeur_fonciere);
    // Locaux distincts de la mutation (une ligne par parcelle ou par lot répète le même local).
    let fusionnees = 0;
    const locaux = new Map<string, LigneDvf>();
    for (const l of g) {
      const type = chaine(l.type_local);
      if (!type || type === 'Dépendance') continue;
      const cle = `${type}|${nombre(l.surface_reelle_bati) ?? ''}|${nombre(l.nombre_pieces_principales) ?? ''}|${chaine(l.lot1_numero) ?? ''}`;
      if (locaux.has(cle)) fusionnees++; else locaux.set(cle, l);
    }
    exclusions.doublons_lignes += fusionnees;
    const ecarter = (motif: MotifEcart, detail: string, prixM2: number | null = null, ref: LigneDvf = premiere) => {
      exclusions[motif]++;
      ecartees.push({ id, date, segment, motif, detail, prixM2, lat: coord(ref.latitude) ?? coord(premiere.latitude), lon: coord(ref.longitude) ?? coord(premiere.longitude), lignesFusionnees: fusionnees });
    };
    if (!segment) { ecarter('nature_non_retenue', nature || 'nature non renseignée'); continue; }
    const habitables = [...locaux.values()].filter((l) => l.type_local === 'Appartement' || l.type_local === 'Maison');
    const autres = locaux.size - habitables.length;
    const carrez = lotsCarrez(g);
    // Carrez seulement si DVF ne déclare AUCUN local (une dépendance déclarée avec une surface Carrez reste une dépendance).
    const aucunLocal = g.every((l) => !chaine(l.type_local));
    let local: LigneDvf | null = null, type: TypeBien | null = null, typeDeclare = true;
    let surface: number | null = null, sourceSurface: SourceSurface = 'surface_reelle_bati';
    if (habitables.length === 0) {
      // VEFA : DVF déclare souvent la mutation sans local ni surface bâtie (immeuble non achevé), mais avec les lots de
      // copropriété et leur surface Carrez. Un SEUL lot Carrez (les autres lots : parking, cave) = un logement vendu.
      if (segment === 'neuf' && aucunLocal && carrez.size === 1) {
        local = premiere; type = 'Appartement'; typeDeclare = false;
        surface = [...carrez.values()][0]; sourceSurface = 'carrez';
      } else if (segment === 'neuf' && aucunLocal && carrez.size > 1) {
        ecarter('vente_groupee', `VEFA de ${carrez.size} lots avec surface Carrez pour une seule valeur foncière`); continue;
      } else if (segment === 'neuf' && aucunLocal) {
        vefaSansSurface++;
        ecarter('sans_surface_ou_prix', 'VEFA sans local, sans surface bâtie ni surface Carrez déclarées'); continue;
      } else { ecarter('sans_logement', autres > 0 ? 'local non résidentiel seul' : aucunLocal ? 'terrain seul' : 'dépendance(s) seule(s)'); continue; }
    } else if (habitables.length > 1 || autres > 0) {
      ecarter('vente_groupee', habitables.length > 1 ? `${habitables.length} logements pour une seule valeur foncière` : 'logement + local d’activité pour une seule valeur foncière', null, habitables[0]);
      continue;
    } else {
      local = habitables[0]; type = local.type_local as TypeBien;
      surface = nombre(local.surface_reelle_bati);
      if ((surface === null || surface <= 0) && carrez.size === 1) { surface = [...carrez.values()][0]; sourceSurface = 'carrez'; }
    }
    if (surface === null || surface <= 0 || valeur === null || valeur <= 0 || !date) {
      if (segment === 'neuf') vefaSansSurface++;
      ecarter('sans_surface_ou_prix', valeur === null || valeur <= 0 ? 'valeur foncière absente' : !date ? 'date absente' : 'surface absente', null, local);
      continue;
    }
    if (typeFiltre && type !== typeFiltre) { ecarter('hors_type', `${type}, filtre ${typeFiltre}`, null, local); continue; }
    const prixM2 = Math.round(valeur / surface);
    if (prixM2 < DVF_PRIX_M2_MIN || prixM2 > DVF_PRIX_M2_MAX) {
      ecarter('hors_bornes', `${prixM2} €/m² (${Math.round(valeur)} € / ${surface} m²)`, prixM2, local); continue;
    }
    if (!typeDeclare && (surface < SEUILS.carrezSurfaceMin || prixM2 < SEUILS.carrezPrixM2Min)) {
      ecarter('hors_bornes', `VEFA lue par la surface Carrez : ${prixM2} €/m² (${Math.round(valeur)} € / ${surface} m²), moins de ${SEUILS.carrezSurfaceMin} m² ou de ${SEUILS.carrezPrixM2Min} €/m² : lot vraisemblablement non habitable (cave, parking, annexe)`, prixM2, local);
      continue;
    }
    const adresse = [chaine(local.adresse_numero), chaine(local.adresse_suffixe), chaine(local.adresse_nom_voie)].filter(Boolean).join(' ') || null;
    const piecesBrut = nombre(local.nombre_pieces_principales);
    ventes.push({
      id, date, segment, type: type!, typeDeclare, surfaceM2: surface, sourceSurface,
      pieces: piecesBrut !== null && piecesBrut > 0 ? Math.round(piecesBrut) : null,
      valeurEur: valeur, prixM2, lat: coord(local.latitude) ?? coord(premiere.latitude), lon: coord(local.longitude) ?? coord(premiere.longitude),
      commune: chaine(local.nom_commune) ?? chaine(premiere.nom_commune), adresse, lignesFusionnees: fusionnees,
    });
  }
  return { ventes, ecartees, finDonnees, exclusions, vefaSansSurface };
}

/** Une vente aberrante et la règle qui l'a écartée (justification). */
export interface Aberrante { readonly vente: Vente; readonly bas: number; readonly haut: number; readonly groupe: string; readonly effectif: number }

/**
 * Écarte les valeurs aberrantes par (segment, type), À APPLIQUER AU PÉRIMÈTRE RETENU : groupes d'au moins
 * SEUILS.aberrants ventes, au-delà de SEUILS.ecartsInterquartiles écarts interquartiles des quartiles du logarithme du
 * prix au m² (écart multiplicatif). Pure.
 */
export function sansAberrants(ventes: readonly Vente[]): { gardees: Vente[]; aberrantes: Vente[]; details: Aberrante[] } {
  const groupes = new Map<string, Vente[]>();
  for (const v of ventes) {
    const k = `${v.segment} × ${v.type}`;
    const g = groupes.get(k);
    if (g) g.push(v); else groupes.set(k, [v]);
  }
  const details: Aberrante[] = [];
  for (const [k, g] of groupes) {
    if (g.length < SEUILS.aberrants) continue;
    const logs = g.map((v) => Math.log(v.prixM2)).sort((a, b) => a - b);
    const q1 = quantileTrie(logs, 0.25)!, q3 = quantileTrie(logs, 0.75)!;
    const marge = SEUILS.ecartsInterquartiles * (q3 - q1);
    const bas = Math.exp(q1 - marge), haut = Math.exp(q3 + marge);
    for (const v of g) if (v.prixM2 < bas || v.prixM2 > haut) details.push({ vente: v, bas: Math.round(bas), haut: Math.round(haut), groupe: k, effectif: g.length });
  }
  const ecartes = new Set(details.map((d) => d.vente.id));
  return { gardees: ventes.filter((v) => !ecartes.has(v.id)), aberrantes: details.map((d) => d.vente), details };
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
  /** FIABILITE-CORR-1 : bornes de surface (m², arrondies) des ventes de l'échantillon. Le prix ne vaut que dans cette
   *  tranche : un bien hors tranche (ex. maison de 300 m² pour des ventes de 60 à 140 m²) n'en est pas déduit. */
  readonly surfaceMin: number | null;
  readonly surfaceMax: number | null;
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
    return { segment, transactions: 0, mediane: null, moyenne: null, fourchette: null, surfaceMediane: null, surfaceMoyenne: null, surfaceMin: null, surfaceMax: null, derniereVente: null, motif: `aucune vente ${LIBELLE_SEGMENT[segment]} exploitable` };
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
    surfaceMin: Math.round(surfaces[0]),
    surfaceMax: Math.round(surfaces[n - 1]),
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

/** Lendemain d'une date ISO. Pure. */
export function lendemain(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + 1)).toISOString().slice(0, 10);
}
/** Mois (arrondis à l'entier supérieur) entre deux dates ISO, `du` ≤ `au`. Pure. */
export function moisEntre(du: string, au: string): number {
  const [a1, m1, j1] = du.split('-').map(Number), [a2, m2, j2] = au.split('-').map(Number);
  const brut = (a2 - a1) * 12 + (m2 - m1) + (j2 - j1) / 31;
  return Math.max(0, Math.ceil(brut - 1e-9));
}

/* ───────────────────────── Étude complète ───────────────────────── */

export interface SourceEtude {
  readonly nom: string;
  readonly url: string | null;
  readonly licence: string | null;
  /** Millésimes (années de fichier) effectivement lus. */
  readonly millesimes: readonly number[];
  /** Date de lecture de la source (AAAA-MM-JJ). */
  readonly luLe: string;
  /** Date de la mutation la plus récente des données lues : « les DVF s'arrêtent au … ». */
  readonly donneesJusquau: string | null;
}

export interface ParametresEtude {
  readonly centre: { readonly lat: number; readonly lon: number } | null;
  /** Précision du centre : parcelle / coordonnées transmises, ou centre de la commune. */
  readonly centreOrigine: 'point' | 'centre_commune' | null;
  readonly rayonM: number;
  /** Profondeur demandée, en mois DE DONNÉES (comptés depuis la dernière date des données, pas depuis aujourd'hui). */
  readonly mois: number;
  /** Date du jour (AAAA-MM-JJ), injectée : le module ne lit pas l'horloge. Sert au décalage de publication. */
  readonly aujourdhui: string;
  /** Mois réellement couverts par les ventes fournies (les étapes plus longues sont sautées). */
  readonly moisDisponibles: number;
  /** Filtre dur sur le type (les autres types sont écartés `hors_type`). */
  readonly typeBien?: TypeBien | null;
  /** Type de projet connu : collectif → référence « appartement », individuel → « maison ». */
  readonly typeProjet?: TypeProjet | null;
  /** Dernière date des données si la source la connaît (sinon : mutation la plus récente fournie). */
  readonly finDonnees?: string | null;
  readonly commune?: { readonly insee: string | null; readonly nom: string | null } | null;
  readonly source: { readonly nom: string; readonly url: string | null; readonly licence: string | null; readonly millesimes: readonly number[] };
}

export interface PointCarte { readonly lat: number; readonly lon: number; readonly prixM2: number; readonly segment: Segment; readonly date: string; readonly type: TypeBien }

export interface Evolution {
  /** Type de bien mesuré (null : aucune vente). */
  readonly type: TypeBien | null;
  readonly pct: number | null;
  /** Vrai quand l'une des deux périodes compte moins de SEUILS.evolutionFiable ventes : à afficher « indicatif ». */
  readonly indicatif: boolean;
  readonly recente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
  readonly precedente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
  readonly motif: string | null;
}

export interface StatsType extends StatsSegment {
  readonly type: TypeBien;
  /** Ventes dont la surface est la surface Carrez du lot (et non la surface bâtie). */
  readonly surfaceCarrez: number;
  /** Ventes dont le type n'est pas déclaré par DVF (VEFA, lot Carrez unique → appartement). */
  readonly typeNonDeclare: number;
  /** Effectif insuffisant sur le périmètre retenu : périmètre élargi PROPOSÉ (annoncé), ou null. */
  readonly elargi: { readonly perimetre: string; readonly etape: Etape; readonly stats: StatsSegment } | null;
  /** CHAT-FIABILITE-2 : surfaces (m², arrondies, triées) des ventes de l'échantillon, pour compter par le CODE les ventes
   *  de surface comparable à celle du bien (copilot-chat). Absent des études antérieures (cache) : rien n'est alors compté. */
  readonly surfacesVentes: readonly number[];
}

export interface EtudeMarcheDvf {
  readonly version: typeof VERSION_ETUDE_MARCHE;
  readonly statut: 'ok' | 'vide';
  readonly perimetre: {
    readonly centre: { readonly lat: number; readonly lon: number } | null;
    readonly centreOrigine: 'point' | 'centre_commune' | null;
    readonly commune: { readonly insee: string | null; readonly nom: string | null } | null;
    readonly demande: Etape;
    readonly retenu: Etape;
    /** Premier jour inclus de la période (la période finit à `jusquau`). */
    readonly depuis: string;
    readonly jusquau: string;
    readonly libelle: string;
    readonly elargissements: readonly string[];
  };
  /** Décalage de publication : fin des données vs date du jour. */
  readonly decalage: { readonly finDonnees: string; readonly aujourdhui: string; readonly mois: number };
  readonly transactions: number;
  /** Tous types confondus (effectifs) : la référence de prix est dans `reference` et `parType`. */
  readonly segments: { readonly ancien: StatsSegment; readonly neuf: StatsSegment };
  readonly parType: { readonly ancien: Readonly<Record<TypeBien, StatsType>>; readonly neuf: Readonly<Record<TypeBien, StatsType>> };
  /** Type de référence : celui du projet s'il est connu (ou du filtre), sinon le type le plus vendu dans l'ancien. */
  readonly reference: { readonly type: TypeBien; readonly choix: 'type_projet' | 'filtre' | 'majoritaire'; readonly ancien: StatsType; readonly neuf: StatsType };
  /** Neuf : d'où viennent les surfaces, et ce qui reste inexploitable, dans le périmètre retenu. */
  readonly surfacesNeuf: { readonly ventes: number; readonly surfaceBatie: number; readonly carrez: number; readonly partCarrezPct: number | null; readonly vefaSansSurface: number; readonly vefaGroupees: number };
  readonly typologies: readonly Typologie[];
  /** Évolution de l'ancien du type de référence (voir `evolutionParType`). */
  readonly evolution: Evolution;
  readonly evolutionParType: Readonly<Record<TypeBien, Evolution>>;
  /** Médiane annuelle de l'ancien du type de référence (années d'au moins SEUILS.mediane ventes). */
  readonly serie: readonly { readonly annee: number; readonly mediane: number; readonly n: number }[];
  readonly comparables: readonly VenteSituee[];
  readonly carte: { readonly centre: { readonly lat: number; readonly lon: number } | null; readonly rayonM: number | null; readonly points: readonly PointCarte[]; readonly sansCoordonnees: number };
  /** Écarts DANS LE PÉRIMÈTRE RETENU (période et rayon), aberrants compris. */
  readonly exclusions: Exclusions;
  /** Écarts sur toutes les lignes lues (commune, toutes dates), avant le filtre des aberrants. */
  readonly exclusionsCommune: Exclusions | null;
  /** Justification des écarts du périmètre (bornée à SEUILS.detailEcarts). */
  readonly detailExclusions: readonly { readonly id: string; readonly date: string | null; readonly motif: MotifEcart; readonly detail: string; readonly prixM2: number | null }[];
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
const PLURIEL: Readonly<Record<TypeBien, string>> = { Appartement: 'appartements', Maison: 'maisons' };

function situer(v: Vente, centre: { lat: number; lon: number } | null): VenteSituee {
  return { ...v, distanceM: centre && v.lat !== null && v.lon !== null ? Math.round(distanceM(centre.lat, centre.lon, v.lat, v.lon)) : null };
}

const medianeDe = (prix: readonly number[]): number | null => {
  if (prix.length < SEUILS.mediane) return null;
  return Math.round(quantileTrie(prix.slice().sort((a, b) => a - b), 0.5)!);
};

/** Évolution 12 derniers mois DE DONNÉES vs 12 précédents, sur des ventes d'un même type. Pure. */
export function evolutionDe(ventes: readonly Vente[], fin: string | null, type: TypeBien | null): Evolution {
  if (!fin || ventes.length === 0) {
    return { type, pct: null, indicatif: false, recente: { du: '', au: '', n: 0, mediane: null }, precedente: { du: '', au: '', n: 0, mediane: null }, motif: 'aucune vente dans l’ancien : évolution non calculable' };
  }
  const coupure = moisAvant(fin, 12), debut = moisAvant(fin, 24);
  const rec = ventes.filter((v) => v.date > coupure && v.date <= fin).map((v) => v.prixM2);
  const pre = ventes.filter((v) => v.date > debut && v.date <= coupure).map((v) => v.prixM2);
  const mRec = medianeDe(rec), mPre = medianeDe(pre);
  let valeur: number | null = null, motif: string | null = null;
  if (rec.length < SEUILS.evolution || pre.length < SEUILS.evolution || mRec === null || mPre === null) {
    motif = `évolution non calculée : ${rec.length} vente(s) sur les 12 derniers mois de données et ${pre.length} sur les 12 précédents (minimum ${SEUILS.evolution} dans chacun)`;
  } else {
    const brut = Math.round(((mRec - mPre) / mPre) * 1000) / 10;
    if (Math.abs(brut) > SEUILS.evolutionMaxPct) motif = `évolution de ${pct(brut)} jugée aberrante (au-delà de ${SEUILS.evolutionMaxPct} %) : non publiée`;
    else valeur = brut;
  }
  const indicatif = valeur !== null && Math.min(rec.length, pre.length) < SEUILS.evolutionFiable;
  return {
    type, pct: valeur, indicatif,
    recente: { du: lendemain(coupure), au: fin, n: rec.length, mediane: mRec },
    precedente: { du: lendemain(debut), au: coupure, n: pre.length, mediane: mPre }, motif,
  };
}
const texteEvolution = (e: Evolution): string => `${pct(e.pct!)}${e.indicatif ? ` (indicatif : ${e.precedente.n} puis ${e.recente.n} ventes, moins de ${SEUILS.evolutionFiable} dans une période)` : ''}`;

/** Étude complète à partir de LIGNES geo-dvf (adaptateur + étude). Pure. */
export function construireEtudeMarche(lignes: readonly LigneDvf[], p: ParametresEtude): EtudeMarcheDvf {
  const lu = ventesDepuisLignes(lignes, p.typeBien ?? null);
  return etudeDepuisVentes(lu, p, lu.exclusions);
}

/**
 * Étude de marché complète, déterministe, à partir d'une liste de ventes (toute source). Pure.
 * L'élargissement s'arrête à la première étape qui atteint SEUILS.robuste ventes (du type de référence si le projet le
 * fixe, sinon tous types) ; il est déclaré. Un type sous le seuil reçoit un périmètre élargi PROPOSÉ et annoncé.
 */
export function etudeDepuisVentes(lu: LectureVentes, p: ParametresEtude, exclusionsCommune: Exclusions | null = null): EtudeMarcheDvf {
  const fin = (p.finDonnees && RE_DATE.test(p.finDonnees) ? p.finDonnees : null) ?? lu.finDonnees ?? p.aujourdhui;
  const situees = lu.ventes.map((v) => situer(v, p.centre));
  const typeImpose: TypeBien | null = p.typeBien ?? (p.typeProjet === 'collectif' ? 'Appartement' : p.typeProjet === 'individuel' ? 'Maison' : null);

  const dansPeriode = (date: string | null, e: Etape) => !!date && date > moisAvant(fin, e.mois) && date <= fin;
  const dansRayon = (lat: number | null, lon: number | null, distance: number | null | undefined, e: Etape) => {
    if (e.rayonM === null) return true;
    const d = distance !== undefined ? distance : (p.centre && lat !== null && lon !== null ? distanceM(p.centre.lat, p.centre.lon, lat, lon) : null);
    return d !== null && d <= e.rayonM;
  };
  const choisir = (e: Etape) => {
    const brutes = situees.filter((v) => dansPeriode(v.date, e) && dansRayon(v.lat, v.lon, v.distanceM, e));
    const f = sansAberrants(brutes);
    return { etape: e, selection: f.gardees as VenteSituee[], aberrantes: f.details };
  };
  const compte = (s: readonly VenteSituee[]) => (typeImpose ? s.filter((v) => v.type === typeImpose).length : s.length);

  const etapes = etapesElargissement(p.rayonM, p.mois, p.centre !== null);
  const jouables = etapes.filter((e, i) => i === 0 || e.mois <= p.moisDisponibles);
  let retenu = choisir(jouables[0]);
  for (const e of jouables.slice(1)) {
    if (compte(retenu.selection) >= SEUILS.robuste) break;
    const c = choisir(e);
    if (compte(c.selection) > compte(retenu.selection)) retenu = c;
  }
  const { selection } = retenu;
  const retenue = retenu.etape;
  const demande = etapes[0];
  const elargissements: string[] = [];
  if (retenue !== demande) {
    elargissements.push(`Moins de ${SEUILS.robuste} ventes${typeImpose ? ` (${PLURIEL[typeImpose]})` : ''} sur ${libelleEtape(demande)} : périmètre élargi à ${libelleEtape(retenue)}.`);
    if (retenue.rayonM === null && demande.rayonM !== null) elargissements.push('Le rayon est limité à la commune : les ventes des communes voisines ne sont pas lues.');
  }

  // Écarts du périmètre retenu (même période, même rayon), justifiés un par un.
  const ecarteesPerimetre = lu.ecartees.filter((x) => dansPeriode(x.date, retenue) && dansRayon(x.lat, x.lon, undefined, retenue));
  const exclusions = exclusionsVides();
  for (const x of ecarteesPerimetre) { exclusions[x.motif]++; exclusions.doublons_lignes += x.lignesFusionnees; }
  exclusions.aberrant = retenu.aberrantes.length;
  for (const v of selection) exclusions.doublons_lignes += v.lignesFusionnees;
  for (const a of retenu.aberrantes) exclusions.doublons_lignes += a.vente.lignesFusionnees;
  const detailExclusions = [
    ...retenu.aberrantes.map((a) => ({ id: a.vente.id, date: a.vente.date, motif: 'aberrant' as MotifEcart, prixM2: a.vente.prixM2,
      detail: `${a.vente.prixM2} €/m² hors de [${a.bas} ; ${a.haut}] (${SEUILS.ecartsInterquartiles} écarts interquartiles, ${a.groupe}, ${a.effectif} ventes)` })),
    ...ecarteesPerimetre.filter((x) => x.motif !== 'nature_non_retenue' && x.motif !== 'sans_logement' && x.motif !== 'hors_type')
      .map((x) => ({ id: x.id, date: x.date, motif: x.motif, detail: x.detail, prixM2: x.prixM2 })),
  ].slice(0, SEUILS.detailEcarts);

  const ancien = statsSegment('ancien', selection);
  const neuf = statsSegment('neuf', selection);

  // Par type, et périmètre élargi PROPOSÉ quand un type est sous SEUILS.robuste.
  const autresEtapes = jouables.slice(jouables.indexOf(retenue) + 1);
  const statsType = (seg: Segment, type: TypeBien): StatsType => {
    const v = selection.filter((x) => x.segment === seg && x.type === type);
    let elargi: StatsType['elargi'] = null;
    if (v.length < SEUILS.robuste) {
      for (const e of autresEtapes) {
        const w = choisir(e).selection.filter((x) => x.segment === seg && x.type === type);
        if (w.length >= SEUILS.robuste) { elargi = { perimetre: libelleEtape(e), etape: e, stats: statsSegment(seg, w) }; break; }
      }
    }
    return { ...statsSegment(seg, v), type, surfaceCarrez: v.filter((x) => x.sourceSurface === 'carrez').length, typeNonDeclare: v.filter((x) => !x.typeDeclare).length, elargi, surfacesVentes: v.filter((x) => x.segment === seg).map((x) => Math.round(x.surfaceM2)).sort((a, b) => a - b) };
  };
  const parType = {
    ancien: { Appartement: statsType('ancien', 'Appartement'), Maison: statsType('ancien', 'Maison') },
    neuf: { Appartement: statsType('neuf', 'Appartement'), Maison: statsType('neuf', 'Maison') },
  };
  const typeRef: TypeBien = typeImpose
    ?? (parType.ancien.Maison.transactions > parType.ancien.Appartement.transactions ? 'Maison' : 'Appartement');
  const reference: EtudeMarcheDvf['reference'] = {
    type: typeRef, choix: p.typeBien ? 'filtre' : p.typeProjet ? 'type_projet' : 'majoritaire',
    ancien: parType.ancien[typeRef], neuf: parType.neuf[typeRef],
  };

  // Neuf : source des surfaces et VEFA inexploitables, dans le périmètre retenu.
  const neufSel = selection.filter((v) => v.segment === 'neuf');
  const nCarrez = neufSel.filter((v) => v.sourceSurface === 'carrez').length;
  const surfacesNeuf = {
    ventes: neufSel.length, surfaceBatie: neufSel.length - nCarrez, carrez: nCarrez,
    partCarrezPct: neufSel.length ? Math.round((nCarrez / neufSel.length) * 1000) / 10 : null,
    vefaSansSurface: ecarteesPerimetre.filter((x) => x.segment === 'neuf' && x.motif === 'sans_surface_ou_prix').length,
    vefaGroupees: ecarteesPerimetre.filter((x) => x.segment === 'neuf' && x.motif === 'vente_groupee').length,
  };

  // Évolution de l'ancien PAR TYPE, sur le rayon retenu, toutes dates (ancrée sur la fin des données).
  const ancienRayon = situees.filter((v) => v.segment === 'ancien' && dansRayon(v.lat, v.lon, v.distanceM, retenue));
  const evolutionParType = {
    Appartement: evolutionDe(ancienRayon.filter((v) => v.type === 'Appartement'), fin, 'Appartement'),
    Maison: evolutionDe(ancienRayon.filter((v) => v.type === 'Maison'), fin, 'Maison'),
  };
  const evolution = evolutionParType[typeRef];

  // Série annuelle de l'ancien du type de référence.
  const parAnnee = new Map<number, number[]>();
  for (const v of ancienRayon) {
    if (v.type !== typeRef || v.date > fin) continue;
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

  const sources: SourceEtude[] = [{ ...p.source, millesimes: [...p.source.millesimes].sort((a, b) => a - b), luLe: p.aujourdhui, donneesJusquau: lu.finDonnees ? fin : null }];
  const decalage = { finDonnees: fin, aujourdhui: p.aujourdhui, mois: fin < p.aujourdhui ? moisEntre(fin, p.aujourdhui) : 0 };
  const depuis = lendemain(moisAvant(fin, retenue.mois));

  const manques: string[] = [];
  const precisionVefa = [
    surfacesNeuf.vefaSansSurface ? `${surfacesNeuf.vefaSansSurface} VEFA sans surface bâtie ni Carrez déclarée` : '',
    surfacesNeuf.vefaGroupees ? `${surfacesNeuf.vefaGroupees} VEFA groupée(s), non ventilable(s)` : '',
  ].filter(Boolean).join(', ');
  if (neuf.transactions === 0) {
    manques.push(`Prix du neuf : aucune vente en VEFA exploitable dans DVF sur ce périmètre${precisionVefa ? ` (${precisionVefa} : inexploitables)` : ''}. Aucune référence du neuf n’est publiée et Mimmoza ne l’estime pas.`);
  } else if (neuf.mediane === null) {
    manques.push(`Prix du neuf : ${neuf.transactions} vente(s) en VEFA seulement, moins de ${SEUILS.mediane} : aucune médiane du neuf publiée, et aucune estimation${precisionVefa ? ` (${precisionVefa})` : ''}.`);
  }
  for (const seg of ['ancien', 'neuf'] as const) {
    for (const t of TYPES_BIEN) {
      const s = parType[seg][t];
      if (seg === 'neuf' && s.transactions === 0) continue;
      if (s.transactions < SEUILS.robuste && (t === typeRef || s.transactions > 0)) {
        manques.push(`${seg === 'neuf' ? 'Neuf' : 'Ancien'}, ${PLURIEL[t]} : ${s.transactions} vente(s) sur ${libelleEtape(retenue)}, moins de ${SEUILS.robuste}${s.mediane === null ? ' : aucune médiane publiée' : ' : médiane indicative'}.`);
      }
    }
  }
  if (evolution.motif) manques.push(`Évolution des prix (ancien, ${PLURIEL[typeRef]}) : ${evolution.motif}.`);
  const sansCoord = selection.length - avecCoord.length;
  if (sansCoord > 0) manques.push(`${sansCoord} vente(s) sans coordonnées : absentes de la carte.`);
  if (selection.some((v) => v.pieces === null)) manques.push(`Nombre de pièces non renseigné sur une partie des ventes (typologie « pièces non renseignées »${nCarrez ? ' ; c’est le cas des VEFA lues par la surface Carrez' : ''}).`);

  const avertissements: string[] = [...elargissements];
  const echantillonFaible = compte(selection) < SEUILS.robuste;
  if (selection.length > 0 && echantillonFaible) {
    avertissements.unshift(`Échantillon faible : ${compte(selection)} vente(s)${typeImpose ? ` (${PLURIEL[typeImpose]})` : ''} sur ${libelleEtape(retenue)}, même après élargissement. Les chiffres sont indicatifs.`);
  }
  if (decalage.mois >= 1) {
    avertissements.push(`Décalage de publication : les DVF s’arrêtent au ${dateFr(fin)} (environ ${decalage.mois} mois avant le ${dateFr(p.aujourdhui)}). La période analysée se termine à cette date, pas aujourd’hui.`);
  }
  for (const seg of ['ancien', 'neuf'] as const) {
    for (const t of TYPES_BIEN) {
      const s = parType[seg][t];
      if (!s.elargi || (seg === 'neuf' && t === 'Maison')) continue;
      if (typeImpose && t !== typeImpose) continue;
      const m = s.elargi.stats.mediane;
      avertissements.push(`${seg === 'neuf' ? 'Neuf (VEFA)' : 'Ancien'}, ${PLURIEL[t]} : ${s.transactions} vente(s) seulement sur ${libelleEtape(retenue)}. Élargissement proposé — sur ${s.elargi.perimetre} : ${s.elargi.stats.transactions} ventes${m !== null ? `, médiane ${eurM2(m)}` : ''} (périmètre élargi, à citer comme tel).`);
    }
  }
  if (nCarrez > 0) {
    avertissements.push(`Neuf : ${nCarrez} vente(s) en VEFA sur ${neufSel.length} lues par la surface Carrez du lot (DVF ne déclare ni le local ni la surface bâtie avant achèvement) ; réputées appartements (lot unique de copropriété).`);
  }
  const ecartees = (Object.keys(LIBELLES_ECART) as MotifEcart[]).filter((m) => m !== 'nature_non_retenue' && m !== 'sans_logement' && m !== 'hors_type' && exclusions[m] > 0);
  if (ecartees.length || exclusions.doublons_lignes) {
    avertissements.push(`Nettoyage DVF (périmètre retenu) : ${[
      ...ecartees.map((m) => `${LIBELLES_ECART[m]} : ${exclusions[m]}`),
      ...(exclusions.doublons_lignes ? [`lignes en double fusionnées (pas des ventes écartées) : ${exclusions.doublons_lignes}`] : []),
    ].join(' ; ')}.`);
  }
  if (p.centreOrigine === 'centre_commune' && retenue.rayonM !== null) avertissements.push('Rayon centré sur le centre de la commune (aucune parcelle ni coordonnée transmise).');

  const n = compte(selection);
  const confiance: EtudeMarcheDvf['confiance'] = n >= SEUILS.eleve && retenue === demande ? 'elevee' : n >= SEUILS.robuste ? 'moyenne' : 'faible';
  const libelle = `${libelleEtape(retenue)}, ventes du ${dateFr(depuis)} au ${dateFr(fin)}`;

  const phraseType = (s: StatsType) => (s.mediane !== null
    ? `${PLURIEL[s.type]} : médiane ${eurM2(s.mediane)} sur ${s.transactions} ventes${s.transactions < SEUILS.robuste ? ' (indicatif)' : ''}`
    : `${PLURIEL[s.type]} : ${s.transactions} vente(s), trop peu pour une médiane`);
  const phrases: string[] = [];
  if (selection.length === 0) {
    phrases.push(`Aucune vente de logement exploitable dans DVF sur ${libelleEtape(retenue)}, même après élargissement.`);
  } else {
    const typesAncien = typeImpose ? [typeImpose] : TYPES_BIEN.filter((t) => parType.ancien[t].transactions > 0 || t === typeRef);
    const ordre = [typeRef, ...typesAncien.filter((t) => t !== typeRef)];
    phrases.push(`Ancien — ${ordre.map((t) => phraseType(parType.ancien[t])).join(' ; ')} (${libelle}).`);
    const neufs = (typeImpose ? [typeImpose] : TYPES_BIEN).map((t) => parType.neuf[t]).filter((s) => s.transactions > 0);
    if (neufs.length === 0) phrases.push('Neuf : aucune vente en VEFA exploitable dans DVF, référence absente (non estimée).');
    else phrases.push(`Neuf (VEFA) — ${neufs.map(phraseType).join(' ; ')}${nCarrez ? `, dont ${nCarrez} sur ${neufSel.length} lue(s) par la surface Carrez du lot` : ''}.`);
    if (evolution.pct !== null) phrases.push(`Évolution de l’ancien (${PLURIEL[typeRef]}) sur un an : ${texteEvolution(evolution)}.`);
    phrases.push(`Données DVF jusqu’au ${dateFr(fin)}${decalage.mois >= 1 ? ` (publication décalée d’environ ${decalage.mois} mois)` : ''}.`);
  }

  return {
    version: VERSION_ETUDE_MARCHE,
    statut: selection.length ? 'ok' : 'vide',
    perimetre: { centre: p.centre, centreOrigine: p.centreOrigine, commune: p.commune ?? null, demande, retenu: retenue, depuis, jusquau: fin, libelle, elargissements },
    decalage,
    transactions: selection.length,
    segments: { ancien, neuf },
    parType, reference, surfacesNeuf,
    typologies: typologies(selection),
    evolution, evolutionParType, serie, comparables,
    carte: { centre: p.centre, rayonM: retenue.rayonM, points, sansCoordonnees: sansCoord },
    exclusions, exclusionsCommune, detailExclusions, sources, manques, avertissements, echantillonFaible, confiance,
    synthese: phrases.join(' '),
  };
}
