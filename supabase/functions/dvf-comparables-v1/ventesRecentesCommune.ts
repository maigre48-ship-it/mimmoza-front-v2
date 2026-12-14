// supabase/functions/dvf-comparables-v1/ventesRecentesCommune.ts
// =============================================================================
// DVF-COMPARABLES-2 (14/12/2026) — « ventes plus récentes de la commune » lues dans la BASE Mimmoza (vue `dvf`).
//
// Pourquoi : les comparables au rayon viennent de geo-dvf (géolocalisé, Etalab), publié avec retard (fichier « latest »
// arrêté au 31/12/2025 le 14/12/2026). La base Mimmoza (vue `dvf` = 2025 S1 + 2025 S2 + 2026 S1, SANS coordonnées) va
// jusqu'au 30/06/2026. Sur 24 mois, 29 à 33 % des ventes manquaient au rayon (diagnostic MARCHE-PERIODE-1).
//
// Règles (jamais de fusion silencieuse) :
//   · deux blocs distincts, chacun avec SA source et SA période : rayon géolocalisé (geo-dvf) / commune entière (base) ;
//   · le bloc « base » ne compte QUE les ventes POSTÉRIEURES à la dernière vente du fichier géolocalisé (aucun doublon) ;
//   · même nettoyage que le moteur d'étude (_shared/marche/etudeMarche.ts : regroupement par mutation, ventes groupées
//     écartées, bornes 500 – 25 000 €/m², aberrants à 3 écarts interquartiles, médiane ≥ 5 ventes) ;
//   · l'évolution sur un an est calculée sur la période la plus récente que la base permet (12 mois contre 12 si elle
//     couvre 24 mois, sinon N mois contre les MÊMES N mois un an plus tôt, ex. 1er semestre 2026 / 1er semestre 2025),
//     et la période est DITE.
// Limites de la base (dites dans le bloc) : pas de coordonnées (commune entière, pas de rayon), pas d'identifiant de
// mutation (regroupement par date + nature + valeur foncière + code postal), pas de surface Carrez (VEFA sans surface
// bâtie inexploitables).
// Module PUR sauf `lireVentesRecentesCommune`, dont le client est INJECTÉ (aucun import réseau / Supabase ici).
// =============================================================================
import {
  type Evolution, type LigneDvf, type TypeBien, type Vente, grouper, lendemain, NATURE_ANCIEN, NATURE_VEFA, SEUILS,
  sansAberrants, statsSegment, TYPES_BIEN, ventesDepuisLignes,
} from '../_shared/marche/etudeMarche.ts';
import { quantileTrie } from '../_shared/dvf/stats.ts';

export const VERSION_VENTES_RECENTES = 'dvf-comparables-2/v1';
/** Types de local lus (les dépendances ne servent pas au prix ; un local d'activité signale une vente groupée). */
export const TYPES_LOCAL_LUS = ['Appartement', 'Maison', 'Local industriel. commercial ou assimilé'] as const;
export const NATURES_LUES = [NATURE_ANCIEN, NATURE_VEFA] as const;
export const PAGE_BASE = 1000;
export const PAGES_MAX = 24;

export const SOURCE_BASE = Object.freeze({
  nom: 'Base Mimmoza — DVF de la DGFiP (vue dvf : semestres 2025 S1, 2025 S2, 2026 S1), non géolocalisée',
  licence: 'Licence Ouverte 2.0',
});

/* ───────────────────────── Code commune INSEE → format DVF de la base ───────────────────────── */

/**
 * Équivalent PUR de `public.dvf_code_insee_vers_dvf(p_code)` (vérifié contre la base) : département = 2 caractères
 * (2A / 2B compris), ou 3 pour l'outre-mer (971 – 978) ; commune = le reste SANS zéro de tête (« 0 » si vide).
 * 64065 → 64 / 65 ; 75116 → 75 / 116 ; 2A004 → 2A / 4 ; 97411 → 974 / 11. Code invalide → null.
 */
export function codeInseeVersDvf(code: unknown): { departement: string; commune: string } | null {
  const c = String(code ?? '').trim().toUpperCase();
  const sansZero = (s: string) => s.replace(/^0+/, '') || '0';
  if (/^97[1-8][0-9]{2}$/.test(c)) return { departement: c.slice(0, 3), commune: sansZero(c.slice(3)) };
  if (/^([0-9]{2}|2A|2B)[0-9]{3}$/.test(c)) return { departement: c.slice(0, 2), commune: sansZero(c.slice(2)) };
  return null;
}

