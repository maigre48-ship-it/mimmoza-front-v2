// supabase/functions/copilot-chat/agent/variantes-sources.ts
// =============================================================
// FAISA-VARIANTES-1 (10/12/2026) — les trois variantes de `comparer_trois_programmes` ne viennent QUE du calcul.
//
// Constat (FIA-A06 rouge, audit AUDIT-MODULES-1 § 1) : interrupteur éteint, le modèle n'a aucun outil et RÉDIGE les
// programmes (règle 4sexdecies-bis). Interrupteur allumé, l'outil calcule bien, mais il CROIT le modèle sur ses entrées :
// hauteur, emprise, pleine terre, stationnement, mixité, surface du terrain, prix du neuf, foncier, coût de construction
// arrivent dans `input` sans contrôle. Une hauteur « 12 m, art. UC 10, p. 28 » inventée donnait trois programmes faux
// présentés comme calculés.
//
// Ce module (PUR : aucun réseau, aucune base, aucune horloge, aucun modèle) RÉSOUT chaque entrée par sa provenance :
//   1. règles : celles LUES par la synthèse d'urbanisme du tour (`chiffres` de URBA-CHIFFRES-1, ou recalculés par
//      chiffresDepuisSynthese sur ses `regles`), avec article et page ; plafond = enveloppe de la synthèse quand elle a lu
//      l'emprise ET la hauteur (même règle que M03 → M06 : même plafond que le programme M06) ;
//   2. sans synthèse : une règle passée par le modèle n'est retenue que si sa valeur ET son article sont retrouvés dans la
//      sortie d'un outil de LECTURE du tour (get_parcel_plu…) ;
//   3. sinon : une valeur écrite par l'utilisateur dans la conversation est retenue, marquée « déclarée par
//      l’utilisateur, non vérifiée » ;
//   4. sinon : la valeur est ÉCARTÉE (listée avec sa raison) ; une variante sans hauteur ou sans emprise est
//      « non chiffrable » avec la raison lue (jamais de valeur de remplacement).
// Les sorties d'outils qui RECOPIENT les entrées du modèle (calculer_capacite, bilans, cet outil) ne prouvent rien et
// ne sont jamais lues. Le calcul reste celui de variantes-programme.ts (inchangé) ; ce module l'alimente et annote
// chaque variante (hypothèses, règles avec article et page, valeurs déclarées non vérifiées, statut de chiffrage).
// =============================================================
import { chiffresDeDonnees } from '../../_shared/urbanisme/raccordementChiffres.ts';
import { chiffresDepuisSynthese, type ChiffresUrbanisme, type ReferenceHauteur } from '../../_shared/urbanisme/chiffres.ts';
import type { RegleExtraite } from '../../_shared/urbanisme/regles.ts';
import { fr, type MesureHauteur, type RegleHauteur, type RegleMixite, type RegleStationnement } from './capacite.ts';
import {
  calculerTroisProgrammes, SOURCE_VARIANTES_PROGRAMME, SURFACES_TYPOLOGIES, VARIANTES,
  type EntreeTroisProgrammes, type ResultatTroisProgrammes, type Typo, type VarianteCalculee,
} from './variantes-programme.ts';
import type { ResultatOutil } from './types.ts';

/** Champ posé par le SERVEUR dans l'entrée de l'outil (jamais par le modèle : la boucle l'écrase). */
export const CHAMP_SOURCES_TOUR = '_sources_du_tour';
/** Même libellé que MISSION-M06-1 (mission-carte-saisie.ts, MENTION_DECLARE), au singulier. */
export const MENTION_DECLAREE = 'déclarée par l’utilisateur, non vérifiée';
/** Offre des variantes (décision D-A, non tranchée) : variable COPILOT_VARIANTES_PROGRAMME_OFFRE. */
export const INTERRUPTEUR_OFFRE_VARIANTES = 'COPILOT_VARIANTES_PROGRAMME_OFFRE';
export type OffreVariantes = 'chat' | 'mission';
/** « mission » (valeur exacte) : aperçu des surfaces dans le chat, bilans et recommandation réservés à la mission. Sinon « chat ». */
export function offreVariantes(lire: (k: string) => string | undefined): OffreVariantes {
  return lire(INTERRUPTEUR_OFFRE_VARIANTES) === 'mission' ? 'mission' : 'chat';
}

/** Outils de LECTURE dont la sortie peut prouver une valeur. Tout autre outil (calculs qui recopient l'entrée) est ignoré. */
export const OUTILS_DE_LECTURE: ReadonlySet<string> = new Set([
  'synthese_urbanisme', 'get_parcel_plu', 'get_parcel_summary', 'get_parcelle_depuis_adresse',
  'get_etude_marche', 'get_dvf_comparables', 'get_couts_construction',
]);

export interface SortieDuTour { readonly name: string; readonly output: unknown }
export interface SourcesDuTour { readonly sorties: readonly SortieDuTour[]; readonly textes_utilisateur: readonly string[]; readonly offre?: OffreVariantes }

export type OrigineValeur = 'lue_reglement' | 'lue_outil' | 'declaree_utilisateur';
export const LIBELLE_ORIGINE: Readonly<Record<OrigineValeur, string>> = {
  lue_reglement: 'lue au règlement par la synthèse d’urbanisme',
  lue_outil: 'retrouvée dans la sortie d’un outil de lecture du tour',
  declaree_utilisateur: MENTION_DECLAREE,
};
export interface ValeurTracee { champ: string; libelle: string; valeur: string; origine: OrigineValeur; reference: string; regle: boolean }
export interface ValeurEcartee { champ: string; libelle: string; valeur_proposee: string; raison: string }
export interface RegleNonChiffree { champ: string; raison: string; reference: string | null }