/* ───────────────────────── Lignes de la vue `dvf` → lignes du moteur ───────────────────────── */

/** Colonnes lues dans la vue `dvf` (noms de la base). */
export interface LigneBaseDvf {
  date_mutation: string | null;
  nature_mutation: string | null;
  valeur_fonciere: number | string | null;
  type_local: string | null;
  surface_reelle_bati: number | string | null;
  nombre_pieces_principales: number | string | null;
  code_postal: string | number | null;
  commune: string | null;
}
export const COLONNES_BASE = 'date_mutation,nature_mutation,valeur_fonciere,type_local,surface_reelle_bati,nombre_pieces_principales,code_postal,commune';

/**
 * La vue n'a ni identifiant de mutation ni coordonnées : une mutation = (date, nature, valeur foncière, code postal).
 * Les lignes répétées d'un même local (une par parcelle) sont fusionnées par le moteur, et une mutation qui porte
 * plusieurs logements (ou logement + local) est écartée comme vente groupée — comme pour geo-dvf. Pure.
 */
export function lignesBaseVersMoteur(lignes: readonly LigneBaseDvf[]): LigneDvf[] {
  return lignes.map((l) => {
    const v = l.valeur_fonciere === null || l.valeur_fonciere === undefined ? '' : String(l.valeur_fonciere);
    return {
      id_mutation: `base|${l.date_mutation ?? '?'}|${l.nature_mutation ?? '?'}|${v}|${l.code_postal ?? ''}`,
      date_mutation: l.date_mutation ?? null,
      nature_mutation: l.nature_mutation ?? null,
      valeur_fonciere: v,
      type_local: l.type_local ?? null,
      surface_reelle_bati: l.surface_reelle_bati === null || l.surface_reelle_bati === undefined ? '' : String(l.surface_reelle_bati),
      nombre_pieces_principales: l.nombre_pieces_principales === null || l.nombre_pieces_principales === undefined ? '' : String(l.nombre_pieces_principales),
      nom_commune: l.commune ?? null,
    };
  });
}

/* ───────────────────────── Dates ───────────────────────── */

const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const dateFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Premier jour du mois situé `decalage` mois avant le mois de `jour`. Pure. */
export function debutMois(jour: string, decalage: number): string {
  const [a, m] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1 - decalage, 1)).toISOString().slice(0, 10);
}
/** Même jour (borné à la fin du mois) un an plus tôt. Pure. */
export function unAnAvant(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number);
  const dernier = new Date(Date.UTC(a - 1, m, 0)).getUTCDate();
  return `${a - 1}-${String(m).padStart(2, '0')}-${String(Math.min(j, dernier)).padStart(2, '0')}`;
}
/** Mois civils couverts de `du` à `au` inclus (2025-01-01 → 2026-06-30 : 18). Pure. */
export function moisCivilsCouverts(du: string, au: string): number {
  const [a1, m1] = du.split('-').map(Number), [a2, m2] = au.split('-').map(Number);
  return Math.max(0, (a2 - a1) * 12 + (m2 - m1) + 1);
}

/**
 * Fenêtres de l'évolution sur un an : la plus récente que la base permet. Base ≥ 24 mois : 12 derniers mois contre les
 * 12 précédents ; sinon N = (mois couverts − 12) derniers mois contre les MÊMES N mois un an plus tôt (saisonnalité
 * neutralisée). Moins de 3 mois comparables : null. Pure.
 */
export function fenetresEvolution(baseDu: string | null, baseAu: string): { mois: number; recente: { du: string; au: string }; precedente: { du: string; au: string } } | null {
  const couverts = baseDu && RE_DATE.test(baseDu) ? moisCivilsCouverts(baseDu, baseAu) : 0;
  const n = Math.min(12, couverts - 12);
  if (n < 3) return null;
  const recente = { du: debutMois(baseAu, n - 1), au: baseAu };
  const precedente = { du: debutMois(baseAu, n - 1 + 12), au: unAnAvant(baseAu) };
  return { mois: n, recente, precedente };
}

/* ───────────────────────── Bloc ───────────────────────── */