export interface Resolution {
  entree: EntreeTroisProgrammes | null;
  erreur: string | null;
  synthese_lue: boolean;
  valeurs: ValeurTracee[];
  ecartees: ValeurEcartee[];
  non_chiffrees: RegleNonChiffree[];
}

/* ───────────────────────── Lecture sans confiance ───────────────────────── */

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? v as Json : {});
const fini = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nb = (v: unknown): number | null => {
  if (fini(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(/[\s  ]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
  return null;
};
const txt = (v: unknown, max = 200): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const pageTxt = (p: unknown): string | null => (nb(p) !== null ? `p. ${nb(p)}` : txt(p, 20) ? `p. ${txt(p, 20)!.replace(/^p\.?\s*/i, '')}` : null);
const reference = (article: unknown, page: unknown): string => [txt(article, 80), pageTxt(page)].filter(Boolean).join(', ') || 'référence non repérée';

/**
 * Nombres écrits dans un texte : « 1 487 », « 5 500 € », « 7,5 m », « 500 k€ », « 1,2 M€ ». Les groupes de milliers
 * donnent le nombre entier ET ses morceaux (« 3 120 » → 3120, 3, 120) pour ne rien manquer. Pure.
 */
export function nombresDuTexte(t: string): number[] {
  const out: number[] = [];
  const re = /(\d{1,3}(?:[    ]\d{3})+|\d+)(?:[.,](\d+))?(?:\s*(k\s?€|k\s?euros?|m\s?€|millions?))?/gi;
  for (const m of t.slice(0, 400_000).matchAll(re)) {
    const entier = m[1].replace(/[    ]/g, '');
    let v = Number(`${entier}${m[2] ? `.${m[2]}` : ''}`);
    const suf = (m[3] ?? '').toLowerCase();
    if (suf.startsWith('k')) v *= 1_000; else if (suf.startsWith('m')) v *= 1_000_000;
    if (Number.isFinite(v)) out.push(v);
    if (/[    ]/.test(m[1])) for (const p of m[1].split(/[    ]/)) out.push(Number(p));
  }
  return out;
}

/** Nombres et textes d'une sortie d'outil (profondeur et volume bornés). Pure. */
function parcourir(v: unknown, f: (cle: string, x: unknown) => void, cle = '', prof = 0, compte = { n: 0 }): void {
  if (prof > 14 || compte.n > 60_000) return;
  compte.n++;
  if (Array.isArray(v)) { for (const x of v) parcourir(x, f, cle, prof + 1, compte); return; }
  if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v as Json)) parcourir(x, f, k, prof + 1, compte); return; }
  f(cle, v);
}
function nombresDeSortie(output: unknown): number[] {
  const out: number[] = [];
  parcourir(output, (_k, x) => { if (fini(x)) out.push(x); else if (typeof x === 'string') out.push(...nombresDuTexte(x)); });
  return out;
}
function textesDeSortie(output: unknown): string[] {
  const morceaux: string[] = [];
  parcourir(output, (_k, x) => { if (typeof x === 'string' && /\d/.test(x)) morceaux.push(x.slice(0, 400_000)); });
  return morceaux;
}
/** Égalité tolérante (arrondi d'affichage : 0,1 % de la valeur, au moins 0,005). */
export const memeValeur = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.001);
const dansListe = (v: number, l: readonly number[]) => l.some((x) => memeValeur(x, v));
const normArticle = (a: string) => a.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^art(icle|\.)?\s*/, '').replace(/[\s.\-–]+/g, ' ').trim();