const PLURIEL: Readonly<Record<TypeBien, string>> = { Appartement: 'appartements', Maison: 'maisons' };
const eurM2 = (n: number) => `${grouper(n)} €/m²`;
const pct = (n: number) => `${n > 0 ? '+' : ''}${String(n).replace('.', ',')} %`;
const medianeDe = (prix: readonly number[]): number | null =>
  prix.length < SEUILS.mediane ? null : Math.round(quantileTrie(prix.slice().sort((a, b) => a - b), 0.5)!);

export interface StatsBloc {
  readonly transactions: number;
  readonly mediane: number | null;
  readonly fourchette: { readonly nature: 'q1_q3' | 'min_max'; readonly bas: number; readonly haut: number } | null;
  readonly surface_mediane: number | null;
  readonly derniere_vente: string | null;
  readonly motif: string | null;
}
function statsBloc(ventes: readonly Vente[], segment: 'ancien' | 'neuf'): StatsBloc {
  const s = statsSegment(segment, ventes);
  return { transactions: s.transactions, mediane: s.mediane, fourchette: s.fourchette, surface_mediane: s.surfaceMediane, derniere_vente: s.derniereVente, motif: s.motif };
}

export interface EvolutionUnAn {
  readonly source: 'base_mimmoza' | 'geo_dvf';
  readonly perimetre: string;
  readonly type: TypeBien | null;
  readonly pct: number | null;
  readonly indicatif: boolean;
  readonly recente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
  readonly precedente: { readonly du: string; readonly au: string; readonly n: number; readonly mediane: number | null };
  readonly libelle: string;
  readonly motif: string | null;
}

/** Évolution de l'ancien d'un type entre deux fenêtres (mêmes seuils que le moteur). Pure. */
export function evolutionEntre(ventes: readonly Vente[], type: TypeBien, f: NonNullable<ReturnType<typeof fenetresEvolution>>, perimetre: string): EvolutionUnAn {
  const dans = (v: Vente, w: { du: string; au: string }) => v.segment === 'ancien' && v.type === type && v.date >= w.du && v.date <= w.au;
  const rec = ventes.filter((v) => dans(v, f.recente)).map((v) => v.prixM2);
  const pre = ventes.filter((v) => dans(v, f.precedente)).map((v) => v.prixM2);
  const mRec = medianeDe(rec), mPre = medianeDe(pre);
  let valeur: number | null = null, motif: string | null = null;
  if (rec.length < SEUILS.evolution || pre.length < SEUILS.evolution || mRec === null || mPre === null) {
    motif = `évolution non calculée : ${pre.length} puis ${rec.length} vente(s) (minimum ${SEUILS.evolution} dans chaque période)`;
  } else {
    const brut = Math.round(((mRec - mPre) / mPre) * 1000) / 10;
    if (Math.abs(brut) > SEUILS.evolutionMaxPct) motif = `évolution de ${pct(brut)} jugée aberrante (au-delà de ${SEUILS.evolutionMaxPct} %) : non publiée`;
    else valeur = brut;
  }
  const indicatif = valeur !== null && Math.min(rec.length, pre.length) < SEUILS.evolutionFiable;
  const periodes = `du ${dateFr(f.recente.du)} au ${dateFr(f.recente.au)} comparé au ${dateFr(f.precedente.du)} – ${dateFr(f.precedente.au)}`;
  const libelle = `Évolution sur un an de l’ancien (${PLURIEL[type]}), période la plus récente disponible : ${periodes} (${f.mois} mois contre les mêmes ${f.mois} mois un an plus tôt ; ${perimetre}, base Mimmoza)`
    + (valeur !== null ? ` : ${pct(valeur)}${indicatif ? ` (indicatif : ${pre.length} puis ${rec.length} ventes, moins de ${SEUILS.evolutionFiable} dans une période)` : ''}` : ` : ${motif}`);
  return {
    source: 'base_mimmoza', perimetre, type, pct: valeur, indicatif,
    recente: { ...f.recente, n: rec.length, mediane: mRec }, precedente: { ...f.precedente, n: pre.length, mediane: mPre }, libelle, motif,
  };
}

/** Évolution geo-dvf (rayon) de l'étude, réécrite au même format, période DITE. Pure. */
export function evolutionGeo(e: Evolution | null | undefined, perimetre: string): EvolutionUnAn | null {
  if (!e || !e.type || !e.recente?.au) return null;
  const periodes = `12 mois du ${dateFr(e.recente.du)} au ${dateFr(e.recente.au)} comparés aux 12 mois précédents (${dateFr(e.precedente.du)} – ${dateFr(e.precedente.au)})`;
  const libelle = `Évolution sur un an de l’ancien (${PLURIEL[e.type]}) : ${periodes} ; ${perimetre}, DVF géolocalisées (geo-dvf)`
    + (e.pct !== null ? ` : ${pct(e.pct)}${e.indicatif ? ` (indicatif : ${e.precedente.n} puis ${e.recente.n} ventes)` : ''}` : ` : ${e.motif ?? 'non calculée'}`);
  return { source: 'geo_dvf', perimetre, type: e.type, pct: e.pct, indicatif: e.indicatif, recente: e.recente, precedente: e.precedente, libelle, motif: e.motif };
}

export interface VentesRecentesCommune {
  readonly version: typeof VERSION_VENTES_RECENTES;
  readonly statut: 'ok' | 'aucune_vente' | 'deja_couvert' | 'partiel' | 'indisponible';
  readonly source: { readonly nom: string; readonly licence: string; readonly base_a_jour_au: string | null };
  readonly perimetre: { readonly echelle: 'commune'; readonly code_insee: string; readonly code_departement: string | null; readonly code_commune: string | null; readonly nom: string | null };
  /** Ventes comptées : strictement APRÈS `apres` (dernière vente du fichier géolocalisé), jusqu'à `au`. */
  readonly periode: { readonly du: string | null; readonly au: string | null; readonly apres_derniere_vente_geolocalisee: string | null; readonly derniere_vente: string | null };
  readonly ancien: Readonly<Record<TypeBien, StatsBloc>>;
  /** VEFA avec surface bâtie déclarée seulement (la base n'a pas la surface Carrez). */
  readonly neuf: Readonly<Record<TypeBien, StatsBloc>>;
  /** Segment demandé (type du projet ou filtre) : null quand rien n'est demandé. */
  readonly segment_demande: { readonly type: TypeBien; readonly choix: 'type_projet' | 'filtre'; readonly ancien: StatsBloc; readonly neuf: StatsBloc } | null;
  readonly exclusions: { readonly vente_groupee: number; readonly sans_surface_ou_prix: number; readonly hors_bornes: number; readonly aberrant: number };
  readonly evolution: EvolutionUnAn | null;
  readonly doublons: string;
  readonly limites: readonly string[];
  readonly phrase: string;
  readonly motif: string | null;
}

export interface EntreeBloc {
  readonly codeInsee: string;
  readonly nomCommune?: string | null;
  /** Dernière vente du fichier géolocalisé (geo-dvf) : seules les ventes STRICTEMENT postérieures sont comptées. */
  readonly apres: string | null;
  readonly base: { readonly du: string | null; readonly au: string | null };
  readonly typeDemande?: TypeBien | null;
  readonly choix?: 'type_projet' | 'filtre' | null;
  /** Type de référence de l'étude géolocalisée (évolution du même type quand rien n'est demandé). */
  readonly typeReference?: TypeBien | null;
  readonly tronque?: boolean;
}

const LIMITES = [
  'Commune entière (la base n’a pas de coordonnées) : ce bloc n’est pas au rayon.',
  'Mutation reconstituée par date, nature, valeur foncière et code postal (la base n’a pas d’identifiant de mutation).',
  'Neuf : VEFA avec surface bâtie déclarée seulement (la base n’a pas la surface Carrez).',
];

function phraseType(t: TypeBien, s: StatsBloc): string {
  return s.mediane !== null
    ? `${PLURIEL[t]} : médiane ${eurM2(s.mediane)} sur ${s.transactions} ventes${s.transactions < SEUILS.robuste ? ' (indicatif)' : ''}`
    : `${PLURIEL[t]} : ${s.transactions} vente(s)${s.transactions > 0 ? ', trop peu pour une médiane' : ''}`;
}