/** Genre d'une valeur déclarée : le nombre n'est retenu que s'il est écrit AVEC son unité (« 9 m », « 40 % », « R+2 »). */
export type GenreValeur = 'm' | 'm2' | 'niveaux' | 'pct' | 'eur' | 'places' | 'logements';
const NB = String.raw`(\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3})+|\d+)(?:[.,](\d+))?`;
const MOTIFS_GENRE: Readonly<Record<GenreValeur, RegExp>> = {
  m: new RegExp(`${NB}\\s*(?:m(?![²2a-zà-ü])|m[eè]tres?(?!\\s*carr))`, 'gi'),
  m2: new RegExp(`${NB}\\s*(?:m²|m2\\b|m[eè]tres?\\s*carr)`, 'gi'),
  niveaux: new RegExp(`${NB}\\s*niveaux?`, 'gi'),
  pct: new RegExp(`${NB}\\s*(?:%|pour\\s?cent)`, 'gi'),
  eur: new RegExp(`${NB}\\s*(k\\s?€|k\\s?euros?|m\\s?€|millions?|€|euros?)`, 'gi'),
  places: new RegExp(`${NB}\\s*places?`, 'gi'),
  logements: new RegExp(`${NB}\\s*logements?`, 'gi'),
};
/** Nombres écrits avec l'unité du genre (R+n compte n + 1 niveaux). Pure. */
export function nombresDeclares(textes: readonly string[], genre: GenreValeur): number[] {
  const out: number[] = [];
  for (const t of textes) {
    for (const m of t.slice(0, 50_000).matchAll(MOTIFS_GENRE[genre])) {
      let v = Number(`${m[1].replace(/[ \u00a0\u202f\u2009]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
      const suf = (m[3] ?? '').toLowerCase();
      if (genre === 'eur') { if (suf.startsWith('k')) v *= 1_000; else if (suf.startsWith('m')) v *= 1_000_000; }
      if (Number.isFinite(v)) out.push(v);
    }
    if (genre === 'niveaux') for (const m of t.matchAll(/\bR\s*\+\s*(\d{1,2})\b/gi)) out.push(Number(m[1]) + 1);
  }
  return out;
}
const GENRES: Readonly<Record<string, GenreValeur>> = {
  surface_terrain_m2: 'm2', hauteur_max_m: 'm', niveaux_max: 'niveaux', emprise_sol_max_pct: 'pct', pleine_terre_min_pct: 'pct',
  stationnement: 'places', 'stationnement.places_par_logement_social': 'places', 'stationnement.visiteurs_une_place_pour_n_logements': 'logements',
  mixite_sociale: 'pct', 'mixite_sociale.a_partir_de_logements': 'logements', prix_vente_neuf_eur_m2: 'eur', foncier_eur: 'eur',
  cout_travaux_eur_m2_sdp: 'eur', prix_lls_eur_m2_ht: 'eur', marge_cible_pct: 'pct',
};

/* ───────────────────────── Résolution des entrées ───────────────────────── */

const LIBELLES: Readonly<Record<string, string>> = {
  surface_terrain_m2: 'Surface du terrain', hauteur_max_m: 'Hauteur maximale', niveaux_max: 'Nombre de niveaux maximal',
  emprise_sol_max_pct: 'Emprise au sol maximale', pleine_terre_min_pct: 'Pleine terre minimale', stationnement: 'Stationnement (places par logement)',
  'stationnement.places_par_logement_social': 'Stationnement des logements sociaux', 'stationnement.visiteurs_une_place_pour_n_logements': 'Stationnement visiteurs',
  mixite_sociale: 'Mixité sociale (part de logements sociaux)', 'mixite_sociale.a_partir_de_logements': 'Seuil de la mixité sociale',
  enveloppe_sdp_brute_m2: 'Enveloppe constructible (surface de plancher brute)', prix_vente_neuf_eur_m2: 'Prix de vente du neuf',
  foncier_eur: 'Prix du terrain', cout_travaux_eur_m2_sdp: 'Coût de construction', prix_lls_eur_m2_ht: 'Prix de vente au bailleur social', marge_cible_pct: 'Marge cible',
};
const UNITES: Readonly<Record<string, string>> = {
  surface_terrain_m2: 'm²', hauteur_max_m: 'm', niveaux_max: 'niveau(x)', emprise_sol_max_pct: '%', pleine_terre_min_pct: '%', stationnement: 'place(s) par logement',
  'stationnement.places_par_logement_social': 'place(s) par logement social', 'stationnement.visiteurs_une_place_pour_n_logements': 'logements par place visiteur',
  mixite_sociale: '%', 'mixite_sociale.a_partir_de_logements': 'logements', enveloppe_sdp_brute_m2: 'm²', prix_vente_neuf_eur_m2: '€/m²', foncier_eur: '€',
  cout_travaux_eur_m2_sdp: '€/m² SDP', prix_lls_eur_m2_ht: '€ HT/m²', marge_cible_pct: '% du CA',
};
const ecrire = (champ: string, v: number) => `${fr(v, v % 1 ? 2 : 0)} ${UNITES[champ] ?? ''}`.trim();

/** Mesure de hauteur lue → convention de calculer_capacite (« égout ou acrotère » : égout, la plus prudente). */
function mesureDe(r: ReferenceHauteur): MesureHauteur {
  return r === 'egout' || r === 'egout_ou_acrotere' ? 'egout' : r === 'acrotere' ? 'acrotere' : r === 'faitage' ? 'faitage' : r === 'absolue' ? 'totale' : 'non_precisee';
}

/** Dernière synthèse d'urbanisme « ok » du tour, ou null. */
export function syntheseDuTour(s: SourcesDuTour): Json | null {
  for (let i = s.sorties.length - 1; i >= 0; i--) {
    const x = s.sorties[i];
    if (x.name !== 'synthese_urbanisme') continue;
    const o = obj(x.output);
    if (o.status === 'ok' && Array.isArray(obj(o.data).regles)) return obj(o.data);
  }
  return null;
}
/** Valeurs chiffrées de la synthèse : `chiffres` si présent (interrupteur COPILOT_URBA_CHIFFRES), sinon recalculés sur ses règles. */
export function chiffresDeLaSynthese(d: Json): ChiffresUrbanisme {
  return chiffresDeDonnees(d.chiffres) ?? chiffresDepuisSynthese({
    regles: d.regles as RegleExtraite[], non_resolues: Array.isArray(d.non_resolues) ? d.non_resolues as never : [],
    lecture_reglement: Object.keys(obj(d.lecture_reglement)).length ? { statut: String(obj(d.lecture_reglement).statut ?? ''), message: txt(obj(d.lecture_reglement).message, 300) } : null,
    regime: txt(d.regime, 40),
  });
}

type ChampRegle = 'hauteur_max_m' | 'niveaux_max' | 'emprise_sol_max_pct' | 'pleine_terre_min_pct';
type ChampChiffres = 'hauteur_max_m' | 'niveaux_max' | 'emprise_max_pct' | 'pleine_terre_pct';
type Montant = 'prix_vente_neuf_eur_m2' | 'foncier_eur' | 'cout_travaux_eur_m2_sdp' | 'prix_lls_eur_m2_ht';

/**
 * Résout chaque entrée de l'outil par sa provenance (voir l'en-tête). `input` = ce que le modèle a passé ; `s` = sorties
 * des outils de lecture du tour et messages de l'utilisateur, fournis par le serveur. Pure et déterministe.
 */
export function resoudreEntrees(input: Record<string, unknown>, s: SourcesDuTour): Resolution {
  const lectures = s.sorties.filter((x) => OUTILS_DE_LECTURE.has(x.name) && obj(x.output).status !== 'error');
  const parSortie = lectures.map((x) => ({ name: x.name, nombres: nombresDeSortie(x.output), textes: null as string[] | null, output: x.output }));
  const textesDe = (i: number) => (parSortie[i].textes ??= textesDeSortie(parSortie[i].output).map(normArticle));
  const declares = new Map<GenreValeur, number[]>();
  const nombresUtilisateur = (g: GenreValeur) => declares.get(g) ?? (declares.set(g, nombresDeclares(s.textes_utilisateur, g)), declares.get(g)!);
  const valeurs: ValeurTracee[] = [], ecartees: ValeurEcartee[] = [], nonChiffrees: RegleNonChiffree[] = [];
  const tracer = (champ: string, v: number, origine: OrigineValeur, ref: string, regle: boolean) =>
    valeurs.push({ champ, libelle: LIBELLES[champ] ?? champ, valeur: ecrire(champ, v), origine, reference: ref, regle });
  const ecarter = (champ: string, v: unknown, raison: string) => {
    const o = obj(v);
    const n = nb(o.valeur ?? o.part_lls_pct ?? o.places_par_logement ?? v);
    ecartees.push({ champ, libelle: LIBELLES[champ] ?? champ, valeur_proposee: n !== null ? ecrire(champ, n) : JSON.stringify(v ?? null).slice(0, 80), raison });
  };
  const declaree = (v: number, champ: string) => dansListe(v, nombresUtilisateur(GENRES[champ] ?? 'pct'));
  /**
   * Nom de l'outil de lecture dont la sortie contient la valeur ; pour une règle (article donné), la valeur doit être
   * écrite dans le MÊME texte que l'article, dans les 600 caractères qui suivent sa mention (« Article UC 9 … 40 % »).
   */
  const trouvee = (v: number, article: string | null): string | null => {
    for (let i = 0; i < parSortie.length; i++) {
      if (!dansListe(v, parSortie[i].nombres)) continue;
      if (article === null) return parSortie[i].name;
      const a = normArticle(article);
      if (a.length < 2) continue;
      const re = new RegExp(`(^|[^a-z0-9])${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'g');
      for (const t of textesDe(i)) {
        for (const m of t.matchAll(re)) if (dansListe(v, nombresDuTexte(t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 600)))) return parSortie[i].name;
      }
    }
    return null;
  };
  const declarer = (champ: string, v: number, regle: boolean) => tracer(champ, v, 'declaree_utilisateur', 'message de l’utilisateur', regle);

  const d = syntheseDuTour(s);
  const ch = d ? chiffresDeLaSynthese(d) : null;
  const parcelle = obj(d?.parcelle), env = obj(d?.enveloppe);

  // ── Surface du terrain : contenance lue (ou somme de contenances lues), sinon celle de la synthèse, sinon déclarée ──
  let surface: number | null = null; let sourceSurface: string | null = null;
  const sModele = nb(input.surface_terrain_m2);
  const surfacesLues: number[] = [];
  for (const x of lectures) parcourir(x.output, (k, v) => { if (/surface|contenance/i.test(k) && !/plancher|habitable|shab|sdp|emprise|bati/i.test(k) && fini(v) && v > 0 && !surfacesLues.includes(v)) surfacesLues.push(v); });
  const sommeDe = (v: number): boolean => {
    const l = surfacesLues.slice(0, 12);
    for (let m = 1; m < 1 << l.length; m++) {
      let bits = 0, t = 0;
      l.forEach((x, i) => { if (m & (1 << i)) { bits++; t += x; } });
      if (bits >= 2 && bits <= 4 && memeValeur(t, v)) return true;
    }
    return false;
  };
  if (sModele !== null && sModele > 0 && (dansListe(sModele, surfacesLues) || sommeDe(sModele))) {
    surface = sModele; sourceSurface = dansListe(sModele, surfacesLues) ? 'contenance lue par un outil du tour' : 'somme des contenances lues par les outils du tour';
    tracer('surface_terrain_m2', sModele, 'lue_outil', sourceSurface, false);
  } else if (nb(parcelle.surface_m2) !== null || nb(env.surface_terrain_m2) !== null) {
    surface = nb(parcelle.surface_m2) ?? nb(env.surface_terrain_m2)!;
    sourceSurface = `contenance cadastrale (synthèse d’urbanisme${txt(parcelle.idu, 20) ? `, ${txt(parcelle.idu, 20)}` : ''})`;
    tracer('surface_terrain_m2', surface, 'lue_outil', sourceSurface, false);
    if (sModele !== null && !memeValeur(surface, sModele)) ecarter('surface_terrain_m2', sModele, 'ni lue par un outil du tour ni somme de contenances lues : contenance de la synthèse retenue');
  } else if (sModele !== null && sModele > 0 && declaree(sModele, 'surface_terrain_m2')) {
    surface = sModele; sourceSurface = `surface ${MENTION_DECLAREE}`; declarer('surface_terrain_m2', sModele, false);
  } else if (sModele !== null) ecarter('surface_terrain_m2', sModele, 'non lue par un outil du tour ni écrite par l’utilisateur');

  // ── Règles chiffrées (hauteur, niveaux, emprise, pleine terre) ──
  const regle = (champ: ChampRegle, champCh: ChampChiffres): RegleHauteur | null => {
    const m = obj(input[champ]); const vm = nb(m.valeur);
    if (ch) {
      const c = ch[champCh];
      if (c && fini(c.valeur)) {
        const ref = reference(c.source.article, c.source.page);
        tracer(champ, c.valeur, 'lue_reglement', `${ref}${c.source.document ? ` — ${c.source.document}` : ''}`, true);
        if (vm !== null && !memeValeur(vm, c.valeur)) ecarter(champ, m, `différente de la valeur lue au règlement (${ecrire(champ, c.valeur)}, ${ref}) : valeur lue retenue`);
        const base: RegleHauteur = { valeur: c.valeur, article: c.source.article, page: c.source.page };
        return champ === 'hauteur_max_m' ? { ...base, mesure: mesureDe((c as unknown as { reference: ReferenceHauteur }).reference) } : base;
      }
      const nc = ch.non_chiffres.find((x) => x.champ === champCh);
      if (nc && champ !== 'niveaux_max') nonChiffrees.push({ champ, raison: nc.raison, reference: nc.article || nc.page !== null ? reference(nc.article, nc.page) : null });
      if (vm !== null && vm > 0 && declaree(vm, champ)) { declarer(champ, vm, true); return { valeur: vm, article: null, page: null, ...(champ === 'hauteur_max_m' && typeof m.mesure === 'string' ? { mesure: m.mesure as MesureHauteur } : {}) }; }
      if (vm !== null) ecarter(champ, m, `non lue par la synthèse d’urbanisme${nc ? ` (${nc.raison})` : ''} et non écrite par l’utilisateur`);
      return null;
    }
    if (vm === null || vm <= 0) return null;
    const art = txt(m.article, 80);
    const outil = art ? trouvee(vm, art) : null;
    const mesure = champ === 'hauteur_max_m' && typeof m.mesure === 'string' ? { mesure: m.mesure as MesureHauteur } : {};
    if (outil) {
      tracer(champ, vm, 'lue_outil', `${reference(m.article, m.page)} (référence transmise par l’assistant ; valeur et article retrouvés dans la sortie de ${outil})`, true);
      return { valeur: vm, article: art, page: (m.page as string | number | null) ?? null, ...mesure };
    }
    if (declaree(vm, champ)) { declarer(champ, vm, true); return { valeur: vm, article: null, page: null, ...mesure }; }
    ecarter(champ, m, 'aucune synthèse d’urbanisme au tour ; valeur et article non retrouvés dans une sortie d’outil de lecture, ni écrits par l’utilisateur');
    return null;
  };
  const hauteur = regle('hauteur_max_m', 'hauteur_max_m');
  const niveaux = regle('niveaux_max', 'niveaux_max');
  const emprise = regle('emprise_sol_max_pct', 'emprise_max_pct');
  const pleine = regle('pleine_terre_min_pct', 'pleine_terre_pct');

  /** Valeur secondaire d'une règle retenue : retrouvée avec l'article de la règle, ou déclarée, sinon écartée. */
  const secondaire = (champ: string, v: unknown, article: string | null): number | null => {
    const n = nb(v); if (n === null) return null;
    const outil = article ? trouvee(n, article) : null;
    if (outil) { tracer(champ, n, 'lue_outil', `${article} (valeur retrouvée dans la sortie de ${outil})`, true); return n; }
    if (declaree(n, champ)) { declarer(champ, n, true); return n; }
    ecarter(champ, v, 'non retrouvée avec l’article de la règle dans une sortie d’outil de lecture, ni écrite par l’utilisateur'); return null;
  };

  // ── Stationnement : règle lue par la synthèse, sinon même contrôle que les autres règles ──
  let stationnement: RegleStationnement | null = null;
  const stM = obj(input.stationnement);
  const rSt = d ? (d.regles as unknown[]).map(obj).find((r) => r.cle === 'stationnement_par_logement' && r.statut === 'extraite' && fini(r.valeur)) : undefined;
  if (rSt) {
    const c = obj(rSt.citation); const ref = reference(c.article, c.page); const v = rSt.valeur as number;
    tracer('stationnement', v, 'lue_reglement', `${ref}${txt(c.document, 160) ? ` — ${txt(c.document, 160)}` : ''}`, true);
    if (nb(stM.places_par_logement) !== null && !memeValeur(nb(stM.places_par_logement)!, v)) ecarter('stationnement', stM, `différente de la valeur lue au règlement (${ref}) : valeur lue retenue`);
    stationnement = { places_par_logement: v, article: txt(c.article, 80), page: nb(c.page) ?? txt(c.page, 20) };
  } else if (nb(stM.places_par_logement) !== null) {
    const v = nb(stM.places_par_logement)!; const art = txt(stM.article, 80);
    const outil = art ? trouvee(v, art) : null;
    if (outil) { tracer('stationnement', v, 'lue_outil', `${reference(stM.article, stM.page)} (référence transmise par l’assistant ; retrouvée dans la sortie de ${outil})`, true); stationnement = { places_par_logement: v, article: art, page: (stM.page as string | number | null) ?? null }; }
    else if (declaree(v, 'stationnement')) { declarer('stationnement', v, true); stationnement = { places_par_logement: v, article: null, page: null }; }
    else ecarter('stationnement', stM, 'règle de stationnement non lue (ni synthèse, ni sortie d’outil de lecture avec son article, ni message de l’utilisateur)');
  }
  if (stationnement) {
    const art = stationnement.article ?? null;
    const soc = stM.places_par_logement_social !== undefined && stM.places_par_logement_social !== null ? secondaire('stationnement.places_par_logement_social', stM.places_par_logement_social, art) : null;
    const vis = stM.visiteurs_une_place_pour_n_logements !== undefined && stM.visiteurs_une_place_pour_n_logements !== null ? secondaire('stationnement.visiteurs_une_place_pour_n_logements', stM.visiteurs_une_place_pour_n_logements, art) : null;
    stationnement = { ...stationnement, ...(soc !== null ? { places_par_logement_social: soc } : {}), ...(vis !== null ? { visiteurs_une_place_pour_n_logements: vis } : {}) };
  }

  // ── Mixité sociale : absente de la synthèse → sortie d'outil de lecture (avec son article) ou déclaration ──
  let mixite: RegleMixite | null = null;
  const mx = obj(input.mixite_sociale); const part = nb(mx.part_lls_pct);
  if (part !== null && part > 0) {
    const art = txt(mx.article, 80); const outil = art ? trouvee(part, art) : null;
    if (outil) { tracer('mixite_sociale', part, 'lue_outil', `${reference(mx.article, mx.page)} (référence transmise par l’assistant ; retrouvée dans la sortie de ${outil})`, true); mixite = { part_lls_pct: part, article: art, page: (mx.page as string | number | null) ?? null }; }
    else if (declaree(part, 'mixite_sociale')) { declarer('mixite_sociale', part, true); mixite = { part_lls_pct: part, article: null, page: null }; }
    else ecarter('mixite_sociale', mx, 'part de logements sociaux non retrouvée avec son article dans une sortie d’outil de lecture, ni écrite par l’utilisateur');
    if (mixite && mx.a_partir_de_logements !== undefined && mx.a_partir_de_logements !== null) {
      const seuil = secondaire('mixite_sociale.a_partir_de_logements', mx.a_partir_de_logements, mixite.article ?? null);
      if (seuil !== null) mixite = { ...mixite, a_partir_de_logements: seuil };
    }
  }

  // ── Enveloppe (reculs appliqués) : celle de la synthèse, aux conditions de M03 → M06 (emprise ET hauteur lues) ──
  let enveloppe: EntreeTroisProgrammes['enveloppe_sdp_brute_m2'] = null;
  const sdpEnv = (env.statut === 'calculee' || env.statut === 'partielle') && nb(env.emprise_max_m2) !== null && nb(env.hauteur_max_m) !== null ? nb(env.surface_plancher_brute_m2) : null;
  if (sdpEnv !== null && sdpEnv > 0 && surface !== null && nb(env.surface_terrain_m2) !== null && memeValeur(nb(env.surface_terrain_m2)!, surface)) {
    const src = `enveloppe de la synthèse d’urbanisme (${txt(env.statut, 20)}, reculs appliqués ; même plafond que le programme M06)`;
    enveloppe = { valeur: sdpEnv, source: src }; tracer('enveloppe_sdp_brute_m2', sdpEnv, 'lue_outil', src, true);
  }
  if (input.enveloppe_sdp_brute_m2 !== undefined && input.enveloppe_sdp_brute_m2 !== null && !(enveloppe && memeValeur(nb(obj(input.enveloppe_sdp_brute_m2).valeur) ?? -1, enveloppe.valeur))) {
    ecarter('enveloppe_sdp_brute_m2', input.enveloppe_sdp_brute_m2, enveloppe ? 'différente de l’enveloppe de la synthèse : enveloppe de la synthèse retenue' : 'aucune enveloppe calculée par une synthèse d’urbanisme du tour pour cette surface');
  }

  // ── Prix, foncier, coûts : sortie d'outil de lecture (marché, coûts), sinon déclaration de l'utilisateur ──
  const montant = (champ: Montant): { valeur: number; source: string; base?: 'TTC' | 'HT' | null } | null => {
    const m = obj(input[champ]); const v = nb(m.valeur ?? input[champ]);
    if (v === null || v <= 0) return null;
    const base = m.base === 'HT' || m.base === 'TTC' ? { base: m.base as 'HT' | 'TTC' } : {};
    const outil = trouvee(v, null);
    if (outil) { tracer(champ, v, 'lue_outil', `sortie de ${outil}${txt(m.source, 80) && txt(m.source, 80) !== outil ? ` (source indiquée par l’assistant : ${txt(m.source, 80)})` : ''}`, false); return { valeur: v, source: `${outil} (valeur retrouvée dans sa sortie)`, ...base }; }
    if (declaree(v, champ)) { declarer(champ, v, false); return { valeur: v, source: MENTION_DECLAREE, ...base }; }
    ecarter(champ, m, `non retrouvé dans la sortie d’un outil de lecture du tour (${[...new Set(lectures.map((x) => x.name))].join(', ') || 'aucun'}) ni écrit par l’utilisateur`);
    return null;
  };
  const prix = montant('prix_vente_neuf_eur_m2');
  const foncier = montant('foncier_eur');
  const cout = montant('cout_travaux_eur_m2_sdp');
  const prixLls = montant('prix_lls_eur_m2_ht');
  const margeM = nb(input.marge_cible_pct);
  let marge: number | null = null;
  if (margeM !== null) {
    if (declaree(margeM, 'marge_cible_pct')) { marge = margeM; declarer('marge_cible_pct', margeM, false); }
    else ecarter('marge_cible_pct', margeM, 'non écrite par l’utilisateur : marge cible par défaut de la page Bilan');
  }

  if (surface === null) {
    return { entree: null, erreur: 'Surface du terrain non lue : appelle d’abord get_parcel_summary ou synthese_urbanisme sur la parcelle ; ne l’estime pas.', synthese_lue: !!d, valeurs, ecartees, non_chiffrees: nonChiffrees };
  }
  const entree: EntreeTroisProgrammes = {
    surface_terrain_m2: surface, source_surface: sourceSurface,
    hauteur_max_m: hauteur, niveaux_max: niveaux, emprise_sol_max_pct: emprise, pleine_terre_min_pct: pleine,
    stationnement, mixite_sociale: mixite, enveloppe_sdp_brute_m2: enveloppe,
    prix_vente_neuf_eur_m2: prix, foncier_eur: foncier, cout_travaux_eur_m2_sdp: cout, prix_lls_eur_m2_ht: prixLls,
    commune_insee: txt(parcelle.code_insee, 10) ?? txt(input.commune_insee, 10), marge_cible_pct: marge,
  };
  return { entree, erreur: null, synthese_lue: !!d, valeurs, ecartees, non_chiffrees: nonChiffrees };
}