/** Bloc « ventes plus récentes de la commune » à partir des lignes de la base. Pure. */
export function construireVentesRecentes(lignes: readonly LigneBaseDvf[], e: EntreeBloc): VentesRecentesCommune {
  const code = codeInseeVersDvf(e.codeInsee);
  const au = e.base.au && RE_DATE.test(e.base.au) ? e.base.au : null;
  const apres = e.apres && RE_DATE.test(e.apres) ? e.apres : null;
  const du = apres ? lendemain(apres) : au ? debutMois(au, 11) : null;
  const lu = ventesDepuisLignes(lignesBaseVersMoteur(lignes));
  const nom = e.nomCommune ?? lu.ventes.find((v) => v.commune)?.commune ?? null;
  const commune = `${nom ? `${nom}, ` : ''}code INSEE ${e.codeInsee}`;
  const perimetreLib = `commune entière (${commune})`;

  // Période du bloc : strictement après la dernière vente géolocalisée → aucun doublon avec le bloc au rayon.
  const dansBloc = (d: string | null) => !!d && !!du && !!au && d >= du && d <= au;
  const brutes = lu.ventes.filter((v) => dansBloc(v.date));
  const ecarteesBloc = lu.ecartees.filter((x) => dansBloc(x.date));
  const { gardees, aberrantes } = sansAberrants(brutes);
  const parType = (seg: 'ancien' | 'neuf') => Object.fromEntries(TYPES_BIEN.map((t) => [t, statsBloc(gardees.filter((v) => v.type === t), seg)])) as Record<TypeBien, StatsBloc>;
  const ancien = parType('ancien'), neuf = parType('neuf');
  const typeDemande = e.typeDemande ?? null;
  const segment_demande = typeDemande ? { type: typeDemande, choix: e.choix ?? 'type_projet', ancien: ancien[typeDemande], neuf: neuf[typeDemande] } as const : null;
  const derniere = gardees.length ? gardees.map((v) => v.date).sort()[gardees.length - 1] : null;

  // Évolution : toutes les ventes de la base (aberrants écartés par fenêtre), période la plus récente disponible.
  const f = au ? fenetresEvolution(e.base.du, au) : null;
  const typeEvo: TypeBien = typeDemande ?? e.typeReference ?? (ancien.Maison.transactions > ancien.Appartement.transactions ? 'Maison' : 'Appartement');
  let evolution: EvolutionUnAn | null = null;
  if (f) {
    const fen = (w: { du: string; au: string }) => sansAberrants(lu.ventes.filter((v) => v.date >= w.du && v.date <= w.au)).gardees;
    evolution = evolutionEntre([...fen(f.precedente), ...fen(f.recente)], typeEvo, f, perimetreLib);
  }

  const n = (m: string) => ecarteesBloc.filter((x) => x.motif === m).length;
  const exclusions = { vente_groupee: n('vente_groupee'), sans_surface_ou_prix: n('sans_surface_ou_prix'), hors_bornes: n('hors_bornes'), aberrant: aberrantes.length };
  const doublons = apres
    ? `Seules les ventes postérieures au ${dateFr(apres)} (dernière vente du fichier géolocalisé) sont comptées : aucune ne figure déjà dans le bloc géolocalisé.`
    : 'Aucune vente géolocalisée lue : la période du bloc couvre les 12 derniers mois de la base.';
  const statut: VentesRecentesCommune['statut'] = !du || !au || du > au ? 'deja_couvert' : e.tronque ? 'partiel' : gardees.length ? 'ok' : 'aucune_vente';

  const periodeLib = du && au && du <= au ? `du ${dateFr(du)} au ${dateFr(au)}` : '';
  const types = typeDemande ? [typeDemande, ...TYPES_BIEN.filter((t) => t !== typeDemande)] : TYPES_BIEN.slice();
  const neufs = TYPES_BIEN.filter((t) => neuf[t].transactions > 0);
  let phrase: string;
  if (statut === 'deja_couvert') {
    phrase = `Ventes plus récentes de la commune (base Mimmoza) : aucune — le fichier géolocalisé va déjà jusqu’à la fin de la base${au ? ` (${dateFr(au)})` : ''}.`;
  } else {
    phrase = `Ventes plus récentes de la commune (${commune} ; base Mimmoza, DVF DGFiP non géolocalisées, commune entière et non au rayon), ${periodeLib} : `
      + (gardees.length
        ? `ancien — ${types.map((t) => phraseType(t, ancien[t])).join(' ; ')}`
          + (neufs.length ? ` ; neuf (VEFA avec surface déclarée) — ${neufs.map((t) => phraseType(t, neuf[t])).join(' ; ')}` : '')
        : 'aucune vente de logement exploitable')
      + `${statut === 'partiel' ? ' (lecture partielle : volume plafonné)' : ''}. ${doublons}`;
  }
  return {
    version: VERSION_VENTES_RECENTES, statut,
    source: { ...SOURCE_BASE, base_a_jour_au: au },
    perimetre: { echelle: 'commune', code_insee: e.codeInsee, code_departement: code?.departement ?? null, code_commune: code?.commune ?? null, nom },
    periode: { du, au, apres_derniere_vente_geolocalisee: apres, derniere_vente: derniere },
    ancien, neuf, segment_demande, exclusions, evolution, doublons, limites: LIMITES, phrase, motif: null,
  };
}

/** Bloc vide (base non lue) : la raison est dite, aucun chiffre. Pure. */
export function ventesRecentesIndisponibles(codeInsee: string, apres: string | null, motif: string): VentesRecentesCommune {
  const code = codeInseeVersDvf(codeInsee);
  const vide: StatsBloc = { transactions: 0, mediane: null, fourchette: null, surface_mediane: null, derniere_vente: null, motif: 'base non lue' };
  return {
    version: VERSION_VENTES_RECENTES, statut: 'indisponible', source: { ...SOURCE_BASE, base_a_jour_au: null },
    perimetre: { echelle: 'commune', code_insee: codeInsee, code_departement: code?.departement ?? null, code_commune: code?.commune ?? null, nom: null },
    periode: { du: null, au: null, apres_derniere_vente_geolocalisee: apres, derniere_vente: null },
    ancien: { Appartement: vide, Maison: vide }, neuf: { Appartement: vide, Maison: vide }, segment_demande: null,
    exclusions: { vente_groupee: 0, sans_surface_ou_prix: 0, hors_bornes: 0, aberrant: 0 }, evolution: null,
    doublons: '', limites: LIMITES,
    phrase: `Ventes plus récentes de la commune (base Mimmoza) : non lues (${motif}). Seules les ventes géolocalisées ci-dessus sont connues.`,
    motif,
  };
}

/* ───────────────────────── Synthèse : deux blocs, chacun sa source et sa période ───────────────────────── */

/**
 * Réécrit la synthèse du moteur : « Données DVF jusqu’au … (publication décalée …) » devient « Ventes géolocalisées
 * (geo-dvf, rayon) jusqu’au JJ/MM/AAAA (dernière vente du fichier) » ; l'évolution geo-dvf dit sa période ; puis le bloc
 * de la base et l'évolution la plus récente sont AJOUTÉS (phrases distinctes, jamais fondues). Pure.
 */
export function syntheseDeuxBlocs(synthese: string, o: { geoJusquau: string | null; evolutionGeo: EvolutionUnAn | null; bloc: VentesRecentesCommune | null; evolutionRetenue: EvolutionUnAn | null }): string {
  let s = synthese;
  if (o.geoJusquau) {
    s = s.replace(/Données DVF jusqu’au \d{2}\/\d{2}\/\d{4}( \(publication décalée d’environ \d+ mois\))?\./u,
      `Ventes géolocalisées (geo-dvf, comparables au rayon) jusqu’au ${dateFr(o.geoJusquau)} (dernière vente du fichier).`);
  }
  if (o.evolutionGeo?.pct != null && o.evolutionGeo.type) {
    s = s.replace(/Évolution de l’ancien \((appartements|maisons)\) sur un an : /u,
      `Évolution de l’ancien ($1) sur un an au rayon (12 mois au ${dateFr(o.evolutionGeo.recente.au)} contre les 12 précédents, geo-dvf) : `);
  }
  const ajouts: string[] = [];
  if (o.bloc) ajouts.push(o.bloc.phrase);
  // Évolution de la base (période la plus récente) : dite dès qu'elle est calculée, avec son caractère indicatif.
  const evoBase = o.bloc?.evolution ?? (o.evolutionRetenue?.source === 'base_mimmoza' ? o.evolutionRetenue : null);
  if (evoBase && evoBase.pct !== null) ajouts.push(`${evoBase.libelle}.`);
  if (o.evolutionRetenue && o.evolutionRetenue.source === 'geo_dvf' && evoBase?.pct != null) {
    ajouts.push('Évolution retenue : celle des ventes géolocalisées (la plus récente qui ne soit pas indicative).');
  }
  return [s, ...ajouts].filter(Boolean).join(' ');
}

/**
 * Évolution sur un an retenue : la plus RÉCENTE parmi les FIABLES (calculée, non indicative) ; s'il n'y en a pas, la
 * plus récente des indicatives. Ex. Ascain : base 1er semestre 2026 / 2025 = −15,8 % sur 11 puis 14 maisons (indicatif)
 * → geo-dvf (12 mois au 22/12/2025, −2,3 %) est retenue ; l'évolution de la base reste dans son bloc, dite indicative. Pure.
 */