/* ───────────────────────── Variantes annotées ───────────────────────── */

export type StatutChiffrage = 'chiffree' | 'surfaces_seules' | 'non_chiffrable';
export interface VarianteSourcee extends VarianteCalculee {
  statut_chiffrage: StatutChiffrage;
  motif_non_chiffrable: string | null;
  hypotheses_variante: string[];
  regles_variante: { regle: string; valeur: string; reference: string; origine: string }[];
  valeurs_declarees_non_verifiees: string[];
}
export interface ResultatSource extends Omit<ResultatTroisProgrammes, 'variantes'> {
  variantes: VarianteSourcee[];
  provenance: { valeurs: ValeurTracee[]; ecartees: ValeurEcartee[]; regles_non_chiffrees: RegleNonChiffree[]; synthese_lue: boolean };
  provenance_markdown: string;
  offre: OffreVariantes;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const LIGNES_BILAN = /^\| (CA HT|Coût total HT|Résultat|Marge \/ CA HT|TRI du projet|Charge foncière admissible)/;
const MENTION_DECLAREES = 'déclarées par l’utilisateur, non vérifiées';

/** Calcul des trois variantes à partir des seules valeurs résolues ; annotation de chaque variante. Pure. */
export function calculerVariantesSourcees(input: Record<string, unknown>, s: SourcesDuTour, offre: OffreVariantes = 'chat'): { erreur: string; resolution: Resolution } | ResultatSource {
  const res = resoudreEntrees(input, s);
  if (!res.entree) return { erreur: res.erreur ?? 'entrées non résolues', resolution: res };
  const r = calculerTroisProgrammes(res.entree);
  const reglesTracees = res.valeurs.filter((v) => v.regle);
  const declarees = res.valeurs.filter((v) => v.origine === 'declaree_utilisateur').map((v) => `${v.libelle} : ${v.valeur} (${MENTION_DECLAREE})`);
  // Raison de « non chiffrable » : règles bloquantes (hauteur, emprise) groupées par raison lue, puis valeurs écartées.
  const parRaison = new Map<string, string[]>();
  for (const n of res.non_chiffrees.filter((x) => x.champ === 'hauteur_max_m' || x.champ === 'emprise_sol_max_pct')) {
    const k = `${n.raison}${n.reference ? ` (${n.reference})` : ''}`;
    parRaison.set(k, [...(parRaison.get(k) ?? []), (LIBELLES[n.champ] ?? n.champ).toLowerCase()]);
  }
  const raisonsBloquantes = [...parRaison].map(([raison, champs]) => `${champs.join(' et ')} non chiffrée${champs.length > 1 ? 's' : ''} : ${raison}`);
  const ecartRegles = res.ecartees.filter((e) => ['hauteur_max_m', 'niveaux_max', 'emprise_sol_max_pct'].includes(e.champ));
  const ecarteesRegles = ecartRegles.length ? [`valeurs proposées par l’assistant écartées faute de lecture (${ecartRegles.map((e) => `${e.libelle.toLowerCase()} ${e.valeur_proposee}`).join(', ')})`] : [];

  const variantes: VarianteSourcee[] = r.variantes.map((v) => {
    const def = VARIANTES.find((x) => x.code === v.code)!;
    const mix = (Object.keys(def.mix) as Typo[]).map((k) => `${k} ${pct(def.mix[k]!)} (${SURFACES_TYPOLOGIES[k]} m²)`).join(', ');
    const statut: StatutChiffrage = !v.disponible ? 'non_chiffrable' : v.bilan && v.bilan.statut === 'ok' && v.bilan.resultat_eur !== null ? 'chiffree' : 'surfaces_seules';
    const raisons = [...raisonsBloquantes, ...ecarteesRegles];
    const motif = statut === 'non_chiffrable'
      ? `non chiffrable — ${raisons.length ? raisons.join(' ; ') : (v.motif_indisponible ?? 'règle manquante').replace(/^non disponible\s*:\s*/, '')}. Aucune valeur de remplacement n’est supposée.`
      : null;
    return {
      ...v,
      statut_chiffrage: statut, motif_non_chiffrable: motif,
      hypotheses_variante: [
        `[H] ${pct(def.utilisation)} du plafond de surface de plancher (convention de l’outil : A 60 %, B 80 %, C 100 %).`,
        `[H] Répartition du nombre de logements : ${mix}.`,
        ...r.hypotheses,
      ],
      regles_variante: reglesTracees.map((x) => ({ regle: x.libelle, valeur: x.valeur, reference: x.reference, origine: LIBELLE_ORIGINE[x.origine] })),
      valeurs_declarees_non_verifiees: declarees,
    };
  });

  // Tableau du code + lignes de provenance (statut, hypothèses propres, règles avec article et page, valeurs déclarées).
  let tableau = r.tableau_markdown;
  const cellule = (t: string) => t.replace(/\|/g, '/').replace(/\n/g, ' ');
  if (offre === 'mission') {
    // Aperçu : ni ligne de bilan, ni risque chiffré en euros (ils relèvent du bilan de la mission).
    for (const v of variantes) { v.risques = v.risques.filter((x) => !/€/.test(x)); v.risques_majeurs = v.risques_majeurs.filter((x) => !/€/.test(x)); }
    tableau = tableau.split('\n').filter((l) => !LIGNES_BILAN.test(l))
      .map((l) => (l.startsWith('| Risques |') ? `| Risques | ${variantes.map((v) => cellule(!v.disponible ? 'non disponible' : [...v.risques_majeurs.map((x) => `⚠ ${x}`), ...v.risques].join(' ') || 'aucun relevé par le code (risques financiers : dans la mission)')).join(' | ')} |` : l))
      .join('\n');
  }
  const regTxt = reglesTracees.map((x) => `${x.libelle.replace(/ \(.*\)$/, '')} ${x.valeur} (${x.origine === 'declaree_utilisateur' ? MENTION_DECLAREE : x.reference.split(' — ')[0]})`).join(' ; ') || 'aucune règle lue';
  const chiffrage = (v: VarianteSourcee) => v.statut_chiffrage === 'chiffree' ? 'chiffrée par le code'
    : v.statut_chiffrage === 'surfaces_seules' ? `surfaces chiffrées ; bilan non calculé${offre === 'mission' ? ' dans le chat (mission)' : ''}` : v.motif_non_chiffrable!;
  tableau += '\n' + [
    `| Chiffrage | ${variantes.map((v) => cellule(chiffrage(v))).join(' | ')} |`,
    `| Hypothèses propres | ${variantes.map((v) => cellule(v.hypotheses_variante.slice(0, 2).join(' ').replace(/\[H\] /g, ''))).join(' | ')} |`,
    `| Règles appliquées (article, page) | ${variantes.map(() => cellule(regTxt)).join(' | ')} |`,
    `| Valeurs ${MENTION_DECLAREES} | ${variantes.map(() => cellule(declarees.join(' ; ') || 'aucune')).join(' | ')} |`,
  ].join('\n');

  const provenance_markdown = [
    '**Provenance des valeurs (contrôle du code)**',
    ...res.valeurs.map((v) => `- ${v.libelle} : ${v.valeur} — ${LIBELLE_ORIGINE[v.origine]} (${v.reference})`),
    ...(res.non_chiffrees.length ? ['', '**Règles non chiffrées (raison lue)**', ...res.non_chiffrees.map((n) => `- ${LIBELLES[n.champ] ?? n.champ} : ${n.raison}${n.reference ? ` (${n.reference})` : ''}`)] : []),
    ...(res.ecartees.length ? ['', '**Valeurs proposées par l’assistant et écartées par le code**', ...res.ecartees.map((e) => `- ${e.libelle} ${e.valeur_proposee} : ${e.raison}`)] : []),
  ].join('\n');

  let recommandation = r.recommandation;
  let question = r.question_validation;
  const a_citer = { ...r.a_citer };
  for (const v of variantes) a_citer[`${v.code}.chiffrage`] = chiffrage(v);
  if (offre === 'mission') {
    for (const v of variantes) v.bilan = null;
    for (const k of Object.keys(a_citer)) if (/\.(resultat|marge_sur_ca|charge_fonciere_admissible)$/.test(k)) delete a_citer[k];
    recommandation = { variante: null, niveau: 'aucune', regle: r.recommandation.regle, critere: 'offre « mission »',
      texte: 'Aperçu : les surfaces des trois variantes sont calculées ci-dessus. Les bilans, la comparaison et la recommandation sont produits dans la mission (programme M06 et bilan M13).' };
    question = 'Souhaitez-vous que je prépare la mission qui chiffre et compare ces trois programmes (programme et bilan) ?';
  }
  const { variantes: _v, ...reste } = r;
  return {
    ...reste, variantes, recommandation, question_validation: question, tableau_markdown: tableau, a_citer,
    provenance: { valeurs: res.valeurs, ecartees: res.ecartees, regles_non_chiffrees: res.non_chiffrees, synthese_lue: res.synthese_lue },
    provenance_markdown, offre,
  };
}

/** Sources du tour posées par le serveur dans l'entrée (lecture sans confiance ; absentes : aucune source). */
export function sourcesDeLEntree(input: Record<string, unknown>): SourcesDuTour {
  const o = obj(input[CHAMP_SOURCES_TOUR]);
  return {
    sorties: Array.isArray(o.sorties) ? (o.sorties as unknown[]).map(obj).filter((x) => typeof x.name === 'string').map((x) => ({ name: x.name as string, output: x.output })) : [],
    textes_utilisateur: Array.isArray(o.textes_utilisateur) ? (o.textes_utilisateur as unknown[]).filter((t): t is string => typeof t === 'string') : [],
    offre: o.offre === 'mission' ? 'mission' : 'chat',
  };
}

/**
 * Exécuteur de `comparer_trois_programmes` (interrupteur allumé) : entrées résolues par provenance, jamais crues.
 * Sources et offre : posées par le serveur dans `input[CHAMP_SOURCES_TOUR]` ; absentes, aucune valeur du modèle n'est
 * retenue — un appel hors du chat ne peut donc pas faire passer une valeur inventée.
 */
export function executerComparerProgrammesSources(input: Record<string, unknown>): ResultatOutil {
  const sources = sourcesDeLEntree(input);
  const { [CHAMP_SOURCES_TOUR]: _s, ...entreeModele } = input;
  const r = calculerVariantesSourcees(entreeModele, sources, sources.offre ?? 'chat');
  if ('erreur' in r) return { status: 'error', source: SOURCE_VARIANTES_PROGRAMME, message: r.erreur };
  return {
    status: 'ok', source: SOURCE_VARIANTES_PROGRAMME,
    data: {
      ...r,
      consigne: 'Présente dans cet ordre : règles utilisées (« regles_citees », avec article et page), plafond, « tableau_markdown » TEL QUEL, ' +
        '« recommandation.texte » TEL QUEL avec sa règle de choix, hypothèses [H], « contraintes_non_verifiees », « provenance_markdown » TEL QUEL, puis « question_validation » (une seule question). ' +
        'Ne refais aucun calcul et n’écris aucun chiffre absent du résultat ; une valeur « non disponible » le reste ; une variante « non chiffrable » se présente avec sa raison, sans chiffre de remplacement ; ' +
        `une valeur « ${MENTION_DECLAREE} » garde cette mention. Les valeurs écartées par le code ne se réutilisent pas. N’écris jamais « conforme ». ` +
        'Les variantes ne sont ni implantées ni dessinées : après validation, propose de préparer la 3D du programme validé (programme_studio).',
    },
  };
}

/** Garde de fin de tour (interrupteur allumé) : programmes demandés, outil non abouti, programmes rédigés → avis (jamais réécrits). */
export const AVIS_PROGRAMMES_REDIGES = '\n\n_[Contrôle Mimmoza : les programmes ci-dessus sont rédigés par l’assistant, ils n’ont pas été calculés par l’outil ' +
  '« trois programmes ». Ne les utilisez pas tels quels : redemandez « propose trois programmes » sur la parcelle.]_';
export function programmesCalculesAuTour(appels: ReadonlyArray<{ name: string; status?: string }>): boolean {
  return appels.some((a) => a.name === 'comparer_trois_programmes' && a.status === 'success');
}