export function evolutionLaPlusRecente(geo: EvolutionUnAn | null, base: EvolutionUnAn | null): EvolutionUnAn | null {
  const publiees = [base, geo].filter((e): e is EvolutionUnAn => !!e && e.pct !== null);
  const recente = (l: EvolutionUnAn[]) => l.slice().sort((x, y) => y.recente.au.localeCompare(x.recente.au))[0] ?? null;
  return recente(publiees.filter((e) => !e.indicatif)) ?? recente(publiees) ?? base ?? geo;
}

/* ───────────────────────── Lecture (client injecté) ───────────────────────── */

export interface ClientBaseDvf {
  /** Fraîcheur de la base (table dvf_fraicheur, source « dvf ») : null si illisible. */
  fraicheur(): Promise<{ du: string | null; au: string | null } | null>;
  /** Une page de la vue `dvf` (commune, dates incluses, natures et types lus), ordre stable. */
  page(q: { departement: string; commune: string; du: string; au: string; offset: number; limite: number }): Promise<LigneBaseDvf[]>;
}

/** Lit toutes les pages d'un intervalle (la 1re seule — souvent suffisante —, puis 4 en parallèle), plafonné à `pagesMax`. */
async function lireIntervalle(c: ClientBaseDvf, code: { departement: string; commune: string }, du: string, au: string, pagesMax: number): Promise<{ lignes: LigneBaseDvf[]; tronque: boolean; pages: number }> {
  const lignes: LigneBaseDvf[] = [];
  let p = 0;
  for (;;) {
    const lot = Array.from({ length: Math.min(p === 0 ? 1 : 4, pagesMax - p) }, (_, i) => p + i);
    if (lot.length === 0) return { lignes, tronque: true, pages: p };
    const res = await Promise.all(lot.map((k) => c.page({ ...code, du, au, offset: k * PAGE_BASE, limite: PAGE_BASE })));
    p += lot.length;
    for (const r of res) lignes.push(...r);
    if (res.some((r) => r.length < PAGE_BASE)) return { lignes, tronque: false, pages: p };
  }
}

/**
 * Lit la base et construit le bloc. Deux intervalles seulement : la fenêtre précédente de l'évolution, puis de la plus
 * ancienne des deux dates (début du bloc, début de la fenêtre récente) jusqu'à la fin de la base. Jamais bloquant :
 * une erreur donne un bloc « indisponible » qui dit pourquoi.
 */
export async function lireVentesRecentesCommune(c: ClientBaseDvf | null, e: Omit<EntreeBloc, 'base' | 'tronque'>): Promise<VentesRecentesCommune> {
  if (!c) return ventesRecentesIndisponibles(e.codeInsee, e.apres, 'base non configurée');
  const code = codeInseeVersDvf(e.codeInsee);
  if (!code) return ventesRecentesIndisponibles(e.codeInsee, e.apres, `code INSEE ${e.codeInsee} illisible`);
  try {
    const fr = await c.fraicheur();
    if (!fr?.au) return ventesRecentesIndisponibles(e.codeInsee, e.apres, 'fraîcheur de la base illisible');
    const base = { du: fr.du, au: fr.au };
    if (e.apres && e.apres >= base.au) return construireVentesRecentes([], { ...e, base });
    const f = fenetresEvolution(base.du, base.au);
    const debutBloc = e.apres ? lendemain(e.apres) : debutMois(base.au, 11);
    const debut = f && f.recente.du < debutBloc ? f.recente.du : debutBloc;
    const intervalles: Array<[string, string]> = [[debut, base.au]];
    if (f && f.precedente.au < debut) intervalles.push([f.precedente.du, f.precedente.au]);
    const lus = await Promise.all(intervalles.map(([du, au]) => lireIntervalle(c, code, du, au, Math.floor(PAGES_MAX / intervalles.length))));
    return construireVentesRecentes(lus.flatMap((l) => l.lignes), { ...e, base, tronque: lus.some((l) => l.tronque) });
  } catch (err) {
    return ventesRecentesIndisponibles(e.codeInsee, e.apres, `lecture de la base impossible : ${err instanceof Error ? err.message : String(err)}`);
  }
}
